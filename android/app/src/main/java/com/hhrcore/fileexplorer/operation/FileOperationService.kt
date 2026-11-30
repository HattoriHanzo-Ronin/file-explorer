package com.hhrcore.fileexplorer.operation

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.SystemClock
import android.util.Log
import androidx.core.app.NotificationCompat
import com.facebook.react.common.LifecycleState
import com.hhrcore.fileexplorer.MainActivity
import com.hhrcore.fileexplorer.MainApplication
import com.hhrcore.fileexplorer.operation.store.OperationStore
import com.hhrcore.fileexplorer.thumbnail.cache.ThumbnailCache
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import org.json.JSONObject

/**
 * File operation service
 *
 * @author HattoriHanzo-Ronin
 */
class FileOperationService : Service() {
    private val executor = Executors.newCachedThreadPool()
    private val activeOperations = ConcurrentHashMap.newKeySet<String>()
    private val records = mutableMapOf<String, FileOperationRecord>()
    private val pendingNotifications = linkedMapOf<String, FileOperationRecord>()
    private val displayedNotifications = mutableMapOf<String, Pair<String, String>>()
    private val notificationDelays = mutableMapOf<String, Runnable>()
    private val notifiedOperations = mutableSetOf<String>()
    private val pendingConfirmations = mutableMapOf<String, Int>()
    private val handler = Handler(Looper.getMainLooper())
    private var lastNotificationAt = 0L
    private var notificationScheduled = false
    private var foregroundId: String? = null
    private var latestStartId = 0
    private var destroyed = false
    private lateinit var store: OperationStore
    private lateinit var engine: FileOperationEngine
    private lateinit var thumbnailCache: ThumbnailCache

    override fun onCreate() {
        super.onCreate()
        val dependencies = (application as MainApplication).nativeDependencies
        store = dependencies.createOperationStore()
        thumbnailCache = dependencies.createThumbnailCache()
        engine = dependencies.createFileOperationEngine(store, { record ->
            val snapshot = FileOperationRecord.fromJson(JSONObject(record.toJson().toString()))
            handler.post {
                if (destroyed) {
                    return@post
                }

                records[snapshot.id] = snapshot
                if (snapshot.status == FileOperationRecord.STATUS_PENDING || snapshot.status == FileOperationRecord.STATUS_RUNNING) {
                    enqueueNotification(snapshot)
                }

                runCatching { FileOperationEvents.emit(snapshot) }
                    .onFailure { Log.e(LOG_TAG, "Could not emit operation update", it) }
            }
        }, thumbnailCache)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        latestStartId = startId
        val id = intent?.getStringExtra(EXTRA_ID) ?: return START_NOT_STICKY
        if (intent.action == ACTION_CANCEL) {
            val record = store.get(id)
            if (record != null && FileOperationRecord.isCancellable(record.operation)) {
                engine.cancel(id)
            }

            return START_NOT_STICKY
        }

        val token = intent.getStringExtra(EXTRA_TOKEN)
        val record = store.get(id) ?: return START_NOT_STICKY
        if (!activeOperations.add(id)) {
            return START_NOT_STICKY
        }

        records[id] = record
        createNotificationChannel(record)
        scheduleNotificationStart(record)
        executor.execute {
            try {
                engine.execute(record, token)
            } catch (error: Throwable) {
                Log.e(LOG_TAG, "Could not finish operation $id", error)
            } finally {
                if (record.status == FileOperationRecord.STATUS_PENDING || record.status == FileOperationRecord.STATUS_RUNNING) {
                    record.status = FileOperationRecord.STATUS_FAILED
                    runCatching { store.save(record) }
                        .onFailure { Log.e(LOG_TAG, "Could not save operation failure", it) }
                }
                val snapshot = FileOperationRecord.fromJson(JSONObject(record.toJson().toString()))
                OperationRegistry.markInactive(id)
                handler.post {
                    if (!destroyed) {
                        finishOperation(snapshot)
                    }
                }
            }
        }
        return START_NOT_STICKY
    }

    override fun onDestroy() {
        destroyed = true
        handler.removeCallbacksAndMessages(null)
        executor.shutdown()
        Thread {
            executor.awaitTermination(Long.MAX_VALUE, TimeUnit.NANOSECONDS)
            try {
                store.close()
            } finally {
                thumbnailCache.close()
            }
        }.start()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    private fun createNotification(record: FileOperationRecord): android.app.Notification {
        val active = record.status == FileOperationRecord.STATUS_RUNNING || record.status == FileOperationRecord.STATUS_PENDING
        val contentText = notificationText(record)
        val openIntent = PendingIntent.getActivity(
            this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
        val cancelIntent = PendingIntent.getService(
            this,
            record.id.hashCode(),
            Intent(this, FileOperationService::class.java).setAction(ACTION_CANCEL).putExtra(EXTRA_ID, record.id),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(notificationIcon(record, active))
            .setContentTitle(notificationTitle(record))
            .setContentText(contentText)
            .setShowWhen(false)
            .setContentIntent(openIntent)
            .setOngoing(active)
            .setAutoCancel(!active)
            .setOnlyAlertOnce(true)
            .apply {
                if (record.status == FileOperationRecord.STATUS_FAILED) {
                    setStyle(NotificationCompat.BigTextStyle().bigText(contentText))
                }

                if (active) {
                    setProgress(0, 0, true)
                    if (FileOperationRecord.isCancellable(record.operation)) {
                        addAction(0, record.notificationTexts.getString("cancelAction"), cancelIntent)
                    }
                } else {
                    setProgress(0, 0, false)
                }
            }
            .build()
    }

    private fun notificationIcon(record: FileOperationRecord, active: Boolean): Int {
        if (active) {
            return android.R.drawable.stat_sys_download
        }

        if (record.status == FileOperationRecord.STATUS_FAILED ||
            record.status == FileOperationRecord.STATUS_INTERRUPTED
        ) {
            return android.R.drawable.stat_notify_error
        }

        return android.R.drawable.stat_sys_download_done
    }

    private fun notificationTitle(record: FileOperationRecord): String {
        val prefix = when (record.operation) {
            FileOperationRecord.OPERATION_UPLOAD -> "upload"
            FileOperationRecord.OPERATION_DOWNLOAD -> "download"
            FileOperationRecord.OPERATION_REMOTE_MKDIR -> "remoteMkdir"
            FileOperationRecord.OPERATION_REMOTE_RENAME -> "remoteRename"
            FileOperationRecord.OPERATION_REMOTE_MOVE -> "remoteMove"
            FileOperationRecord.OPERATION_REMOTE_COPY -> "remoteCopy"
            FileOperationRecord.OPERATION_REMOTE_DELETE -> "remoteDelete"
            FileOperationRecord.OPERATION_LOCAL_MKDIR -> "localMkdir"
            FileOperationRecord.OPERATION_LOCAL_RENAME -> "localRename"
            FileOperationRecord.OPERATION_LOCAL_COPY -> "localCopy"
            FileOperationRecord.OPERATION_LOCAL_MOVE -> "localMove"
            FileOperationRecord.OPERATION_LOCAL_DELETE -> "localDelete"
            else -> "localExtract"
        }
        val suffix = when (record.status) {
            FileOperationRecord.STATUS_COMPLETED -> "Completed"
            FileOperationRecord.STATUS_FAILED -> "Failed"
            FileOperationRecord.STATUS_CANCELLED -> "Cancelled"
            FileOperationRecord.STATUS_INTERRUPTED -> "Interrupted"
            else -> "Active"
        }
        return text(record, prefix + suffix)
    }

    private fun notificationText(record: FileOperationRecord): String {
        if (record.status == FileOperationRecord.STATUS_COMPLETED) {
            return text(record, "completed")
        }

        if (record.status == FileOperationRecord.STATUS_FAILED) {
            val error = record.error
            val message = error?.optString("message")?.takeIf { message -> message.isNotBlank() } ?: text(record, "failed")
            val details = error?.optJSONArray("details")
            val messages = mutableListOf(message)
            if (details != null) {
                for (index in 0 until details.length()) {
                    details.optJSONObject(index)?.optString("message")
                        ?.takeIf { detail -> detail.isNotBlank() }
                        ?.let(messages::add)
                }
            }

            return messages.joinToString(" ") { value ->
                val sentence = value.trim()
                if (sentence.endsWith(".")) sentence else "$sentence."
            }
        }

        if (record.status == FileOperationRecord.STATUS_CANCELLED) {
            return text(record, "cancelled")
        }

        if (record.status == FileOperationRecord.STATUS_INTERRUPTED) {
            return text(record, "interrupted")
        }

        val key = if (record.status == FileOperationRecord.STATUS_PENDING) "pending" else "running"
        return text(record, key)
    }

    private fun text(record: FileOperationRecord, key: String): String = record.notificationTexts.getString(key)

    private fun updateNotification(record: FileOperationRecord): Unit {
        getSystemService(NotificationManager::class.java).notify(notificationId(record.id), createNotification(record))
        lastNotificationAt = SystemClock.uptimeMillis()
        if (record.status == FileOperationRecord.STATUS_PENDING || record.status == FileOperationRecord.STATUS_RUNNING) {
            displayedNotifications[record.id] = notificationTitle(record) to notificationText(record)
        } else {
            displayedNotifications.remove(record.id)
        }
    }

    private fun enqueueNotification(record: FileOperationRecord): Unit {
        val active = record.status == FileOperationRecord.STATUS_PENDING || record.status == FileOperationRecord.STATUS_RUNNING
        if (active && record.id !in notifiedOperations) {
            return
        }

        if (active && record.id !in pendingNotifications &&
            displayedNotifications[record.id] == (notificationTitle(record) to notificationText(record))
        ) {
            return
        }

        pendingNotifications[record.id] = record
        scheduleNotification()
    }

    private fun scheduleNotificationStart(record: FileOperationRecord): Unit {
        val id = record.id
        val delay = Runnable {
            notificationDelays.remove(id)
            val current = records[id] ?: return@Runnable
            val active = current.status == FileOperationRecord.STATUS_PENDING || current.status == FileOperationRecord.STATUS_RUNNING
            if (id !in activeOperations || !active) {
                return@Runnable
            }

            notifiedOperations.add(id)
            if (foregroundId == null) {
                promote(current)
            } else {
                enqueueNotification(current)
            }
        }

        notificationDelays[id] = delay
        handler.postDelayed(delay, NOTIFICATION_START_DELAY)
    }

    private fun scheduleNotification(): Unit {
        if (notificationScheduled || pendingNotifications.isEmpty()) {
            return
        }

        val delay = (NOTIFICATION_INTERVAL - (SystemClock.uptimeMillis() - lastNotificationAt)).coerceAtLeast(0)
        notificationScheduled = true
        handler.postDelayed({
            notificationScheduled = false
            if (pendingNotifications.isEmpty()) {
                stopWhenFinished()
                return@postDelayed
            }

            val elapsed = SystemClock.uptimeMillis() - lastNotificationAt
            if (elapsed < NOTIFICATION_INTERVAL) {
                scheduleNotification()
            } else {
                val record = pendingNotifications.entries.first().value
                pendingNotifications.remove(record.id)
                runCatching { updateNotification(record) }
                    .onFailure { Log.e(LOG_TAG, "Could not update operation notification", it) }
                if (record.id in pendingConfirmations) {
                    handler.postDelayed({ confirmFinalNotification(record) }, NOTIFICATION_INTERVAL)
                }

                scheduleNotification()
                stopWhenFinished()
            }
        }, delay)
    }

    private fun stopWhenFinished(): Unit {
        if (activeOperations.isEmpty() && pendingNotifications.isEmpty() && pendingConfirmations.isEmpty() &&
            notificationDelays.isEmpty() && !notificationScheduled
        ) {
            stopSelfResult(latestStartId)
        }
    }

    private fun confirmFinalNotification(record: FileOperationRecord): Unit {
        val attempts = pendingConfirmations[record.id] ?: return
        val notification = runCatching {
            getSystemService(NotificationManager::class.java).activeNotifications
                .firstOrNull { it.id == notificationId(record.id) && it.tag == null }?.notification
        }.onFailure { Log.e(LOG_TAG, "Could not inspect operation notification", it) }.getOrNull()
        if (notification == null ||
            (notification.extras.getCharSequence(Notification.EXTRA_TITLE)?.toString() == notificationTitle(record) &&
                notification.flags and Notification.FLAG_ONGOING_EVENT == 0)
        ) {
            pendingConfirmations.remove(record.id)
            notifiedOperations.remove(record.id)
            stopWhenFinished()
            return
        }

        if (attempts < FINAL_NOTIFICATION_RETRIES) {
            pendingConfirmations[record.id] = attempts + 1
            enqueueNotification(record)
        } else {
            Log.e(LOG_TAG, "Could not confirm final operation notification ${record.id}")
            pendingConfirmations.remove(record.id)
            notifiedOperations.remove(record.id)
        }

        stopWhenFinished()
    }

    private fun finishOperation(record: FileOperationRecord): Unit {
        val id = record.id
        notificationDelays.remove(id)?.let(handler::removeCallbacks)
        activeOperations.remove(id)
        records.remove(id)
        if (foregroundId == id) {
            stopForeground(STOP_FOREGROUND_DETACH)
            foregroundId = null
            val remainingRecord = activeOperations.asSequence().mapNotNull(records::get).firstOrNull {
                it.id in notifiedOperations &&
                    (it.status == FileOperationRecord.STATUS_PENDING || it.status == FileOperationRecord.STATUS_RUNNING)
            }
            if (remainingRecord != null) {
                promote(remainingRecord)
            }
        }

        val failed = record.status == FileOperationRecord.STATUS_FAILED
        if (failed && record.error?.optString("code") == "INVALID_TOKEN") {
            pendingNotifications.remove(id)
            displayedNotifications.remove(id)
            if (notifiedOperations.remove(id)) {
                getSystemService(NotificationManager::class.java).cancel(notificationId(id))
            }
        } else if (id in notifiedOperations || (failed && isAppInBackground())) {
            pendingConfirmations[id] = 0
            enqueueNotification(record)
        }

        runCatching { FileOperationEvents.emit(record) }
            .onFailure { Log.e(LOG_TAG, "Could not emit final operation update", it) }
        stopWhenFinished()
    }

    private fun isAppInBackground(): Boolean {
        val reactHost = (application as MainApplication).reactHost
        return reactHost.lifecycleState != LifecycleState.RESUMED ||
            reactHost.currentReactContext?.hasActiveReactInstance() != true
    }

    private fun promote(record: FileOperationRecord): Unit {
        notifiedOperations.add(record.id)
        startForeground(notificationId(record.id), createNotification(record))
        lastNotificationAt = SystemClock.uptimeMillis()
        displayedNotifications[record.id] = notificationTitle(record) to notificationText(record)
        foregroundId = record.id
    }

    private fun createNotificationChannel(record: FileOperationRecord): Unit {
        val channel = NotificationChannel(CHANNEL_ID, text(record, "channelName"), NotificationManager.IMPORTANCE_LOW)
        getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
    }

    companion object {
        private const val CHANNEL_ID = "file_operations"
        private const val LOG_TAG = "FileOperationService"
        private const val NOTIFICATION_ID_BASE = 4102
        private const val NOTIFICATION_INTERVAL = 1500L
        private const val NOTIFICATION_START_DELAY = 1500L
        private const val FINAL_NOTIFICATION_RETRIES = 3
        private const val ACTION_START = "com.hhrcore.fileexplorer.operation.START"
        private const val ACTION_CANCEL = "com.hhrcore.fileexplorer.operation.CANCEL"
        private const val EXTRA_ID = "operationId"
        private const val EXTRA_TOKEN = "accessToken"

        private fun notificationId(id: String): Int = NOTIFICATION_ID_BASE + (id.hashCode() and 0x00ffffff)

        /**
         * Starts the file operation service
         *
         * @param context Application context
         * @param id Operation identifier
         * @param token Access token for remote operations
         */
        fun start(context: Context, id: String, token: String?) {
            val intent = Intent(context, FileOperationService::class.java)
                .setAction(ACTION_START)
                .putExtra(EXTRA_ID, id)
            token?.let { intent.putExtra(EXTRA_TOKEN, it) }
            context.startService(intent)
        }

        /**
         * Requests cancellation of a file operation
         *
         * @param context Application context
         * @param id Operation identifier
         */
        fun cancel(context: Context, id: String) {
            context.startService(Intent(context, FileOperationService::class.java).setAction(ACTION_CANCEL).putExtra(EXTRA_ID, id))
        }
    }
}
