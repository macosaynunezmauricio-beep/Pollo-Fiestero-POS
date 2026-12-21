package mx.pollofiestero.pos;

import android.Manifest;
import android.app.Activity;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothSocket;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;

/** Only paired printers selected on this device. Never discover or send to an arbitrary MAC. */
public final class ThermalPrinter {
    static final int ACCESS = 4417;
    private static final UUID SPP = UUID.fromString("00001101-0000-1000-8000-00805f9b34fb");
    private final Activity activity;
    private final WebView view;
    private final SharedPreferences prefs;
    private final ThreadPoolExecutor queue = new ThreadPoolExecutor(1, 1, 15, TimeUnit.SECONDS,
            new ArrayBlockingQueue<>(24));

    ThermalPrinter(Activity host, WebView web) {
        activity = host;
        view = web;
        prefs = host.getSharedPreferences("impresoraLocal", Context.MODE_PRIVATE);
        queue.allowCoreThreadTimeOut(true);
    }

    private boolean allowed() {
        return Build.VERSION.SDK_INT < 31 ||
                activity.checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) == PackageManager.PERMISSION_GRANTED;
    }

    @JavascriptInterface public void permitir() {
        if (!allowed()) activity.runOnUiThread(() -> activity.requestPermissions(
                new String[]{Manifest.permission.BLUETOOTH_CONNECT}, ACCESS));
    }

    private BluetoothAdapter adapter() {
        BluetoothManager manager = activity.getSystemService(BluetoothManager.class);
        return manager == null ? null : manager.getAdapter();
    }

    private String name(BluetoothDevice device) {
        String name = device.getName();
        String address = device.getAddress();
        return (name == null ? "Bluetooth" : name)+" · "+address.substring(address.length()-5);
    }

    @JavascriptInterface public String estado() {
        try {
            JSONArray devices = new JSONArray();
            JSONObject result = new JSONObject().put("active", automatica()).put("allowed", allowed())
                    .put("label", prefs.getString("label", "")).put("devices", devices);
            BluetoothAdapter bt = adapter();
            if (allowed() && bt != null && bt.isEnabled()) {
                for (BluetoothDevice d : bt.getBondedDevices()) {
                    if (d.getType() != BluetoothDevice.DEVICE_TYPE_LE)
                        devices.put(new JSONObject().put("id", d.getAddress()).put("name", name(d)));
                }
            }
            return result.toString();
        } catch (Exception e) {
            return "{\"allowed\":false,\"devices\":[]}";
        }
    }

    @JavascriptInterface public boolean elegir(String id) {
        if ("".equals(id)) return prefs.edit().clear().commit();
        try {
            BluetoothAdapter bt = adapter();
            if (bt != null && allowed()) for (BluetoothDevice d : bt.getBondedDevices()) {
                if (d.getAddress().equals(id) && d.getType() != BluetoothDevice.DEVICE_TYPE_LE)
                    return prefs.edit().putString("address", id).putString("label", name(d)).commit();
            }
        } catch (SecurityException ignored) {}
        return false;
    }

    @JavascriptInterface public boolean automatica() {
        return prefs.contains("address");
    }

    @JavascriptInterface public boolean imprimir(String folio, String receipt, String order) {
        if (!automatica() || !allowed() || folio == null || !folio.matches("[0-9]{1,16}") ||
                receipt == null || order == null || receipt.length()+order.length()>65000) return false;
        final String address = prefs.getString("address", "");
        try {
            queue.execute(() -> {
                boolean sent = false;
                try {
                    BluetoothAdapter bt = adapter();
                    if (allowed() && bt != null && bt.isEnabled() && address.equals(prefs.getString("address", ""))) {
                        BluetoothDevice device = bt.getRemoteDevice(address);
                        if (device.getBondState() == BluetoothDevice.BOND_BONDED) {
                            try (BluetoothSocket socket = device.createRfcommSocketToServiceRecord(SPP)) {
                                socket.connect();
                                OutputStream out = socket.getOutputStream();
                                ticket(out, receipt);
                                ticket(out, order);
                                out.flush();
                                sent = true;
                            }
                        }
                    }
                } catch (IOException | RuntimeException ignored) {
                    // Do not replay an uncertain partial print. Reprints are explicitly marked.
                }
                String callback = "Thermal.result('" + folio + "'," + sent + ")";
                view.post(() -> {
                    if (!activity.isDestroyed()) view.evaluateJavascript(callback, null);
                });
            });
            return true;
        } catch (RuntimeException e) {
            return false;
        }
    }

    private static void ticket(OutputStream out, String text) throws IOException {
        out.write(new byte[]{27,64}); // ESC @
        for (String line : text.split("\n")) {
            String clean = line.replaceAll("[^ -~]", "?");
            boolean large = clean.matches("FOLIO [0-9]{1,10}");
            if (large) out.write(new byte[]{29,33,17});
            out.write(clean.getBytes(StandardCharsets.US_ASCII));
            out.write(10);
            if (large) out.write(new byte[]{29,33,0});
        }
        out.write(new byte[]{10,10,10,10,29,86,0}); // Feed and cut where supported.
    }

    void finish() {
        queue.shutdown();
    }
}
