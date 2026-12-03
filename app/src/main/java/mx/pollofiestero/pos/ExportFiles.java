package mx.pollofiestero.pos;

import android.app.Activity;
import android.content.ClipData;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.widget.Toast;
import androidx.core.content.FileProvider;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.io.InputStream;
import java.util.UUID;

/** Receives only app-generated files from the local, network-isolated WebView. */
public final class ExportFiles {
    static final int SAVE = 217, OPEN_BACKUP = 218;
    private static final int MAX_BACKUP = 32 * 1024 * 1024;
    private final Activity activity;
    private final File directory;
    private File writing;
    private FileOutputStream stream;
    private File awaiting;
    private final WebView webView;
    private boolean choosingBackup;
    private Uri backupUri;
    private InputStream backupInput;
    private int backupBytes;

    ExportFiles(Activity activity, Bundle state, WebView webView) {
        this.activity = activity;
        this.webView = webView;
        directory = new File(activity.getCacheDir(), "exports");
        if (state != null && state.getString("exportPath") != null) {
            awaiting = new File(state.getString("exportPath"));
        }
        File[] folders = directory.listFiles();
        if (folders != null) {
            long cutoff = System.currentTimeMillis() - 7L * 24 * 60 * 60 * 1000;
            for (File folder : folders) {
                File[] files = folder.listFiles();
                if (files != null && folder.lastModified() < cutoff) {
                    for (File file : files) if (!file.equals(awaiting)) file.delete();
                    folder.delete();
                }
            }
        }
    }

    synchronized void persist(Bundle state) {
        if (awaiting != null) state.putString("exportPath", awaiting.getAbsolutePath());
    }

    @JavascriptInterface public synchronized boolean begin(String name) {
        if (stream != null || awaiting != null || name == null ||
                !name.matches("[A-Za-z0-9_-]{1,120}\\.(xlsx|png|pdf|pfbackup)")) return false;
        File folder = new File(directory, UUID.randomUUID().toString());
        if (!folder.mkdirs()) return false;
        writing = new File(folder, name);
        try {
            stream = new FileOutputStream(writing);
            return true;
        } catch (IOException e) {
            cancel();
            return false;
        }
    }

    @JavascriptInterface public synchronized boolean append(String encoded) {
        if (stream == null || encoded == null || encoded.length() > 65536) return false;
        try {
            stream.write(Base64.decode(encoded, Base64.NO_WRAP));
            return true;
        } catch (IOException | IllegalArgumentException e) {
            cancel();
            return false;
        }
    }

    @JavascriptInterface public synchronized void cancel() {
        if (stream != null) try { stream.close(); } catch (IOException ignored) { }
        if (writing != null) writing.delete();
        stream = null;
        writing = null;
    }

    @JavascriptInterface public synchronized boolean finish(boolean share) {
        if (stream == null || (share && writing.getName().endsWith(".pfbackup"))) return false;
        try { stream.close(); } catch (IOException e) { cancel(); return false; }
        File file = writing;
        stream = null;
        writing = null;
        if (!share) awaiting = file;
        activity.runOnUiThread(() -> choose(file, share));
        return true;
    }

    private void choose(File file, boolean share) {
        String name = file.getName();
        String mime = name.endsWith(".png") ? "image/png" : name.endsWith(".pdf") ?
                "application/pdf" : name.endsWith(".pfbackup") ? "application/octet-stream" :
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
        try {
            if (share) {
                Uri uri = FileProvider.getUriForFile(activity, activity.getPackageName() + ".archivos", file);
                Intent send = new Intent(Intent.ACTION_SEND).setType(mime)
                        .putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                send.setClipData(ClipData.newRawUri(name, uri));
                activity.startActivity(Intent.createChooser(send, "Compartir recibo"));
            } else {
                Intent save = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                        .setType(mime).putExtra(Intent.EXTRA_TITLE, name);
                activity.startActivityForResult(save, SAVE);
            }
        } catch (RuntimeException e) {
            synchronized (this) { if (file.equals(awaiting)) awaiting = null; }
            file.delete();
            message("No se pudo abrir el selector de archivos.");
        }
    }

    void onResult(int resultCode, Intent data) {
        final File source;
        synchronized (this) { source = awaiting; awaiting = null; }
        if (source == null) return;
        if (resultCode != Activity.RESULT_OK || data == null || data.getData() == null) {
            source.delete();
            return;
        }
        Uri target = data.getData();
        new Thread(() -> {
            try (FileInputStream input = new FileInputStream(source);
                 OutputStream output = activity.getContentResolver().openOutputStream(target, "wt")) {
                if (output == null) throw new IOException("Destino no disponible");
                byte[] buffer = new byte[32768];
                int count;
                while ((count = input.read(buffer)) != -1) output.write(buffer, 0, count);
            } catch (IOException | RuntimeException e) {
                message("No se pudo guardar el archivo. Vuelve a intentarlo.");
                return;
            } finally {
                source.delete();
            }
            message("Archivo guardado.");
        }, "guardar-exportacion").start();
    }

    @JavascriptInterface public synchronized boolean openBackup() {
        if (choosingBackup || backupUri != null) return false;
        choosingBackup = true;
        activity.runOnUiThread(() -> {
            try {
                Intent open = new Intent(Intent.ACTION_OPEN_DOCUMENT)
                        .addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
                activity.startActivityForResult(open, OPEN_BACKUP);
            } catch (RuntimeException e) {
                onBackupResult(Activity.RESULT_CANCELED, null);
                message("No se pudo abrir el selector de respaldos.");
            }
        });
        return true;
    }

    synchronized void onBackupResult(int result, Intent data) {
        choosingBackup = false;
        Uri picked = data == null ? null : data.getData();
        boolean valid = result == Activity.RESULT_OK && picked != null &&
                "content".equals(picked.getScheme());
        if (valid) backupUri = picked;
        webView.evaluateJavascript("window.cajaBackupPicked && window.cajaBackupPicked(" + valid + ")", null);
    }

    @JavascriptInterface public synchronized String readBackupChunk() {
        if (backupUri == null) return null;
        try {
            if (backupInput == null) {
                backupInput = activity.getContentResolver().openInputStream(backupUri);
                if (backupInput == null) throw new IOException("Archivo no disponible");
            }
            byte[] chunk = new byte[32768];
            int read = backupInput.read(chunk);
            if (read == -1) { closeBackup(); return ""; }
            if (read <= 0 || (backupBytes += read) > MAX_BACKUP) throw new IOException("Tamaño de respaldo");
            return Base64.encodeToString(chunk, 0, read, Base64.NO_WRAP);
        } catch (IOException | RuntimeException e) {
            closeBackup();
            return null;
        }
    }

    @JavascriptInterface public synchronized void closeBackup() {
        if (backupInput != null) try { backupInput.close(); } catch (IOException ignored) { }
        backupInput = null;
        backupUri = null;
        backupBytes = 0;
    }

    private void message(String text) {
        activity.runOnUiThread(() -> Toast.makeText(activity, text, Toast.LENGTH_LONG).show());
    }
}
