'use strict';
const Pilot = (() => {
  const stages = {active:'preparando', ready:'listo', delivered:'entregado', void:'anulado'};
  const isReal=()=>bridge()?.modo?.()==='operativo';
  function project(s,real=isReal()) {
    if (s?.delivery?.type !== 'delivery' || !stages[s.stage] ||
        !/^[a-z0-9-]{8,80}$/i.test(s.orderId)||!Number.isSafeInteger(s.id)||s.id<1||
        !Array.isArray(s.audit)||!s.audit.length) return null;
    const createdMs=Date.parse(s.time);
    const cobrarCentavos=Model.paid(s)||s.stage==='void'?0:s.total;
    if (!Number.isSafeInteger(createdMs)||createdMs<=0||
        !Number.isSafeInteger(cobrarCentavos)||cobrarCentavos<0||cobrarCentavos>1000000) return null;
    const event={id:(real?'caja-operativa-':'caja-piloto-')+s.orderId, folio:String(s.id).padStart(4,'0'),
      estado:stages[s.stage], revision:s.audit.length, creadoMs:createdMs, cobrarCentavos};
    if(real&&['active','ready'].includes(s.stage)){
      const clean=(v,n)=>typeof v==='string'?v.trim().slice(0,n):'';
      event.colonia=clean(s.delivery.zone||s.delivery.colonia,100);
      if(!event.colonia)return null;
      // La bandeja instalada (0.2.2) lee el domicilio como texto. Solo su
      // copia lleva la indicación de espera y el contacto para esta entrega.
      const pending=!Model.hasAddress(s.delivery);
      if(pending){
        event.estado='preparando';
        event.direccion=s.stage==='ready'?'Listo en cocina · Dirección pendiente':'Dirección pendiente · Espera a Caja';
      }else event.direccion=clean(s.delivery.address,300).replace(/\s+/g,' ');
      if(typeof s.deliveryPhone==='string'&&/^[0-9]{10}$/.test(s.deliveryPhone))
        event.direccion+='\nTeléfono de entrega · '+s.deliveryPhone;
      event.referencias=clean(s.delivery.reference,160);
    }
    if(s.stage==='delivered'){
      const delivered=[...s.audit].reverse().find(x=>x?.kind==='delivered');
      const entregadoMs=Date.parse(delivered?.time);
      const comisionCentavos=Model.feeOf(s.delivery);
      if(Number.isSafeInteger(entregadoMs)&&entregadoMs>=createdMs&&comisionCentavos>=0&&comisionCentavos<=100000){
        event.resumen={entregadoMs,dia:Model.localDay(delivered.time),comisionCentavos};
      }
    }
    return event;
  }
  let busy=false, start=false, pending=0, message='', button, interval=null, timeout=null, serial=0;
  function bridge(){return typeof window==='undefined'?undefined:window.RepartoPiloto;}
  function isOnline(){
    const b=bridge();
    return typeof b?.tieneInternet==='function'?b.tieneInternet():navigator.onLine!==false;
  }
  function paint(){
    if (!button) return;
    const state=bridge()?.estado()||'sin-config';
    const labels={'sin-config':'Sin configurar','sin-vinculo':'Vincular','autenticando':'Vinculando…','comprobando':'Comprobando conexión…','pendiente':'Reintentar','esperando':'Autorizar dispositivo','autorizar-envio':'Activar reparto real','listo':'Conectada'};
    const label=isReal()&&state==='sin-config'?'Cargar perfil':state!=='sin-config'&&!isOnline()
      ? (pending?'Se enviará al reconectar':'Sin internet')
      : (message||(labels[state]||'Sin configurar'));
    document.querySelector('#navMore')?.classList.toggle('unsent',pending>0);
    button.textContent='Reparto · '+label+(pending?' · '+pending+' sin enviar':'');
  }
  // Reintentar una revisión fallida después de las demás, sin bloquear la fila.
  const failedUntil=new Map();
  let sending='';
  function deferCurrent(){
    failedUntil.set(sending,Date.now()+5000);
    busy=false;message='En espera de envío';paint();
  }
  async function pump() {
    if(!start||busy)return;
    const b=bridge(); if(!b)return;
    let startedSend=false;
    try {
      const entries=await Storage.pilotPending();
      pending=entries.length;
      if(!isOnline())return;
      b.reintentarAvisos?.();
      if(b.estado()==='pendiente')b.revalidarSiPendiente?.();
      if(b.estado()!=='listo'||!entries.length||busy)return;
      const now=Date.now();
      for(const [key,until] of failedUntil)if(until<=now)failedUntil.delete(key);
      const next=entries.find(e=>!failedUntil.has(e.id+':'+e.revision));
      if(!next){message='En espera de envío';return;}
      const token=String(++serial);
      sending=next.id+':'+next.revision;
      busy=true;startedSend=true;
      timeout=setTimeout(()=>{
        if(token!==String(serial)||!busy)return;
        serial++;deferCurrent();pump();
      },14000);
      message='Enviando…';
      b.enviar(token,JSON.stringify(next));
    }catch{
      if(startedSend){clearTimeout(timeout);deferCurrent();}
      else if(!busy)message='Pendiente';
    }
    finally{paint();}
  }
  function mount(){
    if(start||!bridge())return;
    start=true; button=document.createElement('button'); button.id='pilotStatus'; button.type='button';
    button.addEventListener('click',()=>{
      if(isOnline()||bridge().estado()==='sin-config'){message='';bridge().vincular();}
      paint();
    });
    document.querySelector('#moreDelivery').append(button);
    if(!isReal()){
      const label=document.querySelector('header .brand small');
      if(label.dataset)label.dataset.pilot='true';
      label.textContent='ENSAYO DE CAJA · SOLO PEDIDOS FICTICIOS';
      document.title='El Pollo Fiestero · Ensayo de reparto';
    }
    window.pilotChanged=()=>{message='';paint();pump();};
    window.pilotAck=async(token,id,revision,ok)=>{
      if(token!==String(serial)||!busy)return;
      clearTimeout(timeout);
      try{
        if(ok){await Storage.pilotAck(id,revision);message='';}
        else deferCurrent();
      }catch{deferCurrent();}
      finally{busy=false;paint();pump();}
    };
    window.addEventListener('offline',paint);
    window.addEventListener('online',()=>{paint();pump();});
    interval=setInterval(()=>{paint();pump();},5000);
    window.addEventListener('pagehide',()=>clearInterval(interval),{once:true});
    paint(); pump();
  }
  return {project,mount,pump,isReal,prepareNew:()=>isReal()&&!!bridge()?.operativaPreparada?.(),enabled:()=>!!bridge()};
})();
