'use strict';

const invKey='inventoryDaily';
const invModes={opening:'Existencia inicial',add:'Agregar durante el día',other:'Merma / otra salida',count:'Conteo final'};
const invHints={
  opening:'Anota cuánto había al iniciar: pollo y poc-chuc remojados para asar, y complementos listos para vender. Deja en blanco lo que no vas a controlar; escribe 0 si empezó sin existencia.',
  add:'Anota solo lo que agregaste ahora, no la cantidad total. Se conserva por separado del inicio, con la hora de cada entrada.',
  other:'Registra producto que salió sin folio: merma, consumo u otro motivo. Si un complemento va incluido en otro producto y no tiene línea propia, anota aquí esa salida.',
  count:'Anota lo que quedó físicamente, incluido lo que siga remojado y lo ya asado que no se entregó. Usa la misma base de peso que al inicio para el poc-chuc. Escribe 0 si no quedó nada.'
};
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
function invRowsMarkup(rows,withFolios=true){
  return rows.map(r=>{
    const p=DailyInventory.byId.get(r.id);
    const label=r.opening===null?'Sin existencia inicial'
      :r.expected<0?'Los folios superan la existencia registrada'
      :r.counted===null?'Falta contar'
      :r.difference===0?'Cuadra':r.difference>0?(r.difference===p.scale?'Sobra ':'Sobran ')+invQuantity(r.id,r.difference):(r.difference===-p.scale?'Falta ':'Faltan ')+invQuantity(r.id,-r.difference);
    const warning=r.expected<0||r.difference!==null&&r.difference!==0;
    const detail=r.folios.map(n=>'#'+String(n).padStart(4,'0')).join(', ');
    return `<div class="invResult" data-inv-result="${r.id}"><div class="invResultTitle"><b>${htmlText(p.name)}</b><small class="${warning?'invWarn':''}" data-inv-result-status>${htmlText(label)}</small></div>
      <div class="invMetrics"><span>Inicio <b>${invQuantity(r.id,r.opening)}</b></span><span>Agregado <b>${invQuantity(r.id,r.added)}</b></span>
      <span>Otras salidas <b>${invQuantity(r.id,r.other)}</b></span><span>En folios <b>${invQuantity(r.id,r.recorded)}</b></span>
      <span>Sobrante esperado <b>${invQuantity(r.id,r.expected)}</b></span><span>Conteo físico <b>${invQuantity(r.id,r.counted)}</b></span></div>
      ${r.pending>0?`<small>De lo anotado, ${invQuantity(r.id,r.pending)} en pedidos sin marcar entregados.</small>`:''}
      ${withFolios&&detail?`<details class="invFolios"><summary>Ver folios de este producto</summary><p>${htmlText(detail)}</p></details>`:''}</div>`;
  }).join('');
}
function inventorySnapshot(data,orders,day){
  const rows=DailyInventory.rows(data,orders,day).filter(DailyInventory.relevant);
  return rows.length?{day,rows}:undefined;
}
function inventoryPanel(data,orders,day){
  const rows=inventorySnapshot(data,orders,day)?.rows??[];
  const summary=DailyInventory.stats(rows);
  const started=rows.some(r=>r.opening!==null);
  const alerts=[
    summary.differences?`${summary.differences} con diferencia`:'',
    summary.uncounted?`${summary.uncounted} sin conteo final`:'',
    summary.unstarted?`${summary.unstarted} con folios pero sin inicio`:''
  ].filter(Boolean);
  return `<section class="panel inventoryPanel" aria-label="Cuadre de existencias">
      <h2>Cuadre de existencias</h2>
      <p class="hint">El sobrante esperado es inicio + agregado − otras salidas − productos anotados. El conteo se compara por separado del efectivo.</p>
      <p class="hint">Usa la fecha en que se levantó el pedido, sin contar anulados. Antes de revisar diferencias, confirma los folios que siguen abiertos: todavía pueden tener producto pendiente de entregar.</p>
      <p data-inv-summary class="${summary.differences?'invWarn':'hint'}">${alerts.length?alerts.join(' · '):started?'Sin diferencias en los productos registrados.':'Todavía no hay existencias registradas para este día.'}</p>
      ${day<=Model.businessDay(new Date())?`<button class="secondary" data-inventory-open="${day}" data-inventory-mode="${started?'count':'opening'}">${started?'Registrar conteo o entradas':'Registrar existencia inicial'}</button>`:''}
      ${rows.length?`<details class="invReview" ${summary.differences?'open':''}><summary>Revisar productos y folios</summary>${invRowsMarkup(rows)}</details>`:''}
    </section>`;
}
function modalInventory(){
  const {data,orders,day,mode}=inventoryScope;
  const revision=DailyInventory.stateFor(data,day)?.events.length??0;
  const rows=DailyInventory.rows(data,orders,day);
  const options=Object.entries(invModes).map(([key,name])=>`<button type="button" class="tab ${mode===key?'active':''}" data-inv-mode="${key}" aria-pressed="${mode===key}">${name}</button>`).join('');
  const inputs=rows.map(r=>{
    const p=DailyInventory.byId.get(r.id),enabled=mode==='opening'||r.opening!==null;
    const saved=mode==='opening'?r.opening:mode==='count'?r.counted:null;
    const label=p.name+' ('+p.unit+')';
    const step=p.scale===4?'0.25':p.scale===1000?'0.001':'1';
    return `<label class="invInput"><span><b>${htmlText(p.name)}</b> <small>${htmlText(p.unit)}</small></span>
      <input type="number" inputmode="${p.scale===1?'numeric':'decimal'}" min="0" step="${step}" data-inv-qty="${r.id}" aria-label="${htmlText(label)}" value="${DailyInventory.input(r.id,saved)}" placeholder="${enabled?'—':'Sin inicio'}" ${enabled?'':'disabled'}></label>`;
  }).join('');
  const events=DailyInventory.stateFor(data,day)?.events??[];
  const showEvents=events.filter(x=>x.kind==='add'||x.kind==='other'||x.kind==='opening'&&x.reason);
  modalView('inventory','Existencias del día',`<p class="hint">${day} · Hora de Mérida</p>
    <div class="tabs invTabs" aria-label="Registro de existencias">${options}</div><p class="hint">${invHints[mode]}</p>
    <div class="invInputs">${inputs}</div>
    ${mode==='opening'||mode==='other'?`<label class="field">${mode==='opening'?'Motivo (solo si corriges un inicio ya guardado)':'Motivo de la salida'}<input id="inventoryReason" maxlength="180"></label>`:''}
    <div class="fileActions"><button class="primary" data-inv-save data-inv-revision="${revision}">Guardar ${mode==='opening'?'inicio':mode==='add'?'entrada':mode==='other'?'salida':'conteo'}</button></div>
    ${showEvents.length?`<details class="invReview"><summary>Movimientos guardados (${showEvents.length})</summary>
       ${showEvents.slice().reverse().map(v=>`<div class="row"><span>${htmlText(DailyInventory.byId.get(v.id).name)}<small>${v.kind==='add'?'Agregado':v.kind==='other'?'Otra salida':'Corrección de inicio'} · ${clock(v.at)}${v.reason?' · '+htmlText(v.reason):''}</small></span><b>${invQuantity(v.id,v.amount)}</b></div>`).join('')}</details>`:''}
    ${rows.some(DailyInventory.relevant)?`<details class="invReview"><summary>Ver cuadre del día</summary>${invRowsMarkup(rows.filter(DailyInventory.relevant))}</details>`:''}`);
}
async function openInventory(day,mode){
  saving=true;
  try{
    const [data,orders]=await Promise.all([readInventory(),Storage.byDay(day)]);
    const chosen=mode||(!DailyInventory.stateFor(data,day)?'opening':'add');
    inventoryScope={day,mode:chosen,data,orders};
    modalInventory();modal.scrollTop=0;
  }catch(e){notice(e.message||'No se pudieron abrir las existencias.');}
  finally{saving=false;}
}
async function saveInventory(button){
  const {day,mode}=inventoryScope,values=[];
  for(const el of modal.querySelectorAll('[data-inv-qty]:not([disabled])')){
    if(el.validity.badInput){notice('Revisa la cantidad de '+DailyInventory.byId.get(el.dataset.invQty).name+'.');el.focus();return;}
    if(!el.value.trim())continue;
    const id=el.dataset.invQty,amount=DailyInventory.parse(id,el.value);
    if(amount===null){notice('Revisa la cantidad y unidad de '+DailyInventory.byId.get(id).name+'.');el.focus();return;}
    values.push({id,amount});
  }
  if(!values.length){notice('Captura al menos una cantidad.');return;}
  button.disabled=true;saving=true;
  try{
    const reason=$('#inventoryReason')?.value||'',revision=Number(button.dataset.invRevision);
    inventoryScope.data=await Storage.updateSetting(invKey,stored=>DailyInventory.save(stored??[],{day,kind:mode,values,reason,revision}));
    if(view==='historial'){
      const p=$('.inventoryPanel');
      if(p&&selectedDay===day)p.outerHTML=inventoryPanel(inventoryScope.data,inventoryScope.orders,day);
    }
    modalInventory();modal.scrollTop=0;
    notice(mode==='opening'?'Existencia inicial guardada.':mode==='add'?'Entrada agregada al registro.':mode==='other'?'Salida guardada.':'Conteo físico guardado.');
  }catch(e){button.disabled=false;notice(e.message||'No se guardaron las existencias.');}
  finally{saving=false;}
}
function handleInventory(b){
  if(b.dataset.inventoryOpen!==undefined){
    openInventory(b.dataset.inventoryOpen||Model.businessDay(new Date()),b.dataset.inventoryMode);
    return true;
  }
  if(dialog==='inventory'&&b.dataset.invMode&&Object.hasOwn(invModes,b.dataset.invMode)){
    inventoryScope.mode=b.dataset.invMode;modalInventory();modal.scrollTop=0;
    modal.querySelector('[data-inv-mode="'+b.dataset.invMode+'"]')?.focus({preventScroll:true});
    return true;
  }
  if(dialog==='inventory'&&b.dataset.invSave!==undefined){saveInventory(b);return true;}
  return false;
}
