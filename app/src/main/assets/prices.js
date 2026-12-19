'use strict';
function useProductCatalog(config){
  Model.applyCatalog(config);
  DailyInventory.syncCatalog();
}
async function loadProductCatalog(){
  useProductCatalog(await Storage.getSetting(Model.catalogKey));
}
let pricingGroup=0;
function pricingRows(){
  return [...Model.products.filter(p=>p.group===pricingGroup),
    ...(pricingGroup===2?[{id:'granelt',name:'Tortillas a granel · precio por kg',price:Model.tortillaRate()}]:[])];
}
function pricingDialog(){
  const groups=Model.groups.map((g,i)=>'<button class="tab '+(i===pricingGroup?'active':'')+'" data-price-group="'+i+'" aria-pressed="'+(i===pricingGroup)+'">'+g+'</button>').join('');
  const rows=pricingRows().map(p=>'<label class="row priceEdit"><b>'+htmlText(p.name)+'</b><span>$ <input inputmode="decimal" data-adjust-price="'+p.id+'" maxlength="9" aria-label="'+htmlText(p.name)+'" value="'+(p.price/100).toFixed(2)+'"></span></label>').join('');
  modalView('prices','Ajuste de precios',
    '<p class="hint">Los cambios se aplican a pedidos nuevos. No cambian folios ni cortes guardados.</p>'+
    '<div class="tabs" aria-label="Familia de productos">'+groups+'</div>'+
    (pricingGroup===1?'<p class="hint">Los precios de ¼, ½ y ¾ kg también son referencia para el poc-chuc a granel.</p>':'')+
    (pricingGroup===2?'<button class="secondary" data-new-extra>Agregar complemento</button>':'')+rows,
    '<button class="primary" data-save-prices>Guardar precios</button>');
}
function newExtraDialog(){
  modalView('newExtra','Agregar complemento',
    '<label class="field">Nombre<input id="extraName" maxlength="60" autocomplete="off" placeholder="Ej. Ensalada"></label>'+
    '<label class="field">Precio por porción ($)<input id="extraPrice" maxlength="9" inputmode="decimal"></label>'+
    '<p class="hint">Aparecerá en Complementos, Disponibilidad y Existencias.</p>',
    '<div class="fileActions"><button class="primary" data-save-extra>Agregar al catálogo</button>'+
    '<button class="secondary" data-price-return>Volver a los precios</button></div>');
}
async function commitPricing(button,extra=false){
  if(saving||order.items.length||pausedDrafts.length)return;
  const updates=Object.fromEntries([...body.querySelectorAll('[data-adjust-price]')]
    .map(i=>[i.dataset.adjustPrice,cents(i.value)])
    .filter(([id,value])=>pricingRows().find(p=>p.id===id)?.price!==value));
  if(!extra&&!Object.keys(updates).length){notice('No hay precios nuevos para guardar.');return;}
  const name=extra?$('#extraName').value:null,price=extra?cents($('#extraPrice').value):null;
  const id=extra?'extra-'+Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join(''):null;
  saving=true;button.disabled=true;
  try{
    const next=await Storage.updateSetting(Model.catalogKey,current=>extra?Model.addExtra(current,id,name,price):Model.mergePrices(current,updates));
    useProductCatalog(next);
    catalog();pricingDialog();
    notice(extra?'Complemento agregado al catálogo.':'Precios guardados.',true);
  }catch(error){notice(error.message||'No se pudo guardar el catálogo.');}
  finally{saving=false;button.disabled=false;}
}
function handlePriceSettings(b){
  const d=b.dataset;
  if(d.priceSettings!==undefined){
    if(pausedDrafts.length)notice('Termina los pedidos en pausa antes de ajustar precios.');
    else if(order.items.length)notice('Termina el pedido en curso antes de ajustar precios.');
    else{pricingGroup=group;pricingDialog();}
  }else if(d.priceGroup!==undefined){
    const next=Number(d.priceGroup);
    if(next===pricingGroup)return true;
    if(pricingRows().some(p=>cents(body.querySelector('[data-adjust-price="'+p.id+'"]').value)!==p.price)){
      notice('Guarda los cambios de esta familia antes de cambiar de pestaña.');return true;
    }
    pricingGroup=next;pricingDialog();
  }else if(d.newExtra!==undefined){
    if(pricingRows().some(p=>cents(body.querySelector('[data-adjust-price="'+p.id+'"]').value)!==p.price))
      notice('Guarda los precios editados antes de agregar otro complemento.');
    else newExtraDialog();
  }else if(d.priceReturn!==undefined)pricingDialog();
  else if(d.savePrices!==undefined)commitPricing(b);
  else if(d.saveExtra!==undefined)commitPricing(b,true);
  else return false;
  return true;
}
