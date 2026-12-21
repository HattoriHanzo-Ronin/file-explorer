package com.hhrcore.fileexplorer.operation

import android.system.ErrnoException
import android.system.Os
import android.system.OsConstants
import java.io.File
import java.io.IOException

object AtomicFiles {
    private const val DIRECTORY_MODE = 0x1FF

    /**
     * Creates a directory without discarding filesystem errors
     *
     * @param directory Directory path
     * @return Whether the directory was created
     */
    fun createDirectory(directory: File): Boolean {
        try {
            Os.mkdir(directory.path, DIRECTORY_MODE)
            return true
        } catch (error: ErrnoException) {
            if (error.errno == OsConstants.EEXIST) {
                return false
            }

            throw error
        }
    }

    /**
     * Creates missing parent directories without discarding filesystem errors
     *
     * @param directory Directory path
     */
    fun createDirectories(directory: File): Unit {
        if (directory.isDirectory) {
            return
        }

        directory.parentFile?.let(::createDirectories)
        if (!createDirectory(directory) && !directory.isDirectory) {
            throw IllegalStateException("No se pudo crear ${directory.path}")
        }
    }

    /**
     * Recognizes native storage errors, including createNewFile failures that only retain strerror
     *
     * @param error Filesystem failure
     * @return Whether space or a filesystem quota was exhausted
     */
    fun isStorageFull(error: Throwable): Boolean = generateSequence(error) { cause -> cause.cause }.any { cause ->
        when (cause) {
            is ErrnoException -> cause.errno == OsConstants.ENOSPC || cause.errno == OsConstants.EDQUOT
            is IOException -> cause.message == Os.strerror(OsConstants.ENOSPC) || cause.message == Os.strerror(OsConstants.EDQUOT)
            else -> false
        }
    }

    /**
     * Reserves a unique file or directory path
     *
     * @param destination Destination directory
     * @param name Requested name
     * @param directory Whether to create a directory
     * @param owner Lock owner identifier
     * @return Reserved entry
     */
    fun reserve(destination: File, name: String, directory: Boolean, owner: String): File {
        var index = 0
        while (true) {
            val target = File(destination, candidate(name, index))
            if (!LocalPathLocks.tryAcquire(owner, listOf(LocalPathLocks.claim(target, true)))) {
                index++
                continue
            }

            val created = if (directory) createDirectory(target) else target.createNewFile()
            if (created) {
                return target
            }

            if (!target.exists()) {
                throw IllegalStateException("No se pudo crear ${target.path}")
            }

            LocalPathLocks.releaseClaim(owner, LocalPathLocks.claim(target, true))
            index++
        }
    }

    /**
     * Renames an entry to a unique path
     *
     * @param source Source entry
     * @param destination Destination directory
     * @param name Requested name
     * @param owner Lock owner identifier
     * @return Renamed entry
     */
    fun rename(source: File, destination: File, name: String, owner: String): File {
        var index = 0
        while (true) {
            val target = File(destination, candidate(name, index))
            if (!LocalPathLocks.tryAcquire(owner, listOf(LocalPathLocks.claim(target, true)))) {
                index++
                continue
            }

            when (val error = AtomicRename.rename(source.path, target.path)) {
                0 -> return target
                OsConstants.EEXIST, OsConstants.ENOTEMPTY -> {
                    LocalPathLocks.releaseClaim(owner, LocalPathLocks.claim(target, true))
                    index++
                }
                else -> throw IllegalStateException("No se pudo renombrar ${source.path} ($error)", ErrnoException("rename", error))
            }
        }
    }

    /**
     * Returns a candidate name for a conflicting entry
     *
     * @param name Requested name
     * @param index Candidate index
     * @return Candidate name
     */
    fun candidate(name: String, index: Int): String {
        if (index == 0) {
            return name
        }

        val extensionIndex = name.lastIndexOf('.').takeIf { it > 0 } ?: name.length
        val base = name.substring(0, extensionIndex).replace(Regex(" \\(\\d+\\)$"), "")
        return "$base ($index)${name.substring(extensionIndex)}"
    }
}
