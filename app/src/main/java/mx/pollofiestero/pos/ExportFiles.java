package mx.pollofiestero.pos;

import android.app.Activity;
import android.content.ClipData;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.widget.Toast;
import androidx.core.content.FileProvider;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.util.UUID;

/** Receives only app-generated files from the local, network-isolated WebView. */
public final class ExportFiles {
    static final int SAVE = 217;
    private final Activity activity;
    private final File directory;
    private File writing;
    private FileOutputStream stream;
    private File awaiting;

    ExportFiles(Activity activity, Bundle state) {
        this.activity = activity;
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
                !name.matches("[A-Za-z0-9_-]{1,120}\\.(xlsx|png|pdf)")) return false;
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
        if (stream == null) return false;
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
                "application/pdf" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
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

    private void message(String text) {
        activity.runOnUiThread(() -> Toast.makeText(activity, text, Toast.LENGTH_LONG).show());
    }
}
