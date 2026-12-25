package cv.roamready.app

import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage

class FcmService : FirebaseMessagingService() {
    override fun onMessageReceived(message: RemoteMessage) {
        // Twilio Voice push: CallInvite / cancelled invite.
        CallManager.handlePush(this, message.data)
    }

    override fun onNewToken(token: String) {
        CallManager.onNewFcmToken(this, token)
    }
}
