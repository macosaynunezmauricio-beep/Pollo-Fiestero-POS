import test from "node:test";
import assert from "node:assert/strict";
import worker,{candidate,noticeFor,fcmPayload} from "./worker.mjs";
const now=1_800_000_000_000, uid="reparto-piloto-42";
const evt={id:"caja-piloto-12345678",revision:2,stage:"listo"};
const doc={revision:{integerValue:"2"},creadoMs:{integerValue:String(now-60_000)},estado:{stringValue:"listo"},folio:{stringValue:"0046"},riderUid:{stringValue:uid},direccion:{stringValue:"Privado"}};
test("entrada cerrada y solo datos simulados",()=>{
  assert.deepEqual(candidate(evt),evt);
  for(const invalid of [{...evt,id:"pedido-real"}, {...evt,stage:"entregado"}, {...evt,token:"inyectado"}, {...evt,revision:"2"}])assert.equal(candidate(invalid),null);
});
test("un aviso sin direcciones, cobros ni texto impuesto por Caja",()=>{
  const data=noticeFor(evt,doc,uid,now);
  assert.deepEqual(fcmPayload({...data,direccion:"Privado"},"dispositivo"),{message:{token:"dispositivo",data:{eventId:"caja-piloto-12345678:listo",riderUid:uid,kind:"listo",folio:"0046"},android:{priority:"HIGH",ttl:"300s"}}});
  assert.equal(noticeFor(evt,doc,"otro-reparto",now),null);
  assert.equal(noticeFor(evt,{...doc,estado:{stringValue:"anulado"}},uid,now),null);
  assert.equal(noticeFor({...evt,revision:3},doc,uid,now),null);
  assert.equal(noticeFor(evt,doc,uid,now+25*60*60*1000),null);
});
test("servidor apagado si faltan secretos, y no acepta anónimos sin autenticación",async()=>{
  const request=new Request("https://test.example/piloto/aviso",{method:"POST"});
  assert.equal((await worker.fetch(request,{})).status,503);
  assert.equal((await worker.fetch(request,{PILOT_RIDER_UID:uid,PILOT_FCM_TOKEN:"x",FCM_SERVICE_ACCOUNT_JSON:"x",NOTICE_ONCE:{}})).status,401);
});

test("despacho simulado valida el permiso real y la etapa antes de enviar",async(t)=>{
  const fakeToken="x."+Buffer.from(JSON.stringify({aud:"pollofiesterorepartidor",iss:"https://securetoken.google.com/pollofiesterorepartidor",sub:"caja-simulada",firebase:{sign_in_provider:"anonymous"}})).toString("base64url")+".x";
  const make=()=>new Request("https://test.example/piloto/aviso",{method:"POST",headers:{"content-type":"application/json",authorization:"Bearer "+fakeToken},body:JSON.stringify(evt)});
  let rider=uid, state="listo", dispatched=[], redirected=false;
  t.mock.method(globalThis,"fetch",async (url,init)=>{
    assert.equal(init.headers.authorization,"Bearer "+fakeToken);
    assert.equal(init.redirect,"manual", "august Workers compatibility does not support error mode");
    if(redirected)return new Response(null,{status:302,headers:{location:"https://example.test/no-credentials"}});
    if(url.endsWith("/cajaPiloto/caja-simulada"))return Response.json({fields:{riderUid:{stringValue:rider}}});
    if(url.endsWith("/reparto/"+evt.id))return Response.json({fields:{...doc,estado:{stringValue:state},creadoMs:{integerValue:String(Date.now()-1000)}}});
    assert.fail(url);
  });
  const env={PILOT_RIDER_UID:uid,PILOT_FCM_TOKEN:"registro-falso",FCM_SERVICE_ACCOUNT_JSON:"falso",
    NOTICE_ONCE:{idFromName: x=>x,get: x=>({fetch: async (url,opts)=>{
      dispatched.push([x,JSON.parse(opts.body)]);
      return new Response(null,{status:202});
    }})}};
  assert.equal((await worker.fetch(make(),env)).status,202);
  assert.equal(dispatched[0][0],evt.id+":listo");
  assert.equal(dispatched[0][1].direccion,undefined);
  state="anulado";
  assert.equal((await worker.fetch(make(),env)).status,409);
  rider="otra-cuenta-piloto";
  assert.equal((await worker.fetch(make(),env)).status,403);
  redirected=true;
  rider=uid;
  assert.equal((await worker.fetch(make(),env)).status,403);
  assert.equal(dispatched.length,1);
});

test("diagnóstico registra solo la etapa, nunca secretos ni excepciones",async(t)=>{
  const {NoticeOnce}=await import("./worker.mjs");
  const lines=[];
  t.mock.method(console,"warn",(...args)=>lines.push(args));
  const state={storage:{get:async()=>false}};
  const notice=new NoticeOnce(state,{FCM_SERVICE_ACCOUNT_JSON:"no-mostrar-clave-de-prueba"});
  const request=new Request("https://example.test/send",{method:"POST",body:JSON.stringify({folio:"0099",direccion:"no-mostrar-direccion"})});
  assert.equal((await notice.deliver(request)).status,503);
  assert.deepEqual(lines,[["pilot_push","oauth_or_key","-","-"]]);
});

test("operativa está apagada por defecto y jamás usa token, folio o permiso de piloto",async(t)=>{
  const realId="caja-operativa-12345678";
  const fakeToken="x."+Buffer.from(JSON.stringify({aud:"pollofiesterorepartidor",iss:"https://securetoken.google.com/pollofiesterorepartidor",sub:"caja-simulada",firebase:{sign_in_provider:"anonymous"}})).toString("base64url")+".x";
  const req=(channel,id)=>new Request("https://test.example/"+channel+"/aviso",{method:"POST",headers:{"content-type":"application/json",authorization:"Bearer "+fakeToken},body:JSON.stringify({...evt,id})});
  let received=[];
  const env={PILOT_RIDER_UID:uid,PILOT_FCM_TOKEN:"demo",FCM_SERVICE_ACCOUNT_JSON:"falso",
    OPERATIVA_RIDER_UID:"rider-operativo",OPERATIVA_FCM_TOKEN:"real",
    NOTICE_ONCE:{idFromName:x=>x,get:x=>({fetch:async(url,opts)=>{received.push(JSON.parse(opts.body));return new Response(null,{status:202});}})}};
  assert.equal((await worker.fetch(req("operativa",realId),env)).status,404);
  env.OPERATIVA_ENABLED="1";
  assert.equal((await worker.fetch(req("operativa",evt.id),env)).status,400);
  assert.equal((await worker.fetch(req("piloto",realId),env)).status,400);
  let enabled=false, assigned="otra-caja";
  const calls=[];
  t.mock.method(globalThis,"fetch",async(url)=>{
    calls.push(url);
    if(url.endsWith("/cajasOperativas/caja-simulada"))return Response.json({fields:{riderUid:{stringValue:"rider-operativo"},enabled:{booleanValue:enabled}}});
    if(url.endsWith("/repartoOperativo/"+realId))return Response.json({fields:{...doc,cajaUid:{stringValue:assigned},riderUid:{stringValue:"rider-operativo"},creadoMs:{integerValue:String(Date.now()-1000)}}});
    assert.fail(url);
  });
  assert.equal((await worker.fetch(req("operativa",realId),env)).status,403);
  enabled=true;
  assert.equal((await worker.fetch(req("operativa",realId),env)).status,403);
  assigned="caja-simulada";
  assert.equal((await worker.fetch(req("operativa",realId),env)).status,202);
  assert.deepEqual(Object.keys(received[0]).sort(),["eventId","folio","kind","riderUid"]);
  assert.equal(received[0].riderUid,"rider-operativo");
  assert.ok(calls.every(c=>!/\/reparto\/|\/cajaPiloto\//.test(c)));
  env.OPERATIVA_FCM_TOKEN="";
  assert.equal((await worker.fetch(req("operativa",realId),env)).status,503);
});
