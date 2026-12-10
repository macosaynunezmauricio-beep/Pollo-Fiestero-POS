'use strict';
const Pilot = (() => {
  const stages = {active:'preparando', ready:'listo', delivered:'entregado', void:'anulado'};
  function project(s) {
    if (s?.delivery?.type !== 'delivery' || !stages[s.stage] ||
        !/^[a-z0-9-]{8,80}$/i.test(s.orderId)||!Number.isSafeInteger(s.id)||s.id<1||
        !Array.isArray(s.audit)||!s.audit.length) return null;
    const createdMs=Date.parse(s.time);
    const cobrarCentavos=Model.paid(s)||s.stage==='void'?0:s.total;
    if (!Number.isSafeInteger(createdMs)||createdMs<=0||
        !Number.isSafeInteger(cobrarCentavos)||cobrarCentavos<0||cobrarCentavos>1000000) return null;
    return {id:'caja-piloto-'+s.orderId, folio:String(s.id).padStart(4,'0'),
      estado:stages[s.stage], revision:s.audit.length, creadoMs:createdMs, cobrarCentavos};
  }
  let busy=false, start=false, pending=0, message='', button, interval=null, timeout=null, serial=0;
  function bridge(){return window.RepartoPiloto;}
  function paint(){
    if (!button) return;
    const state=bridge()?.estado()||'sin-config';
    const labels={'sin-config':'Sin configurar','sin-vinculo':'Vincular','autenticando':'Vinculando…','pendiente':'Reintentar','esperando':'Autorizar dispositivo','listo':'Conectada'};
    button.textContent='Reparto · '+(message||(labels[state]||'Sin configurar'))+(pending?' · '+pending+' sin enviar':'');
  }
  async function pump() {
    if(!start||busy)return;
    const b=bridge(); if(!b)return;
    try {
      const entries=await Storage.pilotPending();
      pending=entries.length;
      if(b.estado()!=='listo'||!entries.length||busy)return;
      const next=entries[0], token=String(++serial);
      busy=true;
      timeout=setTimeout(()=>{
        if(token!==String(serial)||!busy)return;
        busy=false; serial++; message='Esperando conexión'; paint();
      },14000);
      b.enviar(token,JSON.stringify(next));
    }catch{busy=false;message='Pendiente';}
    finally{paint();}
  }
  function mount(){
    if(start||!bridge())return;
    start=true; button=document.createElement('button'); button.id='pilotStatus'; button.type='button';
    button.addEventListener('click',()=>{message='';bridge().vincular();paint();});
    document.querySelector('header nav').append(button);
    document.querySelector('header .brand small').textContent='CAJA PILOTO · NO USAR PARA VENTAS';
    document.title='El Pollo Fiestero · Caja piloto';
    window.pilotChanged=()=>{message='';paint();pump();};
    window.pilotAck=async(token,id,revision,ok)=>{
      if(token!==String(serial)||!busy)return;
      clearTimeout(timeout);
      try{
        if(ok){await Storage.pilotAck(id,revision);message='';}
        else message='En espera de envío';
      }finally{busy=false;paint();if(ok)pump();}
    };
    window.addEventListener('online',pump);
    interval=setInterval(pump,5000);
    window.addEventListener('pagehide',()=>clearInterval(interval),{once:true});
    paint(); pump();
  }
  return {project,mount,pump,enabled:()=>!!bridge()};
})();
