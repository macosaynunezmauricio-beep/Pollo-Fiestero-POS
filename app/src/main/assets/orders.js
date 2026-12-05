'use strict';
const htmlText=v=>String(v).replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const folio=t=>String(t.id).padStart(4,'0');
const eventNames={created:'Pedido registrado','created-paid':'Pedido registrado y cobrado',
  ready:'Marcado como listo',delivered:'Entregado',pay:'Cobro registrado',correct:'Cantidades corregidas',void:'Pedido anulado'};
const labels={active:'En preparación',ready:'Listos',unpaid:'Por cobrar',delivered:'Entregados',void:'Anulados'};
let ordersFilter='active',ordersRows=[],openedOrder;
const isUnpaidOrder=t=>!Model.paid(t)&&!['void','legacy'].includes(Model.stage(t));
const requiresOrderAttention=t=>['active','ready'].includes(Model.stage(t))||isUnpaidOrder(t);
let pendingFolios=new Set();
function renderPendingOrders(){
  const nav=$('#navOrders');
  const total=pendingFolios.size;
  nav.textContent=total?'Pedidos · '+total:'Pedidos';
  if(total)nav.setAttribute('aria-label','Pedidos · '+total+(total===1?' pendiente':' pendientes'));
  else nav.removeAttribute('aria-label');
}
function setPendingOrders(rows){
  pendingFolios=new Set(rows.filter(requiresOrderAttention).map(t=>t.id));
  renderPendingOrders();
}
function trackPendingOrder(row){
  if(requiresOrderAttention(row))pendingFolios.add(row.id);else pendingFolios.delete(row.id);
  renderPendingOrders();
}
function orderStatus(t){
  return '<div class="orderBadges"><span class="badge '+Model.stage(t)+'">'+Model.orderStages[Model.stage(t)]
    +'</span><span class="badge '+(Model.paid(t)?'paid':'unpaid')+'">'
    +(Model.stage(t)==='void'?(Model.paid(t)?'Devolución registrada':'Sin cobro'):Model.paid(t)?'Pagado':'Por cobrar')+'</span></div>';
}
const fulfillable=t=>['active','ready'].includes(Model.stage(t));
function fulfillmentAge(placed,now){
  const minutes=Math.max(0,Math.floor((now-placed)/60000));
  const hours=Math.floor(minutes/60), days=Math.floor(hours/24);
  const label=days?'hace '+days+' d'+(hours%24?' '+hours%24+' h':'')
    :hours?'hace '+hours+' h'+(minutes%60?' '+minutes%60+' min':'')
    :minutes?'hace '+minutes+' min':'Ahora';
  return {label,late:minutes>=20};
}
function orderButton(t,showAge=false,now=Date.now()){
  const placed=showAge&&fulfillable(t)?Date.parse(t.time):NaN;
  const age=Number.isFinite(placed)?fulfillmentAge(placed,now):null;
  return '<button class="ticket orderTicket'+(age?.late?' orderDelayed':'')+'" data-ticket="'+t.id+'"><span><b>Folio '+folio(t)
    +'</b><small>'+t.day+' · '+clock(t.time)+'</small>'
    +(age?'<small class="orderAge" data-order-placed="'+placed+'">'+age.label+'</small>':'')
    +customerOrderName(t)+orderStatus(t)+'</span><strong>'+money(t.total)+' ›</strong></button>';
}
function refreshOrderAges(now=Date.now()){
  if(view!=='pedidos')return;
  for(const node of main.querySelectorAll('[data-order-placed]')){
    const age=fulfillmentAge(Number(node.dataset.orderPlaced),now);
    if(node.textContent!==age.label)node.textContent=age.label;
    node.closest('.orderTicket').classList.toggle('orderDelayed',age.late);
  }
}
async function orders(){
  switchView('pedidos');
  const request=++sequence;
  try{
    const all=await Storage.range();
    if(request!==sequence||view!=='pedidos')return;
    setPendingOrders(all);
    // Entregados y anulados solo se listan el día en que se cerraron; los de
    // días anteriores quedan en Historial y no deben confundir en Pedidos.
    const now=Date.now(),today=Model.businessDay(new Date(now));
    const matches=(t,k)=>{
      if(k==='unpaid')return isUnpaidOrder(t);
      if(Model.stage(t)!==k)return false;
      return ['delivered','void'].includes(k)?Model.closedDay(t)===today:true;
    };
    const next=all.filter(t=>matches(t,ordersFilter)).sort((a,b)=>['active','unpaid'].includes(ordersFilter)?a.time.localeCompare(b.time):b.time.localeCompare(a.time));
    ordersRows=all;
    const tabs=Object.entries(labels).map(([k,v])=>'<button class="tab '+(k===ordersFilter?'active':'')+'" data-order-filter="'+k+'" aria-pressed="'+(k===ordersFilter)+'">'+v+' · '+all.filter(t=>matches(t,k)).length+'</button>').join('');
    main.innerHTML='<section class="history"><h1>Pedidos</h1>'
      +'<div class="tabs" aria-label="Estado de pedidos">'+tabs+'</div><section class="panel">'
      +(ordersFilter==='unpaid'&&next.length?'<p class="hint">Total pendiente: '+money(next.reduce((a,t)=>a+t.total,0))+'</p>':'')
      +(next.map(t=>orderButton(t,true,now)).join('')||'<p class="empty">'+(ordersFilter==='unpaid'?'No hay cobros pendientes.':'No hay pedidos en esta etapa.')+'</p>')+'</section></section>';
  }catch{notice('No se pudieron leer los pedidos.');}
}
function orderItems(t){
  return t.items.map(p=>'<div class="row"><div><b>'+htmlText(p.name)+'</b><small>'+p.qty+' × '+money(p.price)
    +(Model.isBulk(p.id)?' · '+p.grams+' g c/u':'')+'</small></div><b>'+money(p.qty*p.price)+'</b></div>').join('');
}
function describeSnapshot(s){
  if(!s)return '—';
  return Model.orderStages[s.stage]+' · '+(s.method||'Sin cobro')+' · '+money(s.total)+' · '
    +s.items.map(p=>p.qty+' × '+p.name+(Model.isBulk(p.id)?' ('+p.grams+' g c/u)':'')).join(', ')
    +(s.delivery&&s.delivery.type==='delivery'&&s.delivery.fee?' · Envío a domicilio — '+(s.delivery.colonia||'Otra colonia')+': '+money(s.delivery.fee):'');
}
function orderAudit(t){
  const events=t.audit||[];
  const previous=t.stage?'' : '<p class="hint">Registro anterior a la bitácora. No se conoce su estado de preparación o entrega.</p>';
  const legacy=events[0]?.before?.stage==='legacy'?'<p class="hint">Venta registrada antes de que existiera el seguimiento de pedidos.</p>':'';
  return '<details class="audit" '+(Model.stage(t)==='void'?'open':'')+'><summary>Bitácora · '+events.length+'</summary>'
    +previous+legacy+events.slice().reverse().map(e=>'<article><b>'+eventNames[e.kind]+'</b><small>'+htmlText(Receipts.dateTime({time:e.time}))+'</small>'
      +(e.reason?'<p><b>Motivo:</b> '+htmlText(e.reason)+'</p>':'')
      +(['correct','void'].includes(e.kind)?'<p><b>Antes:</b> '+htmlText(describeSnapshot(e.before))+'</p><p><b>Después:</b> '+htmlText(describeSnapshot(e.after))+'</p>':'')
      +(e.kind==='pay'?'<p>'+htmlText(e.after.method)+' · '+money(e.after.total)+'</p>':'')
      +'</article>').join('')+'</details>';
}
function orderDeliveryAddress(delivery){
  if(delivery?.type!=='delivery')return '';
  return '<section class="clientSummary"><b>Domicilio del pedido</b><small class="deliveryAddress">'+
    htmlText(delivery.address||'No se capturó un domicilio para este pedido.')+'</small>'+
    (delivery.reference?'<small class="deliveryReference">Referencia: '+htmlText(delivery.reference)+'</small>':'')+'</section>';
}
function orderDetail(t){
  openedOrder=t;
  const stage=Model.stage(t),paid=Model.paid(t),live=stage!=='void';
  const btn=(action,label,style='secondary')=>'<button class="'+style+'" data-order-action="'+action+'">'+label+'</button>';
  modalView('order','Pedido · Folio '+folio(t),orderStatus(t)+'<p class="hint">'+htmlText(Receipts.dateTime(t))
    +(paid?' · '+t.method:'')+'</p>'+customerOrderDetails(t)+orderDeliveryAddress(t.delivery)
    +(Model.kitchenNote(t.kitchenNote)?'<div class="clientSummary checkoutKitchenNote"><b>Nota de cocina</b><small>'+htmlText(Model.kitchenNote(t.kitchenNote))+'</small></div>':'')
    +'<div class="receipt">'+orderItems(t)+'</div>'+deliveryLine(t.delivery)+'<div class="sum"><span>Importe del pedido</span><b>'+money(t.total)+'</b></div>'
    +(live?'<div class="fileActions">'
      +(stage==='active'?btn('ready','Marcar como listo','primary'):stage==='ready'?btn('delivered','Marcar como entregado','primary'):'')
      +(stage==='active'&&Model.canDeliverPickup(t)?btn('pickup-delivered','Marcar entregado (mostrador)'):'')
      +'<button class="secondary" data-comanda>Descargar comanda PDF</button>'
      +(!paid?btn('pay','Registrar cobro'):'')
      +(paid?btn('receipt','Ver recibo'):'')
      +(!paid&&['active','ready'].includes(stage)?btn('correct','Corregir cantidades'):'')
      +btn('void',paid?'Anular y registrar devolución':'Anular pedido','secondary danger')+'</div>':'')
    +orderAudit(t));
}
function correctionDialog(t,kind){
  const paid=Model.paid(t);
  const reduction=kind==='correct';
  modalView('adjust',reduction?'Corregir cantidades':'Anular pedido',
    '<p class="hint">Folio '+folio(t)+' · '+money(t.total)+'. '+(reduction?'Reduce o quita productos. El pedido volverá a En preparación.':'El folio no se borra. Quedará anulado en la bitácora y no se contará en ventas válidas.')+'</p>'
    +(reduction?t.items.map((p,i)=>'<label class="field qtyEdit">'+htmlText(p.name)+'<input type="number" data-quantity="'+i+'" min="0" max="'+p.qty+'" step="1" value="'+p.qty+'" aria-label="'+htmlText(p.name)+'"></label>').join(''):'')
    +'<label class="field">Motivo obligatorio<input id="auditReason" maxlength="200" placeholder="'+(reduction?'Ej. Se capturó uno de más':'Ej. Cliente canceló')+'"></label>'
    +(!reduction&&paid?'<p class="hint">Devuelve o revierte el pago por fuera de la app antes de anular. La app no mueve dinero.</p><label class="check"><input type="checkbox" id="refundConfirm"> Confirmo que se devolvieron o revirtieron '+money(t.total)+'.</label>':'')
    +'<div class="fileActions"><button class="primary" data-commit-order="'+kind+'">'+(reduction?'Guardar corrección':'Confirmar anulación')+'</button>'
    +'<button class="secondary" data-order-action="detail">Volver al pedido</button></div>');
}
function orderPayDialog(t){
  modalView('orderpay','Registrar cobro',orderItems(t)+deliveryLine(t.delivery)
    +'<div class="sum"><span>Total</span><b>'+money(t.total)+'</b></div><h3>Forma de pago</h3><div class="methods">'
    +Model.methods.map(m=>'<button data-order-method="'+m+'" aria-pressed="'+(m===method)+'" class="method '+(m===method?'active':'')+'">'+m+'</button>').join('')+'</div>'
    +(method==='Efectivo'?'<label class="field">Efectivo recibido (opcional)<input id="received" inputmode="decimal" placeholder="Pago exacto"></label><p class="hint" id="change"></p>':'')
    +'<button class="primary" id="finish" data-commit-order="pay">Confirmar cobro</button>');
}
async function updateOrder(kind){
  if(saving||!openedOrder)return;
  const t=openedOrder;
  const action={kind};
  if(kind==='pay'){
    const cash=cashState(t.total);
    if(!cash.valid)return;
    Object.assign(action,{method,received:cash.received});
  }else if(['void','correct'].includes(kind)){
    action.reason=$('#auditReason').value;
    if(kind==='void')action.refunded=$('#refundConfirm')?.checked;
    else action.quantities=Array.from(body.querySelectorAll('[data-quantity]'),i=>i.valueAsNumber);
  }
  saving=true;
  try{
    const updated=await Storage.updateOrder(t.id,(t.audit||[]).length,action);
    trackPendingOrder(updated);
    if(view==='historial')await history();
    if(view==='pedidos')await orders();
    if(lastCheckout?.saved.id===updated.id){
      lastCheckout={saved:updated};
      if(view==='caja')catalog();
    }
    orderDetail(updated);
  }catch(e){notice(e.message||'No se pudo modificar el pedido.');}
  finally{saving=false;}
}
