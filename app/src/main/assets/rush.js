'use strict';
// La cuadrícula comparte la orden, el inventario y el cobro de Caja.
const Rush=(()=>{
  let enabled=false,session,version=0;
  const active=()=>enabled;
  const today=()=>Model.businessDay(new Date());
  const sameDay=()=>session?.day===today();
  const first=['platano','papas','spaghetti','colado','curtida'];
  const rank=p=>first.includes(p.id)?first.indexOf(p.id):first.length;
  const sides=()=>Stock.forGroup(2).sort((a,b)=>rank(a)-rank(b));
  const titles={cuarto:'¼ pollo',medio:'½ pollo',tres:'¾ pollo',entero:'1 pollo',dos:'2 pollos',
    pc250:'¼ kg',pc500:'½ kg',pc750:'¾ kg',pc1000:'1 kg',granel:'A granel',granelt:'Tortillas a granel',
    charro:'Charros ½ L',charro4:'Charros ¼ L','salsa-tomate-pollo':'Salsa roja pollo','salsa-tomate-poc':'Salsa roja poc chuc',
    platano:'Plátano',papas:'Papas cambray',spaghetti:'Espagueti rojo',colado:'Frijol colado',curtida:'Cebolla curtida'};
  const chicken=['cuarto','medio','tres','entero','unoMedio','dos'];
  const pork=['pc250','pc500','pc750','pc1000','granel'];
  const product=id=>Model.products.find(p=>p.id===id);
  const items=id=>id==='unoMedio'?[product('entero'),product('medio')]:[product(id)];
  const card=id=>{
    const p=product(id);
    const title=id==='unoMedio'?'1½ pollos':titles[id]||p.name,portion=Simple.portion(id);
    const price=id==='granel'?'Por importe':id==='granelt'?money(Model.tortillaRate())+'/kg':
      money(items(id).reduce((v,i)=>v+i.price,0));
    return `<button type="button" class="rushItem" data-rush-item="${id}">
      <span>${portion?portion+'<span class="catalogName">'+htmlText(title)+'</span>':'<strong>'+htmlText(title)+'</strong>'}<small>${price}<span data-left></span></small></span>
      <b data-units></b></button>`;
  };
  function draw(){
    const lastPay=lastCheckout&&Model.lastPayment(lastCheckout.saved);
    const {hidden}=session;
    const visible=sides().filter(p=>!hidden.includes(p.id));
    main.innerHTML=`<div id="rush" class="catalogContent">
      <div class="rushBar">
        <button class="secondary" data-rush="leave" aria-label="Salir de hora pico">‹ Caja</button>
        <h1>Hora pico</h1>
        <button class="secondary" data-rush="summary" aria-haspopup="dialog">Resumen del día</button>
      </div>
      <div class="rushGrid">
        <section><div class="rushHeading"><h2>Pollos</h2></div>
          <div class="rushList">${chicken.map(card).join('')}</div></section>
        <section class="rushExtras"><div class="rushHeading"><h2>Complementos</h2>
          <button class="quiet" data-rush="choose">Elegir</button></div>
          <div class="rushList" data-many="${visible.length>6}">${visible.length?visible.map(p=>card(p.id)).join(''):'<button class="secondary" data-rush="choose">Elegir complementos</button>'}</div></section>
        <section><div class="rushHeading"><h2>Poc chuc</h2></div>
          <div class="rushList">${pork.map(card).join('')}</div></section>
      </div>
      <div id="rushDock">
        <div class="rushRecent">
          ${Shift.lastButton()}
          ${lastCheckout?`<button class="quiet" data-last-checkout>${Shift.isLatest(lastCheckout.saved)?'Último cobro · #'+folio(lastCheckout.saved)+' · '+lastPay.method:'Folio '+folio(lastCheckout.saved)+' · '+(Model.stage(lastCheckout.saved)==='void'?'Anulado':Model.paid(lastCheckout.saved)?'Pagado':'Por cobrar')} · ${money(Shift.isLatest(lastCheckout.saved)?lastPay.amount:lastCheckout.saved.total)}${lastPay.change?' · Cambio '+money(lastPay.change):''}</button>
          ${Model.canDeliverPickup(lastCheckout.saved)?'<button class="secondary" data-last-deliver>Entregar</button>':''}
          ${Thermal.action(lastCheckout.saved)}`:''}
          <span id="printState" role="status"></span>
          ${pausedDrafts.length?`<button class="secondary" data-rush="paused">En pausa · ${pausedDrafts.length}</button>`:''}
        </div>
        <div id="rushCart"></div>
      </div></div>`;
    session.inventory=new Map(DailyInventory.rows(session.data,session.sales,session.day).map(r=>[r.id,r]));
    cart();
    Thermal.status();
  }
  // El desglose se calcula al consultarlo, sin recorrer las ventas al tocar productos.
  function daySummary(){
    const {day,sales}=session;
    const paid=sales.filter(t=>Model.reportable(t)&&Model.saleDay(t)===day);
    const totals=Model.summarize(paid);
    const {fund,expected,owed}=Shift.amounts(day,totals.payments.Efectivo||0);
    const stat=(name,value)=>`<span><small>${name}</small><strong>${value}</strong></span>`;
    const ledger=stat('Ventas de hoy',money(totals.total))+
      stat(fund?'Caja esperada':'Sin apertura',fund?money(expected):'—')+
      Model.methods.map(k=>stat(k+(paid.some(t=>t.notebook&&t.split[k])?' · con libreta':' · '+paid.filter(t=>Model.paidBy(t,k)>0).length),money(totals.payments[k]||0))).join('')+
      (owed.length?`<button class="quiet rushOwed" data-movements>Por devolver · ${owed.length===1?htmlText(owed[0].name):owed.length+' personas'} ${money(owed.reduce((v,p)=>v+p.amount,0))}</button>`:'');
    const rows=totals.productGroups.flatMap(g=>g.items.map(item=>
      `<div class="row"><span>${item.qty} × ${htmlText(item.name)}</span><b>${money(item.total)}</b></div>`)).join('');
    modalView('rushSummary','Resumen del día',`<div class="rushTools">
      <button class="secondary" data-movements>Movimientos</button>
      <button class="secondary" data-inventory-open="" data-inventory-mode="${fund?'overview':'opening'}" id="rushStock">${fund?'Existencias':'Abrir día'}</button>
      <button class="secondary" data-print-settings>Impresora</button>
      </div><div id="rushLedger">${ledger}</div>
      <div class="row"><span>Pollos vendidos</span><b id="rushQuarters">${invQuantity('chicken',totals.quarters,false)} hoy</b></div>
      <div class="row"><span>Poc chuc vendido</span><b id="rushGrams">${totals.grams.toLocaleString('es-MX')} g hoy</b></div>
      ${rows?'<details class="rushSold"><summary>Ventas por producto</summary>'+rows+'</details>':''}`);
  }
  // Leer al entrar o editar. Un cobro nuevo se suma a la sesión en memoria
  // sin recorrer toda la base de ventas en cada toque.
  async function reload(){
    const token=++version,day=today();
    try{
      const [sales,data,rules,hidden]=await Promise.all([Storage.activity(),readInventory(),readRules(),Storage.getSetting('rushHidden')]);
      if(token!==version||!enabled||view!=='caja'||day!==today())return;
      if(!DailyInventory.validHidden(hidden??[]))throw new Error('Revisa los complementos visibles.');
      session={day,sales:sales.filter(t=>t.day===day||Model.saleDay(t)===day),data,rules,hidden:hidden??[]};
      draw();
    }catch(e){
      if(token!==version||!enabled||view!=='caja')return;
      enabled=false;catalog();notice(e.message||'No se pudo abrir hora pico.');
    }
  }
  function render(saved){
    if(saved&&sameDay()&&$('#rush')){
      ++version;
      const index=session.sales.findIndex(t=>t.id===saved.id);
      if(index>=0)session.sales[index]=saved;else session.sales.push(saved);
      draw();return;
    }
    main.innerHTML='<div class="catalogContent" role="status">Preparando la hoja de hoy…</div>';
    reload();
  }
  function available(id,used){
    const {day,inventory,rules}=session;
    if(id!=='unoMedio'&&Stock.isOut(id,day))return null;
    const limited=id==='granel'||id==='granelt';
    const proposed=limited?new Map([[id==='granel'?'poc':id,1]]):
      DailyInventory.usage(items(id).map(p=>({...p,qty:1})),rules);
    if((id==='entero'||id==='unoMedio')&&!Stock.isOut('dos',day)){
      const after=DailyInventory.usage(Model.pricedItems(order.items.concat(items(id).map(p=>({...p,qty:1})))),rules);
      proposed.clear();
      for(const [key,n] of after)if(n>(used.get(key)||0))proposed.set(key,n-(used.get(key)||0));
    }
    if(!limited&&items(id).some(p=>Stock.isOut(p.id,day)))return null;
    let left;
    for(const [key,n] of proposed){
      const value=inventory.get(key)?.expected;
      if(value==null)continue;
      const more=value-(used.get(key)||0);
      if(more<n)return null;
      if(key===id)left=more;
    }
    return left;
  }
  function cart(){
    if(!enabled||!$('#rushCart'))return;
    const used=DailyInventory.usage(pricedBasket(),session.rules);
    for(const b of main.querySelectorAll('[data-rush-item]')){
      const id=b.dataset.rushItem,qty=cardQuantity(id),left=available(id,used);
      b.disabled=left===null;
      b.classList.toggle('rushAdded',!!qty);
      b.querySelector('[data-units]').textContent=qty?'×'+qty:'';
      b.querySelector('[data-left]').textContent=left===null?' · Agotado':left===undefined?'':
        ' · '+(id==='granelt'?invQuantity('granelt',left):left+' disp.');
    }
    const canUndo=lastAddition?.orderId===order.id&&!lastAddition.undone;
    const disabled=count()?'':'disabled',delivery=checkoutType()==='delivery';
    const draft=htmlText(order.id);
    $('#rushCart').innerHTML=`<div class="rushOrder">
        <button type="button" class="rushReview" data-pay ${disabled}>
        <span>${count()?(promoLabel()?promoLabel()+' · ':'')+orderSummary({items:pricedBasket()})+(delivery?' · Domicilio':''):'Nuevo pedido'}</span>
        ${delivery?'<b>'+money(orderTotal())+'</b>':''}</button>
        <button class="secondary" data-undo-unit ${canUndo?'':'disabled'}>Deshacer</button>
        ${pauseButton()}
      </div>
      <div class="rushCharge">
        ${delivery?'':Model.methods.map((k,i)=>`<button class="${i?'secondary':'primary'}" data-rush-pay="${i}" data-rush-draft="${draft}" data-total="${orderTotal()}" ${disabled}>${i?k:'Efectivo exacto<b>Cobrar '+money(orderTotal())+'</b>'}</button>`).join('')}
        <button class="${delivery?'primary':'secondary'}" data-pay ${disabled}>${delivery?'Revisar domicilio':'Revisar y dar cambio'}</button>
        ${holdButton()}
        ${delivery?'':`<button class="secondary" data-fast-delivery ${disabled}>Domicilio</button>`}
      </div>`;
  }
  function choose(){
    modalView('rushChoose','Complementos a la vista',`<div class="fileActions">
      <button class="secondary" data-rush="all">Todos</button><button class="secondary" data-rush="started">Con existencia inicial</button></div>
      <p class="hint">Ocultar un producto aquí conserva su precio, existencias y ventas. La selección se guarda hasta que la cambies.</p>
      <div class="rushChoices">${sides().map(p=>{
        const start=session.inventory.get(p.id)?.opening;
        return `<label><input type="checkbox" data-show-side="${p.id}" ${session.hidden.includes(p.id)?'':'checked'}>
          <span>${htmlText(p.name)}<small>${start!=null?'Inicio · '+invQuantity(p.id,start):'Sin conteo inicial'}</small></span></label>`;
      }).join('')}</div>`,'<button class="primary" data-rush="apply">Guardar selección</button>');
  }
  async function saveChoices(){
    const ids=[...body.querySelectorAll('[data-show-side]:not(:checked)')].map(b=>b.dataset.showSide);
    saving=true;
    try{
      session.hidden=await Storage.updateSetting('rushHidden',()=>ids);
      modal.close();dialog='';draw();
    }catch{notice('No se pudo guardar la selección.');}
    finally{saving=false;}
  }
  const types={loan:'Aportar cambio',refund:'Devolver cambio',buy:'Compra',swap:'Cambiar billete'};
  function movements(kind='loan',person=null){
    const day=today(),record=CashClose.dailyRecord(savedDailyCash,day);
    const people=CashClose.balances(savedDailyCash,day);
    const journal=cashMovementRows(day,true);
    if(!record||record.closes.length){
      modalView('rushMoves','Movimientos de caja',record?'<p class="hint">El día ya está cerrado.</p>'+journal:
        '<p class="hint">Anota el fondo que había antes de recibir aportes. Si era cero, confirma la apertura en $0.</p><button class="primary" data-inventory-open="" data-inventory-mode="opening">Abrir día</button>'+journal);
      return;
    }
    const who=kind==='loan'||kind==='refund',swap=kind==='swap';
    modalView('rushMoves','Movimientos de caja',`<div class="moveTypes">${Object.entries(types).map(([key,label])=>
      `<button class="${kind===key?'primary':'secondary'}" data-move-type="${key}" aria-pressed="${kind===key}">${label}</button>`).join('')}</div>
      ${kind==='refund'?`<div class="fileActions">${people.map((p,i)=>`<button class="secondary" data-debt="${i}">${htmlText(p.name)} · ${money(p.amount)}</button>`).join('')}</div>`:''}
      ${swap?'<p class="hint">Se cambia por el mismo importe. El efectivo total se mantiene.</p>':
        `<label class="field">${who?kind==='loan'?'¿Quién aportó el cambio?':'¿A quién se le devuelve?':'¿Qué compraste?'}
          <input id="moveName" maxlength="80" autocomplete="off" placeholder="${who?'Escribe el nombre':'Ej. Tortillas'}" value="${htmlText(person?.name||'')}"></label>`}
      <label class="field">Importe en pesos<input id="moveAmount" inputmode="decimal" maxlength="12" placeholder="0.00" value="${person?drawerMoneyInput(person.amount):''}"></label>
      <p class="hint">Fondo inicial · ${money(record.openings.at(-1).amount)}. Los movimientos se registran aparte de las ventas.</p>${journal}`,
      `<button class="primary" data-move-save="${kind}" data-move-day="${day}" data-rev="${record.moves?.length||0}">Registrar · ${types[kind]}</button>`);
    $('.checkoutScroll').scrollTop=0;
  }
  async function saveMovement(b){
    const kind=b.dataset.moveSave,label=$('#moveName')?.value.trim()||'',amount=cents($('#moveAmount').value);
    if(kind!=='swap'&&!label){notice(kind==='buy'?'Escribe qué se compró.':'Escribe el nombre de la persona.');$('#moveName').focus();return;}
    if(!Number.isSafeInteger(amount)||amount<=0){notice('Escribe un importe mayor que cero.');$('#moveAmount').focus();return;}
    saving=true;b.disabled=true;
    try{
      savedDailyCash=await Storage.recordMove({day:b.dataset.moveDay,kind,amount,label,revision:Number(b.dataset.rev)});
      modal.close();dialog='';
      if(view==='historial')await history();
      notice(types[kind]+' · '+money(amount)+' registrado',true);
    }catch(e){notice(e.message||'No se pudo registrar.');}
    finally{saving=false;b.disabled=false;refreshDrawer();}
  }
  function click(b){
    const d=b.dataset,k=d.rush;
    if(d.movements!==undefined){movements();return true;}
    if(d.moveType){movements(d.moveType);return true;}
    if(d.debt!==undefined){movements('refund',CashClose.balances(savedDailyCash,today())[Number(d.debt)]);return true;}
    if(d.moveSave){saveMovement(b);return true;}
    if(k==='enter'||k==='leave'){enabled=k==='enter';catalog();return true;}
    if(!enabled||view!=='caja'||(!k&&!d.rushItem&&d.rushPay===undefined))return false;
    if(!sameDay()){catalog();notice('Cambió el día. Revisa la nueva hoja.');return true;}
    if(k==='summary')daySummary();
    else if(k==='choose')choose();
    else if(k==='apply')saveChoices();
    else if(k==='all'||k==='started'){
      for(const input of body.querySelectorAll('[data-show-side]')){
        input.checked=k==='all'||session.inventory.get(input.dataset.showSide)?.opening!=null;
      }
    }else if(k==='paused')modalView('rushPaused','Pedidos en pausa',parkedPanel());
    else if(d.rushItem){
      const id=d.rushItem;
      if(id==='granel'||id==='granelt')bulkDialog(id);
      else if(id==='unoMedio')addChickenPair();
      else change(product(id),1);
    }else if(d.rushPay!==undefined&&d.rushDraft===order.id&&Model.methods[d.rushPay]){
      finish(true,Number(d.total),null,Model.methods[d.rushPay]);
    }
    return true;
  }
  return {active,render,cart,reload,click};
})();
