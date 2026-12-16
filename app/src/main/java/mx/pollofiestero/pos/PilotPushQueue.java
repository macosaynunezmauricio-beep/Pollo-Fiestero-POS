package mx.pollofiestero.pos;

import android.content.Context;
import android.content.SharedPreferences;
import com.google.firebase.auth.FirebaseAuth;
import com.google.firebase.auth.FirebaseUser;
import java.net.URI;
import java.net.URL;
import javax.net.ssl.HttpsURLConnection;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;
import org.json.JSONObject;

/** Pilot-only push. Failure cannot block or roll back a sale or Firestore sync. */
final class PilotPushQueue {
    private final FirebaseAuth auth;
    private final URL endpoint;
    private final SharedPreferences queue;
    private final AtomicBoolean busy=new AtomicBoolean();
    private final ExecutorService io=Executors.newSingleThreadExecutor();
    private volatile long nextAttempt;

    static PilotPushQueue fromConfig(Context ctx,FirebaseAuth auth,String value,boolean operativo) {
        try {
            URI u=new URI(value);
            String host=u.getHost();
            if(!"https".equals(u.getScheme())||host==null||
                !host.matches("pollo-fiestero-avisos-piloto\\.[a-z0-9-]+\\.workers\\.dev")||
                u.getPort()!=-1||u.getUserInfo()!=null||u.getQuery()!=null||u.getFragment()!=null||
                !(operativo?"/operativa/aviso":"/piloto/aviso").equals(u.getPath()))return null;
            return new PilotPushQueue(ctx,auth,u.toURL(),operativo);
        }catch(Exception invalid){return null;}
    }
    private PilotPushQueue(Context ctx,FirebaseAuth auth,URL endpoint,boolean operativo) {
        this.auth=auth;this.endpoint=endpoint;
        queue=ctx.getSharedPreferences(operativo?"avisos_caja_operativa":"avisos_caja_piloto",Context.MODE_PRIVATE);
    }
    void offer(String id,long rev,String state) {
        try{
            String key=id+":"+state;
            JSONObject data=new JSONObject().put("id",id).put("revision",rev).put("stage",state)
                .put("added",System.currentTimeMillis());
            queue.edit().putString(key,data.toString()).apply();
            flush();
        }catch(Exception ignored){}
    }
    void flush(){
        if(android.os.SystemClock.elapsedRealtime()<nextAttempt||!busy.compareAndSet(false,true))return;
        FirebaseUser user=auth.getCurrentUser();
        Map<String,?> entries=queue.getAll();
        if(user==null||entries.isEmpty()){busy.set(false);return;}
        user.getIdToken(false).addOnCompleteListener(task->{
            String token=task.isSuccessful()&&task.getResult()!=null?task.getResult().getToken():null;
            if(token==null){backoff(true);return;}
            io.execute(()->{
                boolean retry=false;
                try{
                    for(Map.Entry<String,?> entry:entries.entrySet()){
                        String k=entry.getKey();
                        String saved=entry.getValue() instanceof String?(String)entry.getValue():null;
                        if(saved==null){queue.edit().remove(k).apply();continue;}
                        JSONObject record;
                        try{record=new JSONObject(saved);}catch(Exception bad){queue.edit().remove(k).apply();continue;}
                        long age=System.currentTimeMillis()-record.optLong("added",0);
                        record.remove("added");
                        int result=age>10*60_000||age<0?409:send(token,record.toString());
                        if(result==202||result==400||result==403||result==409){
                            if(saved.equals(queue.getString(k,null)))queue.edit().remove(k).apply();
                        }else{retry=true;break;}
                    }
                }catch(Exception e){retry=true;}
                finally{backoff(retry);}
            });
        });
    }
    private void backoff(boolean retry) {
        nextAttempt=android.os.SystemClock.elapsedRealtime()+(retry?15_000:1_000);
        busy.set(false);
    }
    private int send(String token,String payload) throws Exception {
        HttpsURLConnection c=(HttpsURLConnection)endpoint.openConnection();
        c.setInstanceFollowRedirects(false);
        c.setConnectTimeout(5000);
        c.setReadTimeout(5000);
        c.setRequestMethod("POST");
        c.setRequestProperty("Authorization","Bearer "+token);
        c.setRequestProperty("Content-Type","application/json");
        c.setDoOutput(true);
        byte[] bytes=payload.getBytes(StandardCharsets.UTF_8);
        c.setFixedLengthStreamingMode(bytes.length);
        try {
            try(java.io.OutputStream out=c.getOutputStream()){out.write(bytes);}
            return c.getResponseCode();
        }finally{c.disconnect();}
    }
}
