package cn.meshdesk.viewer;

import android.app.Activity;
import android.content.Intent;
import android.content.ClipData;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.*;
import android.database.Cursor;
import android.provider.OpenableColumns;
import android.util.Base64;
import org.json.JSONObject;
import java.io.*;
import java.util.*;

public final class ViewerActivity extends Activity {
    private ValueCallback<Uri[]> pending;
    private WebView view;
    private boolean ready;
    private final List<Uri> waiting = new ArrayList<>();
    private final FileBridge bridge = new FileBridge();

    private static class Source {
        final Uri uri;
        InputStream input;
        long bytes;
        Source(Uri uri) { this.uri = uri; }
    }

    private final class FileBridge {
        private final Map<String, Source> sources = new HashMap<>();
        synchronized String register(Uri uri) {
            String id = UUID.randomUUID().toString();
            sources.put(id, new Source(uri));
            return id;
        }
        @JavascriptInterface public synchronized String name(String id) {
            Source source = sources.get(id);
            if (source == null) return "STL";
            Uri uri = source.uri;
            if ("content".equals(uri.getScheme())) {
                try (Cursor c = getContentResolver().query(uri,
                        new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
                    if (c != null && c.moveToFirst() && !c.isNull(0)) return c.getString(0);
                } catch (RuntimeException ignored) { }
            }
            return uri.getLastPathSegment() == null ? "STL" : uri.getLastPathSegment();
        }
        @JavascriptInterface public synchronized String read(String id) {
            Source source = sources.get(id);
            if (source == null) return "!";
            try {
                if (source.input == null) source.input = getContentResolver().openInputStream(source.uri);
                if (source.input == null) return "!";
                byte[] buffer = new byte[192 * 1024];
                int n = source.input.read(buffer);
                if (n < 0) return "";
                source.bytes += n;
                if (source.bytes > 64L * 1024 * 1024 || n == 0) return "!";
                return Base64.encodeToString(buffer, 0, n, Base64.NO_WRAP);
            } catch (IOException | RuntimeException e) { return "!"; }
        }
        @JavascriptInterface public synchronized void close(String id) {
            Source s = sources.remove(id);
            if (s != null && s.input != null) {
                try { s.input.close(); } catch (IOException ignored) { }
            }
        }
        synchronized void closeAll() {
            for (String id : new ArrayList<>(sources.keySet())) close(id);
        }
    }

    private void receive(Intent intent) {
        if (!Intent.ACTION_VIEW.equals(intent.getAction())) return;
        Uri uri = intent.getData();
        if (uri == null) return;
        if ("file".equals(uri.getScheme())) {
            // Accept legacy paths only from shared storage.
            try {
                String path = uri.getPath();
                if (path == null) return;
                String canonical = new File(path).getCanonicalPath();
                if (!canonical.startsWith("/storage/")) return;
                uri = Uri.fromFile(new File(canonical));
            } catch (IOException e) { return; }
        } else if (!"content".equals(uri.getScheme())) return;
        waiting.add(uri);
        dispatchFiles();
    }

    private void dispatchFiles() {
        if (!ready) return;
        for (Uri uri : waiting) {
            String id = JSONObject.quote(bridge.register(uri));
            view.evaluateJavascript("openExternal(" + id + ",StlInput.name(" + id + "))", null);
        }
        waiting.clear();
    }
    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        receive(intent);
    }
    @Override protected void onDestroy() {
        bridge.closeAll();
        view.removeJavascriptInterface("StlInput");
        view.destroy();
        super.onDestroy();
    }
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().setStatusBarColor(0xff163d33);
        getWindow().setNavigationBarColor(0xff163d33);
        view = new WebView(this);
        view.addJavascriptInterface(bridge, "StlInput");
        view.getSettings().setJavaScriptEnabled(true);
        view.getSettings().setAllowFileAccess(false);
        view.getSettings().setAllowContentAccess(true);
        view.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView w, WebResourceRequest r) {
                Uri uri = r.getUrl();
                String path = uri.getPath();
                if ("https".equals(uri.getScheme()) && "appassets.androidplatform.net".equals(uri.getHost())
                        && path != null && path.matches("/(?:vendor/)?[a-zA-Z0-9._-]+")) {
                    String mime = path.endsWith(".js") ? "application/javascript" :
                            path.endsWith(".wasm") ? "application/wasm" :
                            path.endsWith(".css") ? "text/css" : "text/html";
                    try {
                        return new WebResourceResponse(mime, path.endsWith(".wasm") ? null : "UTF-8",
                                getAssets().open(path.substring(1)));
                    } catch (IOException ignored) { }
                }
                return super.shouldInterceptRequest(w,r);
            }
            @Override public void onPageFinished(WebView w, String url) {
                ready = "https://appassets.androidplatform.net/index.html".equals(url);
                dispatchFiles();
            }
            @Override public boolean shouldOverrideUrlLoading(WebView w, WebResourceRequest r) { return true; }
        });
        view.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView w, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (pending != null) pending.onReceiveValue(null);
                pending = callback;
                Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType("*/*");
                i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                try { startActivityForResult(i, 1); }
                catch (android.content.ActivityNotFoundException e) { pending.onReceiveValue(null); pending = null; }
                return true;
            }
        });
        setContentView(view);
        receive(getIntent());
        view.loadUrl("https://appassets.androidplatform.net/index.html");
    }
    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request != 1 || pending == null) return;
        LinkedHashSet<Uri> files = new LinkedHashSet<>();
        if (result == RESULT_OK && data != null) {
            ClipData clip = data.getClipData();
            if (clip != null) for (int i=0; i<clip.getItemCount(); i++) files.add(clip.getItemAt(i).getUri());
            if (data.getData() != null) files.add(data.getData());
        }
        files.remove(null);
        pending.onReceiveValue(files.isEmpty() ? null : files.toArray(new Uri[0]));
        pending = null;
    }
}
