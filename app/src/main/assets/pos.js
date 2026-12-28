'use strict';
const $=s=>document.querySelector(s);
const main=$('#main'), modal=$('#modal'), body=$('#modalBody');
const money=c=>'$'+new Intl.NumberFormat('es-MX',{minimumFractionDigits:c%100?2:0,maximumFractionDigits:2}).format(c/100);
const fmtDate=(d,opt)=>new Intl.DateTimeFormat('es-MX',{timeZone:'America/Merida',...opt}).format(d);
const fullDate=d=>fmtDate(d,{weekday:'long',day:'numeric',month:'long'});
const clock=t=>fmtDate(new Date(t),{hour:'2-digit',minute:'2-digit'});
const newOrder=()=>({id:[Date.now(),Math.random().toString(36).slice(2)].join('-'),items:[]});
let order=newOrder(),group=0,view='caja',dialog='',method='Efectivo',saving=false,ready=false;
let lastAddition=null,pausedDrafts=[];
let selectedDay=Model.businessDay(new Date()), tickets=[],sequence=0,timer,lastCheckout;
function notice(msg,success=false){if(modal.open && $('#fileFeedback')){$('#fileFeedback').classList.toggle('noticeSuccess',success);$('#fileFeedback').textContent=msg;return;}$('#toast').textContent=msg;clearTimeout(timer);timer=setTimeout(()=>$('#toast').textContent='',2500);}
function modalView(type,title,html,footer=''){
  const scroll=footer&&dialog===type?$('.checkoutScroll')?.scrollTop||0:0;
  dialog=type;
  modal.classList.toggle('checkoutDialog',!!footer);
  modal.classList.toggle('inventoryDialog',type==='inventory');
  const heading=`<div class="dlgHead"><h2 id="modalTitle">${title}</h2><button type="button" class="askHere" data-explain aria-label="Qué hace este botón">?</button>${type==='payment'?pauseButton():''}<button class="x" data-close aria-label="Cerrar">×</button></div>`;
  const feedback='<p id="fileFeedback" class="fileFeedback" role="status"></p>';
  body.innerHTML=heading+(footer
    ?`<div class="checkoutScroll" role="region" aria-label="${type==='inventory'?'Existencias':type==='notebook'?'Datos de libreta':'Datos del pedido'}" tabindex="0">${html}</div><footer class="checkoutFooter">${feedback}${footer}</footer>`
    :html+feedback);
  if(footer)$('.checkoutScroll').scrollTop=scroll;
  modal.setAttribute('aria-labelledby','modalTitle');
  if (!modal.open) modal.showModal();
}
function close(){if(saving)return;modal.close();dialog='';}
modal.addEventListener('cancel',e=>{if(saving||closeCustomerColonies()||backFromCustomerDialog()||backToCheckout())e.preventDefault();});
// A close event can arrive after the next order opened a new dialog.
modal.addEventListener('close',()=>{if(!modal.open)dialog='';});
function switchView(label){
  view=label;
  if(['historial','clientes'].includes(label))$('#navMore').setAttribute('aria-current','page');
  else $('#navMore').removeAttribute('aria-current');
  document.body.classList.toggle('rushScreen',label==='caja'&&Rush.active());
  document.body.classList.toggle('catalogScreen',label==='caja');
  document.body.classList.toggle('counterScreen',label==='mostrador');
  for(const [sel,value] of [['#navCaja','caja'],['#navHist','historial'],['#navOrders','pedidos'],['#navCustomers','clientes']]){
    const btn=$(sel);
    if(label===value||(label==='mostrador'&&value==='pedidos'))btn.setAttribute('aria-current','page');else btn.removeAttribute('aria-current');
  }
  window.scrollTo(0,0);
}
const cardIdFor=id=>id.startsWith('granel-')?'granel':id.startsWith('granelt-')?'granelt':id;
// Solo el distintivo recuerda los toques de 1½ durante la sesión. El pedido
// mantiene los dos productos reales, incluso al pausar o cerrar la aplicación.
const pairTaps=new Map();
const chickenKeys=['entero','medio','unoMedio'];
function cardQuantity(id){
  const pairs=pairTaps.get(order.id)||0;
  if(id==='unoMedio')return pairs;
  const units=order.items.reduce((q,p)=>q+(cardIdFor(p.id)===id?p.qty:0),0);
  return id==='entero'||id==='medio'?units-pairs:units;
}
function cartLines(inBag) {
  if(!order.items.length)return '<p class="empty">Toca un producto para agregarlo a la orden.</p>';
  return order.items.map(p=>`<div class="row"><div><b>${htmlText(p.name)}</b>
    <small>${inBag?money(p.qty*p.price):p.qty+' × '+money(p.price)}${Model.isBulk(p.id)?' · '+p.grams+' g c/u':''}</small></div>
    <div class="stepper"><button class="step" data-delta="-1" data-id="${p.id}" aria-label="Quitar un producto">−</button>
      <b>${p.qty}</b><button class="step" data-delta="1" data-id="${p.id}" aria-label="Añadir un producto">+</button></div>
    </div>`).join('');
}
const count=()=>order.items.reduce((s,p)=>s+p.qty,0);
let zoneSearch='',zoneManual=false,zoneOpen=false,zoneAdding=false;
const orderDelivery=()=>order.delivery&&order.delivery.type==='delivery'&&Model.feeOf(order.delivery)?order.delivery:null;
const pricedBasket=(d=order)=>Model.pricedItems(d.items,!Stock.isOut('dos'));
const orderTotal=()=>Model.totalSale(pricedBasket(),order.delivery);
function promoLabel(){
  const saving=Model.total(order.items)-Model.total(pricedBasket());
  return saving?'Promo aplicada · −'+money(saving):'';
}
function deliveryLine(d){
  if(!d||d.type!=='delivery'||!Model.feeOf(d))return '';
  return `<div class="row"><div><b>Envío a domicilio</b><small>${htmlText(d.colonia||'Otra colonia')}${d.manual?' · Tarifa manual':''}</small></div><b>${money(d.fee)}</b></div>`;
}
const deliveryText=d=>!d||d.type!=='delivery'||!Model.feeOf(d)?'':`Envío a domicilio — ${d.colonia||'Otra colonia'}: ${money(d.fee)}`;
const fastDeliveryButton=(disabled=false)=>`<button type="button" class="secondary fastDelivery" data-fast-delivery ${disabled?'disabled':''}>${checkoutType()==='delivery'?'Cambiar entrega':'Domicilio'}</button>`;
const cartSummary=(inBag=false)=>{
  const discount=promoLabel();
  const lines=cartLines(inBag)+(discount?'<small class="salePromo">'+discount+'</small>':'')+deliveryLine(orderDelivery());
  const total=inBag&&checkoutType()==='pickup'?'':`<div class="sum"><span>Total</span><b>${money(orderTotal())}</b></div>`;
  return inBag?`<div class="bagLines" role="region" aria-label="Productos en la orden" tabindex="0">${lines}</div>${total}`:lines+total;
};
function undoButton(){
  const last=lastAddition?.orderId===order.id?lastAddition:null;
  const action=last?.pair?'Deshacer entero y medio':last?`Deshacer una unidad de ${htmlText(last.label)}`:'Deshacer la última unidad';
  return `<button type="button" class="secondary" data-undo-unit aria-label="${action}" ${!last||last.undone?'disabled':''}>Deshacer</button>`;
}
function pauseButton(){
  const full=pausedDrafts.length>=2;
  return `<button type="button" class="secondary pauseDraft" data-pause-draft="${htmlText(order.id)}"
    ${!count()||full?'disabled':''}>${full?'2 en pausa':'Pausar'}</button>`;
}
function parkedPanel(){
  if(!pausedDrafts.length)return '';
  const today=Model.businessDay(new Date());
  return `<section class="parked" aria-label="Pedidos en pausa"><div class="parkedList">${pausedDrafts.map(({draft:d,at})=>{
    const client=customerById(d.customerId)?.name;
    const date=Model.businessDay(new Date(at))===today?'':fmtDate(new Date(at),{day:'numeric',month:'short'})+' · ';
    const desc=[client,d.delivery?.type==='delivery'?(d.delivery.colonia||'Domicilio'):''].filter(Boolean).map(htmlText);
    desc.push(orderSummary(d));
    return `<button class="secondary resumeDraft" type="button" data-resume-draft="${htmlText(d.id)}">
      <b>Retomar · ${money(Model.totalSale(pricedBasket(d),d.delivery))}</b>
      <span>${desc.join(' · ')} · ${date}${clock(at)}</span></button>`;
  }).join('')}</div><small class="swapHint"></small></section>`;
}
async function switchCapture(id=null){
  if(saving||view!=='caja'||!ready||(modal.open&&dialog!=='payment'&&dialog!=='rushPaused'))return;
  if(id?!pausedDrafts.some(p=>p.draft.id===id):(!count()||pausedDrafts.length>=2))return;
  saving=true;
  const locked=modal.open;
  if(locked)body.inert=true;
  try{
    await pending;
    const result=await Storage.switchDraft(order,id,newOrder());
    order=result.next;pausedDrafts=result.paused;
    group=0;lastAddition=null;method='Efectivo';checkoutOpen={};
    zoneSearch='';zoneManual=false;zoneOpen=false;zoneAdding=false;
    if(modal.open)modal.close();
    dialog='';document.body.dataset.draft='saved';
    catalog();
    if(id)notice('Orden retomada · '+money(orderTotal()),true);
  }catch{
    notice('No se pudo cambiar de orden. La bolsa sigue abierta.');
  }finally{if(locked)body.inert=false;saving=false;}
}
async function showRecent(){
  if(modal.open||view!=='pedidos')return;
  saving=true;
  try{
    const rows=await Storage.recentOrders();
    const list=rows.map(t=>orderButton(t,true,Date.now(),'data-recent-id')).join('');
    modalView('recent','Últimos folios',list?'<div class="recentList">'+list+'</div>':'<p class="empty">Todavía no hay pedidos registrados.</p>');
  }catch{notice('No se pudieron leer los últimos folios.');}
  finally{saving=false;}
}
async function openRecent(id){
  if(!['recent','handoff'].includes(dialog)||!['caja','pedidos'].includes(view)||saving)return;
  saving=true;
  try{
    const t=await Storage.getOrder(id);
    if(!t)throw new Error();
    orderDetail(t);
  }catch{notice('No se encontró el pedido. Vuelve a abrir la lista.');}
  finally{saving=false;}
}
function holdButton(){
  const dispatch=checkoutType()==='delivery'&&Pilot.prepareNew();
  return `<button type="button" class="secondary quickHold" data-quick-hold="${htmlText(order.id)}"
    ${count()?'':'disabled'}>${dispatch?'Guardar y enviar <small>Sin cobrar</small>':'Guardar sin cobrar'}</button>`;
}
function exactCashButton(){
  if(checkoutType()!=='pickup')return '';
  const total=orderTotal();
  return `<button type="button" class="primary exactCash" aria-label="Efectivo exacto Cobrar ${money(total)}" data-quick-cash="${total}" ${total>0?'':'disabled'}>
    <span class="payLabel"><b>Cobrar</b><small>Efectivo exacto</small></span><strong>${money(total)}</strong></button>`;
}
function bag(){return `<div class="bagTitle"><h2>${count()?'<button data-review-cart aria-label="Ver orden">Orden actual ›</button>':'Orden actual'}</h2>${fastDeliveryButton(!count())}</div>
  ${cartSummary(true)}<div class="bagActions">
    <div class="saleDraft" ${!count()&&!lastAddition?'hidden':''}>${undoButton()}${pauseButton()}${holdButton()}</div>${Simple.payments()}</div>`;}
function checkoutFeedback(){
  if(!lastCheckout)return '';
  const {saved}=lastCheckout, paid=Model.reportable(saved),waiting=missingAddress(saved);
  const plan=Model.deliveryCashPlan(saved),payment=Model.lastPayment(saved);
  const change=paid&&payment.change>0?' · Cambio '+money(payment.change):plan?.change?' · Llevar '+money(plan.change)+' de cambio':'';
  return `<section class="lastCheckout"><button type="button" data-last-checkout><span role="status"><b>${Shift.isLatest(saved)?'Último cobro · '+payment.method:paid?'Venta guardada':Model.stage(saved)==='void'?'Anulado':'Pedido guardado'} · ${money(Shift.isLatest(saved)?payment.amount:saved.total)}</b><small>Folio ${folio(saved)} · ${Model.stage(saved)==='void'?'Anulado':paid?'Pagado':'Por cobrar'} · ${waiting?'Dirección pendiente':Model.orderStages[Model.stage(saved)]}${change}</small></span></button>
    <div class="checkoutActions">${waiting?`<button class="secondary pendingAddress" data-add-address="${saved.id}">Agregar dirección</button>`:''}
    ${Model.stage(saved)!=='void'?`<button class="secondary" data-last-comanda="${saved.id}" aria-label="Comanda PDF del folio ${folio(saved)}">PDF</button>`:''}
    ${Model.canDeliverPickup(saved)?'<button class="primary" data-last-deliver>Entregar</button>':''}</div></section>`;
}
async function deliverLastPickup(){
  if(saving||!lastCheckout)return;
  const previous=lastCheckout.saved;
  if(!Model.canDeliverPickup(previous))return;
  saving=true;
  const button=$('[data-last-deliver]');
  if(button)button.disabled=true;
  try{
    const latest=await Storage.getOrder(previous.id);
    if(!latest)throw new Error('No se encontró ese folio.');
    if(Model.canDeliverPickup(latest)){
      lastCheckout={saved:await Storage.updateOrder(latest.id,(latest.audit||[]).length,{kind:'pickup-delivered',reason:'Entrega en mostrador'})};
    }else{
      lastCheckout={saved:latest};
      if(Model.stage(latest)!=='delivered')throw new Error('El pedido ya cambió. Revisa el folio antes de entregar.');
    }
    trackPendingOrder(lastCheckout.saved);
    catalog();
  }catch(e){
    if(lastCheckout?.saved!==previous){trackPendingOrder(lastCheckout.saved);if(view==='caja')catalog();}
    notice(e.message||'No se pudo marcar entregado. Revisa el pedido.');
  }finally{saving=false;if(button)button.disabled=false;}
}
main.addEventListener('error',e=>{
  if(e.target.matches?.('.product img')){
    e.target.closest('.product').classList.add('noimg');
    e.target.remove();
  }
},true);
let stockRenderDay=null;
function catalog(freshSale){
  stockRenderDay=Model.businessDay(new Date());
  switchView('caja');
  if(Rush.active())return Rush.render(freshSale);
  const cards=Model.products.filter(p=>p.group===group);
  if(group===0)cards.push({id:'unoMedio',name:'1½ pollos',price:Model.editProduct('entero').price+Model.editProduct('medio').price});
  if(group===1)cards.push({id:'granel',name:'Poc-chuc a granel',image:'granel',priceNote:'$100 a $360'});
  if(group===2)cards.push({id:'granelt',name:'Tortillas a granel',image:'granelt',priceNote:money(Model.tortillaRate())+' el kilo'});
  main.innerHTML=`<div class="catalogContent"><div class="layout"><section>
    ${Simple.toolbar()}${Shift.lastButton()}${checkoutFeedback()}
    <div class="tabs">${Model.groups.map((n,i)=>`<button class="tab ${group===i?'active':''}" data-group="${i}" aria-pressed="${group===i}">${n}</button>`).join('')}</div><div class="grid${group===2?' compactSides':''}">${cards.map(p=>{
    const q=cardQuantity(p.id), out=p.id==='unoMedio'?Stock.isOut('entero')||Stock.isOut('medio'):Stock.isOut(p.id);
    const portion=Simple.portion(p.id),withImage=group===2&&p.image;
    const label=portion?portion+'<span class="catalogName">'+htmlText(p.name)+'</span>':
      p.id==='granel'?'<strong aria-hidden="true">A granel</strong><span class="catalogName">Poc-chuc a granel</span>':'<strong>'+htmlText(p.name)+'</strong>';
    return `<button class="product${group!==2?' portionCard':withImage?'':' noimg'}" data-product="${p.id}" ${out?'disabled':''}>
      ${withImage?`<img alt="" src="img/${p.image}.webp">`:''}${q?`<span class="quantity">×${q}</span>`:''}
      <span class="desc">${label}<span class="price">${p.price?money(p.price):(p.priceNote||'')}</span>
      ${out?'<small class="stockBadge">Agotado por hoy</small>':''}</span></button>`;
  }).join('')}</div><div id="startDay">${Simple.reminder(stockRenderDay)}</div></section>
    <aside class="bag"><div id="bag">${bag()}</div></aside></div></div><div class="mobileCheckout"></div>`;
  refreshMobileBag();
}
function refreshMobileBag(){
  const mobile=$('.mobileCheckout');
  if(!mobile)return;
  const units=count(),delivery=checkoutType()==='delivery';
  const desc=pricedBasket().map(p=>p.qty+' × '+p.name).join(' · ');
  $('.saleTools h1').textContent=delivery?'A domicilio':'Venta en local';
  if(units)$('#startDay').replaceChildren();
  mobile.classList.toggle('emptySale',!units);
  mobile.innerHTML=`<div class="currentSale">
    <button class="mobileBag" data-review-cart ${units?'':'disabled'} aria-label="Ver orden · ${units} · ${money(orderTotal())}">
      <span id="mobileCount">${units?'Orden actual ›':'Orden vacía'}</span>
      <span id="mobileTotal" ${delivery?'':'hidden'}>${money(orderTotal())}</span>
      ${units?`<small>${promoLabel()?promoLabel()+' · ':''}${htmlText(desc)}</small>`:'<small>Toca un producto para empezar.</small>'}</button>${fastDeliveryButton(!units)}</div>
    <div class="saleDraft">${undoButton()}${pauseButton()}${holdButton()}</div>${Simple.payments()}`;
}
function refreshCartSection(region,html){
  if(!region)return;
  const focus=document.activeElement;
  const step=region.contains(focus)&&focus.dataset?.delta?focus.dataset:null;
  region.innerHTML=html;
  if(step){
    const match=[...region.querySelectorAll('[data-delta]')].find(b=>b.dataset.id===step.id&&b.dataset.delta===step.delta);
    (match||region.querySelector('[data-delta], [data-pay]')||$('#received')||$('#finish'))?.focus({preventScroll:true});
  }
}
function refreshBag(){
  if(Rush.active())return Rush.cart();
  if(!$('#bag'))return;
  const scroll=$('.bagLines')?.scrollTop||0;
  refreshCartSection($('#bag'),bag());
  $('.bagLines').scrollTop=scroll;
  refreshMobileBag();
}
function refreshCart(id){
  refreshBag();
  // Cambian la bolsa y el distintivo; los nodos del catálogo no se reemplazan.
  const keys=chickenKeys.includes(id)?chickenKeys:[id];
  for(const card of main.querySelectorAll('[data-product]')){
    if(!keys.includes(card.dataset.product))continue;
    const qty=cardQuantity(card.dataset.product);
    let badge=card.querySelector('.quantity');
    if(qty&&!badge){
      badge=document.createElement('span');badge.className='quantity';
      card.insertBefore(badge,card.querySelector('.desc'));
    }
    if(qty)badge.textContent='×'+qty;else badge?.remove();
  }
  if(dialog==='payment'){
    refreshCartSection($('#paymentCart'),cartSummary());
    $('#finish').textContent='Cobrar '+money(orderTotal())+' '+paySuffix[method];
    refreshPayment();refreshStockWarning();
  }
}
// Serializing writes keeps taps, draft persistence and checkout in the same order.
let pending=Promise.resolve();
function persistDraft(){
  const snapshot=JSON.parse(JSON.stringify(order));
  document.body.dataset.draft='pending';
  const write=pending.then(()=>Storage.saveDraft(snapshot));
  pending=write.then(()=>{
    if (pending===latest) document.body.dataset.draft='saved';
  }).catch(()=>{document.body.dataset.draft='error';notice('No se pudo guardar la orden en curso.');});
  const latest=pending;
  return write;
}
function change(p,delta,undo=false){
  if(saving||!ready||!p)return;
  if(delta>0&&Stock.isOut(p.id)){notice('Este producto está agotado por hoy.');return;}
  const row=order.items.find(i=>i.id===p.id);
  if(row)row.qty+=delta;else if(delta>0)order.items.push({...p,qty:1});
  order.items=order.items.filter(i=>i.qty>0);
  // Si se quita una parte del atajo, muestra la otra por separado.
  if(delta<0&&(p.id==='entero'||p.id==='medio')&&pairTaps.get(order.id)>row.qty)pairTaps.set(order.id,row.qty);
  const previous=Rush.active()?lastAddition:null;
  lastAddition=undo&&Rush.active()?previous?.previous??null:delta>0||undo?{previous,
    orderId:order.id,id:p.id,label:Model.isBulk(p.id)?`${p.name} · ${money(p.price)}`:p.name,undone:undo
  }:null;
  persistDraft();
  refreshCart(cardIdFor(p.id));
}
function addChickenPair(){
  if(saving||!ready||modal.open||view!=='caja')return;
  if(Stock.isOut('entero')||Stock.isOut('medio')){notice('Revisa la disponibilidad de pollo.');return;}
  for(const id of ['entero','medio']){
    const row=order.items.find(i=>i.id===id);
    if(row)row.qty++;else order.items.push({...Model.editProduct(id),qty:1});
  }
  pairTaps.set(order.id,(pairTaps.get(order.id)||0)+1);
  lastAddition={orderId:order.id,id:'unoMedio',label:'1½ pollos',pair:true,previous:Rush.active()?lastAddition:null};
  persistDraft();
  refreshCart('unoMedio');
}
function undoLastUnit(){
  if(!lastAddition||lastAddition.orderId!==order.id||lastAddition.undone||view!=='caja'||modal.open)return;
  if(lastAddition.pair){
    for(const p of order.items)if(['entero','medio'].includes(p.id))p.qty--;
    order.items=order.items.filter(i=>i.qty>0);
    lastAddition=Rush.active()?lastAddition.previous:null;
    pairTaps.set(order.id,Math.max(0,(pairTaps.get(order.id)||0)-1));
    persistDraft();refreshCart('unoMedio');return;
  }
  const item=order.items.find(p=>p.id===lastAddition.id);
  if(item)change(item,-1,true);
}
function cents(input){
  const value=input.trim().replace(',','.');
  if(!/^\d{1,9}(?:\.\d{1,2})?$/.test(value))return NaN;
  return Math.round(Number(value)*100);
}
let bulkKind='granel';
function bulkDialog(kind){
  if(Stock.isOut(kind||'granel')){notice('Este producto está agotado por hoy.');return;}
  bulkKind=kind||'granel';
  const tort=bulkKind==='granelt';
  modalView('bulk',tort?'Tortillas a granel':'Poc-chuc a granel',`<label class="field">Importe en pesos<input id="bulkAmount" inputmode="decimal" placeholder="${tort?'$5 a $120':'$100 a $360'}"></label><p class="hint" id="bulkHint"></p><button class="primary" id="addBulk" disabled>Agregar a la orden</button>`);
  bulkHint();$('#bulkAmount').focus();
}
function bulkLine(){
  const amount=cents($('#bulkAmount').value);
  return bulkKind==='granelt'?Model.bulkTortillas(amount):Model.bulk(amount);
}
function bulkHint(){
  const line=bulkLine();
  $('#bulkHint').textContent=line?`${line.grams} g · Referencia ${money(line.rate)} por kg`
    :(bulkKind==='granelt'?'Ingresa un importe entre $5 y $120.':'Ingresa un importe entre $100 y $360.');
  $('#addBulk').disabled=!line;
}
function zoneListHtml(){
  const matches=Zones.search(zoneSearch);
  return matches.slice(0,30).map(z=>`<button class="ticket" data-zone="${z.id}" aria-pressed="${order.delivery&&order.delivery.zoneId===z.id}"><span><b>${htmlText(z.name)}</b>${z.note?`<small>${htmlText(z.note)}</small>`:''}</span><strong>${money(z.fee)} ›</strong></button>`).join('')
    +(matches.length>30?'<p class="hint">Acota la búsqueda para ver más colonias.</p>':'')
    +(!matches.length?'<p class="empty">Sin coincidencias.</p>':'');
}
function renderZoneList(){const list=$('#zoneList');if(list)list.innerHTML=zoneListHtml();}
const checkoutType=()=>order.delivery?.type==='delivery'?'delivery':'pickup';
function deliveryChoice(){
  const type=checkoutType();
  return `<h3>Entrega</h3><div class="methods"><button data-delivery-type="pickup" aria-pressed="${type==='pickup'}" class="method ${type==='pickup'?'active':''}">Mostrador</button><button data-delivery-type="delivery" aria-pressed="${type==='delivery'}" class="method ${type==='delivery'?'active':''}">A domicilio</button></div>`;
}
function deliveryContact(value='',share=true){
  return `<div class="dispatchContact">
    <label class="field">Teléfono de entrega (opcional)<input type="tel" inputmode="tel" id="deliveryPhone" autocomplete="off" maxlength="24" placeholder="10 dígitos" value="${htmlText(value)}"></label>
    <label class="check"><input id="shareDeliveryPhone" type="checkbox" ${share?'checked':''}> Compartir con el repartidor mientras esté activo</label>
  </div>`;
}
function readDeliveryPhone(){
  const field=$('#deliveryPhone');
  if(!$('#shareDeliveryPhone')?.checked)return '';
  // Si el cliente se vinculó después de abrir Cobrar, usar su ficha solo
  // cuando Caja no ha borrado ni cambiado el número para esta entrega.
  const number=field?.value.trim()||
    (dialog==='payment'&&order.deliveryPhoneDraft==null?customerById(order.customerId)?.phone:'');
  if(!number)return '';
  const normalized=mexicoPhone(number);
  if(!normalized){
    notice('Revisa los 10 dígitos o desmarca Compartir para continuar.');
    $('#deliveryPhone').focus();
  }
  return normalized;
}
function deliveryCheckout(){
  if(checkoutType()!=='delivery')return '';
  let html='';
  const d=orderDelivery();
  // La colonia es un desplegable cerrado por defecto: el botón muestra la
  // elección y su tarifa; al tocarlo se abre el buscador con la lista.
  const label=d?`${htmlText(d.colonia||'Otra colonia')} · ${money(d.fee)}`:'Selecciona la colonia';
  html+=`<div class="field"><span>Colonia</span><button type="button" class="secondary zoneToggle" data-zone-toggle aria-expanded="${zoneOpen}" aria-haspopup="true"><span>${label}</span><span aria-hidden="true">${zoneOpen?'▴':'▾'}</span></button></div>`;
  if(zoneOpen){
    html+=`<label class="field">Colonia<input type="search" id="zoneSearch" autocomplete="off" maxlength="100" placeholder="Busca la colonia" value="${htmlText(zoneSearch)}"></label><button class="quiet" type="button" data-zone-add aria-expanded="${zoneAdding}">¿No aparece la colonia? Agregar</button>`;
    if(zoneAdding)html+=`<div class="zoneAddPanel">
      <label class="field">Nombre de la colonia<input id="newZoneName" maxlength="100" value="${htmlText(zoneSearch.trim())}"></label>
      <label class="field">Tarifa de envío en pesos<input id="newZoneFee" inputmode="decimal" maxlength="12" placeholder="Ej. 25"></label>
      <label class="check"><input type="checkbox" id="newZoneCovered"> Confirmo que está dentro de nuestra zona de reparto.</label>
      <p class="hint">Hasta $30. No cruces Av. Itzáes ni el Periférico; no se entrega en Kanasín. Para una excepción autorizada en un pedido, usa tarifa manual.</p>
      <button class="secondary" type="button" data-zone-save>Guardar y seleccionar colonia</button>
    </div>`;
    html+=`<div id="zoneList">${zoneListHtml()}</div>`;
    if(zoneManual){
      html+=`<p class="hint">Tarifa manual para «${htmlText(zoneSearch.trim()||'Otra colonia')}». Queda registrada como manual en la nota.</p><div class="methods">${Zones.manualFees.map(f=>`<button data-manual-fee="${f}" aria-pressed="${!!(d&&d.manual&&d.fee===f)}" class="method ${d&&d.manual&&d.fee===f?'active':''}">${money(f)}${f===3500?' excepcional':''}</button>`).join('')}</div><label class="field">Otro importe (pesos)<input id="manualFee" inputmode="decimal" placeholder="Ej. 40"></label><button class="secondary" data-manual-custom>Aplicar importe</button>`;
    }else{
      html+='<button class="quiet" data-zone-manual>Otra colonia / tarifa manual</button>';
    }
  }
  html+=d?(d.manual?`<p class="hint">${htmlText(deliveryText(d))} (tarifa manual)</p>`:'')
    :'<p class="hint">Elige la colonia para aplicar el envío. No cruzamos Av. Itzáes ni el Periférico.</p>';
  const restriction=d&&Zones.byId(d.zoneId)?.id==='mulchechen'?Zones.byId(d.zoneId).note:'';
  if(restriction)html+=`<p class="hint">${htmlText(restriction)}</p>`;
  const c=customerById(order.customerId), address=order.delivery?.address||'', reference=order.delivery?.reference||'';
  html+=`<label class="field">Domicilio de este pedido<textarea id="orderAddress" maxlength="300" rows="2" placeholder="Calle, número y cruces">${htmlText(address)}</textarea></label>
    ${Pilot.prepareNew()?`<p id="dispatchHint" class="hint pendingAddress" role="status" ${Model.hasAddress(order.delivery)?'hidden':''}>Se enviará con dirección pendiente. Complétala en Pedidos antes de salir.</p>
      ${deliveryContact(order.deliveryPhoneDraft??c?.phone??'',order.shareDeliveryPhone!==false)}`:''}
    ${checkoutDetails('checkoutReference',reference.trim()?'Referencias · capturadas':'Agregar referencias',`<label class="field">Referencias (opcional)<input id="orderReference" maxlength="200" value="${htmlText(reference)}" placeholder="Ej. portón blanco"></label>`)}
    ${c?.address?'<button type="button" class="quiet" data-copy-client-address>Usar domicilio de la ficha</button>':''}
    ${c?'<p class="hint">Este domicilio no cambia la ficha del cliente.</p>':''}`;
  return html;
}
function applyDeliveryType(type){
  if(type==='pickup'){
    order.delivery={type:'pickup',zoneId:null,colonia:null,fee:0};
    delete order.expectedCashDraft;delete order.autoAddress;delete order.autoZone;
    delete order.deliveryPhoneDraft;
  }else if(!order.delivery||order.delivery.type!=='delivery'){
    order.delivery={type:'delivery',zoneId:null,colonia:null,fee:0};
    order=draftWithCustomerZone(order,customerById(order.customerId));
  }
}
function setDeliveryType(type){
  const received=checkoutType()===type?$('#received')?.value||'':'';
  zoneOpen=false;zoneAdding=false;
  applyDeliveryType(type);
  persistDraft();
  payDialog(received,true);
}
function beginCheckout(delivery=false){
  method='Efectivo';zoneSearch='';zoneManual=false;zoneOpen=false;zoneAdding=false;checkoutOpen={};
  if(delivery){
    applyDeliveryType('delivery');
    zoneOpen=!orderDelivery();
    persistDraft();
  }
  payDialog();
  if(delivery&&zoneOpen)$('#zoneSearch')?.focus({preventScroll:true});
}
function chooseZone(id){
  const zone=Zones.byId(id);
  if(!zone)return;
  delete order.autoZone;
  order.delivery=Model.deliveryWithAddress(Zones.delivery(zone),order.delivery?.address,order.delivery?.reference);
  zoneManual=false;
  zoneOpen=false;zoneAdding=false;
  persistDraft();
  payDialog($('#received')?.value||'');
}
function applyManualFee(fee){
  if(Zones.isOutside(zoneSearch)){notice('Esa colonia está fuera de cobertura. No se puede aplicar una tarifa.');return;}
  if(!Number.isSafeInteger(fee)||fee<=0){notice('Escribe un importe de envío válido.');return;}
  delete order.autoZone;
  order.delivery=Model.deliveryWithAddress(Zones.manual(fee,zoneSearch),order.delivery?.address,order.delivery?.reference);
  zoneOpen=false;zoneAdding=false;
  persistDraft();
  payDialog($('#received')?.value||'');
}
async function saveZone(button){
  if(saving||dialog!=='payment'||!zoneAdding)return;
  if(!$('#newZoneCovered')?.checked){notice('Confirma que la colonia está dentro de la zona de reparto.');return;}
  const name=$('#newZoneName').value,fee=cents($('#newZoneFee').value);
  saving=true;button.disabled=true;
  try{
    const zone=await Zones.add(name,fee);
    chooseZone(zone.id);
    notice('Colonia guardada en esta caja y seleccionada para el pedido.');
  }catch(e){notice(e.message||'No se pudo guardar la colonia.');}
  finally{saving=false;button.disabled=false;}
}
let checkoutOpen={};
function rememberCheckoutOptions(){
  if(dialog!=='payment')return;
  for(const id of ['checkoutOptions','checkoutNote','checkoutReference','checkoutDeliveryChange']){
    const section=$('#'+id);
    if(section)checkoutOpen[id]=section.open;
  }
}
const checkoutDetails=(id,label,content)=>`<details class="checkoutDetails" id="${id}" ${checkoutOpen[id]?'open':''}><summary>${label}</summary>${content}</details>`;
const paySuffix={Efectivo:'en efectivo',Tarjeta:'con tarjeta',Transferencia:'por transferencia'};
function payDialog(received='',collapseOptions=false){
  rememberCheckoutOptions();
  if(collapseOptions)checkoutOpen.checkoutOptions=false;
  refreshBag();
  const amount=money(orderTotal());
  const pickup=checkoutType()==='pickup';
  const methods=`<div class="checkoutMethods" role="group" aria-label="Forma de pago">${Model.methods.map(m=>`<button type="button" data-method="${m}" aria-pressed="${m===method}" class="method ${m===method?'active':''}">${m}</button>`).join('')}</div>`;
  const choice=checkoutDetails('checkoutOptions',`<span class="checkoutChoice">${pickup?'Mostrador':'A domicilio'}</span> <small>Cambiar entrega</small>`,deliveryChoice());
  const change=method==='Efectivo'?cashControls():'';
  const note=checkoutDetails('checkoutNote',order.kitchenNote?.trim()?'Nota de cocina · capturada':'Agregar nota de cocina',`<label class="field">Nota corta para cocina<textarea id="kitchenNote" maxlength="180" rows="2" placeholder="Ej. Salsa aparte">${htmlText(order.kitchenNote||'')}</textarea></label><small>No incluyas teléfonos ni domicilios.</small>`);
  const cart=`<div id="paymentCart">${cartSummary()}</div>`;
  const buttons=`<div class="fileActions checkoutActions"><button class="primary" id="finish">Cobrar ${amount} ${paySuffix[method]}</button><button class="quiet" data-hold>Guardar sin cobrar</button></div>`;
  const plan=!pickup&&method==='Efectivo'?checkoutDetails('checkoutDeliveryChange',order.expectedCashDraft?.trim()
    ?'Cambio para reparto · anotado':'Anotar cambio para reparto',deliveryCashField(order.expectedCashDraft)):'';
  const sections=pickup
    ?`<section aria-label="Cobro en mostrador">${choice}${change}</section>
       <section aria-label="Productos y detalles">${cart}${customerCheckout()}${note}</section>`
    :`<section aria-label="Entrega">${choice}${customerCheckout()}${deliveryCheckout()}</section>
       <section aria-label="Venta y cobro">${cart}${change}${plan}${note}</section>`;
  const footer=`<div id="checkoutStock" role="status"></div>${methods}<div class="checkoutTotalRow"><span>Total del pedido</span><b id="checkoutTotal">${amount}</b></div>
    <p id="checkoutStatus" class="hint" role="status"></p>${buttons}`;
  modalView('payment','Revisar y cobrar',`<div class="checkoutGrid">${sections}</div>`,footer);
  if($('#received'))$('#received').value=received;
  refreshPayment();checkInventoryAtCheckout();
}
function refreshPayment(){
  const cash=cashState();
  const pendingDelivery=checkoutType()==='delivery'&&!orderDelivery();
  $('#finish').disabled=!count()||!cash.valid||pendingDelivery;
  const pause=body.querySelector('[data-pause-draft]');
  if(pause)pause.disabled=!count()||pausedDrafts.length>=2;
  const planned=refreshDeliveryCash(orderTotal(),!pendingDelivery);
  $('[data-hold]').disabled=!count()||pendingDelivery||!planned.valid;
  const waiting=checkoutRequiresActual()&&!$('#received')?.value.trim();
  if(waiting)$('#finish').disabled=true;
  refreshCashPreview(cash);
  if(waiting)refreshCashWaiting();
  const footer=$('#checkoutStatus');
  if(footer){
    $('#checkoutTotal').textContent=money(orderTotal());
    const status=pendingDelivery?'Selecciona una colonia para continuar.'
      :!cash.valid?'Revisa el efectivo recibido.'
      :waiting?'Captura lo recibido o toca Exacto para cobrar.'
      :!planned.valid?'Revisa el cambio para reparto para guardar.'
      :method==='Efectivo'?$('#change').textContent:method;
    if(footer.textContent!==status)footer.textContent=status;
  }
}
function checkoutRequiresActual(){return method==='Efectivo'&&!!$('#expectedCash')?.value.trim();}
function refreshCashWaiting(){
  $('#change').textContent='Captura el efectivo recibido o toca Exacto para cobrar.';
  body.querySelector('[data-cash-amount=exact]')?.setAttribute('aria-pressed','false');
}
function deliveryCashField(value=''){
  return `<section class="clientSummary deliveryCashPlan"><b>Cambio para reparto</b>
    <label class="field">¿Con cuánto pagará el cliente? (opcional)
    <input id="expectedCash" inputmode="decimal" maxlength="12" placeholder="Ej. 500" value="${htmlText(value)}" aria-describedby="expectedCashPreview"></label>
    <small id="expectedCashPreview" role="status"></small></section>`;
}
function deliveryPlan(total,entered){
  const expected=entered?cents(entered):null;
  const valid=!entered||(Number.isSafeInteger(expected)&&expected>=total&&expected>0);
  return {expected,valid};
}
function refreshDeliveryCash(total,complete=true){
  const input=$('#expectedCash'), label=$('#expectedCashPreview');
  const entered=input?.value.trim()||'';
  const {expected,valid}=deliveryPlan(total,entered);
  if(label)label.textContent=!entered?'Solo indica qué cambio llevar. No registra un cobro.'
    :!complete?'Selecciona la colonia para calcular el cambio.'
    :!valid?'El efectivo previsto debe ser válido y cubrir el total.'
    :expected===total?'Pago exacto previsto · Sin cambio a llevar.'
    :'Llevar '+money(expected-total)+' de cambio · Sin cobrar.';
  if(input)input.setAttribute('aria-invalid',String(complete&&!valid));
  return {expected,valid};
}
const quickCashAmounts=[50,100,200,500];
function cashControls(optional=false){
  return `<label class="field checkoutCash">Efectivo recibido${optional?' (opcional)':''}<input id="received" inputmode="decimal" placeholder="Pago exacto"></label>
    <div class="cashShortcuts" role="group" aria-label="Efectivo: importes rápidos">
      ${quickCashAmounts.map(amount=>`<button type="button" class="secondary cashShortcut" data-cash-amount="${amount}" aria-pressed="false">${money(amount*100)}</button>`).join('')}
      <button type="button" class="secondary cashShortcut" data-cash-amount="exact" aria-pressed="false">Exacto</button>
    </div><p class="hint" id="change" role="status"></p>`;
}
function refreshCashPreview(cash){
  const received=$('#received'),label=$('#change');
  if(!received||!label)return;
  const entered=received.value.trim();
  label.textContent=entered?(cash.valid?'Cambio '+money(cash.change):'Revisa el efectivo recibido.'):'Cambio $0 · Pago exacto';
  const selected=entered?String(cents(entered)/100):'exact';
  for(const button of body.querySelectorAll('[data-cash-amount]'))button.setAttribute('aria-pressed',String(button.dataset.cashAmount===selected));
}
function chooseCashAmount(amount){
  const received=$('#received');
  if(!received||method!=='Efectivo'||!['payment','orderpay'].includes(dialog))return;
  if(amount!=='exact'&&!quickCashAmounts.includes(Number(amount)))return;
  const explicit=dialog==='orderpay'?requiresActualCash(openedOrder):checkoutRequiresActual();
  const total=dialog==='orderpay'?openedOrder.total:orderTotal();
  received.value=amount==='exact'?(explicit?String(total/100):''):amount;
  // Solo prellena efectivo; cobrar conserva su propio botón y validación.
  if(dialog==='payment')refreshPayment();else refreshOrderPayment();
}
function cashState(total=orderTotal()){
  const input=$('#received');
  const received=input&&input.value.trim()?cents(input.value):total;
  return {received,valid:Number.isSafeInteger(received)&&received>=total,change:received-total};
}
async function finish(payNow,exactTotal=null,holdId=null,directMethod='Efectivo'){
  if(saving||!count())return;
  const directHold=holdId!==null,quick=directHold||exactTotal!==null;
  if(directHold){
    if(payNow||holdId!==order.id||!ready||modal.open||view!=='caja')return;
    if(checkoutType()==='delivery'&&!orderDelivery()){
      beginCheckout(true);notice('Selecciona una colonia para guardar el pedido.');return;
    }
  }else if(quick){
    // Nunca leer el método ni el importe de un diálogo de cobro anterior.
    if(!payNow||!ready||view!=='caja'||modal.open||checkoutType()!=='pickup'||
       !Number.isSafeInteger(exactTotal)||exactTotal<=0||exactTotal!==orderTotal())return;
    if(!Model.methods.includes(directMethod))return;
    method=directMethod;
  }else if(dialog!=='payment'||checkoutType()==='delivery'&&!orderDelivery())return;
  const cash=!payNow?null:quick?{received:exactTotal,change:0,valid:true}:cashState();
  // El diálogo cerrado puede contener montos y datos de otro cliente.
  // Los atajos solo leen el borrador activo, nunca controles ocultos.
  const delivery=checkoutType()==='delivery';
  const planned=payNow?null:directHold?
    deliveryPlan(orderTotal(),delivery?order.expectedCashDraft?.trim():''):refreshDeliveryCash(orderTotal());
  if(directHold&&!planned.valid){
    beginCheckout();notice('Revisa el cambio para reparto antes de guardar.');return;
  }
  if(payNow?(!cash.valid||(!quick&&checkoutRequiresActual()&&!$('#received')?.value.trim())):!planned.valid)return;
  let phone='';
  if(delivery&&Pilot.prepareNew()){
    if(directHold){
      const raw=(order.deliveryPhoneDraft??customerById(order.customerId)?.phone??'').trim();
      if(order.shareDeliveryPhone!==false&&raw)phone=mexicoPhone(raw);
      if(phone===null){
        beginCheckout();notice('Revisa el teléfono antes de enviar el pedido.');$('#deliveryPhone')?.focus();return;
      }
    }else phone=readDeliveryPhone();
    if(phone===null)return;
  }
  saving=true;
  const buttons=quick?main.querySelectorAll('[data-quick-cash]:enabled, [data-quick-hold]:enabled, [data-rush-pay]:enabled'):body.querySelectorAll('button:enabled');
  buttons.forEach(b=>b.disabled=true);
  const date=new Date();
  const sale={orderId:order.id,items:JSON.parse(JSON.stringify(pricedBasket())),time:date.toISOString(),day:Model.businessDay(date),total:orderTotal(),method:payNow?method:null};
  if(order.delivery)sale.delivery=Model.deliveryWithAddress({...order.delivery},order.delivery.address,order.delivery.reference);
  if(phone)sale.deliveryPhone=phone;
  else if(checkoutType()==='delivery'&&(order.shareDeliveryPhone===false||
    (!directHold&&$('#deliveryPhone')&&!$('#shareDeliveryPhone').checked)||order.deliveryPhoneDraft===''))sale.withholdDeliveryPhone=true;
  if(planned?.expected!=null)sale.expectedCash=planned.expected;
  if(customerById(order.customerId))sale.customerId=order.customerId;
  const note=Model.kitchenNote(order.kitchenNote);
  if(note)sale.kitchenNote=note;
  if(payNow&&method==='Efectivo'){sale.received=cash.received;sale.change=cash.change;}
  let saved;
  try{
    await pending;
    saved=await Storage.checkout(Model.initial(sale,date),{quick});
  }catch{
    buttons.forEach(b=>b.disabled=false);
    if(!quick)refreshPayment();
    notice('No se pudo guardar. La orden sigue abierta.');
    return;
  }finally{saving=false;}
  if(!saved){
    buttons.forEach(b=>b.disabled=false);
    beginCheckout();
    notice(directHold?'Revisa las existencias. El pedido sigue abierto.':'Revisa las existencias. No se registró el cobro.');
    return;
  }
  lastCheckout={saved};
  pairTaps.delete(order.id);
  order=newOrder();lastAddition=null;group=0;method='Efectivo';zoneSearch='';zoneManual=false;zoneOpen=false;zoneAdding=false;
  if(modal.open)modal.close();
  dialog='';
  trackPendingOrder(saved);
  catalog(saved);
  Thermal.onPaid(saved);
  if(saved.reparto)Pilot.pump();
}
let historyTab='cut',periodMode='week',trendAnchor=selectedDay,shownRange,shownPoints=[],receiptSale;
const historyControls=()=>`<div class="historyActions"><button class="secondary" id="openExport">Exportar a Excel</button>
  <button class="secondary" id="openBackup">Respaldo de la caja</button></div>`;
const historyHeader=()=>`<div class="date">El Pollo Fiestero</div><h1>Historial de ventas</h1>
  <div class="tabs" aria-label="Vistas del historial">${[['cut','Corte diario'],['trend','Evolución de ventas']].map(([tab,label])=>
    `<button type="button" class="tab ${historyTab===tab?'active':''}" data-history-tab="${tab}" aria-pressed="${historyTab===tab}">${label}</button>`).join('')}</div>`;
let busyFile=false;
function insightsPanel(range,data,today){
  const {count,average,previous,totalBefore,delta,products,peak,hour,high,low}=data;
  const day=(key,opts={day:'numeric',month:'short'})=>new Intl.DateTimeFormat('es-MX',{timeZone:'UTC',...opts}).format(new Date(key+'T00:00:00Z'));
  const dates=range.mode==='year'?{day:'numeric',month:'short',year:'numeric'}:undefined;
  const period=day(previous.first,dates)+' – '+day(previous.last,dates);
  const percent=delta===null?'':new Intl.NumberFormat('es-MX',{style:'percent',signDisplay:'exceptZero',maximumFractionDigits:1}).format(delta/100);
  const detail=([key,total],label)=>`<button class="secondary insightDay" data-cut-day="${key}">
    <span>${label}</span><b>${day(key,{weekday:'short',day:'numeric',month:'short'})}</b>${money(total)}</button>`;
  const row=p=>{
    const change=p.qty-p.before;
    return `<div class="productRank"><span>${htmlText(p.name)}</span><b>${p.qty}</b>
      ${totalBefore?`<span class="${change>0?'rise':change<0?'fall':''}">${change>0?'+':''}${change}</span>`:''}</div>`;
  };
  const hasSales=products.length>0;
  return `<section class="panel insights"><h2>Resumen del periodo</h2>
    <div class="insightGrid"><div><span>Cobros</span><b>${count}</b></div>
      <div><span>Ticket promedio</span><b>${count?money(average):'—'}</b></div>
      <div><span>Hora pico</span><b>${peak?hour+'–'+(hour+1)+' h':'—'}</b></div></div>
    ${data.hasNotebook?'<p class="insightNote">Las ventas y productos incluyen la libreta. El número de cobros, el promedio y la hora pico usan solo folios.</p>':''}
    ${peak?`<p class="insightNote">${peak} ${peak===1?'pedido recibido':'pedidos recibidos'} en esa franja, incluidos los pendientes.</p>`:''}
    <p class="comparison">${delta===null?'Sin cobros registrados del '+period:`<b class="${delta>0?'rise':delta<0?'fall':''}">${percent}</b> frente al ${period} · ${money(totalBefore)}`}
    ${today<=range.last?' · Hoy sigue en curso.':''}</p>
    ${low&&high[1]!==low[1]?`<h3>Días con ventas · sin contar hoy</h3>
      <div class="insightDays">${detail(high,'Mayor importe') + detail(low,'Menor importe')}</div>`:''}
    ${hasSales?`<h3>Productos más vendidos</h3>
      <div class="productRank insightNote"><span>Presentación</span><span>Cant.</span>${totalBefore?'<span>Cambio</span>':''}</div>
      ${products.slice(0,4).map(row).join('')}
      ${products.length>4?`<details><summary>Ver los demás productos (${products.length-4})</summary>${products.slice(4).map(row).join('')}</details>`:''}
      <p class="insightNote">Unidades cobradas por presentación.${totalBefore?' El cambio es la diferencia en unidades frente al periodo anterior.':''}</p>`:
      '<p class="hint">Todavía no hay ventas cobradas en este periodo.</p>'}
    </section>`;
}
function trendPanel(range,points){
  const amount=points.reduce((sum,p)=>sum+(p.total||0),0);
  const canAdvance=range.last<Model.businessDay(new Date());
  const labels={week:'Semana',month:'Mes',year:'Año'};
  const rows=points.filter(p=>p.total!==null).map(p=>`<div class="row"><span>${p.label}</span><b>${money(p.total)}</b></div>`).join('');
  return `<section class="panel trend"><h2>Evolución de ventas</h2>
    <div class="tabs">${Object.entries(labels).map(([k,v])=>`<button class="tab ${k===range.mode?'active':''}" data-period="${k}" aria-pressed="${k===range.mode}">${v}</button>`).join('')}</div>
    <div class="periodNav"><button class="step" data-move="-1" aria-label="Periodo anterior">‹</button><b>${Reports.heading(range)}</b><button class="step" data-move="1" aria-label="Periodo siguiente" ${canAdvance?'':'disabled'}>›</button></div>
    <div class="trendTotal"><strong>${money(amount)}</strong> <small>MXN en el periodo</small></div>
    ${Reports.chart(points,money,range.mode)}<div id="pointValue" role="status">Toca la gráfica para ver el importe.</div>
    <details><summary>Ver importes por ${range.mode==='year'?'mes':'día'}</summary>${rows||'<p class="hint">Periodo futuro.</p>'}</details></section>`;
}
function exportDialog(){
  modalView('export','Exportar a Excel',`<p class="hint">Los cobros van por fecha de pago. La hoja «Pedidos por origen» muestra los folios de la fecha en que se levantaron y su estado actual.</p>
    <div class="fileActions"><button class="secondary" data-excel="day">Día del corte · ${selectedDay}</button>
    <button class="secondary" data-excel="period">Periodo de la gráfica · ${Reports.heading(shownRange)}</button>
    <button class="primary" data-excel="all">Todo el historial</button></div>`);
}
async function makeFile(button,generator){
  if(busyFile)return;
  busyFile=true;button.disabled=true;
  if($('#fileFeedback'))$('#fileFeedback').textContent='';
  try{await generator();}
  catch(e){notice(e.message||'No se pudo generar el archivo.');}
  finally{busyFile=false;button.disabled=false;}
}
function downloadComanda(button,id){
  return makeFile(button,async()=>{
    const pedido=await Storage.getOrder(id);
    if(!pedido||Model.stage(pedido)==='void')throw new Error('La comanda de este folio ya no está disponible.');
    await outputFile(await Receipts.comanda(pedido),`Comanda-${folio(pedido)}.pdf`);
  });
}
async function exportExcel(scope){
  const range=scope==='day'?{first:selectedDay,last:selectedDay}:scope==='period'?shownRange:{};
  const within=day=>!range.first||day>=range.first&&day<=range.last;
  const all=await Storage.activity();
  const sales=all.filter(t=>Model.reportable(t)&&within(Model.saleDay(t)))
    .map(t=>({...t,day:Model.saleDay(t),time:t.paidAt||t.time}));
  const audit=all.flatMap(t=>(t.audit||[]).filter(e=>within(Model.businessDay(new Date(e.time)))).map(e=>({...e,id:t.id})));
  const placed=all.filter(t=>!t.notebook&&within(t.day));
  if(!sales.length&&!audit.length&&!placed.length){notice('No hay ventas ni movimientos en el intervalo elegido.');return;}
  const name='Ventas-Pollo-Fiestero-'+(range.first?(range.first===range.last?range.first:range.first+'_'+range.last):'historial');
  await outputFile(await Workbook.create(sales,audit,placed),name+'.xlsx');
}
async function exportReceipt(type,share){
  const t=receiptSale;
  const file=type==='pdf'?await Receipts.pdf(t):await Receipts.png(t);
  await outputFile(file,`Pollo-Fiestero-${t.day}-Folio-${Receipts.folio(t)}.${type}`,share);
}
function showPoint(event){
  const chart=event.target.closest('.salesChart');
  if(!chart||!shownPoints.length)return;
  const point=chart.createSVGPoint();
  point.x=event.clientX;point.y=event.clientY;
  const local=point.matrixTransform(chart.getScreenCTM().inverse());
  const i=Math.max(0,Math.min(shownPoints.length-1,Math.round((local.x-65)/(540-65-19)*(shownPoints.length-1))));
  const p=shownPoints[i];
  $('#pointValue').textContent=p.label+' · '+(p.total===null?'Periodo futuro':money(p.total));
}
document.addEventListener('click',showPoint);
function receipt(t,fresh){
  if(!fresh&&(!Model.paid(t)||Model.stage(t)==='void')){orderDetail(t);return;}
  openedOrder=t;
  receiptSale={...t,time:t.paidAt||t.time,day:Model.saleDay(t)};
  modalView('receipt',fresh?'Venta guardada':'Recibo de venta',`<div class="eyebrow">El Pollo Fiestero · Folio ${String(t.id).padStart(4,'0')}</div><p class="hint">${Receipts.address}<br>${Receipts.city}<br>${htmlText(Receipts.paymentStamp(receiptSale))}</p><div class="receipt">${t.items.map(p=>`<div class="row"><div><b>${htmlText(p.name)}</b><small>${p.qty} × ${money(p.price)}${Model.isBulk(p.id)?' · '+p.grams+' g c/u':''}</small></div><b>${money(p.qty*p.price)}</b></div>`).join('')}</div>${deliveryLine(t.delivery)}<div class="sum"><span>Total</span><b>${money(t.total)}</b></div>${t.extraPayments?paymentDetails(t):`<p class="hint">${t.method}${t.method==='Efectivo'?` · Recibido ${money(t.received)} · Cambio ${money(t.change)}`:''}</p>`}<p class="hint">Recibo sin valor fiscal</p><div class="fileActions receiptFiles"><button class="secondary" data-receipt="png">Descargar imagen</button><button class="secondary" data-receipt="pdf">Descargar PDF</button><button class="secondary" data-receipt="share">Compartir imagen</button></div><button class="secondary holdOrder" data-receipt-detail>Ver pedido y bitácora</button><button class="primary" data-close>${fresh?'Nueva venta':'Cerrar recibo'}</button>`);
}
function latePaymentPanel(rows){
  return rows.length?`<section class="panel" id="latePaymentRecords"><h2>Cobros de otra fecha registrados o corregidos este día</h2>
    <p class="hint">Se muestran para revisión. Ni el importe ni los productos se suman a este corte.</p>${rows.map(originOrderButton).join('')}</section>`:'';
}
function historyOriginPanel(placed,day){
  const placedTotal=placed.filter(t=>Model.stage(t)!=='void').reduce((sum,t)=>sum+t.total,0);
  const pendingPlaced=placed.filter(isUnpaidOrder).length;
  const laterPaid=placed.filter(t=>Model.reportable(t)&&Model.saleDay(t)>day).length;
  return `<section class="panel" id="ordersByOrigin"><h2>Pedidos levantados este día</h2><p class="hint">Estado actualizado, aunque se hayan entregado o cobrado después. Estos importes no se suman al corte.</p>${placed.length?`<div class="row"><span>Importe de pedidos vigentes</span><b data-placed-total>${money(placedTotal)}</b></div><p class="hint">${placed.length} ${placed.length===1?'folio':'folios'} · ${pendingPlaced} por cobrar · ${laterPaid} cobrados después</p>${placed.map(originOrderButton).join('')}`:'<p class="empty">No se levantaron pedidos en esta fecha.</p>'}</section>`;
}
async function history(){
  switchView('historial');
  const request=++sequence;
  try{
    const range=Reports.period(trendAnchor,periodMode);
    const [all,inventory]=await Promise.all([Storage.activity(),readInventory()]);
    const {charged,placed,other,lateRecords}=Model.dayHistory(all,selectedDay);
    const list=charged.filter(t=>!t.notebook),sheet=charged.find(t=>t.notebook);
    if(request!==sequence||view!=='historial')return;
    tickets=all;
    shownRange=range;
    if(historyTab==='trend'){
      const today=Model.businessDay(new Date());
      const periodSales=all.filter(Model.reportable).map(t=>({day:Model.saleDay(t),total:t.total})).filter(t=>t.day<=today);
      shownPoints=Reports.series(range,periodSales,today);
      const data=Reports.insights(range,all,today,Model);
      main.innerHTML=`<section class="history">${historyHeader()}${trendPanel(range,shownPoints)}${insightsPanel(range,data,today)}${historyControls()}</section>`;
      return;
    }
    shownPoints=[];
    const report=Model.summarize(charged);
    const kgText=grams=>new Intl.NumberFormat('es-MX',{maximumFractionDigits:3}).format(grams/1000);
    const kg=kgText(report.grams);
    const productGroupHtml=g=>{
      const measure=g.group===0?`${g.quarters/4} pollos`
        :g.group===1?`${g.qty} piezas · ${kgText(g.grams)} kg`
        :`${g.qty} piezas${g.grams?` · ${kgText(g.grams)} kg`:''}`;
      return `<div class="row"><span><b>${g.name}</b> · ${measure}</span><b>${money(g.total)}</b></div>`
        +g.items.map(v=>`<div class="row subRow"><span>${v.qty} × ${htmlText(v.name)}</span><b>${money(v.total)}</b></div>`).join('');
    };
    main.innerHTML=`<section class="history">${historyHeader()}<h2 class="cutTitle">Corte diario</h2><div class="dateRow"><label for="day">Fecha del corte</label><input type="date" class="datePick" id="day" value="${selectedDay}"><button class="secondary" id="today">Hoy</button></div>${NotebookUI.panel(sheet)}<div class="summary"><small>Cobros de esta fecha · ventas vigentes</small><strong>${money(report.total)}</strong><small>${list.length} ${list.length===1?'folio cobrado':'folios cobrados'}${sheet?' + libreta':''}</small>${cutTotals(report)}</div><p class="hint"><a class="historyOriginLink" href="#ordersByOrigin">Ver pedidos levantados este día (${placed.length})</a></p>${drawerPanel(report,charged,inventoryPanel(inventory,all,selectedDay))}${historyControls()}<div class="stats"><section><b>${report.quarters/4}</b><small>Pollos</small></section><section><b>${kg} kg</b><small>Poc-chuc</small></section><section><b>${report.sides}</b><small>Complementos</small></section></div><section class="panel"><h2>Formas de pago</h2>${Model.methods.map(m=>`<div class="row"><span>${m}</span><b>${money(report.payments[m]||0)}</b></div>`).join('')}</section>${charged.length?`<section class="panel"><h2>Por producto</h2>${report.productGroups.map(productGroupHtml).join('')}</section>`:''}<section class="panel" id="chargedReceipts"><h2>Recibos cobrados este día</h2>${list.map(t=>`<button class="ticket" data-ticket="${t.id}"><span>Folio ${String(t.id).padStart(4,'0')}<small>${Model.paymentTimeKnown(t)?clock(t.paidAt||t.time)+' · ':''}${Model.paymentLabel(t)}</small>${t.day!==selectedDay?`<small>Levantado: ${htmlText(t.day)}</small>`:''}</span><strong>${money(t.total)} ›</strong></button>`).join('')||(sheet?'<p class="empty">La libreta no genera recibos individuales.</p>':'<p class="empty">Este día aún no tiene ventas registradas.</p>')}</section>${latePaymentPanel(lateRecords)}${historyOriginPanel(placed,selectedDay)}${other.length?`<section class="panel"><h2>Movimientos de pedidos de otros días</h2>${other.map(t=>orderButton(t)).join('')}</section>`: '' }<p class="hint">Los pedidos anulados no se incluyen en los totales. Consulta su bitácora para ver devoluciones.</p></section>`;
    refreshDrawer();
  }catch{notice('No se pudo leer el historial.');}
}
document.addEventListener('click',e=>{
  const b=e.target.closest('button');
  if(!b||!ready||saving)return;
  const d=b.dataset;
  if(d.pickCustomer!==undefined||d.saveCustomerCheckout!==undefined)rememberCheckoutOptions();
  if(Simple.click(b)||Learning.click(b)||Shift.click(b)||NotebookUI.click(b))return;
  if(handlePriceSettings(b)||handleCashClose(b)||handleInventory(b)||handleStock(b)||handleBackup(b)||handleCustomerClick(b))return;
  if(PaidExtras.click(b)||Mostrador.click(b)||Rush.click(b)||Thermal.click(b))return;
  if(b.id==='navCaja')catalog();
  else if(b.id==='navOrders')orders();
  else if(b.id==='navHist'){historyTab='cut';selectedDay=Model.businessDay(new Date());trendAnchor=selectedDay;history();}
  else if(d.historyTab&&d.historyTab!==historyTab){
    historyTab=d.historyTab;
    history().then(()=>{
      if(view==='historial'&&historyTab===d.historyTab)
        main.querySelector('[data-history-tab="'+historyTab+'"]')?.focus({preventScroll:true});
    });
  }
  else if(d.group!==undefined){group=Number(d.group);catalog();}
  else if(d.product==='unoMedio')addChickenPair();
  else if(d.product==='granel')bulkDialog('granel');
  else if(d.product==='granelt')bulkDialog('granelt');
  else if(d.product)change(Model.products.find(p=>p.id===d.product),1);
  else if(d.undoUnit!==undefined)undoLastUnit();
  else if(d.delta)change(order.items.find(p=>p.id===d.id),Number(d.delta));
  else if(d.pauseDraft===order.id)switchCapture();
  else if(d.resumeDraft)switchCapture(d.resumeDraft);
  else if(d.recent!==undefined)showRecent();
  else if(d.recentId)openRecent(Number(d.recentId));
  else if(d.quickHold===order.id)finish(false,null,d.quickHold);
  else if(d.quickCash!==undefined)finish(true,Number(d.quickCash));
  else if(d.pay!==undefined&&count())beginCheckout();
  else if(d.fastDelivery!==undefined&&count()){
    if(checkoutType()==='delivery'){
      beginCheckout();
      $('#checkoutOptions').open=true;
      $('#checkoutOptions').scrollIntoView({block:'nearest'});
    }else beginCheckout(true);
  }
  else if(d.deliveryType)setDeliveryType(d.deliveryType);
  else if(d.zoneToggle!==undefined){zoneOpen=!zoneOpen;zoneAdding=false;payDialog($('#received')?.value||'');}
  else if(d.zoneAdd!==undefined){
    zoneAdding=!zoneAdding;zoneManual=false;
    payDialog($('#received')?.value||'');
    if(zoneAdding)$('#newZoneName')?.focus();
  }
  else if(d.zoneSave!==undefined)saveZone(b);
  else if(d.zone)chooseZone(d.zone);
  else if(d.copyClientAddress!==undefined){
    const c=customerById(order.customerId);
    if(c?.address&&order.delivery?.type==='delivery'){
      order.delivery=Model.deliveryWithAddress(order.delivery,c.address,order.delivery.reference);
      order.autoAddress=true;
      persistDraft();payDialog($('#received')?.value||'');
    }
  }
  else if(d.zoneManual!==undefined){zoneManual=true;zoneOpen=true;zoneAdding=false;payDialog($('#received')?.value||'');}
  else if(d.manualFee)applyManualFee(Number(d.manualFee));
  else if(d.manualCustom!==undefined)applyManualFee(cents($('#manualFee')?.value||''));
  else if(d.method&&method!==d.method){
    method=d.method;
    payDialog();
    body.querySelector('[data-method][aria-pressed=true]')?.focus({preventScroll:true});
  }
  else if(d.close!==undefined)close();
  else if(b.id==='addBulk'){const p=bulkLine();if(p){close();change(p,1);}}
  else if(d.hold!==undefined)finish(false);
  else if(d.lastDeliver!==undefined)deliverLastPickup();
  else if(d.lastComanda&&view==='caja'&&!modal.open)downloadComanda(b,Number(d.lastComanda));
  else if(d.lastCheckout!==undefined&&lastCheckout){
    const r=lastCheckout;
    Storage.getOrder(r.saved.id).then(t=>{
      if(t&&view==='caja'&&!modal.open)orderDetail(t);
    }).catch(()=>notice('No se pudo abrir el folio. Búscalo en Historial.'));
  }
  else if(b.id==='clearOrders'){$('#orderSearch').value='';renderOrderList();$('#orderSearch').focus();}
  else if(d.orderFilter){ordersFilter=d.orderFilter;orders();}
  else if(d.quickPay&&view==='pedidos'&&!modal.open){
    const t=ordersRows.find(t=>t.id===Number(d.quickPay));
    if(t&&isUnpaidOrder(t)){openedOrder=t;method=t.preferredMethod||'Efectivo';orderPayDialog(t);}
  }
  else if(d.addAddress){
    const t=view==='caja'?lastCheckout?.saved:ordersRows.find(row=>row.id===Number(d.addAddress));
    if(t)editDeliveryAddress(t);
  }
  else if(d.quickKind)quickOrder(b);
  else if(d.cashAmount!==undefined)chooseCashAmount(d.cashAmount);
  else if(d.orderMethod){method=d.orderMethod;orderPayDialog(openedOrder,$('#orderPaidDay')?.value);}
  else if(d.replaceLine!==undefined&&dialog==='orderedit')chooseReplacement(b);
  else if(d.cancelReplace!==undefined&&dialog==='orderedit')chooseReplacement(null);
  else if(d.editAdd!==undefined&&dialog==='orderedit')addOrderEditProduct();
  else if(d.editStep&&dialog==='orderedit'){
    const q=b.closest('.editQuantity').querySelector('input');
    q.value=Math.max(0,Math.min(999,(q.valueAsNumber||0)+Number(d.editStep)));
    refreshOrderEdit(true);
  }
  else if(d.commitOrder)updateOrder(d.commitOrder);
  else if(d.receiptDetail!==undefined)orderDetail(openedOrder);
  else if(d.orderAction){
    if(d.orderAction==='detail')orderDetail(openedOrder);
    else if(d.orderAction==='receipt')receipt(openedOrder,false);
    else if(d.orderAction==='correct'||d.orderAction==='void')correctionDialog(openedOrder,d.orderAction);
    else if(d.orderAction==='edit')beginOrderEdit(openedOrder);
    else if(d.orderAction==='pay'){method=openedOrder.preferredMethod||'Efectivo';orderPayDialog(openedOrder);}
    else if(d.orderAction==='payment-date')paymentDateDialog(openedOrder);
    else if(d.orderAction==='delivery-address')editDeliveryAddress(openedOrder);
    else if(d.orderAction==='delivery-cash')editDeliveryCash(openedOrder);
    else updateOrder(d.orderAction);
  }
  else if(b.id==='finish')finish(true);
  else if(b.id==='today'){selectedDay=Model.businessDay(new Date());trendAnchor=selectedDay;history();}
  else if(d.cutDay&&view==='historial'){selectedDay=d.cutDay;historyTab='cut';history();}
  else if(d.period){periodMode=d.period;history();}
  else if(d.move){trendAnchor=Reports.adjacent(shownRange,Number(d.move));history();}
  else if(b.id==='openExport')exportDialog();
  else if(d.excel)makeFile(b,()=>exportExcel(d.excel));
  else if(d.comanda!==undefined&&openedOrder&&dialog==='order')downloadComanda(b,openedOrder.id);
  else if(d.receipt)makeFile(b,()=>exportReceipt(d.receipt==='pdf'?'pdf':'png',d.receipt==='share'));
  else if(d.originOrder&&view==='historial'){
    const t=tickets.find(row=>row.id===Number(d.originOrder));
    if(t)orderDetail(t);
  }
  else if(d.ticket){
    const t=(view==='pedidos'?ordersRows:tickets).find(t=>t.id===Number(d.ticket));
    if(t)view==='pedidos'?orderDetail(t):receipt(t,false);
  }
});
document.addEventListener('input',e=>{
  if(e.target.id==='orderSearch'){renderOrderList();return;}
  if(dialog==='orderedit'&&(e.target.matches('[data-edit-qty]')||e.target.id==='editReceived'))refreshOrderEdit(true);
  if(e.target.id==='orderPaidDay'&&dialog==='orderpay')refreshOrderPayment();
  if(e.target.id==='customerSearch'||e.target.id==='pickCustomerSearch')renderCustomerMatches(e.target);
  if(e.target.id==='kitchenNote'&&dialog==='payment'){
    order.kitchenNote=e.target.value.slice(0,180);
    if(modal.classList.contains('checkoutDialog'))
      $('#checkoutNote > summary').textContent=order.kitchenNote.trim()?'Nota de cocina · capturada':'Agregar nota de cocina';
    persistDraft();
  }
  if(dialog==='payment'&&['deliveryPhone','shareDeliveryPhone'].includes(e.target.id)){
    if(e.target.id==='deliveryPhone')order.deliveryPhoneDraft=e.target.value;
    else order.shareDeliveryPhone=e.target.checked;
    persistDraft();
  }
  if(['orderAddress','orderReference'].includes(e.target.id)&&order.delivery?.type==='delivery'){
    const key=e.target.id==='orderAddress'?'address':'reference';
    if(key==='address')delete order.autoAddress;
    order.delivery={...order.delivery,[key]:e.target.value};
    if($('#dispatchHint'))$('#dispatchHint').hidden=Model.hasAddress(order.delivery);
    if(key==='reference')$('#checkoutReference > summary').textContent=e.target.value.trim()
      ?'Referencias · capturadas':'Agregar referencias';
    persistDraft();
  }
  if(e.target.dataset.drawerField!==undefined){
    if(e.target.dataset.drawerField==='end')drawerFixedEnd.add(selectedDay);
    refreshDrawer();
  }
  if(e.target.id==='zoneSearch'){zoneSearch=e.target.value;renderZoneList();}
  if(e.target.id==='bulkAmount')bulkHint();
  if(e.target.id==='expectedCash'){
    if(dialog==='payment'){
      order.expectedCashDraft=e.target.value;
      const summary=$('#checkoutDeliveryChange > summary');
      if(summary)summary.textContent=e.target.value.trim()?'Cambio para reparto · anotado':'Anotar cambio para reparto';
      persistDraft();
      refreshPayment();
    }else if(dialog==='deliverycash')refreshDeliveryCashEdit();
  }
  if(e.target.id==='received'){
    if(dialog==='payment')refreshPayment();
    else if(dialog==='orderpay')refreshOrderPayment();
  }
});
document.addEventListener('change',e=>{if(dialog==='orderedit'&&e.target.id==='editProduct')orderProductSelected();if(dialog==='orderedit'&&e.target.id==='editMethod')refreshOrderEdit(true);if(e.target.id==='day'&&e.target.value){selectedDay=e.target.value;trendAnchor=selectedDay;history();}});
function catalogScrollPosition(){
  return $('.catalogContent')?.scrollTop||window.scrollY;
}
function restoreCatalogScroll(y){
  $('.catalogContent').scrollTop=y;
  window.scrollTo(0,y);
}
function refreshStockDay(){
  if(!ready||saving||view!=='caja'||stockRenderDay===Model.businessDay(new Date()))return;
  const y=catalogScrollPosition();
  catalog();
  restoreCatalogScroll(y);
  if(dialog==='stock')stockDialog();
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden){refreshStockDay();refreshOrderAges();}});
setInterval(refreshStockDay,30000);
setInterval(refreshOrderAges,10000);
window.posBack=()=>{
  if(Simple.back())return true;
  if(Learning.back())return true;
  if(modal.open){if(!saving&&!closeCustomerColonies()&&!backFromCustomerDialog()&&!backToCheckout())close();return true;}
  if(view!=='caja'){catalog();return true;}
  return false;
};
(async()=>{
  try{
    await Storage.open();
    await loadProductCatalog();
    const [saved,paused]=await Promise.all([Storage.draft().then(x=>x||newOrder()),Storage.getSetting('pausedDrafts'),loadCustomers(),loadCashCloses(),Stock.load(),Zones.load(),Storage.range().then(setPendingOrders).catch(()=>{})]);
    pausedDrafts=paused||[];
    order=Model.hasCatalogConfig()?saved:Model.refreshBulkDraft(saved);
    if(order!==saved)await Storage.saveDraft(order);
    ready=true;catalog();Pilot.mount();
    if(order!==saved)notice('Se actualizaron los gramos del granel en la orden abierta.');
  }
  catch{main.innerHTML='<h1>Caja sin acceso a datos</h1><p>Cierra y vuelve a abrir la aplicación para intentar recuperar la caja.</p>';}
})();
