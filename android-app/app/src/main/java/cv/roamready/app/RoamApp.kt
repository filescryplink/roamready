package cv.roamready.app

import android.app.Application

class RoamApp : Application() {
    override fun onCreate() {
        super.onCreate()
        AppLog.init(this)
        AppLog.log("APP", "Mở app ${AppLog.deviceLine(this)}")
        Notifications.ensureChannels(this)
    }
}
