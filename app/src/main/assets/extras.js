'use strict';
// Un único folio y una sola reserva de existencias. El borrador de la nueva
// venta, los datos de cobro previos y las marcas en mano quedan intactos.
const PaidExtras=(()=>{
  let sale,lines,method;
  async function open(t){
    if(!t||saving||!Model.canChargeExtra(t,Model.businessDay(new Date())))return;
    saving=true;
    try{
      const locks=await Storage.readOrderLocks(t);
      if(locks.payment||locks.products)throw new Error('El folio está en un corte guardado.');
      if(modal.open&&dialog==='counterExtras'&&$('[data-extra-save]:enabled')){
        notice('Guarda primero los extras en mano.');return;
      }
      sale=t;lines=new Map();method='Efectivo';
      const choices=Model.products.filter(p=>p.group===2).map(p=>
        `<button class="secondary" data-plus-extra="${p.id}" ${Stock.isOut(p.id)?'disabled':''}>${htmlText(p.name)}
        <small>${Stock.isOut(p.id)?'Agotado':money(p.price)}</small></button>`).join('');
      modalView('paidExtra','Extra · Folio '+folio(t),
        `<div class="extraWrap"><p class="hint">Ya pagado · ${money(t.total)}. Agrega solo lo nuevo.</p>
          <div id="extraPurchase"></div><div class="extraGrid">${choices}</div></div>`,
        `<div class="checkoutMethods" role="group" aria-label="Pago del extra">${Model.methods.map(m=>`<button class="method" data-extra-method="${m}" aria-pressed="${m===method}">${m}</button>`).join('')}</div>
        <div id="extraCash"><label for="extraReceived">Recibido</label><input id="extraReceived" inputmode="decimal" maxlength="12" placeholder="Exacto"></div>
        <div class="extraEnd"><small id="extraBalance" role="status"></small><button class="primary" data-confirm-extra disabled>Cobrar extra</button></div>`);
      refresh();
    }catch(e){notice(e.message||'Revisa el estado del pedido.');}
    finally{saving=false;}
  }
  function additions(){return Array.from(lines,([id,qty])=>({id,qty}));}
  function refresh(){
    $('#extraPurchase').innerHTML=additions().map(({id,qty})=>{
      const p=Model.editProduct(id);
      return `<div class="row"><span>${qty} × ${htmlText(p.name)} · ${money(qty*p.price)}</span>
        <button class="secondary" data-less-extra="${id}" aria-label="Quitar una porción de ${htmlText(p.name)}">−</button></div>`;
    }).join('');
    $('#extraCash').hidden=method!=='Efectivo';
    for(const el of body.querySelectorAll('[data-extra-method]'))el.setAttribute('aria-pressed',String(el.dataset.extraMethod===method));
    amount();
  }
  function amount(){
    const b=$('[data-confirm-extra]'),hint=$('#extraBalance');
    b.disabled=true;b.textContent='Cobrar extra';
    if(!lines.size){hint.textContent='Elige un complemento';return;}
    try{
      const items=additions();
      const {amount}=Model.quoteExtra(sale,items);
      const cash=method==='Efectivo',value=$('#extraReceived').value;
      const received=cash&&value.trim()?cents(value):amount;
      if(!Number.isSafeInteger(received)||received<amount)throw new Error('Faltan fondos para el extra de '+money(amount)+'.');
      hint.textContent=(cash?'Cambio '+money(received-amount):'Confirma el pago recibido')+' · Nuevo total '+money(sale.total+amount);
      b.textContent='Cobrar '+money(amount)+' · '+method;
      b.disabled=false;
      return {kind:'charge-extra',method,amount,received,additions:items};
    }catch(e){hint.textContent=e.message;}
  }
  async function pay(){
    if(saving||dialog!=='paidExtra'||!modal.open)return;
    const action=amount();
    if(!action)return;
    saving=true;
    $('[data-confirm-extra]').disabled=true;
    try{
      const updated=await commitOrderChange(sale,action);
      modal.close();dialog='';
      const p=Model.lastPayment(updated);
      if(view==='caja')catalog();
      else if(view==='pedidos')await orders({keepScroll:true});
      else if(view==='historial')await history();
      else if(view==='mostrador')Mostrador.render();
      notice('Extra '+money(p.amount)+' · #'+folio(updated)+(p.change?' · Cambio '+money(p.change):''),true);
    }catch(e){
      if(modal.open&&dialog==='paidExtra')amount();
      notice(e.message||'Revisa el folio antes de volver a cobrar.');
    }finally{saving=false;}
  }
  function click(b){
    const d=b.dataset;
    if(d.chargeExtra!==undefined){
      if(dialog==='order')open(openedOrder);
      return true;
    }
    if(dialog!=='paidExtra'||!modal.open||d.close!==undefined||d.explain!==undefined)return false;
    if(d.confirmExtra!==undefined){pay();return true;}
    if(d.extraMethod&&Model.methods.includes(d.extraMethod)){
      if(method!==d.extraMethod)$('#extraReceived').value='';
      method=d.extraMethod;
    }else if(d.plusExtra||d.lessExtra){
      const id=d.plusExtra||d.lessExtra,n=(lines.get(id)||0)+(d.plusExtra?1:-1);
      if(n>999) return true;
      if(n>0)lines.set(id,n);else lines.delete(id);
      $('#extraReceived').value='';
      body.querySelector('.checkoutScroll').scrollTop=0;
    }
    refresh();
    return true;
  }
  document.addEventListener('input',e=>{if(dialog==='paidExtra'&&e.target.id==='extraReceived')amount();});
  return {open,click};
})();
