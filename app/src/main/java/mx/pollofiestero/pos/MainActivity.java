package mx.pollofiestero.pos;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;
import android.os.Build;
import android.graphics.Insets;
import android.view.WindowInsets;
import android.widget.FrameLayout;
import android.window.OnBackInvokedDispatcher;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.net.Uri;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Collections;

public final class MainActivity extends Activity {
    private WebView caja;
    private ExportFiles exports;
    private ThermalPrinter printer;
    private PilotBridge repartoBridge;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        if ((getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0)
            WebView.setWebContentsDebuggingEnabled(true);
        caja = new WebView(this);
        WebSettings settings = caja.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowContentAccess(false);
        settings.setAllowFileAccess(false);
        caja.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String path = uri.getPath();
                if ("https".equals(uri.getScheme()) && "caja.invalid".equals(uri.getHost())
                        && path != null && path.matches("/(?:[a-z]+\\.(?:html|js|css)|img/[a-z][a-z0-9-]*\\.webp)")) {
                    String type = path.endsWith(".js") ? "application/javascript"
                            : path.endsWith(".css") ? "text/css"
                            : path.endsWith(".webp") ? "image/webp" : "text/html";
                    try {
                        return new WebResourceResponse(type, type.startsWith("image/") ? null : "UTF-8",
                                getAssets().open(path.substring(1)));
                    } catch (IOException ignored) {
                        // Return the same local 404 as for an unknown asset.
                    }
                }
                return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found",
                        Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return true;
            }
        });
        getWindow().setStatusBarColor(0xff33271e);
        getWindow().setNavigationBarColor(0xff33271e);
        if ("mx.pollofiestero.pos.caja".equals(getPackageName())) {
            printer = new ThermalPrinter(this, caja);
            caja.addJavascriptInterface(printer, "Termica");
        }
        exports = new ExportFiles(this, state, caja);
        caja.addJavascriptInterface(exports, "Archivos");
        if ("mx.pollofiestero.pos.caja.piloto".equals(getPackageName()))
            repartoBridge=new PilotBridge(this,caja,false);
        else if(BuildConfig.REPARTO_OPERATIVO && "mx.pollofiestero.pos.caja".equals(getPackageName()))
            repartoBridge=new PilotBridge(this,caja,true);
        if(repartoBridge!=null)caja.addJavascriptInterface(repartoBridge,"RepartoPiloto");
        FrameLayout content = new FrameLayout(this);
        content.setBackgroundColor(0xff33271e);
        content.addView(caja);
        if (Build.VERSION.SDK_INT >= 35) {
            content.setOnApplyWindowInsetsListener((view, insets) -> {
                Insets safe = insets.getInsets(WindowInsets.Type.systemBars()
                        | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                view.setPadding(safe.left, safe.top, safe.right, safe.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        setContentView(content);
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::handleCajaBack);
        }
        caja.loadUrl("https://caja.invalid/index.html");
    }

    @Override public void onRequestPermissionsResult(int code, String[] names, int[] results) {
        super.onRequestPermissionsResult(code, names, results);
        if (code == ThermalPrinter.ACCESS) caja.evaluateJavascript("Thermal.permission()", null);
    }

    @Override protected void onDestroy() {
        if (printer != null) printer.finish();
        super.onDestroy();
    }

    @Override protected void onSaveInstanceState(Bundle state) {
        super.onSaveInstanceState(state);
        exports.persist(state);
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request == ExportFiles.SAVE) exports.onResult(result, data);
        if (request == ExportFiles.OPEN_BACKUP) exports.onBackupResult(result, data);
        if (request == PilotBridge.SELECT_OP_CONFIG && repartoBridge!=null) repartoBridge.receiveProfile(result,data);
    }

    @Override public void onBackPressed() {
        handleCajaBack();
    }

    private void handleCajaBack() {
        caja.evaluateJavascript("window.posBack && window.posBack()", result -> {
            if (!"true".equals(result)) {
                if (Build.VERSION.SDK_INT >= 33) finishAfterTransition();
                else super.onBackPressed();
            }
        });
    }
}
