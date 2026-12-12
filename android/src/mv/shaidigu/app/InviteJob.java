package mv.shaidigu.app;

import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.HashSet;
import java.util.Set;

/**
 * Invites while the game is closed: about every 15 minutes (Android's shortest repeat for background work)
 * the phone asks the Digu server for fresh invites to this player's friends tables, and shows a notification
 * for each new one. The "invites" request doesn't mark the player as online.
 * The player's profile id and key come from the game (Bridge.setProfile) and stay in this app's private storage.
 */
public class InviteJob extends JobService {
    static final int JOB_ID = 41;
    static final String PREFS = "invites", CHANNEL = "invites";
    private static final String URL_DIGU = "https://kxwuhibzlhdfaytufksu.supabase.co/functions/v1/digu";
    private static final String KEY = "sb_publishable_ac1NB_PiDL6bAqJlCjlyyg_A-ijh2SL"; // the public key the game uses too
    static volatile boolean appInFront = false; // the game shows its own popup then

    /** Starts the repeating check (once; Android keeps it across restarts). */
    static void schedule(Context ctx) {
        JobScheduler js = (JobScheduler) ctx.getSystemService(Context.JOB_SCHEDULER_SERVICE);
        if (js == null) return;
        for (JobInfo j : js.getAllPendingJobs()) if (j.getId() == JOB_ID) return;
        js.schedule(new JobInfo.Builder(JOB_ID, new ComponentName(ctx, InviteJob.class))
                .setPeriodic(15 * 60 * 1000L)
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setPersisted(true)
                .build());
    }

    static void cancel(Context ctx) {
        JobScheduler js = (JobScheduler) ctx.getSystemService(Context.JOB_SCHEDULER_SERVICE);
        if (js != null) js.cancel(JOB_ID);
    }

    @Override
    public boolean onStartJob(final JobParameters params) {
        new Thread(new Runnable() {
            public void run() {
                try { check(InviteJob.this); } catch (Exception ignored) { } // offline: try next time
                jobFinished(params, false);
            }
        }).start();
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters params) { return true; }

    static void check(Context ctx) throws Exception {
        SharedPreferences p = ctx.getSharedPreferences(PREFS, MODE_PRIVATE);
        String pid = p.getString("pid", ""), pkey = p.getString("pkey", "");
        if (pid.isEmpty() || pkey.isEmpty()) return;
        JSONObject body = new JSONObject().put("a", "invites").put("pid", pid).put("pkey", pkey);
        JSONObject res = new JSONObject(post(body.toString()));
        JSONArray inv = res.optJSONArray("invites");
        if (inv == null) return;
        Set<String> told = new HashSet<String>(p.getStringSet("told", new HashSet<String>()));
        boolean changed = false;
        for (int i = 0; i < inv.length(); i++) {
            JSONObject x = inv.getJSONObject(i);
            String id = x.optString("id");
            if (id.isEmpty() || told.contains(id)) continue;
            told.add(id); changed = true;
            if (!appInFront) notify(ctx, id.hashCode(), x.optString("from", "A friend"));
        }
        if (told.size() > 60) told.clear(); // old invites expire after 20 minutes anyway
        if (changed) p.edit().putStringSet("told", told).apply();
    }

    private static void notify(Context ctx, int id, String from) throws Exception {
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        Intent open = new Intent(ctx, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pi = PendingIntent.getActivity(ctx, id, open, PendingIntent.FLAG_UPDATE_CURRENT | 0x04000000 /* FLAG_IMMUTABLE */);
        Notification.Builder b;
        if (Build.VERSION.SDK_INT >= 26) {
            // Android 8+: notifications need a channel (made through reflection, as this app is built against Android 6's library)
            Class<?> chCls = Class.forName("android.app.NotificationChannel");
            Object ch = chCls.getConstructor(String.class, CharSequence.class, int.class).newInstance(CHANNEL, "Table invites", 4 /* IMPORTANCE_HIGH */);
            NotificationManager.class.getMethod("createNotificationChannel", chCls).invoke(nm, ch);
            b = Notification.Builder.class.getConstructor(Context.class, String.class).newInstance(ctx, CHANNEL);
        } else {
            b = new Notification.Builder(ctx).setPriority(Notification.PRIORITY_HIGH).setDefaults(Notification.DEFAULT_ALL);
        }
        b.setSmallIcon(R.drawable.ic_stat)
                .setColor(0xFF0F5463)
                .setContentTitle(from + " invited you to a table")
                .setContentText("Tap to join the Shai Digu table")
                .setAutoCancel(true)
                .setContentIntent(pi);
        nm.notify(id, b.build());
    }

    private static String post(String json) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(URL_DIGU).openConnection();
        c.setConnectTimeout(15000); c.setReadTimeout(20000);
        c.setRequestMethod("POST"); c.setDoOutput(true);
        c.setRequestProperty("apikey", KEY);
        c.setRequestProperty("Content-Type", "application/json");
        OutputStream o = c.getOutputStream();
        try { o.write(json.getBytes("UTF-8")); } finally { o.close(); }
        InputStream in = c.getResponseCode() < 400 ? c.getInputStream() : c.getErrorStream();
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        try { byte[] buf = new byte[8192]; int n; while ((n = in.read(buf)) > 0) out.write(buf, 0, n); } finally { in.close(); }
        return out.toString("UTF-8");
    }
}
