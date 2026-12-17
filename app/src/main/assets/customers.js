'use strict';
let clientRows=[],clientSearch='',pickSearch='',cashBeforePicker='';
const customerById=id=>clientRows.find(c=>c.id===id);
const searchKey=s=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
const addressWords=s=>searchKey(s).match(/[\p{L}\p{N}]+/gu)??[];
function matchesAddress(c,query){
  if(!query.length)return false;
  const words=addressWords((c.address||'')+' '+(c.colonia||''));
  // A street or house number never matches inside a different number.
  return query.every(term=>words.some(word=>/\d/.test(term)?word===term:word.startsWith(term)));
}
function mexicoPhone(input){
  let digits=input.replace(/[^0-9]/g,'');
  if(digits.length===12 && digits.startsWith('52'))digits=digits.slice(2);
  return /^[0-9]{10}$/.test(digits) && /^[0-9+().\s-]+$/.test(input)?digits:null;
}
const displayPhone=p=>p.slice(0,3)+' '+p.slice(3,6)+' '+p.slice(6);
function sortCustomers(rows){
  return rows.sort((a,b)=>a.name.localeCompare(b.name,'es-MX',{sensitivity:'base'})||a.id-b.id);
}
async function loadCustomers(){
  clientRows=sortCustomers(await Storage.customers());
}
function customersView(){
  switchView('clientes');
  main.innerHTML='<section class="history"><div class="date">El Pollo Fiestero</div><h1>Cartera de clientes</h1>'
    +'<button class="primary" data-new-customer>Agregar cliente</button><section class="panel customerPanel">'
    +'<label class="field" for="customerSearch">Buscar por nombre, celular o dirección<input type="search" autocomplete="off" id="customerSearch" maxlength="300" placeholder="Ej. Ana, 999 o Calle 59 #120"></label>'
    +'<div id="customersList"></div></section><p class="hint">Los datos se guardan en este equipo y no salen en recibos ni en Excel. Registra solo lo necesario para atender pedidos.</p></section>';
  $('#customerSearch').value=clientSearch;
  renderCustomerMatches($('#customerSearch'));
}
function renderCustomerMatches(input){
  const pick=input.id==='pickCustomerSearch';
  if(pick)pickSearch=input.value;else clientSearch=input.value;
  const q=searchKey(input.value.trim()),digits=q.replace(/\D/g,'');
  const byPhone=digits && /^[0-9+().\s-]+$/.test(q);
  const addressQuery=addressWords(q);
  const matches=clientRows.filter(c=>!q || searchKey(c.name).includes(q) ||
    (byPhone && (c.phone.includes(digits) || ('52'+c.phone).startsWith(digits))) || matchesAddress(c,addressQuery));
  const list=$(pick?'#pickCustomerList':'#customersList');
  list.innerHTML=matches.slice(0,100).map(c=>'<button class="ticket customerTicket" data-'+(pick?'select':'edit')+'-customer="'+c.id+'">'
    +'<span><b>'+htmlText(c.name)+'</b><small>'+displayPhone(c.phone)+'</small>'
    +(c.colonia?'<small>'+htmlText(c.colonia)+'</small>':'')
    +(c.address?'<small class="clientAddress">'+htmlText(c.address)+'</small>':'')+'</span><strong>'+ (pick?'Elegir':'Editar')+' ›</strong></button>').join('')
    +(matches.length>100?'<p class="hint">Acota la búsqueda para ver más resultados.</p>':'')
    +(!matches.length?'<p class="empty">'+(q?'No hay coincidencias.':'Todavía no hay clientes registrados.')+'</p>':'');
}
function customerCheckout(){
  const c=customerById(order.customerId);
  return '<div class="customerCheckout"><button class="quiet" data-pick-customer>'
    +(c?'Cliente: '+htmlText(c.name)+' · Cambiar':'Buscar cliente')+'</button>'
    +(c?'':'<button type="button" class="quiet" data-save-customer-checkout>Guardar cliente en cartera</button>')+'</div>';
}
function customerOrderName(t){
  const c=customerById(t.customerId);
  return c?'<small>'+htmlText(c.name)+'</small>':'';
}
function customerOrderDetails(t){
  const c=customerById(t.customerId);
  if(!c)return t.customerId?'<p class="hint">Cliente eliminado de la cartera.</p>':'';
  return '<section class="clientSummary"><b>'+htmlText(c.name)+'</b><small>'+displayPhone(c.phone)
    +'</small>'+(c.colonia&&t.delivery?.type!=='delivery'?'<small>'+htmlText(c.colonia)+'</small>':'')
    +(c.address&&t.delivery?.type!=='delivery'?'<small class="clientAddress">'+htmlText(c.address)+'</small>':'')+'</section>';
}
function customerPicker(keep=false){
  if(!keep){cashBeforePicker=$('#received')?.value||'';pickSearch='';}
  modalView('pickCustomer','Elegir cliente',
    '<label class="field">Buscar por nombre, celular o dirección<input type="search" id="pickCustomerSearch" autocomplete="off" maxlength="300" placeholder="Ej. Ana, 999 o Calle 59 #120"></label>'
    +'<div id="pickCustomerList"></div><div class="fileActions">'
    +'<button class="secondary" data-new-customer="pick">Agregar cliente nuevo</button>'
    +(customerById(order.customerId)?'<button class="quiet" data-select-customer="0">Quitar cliente del pedido</button>':'')
    +'<button class="quiet" data-back-pay>Volver al cobro</button></div>');
  $('#pickCustomerSearch').value=pickSearch;
  renderCustomerMatches($('#pickCustomerSearch'));
}
function editCustomer(c,fromPicker=false,fromCheckout=false){
  modalView(fromCheckout?'newCustomerCheckout':fromPicker?'newCustomerPicker':'customerForm',c?'Editar cliente':'Nuevo cliente',
    '<form id="customerForm" data-client-id="'+(c?.id||'')+'">'
    +'<label class="field">Nombre<input id="clientName" required maxlength="100" autocomplete="off"></label>'
    +'<label class="field">Celular<input id="clientPhone" type="tel" required maxlength="24" placeholder="10 dígitos, con o sin +52" autocomplete="off"></label>'
    +'<label class="field">Dirección (opcional)<textarea id="clientAddress" maxlength="300" rows="3" placeholder="Calle, número, colonia y referencias"></textarea></label>'
    +'<div id="clientColoniaControl" class="clientColoniaControl"><label for="clientColonia">Colonia (opcional)</label>'
    +'<div class="clientColoniaEntry"><input id="clientColonia" type="text" maxlength="100" autocomplete="off" autocorrect="off" spellcheck="false" placeholder="Ej. Lázaro Cárdenas" role="combobox" aria-autocomplete="list" aria-controls="clientColoniaResults" aria-expanded="false">'
    +'<button class="secondary" type="button" data-client-colonia-toggle aria-label="Mostrar u ocultar colonias" aria-expanded="false" aria-controls="clientColoniaResults">▾</button></div>'
    +'<div class="clientColoniaResults" id="clientColoniaResults" role="listbox" aria-label="Colonias que coinciden" hidden></div>'
    +'<p class="hint clientColoniaStatus" id="clientColoniaStatus" role="status" hidden></p></div>'
    +'<p class="hint">Si la colonia está en el catálogo de envíos, su tarifa se propone sola al cobrar a domicilio.</p>'
    +'<div class="fileActions"><button class="primary" type="submit">Guardar cliente</button>'
    +(c?'<button class="quiet danger" type="button" data-delete-customer="'+c.id+'">Eliminar cliente</button>':'')
    +(fromPicker?'<button class="quiet" type="button" data-customer-picker-back>Volver a la búsqueda</button>':'')
    +(fromCheckout?'<button class="quiet" type="button" data-back-pay>Volver a la nota</button> <button class="quiet" type="button" data-find-duplicate hidden>Buscar por ese celular</button>':'')
    +'</div></form>');
  if(c){
    $('#clientName').value=c.name;$('#clientPhone').value=displayPhone(c.phone);$('#clientAddress').value=c.address||'';$('#clientColonia').value=c.colonia||'';
  }else if(fromCheckout){
    const delivery=order.delivery?.type==='delivery'?order.delivery:null;
    $('#clientAddress').value=(delivery?.address||'').slice(0,300);
    $('#clientColonia').value=(delivery?.colonia||'').slice(0,100);
    $('#clientName').focus();
  }else if(fromPicker){
    // The search may be an address, so never copy arbitrary search text into Name.
    const phone=mexicoPhone(pickSearch.trim());
    if(phone)$('#clientPhone').value=displayPhone(phone);
  }
}
// Android's native datalist can cover the form and the keyboard. Keep
// results in the form's own scroll flow instead, without redrawing the input.
let activeClientColonia=-1;
function setClientColoniaExpanded(expanded){
  const input=$('#clientColonia'),toggle=$('[data-client-colonia-toggle]'),results=$('#clientColoniaResults'),status=$('#clientColoniaStatus');
  if(!input||!results)return false;
  const changed=input.getAttribute('aria-expanded')==='true';
  input.setAttribute('aria-expanded',String(expanded));
  toggle.setAttribute('aria-expanded',String(expanded));
  results.hidden=!expanded;
  status.hidden=!expanded||!status.textContent;
  if(!expanded){activeClientColonia=-1;input.removeAttribute('aria-activedescendant');results.replaceChildren();}
  return changed;
}
const closeCustomerColonies=()=>setClientColoniaExpanded(false);
function renderClientColonias(){
  const input=$('#clientColonia'),list=$('#clientColoniaResults'),status=$('#clientColoniaStatus');
  if(!input||!list||!status)return;
  const matches=Zones.search(input.value);
  activeClientColonia=-1;input.removeAttribute('aria-activedescendant');
  list.innerHTML=matches.slice(0,12).map((z,i)=>'<button id="clientColoniaOption'+i+'" type="button" class="clientColoniaOption" tabindex="-1" role="option" aria-selected="false" data-client-colonia="'+htmlText(z.id)+'">'+htmlText(z.name)+'</button>').join('');
  list.scrollTop=0;
  status.textContent=!matches.length?'No hay coincidencias. Puedes guardar el nombre como lo escribiste.'
    :matches.length>12?'Escribe más letras para acotar la búsqueda.':'';
  setClientColoniaExpanded(true);
}
function chooseClientColonia(id){
  const zone=Zones.byId(id),input=$('#clientColonia');
  if(!zone||!input)return;
  input.value=zone.name;closeCustomerColonies();
  // Keep focus in the form but dismiss the software keyboard on selection.
  $('[data-client-colonia-toggle]')?.focus({preventScroll:true});
}
document.addEventListener('mousedown',e=>{
  if(e.target.closest('[data-client-colonia]'))e.preventDefault();
});
document.addEventListener('click',e=>{
  if(e.target.id==='clientColonia'&&e.target.getAttribute('aria-expanded')==='false')renderClientColonias();
  // Close after the tap. Closing on pointerdown/focus would shift the submit
  // button before the browser dispatches its click.
  if(!e.target.closest('#clientColoniaControl'))closeCustomerColonies();
});
document.addEventListener('focusin',e=>{
  if(e.target.id==='clientColonia')renderClientColonias();
});
document.addEventListener('keydown',e=>{
  if(e.target.id!=='clientColonia'||e.isComposing)return;
  const input=e.target;
  let expanded=input.getAttribute('aria-expanded')==='true';
  if(e.key==='Tab'&&expanded){closeCustomerColonies();return;}
  if(e.key==='Escape'&&expanded){
    e.preventDefault();e.stopPropagation();closeCustomerColonies();return;
  }
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){
    e.preventDefault();
    if(!expanded)renderClientColonias();
    const options=[...document.querySelectorAll('#clientColoniaResults [data-client-colonia]')];
    if(!options.length)return;
    activeClientColonia=activeClientColonia<0?(e.key==='ArrowDown'?0:options.length-1)
      :Math.max(0,Math.min(options.length-1,activeClientColonia+(e.key==='ArrowDown'?1:-1)));
    for(const [i,opt] of options.entries())opt.setAttribute('aria-selected',String(i===activeClientColonia));
    const choice=options[activeClientColonia];
    input.setAttribute('aria-activedescendant',choice.id);
    choice.scrollIntoView({block:'nearest',inline:'nearest'});return;
  }
  if(e.key==='Enter'&&expanded){
    e.preventDefault();
    const choice=document.querySelectorAll('#clientColoniaResults [data-client-colonia]')[activeClientColonia];
    if(choice)chooseClientColonia(choice.dataset.clientColonia);
    else{
      const zone=Zones.find(input.value);
      if(zone)chooseClientColonia(zone.id);
      else{closeCustomerColonies();$('[data-client-colonia-toggle]')?.focus({preventScroll:true});}
    }
  }
});
function draftWithCustomerZone(draft,customer){
  if(draft.delivery?.type!=='delivery')return draft;
  // Al cambiar de cliente, sustituir solo lo que propuso la caja.
  const next={...draft}, original=draft.delivery;
  let d=original, address=original.address||'';
  if(next.autoAddress){address='';delete next.autoAddress;}
  if(next.autoZone){d={type:'delivery',zoneId:null,colonia:null,fee:0};delete next.autoZone;}
  const zone=customer?.colonia?Zones.find(customer.colonia):null;
  if(!Model.feeOf(d)&&zone){d=Zones.delivery(zone);next.autoZone=true;}
  const compatible=!Model.feeOf(d)||zone&&zone.id===d.zoneId;
  if(!address.trim()&&customer?.address&&compatible){
    address=customer.address;next.autoAddress=true;
  }
  if(d!==original||address!==(original.address||''))
    next.delivery=Model.deliveryWithAddress(d,address,original.reference);
  return next;
}
async function chooseCustomer(id){
  if(id&&!customerById(id))return;
  const previous=order,previousDelivery=order.delivery;
  order={...order};
  if(id!==previous.customerId)delete order.deliveryPhoneDraft;
  if(id)order.customerId=id;else delete order.customerId;
  order=draftWithCustomerZone(order,customerById(id));
  saving=true;
  try{
    await persistDraft();
    if(order.delivery!==previousDelivery)zoneOpen=!orderDelivery();
    payDialog(cashBeforePicker);
  }
  catch{
    order=previous;
    notice('No se pudo asociar el cliente. Intenta otra vez.');
  }finally{saving=false;}
}
document.addEventListener('input',e=>{
  if(e.target.id==='clientColonia')renderClientColonias();
  if(dialog==='newCustomerCheckout'&&e.target.id==='clientPhone'){
    $('[data-find-duplicate]').hidden=true;
    $('#fileFeedback').textContent='';
  }
});
document.addEventListener('submit',async e=>{
  if(e.target.id!=='customerForm')return;
  e.preventDefault();
  if(saving)return;
  const name=$('#clientName').value.trim(),phone=mexicoPhone($('#clientPhone').value.trim()),address=$('#clientAddress').value.trim(),colonia=$('#clientColonia').value.trim();
  if(!name){notice('Escribe el nombre del cliente.');return;}
  if(!phone){notice('Escribe un celular mexicano de 10 dígitos. Puedes incluir +52.');return;}
  const fromPicker=dialog==='newCustomerPicker',id=Number(e.target.dataset.clientId)||undefined;
  const fromCheckout=dialog==='newCustomerCheckout';
  const data={name,phone,address,colonia};
  saving=true;
  try{
    if(fromCheckout){
      await pending;
      const draft=draftWithCustomerZone({...order},data);
      delete draft.deliveryPhoneDraft;
      const result=await Storage.saveDraftCustomer(data,draft);
      if(result.duplicate){
        const search=$('[data-find-duplicate]');
        search.hidden=false;
        notice('Ya hay un cliente con ese celular. Puedes elegirlo sin cambiar su ficha.');
        return;
      }
      if(draft.delivery!==order.delivery)zoneOpen=!Model.feeOf(draft.delivery);
      order={...draft,customerId:result.customer.id};
      clientRows=sortCustomers([...clientRows,result.customer]);
      document.body.dataset.draft='saved';
      payDialog(cashBeforePicker);
      notice('Cliente guardado en cartera y asociado al pedido.',true);
      $('[data-pick-customer]')?.focus({preventScroll:true});
      return;
    }
    const result=await Storage.saveCustomer(data,id);
    if(result.duplicate){notice('Ya hay un cliente con ese celular. Búscalo por su número.');return;}
    if(result.missing){notice('Ese cliente ya no está en la cartera.');return;}
    await loadCustomers();
    if(fromPicker){await chooseCustomer(result.customer.id);return;}
    modal.close();dialog='';customersView();notice('Cliente guardado.');
  }catch{notice('No se pudo guardar el cliente.');}
  finally{saving=false;}
});
function confirmCustomerRemoval(c){
  modalView('deleteCustomer','Eliminar cliente','<p>Se quitarán los datos de <b>'+htmlText(c.name)
    +'</b> de la cartera y dejarán de aparecer en sus pedidos. Las ventas y los folios se conservan.</p>'
    +'<div class="fileActions"><button class="secondary danger" data-confirm-delete-customer="'+c.id+'">Eliminar de la cartera</button>'
    +'<button class="quiet" data-edit-customer="'+c.id+'">Conservar y volver</button></div>');
}
async function removeCustomer(id){
  saving=true;
  try{await Storage.deleteCustomer(id);await loadCustomers();modal.close();dialog='';customersView();notice('Cliente eliminado.');}
  catch{notice('No se pudo eliminar el cliente.');}
  finally{saving=false;}
}
function backFromCustomerDialog(){
  if(dialog==='newCustomerPicker'){customerPicker(true);return true;}
  if(dialog==='pickCustomer'||dialog==='newCustomerCheckout'){payDialog(cashBeforePicker);return true;}
  return false;
}
function handleCustomerClick(b){
  const d=b.dataset;
  if(d.clientColoniaToggle!==undefined&&$('#clientColonia')){
    if(!closeCustomerColonies())renderClientColonias();
  }
  else if(d.clientColonia!==undefined&&$('#clientColonia'))chooseClientColonia(d.clientColonia);
  else if(b.id==='navCustomers')customersView();
  else if(d.pickCustomer!==undefined)customerPicker();
  else if(d.saveCustomerCheckout!==undefined&&dialog==='payment'&&!customerById(order.customerId)){
    cashBeforePicker=$('#received')?.value||'';
    editCustomer(null,false,true);
  }
  else if(d.findDuplicate!==undefined&&dialog==='newCustomerCheckout'&&!b.hidden){
    pickSearch=mexicoPhone($('#clientPhone').value.trim())||'';
    loadCustomers().then(()=>{if(dialog==='newCustomerCheckout')customerPicker(true);})
      .catch(()=>notice('No se pudo buscar al cliente. Intenta otra vez.'));
  }
  else if(d.newCustomer!==undefined)editCustomer(null,d.newCustomer==='pick');
  else if(d.editCustomer){const c=customerById(Number(d.editCustomer));if(c)editCustomer(c);}
  else if(d.selectCustomer!==undefined)chooseCustomer(Number(d.selectCustomer));
  else if(d.backPay!==undefined||d.customerPickerBack!==undefined)backFromCustomerDialog();
  else if(d.deleteCustomer){const c=customerById(Number(d.deleteCustomer));if(c)confirmCustomerRemoval(c);}
  else if(d.confirmDeleteCustomer)removeCustomer(Number(d.confirmDeleteCustomer));
  else if(d.close!==undefined&&backFromCustomerDialog()){}
  else return false;
  return true;
}
