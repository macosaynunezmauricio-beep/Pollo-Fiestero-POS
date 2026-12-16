package mx.pollofiestero.pos;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.net.ConnectivityManager;
import android.net.NetworkCapabilities;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import com.google.firebase.FirebaseApp;
import com.google.firebase.FirebaseOptions;
import com.google.firebase.auth.FirebaseAuth;
import com.google.firebase.auth.FirebaseUser;
import com.google.firebase.firestore.DocumentReference;
import com.google.firebase.firestore.FirebaseFirestore;
import com.google.firebase.firestore.FirebaseFirestoreSettings;
import com.google.firebase.firestore.MemoryCacheSettings;
import com.google.firebase.firestore.Source;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.Arrays;
import java.util.HashMap;
import java.io.ByteArrayOutputStream;
import java.util.concurrent.atomic.AtomicBoolean;
import org.json.JSONObject;

final class PilotBridge {
    private final Activity activity;
    private final WebView web;
    private final boolean operativo;
    private final android.content.SharedPreferences permissions;
    private String grantCollection(){return operativo?"cajasOperativas":"cajaPiloto";}
    private String ordersCollection(){return operativo?"repartoOperativo":"reparto";}
    private String summaryCollection(){return operativo?"resumenOperativo":"resumenPiloto";}
    private String cajaTitle(){return operativo?"Caja principal":"Caja piloto";}
    private static String limit(String value,int max){return value.trim().substring(0,Math.min(value.trim().length(),max));}
    @JavascriptInterface public String modo(){return operativo?"operativo":"piloto";}
    @JavascriptInterface public boolean operativaPreparada(){return operativo&&auth!=null&&
        auth.getCurrentUser()!=null&&auth.getCurrentUser().getUid().equals(permissions.getString("optInUid",null));}
    private FirebaseAuth auth;
    private PilotPushQueue push;
    private FirebaseFirestore store;
    private volatile String estado="sin-config";
    private volatile String rider;
    private final AtomicBoolean inflight=new AtomicBoolean();

    PilotBridge(Activity a, WebView w,boolean real) {
        activity=a; web=w; operativo=real;
        permissions=a.getSharedPreferences("reparto_operativo_control",Context.MODE_PRIVATE);
        String appName=operativo?"caja-operativa":"caja-piloto";
        try (InputStream input=a.getAssets().open(operativo?"operativa-config.json":"pilot-config.json")) {
            ByteArrayOutputStream bytes=new ByteArrayOutputStream();
            byte[] chunk=new byte[4096]; for(int n;(n=input.read(chunk))!=-1;)bytes.write(chunk,0,n);
            JSONObject cfg=new JSONObject(new String(bytes.toByteArray(), StandardCharsets.UTF_8));
            if (!"pollofiesterorepartidor".equals(cfg.getString("projectId"))) return;
            FirebaseApp app;
            try { app=FirebaseApp.getInstance(appName); }
            catch (IllegalStateException missing) {
                app=FirebaseApp.initializeApp(a,new FirebaseOptions.Builder()
                    .setProjectId(cfg.getString("projectId")).setApiKey(cfg.getString("apiKey"))
                    .setApplicationId(cfg.getString("appId")).build(),appName);
            }
            auth=FirebaseAuth.getInstance(app);
            push=PilotPushQueue.fromConfig(a.getApplicationContext(),auth,cfg.optString(operativo?"operativaPushEndpoint":"pilotPushEndpoint"),operativo);
            if(operativo&&push==null){auth=null;return;}
            store=FirebaseFirestore.getInstance(app);
            store.setFirestoreSettings(new FirebaseFirestoreSettings.Builder()
                .setLocalCacheSettings(MemoryCacheSettings.newBuilder().build()).build());
            estado="sin-vinculo";
            FirebaseUser user=auth.getCurrentUser();
            if(user!=null){
                if(tieneInternet()){estado="comprobando";check(user,false);}
                else estado="pendiente";
            }
        } catch(Exception ignored) {
            // Unconfigured artifacts cannot send or request a Firebase session.
        }
    }

    @JavascriptInterface public String estado(){ return estado; }

    @JavascriptInterface public boolean tieneInternet() {
        ConnectivityManager manager=activity.getSystemService(ConnectivityManager.class);
        if(manager==null) return true;
        NetworkCapabilities caps=manager.getNetworkCapabilities(manager.getActiveNetwork());
        return caps!=null&&caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED);
    }

    // Retry checking an existing device grant; never create a session automatically.
    @JavascriptInterface public void revalidarSiPendiente() {
        activity.runOnUiThread(()->{
            if(auth==null||!"pendiente".equals(estado)||!tieneInternet())return;
            FirebaseUser user=auth.getCurrentUser();
            if(user!=null){estado="comprobando";changed();check(user,false);}
        });
    }

    @JavascriptInterface public void vincular() {
        activity.runOnUiThread(()-> {
            if(auth==null||store==null||"sin-config".equals(estado)) {
                new AlertDialog.Builder(activity).setTitle(cajaTitle()+" sin configurar")
                    .setMessage("Esta copia no puede enviar pedidos a Firebase.").setPositiveButton("Cerrar",null).show();
                return;
            }
            if("autenticando".equals(estado)||"comprobando".equals(estado)) return;
            FirebaseUser user=auth.getCurrentUser();
            estado="autenticando"; changed();
            if(user!=null){check(user,true);return;}
            auth.signInAnonymously().addOnCompleteListener(t->{
                FirebaseUser u=auth.getCurrentUser();
                if(!t.isSuccessful()||u==null){estado="pendiente";changed();return;}
                check(u,true);
            });
        });
    }

    private void check(FirebaseUser user,boolean visible) {
        store.collection(grantCollection()).document(user.getUid()).get(Source.SERVER)
            .addOnCompleteListener(t->{
                rider=null;
                if(t.isSuccessful()&&t.getResult().exists()){
                    try {String target=t.getResult().getString("riderUid");
                        if((!operativo||Boolean.TRUE.equals(t.getResult().getBoolean("enabled")))&&target!=null&&target.matches("[a-zA-Z0-9_-]{10,128}")) rider=target;
                    }catch(RuntimeException ignored){}
                }
                if(operativo&&t.isSuccessful()&&rider==null)permissions.edit().remove("optInUid").apply();
                if(rider!=null)estado=operativo&&!operativaPreparada()?"autorizar-envio":"listo";
                else if(t.isSuccessful())estado="esperando";
                else estado="pendiente";
                changed();
                if(visible&&operativo&&rider!=null&&!operativaPreparada()){
                    new AlertDialog.Builder(activity).setTitle("Activar reparto real")
                      .setMessage("Solo se compartirán los domicilios nuevos con el repartidor autorizado. No se enviarán pedidos anteriores.")
                      .setPositiveButton("Activar",(d,i)->{
                        if(auth.getCurrentUser()!=null && user.getUid().equals(auth.getCurrentUser().getUid())&&rider!=null){
                            permissions.edit().putString("optInUid",user.getUid()).apply();estado="listo";changed();
                        }
                      }).setNegativeButton("Ahora no",null).show();
                }
                if(visible&&rider==null){
                    String uid=user.getUid();
                    new AlertDialog.Builder(activity).setTitle("Código de "+cajaTitle())
                        .setMessage("Comparte este código de dispositivo para autorizar esta instalación. No es una contraseña.\n\n"+uid)
                        .setPositiveButton("Copiar código",(d,i)->{
                            ClipboardManager cm=(ClipboardManager)activity.getSystemService(Context.CLIPBOARD_SERVICE);
                            cm.setPrimaryClip(ClipData.newPlainText(cajaTitle(),uid));
                        }).setNegativeButton("Cerrar",null).show();
                }
            });
    }

    @JavascriptInterface public void reintentarAvisos() {
        if(push!=null&&"listo".equals(estado)&&tieneInternet())push.flush();
    }

    @JavascriptInterface public void enviar(String token,String raw) {
        if(!token.matches("[0-9]{1,12}")||raw.length()>3000)return;
        activity.runOnUiThread(()->{
            String id="";long revision=0;boolean acquired=false;
            try{
                JSONObject j=new JSONObject(raw);
                id=j.getString("id");revision=j.getLong("revision");
                String folio=j.getString("folio"), status=j.getString("estado"), uid=rider;
                long created=j.getLong("creadoMs"), amount=j.getLong("cobrarCentavos");
                if(uid==null||!"listo".equals(estado)||(operativo&&!operativaPreparada())||!id.matches((operativo?"caja-operativa-":"caja-piloto-")+"[a-zA-Z0-9-]{8,80}")||
                    !folio.matches("[0-9]{4,10}")||!Arrays.asList("preparando","listo","entregado","anulado").contains(status)||
                    revision<1||created<1||amount<0||amount>1000000||!inflight.compareAndSet(false,true)){
                    ack(token,id,revision,false);return;
                }
                acquired=true;
                DocumentReference ref=store.collection(ordersCollection()).document(id);
                DocumentReference summary=store.collection(summaryCollection()).document(uid).collection("entregas").document(id);
                final String key=id; final long rev=revision;
                Map<String,Object> history=null;
                JSONObject details=j.optJSONObject("resumen");
                if("entregado".equals(status)&&details!=null){
                    long delivered=details.getLong("entregadoMs"), commission=details.getLong("comisionCentavos");
                    String day=details.getString("dia");
                    if(delivered<created||commission<0||commission>100000||
                       !day.equals(java.time.Instant.ofEpochMilli(delivered).atZone(java.time.ZoneId.of("America/Merida")).toLocalDate().toString())){
                        inflight.set(false);ack(token,id,revision,false);return;
                    }
                    history=new HashMap<>();
                    history.put("folio",folio);
                    history.put("entregadoMs",delivered);
                    history.put("dia",day);
                    history.put("comisionCentavos",commission);
                    history.put("porCobrarCentavos",amount);
                }
                final Map<String,Object> report=history;
                Map<String,Object> fields=new HashMap<>();
                boolean activeOrder=status.equals("preparando")||status.equals("listo");
                String colonia=operativo?(activeOrder?limit(j.optString("colonia"),100):""):"Colonia de prueba";
                String direccion=operativo?(activeOrder?limit(j.optString("direccion"),400):""):"Domicilio ficticio · no entregar";
                String referencias=operativo?(activeOrder?limit(j.optString("referencias"),160):""):"Caja piloto · pedido simulado";
                if(operativo&&activeOrder&&(direccion.isEmpty()||colonia.isEmpty())){
                    inflight.set(false);ack(token,id,revision,false);return;
                }
                Object[] pairs={"folio",folio,"estado",status,"revision",rev,"creadoMs",created,
                    "cobrarCentavos",amount,"riderUid",uid,"colonia",colonia,
                    "direccion",direccion,"referencias",referencias};
                for(int i=0;i<pairs.length;i+=2)fields.put((String)pairs[i],pairs[i+1]);
                if(operativo){
                    FirebaseUser self=auth.getCurrentUser();
                    if(self==null){inflight.set(false);ack(token,id,revision,false);return;}
                    fields.put("cajaUid",self.getUid());
                }
                store.runTransaction(tx->{
                    com.google.firebase.firestore.DocumentSnapshot prior=tx.get(ref);
                    Long old=prior.getLong("revision");
                    boolean notify=false;
                    if(old==null||old<rev){
                        notify=("preparando".equals(status)&&old==null)||
                          ("listo".equals(status)&&!"listo".equals(prior.getString("estado")));
                        tx.set(ref,fields);
                        if(report!=null)tx.set(summary,report);
                        else if("anulado".equals(status)&&"entregado".equals(prior.getString("estado")))tx.delete(summary);
                    }
                    return notify;
                }).addOnCompleteListener(t->{
                    // A separate queue keeps notification errors out of the checkout path.
                    if(t.isSuccessful()&&Boolean.TRUE.equals(t.getResult())&&push!=null)push.offer(key,rev,status);
                    inflight.set(false);ack(token,key,rev,t.isSuccessful());
                });
            } catch(Exception invalid){
                // Only clear after this invocation acquired the native send slot.
                if(acquired)inflight.set(false);
                ack(token,id,revision,false);
            }
        });
    }

    private void changed(){activity.runOnUiThread(()->web.evaluateJavascript("window.pilotChanged?.()",null));}
    private void ack(String token,String id,long revision,boolean success){
        web.evaluateJavascript("window.pilotAck?.("+JSONObject.quote(token)+","+JSONObject.quote(id)+","+revision+","+success+")",null);
    }
}
