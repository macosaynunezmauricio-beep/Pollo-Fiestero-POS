'use strict';
const htmlText=v=>String(v).replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const folio=t=>String(t.id).padStart(4,'0');
const eventNames={created:'Pedido registrado','created-paid':'Pedido registrado y cobrado',
  'charge-extra':'Complemento cobrado','pickup-prep':'Preparación en mostrador','pickup-extras':'Extras en mano','pickup-reopen':'Entrega corregida',
  'delivery-address':'Datos de entrega actualizados',ready:'Marcado como listo',delivered:'Entregado',pay:'Cobro registrado','payment-date':'Fecha de cobro corregida',correct:'Cantidades corregidas','delivery-cash':'Cambio para reparto actualizado',edit:'Pedido modificado',void:'Pedido anulado'};
const labels={active:'En preparación',ready:'Listos',unpaid:'Por cobrar',delivered:'Entregados',void:'Anulados'};
let ordersFilter='active',ordersRows=[],openedOrder;
const isUnpaidOrder=t=>!Model.paid(t)&&!['void','legacy'].includes(Model.stage(t));
const fulfillable=t=>['active','ready'].includes(Model.stage(t));
const requiresOrderAttention=t=>fulfillable(t)||isUnpaidOrder(t);
const orderDelayMinutes=20;
const delayedSince=(placed,now)=>now-placed>=orderDelayMinutes*60000;
const pendingFolios=new Set(),fulfillmentTimes=new Map();
let oldestFulfillment=Infinity;
function renderPendingOrders(now=Date.now()){
  const nav=$('#navOrders');
  const total=pendingFolios.size, late=delayedSince(oldestFulfillment,now);
  const label=total?'Pedidos · '+total:'Pedidos';
  if(nav.textContent!==label){
    nav.textContent='Pedidos';
    if(total){
      const badge=document.createElement('b');
      badge.className='orderCount';
      badge.innerHTML='<span> · </span>'+total;
      nav.append(badge);
    }
  }
  nav.classList.toggle('navDelayed',late);
  const description=total?label+(total===1?' pendiente':' pendientes')+(late?'. Hay pedidos con '+orderDelayMinutes+' minutos o más.':''):null;
  if(nav.getAttribute('aria-label')!==description){
    if(description)nav.setAttribute('aria-label',description);else nav.removeAttribute('aria-label');
  }
}
function setPendingOrders(rows){
  Mostrador.sync(rows);
  Shift.sync(rows);
  pendingFolios.clear();fulfillmentTimes.clear();oldestFulfillment=Infinity;
  for(const row of rows)cachePendingOrder(row);
  renderPendingOrders();
}
function cachePendingOrder(row){
  if(requiresOrderAttention(row))pendingFolios.add(row.id);else pendingFolios.delete(row.id);
  const previous=fulfillmentTimes.get(row.id);
  const placed=fulfillable(row)?Date.parse(row.time):NaN;
  if(Number.isFinite(placed)){
    fulfillmentTimes.set(row.id,placed);
    if(placed<=oldestFulfillment){oldestFulfillment=placed;return;}
  }else fulfillmentTimes.delete(row.id);
  // Buscar el siguiente más antiguo solo cuando cambia el mínimo, no en cada aviso.
  if(previous===oldestFulfillment){
    oldestFulfillment=Infinity;
    for(const time of fulfillmentTimes.values())if(time<oldestFulfillment)oldestFulfillment=time;
  }
}
function trackPendingOrder(row){
  Mostrador.track(row);
  Shift.track(row);
  cachePendingOrder(row);
  renderPendingOrders();
}
const canDispatch=t=>fulfillable(t)&&t.delivery?.type==='delivery'&&Pilot.isReal()&&(t.reparto||Pilot.prepareNew());
const missingAddress=t=>canDispatch(t)&&!Model.hasAddress(t.delivery);
function orderStatus(t){
  const waiting=missingAddress(t);
  return '<div class="orderBadges"><span class="badge '+Model.stage(t)+'">'+(t.stage==='active'&&t.readyPart?Mostrador.status(t):waiting&&t.stage==='ready'?'Listo en cocina':Model.orderStages[Model.stage(t)])
    +'</span>'+(waiting?'<span class="badge pendingAddress">Dirección pendiente</span>':'')+'<span class="badge '+(Model.paid(t)?'paid':'unpaid')+'">'
    +(Model.stage(t)==='void'?(Model.paid(t)?'Devolución registrada':'Sin cobro'):Model.paid(t)?'Pagado':'Por cobrar')+'</span></div>';
}
function fulfillmentAge(placed,now){
  const minutes=Math.max(0,Math.floor((now-placed)/60000));
  const hours=Math.floor(minutes/60), days=Math.floor(hours/24);
  const label=days?'hace '+days+' d'+(hours%24?' '+hours%24+' h':'')
    :hours?'hace '+hours+' h'+(minutes%60?' '+minutes%60+' min':'')
    :minutes?'hace '+minutes+' min':'Ahora';
  return {label,late:delayedSince(placed,now)};
}
function orderSummary(t){
  return t.items.map(p=>p.qty+' × '+htmlText(p.name)+(Model.isBulk(p.id)?' ('+p.grams+' g)':'')).join(' · ');
}
function orderButton(t,showAge=false,now=Date.now(),attribute='data-ticket'){
  const placed=showAge&&fulfillable(t)?Date.parse(t.time):NaN;
  const age=Number.isFinite(placed)?fulfillmentAge(placed,now):null;
  return '<button class="ticket orderTicket'+(age?.late?' orderDelayed':'')+'" '+attribute+'="'+t.id+'"><span><b>Folio '+folio(t)
    +'</b><small>'+t.day+' · '+clock(t.time)+'</small>'
    +(age?'<small class="orderAge" data-order-placed="'+placed+'">'+age.label+'</small>':'')
    +customerOrderName(t)+(showAge?'<small class="orderBrief">'+(t.delivery?.type==='delivery'?'Domicilio'+(t.delivery.colonia?' · '+htmlText(t.delivery.colonia):''):'Mostrador')+' · '+orderSummary(t)+'</small>':'')
    +deliveryCashBadge(t)+orderStatus(t)+'</span><strong>'+money(t.total)+' ›</strong></button>';
}
function deliveryCashBadge(t){
  const plan=Model.deliveryCashPlan(t);
  return plan?'<small class="deliveryCashBadge">'+(plan.change?'Llevar '+money(plan.change)+' de cambio':'Pago exacto previsto')+'</small>':'';
}
function deliveryCashDetail(t){
  const plan=Model.deliveryCashPlan(t);
  if(!plan)return '';
  return '<section class="clientSummary deliveryCashPlan"><b>'+
    (plan.change?'Llevar '+money(plan.change)+' de cambio':'Pago exacto previsto')+
    '</b><small>Cobrar '+money(t.total)+' · Pagará con '+money(plan.expected)+' en efectivo.</small></section>';
}
function refreshOrderAges(now=Date.now()){
  renderPendingOrders(now);
  if(view!=='pedidos'&&view!=='mostrador')return;
  for(const node of main.querySelectorAll('[data-order-placed]')){
    const age=fulfillmentAge(Number(node.dataset.orderPlaced),now);
    if(node.textContent!==age.label)node.textContent=age.label;
    node.closest('.orderTicket,.counterCard').classList.toggle('orderDelayed',age.late);
  }
}
function orderRow(t,now,searching=false){
  const stage=Model.stage(t);
  const waiting=missingAddress(t);
  const address=waiting?'<button type="button" class="secondary pendingAddress" data-add-address="'+t.id+'">Agregar dirección</button>':'';
  // Al buscar, un cambio de etapa no retira la fila. Evitar que dos toques
  // seguidos puedan marcar listo y entregado en el mismo lugar.
  const mixed=stage==='active'&&Model.mixedPickup(t);
  const quick=searching||mixed?null:stage==='active'?['ready',waiting?'Listo en cocina':'Listo','listo']:stage==='ready'&&!waiting?['delivered','Entregado','entregado']:null;
  const pay=isUnpaidOrder(t)?'<button class="secondary" data-quick-pay="'+t.id+'">Cobrar '+money(t.total)+'</button>':'';
  return '<div class="orderActionRow">'+orderButton(t,true,now)+'<div class="orderShortcuts">'+(quick
    ?'<button type="button" class="secondary quickOrder" data-quick-kind="'+quick[0]+'" data-quick-id="'+t.id+'" aria-label="Marcar folio '+folio(t)+' como '+quick[2]+'">'+quick[1]+'</button>'
    :mixed?'<button class="secondary" data-open-counter="'+t.id+'">Ver en mostrador</button>':'')+address+pay+'</div></div>';
}
let orderIndex=[];
function indexOrders(all,today){
  const clients=new Map(clientRows.map(c=>[c.id,c]));
  const rows=[];
  for(const t of all){
    const closedToday=['delivered','void'].includes(Model.stage(t))&&Model.closedDay(t)===today;
    if(!closedToday&&!requiresOrderAttention(t))continue;
    const c=clients.get(t.customerId);
    rows.push({t,closedToday,words:searchKey([c?.name,t.delivery?.colonia||t.delivery?.zone].filter(Boolean).join(' ')),
      phones:[t.deliveryPhone,c?.phone].filter(Boolean).map(s=>String(s).replace(/\D/g,''))});
  }
  return rows;
}
function matchingOrders(query){
  const text=searchKey(query),tokens=text.split(/\s+/);
  const number=text.match(/^(?:folio\s*|#\s*)?(\d+)$/)?.[1];
  const digits=/^[+\d\s().-]+$/.test(text)?text.replace(/\D/g,'').replace(/^52(?=\d{10}$)/,''):'';
  const result=[];
  for(const {t,words,phones} of orderIndex){
    const exact=number&&Number(number)===t.id;
    const phone=digits.length>=4&&phones.some(p=>p.includes(digits));
    if(exact||phone||tokens.every(part=>words.includes(part)))result.push({t,exact:!!exact});
  }
  return result.sort((a,b)=>Number(b.exact)-Number(a.exact)||
    Number(requiresOrderAttention(b.t))-Number(requiresOrderAttention(a.t))||b.t.id-a.t.id).map(r=>r.t);
}
function renderOrderList(){
  const query=$('#orderSearch').value.trim();
  $('#clearOrders').hidden=!$('#orderSearch').value;
  if(query){
    const results=matchingOrders(query),now=Date.now();
    $('#ordersBody').innerHTML='<p class="orderMatch" role="status">'+(results.length?
      results.length+(results.length===1?' resultado':' resultados'):'Sin coincidencias')+' · Pendientes de cualquier día y cerrados de hoy</p>'
      +(results.length?'<section class="panel">'+results.map(t=>orderRow(t,now,true)).join('')+'</section>':
        '<p class="hint">Prueba con el folio completo o los últimos 4 dígitos del teléfono.</p>');
    return;
  }
  // Entregados y anulados solo se listan el día en que se cerraron; los de
  // días anteriores quedan en Historial y no deben confundir en Pedidos.
  const now=Date.now();
  const matches=({t,closedToday},k)=>{
    if(k==='address')return missingAddress(t);
    if(k==='ready'&&missingAddress(t))return false;
    if(k==='unpaid')return isUnpaidOrder(t);
    if(Model.stage(t)!==k)return false;
    return ['delivered','void'].includes(k)?closedToday:true;
  };
  const next=orderIndex.filter(row=>matches(row,ordersFilter)).map(row=>row.t).sort((a,b)=>['active','unpaid','address'].includes(ordersFilter)?a.time.localeCompare(b.time):b.time.localeCompare(a.time));
  const tabLabels=orderIndex.some(({t})=>missingAddress(t))||ordersFilter==='address'?{active:labels.active,address:'Sin dirección',...labels}:labels;
  const tabs=Object.entries(tabLabels).map(([k,v])=>'<button class="tab '+(k===ordersFilter?'active':'')+'" data-order-filter="'+k+'" aria-pressed="'+(k===ordersFilter)+'">'+v+' · '+orderIndex.filter(row=>matches(row,k)).length+'</button>').join('');
  $('#ordersBody').innerHTML='<div class="tabs" aria-label="Estado de pedidos">'+tabs+'</div><section class="panel">'
    +(ordersFilter==='unpaid'&&next.length?'<p class="hint">Total pendiente: '+money(next.reduce((a,t)=>a+t.total,0))+'</p>':'')
    +(next.map(t=>orderRow(t,now)).join('')||'<p class="empty">'+(ordersFilter==='unpaid'?'No hay cobros pendientes.':'No hay pedidos en esta etapa.')+'</p>')+'</section>';
}
async function orders({keepScroll=false}={}){
  const position=window.scrollY;
  if(view!=='pedidos'||!keepScroll)switchView('pedidos');
  const request=++sequence;
  try{
    const all=await Storage.range();
    if(request!==sequence||view!=='pedidos')return;
    setPendingOrders(all);
    const query=$('#orderSearch')?.value||'';
    ordersRows=all;
    orderIndex=indexOrders(all,Model.businessDay(new Date()));
    main.innerHTML=`<section class="history"><div class="orderHeading"><div class="ordersTitle"><h1>Pedidos</h1>${Mostrador.shortcut()}<button class="secondary recentButton" data-recent>Últimos folios</button></div>
      <div class="orderSearch"><input type="search" id="orderSearch" autocomplete="off" maxlength="100"
        placeholder="Folio, nombre, teléfono o colonia" aria-label="Buscar pedido por folio, nombre, teléfono o colonia" aria-controls="ordersBody">
        <button type="button" id="clearOrders" class="quiet" hidden>Limpiar</button></div></div>
      <div id="ordersBody"></div></section>`;
    $('#orderSearch').value=query;
    renderOrderList();
    if(keepScroll)window.scrollTo(0,position);
  }catch{notice('No se pudieron leer los pedidos.');}
}
async function quickOrder(button){
  if(saving||view!=='pedidos'||modal.open)return;
  const id=Number(button.dataset.quickId),kind=button.dataset.quickKind;
  const t=ordersRows.find(row=>row.id===id);
  if(!t||!((kind==='ready'&&Model.stage(t)==='active')||(kind==='delivered'&&Model.stage(t)==='ready')))return;
  const row=button.closest('.orderActionRow');
  const near=row.nextElementSibling?.querySelector('[data-ticket]')?.dataset.ticket
    ||row.previousElementSibling?.querySelector('[data-ticket]')?.dataset.ticket;
  saving=true;button.disabled=true;
  try{
    const updated=await commitOrderChange(t,{kind});
    await orders({keepScroll:true});
    notice('Folio '+folio(updated)+(missingAddress(updated)?' listo en cocina · Falta dirección.':kind==='ready'?' marcado como listo.':' marcado como entregado.'));
  }catch(e){
    await orders({keepScroll:true});
    notice(e.message||'No se pudo modificar el pedido.');
  }finally{
    saving=false;button.disabled=false;
    if(view==='pedidos'){
      const detail=main.querySelector('[data-ticket="'+id+'"]');
      const next=near?main.querySelector('[data-ticket="'+near+'"]'):null;
      (detail||next||main.querySelector('[data-order-filter][aria-pressed=true]'))?.focus({preventScroll:true});
    }
  }
}
function orderItems(t){
  return t.items.map(p=>'<div class="row"><div><b>'+htmlText(p.name)+'</b><small>'+p.qty+' × '+money(p.price)
    +(Model.isBulk(p.id)?' · '+p.grams+' g c/u':'')+(Model.inHand(p)?' · '+Model.inHand(p)+' en mano':'')+'</small></div><b>'+money(p.qty*p.price)+'</b></div>').join('');
}
function describeSnapshot(s){
  if(!s)return '—';
  return Model.orderStages[s.stage]+' · '+(Model.paymentLabel(s)||(s.preferredMethod?s.preferredMethod+' previsto (sin cobro)':'Sin cobro'))+' · '+money(s.total)+' · '
    +s.items.map(p=>p.qty+' × '+p.name+(Model.isBulk(p.id)?' ('+p.grams+' g c/u)':'')+(p.inHand?' ('+p.inHand+' en mano)':'')).join(', ')
    +(s.expectedCash!=null?' · Efectivo previsto '+money(s.expectedCash):'')
    +(s.delivery&&s.delivery.type==='delivery'&&s.delivery.fee?' · Envío a domicilio — '+(s.delivery.colonia||'Otra colonia')+': '+money(s.delivery.fee):'');
}
function orderAudit(t){
  const events=t.audit||[];
  const previous=t.stage?'' : '<p class="hint">Registro anterior a la bitácora. No se conoce su estado de preparación o entrega.</p>';
  const legacy=events[0]?.before?.stage==='legacy'?'<p class="hint">Venta registrada antes de que existiera el seguimiento de pedidos.</p>':'';
  return '<details class="audit" '+(Model.stage(t)==='void'?'open':'')+'><summary>Bitácora · '+events.length+'</summary>'
    +previous+legacy+events.slice().reverse().map(e=>'<article><b>'+eventNames[e.kind]+'</b><small>'+htmlText(Receipts.dateTime({time:e.time}))+'</small>'
      +(e.reason?'<p><b>Motivo:</b> '+htmlText(e.reason)+'</p>':'')
      +(['correct','void','delivery-cash','edit','pickup-extras','charge-extra'].includes(e.kind)?'<p><b>Antes:</b> '+htmlText(describeSnapshot(e.before))+'</p><p><b>Después:</b> '+htmlText(describeSnapshot(e.after))+'</p>':'')
      +(e.kind==='pay'?'<p>'+htmlText(e.after.method)+' · '+money(e.after.total)+(e.after.paidDay?' · Fecha del cobro: '+htmlText(e.after.paidDay):'')+'</p>':'')
      +(e.kind==='payment-date'?'<p>Fecha anterior: '+htmlText(e.before.paidDay)+' · Fecha corregida: '+htmlText(e.after.paidDay)+'</p>':'')
      +'</article>').join('')+'</details>';
}
function orderDeliveryAddress(delivery){
  if(delivery?.type!=='delivery')return '';
  return '<section class="clientSummary"><b>Domicilio del pedido</b><small class="deliveryAddress">'+
    htmlText(delivery.address||'No se capturó un domicilio para este pedido.')+'</small>'+
    (delivery.reference?'<small class="deliveryReference">Referencia: '+htmlText(delivery.reference)+'</small>':'')+'</section>';
}
function orderDatesText(t){
  const d=Model.orderDates(t);
  return (d.paid?'Cobrado: '+d.paid:'')+(d.delivered?(d.paid?' · ':'')+'Entregado: '+d.delivered:'')
    +(d.voided?((d.paid||d.delivered?' · ':'')+'Anulado: '+d.voided):'');
}
function originOrderButton(t){
  const dates=orderDatesText(t);
  return '<button class="ticket orderTicket" data-origin-order="'+t.id+'"><span><b>Folio '+folio(t)+'</b>'
    +'<small>Levantado: '+htmlText(t.day)+' · '+clock(t.time)+'</small>'
    +(dates?'<small class="orderEventDates">'+htmlText(dates)+'</small>':'')
    +orderStatus(t)+'</span><strong>'+money(t.total)+' ›</strong></button>';
}
function orderIncluded(t){
  if(!t.includedRules?.length||Model.stage(t)==='void')return '';
  const direct=DailyInventory.usage(t.items);
  const all=DailyInventory.usage(t.items,t.includedRules);
  const extra=[...all].filter(([id,n])=>n>(direct.get(id)||0))
    .map(([id,n])=>invName(id)+' · '+invQuantity(id,n-(direct.get(id)||0)));
  return extra.length?'<p class="hint">Incluidos sin cobro adicional · '+extra.join(', ')+'</p>':'';
}
function editDeliveryAddress(t){
  if(!canDispatch(t))return;
  openedOrder=t;
  const d=t.delivery, waiting=missingAddress(t);
  modalView('deliveryAddress','Entrega · Folio '+folio(t),
    `<b>${htmlText(d.colonia||d.zone||'Otra colonia')} · ${money(d.fee)}</b>
    <label class="field">Domicilio de este pedido<textarea id="editAddress" maxlength="300" rows="2" placeholder="Calle, número y cruces">${htmlText(d.address||'')}</textarea></label>
    <label class="field">Referencias (opcional)<input id="editReference" maxlength="200" value="${htmlText(d.reference||'')}"></label>
    ${deliveryContact(t.deliveryPhone||customerById(t.customerId)?.phone||'',
        !t.withholdDeliveryPhone&&(!t.reparto||!!t.deliveryPhone))}
    ${t.reparto&&!t.deliveryPhone&&customerById(t.customerId)?.phone?'<small>Activa Compartir para enviar el número de la ficha a este pedido.</small>':''}
    <p class="hint">${!t.reparto?'Este pedido se enviará al repartidor asignado. ':''}${waiting&&t.stage==='ready'?'Al completar la dirección se avisará que está listo para recoger. ':''}Se conservan el folio, el cobro y la ficha del cliente.</p>
    <div class="fileActions"><button class="primary" data-commit-order="delivery-address">${t.reparto?'Actualizar entrega':'Guardar y enviar a reparto'}</button>
    <button type="button" class="secondary" data-order-action="detail">Volver al pedido</button></div>`);
  $('#editAddress').focus();
}
function paymentDetails(t){
  if(!t.extraPayments)return '';
  return Model.payments(t).map((p,i)=>`<div class="row"><span>${i?'Extra':'Inicial'} · ${htmlText(p.method)}
    ${p.method==='Efectivo'?`<small>Recibido ${money(p.received)} · Cambio ${money(p.change)}</small>`:''}</span><b>${money(p.amount)}</b></div>`).join('');
}
function orderDetail(t){
  openedOrder=t;
  const stage=Model.stage(t),paid=Model.paid(t),live=stage!=='void';
  const btn=(action,label,style='secondary')=>'<button class="'+style+'" data-order-action="'+action+'">'+label+'</button>';
  modalView('order','Pedido · Folio '+folio(t),orderStatus(t)+'<p class="hint">Levantado: '+htmlText(Receipts.dateTime(t))
    +(paid?' · '+Model.paymentLabel(t):t.preferredMethod?' · Pago previsto: '+t.preferredMethod:'')+'</p>'+(orderDatesText(t)?'<p class="hint orderEventDates">'+htmlText(orderDatesText(t))+'</p>':'')+customerOrderDetails(t)+orderDeliveryAddress(t.delivery)+deliveryCashDetail(t)
    +(canDispatch(t)?'<p class="hint">'+(t.deliveryPhone?'Teléfono para reparto · '+htmlText(displayPhone(t.deliveryPhone)):'Sin teléfono para reparto')+'</p>':'')
    +(Model.kitchenNote(t.kitchenNote)?'<div class="clientSummary checkoutKitchenNote"><b>Nota de cocina</b><small>'+htmlText(Model.kitchenNote(t.kitchenNote))+'</small></div>':'')
    +'<div class="receipt">'+orderItems(t)+'</div>'+orderIncluded(t)+deliveryLine(t.delivery)+'<div class="sum"><span>Importe del pedido</span><b>'+money(t.total)+'</b></div>'
    +paymentDetails(t)
    +'<div id="detailUndo"></div>'
    +(live?'<div class="fileActions">'
      +(Model.canChargeExtra(t,Model.businessDay(new Date()))?'<button class="secondary" data-charge-extra>Cobrar extra</button>':'')
      +(canDispatch(t)?btn('delivery-address',missingAddress(t)?'Agregar dirección':'Editar dirección y teléfono',missingAddress(t)?'primary':'secondary'):'')
      +(canDispatch(t)&&t.reparto&&!t.deliveryPhone&&!t.withholdDeliveryPhone&&customerById(t.customerId)?.phone
          ?btn('send-contact','Compartir teléfono de la ficha'):'')
      +(view==='mostrador'?'':stage==='active'&&Model.mixedPickup(t)?'<button class="primary" data-open-counter="'+t.id+'">Ver preparación en mostrador</button>':
        stage==='active'?btn('ready',missingAddress(t)?'Listo en cocina':'Marcar como listo',missingAddress(t)?'secondary':'primary'):stage==='ready'&&!missingAddress(t)?btn('delivered','Marcar como entregado','primary'):'')
      +(view!=='mostrador'&&stage==='active'&&Model.canDeliverPickup(t)?btn('pickup-delivered','Marcar entregado (mostrador)'):'')
      +'<button class="secondary" data-comanda>Descargar comanda PDF</button>'
      +Thermal.action(t)
      +(!paid?btn('pay','Registrar cobro'):'')
      +(Model.canPlanDeliveryCash(t)?btn('delivery-cash',Model.deliveryCashPlan(t)?'Editar cambio para reparto':'Anotar cambio para reparto'):'')
      +(paid?btn('receipt','Ver recibo')+btn('payment-date','Corregir fecha de cobro'):'')
      +((Model.canEditOrder(t)&&(!paid||Model.saleDay(t)===Model.businessDay(new Date())))?btn('edit','Modificar pedido'):'')
      +btn('void',paid?'Anular y registrar devolución':'Anular pedido','secondary danger')+'</div>':'')
    +orderAudit(t));
  Mostrador.paintUndo();
}
function editableLine(p,index){
  const label=htmlText(p.name+(Model.isBulk(p.id)?' · '+p.grams+' g':''));
  return '<div class="row editLine"><span><b>'+label+'</b><small>'+money(p.price)+' c/u</small>'+
    '<button type="button" data-replace-line class="quiet" aria-label="Cambiar '+label+'">Cambiar</button></span>'+
    '<div class="editQuantity"><button type="button" class="secondary" data-edit-step="-1" aria-label="Quitar uno de '+label+'">−</button>'+
    '<input type="number" data-edit-qty '+(index==null?'data-edit-id="'+htmlText(p.id)+'"':'data-edit-index="'+index+'"')+
    ' min="0" max="999" step="1" value="'+p.qty+'" aria-label="Cantidad de '+label+'">'+
    '<button type="button" class="secondary" data-edit-step="1" aria-label="Agregar uno de '+label+'">+</button></div></div>';
}
async function beginOrderEdit(t){
  if(!t||saving)return;
  saving=true;
  try{
    const locks=await Storage.readOrderLocks(t);
    if(locks.payment){notice('Este cobro ya está en un corte guardado y no se puede editar.');return;}
    if(dialog==='order'&&openedOrder===t)editOrderDialog(t,locks.products);
  }catch(e){notice(e.message||'No se pudo revisar el estado del corte.');}
  finally{saving=false;}
}
function editOrderDialog(t,lockedProducts){
  const paid=Model.paid(t),selected=paid?t.method:t.preferredMethod||'';
  const option=(id,label)=>'<option value="'+id+'">'+label+'</option>';
  modalView('orderedit','Modificar pedido · Folio '+folio(t),
    '<p class="hint">'+(paid?'Ya cobrado. La app corrige el registro; no cobra, devuelve ni mueve dinero.':'Seguirá por cobrar. Usa Cambiar para sustituir un producto o 0 para quitarlo.')+'</p>'+
    (t.extraPayments?'<p class="hint">Este folio tiene pagos adicionales. Si cambias el total o el método, registra el importe completo con un solo método y confirma el ajuste. Para sumar un extra vuelve al folio y toca Cobrar extra.</p>':'')+
    (lockedProducts?'<p class="hint">Las cantidades ya están en un corte guardado. Solo se puede modificar la forma de pago.</p>':'')+
    '<fieldset id="editProductFields"'+(lockedProducts?' disabled':'')+'><legend>Productos</legend>'+
    '<div id="editLines">'+t.items.map(editableLine).join('')+'</div>'+
    (lockedProducts?'':'<label class="field"><span id="editPickerLabel">Agregar un producto</span><select id="editProduct">'+option('','Selecciona del menú')+
    Model.groups.map((g,i)=>'<optgroup label="'+g+'">'+Stock.forGroup(i).filter(p=>!Stock.isOut(p.id)).map(p=>option(p.id,htmlText(p.name))).join('')+'</optgroup>').join('')+'</select></label>'+
    '<label class="field" id="editBulkField" hidden>Importe a granel (por pieza)<input id="editBulk" inputmode="decimal" maxlength="8"></label>'+
    '<button type="button" class="secondary" data-edit-add>Agregar al pedido</button><button type="button" class="quiet" data-cancel-replace hidden>Cancelar cambio</button>')+'</fieldset>'+
    '<label class="field">'+(paid?'Forma de pago real':'Forma de pago prevista')+'<select id="editMethod">'+
    (paid?'':option('','Sin definir'))+Model.methods.map(m=>option(m,m)).join('')+'</select></label>'+
    '<small class="salePromo" id="editedPromo"></small><p class="hint" id="editPaymentHint" aria-live="polite"></p>'+
    '<label class="field" id="editReceivedField" hidden>Efectivo total recibido<input id="editReceived" inputmode="decimal" maxlength="12"></label>'+
    '<label class="check" id="editSettledField" hidden><input id="editSettled" type="checkbox">Confirmo que el pago final quedó ajustado fuera de la app.</label>'+
    '<label class="field">Motivo obligatorio<input id="auditReason" maxlength="200" placeholder="Ej. El cliente agregó un refresco"></label>',
    '<div class="sum"><span>Nuevo total</span><b id="editTotal">'+money(t.total)+'</b></div>'+
    '<div class="fileActions"><button class="primary" data-commit-order="edit">Guardar cambios</button>'+
    '<button class="secondary" data-order-action="detail">Volver al pedido</button></div>');
  $('#editMethod').value=selected;
  refreshOrderEdit();
}
function orderEditAction(){
  return {kind:'edit',promotion:!Stock.isOut('dos'),method:$('#editMethod').value,received:cents($('#editReceived').value),
    settled:$('#editSettled').checked,consolidate:$('#editSettled').checked,reason:$('#auditReason').value,
    lines:[...body.querySelectorAll('[data-edit-qty]')].map(n=>({index:n.dataset.editIndex==null?null:Number(n.dataset.editIndex),id:n.dataset.editId,qty:n.valueAsNumber}))};
}
function chooseReplacement(button){
  const picker=$('#editProduct');
  if(!picker||picker.disabled||$('#editProductFields').disabled)return;
  picker.replaceQty=button?.closest('.editLine').querySelector('[data-edit-qty]')||null;
  picker.value='';$('#editBulk').value='';
  refreshOrderEdit(true);
  if(button){picker.focus();picker.scrollIntoView({block:'center'});}
}
function orderProductSelected(){
  const picker=$('#editProduct');
  if(picker.value&&!['granel','granelt'].includes(picker.value)&&
     (picker.replaceQty||orderEditAction().lines.every(l=>l.qty===0)))addOrderEditProduct();
  else refreshOrderEdit();
}
function refreshOrderEdit(reset=false){
  const t=openedOrder,action=orderEditAction(),bulk=$('#editProduct')?.value;
  if($('#editBulkField')){
    $('#editBulkField').hidden=!['granel','granelt'].includes(bulk);
    $('#editBulkField').style.display=$('#editBulkField').hidden?'none':'';
  }
  const empty=action.lines.every(l=>l.qty===0);
  for(const input of body.querySelectorAll('[data-edit-qty]')){
    input.closest('.editLine').classList.toggle('removed',input.valueAsNumber===0);
  }
  const replacement=$('#editProduct')?.replaceQty;
  if($('#editPickerLabel')){
    $('#editPickerLabel').textContent=replacement?'Cambiar '+(replacement.valueAsNumber||1)+' × '+
      replacement.closest('.editLine').querySelector('b').textContent+' por':empty?'Elige el reemplazo':'Agregar un producto';
    $('[data-cancel-replace]').hidden=!replacement;
    const add=$('[data-edit-add]');
    add.textContent=replacement?'Aplicar cambio':'Agregar al pedido';
    add.hidden=(empty||!!replacement)&&!['granel','granelt'].includes(bulk);
  }
  let edited;
  try{edited=Model.orderEditChanges(t,action);}catch(e){
    $('#editedPromo').textContent='';$('#editTotal').textContent='—';$('#editPaymentHint').textContent=e.message;
  }
  if(edited){
    $('#editTotal').textContent=money(edited.total);
    $('#editedPromo').textContent=edited.discount?'Promo aplicada · −'+money(edited.discount):'';
    const diff=edited.total-t.total;
    const resetReady=edited.changed&&Model.stage(t)==='ready'&&(!Model.openPickup(t)||Model.mainsChanged(t.items,edited.items))?' Volverá a En preparación.':'';
    const cleared=Model.deliveryCashPlan(t)&&(edited.total>t.expectedCash||(action.method&&action.method!=='Efectivo'));
    $('#editPaymentHint').textContent=(Model.paid(t)
      ?(diff>0?'Diferencia por cobrar: '+money(diff)+'.':diff<0?'Diferencia por devolver: '+money(-diff)+'.':action.method!==t.method?'Corrige la forma en que recibiste el pago.':'')
      :(cleared?'Se quitará el cambio previsto para reparto; revísalo antes de salir.':''))+resetReady;
  }
  $('[data-commit-order="edit"]').disabled=!edited||!!replacement||!!bulk;
  if(!edited&&empty)$('#editPaymentHint').textContent='Elige un reemplazo. Tu pedido original sigue guardado.';
  const settlement=Model.paid(t)&&!!edited&&(edited.total!==t.total||action.method!==t.method);
  for(const [id,visible] of [['editSettledField',settlement],['editReceivedField',settlement&&action.method==='Efectivo']]){
    $( '#'+id).hidden=!visible;$( '#'+id).style.display=visible?'':'none';
  }
  if(reset||!settlement)$('#editSettled').checked=false;
}
function addOrderEditProduct(){
  const id=$('#editProduct').value;
  if(!id){notice('Selecciona un producto.');return;}
  const p=id==='granel'?Model.bulk(cents($('#editBulk').value)):id==='granelt'
    ?Model.bulkTortillas(cents($('#editBulk').value)):Model.editProduct(id);
  if(!p){notice(id==='granel'?'Escribe un importe de $100 a $360.':'Escribe un importe de $5 a $120.');return;}
  const ns=[...body.querySelectorAll('[data-edit-qty]')];
  const old=ns.find(n=>n.dataset.editId===p.id||openedOrder.items[Number(n.dataset.editIndex)]?.id===p.id);
  const replace=$('#editProduct').replaceQty;
  const empty=ns.every(n=>n.valueAsNumber===0);
  const qty=replace?.valueAsNumber||1;
  if(replace&&!replace.validity.valid){notice('Revisa la cantidad que vas a cambiar.');return;}
  if(old===replace&&old){notice('Elige otro producto.');return;}
  const newQty=(old?.valueAsNumber||0)+qty;
  if(newQty>999){notice('La cantidad máxima es 999.');return;}
  if(replace)replace.value=0;
  if(old)old.value=newQty;
  else $('#editLines').insertAdjacentHTML('beforeend',editableLine({...p,qty},null));
  if((replace||empty)&&!Model.paid(openedOrder)&&!$('#auditReason').value.trim())
    $('#auditReason').value='Cambio de producto';
  $('#editProduct').replaceQty=null;
  $('#editProduct').value='';$('#editBulk').value='';
  refreshOrderEdit(true);notice('');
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
function editDeliveryCash(t){
  if(!Model.canPlanDeliveryCash(t))return;
  const plan=Model.deliveryCashPlan(t);
  modalView('deliverycash','Cambio para reparto',
    '<p class="hint">Folio '+folio(t)+' · Total '+money(t.total)+'</p>'+
    deliveryCashField(plan?String(plan.expected/100):'')+
    '<div class="fileActions"><button class="primary" data-commit-order="delivery-cash">Guardar sin cobrar</button>'+
    '<button class="secondary" data-order-action="detail">Volver al pedido</button></div>');
  refreshDeliveryCashEdit();
  $('#expectedCash').focus();
}
function refreshDeliveryCashEdit(){
  const plan=refreshDeliveryCash(openedOrder.total);
  $('[data-commit-order="delivery-cash"]').disabled=!plan.valid;
}
function requiresActualCash(t){
  return method==='Efectivo'&&t.expectedCash!=null;
}
function paymentDayInput(t,value){
  return '<label class="field">Fecha en que recibiste el pago<input id="orderPaidDay" type="date" min="'+htmlText(t.day)+
    '" max="'+Model.businessDay(new Date())+'" value="'+htmlText(value)+'" required></label>';
}
function paymentDateDialog(t){
  if(!Model.reportable(t))return;
  const day=Model.saleDay(t);
  modalView('paymentdate','Corregir fecha de cobro',
    '<p class="hint">Folio '+folio(t)+' · '+money(t.total)+' · Fecha registrada: '+htmlText(day)+'</p>'+
    paymentDayInput(t,day)+
    '<p class="hint">Solo cambia el día al que pertenece el cobro. No vuelve a cobrar ni reescribe un corte guardado.</p>'+
    '<label class="field">Motivo obligatorio<input id="auditReason" maxlength="200" placeholder="Ej. Se pagó ayer; se capturó hoy"></label>'+
    '<div class="fileActions"><button class="primary" data-commit-order="payment-date">Guardar fecha de cobro</button>'+
    '<button class="secondary" data-order-action="detail">Volver al pedido</button></div>');
}
function orderPayDialog(t,chosen){
  const today=Model.businessDay(new Date());
  const day=chosen??today;
  const counter=view==='mostrador',confirm='<button class="primary" id="finish" data-commit-order="pay">Confirmar cobro</button>';
  const content='<p><b>Folio '+folio(t)+'</b>'+customerOrderName(t)+'</p>'+orderItems(t)+deliveryLine(t.delivery)
    +'<div class="sum"><span>Total</span><b>'+money(t.total)+'</b></div><h3>Forma de pago</h3><div class="methods">'
    +Model.methods.map(m=>'<button data-order-method="'+m+'" aria-pressed="'+(m===method)+'" class="method '+(m===method?'active':'')+'">'+m+'</button>').join('')+'</div>'
    +(method==='Efectivo'?cashControls(!requiresActualCash(t)):'')
    +(requiresActualCash(t)?'<p class="hint">Confirma cuánto recibiste de verdad o toca Exacto. El monto previsto no se registra como recibido.</p>':'')
    +'<details class="audit" '+(day!==today?'open':'')+'><summary>¿Se pagó otro día?</summary>'+
    paymentDayInput(t,day)+'<p class="hint" id="paymentDateHint"></p></details>';
  modalView('orderpay','Registrar cobro',counter?'<div class="counterPayment">'+content+'</div>':content+confirm,
    counter?'<p id="counterChange" role="status"></p>'+confirm:'');
  refreshOrderPayment();
}
function refreshOrderPayment(){
  const cash=cashState(openedOrder.total);
  const waiting=requiresActualCash(openedOrder)&&!$('#received')?.value.trim();
  const today=Model.businessDay(new Date()),day=$('#orderPaidDay')?.value;
  const validDay=Model.allowedPaymentDay(openedOrder,day,today);
  $('#finish').disabled=!cash.valid||waiting||!validDay;
  if(view==='mostrador')$('#finish').textContent=method==='Efectivo'&&cash.received===openedOrder.total?
    'Efectivo exacto · '+money(openedOrder.total):'Cobrar '+money(openedOrder.total)+' · '+method;
  $('#paymentDateHint').textContent=validDay?(day===today?'El cobro cuenta para hoy.':'El cobro contará para '+day+', no para hoy.')
    :'Elige una fecha válida entre el día del pedido y hoy.';
  refreshCashPreview(cash);
  if($('#counterChange'))$('#counterChange').textContent='#'+openedOrder.id+' · '+
    (method==='Efectivo'?$('#change').textContent:money(openedOrder.total));
  if(waiting)refreshCashWaiting();
}
async function commitOrderChange(t,action){
  if(Model.openPickup(t)&&['delivered','pickup-delivered'].includes(action.kind))action={...action,reason:'Entrega en mostrador'};
  const updated=await Storage.updateOrder(t.id,(t.audit||[]).length,action);
  if(action.kind==='pay'&&!Model.paid(t))Thermal.onPaid(updated);
  if(updated.delivery?.type==='delivery')Pilot.pump();
  trackPendingOrder(updated);
  if(lastCheckout?.saved.id===updated.id)lastCheckout={saved:updated};
  return updated;
}
async function updateOrder(kind){
  if(saving||!openedOrder)return;
  const t=openedOrder;
  const action={kind};
  if(kind==='pay'){
    const cash=cashState(t.total);
    if(!cash.valid||(requiresActualCash(t)&&!$('#received')?.value.trim()))return;
    Object.assign(action,{method,received:cash.received,paymentDay:$('#orderPaidDay').value});
  }else if(kind==='edit'){
    Object.assign(action,orderEditAction());
  }else if(kind==='payment-date'){
    action.paymentDay=$('#orderPaidDay').value;
    action.reason=$('#auditReason').value;
  }else if(kind==='send-contact'){
    if(dialog!=='order'||!canDispatch(t)||!t.reparto||t.deliveryPhone||t.withholdDeliveryPhone)return;
    const phone=mexicoPhone(customerById(t.customerId)?.phone||'');
    if(!phone)return;
    Object.assign(action,{kind:'delivery-address',address:t.delivery.address,reference:t.delivery.reference,phone});
  }else if(kind==='delivery-address'){
    if(dialog!=='deliveryAddress'||!canDispatch(t))return;
    const phone=readDeliveryPhone();
    if(phone===null)return;
    Object.assign(action,{address:$('#editAddress').value,reference:$('#editReference').value,phone,enroll:!t.reparto,
      withholdPhone:!$('#shareDeliveryPhone').checked||(!phone&&!!customerById(t.customerId)?.phone),
      resendPhone:!!phone&&phone===t.deliveryPhone});
  }else if(kind==='delivery-cash'){
    const plan=refreshDeliveryCash(t.total);
    if(!plan.valid)return;
    action.expectedCash=plan.expected;
  }else if(['void','correct'].includes(kind)){
    action.reason=$('#auditReason').value;
    if(kind==='void')action.refunded=$('#refundConfirm')?.checked;
    else action.quantities=Array.from(body.querySelectorAll('[data-quantity]'),i=>i.valueAsNumber);
  }
  saving=true;
  try{
    const updated=await commitOrderChange(t,action);
    if(view==='historial')await history();
    if(view==='pedidos'){
      if(kind==='delivery-address'&&ordersFilter==='address'&&!missingAddress(updated)&&
          !ordersRows.some(row=>row.id!==updated.id&&missingAddress(row)))ordersFilter=updated.stage;
      await orders({keepScroll:kind==='delivery-address'});
    }
    if(view==='caja')catalog();
    if(view==='mostrador'){
      Mostrador.render();
      if(['pay','void','edit'].includes(kind)){
        modal.close();dialog='';
        const change=kind==='pay'&&updated.change?' · Cambio '+money(updated.change):'';
        notice('Folio #'+t.id+(kind==='pay'?' pagado':kind==='edit'?' actualizado':' anulado')+change,true);
        return;
      }
    }
    if(kind==='delivery-address'){
      modal.close();dialog='';
      notice('Folio '+folio(updated)+(missingAddress(updated)?' · Sigue pendiente la dirección.':updated.stage==='ready'?' · Listo para recoger.':' · Entrega actualizada.'),true);
      return;
    }
    orderDetail(updated);
    if(kind==='edit')notice('Cambios guardados en el mismo folio.',true);
    if(kind==='send-contact')notice('Teléfono agregado al envío de este folio.',true);
  }catch(e){notice(e.message||'No se pudo modificar el pedido.');}
  finally{saving=false;}
}
