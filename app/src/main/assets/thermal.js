'use strict';
// Ambas copias se construyen desde un único folio ya guardado. La impresión es
// independiente del cobro y nunca vuelve a escribir la venta.
const Thermal=(()=>{
  const native=()=>typeof Termica==='undefined'?null:Termica;
  const ascii=text=>String(text).replaceAll('¼','1/4').replaceAll('½','1/2').replaceAll('¾','3/4')
    .replaceAll('×','x').replaceAll('·','-').normalize('NFD').replace(/\p{M}/gu,'')
    .replace(/[^\x20-\x7e]/g,' ').replace(/\s+/g,' ').trim();
  function wrap(value,width=32){
    const out=[];
    let line=ascii(value);
    while(line.length>width){
      const space=line.lastIndexOf(' ',width),end=space>0?space:width;
      out.push(line.slice(0,end));line=line.slice(end).trimStart();
    }
    if(line)out.push(line);
    return out;
  }
  function copies(t,model,format,reprint=false){
    const id=String(t.id).padStart(4,'0'),rule='-'.repeat(32);
    const when=new Intl.DateTimeFormat('es-MX',{timeZone:'America/Merida',dateStyle:'short',hourCycle:'h23',timeStyle:'short'}).format(new Date(t.time));
    const heading=title=>['EL POLLO FIESTERO',title,'FOLIO '+id,...(reprint?['REIMPRESION']:[]),ascii(when),rule];
    const receipt=heading('CLIENTE - PAGADO'),kitchen=heading('COMANDA - MOSTRADOR');
    for(const p of t.items){
      const qty=p.qty+' x '+p.name+(model.isBulk(p.id)?' ('+p.grams+' g c/u)':'');
      receipt.push(...wrap(qty+'  '+format(p.price*p.qty)));
      kitchen.push(...wrap(qty));
      if(model.inHand(p))kitchen.push(...wrap('En mano: '+model.inHand(p)+'. No volver a surtir.'));
    }
    receipt.push(rule,'TOTAL MXN '+format(t.total));
    for(const [i,p] of model.payments(t).entries()){
      receipt.push(...wrap(t.extraPayments?(i?'Extra ':'Inicial ')+p.method+' '+format(p.amount):p.method));
      if(p.method==='Efectivo'&&Number.isSafeInteger(p.received))
        receipt.push('Recibido '+format(p.received),'Cambio '+format(p.change||0));
    }
    receipt.push('Recibo sin valor fiscal');
    if(model.kitchenNote(t.kitchenNote))kitchen.push(rule,'NOTA',...wrap(t.kitchenNote));
    kitchen.push(rule,model.stage(t)==='delivered'?'PAGADO - ENTREGADO':'PAGADO - POR ENTREGAR');
    return [receipt,kitchen].map(lines=>lines.join('\n'));
  }
  const valid=t=>t&&Model.reportable(t)&&t.delivery?.type!=='delivery'&&Number.isSafeInteger(t.id);
  const action=t=>valid(t)?`<button class="secondary" data-tickets="${t.id}">Tickets</button>`:'';
  let message='',preview;
  const failures=new Set();
  function status(){
    const s=$('#printState');
    if(s)s.textContent=failures.size?'Revisar impresión · '+[...failures].join(', '):message;
  }
  function result(id,success){
    if(success)failures.delete(id);else failures.add(id);
    message=success?'Enviado a impresora · '+id:'Falló la impresión · '+id;
    status();
    if(!success)notice('Revisa el folio '+id+' en Tickets. No vuelvas a cobrar.');
  }
  function send(t,reprint){
    if(!valid(t))return false;
    let accepted=false;
    try{
      const [client,kitchen]=copies(t,Model,money,reprint);
      accepted=!!native()?.imprimir(folio(t),client,kitchen);
    }catch{}
    if(!accepted){result(folio(t),false);return false;}
    message='En cola · '+folio(t);status();return true;
  }
  function onPaid(t){
    if(!valid(t))return;
    try{if(native()?.automatica())send(t,false);}
    catch{result(folio(t),false);}
  }
  function settings(){
    const device=native();
    const state=device?JSON.parse(device.estado()):{};
    const help='<p class="hint">Dos copias al cobrar en mostrador. Para activar la impresión, vincula una térmica Bluetooth clásico ESC/POS en Android.</p>';
    let actions='';
    if(!device)actions='<p>En esta prueba puedes abrir Tickets para ver el recibo y la comanda de cada cobro.</p>';
    else{
      if(state.active)actions+=`<p>Automática · ${htmlText(state.label)}</p><button class="secondary" data-print-stop>Desactivar automática</button>`;
      if(!state.allowed)actions+='<button class="primary" data-print-permit>Permitir dispositivos vinculados</button>';
      else if(!state.devices.length)actions+='<p>Activa Bluetooth y vincula la impresora antes de elegirla.</p>';
      else actions+=`<p class="hint">Elige solo tu impresora. Se activará la impresión automática para los próximos cobros.</p>${state.devices.map(d=>`<button class="secondary" data-printer="${htmlText(d.id)}">Activar · ${htmlText(d.name)}</button>`).join('')}`;
    }
    modalView('thermal','Impresora',help+'<div class="thermalOptions">'+actions+'</div>');
  }
  async function show(id){
    saving=true;
    try{
      const t=await Storage.getOrder(id);
      if(!valid(t)){notice('El folio ya no admite impresión.');return;}
      preview=t;
      const [client,kitchen]=copies(t,Model,money);
      modalView('thermalPreview','Tickets · '+folio(t),`<div class="ticketCopies"><pre>${htmlText(client)}</pre><pre>${htmlText(kitchen)}</pre></div>`,
        native()?.automatica()?'<button class="primary" data-reprint>Reimprimir ambas copias</button>':'<button class="secondary" data-print-settings>Impresora</button>');
    }catch{notice('No se pudieron abrir las copias.');}
    finally{saving=false;}
  }
  async function reprint(){
    if(!preview||dialog!=='thermalPreview')return;
    saving=true;
    try{
      const t=await Storage.getOrder(preview.id);
      if(!valid(t)||t.audit?.length!==preview.audit?.length){notice('El pedido cambió. Abre de nuevo sus tickets.');return;}
      if(send(t,true)){modal.close();dialog='';notice('Reimpresión en cola · '+folio(t));}
    }catch{notice('No se pudo reimprimir. La venta sigue guardada.');}
    finally{saving=false;}
  }
  function click(b){
    const d=b.dataset;
    if(d.printSettings!==undefined)settings();
    else if(d.tickets)show(Number(d.tickets));
    else if(d.printPermit!==undefined)native()?.permitir();
    else if(d.printer){
      if(!native()?.elegir(d.printer)){notice('No se encontró la impresora vinculada.');return true;}
      settings();notice('Impresión automática activada.',true);
    }else if(d.printStop!==undefined){native()?.elegir('');settings();}
    else if(d.reprint!==undefined)reprint();
    else return false;
    return true;
  }
  function permission(){if(dialog==='thermal')settings();}
  return {copies,action,onPaid,status,result,permission,click};
})();
if(typeof module!=='undefined')module.exports=Thermal;
