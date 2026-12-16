const PROJECT="pollofiesterorepartidor";
const GOOGLE_TOKEN="https://oauth2.googleapis.com/token";
const FCM_SCOPE="https://www.googleapis.com/auth/firebase.messaging";
const ORDER=/^caja-piloto-[a-zA-Z0-9-]{8,80}$/;
const REAL_ORDER=/^caja-operativa-[a-zA-Z0-9-]{8,80}$/;
const UID=/^[a-zA-Z0-9_-]{10,128}$/;
const FOLIO=/^[0-9]{4,10}$/;
const STAGES={preparando:"nuevo",listo:"listo"};
const TTL=24*60*60*1000;
const response=(status)=>new Response(null,{status,headers:{"cache-control":"no-store"}});
// Keep redirects unfollowed on older Workers compatibility dates; every outbound call rejects non-2xx.
const NO_REDIRECT="manual";
const enc=new TextEncoder();
const OAUTH_CODES=new Set(["invalid_grant","invalid_client","invalid_scope","unauthorized_client"]);
const FCM_CODES=new Set(["UNREGISTERED","SENDER_ID_MISMATCH","PERMISSION_DENIED","INVALID_ARGUMENT","QUOTA_EXCEEDED","UNAVAILABLE","INTERNAL","UNAUTHENTICATED"]);
const warn=(stage,status,code)=>console.warn("pilot_push",stage,status??"-",code??"-");
async function upstreamCode(response,stage){
  try{
    const info=await response.json();
    if(stage==="oauth")return OAUTH_CODES.has(info?.error)?info.error:"other";
    const detail=info?.error?.details?.find?.(item=>item?.["@type"]==="type.googleapis.com/google.firebase.fcm.v1.FcmError")?.errorCode;
    const v=detail??info?.error?.status;
    return FCM_CODES.has(v)?v:"other";
  }catch{return "other";}
}
const b64=(data)=>btoa(String.fromCharCode(...data)).replace(/=+$/,"").replace(/\+/g,"-").replace(/\//g,"_");
const json64=(x)=>b64(enc.encode(JSON.stringify(x)));

function readRoutingClaim(auth){
  try{
    if(!/^Bearer [A-Za-z0-9_.-]{30,4096}$/.test(auth))return null;
    const raw=auth.split(".")[1].replace(/-/g,"+").replace(/_/g,"/");
    const c=JSON.parse(atob(raw));
    return c.aud===PROJECT&&c.iss==="https://securetoken.google.com/"+PROJECT&&UID.test(c.sub)&&
      c.firebase?.sign_in_provider==="anonymous"?c.sub:null;
  }catch{return null;}
}
async function getDoc(path,authorization){
  // Firebase verifies the ID token and enforces the existing pilot grant. The decoded claim never grants access.
  const r=await fetch("https://firestore.googleapis.com/v1/projects/"+PROJECT+"/databases/(default)/documents/"+path,
    {headers:{authorization},signal:AbortSignal.timeout(5000),redirect:NO_REDIRECT});
  return r.ok?(await r.json()).fields:null;
}
async function boundedBody(req){
  if(!req.headers.get("content-type")?.startsWith("application/json")||!req.body)return null;
  const rd=req.body.getReader(), decode=new TextDecoder(); let n=0, s="";
  while(true){
    const {value,done}=await rd.read();
    if(done)break;
    n+=value.byteLength;
    if(n>500){await rd.cancel();return null;}
    s+=decode.decode(value,{stream:true});
  }
  try{return JSON.parse(s+decode.decode());}catch{return null;}
}
export function candidate(body,real=false){
  if(!body||Object.keys(body).sort().join(",")!=="id,revision,stage"||
      typeof body.id!=="string"||!(real?REAL_ORDER:ORDER).test(body.id)||!Object.hasOwn(STAGES,body.stage)||
      !Number.isSafeInteger(body.revision)||body.revision<1)return null;
  return {id:body.id,revision:body.revision,stage:body.stage};
}
export function noticeFor(evt,fields,uid,now){
  const actual=Number(fields?.revision?.integerValue), created=Number(fields?.creadoMs?.integerValue);
  const folio=fields?.folio?.stringValue;
  if(!UID.test(uid)||fields?.riderUid?.stringValue!==uid||fields?.estado?.stringValue!==evt.stage||
    !FOLIO.test(folio)||!Number.isSafeInteger(actual)||actual<evt.revision||
    !Number.isSafeInteger(created)||created>now+5*60_000||now-created>TTL)return null;
  const kind=STAGES[evt.stage];
  return {eventId:evt.id+":"+kind,riderUid:uid,kind,folio};
}
export function fcmPayload(data, token){
  // Data-only: Android chooses the wording, validates the signed-in user and deduplicates retries.
  return {message:{token,data:{eventId:data.eventId,kind:data.kind,folio:data.folio,riderUid:data.riderUid},
    android:{priority:"HIGH",ttl:"300s"}}};
}
let oauth;
async function accessToken(env){
  const now=Math.floor(Date.now()/1000);
  if(oauth&&oauth.expires>now+90)return oauth.token;
  const config=JSON.parse(env.FCM_SERVICE_ACCOUNT_JSON);
  if(config.project_id!==PROJECT||typeof config.client_email!=="string"||
    !config.client_email.endsWith("@"+PROJECT+".iam.gserviceaccount.com"))throw Error("invalid credentials");
  const pkcs8=Uint8Array.from(atob(config.private_key.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g,"")),c=>c.charCodeAt(0));
  const key=await crypto.subtle.importKey("pkcs8",pkcs8,{name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},false,["sign"]);
  const claims=json64({alg:"RS256",typ:"JWT"})+"."+json64({iss:config.client_email,scope:FCM_SCOPE,aud:GOOGLE_TOKEN,iat:now,exp:now+3600});
  const sig=b64(new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5",key,enc.encode(claims))));
  const r=await fetch(GOOGLE_TOKEN,{method:"POST",body:new URLSearchParams({
    grant_type:"urn:ietf:params:oauth:grant-type:jwt-bearer",assertion:claims+"."+sig
  }),signal:AbortSignal.timeout(5000),redirect:NO_REDIRECT});
  if(!r.ok){warn("oauth",r.status,await upstreamCode(r,"oauth"));throw Error("auth rejected");}
  const parsed=await r.json();
  if(typeof parsed.access_token!=="string")throw Error("invalid access");
  oauth={token:parsed.access_token,expires:now+Math.min(3600,Number(parsed.expires_in)||0)};
  return oauth.token;
}
export default {
  async fetch(req,env){
    const path=new URL(req.url).pathname, real=path==="/operativa/aviso";
    if(req.method!=="POST"||(!real&&path!=="/piloto/aviso"))return response(404);
    const target=real?env.OPERATIVA_RIDER_UID:env.PILOT_RIDER_UID;
    const device=real?env.OPERATIVA_FCM_TOKEN:env.PILOT_FCM_TOKEN;
    if(real&&env.OPERATIVA_ENABLED!=="1")return response(404);
    if(!UID.test(target||"")||!device||!env.FCM_SERVICE_ACCOUNT_JSON||!env.NOTICE_ONCE)return response(503);
    const auth=req.headers.get("authorization")||"", uid=readRoutingClaim(auth);
    if(!uid)return response(401);
    let step="read_body";
    try{
      const evt=candidate(await boundedBody(req),real);
      if(!evt)return response(400);
      step="firestore_grant";
      const grant=await getDoc((real?"cajasOperativas/":"cajaPiloto/")+uid,auth);
      if(grant?.riderUid?.stringValue!==target||(real&&grant?.enabled?.booleanValue!==true))return response(403);
      step="firestore_order";
      const fields=await getDoc((real?"repartoOperativo/":"reparto/")+evt.id,auth);
      if(real&&fields?.cajaUid?.stringValue!==uid)return response(403);
      const data=noticeFor(evt,fields,target,Date.now());
      if(!data)return response(409);
      step="dispatch";
      const service=env.NOTICE_ONCE.get(env.NOTICE_ONCE.idFromName(data.eventId));
      return await service.fetch("https://event.local/send",{method:"POST",body:JSON.stringify(data)});
    }catch{warn(step);return response(503);}
  }
};
export class NoticeOnce {
  constructor(ctx,env){this.ctx=ctx;this.env=env;this.pending=null;}
  fetch(req){
    if(!this.pending)this.pending=this.deliver(req).finally(()=>{this.pending=null;});
    return this.pending;
  }
  async deliver(req){
    let step="dedup_read";
    try{
      if(await this.ctx.storage.get("sent"))return response(202);
      const data=await req.json();
      const real=typeof data?.eventId==="string"&&data.eventId.startsWith("caja-operativa-");
      if(real&&(this.env.OPERATIVA_ENABLED!=="1"||data.riderUid!==this.env.OPERATIVA_RIDER_UID||!this.env.OPERATIVA_FCM_TOKEN))return response(403);
      const targetDevice=real?this.env.OPERATIVA_FCM_TOKEN:this.env.PILOT_FCM_TOKEN;
      step="oauth_or_key";
      const auth=await accessToken(this.env);
      step="fcm_request";
      const r=await fetch("https://fcm.googleapis.com/v1/projects/"+PROJECT+"/messages:send",
        {method:"POST",headers:{authorization:"Bearer "+auth,"content-type":"application/json"},
          body:JSON.stringify(fcmPayload(data,targetDevice)),signal:AbortSignal.timeout(6000),redirect:NO_REDIRECT});
      if(!r.ok){warn("fcm",r.status,await upstreamCode(r,"fcm"));return response(503);}
      step="dedup_write";
      await this.ctx.storage.put("sent",true);
      await this.ctx.storage.setAlarm(Date.now()+2*TTL);
      return response(202);
    }catch{warn(step);return response(503);}
  }
  async alarm(){await this.ctx.storage.deleteAll();}
}
