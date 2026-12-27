'use strict';
// El relevo consulta los folios de Caja. Nunca abre, cierra ni mueve efectivo.
const Shift=(()=>{
  const today=()=>Model.businessDay(new Date());
  let day,latest,rows=[];
  const payments=new Map();
  const newer=(a,b)=>!b||a.at>b.at||a.at===b.at&&a.id>b.id;
  function record(t){
    const payment=Model.lastPayment(t),at=Date.parse(payment.time);
    if(Model.reportable(t)&&Number.isFinite(at)&&Model.localDay(payment.time)===day){
      const p={id:t.id,at,total:payment.amount,method:payment.method,change:payment.change,cut:Model.saleDay(t)};
      payments.set(t.id,p);
      if(newer(p,latest)||latest?.id===p.id)latest=p;
    }else if(payments.delete(t.id)&&latest?.id===t.id){
      latest=null;
      for(const p of payments.values())if(newer(p,latest))latest=p;
    }
  }
  function sync(all){
    day=today();latest=null;payments.clear();
    for(const t of all)record(t);
  }
  function track(t){last();record(t);}
  function last(){
    if(day!==today()){day=today();payments.clear();latest=null;}
    return latest;
  }
  const isLatest=t=>!!t&&t.id===last()?.id;
  const button=()=>'<button class="secondary shiftButton" data-handoff>Recibir caja</button>';
  function lastButton(){
    const p=last();
    if(!p||isLatest(lastCheckout?.saved))return '';
    return `<button class="lastPayment" data-paid-folio="${p.id}"><b>Último cobro · #${folio(p)}</b>
      <span>${money(p.total)} · ${p.method} · ${clock(p.at)}${p.change?' · Cambio '+money(p.change):''}</span></button>`;
  }
  function amounts(day,cash){
    const fund=CashClose.latestOpening(savedDailyCash,day);
    const closed=CashClose.latestClose(savedDailyCash,day);
    const net=CashClose.ledger(CashClose.dailyRecord(savedDailyCash,day)?.moves).net;
    return {fund,closed,owed:CashClose.balances(savedDailyCash,day),net,
      expected:(fund?.amount||0)+cash+net-(closed?.withdrawals||0)};
  }
  const delivery=t=>t.delivery?.type==='delivery';
  const filters={all:['Todos',()=>true],due:['Por cobrar',isUnpaidOrder],
    cook:['En cocina',t=>Model.stage(t)==='active'],ready:['Listos',t=>Model.stage(t)==='ready'],
    home:['Domicilios',delivery]};
  function renderList(key){
    const visible=rows.filter(filters[key][1]);
    for(const b of body.querySelectorAll('[data-shift-filter]'))b.setAttribute('aria-pressed',String(b.dataset.shiftFilter===key));
    $('#shiftList').innerHTML=visible.map(t=>{
      const due=isUnpaidOrder(t),waiting=fulfillable(t)&&delivery(t)&&!Model.hasAddress(t.delivery);
      const state=Model.stage(t)==='delivered'?'Entregado':Mostrador.status(t);
      const inHand=t.items.reduce((n,p)=>n+Model.inHand(p),0);
      const where=delivery(t)?'Domicilio'+(t.delivery.colonia?' · '+htmlText(t.delivery.colonia):''):'Mostrador';
      return `<button class="ticket" data-recent-id="${t.id}"><span><b>#${folio(t)} · ${where}</b>
        <small>${t.day!==today()?htmlText(t.day)+' · ':''}${clock(t.time)} · ${state}${waiting?' · Falta dirección':''}</small>
        <small>${orderSummary(t)}${inHand?' · En mano × '+inHand:''}</small></span>
        <span class="${due?'dueNow':'settled'}">${due?'Por cobrar':'Pagado'}<b>${money(t.total)}</b></span></button>`;
    }).join('')||'<p class="empty">Sin pendientes en este grupo.</p>';
  }
  async function open(){
    if(view!=='caja'||modal.open||saving)return;
    saving=true;
    try{
      const all=await Storage.activity(),day=today();
      sync(all);
      rows=all.filter(t=>!t.notebook&&requiresOrderAttention(t)).sort((a,b)=>Date.parse(a.time)-Date.parse(b.time)||a.id-b.id);
      const cash=all.reduce((n,t)=>n+(Model.reportable(t)&&Model.saleDay(t)===day?Model.paidBy(t,'Efectivo'):0),0);
      const {fund,expected,owed,closed,net}=amounts(day,cash);
      const due=rows.filter(isUnpaidOrder).reduce((n,t)=>n+t.total,0);
      const drafts=[order,...pausedDrafts.map(p=>p.draft)].filter(d=>d.items.length);
      const p=last();
      const info=`<section class="shiftTotals">
          <div>${closed?'Día cerrado':fund?'Efectivo esperado':'Sin apertura'}<b>${fund?money(expected):'—'}</b></div>
          <div>Por cobrar<b>${money(due)}</b></div></section>
        <details class="shiftInfo"><summary>Fondo, ventas y aportes</summary>
          Fondo de la tienda · ${fund?money(fund.amount):'Sin registrar'}<br>Ventas en efectivo · ${money(cash)}
          <br>Movimientos netos · ${money(net)}${closed?.withdrawals?'<br>Otros retiros · '+money(closed.withdrawals):''}
          ${owed.map(o=>'<br>Por devolver a '+htmlText(o.name)+' · '+money(o.amount)).join('')}
          <small>El efectivo esperado incluye los movimientos del día. No vuelvas a sumarlos.</small></details>
        ${p?`<button class="lastPayment" data-recent-id="${p.id}"><b>Último cobro · #${folio(p)} · ${money(p.total)}</b>
          <span>${p.method} · ${clock(p.at)}${p.change?' · Cambio '+money(p.change):''}${p.cut!==day?' · Corte '+htmlText(p.cut):''}</span></button>`:'<p class="hint">Sin cobros registrados hoy.</p>'}
        ${drafts.length?`<div class="shiftDraft"><b>Sin folio · ${drafts.length}</b>${drafts.map(d=>'<small>'+(d===order?'En captura':'En pausa')+' · '+orderSummary(d)+'</small>').join('')}</div>`:''}
        <p class="hint">Cada folio aparece una vez. Puede faltar prepararlo y también cobrarlo.</p>
        <div class="shiftFilters">${Object.entries(filters).map(([id,[name,match]])=>
          `<button class="secondary" data-shift-filter="${id}">${name} · ${rows.filter(match).length}</button>`).join('')}</div>
        <div id="shiftList" aria-live="polite"></div>`;
      modalView('handoff','Recibir caja',info,'<button class="primary" data-close>Continuar en caja</button>');
      renderList('all');
    }catch{notice('No se pudo leer el relevo. Revisa Pedidos e Historial.');}
    finally{saving=false;}
  }
  function click(b){
    if(b.hasAttribute('data-handoff'))open();
    else if(b.dataset.shiftFilter&&dialog==='handoff')renderList(b.dataset.shiftFilter);
    else if(b.dataset.paidFolio&&view==='caja'&&!modal.open){
      const id=Number(b.dataset.paidFolio);
      Storage.getOrder(id).then(t=>{
        if(t&&view==='caja'&&!modal.open&&!$('#learn').open)orderDetail(t);
      }).catch(()=>notice('Consulta el folio en Historial.'));
    }else return false;
    return true;
  }
  return {button,amounts,track,sync,isLatest,lastButton,hasPayment:()=>!!last(),click};
})();
