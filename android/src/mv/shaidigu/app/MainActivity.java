package mv.shaidigu.app;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Vibrator;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Map;

/**
 * Digu for Android.
 * The web app is packed inside the APK (assets/www) and served to the WebView from a private
 * https address, so it opens without any network. Playing with friends uses the Digu server.
 * New versions of the web app arrive without reinstalling: see Updater.
 */
public class MainActivity extends Activity {
    // Reserved by Android for serving an app's own assets to its WebView; never reaches the network.
    private static final String HOST = "appassets.androidplatform.net";
    private static final String START_URL = "https://" + HOST + "/index.html";

    private WebView web;
    private ValueCallback<Uri[]> pickPhoto;   // the page waiting for a picked photo
    private static final int PICK_PHOTO = 77;
    private boolean fullscreen = false;
    private Updater updater;
    private boolean pageLoaded = false;
    private String pendingJs = "";      // update notices that arrived before the page was ready
    private long lastCheck = 0;
    private String versionName = "";

    /** What the game can ask of the phone: full screen, a short buzz and closing the app. */
    public class Bridge {
        @JavascriptInterface
        public void setFullscreen(final boolean on) {
            runOnUiThread(new Runnable() {
                public void run() { fullscreen = on; applySystemBars(); }
            });
        }

        /** 3.2: sideways play turns the phone itself (its own status bar, with the time, stays across the top).
         *  "landscape": either sideways way up, by the sensor; anything else: back to the phone's usual setting. */
        @JavascriptInterface
        public void setOrientation(final String mode) {
            runOnUiThread(new Runnable() {
                public void run() {
                    setRequestedOrientation("landscape".equals(mode) ? android.content.pm.ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE : android.content.pm.ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
                }
            });
        }

        /** "Leave" in the game: the game is already saved, so the app closes. */
        @JavascriptInterface
        public void exit() {
            runOnUiThread(new Runnable() {
                public void run() { finish(); }
            });
        }

        /** The player's friends profile, so the app can check for invites while the game is closed. */
        @JavascriptInterface
        public void setProfile(String pid, String pkey) {
            android.content.SharedPreferences p = getSharedPreferences(InviteJob.PREFS, MODE_PRIVATE);
            if (pid == null || pid.isEmpty()) { p.edit().remove("pid").remove("pkey").apply(); InviteJob.cancel(MainActivity.this); return; }
            boolean same = pid.equals(p.getString("pid", "")) && pkey.equals(p.getString("pkey", ""));
            if (!same) p.edit().putString("pid", pid).putString("pkey", pkey).apply();
            InviteJob.schedule(MainActivity.this);
            PushService.register(MainActivity.this);
            runOnUiThread(new Runnable() { public void run() { askNotifications(); } });
        }

        /** The app's version, shown in the game's menu. */
        @JavascriptInterface
        public String version() { return versionName; }

        /** "Refresh" in the game: look for a new version now (downloading it), then reload the page. */
        @JavascriptInterface
        public void refresh() {
            lastCheck = System.currentTimeMillis();
            updater.check(new Updater.Listener() {
                public void ready(String version) { }
                public void apkAvailable(String url, String version) { if (!BuildConfig.PLAY) tellPage("window.__apkUpdate && window.__apkUpdate(" + JSONObject.quote(url) + "," + JSONObject.quote(version) + ")"); }
            }, new Runnable() {
                public void run() {
                    runOnUiThread(new Runnable() { public void run() { pageLoaded = false; web.reload(); } });
                }
            });
        }

        /** A short buzz, e.g. when it is the player's turn. */
        @JavascriptInterface
        public void vibrate(long ms) {
            try {
                Vibrator v = (Vibrator) getSystemService(VIBRATOR_SERVICE);
                if (v == null || !v.hasVibrator()) return;
                v.vibrate(Math.max(10, Math.min(ms, 600)));
            } catch (Exception ignored) { }
        }
    }

    /** Android 13+: ask once whether the game may show invite notifications. */
    private void askNotifications() {
        if (Build.VERSION.SDK_INT < 33) return;
        String perm = "android.permission.POST_NOTIFICATIONS";
        if (checkSelfPermission(perm) == android.content.pm.PackageManager.PERMISSION_GRANTED) return;
        android.content.SharedPreferences p = getSharedPreferences(InviteJob.PREFS, MODE_PRIVATE);
        if (p.getBoolean("asked", false)) return;
        p.edit().putBoolean("asked", true).apply();
        requestPermissions(new String[] { perm }, 7);
    }

    private void applySystemBars() {
        View decor = getWindow().getDecorView();
        if (fullscreen) {
            // Immersive: bars hidden; a swipe from the edge shows them briefly.
            decor.setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                    | View.SYSTEM_UI_FLAG_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                    | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
        } else {
            decor.setSystemUiVisibility(0); // light icons on the dark table
        }
        if (web != null) web.requestApplyInsets();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus && fullscreen) applySystemBars();
    }

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        getWindow().setStatusBarColor(0xFF141518);
        applySystemBars();

        int apkVersion = 0;
        try {
            apkVersion = getPackageManager().getPackageInfo(getPackageName(), 0).versionCode;
            versionName = getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
        } catch (Exception ignored) { }
        updater = new Updater(this, apkVersion);
        updater.tidy();

        web = new WebView(this);
        web.setBackgroundColor(0xFF141518);
        setContentView(web);
        // Android 15+ draws apps edge to edge: keep the game clear of the status bar, navigation bar, camera cut-out and keyboard.
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            web.setOnApplyWindowInsetsListener((v, in) -> {
                int types = android.view.WindowInsets.Type.displayCutout() | (fullscreen ? 0 : android.view.WindowInsets.Type.systemBars() | android.view.WindowInsets.Type.ime());
                android.graphics.Insets b = in.getInsets(types);
                v.setPadding(b.left, b.top, b.right, b.bottom);
                return android.view.WindowInsets.CONSUMED;
            });
        }

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setMediaPlaybackRequiresUserGesture(false); // the turn chime
        s.setUserAgentString(s.getUserAgentString() + " ShaiDiguApp/" + versionName + (BuildConfig.PLAY ? " ShaiDiguPlay" : ""));
        // Only the app's own pages are ever shown here (other links open in the browser).
        web.addJavascriptInterface(new Bridge(), "ShaiDiguApp");
        // Picking a photo for your profile: the phone's own picker (gallery or files)
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (pickPhoto != null) pickPhoto.onReceiveValue(null);
                pickPhoto = callback;
                try { startActivityForResult(params.createIntent(), PICK_PHOTO); return true; }
                catch (Exception e) { /* some phones: fall back to the plain gallery picker */ }
                try {
                    Intent i = new Intent(Intent.ACTION_GET_CONTENT); i.addCategory(Intent.CATEGORY_OPENABLE); i.setType("image/*");
                    startActivityForResult(Intent.createChooser(i, "Choose a photo"), PICK_PHOTO); return true;
                } catch (Exception e) { pickPhoto = null; callback.onReceiveValue(null); return false; }
            }
        });

        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                Uri u = Uri.parse(url);
                if (HOST.equals(u.getHost())) return false; // our own pages stay in the app
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, u)); // other links open in the browser
                } catch (ActivityNotFoundException ignored) { }
                return true;
            }

            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
                Uri u = req.getUrl();
                if (!HOST.equals(u.getHost())) return null;
                return asset(u.getPath());
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                pageLoaded = true;
                if (!pendingJs.isEmpty()) { web.evaluateJavascript(pendingJs, null); pendingJs = ""; }
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest req, WebResourceError err) {
                if (req.isForMainFrame()) {
                    Toast.makeText(MainActivity.this, R.string.offline, Toast.LENGTH_LONG).show();
                }
            }
        });

        if (saved != null) web.restoreState(saved);
        else web.loadUrl(START_URL);
    }

    /** Looks for a newer version (at most every 30 minutes, when the app comes to the front). */
    private void checkForUpdate() {
        if (System.currentTimeMillis() - lastCheck < 30 * 60 * 1000) return;
        lastCheck = System.currentTimeMillis();
        updater.check(new Updater.Listener() {
            public void ready(String version) { tellPage("window.__appUpdated && window.__appUpdated(" + JSONObject.quote(version) + ")"); }
            public void apkAvailable(String url, String version) { if (!BuildConfig.PLAY) tellPage("window.__apkUpdate && window.__apkUpdate(" + JSONObject.quote(url) + "," + JSONObject.quote(version) + ")"); }
        });
    }

    private void tellPage(final String js) {
        runOnUiThread(new Runnable() {
            public void run() {
                if (pageLoaded) web.evaluateJavascript(js, null);
                else pendingJs += js + ";";
            }
        });
    }

    /** Serves a file from assets/www for the app's private address. */
    private WebResourceResponse asset(String path) {
        if (path == null || path.isEmpty() || path.equals("/")) path = "/index.html";
        Map<String, String> headers = new HashMap<String, String>();
        headers.put("Cache-Control", "no-cache");
        if (path.contains("..")) return notFound(headers);
        try {
            InputStream in = updater.open(path.substring(1));
            String type = mime(path);
            String charset = type.startsWith("text/") || type.endsWith("json") ? "utf-8" : null;
            return new WebResourceResponse(type, charset, 200, "OK", headers, in);
        } catch (IOException e) {
            return notFound(headers);
        }
    }

    private static WebResourceResponse notFound(Map<String, String> headers) {
        return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", headers, new ByteArrayInputStream(new byte[0]));
    }

    private static String mime(String path) {
        String p = path.toLowerCase();
        if (p.endsWith(".html")) return "text/html";
        if (p.endsWith(".mjs") || p.endsWith(".js")) return "text/javascript";
        if (p.endsWith(".css")) return "text/css";
        if (p.endsWith(".svg")) return "image/svg+xml";
        if (p.endsWith(".png")) return "image/png";
        if (p.endsWith(".jpg") || p.endsWith(".jpeg")) return "image/jpeg";
        if (p.endsWith(".woff2")) return "font/woff2";
        if (p.endsWith(".webmanifest") || p.endsWith(".json")) return "application/json";
        return "application/octet-stream";
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        web.saveState(out);
    }

    /** Back button: the page closes what's open or goes to its main menu; at the menu the app goes to the background (the game is kept). */
    @Override
    public void onBackPressed() {
        if (web == null || !pageLoaded) { moveTaskToBack(true); return; }
        web.evaluateJavascript("(window.shaiBack && window.shaiBack()) ? 1 : 0", v -> { if (!"1".equals(v)) moveTaskToBack(true); });
    }

    @Override
    protected void onPause() { super.onPause(); InviteJob.appInFront = false; web.onPause(); }

    @Override
    protected void onResume() {
        super.onResume(); InviteJob.appInFront = true; web.onResume(); checkForUpdate();
        // Opened from an invite notification (or anyway): clear the shown invites, the game shows its own popup
        android.app.NotificationManager nm = (android.app.NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (nm != null) nm.cancelAll();
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        if (request == PICK_PHOTO) {
            if (pickPhoto != null) pickPhoto.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result, data));
            pickPhoto = null; return;
        }
        super.onActivityResult(request, result, data);
    }
}
