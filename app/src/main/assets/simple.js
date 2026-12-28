'use strict';
// Únicamente presentación. Los cobros, borradores y folios usan los flujos de Caja.
const Simple=(()=>{
  const menu=document.getElementById('moreMenu');
  const links=document.getElementById('moreShift');
  const dayKey='pf.apertura.omitida';
  function back(){
    if(!menu.open)return false;
    menu.close();
    links.replaceChildren();
    return true;
  }
  menu.addEventListener('cancel',e=>{e.preventDefault();back();});
  menu.addEventListener('click',e=>{
    if(e.target!==menu)return;
    const r=menu.getBoundingClientRect();
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)back();
  });
  function open(){
    if(modal.open||menu.open)return;
    const now=new Date(),day=Model.businessDay(now);
    $('#moreDate').textContent=fullDate(now);
    const opening=CashClose.latestOpening(savedDailyCash,day)||deferredOpening===day;
    links.innerHTML=`<button data-inventory-open="" ${opening?'':'data-inventory-mode="opening"'}>Existencias${opening?'':'<small>Abrir día y registrar fondo</small>'}</button>${Shift.button()}`;
    menu.showModal();
    menu.scrollTop=0;
  }
  function reminder(day){
    if(count()||pausedDrafts.length||lastCheckout||Shift.hasPayment()||pendingFolios.size||deferredOpening===day||
       CashClose.latestOpening(savedDailyCash,day)||CashClose.latestClose(savedDailyCash,day))return '';
    try{if(localStorage.getItem(dayKey)===day)return '';}catch{}
    return `<div class="dayStart"><button class="secondary" data-start-day>Abrir día · Fondo y existencias</button>
      <button class="quiet" data-opening-later>Después</button></div>`;
  }
  function dismiss(){
    deferredOpening=Model.businessDay(new Date());
    try{localStorage.setItem(dayKey,deferredOpening);}catch{}
    $('.dayStart')?.remove();
  }
  // Estas etiquetas solo cambian la presentación. Las ventas y los comprobantes
  // conservan la descripción y el precio del catálogo.
  const sizes={entero:'1',dos:'2',medio:'½',cuarto:'¼',tres:'¾',unoMedio:'1½',
    pc250:'¼',pc500:'½',pc750:'¾',pc1000:'1'};
  function portion(id){
    const size=sizes[id];
    if(!size)return '';
    const unit=id.startsWith('pc')?'kg':id==='dos'||id==='unoMedio'?'pollos':'pollo';
    return `<span class="portion" aria-hidden="true"><b>${size}</b> ${unit}</span>`;
  }
  function toolbar(){
    const n=pausedDrafts.length;
    return `<div class="saleTools"><h1>${checkoutType()==='delivery'?'A domicilio':'Venta en local'}</h1>
      ${n?`<button type="button" data-show-paused>En pausa (${n})</button>`:''}
      <button type="button" data-rush="enter">Hora pico</button></div>`;
  }
  function payments(){
    const delivery=checkoutType()==='delivery';
    return `<div class="salePay">${exactCashButton()}
      <button class="secondary" data-pay ${count()?'':'disabled'}>${delivery?'Revisar domicilio':'Otros pagos y cambio'}</button></div>`;
  }
  function click(b){
    const d=b.dataset;
    if(b.id==='navMore'){open();return true;}
    if(menu.contains(b)){
      back();
      if(b.id==='closeMore')return true;
      if(view!=='caja'&&(d.handoff!==undefined||d.priceSettings!==undefined))catalog();
    }
    if(d.showPaused!==undefined){
      if(!pausedDrafts.length)return true;
      modalView('rushPaused','Pedidos en pausa',parkedPanel());
      $('.swapHint').textContent=count()?'Al retomar, la orden actual queda en pausa.':'Sin folio ni cobro.';
    }else if(d.startDay!==undefined)openInventory(Model.businessDay(new Date()),'opening');
    else if(d.openingLater!==undefined)dismiss();
    else if(d.reviewCart!==undefined){if(count())beginCheckout();}
    else return false;
    return true;
  }
  return {back,click,portion,toolbar,payments,reminder};
})();
