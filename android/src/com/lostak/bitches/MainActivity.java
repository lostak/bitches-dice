package com.lostak.bitches;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.res.Configuration;
import android.graphics.Insets;
import android.os.Build;
import android.os.Bundle;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.LinearLayout;
import android.widget.TextView;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Map;

/**
 * Bitches: the page in www/ from the APK in a WebView, so it plays with no signal. The game is kept in a file of its
 * own, which survives updates. No lambdas here: the build uses Ubuntu's dx, which cannot convert them.
 */
public class MainActivity extends Activity {
    static final String HOST = "appassets.androidplatform.net";

    WebView web;
    TextView banner;
    Updater updater;
    boolean typing;              // keyboard open: the banner gives its space to the names
    int top, bottom;             // status bar / notch and navigation bar, in px

    @Override protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        if (saved == null) code = codeIn(getIntent());
        // the phone goes around the table: it must not fall asleep while somebody thinks
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        web = new WebView(this);
        web.setBackgroundColor(0xFF12060D);
        root.addView(web, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        banner = new TextView(this);
        banner.setBackgroundColor(0xFFFFF1DC);
        banner.setTextColor(0xFF2A0710);
        banner.setTextSize(15);
        banner.setVisibility(View.GONE);
        root.addView(banner, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        setContentView(root);
        insets(root);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setTextZoom(100);      // the page itself makes its letters as big as the phone asks for, see fontScale
        web.setHapticFeedbackEnabled(false);
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                if (HOST.equals(r.getUrl().getHost())) return serve(String.valueOf(r.getUrl().getLastPathSegment()));
                return respond(404, "text/plain", new ByteArrayInputStream(new byte[0]));
            }
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return !HOST.equals(r.getUrl().getHost()); }
            @Override public void onPageFinished(WebView v, String url) { pushInsets(); }
            // the page's process was killed (low memory): start again, everything is already saved
            @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) { recreate(); return true; }
        });
        web.addJavascriptInterface(new Phone(this), "BitchesApp");
        updater = new Updater(this);
        web.loadUrl("https://" + HOST + "/index.html");
    }

    // a room's code from the web page (bitches://join/KTRWP); only five plain letters ever reach the page
    volatile String code = "";
    static String codeIn(Intent i) {
        android.net.Uri u = i == null ? null : i.getData();
        String c = u == null || !"bitches".equals(u.getScheme()) ? null : u.getLastPathSegment();
        return c != null && c.matches("[A-Za-z]{5}") ? c.toUpperCase(java.util.Locale.ROOT) : "";
    }
    @Override protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        String c = codeIn(i);
        if (c.length() > 0) web.evaluateJavascript("window.appJoin&&appJoin('" + c + "')", null);
    }

    // bigger letters chosen while the app is open: the page asks for the new size as it starts again, with the game kept
    float scale = 0;
    @Override public void onConfigurationChanged(Configuration c) {
        super.onConfigurationChanged(c);
        if (scale != 0 && scale != c.fontScale) web.reload();
        scale = c.fontScale;
    }

    WebResourceResponse serve(String name) {
        String type = name.endsWith(".html") ? "text/html" : name.endsWith(".css") ? "text/css" : name.endsWith(".js") ? "text/javascript" : name.endsWith(".woff2") ? "font/woff2" : "application/octet-stream";
        try { return respond(200, type, getAssets().open("www/" + name)); }
        catch (IOException e) { return respond(404, "text/plain", new ByteArrayInputStream(new byte[0])); }
    }

    static WebResourceResponse respond(int code, String type, InputStream in) {
        Map<String, String> h = new HashMap<String, String>();
        h.put("Cache-Control", "no-cache");
        return new WebResourceResponse(type, type.startsWith("text/") ? "utf-8" : null, code, code == 200 ? "OK" : "Not Found", h, in);
    }

    // Edge to edge: the table fills the whole screen, and the page keeps words and buttons clear of the bars, whose
    // heights it gets as CSS variables. The keyboard and the banner are handled here.
    void insets(final View root) {
        if (Build.VERSION.SDK_INT < 30) { layoutBanner(); return; }
        getWindow().setDecorFitsSystemWindows(false);
        root.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
            @Override public WindowInsets onApplyWindowInsets(View v, WindowInsets wi) {
                Insets bars = wi.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                int ime = wi.getInsets(WindowInsets.Type.ime()).bottom;
                top = bars.top;
                typing = ime > bars.bottom;
                showOrHide();
                bottom = typing ? 0 : bars.bottom;
                root.setPadding(bars.left, 0, bars.right, typing ? ime : 0);
                layoutBanner();
                return WindowInsets.CONSUMED;
            }
        });
    }

    void showOrHide() { banner.setVisibility(typing || banner.length() == 0 ? View.GONE : View.VISIBLE); }

    void layoutBanner() {
        banner.setPadding(dp(16), dp(14), dp(16), dp(14) + bottom);
        pushInsets();
    }

    void pushInsets() {
        if (Build.VERSION.SDK_INT < 30) return;
        float d = getResources().getDisplayMetrics().density;
        int b = banner.getVisibility() == View.VISIBLE ? 0 : bottom;
        web.evaluateJavascript("{const e=document.documentElement;if(e){e.style.setProperty('--nat-t','" + (int) Math.ceil(top / d) + "px');e.style.setProperty('--nat-b','" + (int) Math.ceil(b / d) + "px')}window.appInsets&&appInsets()}", null);
    }

    @Override protected void onResume() { super.onResume(); web.onResume(); updater.onForeground(); }
    @Override protected void onPause() { web.onPause(); super.onPause(); }
    @Override protected void onStop() { super.onStop(); updater.onBackground(); }
    @Override protected void onDestroy() { web.destroy(); super.onDestroy(); }

    @Override public void onBackPressed() {
        web.evaluateJavascript("!!(window.appBack&&appBack())", new ValueCallback<String>() {
            @Override public void onReceiveValue(String handled) { if (!"true".equals(handled)) moveTaskToBack(true); }
        });
    }

    int dp(int v) { return Math.round(v * getResources().getDisplayMetrics().density); }

    long versionCode() {
        try {
            PackageInfo p = getPackageManager().getPackageInfo(getPackageName(), 0);
            return Build.VERSION.SDK_INT >= 28 ? p.getLongVersionCode() : p.versionCode;
        } catch (Exception e) { return 0; }
    }

    void showBanner(final String text, final View.OnClickListener tap) {
        runOnUiThread(new Runnable() {
            @Override public void run() {
                banner.setText(text == null ? "" : text);
                banner.setOnClickListener(tap);
                showOrHide();
                pushInsets();
            }
        });
    }

    /** window.BitchesApp: the saved game (on disk before save() returns), the motor, and the phone's letter size. */
    static class Phone {
        final File file, part;
        final MainActivity app;
        final Vibrator motor;
        Phone(MainActivity a) { app = a; File dir = a.getFilesDir(); file = new File(dir, "game.json"); part = new File(dir, "game.json.part"); motor = (Vibrator) a.getSystemService(Context.VIBRATOR_SERVICE); }

        @JavascriptInterface public synchronized String load() {
            try { return new String(java.nio.file.Files.readAllBytes(file.toPath()), "UTF-8"); } catch (IOException e) { return ""; }
        }

        @JavascriptInterface public synchronized void save(String json) throws IOException {
            try (FileOutputStream out = new FileOutputStream(part)) { out.write(json.getBytes("UTF-8")); }
            if (!part.renameTo(file)) throw new IOException("could not replace game.json");
        }

        @JavascriptInterface public void buzz(int ms, int strength) {
            if (motor == null || !motor.hasVibrator()) return;
            int s = motor.hasAmplitudeControl() ? Math.max(1, Math.min(255, strength)) : VibrationEffect.DEFAULT_AMPLITUDE;
            motor.vibrate(VibrationEffect.createOneShot(Math.max(1, Math.min(200, ms)), s));
        }

        /** The code this app was opened with, once. */
        @JavascriptInterface public String joinCode() { String c = app.code; app.code = ""; return c; }

        @JavascriptInterface public void share(final String text) {
            app.runOnUiThread(new Runnable() {
                @Override public void run() {
                    Intent i = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text);
                    app.startActivity(Intent.createChooser(i, null));
                }
            });
        }

        @JavascriptInterface public float fontScale() { return app.scale = app.getResources().getConfiguration().fontScale; }
    }
}
