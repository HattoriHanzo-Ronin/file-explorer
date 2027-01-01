package com.hhrcore.fileexplorer

import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultReactActivityDelegate

/**
 * Main application activity
 *
 * @author HattoriHanzo-Ronin
 */
class MainActivity : ReactActivity() {
    override fun getMainComponentName(): String = "file-explorer"

    override fun createReactActivityDelegate(): ReactActivityDelegate =
        DefaultReactActivityDelegate(this, mainComponentName)
}
