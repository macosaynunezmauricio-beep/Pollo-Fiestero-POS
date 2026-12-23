'use strict';

const invKey='inventoryDaily';
let inventoryScope=null;
async function readInventory(){
  const data=(await Storage.getSetting(invKey))??[];
  if(!DailyInventory.validateStored(data))throw new Error('No se pudo leer el registro de existencias.');
  return data;
}
const invQuantity=(id,n,units=true)=>{
  if(n==null)return '—';
  const p=DailyInventory.byId.get(id);
  return new Intl.NumberFormat('es-MX',{maximumFractionDigits:3}).format(n/p.scale)+(units?' '+(n===p.scale?(p.unit==='pollos'?'pollo':p.unit==='porciones'?'porción':p.unit):p.unit):'');
};

const invProblem=r=>r.expected<0||r.difference!=null&&r.difference!==0;
const invName=id=>htmlText(DailyInventory.byId.get(id).name);
function invRowsMarkup(rows,links=false){
  return rows.map(r=>{
    const p=DailyInventory.byId.get(r.id);
    const label=r.opening===null?'Sin inicio'
      :r.counted===null?'Falta contar'
      :r.difference===0?'Cuadra':(r.difference>0?(r.difference===p.scale?'Sobra ':'Sobran '):(-r.difference===p.scale?'Falta ':'Faltan '))+invQuantity(r.id,Math.abs(r.difference));
    const folios=r.folios.map(id=>{
      const name='#'+String(id).padStart(4,'0');
      return links?`<button class="quiet" data-inv-ticket="${id}">${name}</button>`:name;
    }).join(links?' ':', ');
    const metric=(name,n)=>`<span>${name} <b>${invQuantity(r.id,n)}</b></span>`;
    return `<div class="invResult" data-inv-result="${r.id}"><div class="invResultTitle"><b>${invName(r.id)}</b><small class="${invProblem(r)?'invWarn':''}" data-inv-result-status>${label}</small></div>
      ${r.expected<0?'<small class="invWarn">Los pedidos superan las existencias registradas.</small>':''}
      <div class="invMetrics">${metric('Inicio',r.opening)}${metric('Agregado',r.added)}${metric('Otras salidas',r.other)}
        ${metric('En folios',r.recorded-(r.fromNotebook||0))}${r.fromNotebook?metric('En libreta',r.fromNotebook):''}
        ${metric(r.fromNotebook?'Total entregado':'Entregado',r.recorded-r.pending)}${metric('Apartado',r.pending)}
        ${r.physical===undefined?metric('Esperado al cierre anterior',r.expected):metric('Disponible',r.expected)+metric('Físico esperado',r.physical)}
        ${metric('Conteo físico',r.counted)}</div>
      ${folios?`<details class="invFolios"><summary>Ver folios de este producto</summary><p>${folios}</p></details>`:''}</div>`;
  }).join('');
}
function inventorySnapshot(data,orders,day){
  const rows=DailyInventory.rows(data,orders,day).filter(DailyInventory.relevant);
  return rows.length?{day,rows}:undefined;
}
function inventoryPanel(data,orders,day){
  const rows=inventorySnapshot(data,orders,day)?.rows??[];
  const summary=DailyInventory.stats(rows);
  const tracked=rows.filter(r=>r.opening!==null);
  const issues=rows.filter(invProblem);
  const rest=rows.filter(r=>!invProblem(r));
  const alerts=[
    summary.differences?`${summary.differences} con diferencia`:'',
    summary.uncounted?`${summary.uncounted} sin conteo final`:'',
    summary.unstarted?`${summary.unstarted} sin control inicial`:''
  ].filter(Boolean);
  const today=Model.businessDay(new Date());
  const pending=orders.filter(t=>requiresOrderAttention(t)&&(t.day===day||day===today&&t.day<day));
  const unpaid=pending.filter(isUnpaidOrder);
  const pendingList=pending.map(t=>`<button class="ticket" data-inv-ticket="${t.id}"><span><b>#${folio(t)} · ${Model.orderStages[Model.stage(t)]}</b>
    <small>${t.day===day?'':htmlText(t.day)+' · '}${orderSummary(t)}</small></span><strong>${isUnpaidOrder(t)?money(t.total)+' por cobrar':'Pagado'}</strong></button>`).join('');
  return `<section class="inventoryPanel" aria-label="Cuadre de existencias">
    <h3>Existencias y pedidos</h3>
    ${pendingList?`<details class="invReview pendingReview"><summary>${pending.filter(fulfillable).length} por entregar · ${unpaid.length} por cobrar (${money(unpaid.reduce((a,t)=>a+t.total,0))})</summary>
      <p class="hint">Revisa si ya salieron. Un folio puede estar pendiente de entrega y cobro. Las existencias se descuentan en la fecha del pedido.</p>${pendingList}</details>`:''}
    <p data-inv-summary class="${issues.length?'invWarn':'hint'}">${alerts.join(' · ')||(tracked.length?'Sin diferencias en los productos registrados.':'Sin existencias iniciales.')}</p>
    ${day<=today?`<button class="secondary" data-inventory-open="${day}" data-inventory-mode="${tracked.length?'count':'opening'}">${tracked.length?'Contar sobrantes':'Registrar apertura y existencias'}</button>`:''}
    ${invRowsMarkup(issues,true)}
    ${rest.length?`<details class="invReview"><summary>Ver otros productos y folios (${rest.length})</summary>${invRowsMarkup(rest,true)}</details>`:''}
  </section>`;
}

let deferredOpening='';
function shiftButton(day){
  const needsOpening=!CashClose.latestOpening(savedDailyCash,day)&&deferredOpening!==day;
  return `<div class="inventoryActions"><button class="secondary" data-inventory-open="" ${needsOpening?'data-inventory-mode="opening"':''}>${needsOpening?'Abrir día · Fondo y existencias':'Existencias'}</button>
    ${needsOpening?'<button class="quiet" data-opening-later>Después</button>':''}</div>`;
}
const invModes={overview:'Día',opening:'Inicio',add:'Entrada',other:'Salida',count:'Conteo'};
const invDayRows=()=>DailyInventory.rows(inventoryScope.data,inventoryScope.orders,inventoryScope.day);
function invField(r,mode){
  const p=DailyInventory.byId.get(r.id);
  const saved=mode==='opening'?r.opening:mode==='count'?r.counted:null;
  const value=inventoryScope.drafts[mode]?.[r.id]??DailyInventory.input(r.id,saved);
  return `<label class="invInput"><span><b>${htmlText(p.name)}</b> <small>${p.unit}</small></span>
    <input type="text" inputmode="${p.scale===1?'numeric':'decimal'}" maxlength="12" data-inv-qty="${r.id}" aria-label="${htmlText(p.name)} (${p.unit})" value="${htmlText(value)}" placeholder="—"></label>`;
}
function invOpening(rows){
  const {day,data,drafts}=inventoryScope;
  const current=CashClose.latestOpening(savedDailyCash,day);
  const previous=CashClose.suggestOpening(savedDailyCash,day,savedCashCloses);
  const cash=current?`<p class="hint">Fondo registrado · ${money(current.amount)}. Puedes corregirlo desde el corte.</p>`:
    `<label class="invInput"><b>Fondo inicial ($)</b><input id="shiftCash" inputmode="decimal" maxlength="12" value="${htmlText(drafts.opening?.cash??'')}" placeholder="Opcional"></label>
    ${previous?`<button class="quiet" data-shift-suggest="${previous.amount}">Usar fondo anterior · ${money(previous.amount)}</button>`:''}
    <label class="check" id="shiftZeroBox" hidden><input type="checkbox" id="shiftZero"> Confirmo apertura sin fondo</label>`;
  const prior=data.filter(d=>d.day<day).sort((a,b)=>b.day.localeCompare(a.day))[0];
  const used=new Set(prior?.events.filter(e=>e.kind==='opening').map(e=>e.id));
  const sides=rows.slice(2);
  const visible=r=>r.opening!==null||used.has(r.id)||!!drafts.opening?.[r.id];
  const fields=rs=>`<div class="invInputs">${rs.map(r=>invField(r,'opening')).join('')}</div>`;
  return `${cash}${fields(rows.slice(0,2))}
    <p class="hint">En blanco queda sin control. Registra 0 si empezó vacío.</p>
    ${fields(sides.filter(visible))}
    ${sides.some(r=>!visible(r))?`<details class="invReview" ${Rush.active()?'open':''}><summary>${sides.some(visible)?'Otros complementos':'Complementos'} (${sides.filter(r=>!visible(r)).length})</summary>${fields(sides.filter(r=>!visible(r)))}</details>`:''}
    ${rows.some(r=>r.opening!==null)?invReason('Motivo si corriges una cantidad inicial'):''}`;
}
function invReason(label){
  const {drafts,mode}=inventoryScope;
  return `<label class="field">${label}<input id="inventoryReason" maxlength="180" value="${htmlText(drafts[mode]?.reason??'')}"></label>`;
}
function invOverview(rows){
  const render=r=>`<div class="invItem"><div><b>${invName(r.id)}</b>
    ${r.opening==null?'<small>Sin control inicial</small>':`<strong class="${r.expected<0?'invWarn':''}">Disponible · ${invQuantity(r.id,r.expected)}</strong>
      <small>En local ${invQuantity(r.id,r.physical,false)} · Apartado ${invQuantity(r.id,r.pending,false)}</small>`}</div>
    <button class="secondary" data-inv-quick="${r.id}">${r.opening==null?'Iniciar':'+ Agregar'}</button></div>`;
  const sides=rows.slice(2).filter(r=>r.opening!==null);
  return `<p class="hint">${rows.some(r=>r.fromNotebook)?'Incluye los folios y las ventas de libreta ya entregadas.':'Estimado según folios y entregas marcadas.'}</p>${rows.slice(0,2).map(render).join('')}
    <details class="invReview"><summary>Complementos · ${sides.length} en control</summary>${sides.map(render).join('')}
      <button class="quiet" data-inv-mode="opening">Iniciar otros productos</button></details>`;
}
function invMovements(rows){
  const {day,data}=inventoryScope;
  const events=DailyInventory.stateFor(data,day)?.events??[];
  return `<details class="invReview"><summary>Movimientos guardados (${events.length})</summary>
    ${events.slice().reverse().map(v=>`<div class="row"><span>${invName(v.id)}<small>${invModes[v.kind]} · ${clock(v.at)}${v.reason?' · '+htmlText(v.reason):''}</small></span><b>${invQuantity(v.id,v.amount)}</b></div>`).join('')}</details>
    <details class="invReview"><summary>Ver cuadre del día</summary>${invRowsMarkup(rows.filter(DailyInventory.relevant))}</details>`;
}


function keepInvDraft(){
  if(dialog!=='inventory'||!inventoryScope)return;
  const {drafts,mode}=inventoryScope;
  const current=drafts[mode]??={};
  for(const el of body.querySelectorAll('[data-inv-qty]'))current[el.dataset.invQty]=el.value;
  if($('#inventoryReason'))current.reason=$('#inventoryReason').value;
  if($('#shiftCash'))current.cash=$('#shiftCash').value;
}
function invRefreshLabel(){
  if($('#shiftCash')){
    const zero=cents($('#shiftCash').value)===0;
    $('#shiftZeroBox').hidden=!zero;
    if(!zero)$('#shiftZero').checked=false;
  }
  const button=$('[data-inv-save]');
  const {mode,quick}=inventoryScope;
  if(!button||!['add','other'].includes(mode))return;
  const field=quick&&$('[data-inv-qty]');
  const n=field&&DailyInventory.parse(quick,field.value);
  button.textContent='Guardar '+(mode==='add'?'entrada':'salida')+(n?' de '+invQuantity(quick,n):'');
}
function modalInventory(focusId){
  const {day,mode,quick,returnPay,rules}=inventoryScope;
  const rows=invDayRows(), tracked=rows.filter(r=>r.opening!==null);
  const choices=tracked.length?Object.keys(invModes):['opening'];
  const nav=choices.map(key=>`<button class="tab ${key===mode?'active':''}" data-inv-mode="${key}" aria-pressed="${mode===key}">${invModes[key]}</button>`).join('');
  const head=`<div class="invTop"><small>${day} · Mérida</small>
    ${day===Model.businessDay(new Date())&&!returnPay?'<button class="quiet" id="openStock">Agotados de hoy</button>':''}</div>
    ${choices.length>1&&!quick?`<div class="tabs invTabs">${nav}</div>`:''}`;
  let content='',footer='';
  if(mode==='overview'){
    content=invOverview(rows)+invMovements(rows);
  }else if(mode==='rules'){
    content=invRulesForm();
  }else{
    const label={opening:'Guardar apertura',count:'Guardar conteo',add:'Guardar entrada',other:'Guardar salida'}[mode];
    footer=`<button class="primary" data-inv-save>${label}</button>`;
    if(mode==='opening')content=invOpening(rows);
    else{
      const list=tracked.filter(r=>!quick||r.id===quick);
      const hint=mode==='count'?'Cuenta lo que sigue en el local, incluidos los apartados. Usa el peso del inicio para el poc-chuc. Si no quedó nada, escribe 0.':
        mode==='other'?'Merma, consumo u otra salida sin folio. No repitas complementos ya descontados.':'Anota solo lo que llegó ahora.';
      content=`<p class="hint">${hint}</p><div class="invInputs">${list.map(r=>invField(r,mode)).join('')}</div>
        ${mode==='other'?invReason('Motivo de la salida'):''}`;
      if(quick)content+=`<p class="hint">Disponible antes de la entrada · ${invQuantity(quick,list[0].expected)}</p>`;
    }
  }
  if(mode==='overview'||mode==='opening')content+=`<button class="quiet invConfig" data-inv-mode="rules">Complementos incluidos (${rules.length})</button>`;
  if(!footer||quick||returnPay)footer+=`<button class="secondary" data-inv-back>${returnPay?'Volver al cobro':mode==='overview'?'Listo':'Volver'}</button>`;
  modalView('inventory',quick?'Agregar existencias':'Existencias del día',`<div class="invBody">${head}${content}</div>`,`<div class="invFoot">${footer}</div>`);
  $('.checkoutScroll').scrollTop=0;
  invRefreshLabel();
  const focus=focusId||quick;
  if(focus){
    const el=body.querySelector('[data-inv-qty="'+focus+'"]');
    if(el){const detail=el.closest('details');if(detail)detail.open=true;el.focus();el.select();}
  }
}
function showInvMode(mode,quick=null,focusId=null){
  keepInvDraft();
  Object.assign(inventoryScope,{mode,quick});
  modalInventory(focusId);
}
async function readRules(){
  const rules=(await Storage.getSetting('inventoryRules'))??[];
  if(!DailyInventory.validRules(rules))throw new Error('Revisa la configuración de complementos.');
  return rules;
}
async function openInventory(day,mode,quick=null){
  const returnPay=dialog==='payment';
  if(returnPay)rememberCheckoutOptions();
  const cash=$('#received')?.value??'';
  saving=true;
  try{
    const [data,orders,rules]=await Promise.all([readInventory(),Storage.activity(day),readRules()]);
    const started=!!DailyInventory.stateFor(data,day);
    inventoryScope={day,mode:started?(mode||'overview'):'opening',quick:started?quick:null,data,orders,rules,drafts:{},returnPay,cash};
    modalInventory();
  }catch(e){notice(e.message||'No se pudieron abrir las existencias.');}
  finally{saving=false;}
}
function backToCheckout(){
  if(dialog!=='inventory'||!inventoryScope?.returnPay)return false;
  const {cash}=inventoryScope;
  inventoryScope=null;
  payDialog(cash);
  return true;
}
function refreshShiftUI(){
  if(Rush.active()&&view==='caja')Rush.reload();
  const {day,data,orders}=inventoryScope;
  if(view==='historial'&&selectedDay===day){
    const p=$('.inventoryPanel');
    if(p)p.outerHTML=inventoryPanel(data,orders,day);
  }
  if(view==='caja'&&$('.inventoryActions'))$('.inventoryActions').outerHTML=shiftButton(Model.businessDay(new Date()));
}
async function saveInventory(button){
  const s=inventoryScope,{day,mode,data,quick}=s;
  const values=[];
  for(const el of body.querySelectorAll('[data-inv-qty]')){
    if(!el.value.trim())continue;
    const id=el.dataset.invQty,amount=DailyInventory.parse(id,el.value);
    if(amount===null){
      notice('Revisa la cantidad de '+DailyInventory.byId.get(id).name+'.');
      const detail=el.closest('details');if(detail)detail.open=true;
      el.focus();return;
    }
    values.push({id,amount});
  }
  const fund=$('#shiftCash')?.value.trim()||'', zeroConfirmed=$('#shiftZero')?.checked;
  if(!values.length&&!fund){notice('Captura al menos una cantidad.');return;}
  const revision=DailyInventory.stateFor(data,day)?.events.length??0;
  const reason=$('#inventoryReason')?.value||'';
  const prior=invDayRows();
  const changed=values.filter(v=>!['opening','count'].includes(mode)||
    prior.find(r=>r.id===v.id)[mode==='opening'?'opening':'counted']!==v.amount);
  if(!changed.length&&!fund){notice('No hay cambios para guardar.');return;}
  button.disabled=true;saving=true;
  try{
    const result=await Storage.saveShift((cash,stock)=>{
      const next={};
      if(fund){
        if(CashClose.latestOpening(cash,day))throw new Error('El fondo cambió. Vuelve a abrir la caja.');
        next.cash=CashClose.appendOpening(cash,{day,amount:cents(fund),zeroConfirmed});
      }
      if(changed.length)next.stock=DailyInventory.save(stock,{day,kind:mode,values:changed,reason,revision});
      return next;
    });
    if(result.stock)s.data=result.stock;
    if(mode==='opening'&&!fund)deferredOpening=day;
    if(result.cash){
      savedDailyCash=result.cash;
      const existing=drawerDays.get(day);
      if(existing)existing.opening=drawerMoneyInput(cents(fund));
      if(view==='historial')await history();
    }
    const single=changed.length===1?changed[0]:null;
    if(quick&&s.drafts.add)delete s.drafts.add[quick];else delete s.drafts[mode];
    let msg={opening:fund?'Apertura guardada.':'Existencia inicial guardada.',count:'Conteo físico guardado.',add:'Entrada agregada al registro.',other:'Salida guardada.'}[mode];
    if(single&&mode==='add'){
      const row=invDayRows().find(r=>r.id===single.id);
      msg=`Entrada agregada · +${invQuantity(single.id,single.amount)} · ${clock(new Date())}. Disponible ahora ${invQuantity(single.id,row.expected)}.`;
    }
    refreshShiftUI();
    if(s.returnPay){backToCheckout();notice(msg,true);return;}
    s.quick=null;
    if(mode==='opening'||quick)s.mode=DailyInventory.stateFor(s.data,day)?'overview':'opening';
    if(mode==='count'&&view==='historial'){
      modal.close();dialog='';notice(msg);return;
    }
    modalInventory();
    notice(msg,true);
  }catch(e){button.disabled=false;notice(e.message||'No se guardaron las existencias.');}
  finally{saving=false;}
}

function invRulesForm(){
  const {rules}=inventoryScope;
  const sources=DailyInventory.sources;
  const option=p=>`<option value="${p.id}">${htmlText(p.name)}</option>`;
  const name=id=>htmlText(sources.find(p=>p.id===id).name);
  return `<h3>Complementos incluidos</h3>
    <p class="hint">Descuenta por cada unidad de la presentación elegida, sin cobrar extra. En granel se aplica por porción. Solo afecta a pedidos nuevos. Las porciones vendidas aparte también se descuentan.</p>
    <form id="invRulesForm">
      <label class="field">Por cada<select id="invSource">${sources.map(option).join('')}</select></label>
      <label class="field">Descontar<select id="invSide">${DailyInventory.products.slice(2).map(option).join('')}</select></label>
      <label class="invInput"><b id="invUnit">Porciones</b><input id="invAmount" inputmode="numeric" maxlength="10" placeholder="Cantidad" required></label>
      <button class="secondary" type="submit">Guardar regla</button>
    </form>
    ${rules.map((r,i)=>`<div class="invItem"><span>${name(r.from)}<small>${invQuantity(r.id,r.amount)} · ${invName(r.id)}</small></span>
      <button class="quiet" data-rule-delete="${i}">Quitar</button></div>`).join('')}`;
}
async function changeRule(index){
  const {rules}=inventoryScope;
  let next;
  if(index==null){
    const from=$('#invSource').value,id=$('#invSide').value;
    const amount=DailyInventory.parse(id,$('#invAmount').value);
    if(!amount||from===id){notice('Elige productos distintos y una cantidad mayor que cero.');return;}
    if(rules.some(r=>r.id===id&&r.from===from)){notice('Ya existe esa regla. Quítala antes de cambiarla.');return;}
    next=[...rules,{from,id,amount}];
  }else next=rules.filter((_,i)=>i!==index);
  saving=true;
  try{
    inventoryScope.rules=await Storage.updateSetting('inventoryRules',current=>{
      if(JSON.stringify(current??[])!==JSON.stringify(rules)||!DailyInventory.validRules(next))throw new Error('Las reglas cambiaron. Vuelve a abrir Existencias.');
      return next;
    });
    if(Rush.active()&&view==='caja')Rush.reload();
    modalInventory();notice(index==null?'Regla guardada para pedidos nuevos.':'Regla retirada para pedidos nuevos.',true);
  }catch(e){notice(e.message||'No se pudo actualizar la regla.');}
  finally{saving=false;}
}
document.addEventListener('submit',e=>{
  if(e.target.id!=='invRulesForm')return;
  e.preventDefault();if(!saving)changeRule();
});
document.addEventListener('input',e=>{
  if(dialog!=='inventory')return;
  $('#fileFeedback').textContent='';
  if(e.target.id==='invSide'){
    const kg=e.target.value==='granelt';
    $('#invUnit').textContent=kg?'Kilogramos':'Porciones';
    $('#invAmount').inputMode=kg?'decimal':'numeric';
    $('#invAmount').value='';
  }
  invRefreshLabel();
});
function handleInventory(b){
  const d=b.dataset;
  if(d.openingLater!==undefined){
    deferredOpening=Model.businessDay(new Date());
    b.closest('.inventoryActions').outerHTML=shiftButton(deferredOpening);
  }else if(d.inventoryOpen!==undefined){
    openInventory(d.inventoryOpen||Model.businessDay(new Date()),d.inventoryMode);
  }else if(d.invTicket&&view==='historial'){
    const t=tickets.find(x=>x.id===Number(d.invTicket));
    if(t)orderDetail(t);
  }else if(d.shortage&&dialog==='payment'){
    openInventory(Model.businessDay(new Date()),'add',d.shortage);
  }else if(d.backInventory!==undefined&&dialog==='stock'){
    modalInventory();
  }else if(dialog!=='inventory')return false;
  else if(b.id==='openStock'){keepInvDraft();return false;}
  else if(d.invMode)showInvMode(d.invMode);
  else if(d.invQuick){
    const row=invDayRows().find(r=>r.id===d.invQuick);
    if(row.opening===null)showInvMode('opening',null,row.id);
    else showInvMode('add',row.id);
  }else if(d.shiftSuggest!==undefined){
    $('#shiftCash').value=drawerMoneyInput(Number(d.shiftSuggest));invRefreshLabel();
  }else if(d.invSave!==undefined)saveInventory(b);
  else if(d.ruleDelete!==undefined)changeRule(Number(d.ruleDelete));
  else if(d.invBack!==undefined){
    if(!backToCheckout()){
      if(inventoryScope.mode==='overview')close();
      else showInvMode(DailyInventory.stateFor(inventoryScope.data,inventoryScope.day)?'overview':'opening');
    }
  }else if(d.close!==undefined)return backToCheckout();
  else return false;
  return true;
}


// Consultar una vez al abrir el cobro. Al ajustar cantidades solo se vuelve
// a comparar la bolsa en memoria, sin esperar una lectura en cada toque.
async function checkInventoryAtCheckout(){
  const node=$('#checkoutStock');
  const day=Model.businessDay(new Date());
  try{
    const [data,rules]=await Promise.all([readInventory(),readRules()]);
    if(!node.isConnected||!DailyInventory.stateFor(data,day))return;
    const rows=DailyInventory.rows(data,await Storage.activity(day),day);
    if(!node.isConnected)return;
    node.stock={rows,rules};
    refreshStockWarning();
  }catch{
    if(node.isConnected)node.textContent='No se pudieron verificar las existencias.';
  }
}
function refreshStockWarning(){
  const node=$('#checkoutStock');
  if(!node?.stock)return;
  const {rules,rows}=node.stock;
  const {used,short}=DailyInventory.shortages(rows,order.items,rules);
  node.replaceChildren();
  if(!short.length)return;
  const row=short[0],button=document.createElement('button');
  button.className='stockWarning';button.type='button';button.dataset.shortage=row.id;
  const missing=used.get(row.id)-row.expected;
  button.textContent=DailyInventory.byId.get(row.id).name+(missing===DailyInventory.byId.get(row.id).scale?' · falta ':' · faltan ')+invQuantity(row.id,missing)
    +(short.length>1?' y '+(short.length-1)+' más':'')+' · Agregar';
  node.append(button);
}
