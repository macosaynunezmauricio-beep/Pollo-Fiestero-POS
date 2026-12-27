'use strict';
// Las tarjetas apuntan a los folios de ventas. Los huecos se vuelven a usar
// sin mover al resto y solo se recuerdan números en la sesión de la pantalla.
const Mostrador=(()=>{
  const rows=new Map(),layoutKey='mostrador.lugares';
  const undos=new Map();
  let slots=[],selected=null,extras;
  const shortNames={
    entero:'1 pollo',dos:'2 pollos',medio:'½ pollo',cuarto:'¼ pollo',tres:'¾ pollo',
    pc250:'¼ kg de poc chuc',pc500:'½ kg de poc chuc',pc750:'¾ kg de poc chuc',pc1000:'1 kg de poc chuc',
    papas:'Papas cambray',spaghetti:'Espagueti rojo'
  };
  function place(id){
    const undo=undos.get(id);
    if(undo&&undo.index>=0&&slots[undo.index]==null){
      while(slots.length<undo.index)slots.push(null);
      slots[undo.index]=id;
      return;
    }
    const gap=slots.indexOf(null);
    if(gap<0)slots.push(id);
    else slots[gap]=id;
  }
  function storeSlots(){
    while(slots.length&&slots[slots.length-1]===null)slots.pop();
    try{sessionStorage.setItem(layoutKey,JSON.stringify(slots));}catch{}
  }
  function sync(all){
    rows.clear();
    for(const t of all)if(Model.openPickup(t))rows.set(t.id,t);
    if(!slots.length){
      try{
        const ids=JSON.parse(sessionStorage.getItem(layoutKey));
        if(Array.isArray(ids))slots=ids;
      }catch{}
    }
    const left=new Set(rows.keys());
    slots=slots.map(id=>left.delete(id)?id:null);
    for(const id of left)place(id);
    storeSlots();
  }
  function track(t){
    const index=slots.indexOf(t.id);
    if(Model.openPickup(t)){
      if(!rows.has(t.id)){place(t.id);storeSlots();}
      rows.set(t.id,t);
    }else if(rows.delete(t.id)){
      slots[index]=null;
      storeSlots();
    }
    rememberDelivery(t,index);
  }
  const shortcut=()=>`<button type="button" class="secondary counterLink" data-open-counter="">Mostrador <b>${rows.size}</b></button>`;
  function status(t){
    return t.stage==='ready'?'Listo':t.readyPart==='chicken'?'Falta poc chuc':t.readyPart==='poc'?'Falta pollo':'En cocina';
  }
  function line(p){
    const name=htmlText(shortNames[p.id]||p.name);
    const weight=Model.isBulk(p.id)?' · '+p.grams+' g':'';
    return (p.qty>1?p.qty+' × ':'')+name+weight;
  }
  function summary(t){
    const main=t.items.filter(p=>p.group!==2).map(line);
    const side=t.items.filter(p=>p.group===2).map(p=>{
      const n=Model.inHand(p);
      return n?`<span class="inHand">${line(p)} · ${n===p.qty?'':n+' '}en mano</span>`:line(p);
    });
    return [main.join(' + '),side.join(' · ')].filter(Boolean).join(' · ');
  }
  function card(t,now){
    if(!t)return '<div class="counterGap" aria-hidden="true">Libre</div>';
    const paid=Model.paid(t),at=Date.parse(t.time),age=fulfillmentAge(at,now);
    const name=customerById(t.customerId)?.name;
    return `<button type="button" class="counterCard${age.late?' orderDelayed':''}" data-counter-id="${t.id}" aria-pressed="${selected===t.id}">
      <span class="counterTop"><b>#${t.id}</b><strong>${money(t.total)}</strong></span>
      <span class="counterItems">${name?'<b>'+htmlText(name)+' · </b>':''}${summary(t)}</span>
      <span class="counterState"><span class="badge ${t.stage}">${status(t)}</span>
      <b class="${paid?'counterPaid':'counterDue'}">${paid?'Pagado':'Por cobrar'}</b></span>
      <span class="counterAge" data-order-placed="${at}">${age.label}</span>
    </button>`;
  }
  function preparation(t){
    const mains=t.items.filter(p=>p.group!==2);
    function part(id,label,doneLabel){
      const done=t.stage==='ready'||t.readyPart===id;
      return `<button class="secondary" data-counter-action="prep" data-part="${id}" aria-pressed="${done}">${done?'✓ '+doneLabel:label}</button>`;
    }
    if(Model.mixedPickup(t))return part('chicken','Salió el pollo','Pollo listo')+part('poc','Salió el poc chuc','Poc chuc listo');
    if(!mains.length)return part('all','Marcar listo','Listo');
    return mains[0].group===0?part('all','Salió el pollo','Pollo listo'):part('all','Salió el poc chuc','Poc chuc listo');
  }
  function panel(t){
    if(!t)return rows.size?'<p class="counterHint">Toca un folio para continuar.</p>':'';
    const paid=Model.paid(t),ready=t.stage==='ready',note=Model.kitchenNote(t.kitchenNote);
    return `<section class="counterActions" data-selected="${t.id}" aria-label="Acciones del folio ${folio(t)}">
      <div class="counterTop"><button class="quiet counterDetail" data-counter-action="detail">Folio #${t.id} ›</button>
        <button class="secondary" data-counter-action="extras">Extras en mano</button></div>
      <div class="counterSummary">${summary(t)}${note?'<b class="counterNote">'+htmlText(note)+'</b>':''}</div>
      <div class="counterSteps">${preparation(t)}</div>
      <div class="counterSteps">${paid?'<span class="counterDone">Pagado · '+money(t.total)+'</span>':
        '<button class="primary" data-counter-action="pay">Cobrar '+money(t.total)+'</button>'}
        <button class="secondary counterGive" data-counter-action="give" ${paid&&ready?'':'disabled'}>Entregar #${t.id}</button>
      </div></section>`;
  }
  function showPanel(){
    main.querySelector('#counterPanel').innerHTML=panel(rows.get(selected));
    for(const b of main.querySelectorAll('[data-counter-id]'))b.setAttribute('aria-pressed',String(Number(b.dataset.counterId)===selected));
  }
  function reveal(){
    main.querySelector('[data-counter-id="'+selected+'"]')?.scrollIntoView({block:'nearest'});
  }
  function productionSummary(){
    const {quarters,grams,ready,unpaid}=Model.production(rows.values());
    const whole=Math.floor(quarters/4),fraction=['','¼','½','¾'][quarters%4];
    return `<div class="production" aria-label="Pendientes de mostrador">
      <span>Falta pollo<b id="needChicken">${whole||!fraction?whole:''}${fraction}</b></span>
      <span>Falta poc chuc<b id="needPoc">${(grams/1000).toFixed(3)} kg</b></span>
      <span>Listos<b id="needGive">${ready}</b></span>
      <span>Por cobrar<b id="needPay">${unpaid}</b></span></div>`;
  }
  function render(){
    if(view!=='mostrador')return;
    const now=Date.now(),scroll=$('#counterQueue')?.scrollTop||0;
    if(!rows.has(selected))selected=null;
    main.innerHTML=`<section class="counterBoard">
      <div class="counterHeading"><h1>Mostrador · ${rows.size}</h1>
        <button class="secondary" data-counter-action="new">${count()?'Volver a la bolsa':'+ Nueva venta'}</button></div>
      ${rows.size?productionSummary():''}<div id="counterQueue" role="group" aria-label="Pedidos abiertos de mostrador">${rows.size?
        slots.map(id=>card(rows.get(id),now)).join(''):
        '<p class="empty">No hay pedidos abiertos de mostrador. Guarda una venta o cóbrala para verla aquí hasta entregarla.</p>'}</div>
      <div id="counterUndo" role="status"></div><div id="counterPanel"></div>
    </section>`;
    $('#counterQueue').scrollTop=scroll;
    showPanel();
    paintUndo();
  }
  function open(id){
    if(modal.open)close();
    switchView('mostrador');
    const last=lastCheckout?.saved.id;
    selected=rows.has(id)?id:rows.has(last)?last:rows.has(selected)?selected:slots[slots.length-1];
    render();reveal();
  }
  function paintUndo(){
    const recent=[...undos.values()].reverse();
    for(const id of ['counterUndo','pickupUndo','detailUndo']){
      const bar=document.getElementById(id);
      if(!bar)continue;
      const buttons=id==='detailUndo'?recent.filter(({t})=>openedOrder?.id===t.id):recent;
      bar.innerHTML=buttons.map(({t})=>`<button class="quiet" data-reopen-local="${t.id}" ${id==='counterUndo'?'data-counter-action="undo"':''}>Deshacer entrega · #${folio(t)}</button>`).join('');
    }
  }
  function rememberDelivery(t,index){
    const existing=undos.get(t.id),event=t.audit?.at(-1);
    if(existing&&existing.t.audit.length===t.audit.length)return;
    if(existing){clearTimeout(existing.timer);undos.delete(t.id);}
    const remaining=15000-(Date.now()-Date.parse(event?.time));
    if(t.stage==='delivered'&&t.delivery?.type!=='delivery'&&event?.kind==='delivered'&&
        event.reason==='Entrega en mostrador'&&remaining>0&&remaining<=15000){
      const timer=setTimeout(()=>{undos.delete(t.id);paintUndo();},remaining);
      undos.set(t.id,{t,index,timer});
    }
    if(existing||undos.has(t.id))paintUndo();
  }
  async function reopen(id){
    const record=undos.get(id);
    if(!record||saving)return;
    saving=true;
    try{
      const updated=await commitOrderChange(record.t,{kind:'pickup-reopen'});
      if(view==='mostrador'){selected=id;render();reveal();}
      else if(view==='caja')catalog();
      else if(view==='pedidos')await orders({keepScroll:true});
      else if(view==='historial')await history();
      if(modal.open&&dialog==='order'&&openedOrder?.id===id)orderDetail(updated);
      notice('Entrega deshecha · #'+folio(updated),true);
    }catch(e){notice(e.message||'Revisa el pedido.');}
    finally{saving=false;}
  }
  async function change(t,action){
    saving=true;
    try{
      const updated=await commitOrderChange(t,action);
      if(action.kind==='pickup-extras'){
        modal.close();dialog='';
        notice('Folio #'+t.id+' · Total '+money(updated.total),true);
      }
      render();
      if(selected)reveal();
    }catch(e){
      try{
        const current=await Storage.getOrder(t.id);
        if(current){
          trackPendingOrder(current);render();
          if(modal.open&&current.audit?.length!==t.audit?.length){modal.close();dialog='';}
        }
      }catch{}
      notice(e.message||'No se pudo actualizar el pedido.');
    }finally{saving=false;}
  }
  function extraDialog(t){
    extras={t,lines:new Map(t.items.filter(p=>p.group===2).map(p=>[p.id,{id:p.id,qty:p.qty,held:Model.inHand(p)}]))};
    const paid=Model.paid(t);
    const choices=paid?'':Model.products.filter(p=>p.group===2).map(p=>{
      const out=Stock.isOut(p.id),price=t.items.find(item=>item.id===p.id)?.price??p.price;
      return `<button type="button" class="secondary" data-extra-add="${p.id}" ${out?'disabled':''}>${htmlText(p.name)}
        <small>${out?'Agotado':'+ '+money(price)}</small></button>`;
    }).join('');
    modalView('counterExtras','Extras · #'+t.id,
      `<div class="extraWrap"><div id="existingExtras"></div>${paid?
        `<p class="hint">Ya cobrado. Marca lo que ya tomó.</p>
        ${Model.canChargeExtra(t,Model.businessDay(new Date()))?'<button class="primary" data-extra-charge>Cobrar extra</button>':''}
        <button class="secondary" data-extra-edit>Ver pedido</button>`:
        '<h3>Agregar al pedido y marcar en mano</h3><div class="extraGrid">'+choices+'</div>'}</div>`,
      `<div class="counterTop"><strong id="extrasTotal"></strong><button class="primary" data-extra-save disabled>Guardar extras</button></div>`);
    paintExtras();
  }
  function paintExtras(){
    const {t,lines}=extras;
    const paid=Model.paid(t);
    const list=[...lines.values()].filter(p=>p.qty);
    $('#existingExtras').innerHTML=!list.length?'':`<h3>Ya en la cuenta</h3>${list.map(({id,qty,held})=>{
      const p=t.items.find(item=>item.id===id)||Model.editProduct(id);
      return `<div class="extraRow"><div><b>${qty} × ${htmlText(p.name)}</b>
        ${paid?'':'<button class="quiet" data-extra-remove="'+id+'">Quitar 1 de la cuenta</button>'}</div>
        <div class="extraQty"><button class="secondary" data-extra-less="${id}" aria-label="Desmarcar uno de ${htmlText(p.name)}" ${held?'':'disabled'}>−</button>
          <span>${held} de ${qty}<small>en mano</small></span>
          <button class="secondary" data-extra-more="${id}" aria-label="Marcar uno en mano de ${htmlText(p.name)}" ${held<qty?'':'disabled'}>+</button>
        </div></div>`;
    }).join('')}`;
    const changes=extraChanges();
    let total=t.total,valid=false;
    if(changes.length){
      try{total=Model.pickupExtras(t,changes).total;valid=true;}
      catch(e){notice(e.message);}
    }
    $('#extrasTotal').textContent=changes.length&&!valid?'Revisa el pedido':'Total '+money(total);
    $('[data-extra-save]').disabled=!valid;
  }
  function extraChanges(){
    return [...extras.lines.values()].filter(item=>{
      const old=extras.t.items.find(p=>p.id===item.id);
      return !old||old.qty!==item.qty||Model.inHand(old)!==item.held;
    });
  }
  function extraClick(b){
    const d=b.dataset,{t,lines}=extras;
    if(d.extraCharge!==undefined){PaidExtras.open(t);return;}
    if(d.extraEdit!==undefined){orderDetail(t);return;}
    if(d.extraSave!==undefined){
      change(t,{kind:'pickup-extras',changes:extraChanges()});
      return;
    }
    const id=d.extraAdd||d.extraRemove||d.extraLess||d.extraMore;
    if(!id)return;
    const item=lines.get(id)||{id,qty:0,held:0};
    notice('');
    if(d.extraAdd&&!Model.paid(t)){
      if(item.qty>=999){notice('La cantidad máxima es 999.');return;}
      item.qty++;item.held++;
    }else if(d.extraRemove&&!Model.paid(t)&&item.qty){
      item.qty--;item.held=Math.min(item.held,item.qty);
    }else if(d.extraLess&&item.held)item.held--;
    else if(d.extraMore&&item.held<item.qty)item.held++;
    if(!item.qty&&!t.items.some(p=>p.id===id))lines.delete(id);
    else lines.set(id,item);
    paintExtras();
    if(d.extraAdd)body.querySelector('.checkoutScroll').scrollTop=0;
  }
  function click(b){
    const d=b.dataset;
    if(d.reopenLocal){if(b.isConnected)reopen(Number(d.reopenLocal));return true;}
    if(d.openCounter!==undefined){open(Number(d.openCounter));return true;}
    if(view!=='mostrador')return false;
    if(dialog==='counterExtras'&&modal.open&&d.close===undefined){extraClick(b);return true;}
    if(modal.open)return false;
    if(d.counterId){
      selected=Number(d.counterId);showPanel();reveal();return true;
    }
    const key=d.counterAction;
    if(!key)return false;
    if(key==='new'){catalog();return true;}
    const t=rows.get(selected);
    if(!t||!b.isConnected||Number(b.closest('[data-selected]')?.dataset.selected)!==t.id)return true;
    if(key==='detail')orderDetail(t);
    if(key==='extras')extraDialog(t);
    if(key==='pay'&&!Model.paid(t)){
      openedOrder=t;method=t.preferredMethod||'Efectivo';orderPayDialog(t);
    }
    if(key==='prep'&&b.getAttribute('aria-pressed')!==null){
      change(t,{kind:'pickup-prep',part:d.part,done:b.getAttribute('aria-pressed')!=='true'});
    }
    if(key==='give'&&t.stage==='ready'&&Model.canDeliverPickup(t))
      change(t,{kind:'pickup-delivered',reason:'Entrega en mostrador'});
    return true;
  }
  return {sync,track,shortcut,status,render,click,open,paintUndo};
})();
