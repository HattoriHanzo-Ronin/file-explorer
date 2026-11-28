package com.hhrcore.fileexplorer.operation

import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.WritableMap
import com.facebook.react.modules.core.DeviceEventManagerModule
import java.lang.ref.WeakReference

object FileOperationEvents {
    private var context = WeakReference<ReactApplicationContext>(null)

    /**
     * Attaches the React context
     *
     * @param reactContext React application context
     */
    fun attach(reactContext: ReactApplicationContext) {
        context = WeakReference(reactContext)
    }

    /**
     * Emits an operation update
     *
     * @param record File operation record
     */
    fun emit(record: FileOperationRecord) {
        val reactContext = context.get() ?: return
        if (!reactContext.hasActiveReactInstance()) {
            return
        }

        val map = Arguments.createMap().apply {
            putString("id", record.id)
            putString("operation", record.operation)
            putString("status", record.status)
            putDouble("bytesTransferred", record.bytesTransferred.toDouble())
            putDouble("totalBytes", record.totalBytes.toDouble())
            putDouble("revision", record.revision.toDouble())
            record.error?.let { putMap("error", toApiErrorMap(it)) }
            record.result?.let { putMap("result", toResultMap(it)) }
            putString("remoteDir", record.request.optString("remoteDir"))
            putString("destinationDir", record.request.optString("destination"))
            putString("localDir", record.request.optString("destination"))
        }
        reactContext.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
            .emit("FileOperationChanged", map)
    }

    private fun toApiErrorMap(error: org.json.JSONObject): WritableMap = Arguments.createMap().apply {
        putString("code", error.optString("code"))
        putString("message", error.optString("message"))
        error.optJSONArray("details")?.let { details ->
            putArray("details", Arguments.createArray().apply {
                for (index in 0 until details.length()) {
                    val detail = details.getJSONObject(index)
                    pushMap(Arguments.createMap().apply {
                        detail.optString("field").takeIf(String::isNotEmpty)?.let { putString("field", it) }
                        putString("message", detail.optString("message"))
                    })
                }
            })
        }
    }

    private fun toResultMap(result: org.json.JSONObject): WritableMap = Arguments.createMap().apply {
        if (result.has("origin")) {
            putMap("origin", toDirectoryMap(result.getJSONObject("origin")))
            putMap("destination", toDirectoryMap(result.getJSONObject("destination")))
        } else {
            putDirectoryEntries(this, result)
        }
    }

    private fun toDirectoryMap(directory: org.json.JSONObject): WritableMap = Arguments.createMap().apply {
        putDirectoryEntries(this, directory)
    }

    private fun putDirectoryEntries(target: WritableMap, directory: org.json.JSONObject): Unit {
        target.putString("version", directory.getString("version"))
        target.putArray("entries", Arguments.createArray().apply {
            val entries = directory.getJSONArray("entries")
            for (index in 0 until entries.length()) {
                val entry = entries.getJSONObject(index)
                pushMap(Arguments.createMap().apply {
                    putString("name", entry.getString("name"))
                    putString("type", entry.getString("type"))
                    if (entry.has("supportsThumbnail")) {
                        putBoolean("supportsThumbnail", entry.getBoolean("supportsThumbnail"))
                    }
                })
            }
        })
    }
}
