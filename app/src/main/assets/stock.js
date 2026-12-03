'use strict';

const Stock = ((model) => {
  const storageKey='stockDay';
  const bulkCards=[
    {id:'granel',name:'Poc-chuc a granel',group:1},
    {id:'granelt',name:'Tortillas a granel',group:2}
  ];
  const validIds=new Set([...model.products,...bulkCards].map(p=>p.id));
  let current=null;

  const productId=id=>typeof id==='string'&&/^granelt?-\d+$/.test(id)?id.split('-')[0]:id;
  const forDate=date=>typeof date==='string'?date:model.businessDay(date);
  const validDay=day=>{
    if(typeof day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(day))return false;
    const date=new Date(day+'T12:00:00Z');
    return !Number.isNaN(+date)&&date.toISOString().slice(0,10)===day;
  };
  function validateStored(value){
    return !!value&&typeof value==='object'&&!Array.isArray(value)&&validDay(value.day)
      &&Array.isArray(value.ids)&&value.ids.length<=validIds.size
      &&value.ids.every((id,i,ids)=>validIds.has(id)&&ids.indexOf(id)===i);
  }
  function idsFor(value,date){
    return validateStored(value)&&value.day===forDate(date)?value.ids:[];
  }
  function update(value,id,date,markOut){
    const day=forDate(date);
    if(!validIds.has(id)||!validDay(day))throw new Error('No se pudo cambiar la disponibilidad de ese producto.');
    const ids=new Set(idsFor(value,day));
    if(markOut)ids.add(id);else ids.delete(id);
    return {day,ids:[...ids].sort()};
  }
  function toggled(value,id,date){
    return update(value,id,date,!idsFor(value,date).includes(id));
  }
  async function load(){
    const value=await Storage.getSetting(storageKey);
    current=validateStored(value)?value:null;
  }
  function isOut(id,date=new Date()){
    return idsFor(current,date).includes(productId(id));
  }
  async function setOut(id,markOut,date=new Date()){
    // The transaction uses the currently stored state rather than an open modal's snapshot.
    current=await Storage.updateSetting(storageKey,value=>update(value,id,date,markOut));
  }
  function forGroup(group){
    return [...model.products,...bulkCards].filter(p=>p.group===group);
  }
  return {load,isOut,validateStored,setOut,forGroup,productId,idsFor,toggled};
})(typeof module==='undefined'?Model:require('./model.js'));
if(typeof module!=='undefined')module.exports=Stock;

let stockGroup=0;
function stockDialog(){
  const day=Model.businessDay(new Date());
  const tabs=Model.groups.map((name,i)=>`<button type="button" class="tab ${i===stockGroup?'active':''}" data-stock-group="${i}" aria-pressed="${i===stockGroup}">${htmlText(name)}</button>`).join('');
  const rows=Stock.forGroup(stockGroup).map(p=>{
    const out=Stock.isOut(p.id,day);
    return `<div class="row stockRow"><div><b>${htmlText(p.name)}</b><small class="stockState">${out?'Agotado por hoy':'Disponible'}</small></div>
      <button type="button" class="secondary" data-stock-toggle="${p.id}" data-stock-out="${!out}" aria-label="${out?'Reactivar':'Marcar agotado'}: ${htmlText(p.name)}">${out?'Reactivar':'Marcar agotado'}</button></div>`;
  }).join('');
  modalView('stock','Disponibilidad de hoy',`<p class="hint">Los cambios solo afectan las nuevas cantidades. Puedes reactivar un producto cuando vuelva a estar disponible. La disponibilidad se reinicia al cambiar de día en Mérida.</p>
    <div class="tabs stockTabs" aria-label="Categorías">${tabs}</div><div class="stockList">${rows}</div>`);
}
function handleStock(b){
  if(b.id==='openStock'){
    stockGroup=group;
    stockDialog();
    modal.scrollTop=0;
    return true;
  }
  if(b.dataset.stockGroup!==undefined&&dialog==='stock'){
    const next=Number(b.dataset.stockGroup);
    if(Number.isInteger(next)&&next>=0&&next<Model.groups.length){
      stockGroup=next;
      stockDialog();
      modal.querySelector('[data-stock-group="'+next+'"]')?.focus({preventScroll:true});
      modal.scrollTop=0;
    }
    return true;
  }
  if(b.dataset.stockToggle!==undefined&&dialog==='stock'){
    const id=b.dataset.stockToggle, y=modal.scrollTop, catalogY=window.scrollY;
    saving=true;
    b.disabled=true;
    Stock.setOut(id,b.dataset.stockOut==='true').then(()=>{
      catalog();
      window.scrollTo(0,catalogY);
      stockDialog();
      modal.querySelector('[data-stock-toggle="'+id+'"]')?.focus({preventScroll:true});
      modal.scrollTop=y;
      notice(Stock.isOut(id)?'Producto marcado como agotado por hoy.':'Producto disponible de nuevo.');
    }).catch(()=>{
      b.disabled=false;
      notice('No se guardó el cambio de disponibilidad. Intenta de nuevo.');
    }).finally(()=>{saving=false;});
    return true;
  }
  return false;
}
