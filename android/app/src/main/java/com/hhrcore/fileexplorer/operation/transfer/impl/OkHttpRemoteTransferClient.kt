package com.hhrcore.fileexplorer.operation.transfer.impl

import com.hhrcore.fileexplorer.operation.transfer.RemoteTransferClient
import java.io.IOException
import java.util.concurrent.CompletableFuture
import java.util.concurrent.CompletionException
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import okhttp3.Call
import okhttp3.Interceptor
import okhttp3.MultipartBody
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Request
import okhttp3.RequestBody
import okhttp3.Response
import okhttp3.ResponseBody
import okio.BufferedSink
import okio.ForwardingSource
import okio.buffer

/**
 * HTTP remote transfer client
 *
 * @author HattoriHanzo-Ronin
 */
class OkHttpRemoteTransferClient : RemoteTransferClient {
    private val client = OkHttpClient.Builder()
        .connectTimeout(30, TimeUnit.SECONDS)
        .readTimeout(10, TimeUnit.MINUTES)
        .writeTimeout(10, TimeUnit.MINUTES)
        .retryOnConnectionFailure(true)
        .addNetworkInterceptor { chain -> receiveUploadResponse(chain) }
        .build()

    override fun newCall(request: Request, readTimeoutMs: Long?): Call {
        val client = if (readTimeoutMs == null) client else client.newBuilder().readTimeout(readTimeoutMs, TimeUnit.MILLISECONDS).build()
        return client.newCall(request)
    }

    /** Receives early HTTP errors while the multipart body is still being written */
    private fun receiveUploadResponse(chain: Interceptor.Chain): Response {
        val request = chain.request()
        val body = request.body
        if (body !is MultipartBody || chain.connection()?.protocol() != Protocol.HTTP_2) {
            return chain.proceed(request)
        }

        val upload = ConcurrentUploadBody(body, chain.call())
        val response = try {
            chain.proceed(request.newBuilder().method(request.method, upload).build())
        } catch (error: Throwable) {
            chain.call().cancel()
            upload.finish(true)
            throw error
        }
        val responseBody = response.body
        if (responseBody == null) {
            upload.finish(response.isSuccessful)
            return response
        }

        return response.newBuilder().body(object : ResponseBody() {
            private val source = object : ForwardingSource(responseBody.source()) {
                override fun close() {
                    try {
                        super.close()
                    } catch (error: IOException) {
                        if (response.isSuccessful) {
                            throw error
                        }
                    } finally {
                        upload.finish(response.isSuccessful)
                    }
                }
            }.buffer()

            override fun contentType() = responseBody.contentType()
            override fun contentLength() = responseBody.contentLength()
            override fun source() = source
        }).build()
    }

    private class ConcurrentUploadBody(body: RequestBody, call: Call) : RequestBody() {
        private val body: RequestBody
        private val call: Call
        private val completion = CompletableFuture<Unit>()
        private var started = false

        init {
            this.body = body
            this.call = call
        }

        override fun contentType() = body.contentType()
        override fun contentLength() = body.contentLength()
        override fun isDuplex() = true
        override fun isOneShot() = true

        override fun writeTo(sink: BufferedSink) {
            UPLOAD_EXECUTOR.execute {
                try {
                    sink.use { output -> body.writeTo(output) }
                    completion.complete(Unit)
                } catch (error: Throwable) {
                    completion.completeExceptionally(error)
                    if (error !is IOException) {
                        call.cancel()
                    }
                }
            }
            started = true
        }

        /**
         * Waits for the upload to finish
         *
         * @param propagateWriteFailure Whether to propagate upload failures instead of cancelling the call
         */
        fun finish(propagateWriteFailure: Boolean): Unit {
            if (!propagateWriteFailure) {
                call.cancel()
            }

            if (!started) {
                return
            }

            try {
                completion.join()
            } catch (error: CompletionException) {
                if (propagateWriteFailure) {
                    throw error.cause ?: error
                }
            }
        }
    }

    private companion object {
        private val UPLOAD_EXECUTOR = Executors.newCachedThreadPool { action ->
            Thread(action, "FileUploadBody").apply { isDaemon = true }
        }
    }
}
