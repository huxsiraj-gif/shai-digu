package mv.shaidigu.app;

import android.content.Context;
import android.content.SharedPreferences;

import com.google.firebase.messaging.FirebaseMessaging;
import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;

import org.json.JSONObject;

import java.util.HashSet;
import java.util.Map;
import java.util.Set;

/**
 * Instant invites through Firebase Cloud Messaging: the Digu server sends a push the moment a friend
 * invites this player, and it shows as a notification even when the game is closed.
 * (InviteJob's 15-minute check stays as a backup.)
 */
public class PushService extends FirebaseMessagingService {

    /** Gets this phone's push address from Firebase and gives it to the Digu server for this player. */
    static void register(final Context ctx) {
        try {
            FirebaseMessaging.getInstance().getToken().addOnSuccessListener(token -> {
                if (token != null) send(ctx, token);
            });
        } catch (Exception ignored) { } // no Firebase set up in this build
    }

    private static void send(final Context ctx, final String token) {
        final SharedPreferences p = ctx.getSharedPreferences(InviteJob.PREFS, MODE_PRIVATE);
        final String pid = p.getString("pid", ""), pkey = p.getString("pkey", "");
        if (pid.isEmpty() || pkey.isEmpty()) return;
        if ((pid + token).equals(p.getString("pushSent", ""))) return; // already known to the server
        new Thread(() -> {
            try {
                JSONObject body = new JSONObject().put("a", "push").put("pid", pid).put("pkey", pkey).put("token", token);
                JSONObject res = new JSONObject(InviteJob.post(body.toString()));
                if (res.optBoolean("ok")) p.edit().putString("pushSent", pid + token).apply();
            } catch (Exception ignored) { }
        }).start();
    }

    @Override
    public void onNewToken(String token) { send(this, token); }

    @Override
    public void onMessageReceived(RemoteMessage msg) {
        Map<String, String> d = msg.getData();
        if (!"invite".equals(d.get("type"))) return;
        String id = d.get("id"), from = d.get("from");
        if (id == null) return;
        SharedPreferences p = getSharedPreferences(InviteJob.PREFS, MODE_PRIVATE);
        Set<String> told = new HashSet<String>(p.getStringSet("told", new HashSet<String>()));
        if (told.contains(id)) return;
        told.add(id); if (told.size() > 60) told.clear();
        p.edit().putStringSet("told", told).apply();
        if (InviteJob.appInFront) return; // the game shows its own popup
        try { InviteJob.notify(this, id.hashCode(), from == null ? "A friend" : from); } catch (Exception ignored) { }
    }
}
