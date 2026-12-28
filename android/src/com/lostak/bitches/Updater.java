package com.lostak.bitches;

import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.util.Log;
import android.view.View;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;

/**
 * Automatic updates. Reads bitches-dice/version.json from lostak/powder-report ({versionCode,
 * versionName, url, sha256}); a newer build is downloaded while the app is open and installed when
 * you leave it, so it never closes under your fingers. Android lets an app update itself without
 * asking once "Allow from this source" is on, which the banner asks for one time. If Android wants a
 * tap anyway, the banner offers it the next time the app is open. No signal: it retries while open.
 */
public class Updater {
    static final String TAG = "BitchesUpdate";
    static final long CHECK_EVERY_MS = 30 * 60 * 1000L;

    final MainActivity a;
    final SharedPreferences prefs;
    volatile File ready;          // a downloaded, verified newer APK
    volatile boolean busy;

    Updater(MainActivity a) {
        this.a = a;
        this.prefs = a.getSharedPreferences("update", Context.MODE_PRIVATE);
    }

    String updateUrl() {
        try {
            ApplicationInfo ai = a.getPackageManager().getApplicationInfo(a.getPackageName(), PackageManager.GET_META_DATA);
            String u = ai.metaData != null ? ai.metaData.getString("bitches.update_url") : null;
            if (u != null && !u.isEmpty()) return u;
        } catch (Exception e) { /* fall through */ }
        return "https://raw.githubusercontent.com/lostak/powder-report/main/bitches-dice/version.json";
    }

    static volatile boolean foreground;
    boolean launched;
    int failures;
    final Handler handler = new Handler(Looper.getMainLooper());

    void onForeground() {
        foreground = true;
        boolean first = !launched; launched = true;
        failures = 0;
        banner();
        check(first);
    }

    void onBackground() {
        foreground = false;
        handler.removeCallbacksAndMessages(null);
        if (ready != null && canInstall() && !prefs.getBoolean("needsTap", false)) install();
    }

    boolean canInstall() { return a.getPackageManager().canRequestPackageInstalls(); }

    void banner() {
        if (!canInstall()) {
            a.showBanner("Tap to turn on automatic updates, then switch on \u201cAllow from this source\u201d.", new View.OnClickListener() { @Override public void onClick(View v) {
                try {
                    a.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + a.getPackageName())));
                } catch (Exception e) { Log.w(TAG, "settings: " + e); }
            } });
        } else if (ready != null && prefs.getBoolean("needsTap", false)) {
            a.showBanner("A new version is ready. Tap to install it.", new View.OnClickListener() { @Override public void onClick(View v) { install(); } });
        } else a.showBanner(null, null);
    }

    void check(boolean force) {
        long now = System.currentTimeMillis();
        if (busy || ready != null) return;
        if (!force && now - prefs.getLong("lastCheck", 0) < CHECK_EVERY_MS) return;
        busy = true;
        new Thread(new Runnable() { @Override public void run() {
            boolean failed = false;
            try {
                JSONObject v = new JSONObject(new String(get(updateUrl(), 64 * 1024), "UTF-8"));
                long code = v.getLong("versionCode");
                if (code <= a.versionCode()) {
                    prefs.edit().putBoolean("needsTap", false).putLong("lastCheck", System.currentTimeMillis()).apply();
                    Log.i(TAG, "up to date, live is " + code);
                    return;
                }
                File f = new File(a.getCacheDir(), "update-" + code + ".apk");
                String want = v.getString("sha256");
                if (!f.exists() || !sha256(f).equalsIgnoreCase(want)) download(v.getString("url"), f);
                if (!sha256(f).equalsIgnoreCase(want)) { f.delete(); throw new Exception("download does not match version.json"); }
                prefs.edit().putLong("lastCheck", System.currentTimeMillis()).apply();
                ready = f;
                Log.i(TAG, "ready " + code);
            } catch (Exception e) {
                failed = true;
                Log.i(TAG, "check failed: " + e);
            } finally {
                busy = false;
                final boolean again = failed;
                a.runOnUiThread(new Runnable() { @Override public void run() { checked(again); } });
            }
        } }).start();
    }

    void checked(boolean failed) {
        if (!foreground) { if (ready != null) onBackground(); return; }
        banner();
        if (failed && failures++ < 6) handler.postDelayed(new Runnable() { @Override public void run() { check(true); } }, 5000L << failures);
    }

    void install() {
        File f = ready;
        if (f == null) return;
        try {
            PackageInstaller pi = a.getPackageManager().getPackageInstaller();
            PackageInstaller.SessionParams p = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
            p.setAppPackageName(a.getPackageName());
            if (Build.VERSION.SDK_INT >= 31) p.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
            int id = pi.createSession(p);
            try (PackageInstaller.Session s = pi.openSession(id)) {
                try (InputStream in = new FileInputStream(f); OutputStream out = s.openWrite("bitches.apk", 0, f.length())) {
                    byte[] buf = new byte[1 << 16]; int n;
                    while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
                    s.fsync(out);
                }
                Intent done = new Intent(a, UpdateReceiver.class);
                int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
                s.commit(PendingIntent.getBroadcast(a, id, done, flags).getIntentSender());
            }
            ready = null;
        } catch (Exception e) {
            Log.w(TAG, "install failed: " + e);
        }
    }

    static void download(String url, File to) throws Exception {
        HttpURLConnection c = open(url);
        try (InputStream in = c.getInputStream(); OutputStream out = new FileOutputStream(to)) {
            byte[] buf = new byte[1 << 16]; int n;
            while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
        } finally { c.disconnect(); }
    }

    static byte[] get(String url, int max) throws Exception {
        HttpURLConnection c = open(url);
        try (InputStream in = c.getInputStream()) {
            ByteArrayOutputStream b = new ByteArrayOutputStream();
            byte[] buf = new byte[8192]; int n;
            while ((n = in.read(buf)) > 0) { b.write(buf, 0, n); if (b.size() > max) throw new Exception("too big"); }
            return b.toByteArray();
        } finally { c.disconnect(); }
    }

    // GitHub release downloads redirect to another host; follow up to 5 hops
    static HttpURLConnection open(String url) throws Exception {
        for (int hop = 0; hop < 5; hop++) {
            HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
            c.setConnectTimeout(15000); c.setReadTimeout(30000);
            c.setInstanceFollowRedirects(false);
            c.setRequestProperty("Cache-Control", "no-cache");
            int code = c.getResponseCode();
            if (code >= 300 && code < 400) { url = new URL(new URL(url), c.getHeaderField("Location")).toString(); c.disconnect(); continue; }
            if (code != 200) { c.disconnect(); throw new Exception("http " + code); }
            return c;
        }
        throw new Exception("too many redirects");
    }

    static String sha256(File f) {
        try (InputStream in = new FileInputStream(f)) {
            MessageDigest d = MessageDigest.getInstance("SHA-256");
            byte[] buf = new byte[1 << 16]; int n;
            while ((n = in.read(buf)) > 0) d.update(buf, 0, n);
            StringBuilder sb = new StringBuilder();
            for (byte x : d.digest()) sb.append(String.format("%02x", x));
            return sb.toString();
        } catch (Exception e) { return ""; }
    }
}
