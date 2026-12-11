package dev.vitta.yingjiezhuan;

import android.app.AlertDialog;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.Base64;
import android.util.Log;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.ValueCallback;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import androidx.webkit.WebViewAssetLoader;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import androidx.activity.ComponentActivity;
import androidx.activity.OnBackPressedCallback;
import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.ByteArrayInputStream;
import java.io.InputStreamReader;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import org.json.JSONObject;

public final class MainActivity extends ComponentActivity {
    private static final String ORIGIN = "https://appassets.androidplatform.net";
    private static final int IMPORT_FILE = 1, EXPORT_FILE = 2;
    private static final int MAX_ARCHIVE_BYTES = 10 * 1024 * 1024;
    private WebView webView;
    private WebDavCredentialVault webDavCredentials;
    private ValueCallback<Uri[]> fileCallback;
    private byte[] pendingExport;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        webDavCredentials = new WebDavCredentialVault(this);
        webView = new WebView(this);
        webView.setBackgroundColor(0xff0c1430);
        setContentView(webView);
        webView.addJavascriptInterface(new OrientationBridge(), "AndroidOrientation");
        webView.addJavascriptInterface(new WebDavBridge(), "AndroidWebDav");
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setBlockNetworkLoads(true);
        WebViewAssetLoader assets = new WebViewAssetLoader.Builder()
            .addPathHandler("/", new WebViewAssetLoader.AssetsPathHandler(this)).build();
        String bridge = readBridge();
        webView.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (isLocal(uri)) {
                    WebResourceResponse response = assets.shouldInterceptRequest(uri);
                    if (response != null) return response;
                }
                return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found",
                    Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return !isLocal(request.getUrl());
            }
            @Override public void onPageFinished(WebView view, String url) {
                if (isLocal(Uri.parse(url))) view.evaluateJavascript(bridge, null);
            }
        });
        webView.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = callback;
                try {
                    Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT).setType("*/*")
                        .addCategory(Intent.CATEGORY_OPENABLE);
                    startActivityForResult(intent, IMPORT_FILE);
                } catch (Exception error) {
                    fileCallback.onReceiveValue(null);
                    fileCallback = null;
                    notice("无法打开文件选择器。");
                }
                return true;
            }
        });
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            WebViewCompat.addWebMessageListener(webView, "AndroidFiles", Collections.singleton(ORIGIN),
                (view, message, origin, mainFrame, reply) -> {
                    if (mainFrame && ORIGIN.equals(origin.toString())) exportFile(message.getData());
                });
            // The secure credential bridge is restricted to the packaged main document.
            WebViewCompat.addWebMessageListener(webView, "AndroidWebDavSecure", Collections.singleton(ORIGIN),
                (view, message, origin, mainFrame, reply) -> {
                    if (!mainFrame || !ORIGIN.equals(origin.toString()) || !((ORIGIN + "/index.html").equals(view.getUrl()))) return;
                    String raw = message.getData();
                    if (raw == null || raw.length() > 12 * 1024 * 1024) return;
                    new Thread(() -> {
                        try {
                            JSONObject command = new JSONObject(raw);
                            String id = command.getString("id");
                            if (!id.matches("[A-Za-z0-9-]{1,80}")) return;
                            Object result = secureWebDav(command);
                            String response = new JSONObject().put("id", id).put("result", result).toString();
                            runOnUiThread(() -> { if (!isDestroyed()) reply.postMessage(response); });
                        } catch (Exception ignored) { /* Unrecognized messages cannot retrieve any data. */ }
                    }, "webdav-secure").start();
                });
            if (WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
                WebViewCompat.addDocumentStartJavaScript(webView, bridge, Collections.singleton(ORIGIN));
            }
        } else {
            notice("请更新 Android System WebView，以支持存档导出和图片保存。");
        }
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override public void handleOnBackPressed() { handleBack(); }
        });
        webView.loadUrl(ORIGIN + "/index.html");
    }

    private boolean isLocal(Uri uri) {
        return "https".equals(uri.getScheme()) && "appassets.androidplatform.net".equals(uri.getAuthority());
    }

    private String readBridge() {
        try (BufferedReader reader = new BufferedReader(new InputStreamReader(
                getAssets().open("android-bridge.js"), StandardCharsets.UTF_8))) {
            StringBuilder script = new StringBuilder();
            String line;
            while ((line = reader.readLine()) != null) script.append(line).append('\n');
            return script.toString();
        } catch (Exception error) { throw new IllegalStateException("Missing Android file bridge", error); }
    }

    private final class OrientationBridge {
        @JavascriptInterface public void setOrientation(String orientation) {
            int requested = "landscape".equals(orientation)
                ? ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
                : "portrait".equals(orientation) ? ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT
                : ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED;
            if (requested != ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED) {
                runOnUiThread(() -> setRequestedOrientation(requested));
            }
        }
    }

    private Object secureWebDav(JSONObject command) throws Exception {
        String action = command.optString("action");
        String url = command.optString("url"), user = command.optString("username");
        switch (action) {
            case "state":
                boolean saved = false;
                if (!url.isEmpty() && !user.isEmpty()) {
                    try { saved = webDavCredentials.has(WebDavCredentialVault.scope(url, user)); }
                    catch (Exception ignored) { /* An invalid address has no credentials. */ }
                }
                return new JSONObject().put("storage", "native").put("saved", saved);
            case "forget":
                try { return webDavCredentials.forget(WebDavCredentialVault.scope(url, user)); }
                catch (Exception failure) { return false; }
            case "request":
                return webDavExchange(command.optString("method"), url, command.optString("authorization"),
                    command.optString("body"), command.optJSONObject("credential"));
            default:
                return JSONObject.NULL;
        }
    }

    private final class WebDavBridge {
        // Keep compatibility with older views, but never give the legacy JavaScript interface vault access.
        @JavascriptInterface public void request(String id, String method, String address, String authorization, String body) {
            if (id == null || !id.matches("[A-Za-z0-9-]{1,80}")) return;
            new Thread(() -> {
                JSONObject result = webDavExchange(method, address, authorization, body, null);
                runOnUiThread(() -> {
                    if (isDestroyed()) return;
                    String script = "window.__yjzWebDavResolve?.(" + JSONObject.quote(id) + "," + result.optInt("status") + "," +
                        JSONObject.quote(result.optString("body")) + "," + JSONObject.quote(result.optString("error")) + ")";
                    webView.evaluateJavascript(script, null);
                });
            }, "webdav-sync").start();
        }
    }

    private JSONObject webDavExchange(String method, String address, String authorization, String body, JSONObject credential) {
        int status = 0;
        String responseBody = "", errorMessage = "", credentialWarning = "";
        HttpURLConnection connection = null;
        try {
            if (address == null || address.length() > 2048) throw new IllegalArgumentException("WebDAV 地址无效。");
            Uri uri = Uri.parse(address);
            if (!("GET".equals(method) || "PUT".equals(method)) || !"https".equals(uri.getScheme()) ||
                    uri.getHost() == null || uri.getUserInfo() != null || uri.getFragment() != null || uri.getQuery() != null) {
                throw new IllegalArgumentException("WebDAV 地址无效。");
            }
            if (authorization == null) authorization = "";
            if (!authorization.isEmpty() && (authorization.length() > 4096 || !authorization.matches("Basic [A-Za-z0-9+/]+={0,2}"))) {
                throw new IllegalArgumentException("WebDAV 账号信息无效。");
            }
            if (body == null || ("GET".equals(method) && !body.isEmpty())) throw new IllegalArgumentException("WebDAV 请求内容无效。");
            String scope = null;
            boolean remember = false;
            if (credential != null) {
                String user = credential.getString("username");
                scope = WebDavCredentialVault.scope(address, user);
                if (authorization.isEmpty()) authorization = webDavCredentials.get(scope, user);
                else {
                    WebDavCredentialVault.verifyAuthorization(authorization, user);
                    remember = credential.optBoolean("remember");
                }
            }
            byte[] bytes = "PUT".equals(method) ? body.getBytes(StandardCharsets.UTF_8) : new byte[0];
            if (bytes.length > MAX_ARCHIVE_BYTES) throw new IllegalArgumentException("存档超过 10 MB，无法上传。");
            connection = (HttpURLConnection) new URL(address).openConnection();
            connection.setConnectTimeout(15000);
            connection.setReadTimeout(20000);
            connection.setInstanceFollowRedirects(false);
            connection.setUseCaches(false);
            connection.setRequestMethod(method);
            if (!authorization.isEmpty()) connection.setRequestProperty("Authorization", authorization);
            if ("PUT".equals(method)) {
                connection.setDoOutput(true);
                connection.setRequestProperty("Content-Type", "application/octet-stream");
                connection.setFixedLengthStreamingMode(bytes.length);
                try (OutputStream stream = connection.getOutputStream()) { stream.write(bytes); }
            }
            status = connection.getResponseCode();
            if (status >= 200 && status < 300) {
                if ("GET".equals(method)) {
                    try (InputStream stream = connection.getInputStream()) { responseBody = readWebDavBody(stream); }
                }
                if (scope != null && remember) {
                    try { webDavCredentials.save(scope, authorization); }
                    catch (Exception failure) { credentialWarning = "同步已完成，但系统未能保存密码。"; }
                }
            }
        } catch (Exception exception) {
            status = 0;
            errorMessage = exception instanceof IllegalArgumentException ? exception.getMessage() :
                "连接失败，请检查网络、地址和 HTTPS 证书。";
        } finally {
            if (connection != null) connection.disconnect();
        }
        JSONObject result = new JSONObject();
        try {
            result.put("status", status).put("body", responseBody).put("error", errorMessage);
            if (!credentialWarning.isEmpty()) result.put("credentialWarning", credentialWarning);
        } catch (org.json.JSONException ignored) { /* Fixed keys/values always encode. */ }
        return result;
    }

    private String readWebDavBody(InputStream stream) throws Exception {
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        byte[] buffer = new byte[8192];
        int read;
        while ((read = stream.read(buffer)) != -1) {
            if (output.size() + read > MAX_ARCHIVE_BYTES) throw new IllegalArgumentException("云端存档超过 10 MB，已拒绝下载。");
            output.write(buffer, 0, read);
        }
        return new String(output.toByteArray(), StandardCharsets.UTF_8);
    }

    private void exportFile(String message) {
        if (pendingExport != null) { notice("请先完成当前文件保存。"); return; }
        try {
            if (message == null || message.length() > 15 * 1024 * 1024) throw new IllegalArgumentException();
            JSONObject file = new JSONObject(message);
            byte[] bytes = Base64.decode(file.getString("data"), Base64.DEFAULT);
            if (bytes.length > 10 * 1024 * 1024) throw new IllegalArgumentException();
            String name = file.getString("name").replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_");
            if (name.trim().isEmpty() || name.length() > 160) throw new IllegalArgumentException();
            String mime = file.optString("mime", "application/octet-stream");
            if (!mime.startsWith("image/")) mime = "application/octet-stream";
            pendingExport = bytes;
            startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                .setType(mime).putExtra(Intent.EXTRA_TITLE, name), EXPORT_FILE);
        } catch (Exception error) {
            pendingExport = null;
            Log.e("Yingjiezhuan", "File export failed", error);
            notice("保存失败，请重试。");
        }
    }

    @Override public void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        Uri uri = result == RESULT_OK && data != null ? data.getData() : null;
        if (request == IMPORT_FILE && fileCallback != null) {
            fileCallback.onReceiveValue(uri == null ? null : new Uri[] { uri });
            fileCallback = null;
        }
        if (request == EXPORT_FILE) {
            byte[] bytes = pendingExport;
            pendingExport = null;
            if (uri == null || bytes == null) return;
            new Thread(() -> {
                try (OutputStream stream = getContentResolver().openOutputStream(uri)) {
                    if (stream == null) throw new IllegalStateException("No output stream");
                    stream.write(bytes);
                    runOnUiThread(() -> notice("文件已保存。"));
                } catch (Exception error) {
                    Log.e("Yingjiezhuan", "File write failed", error);
                    runOnUiThread(() -> notice("保存失败，请检查存储空间后重试。"));
                }
            }, "save-file").start();
        }
    }

    private void handleBack() {
        webView.evaluateJavascript("(() => { const d = document.querySelector('dialog[open]');"
            + "if (d) { d.close(); return true; }"
            + "if (document.querySelector('#menu:not([hidden]),#save-list:not([hidden]),#guide:not([hidden]),#trainer:not([hidden]),#gate:not([hidden]),#talk:not([hidden])')) {"
            + "document.dispatchEvent(new KeyboardEvent('keydown', {key:'Escape',bubbles:true})); return true; } return false; })()",
            handled -> { if (!"true".equals(handled)) new AlertDialog.Builder(this).setTitle("退出游戏？")
                .setMessage("退出前请确认已存档。").setNegativeButton("继续游戏", null)
                .setPositiveButton("退出", (dialog, which) -> finish()).show(); });
    }

    @Override public void onWindowFocusChanged(boolean focus) {
        super.onWindowFocusChanged(focus);
        if (!focus) return;
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController controller = getWindow().getInsetsController();
            if (controller != null) {
                controller.hide(WindowInsets.Type.systemBars());
                controller.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            }
        } else getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_FULLSCREEN
            | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
    }
    @Override protected void onPause() { webView.onPause(); webView.pauseTimers(); super.onPause(); }
    @Override protected void onResume() { super.onResume(); webView.onResume(); webView.resumeTimers(); }
    @Override protected void onDestroy() {
        if (fileCallback != null) fileCallback.onReceiveValue(null);
        webView.destroy();
        super.onDestroy();
    }
    private void notice(String text) { Toast.makeText(this, text, Toast.LENGTH_LONG).show(); }
}
