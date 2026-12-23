'use strict';

const CashClose=((inventory)=>{
  const fmt=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Merida',year:'numeric',month:'2-digit',day:'2-digit',hourCycle:'h23',hour:'2-digit',minute:'2-digit'});
  const validDay=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+'T00:00:00Z'))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
  const validTime=s=>typeof s==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(s);
  const validRange=r=>r&&validDay(r.day)&&validTime(r.start)&&validTime(r.end)&&r.start<=r.end;
  const unsigned=n=>Number.isSafeInteger(n)&&n>=0;
  function local(instant){
    const d=instant instanceof Date?instant:new Date(instant);
    if(!Number.isFinite(d.getTime()))return null;
    const parts=Object.fromEntries(fmt.formatToParts(d).map(({type,value})=>[type,value]));
    return {day:[parts.year,parts.month,parts.day].join('-'),time:parts.hour+':'+parts.minute};
  }
  function canClose(range,now=new Date()){
    const when=local(now);
    return validRange(range)&&!!when&&(range.day<when.day||range.day===when.day&&range.end<=when.time);
  }
  function inRange(sales,range){
    if(!validRange(range))return [];
    return sales.filter(s=>{
      if(s.notebook)return s.day===range.day&&range.start==='00:00'&&range.end==='23:59';
      const at=local(s.paidAt||s.time);
      if(!at||(s.paidDay||at.day)!==range.day)return false;
      // Un día corregido no implica conocer la hora física del cobro.
      return at.day===range.day?at.time>=range.start&&at.time<=range.end
        :range.start==='00:00'&&range.end==='23:59';
    });
  }
  const same=(a,b)=>a.day===b.day&&a.start===b.start&&a.end===b.end;
  const overlaps=(a,b)=>a.day===b.day&&a.start<=b.end&&b.start<=a.end;
  const latest=(saved,range)=>saved.reduce((last,row)=>same(row,range)&&(!last||last.revision<row.revision)?row:last,null);
  function validRecord(r){
    return validRange(r)&&typeof r.savedAt==='string'&&r.savedAt.length<=40&&canClose(r,r.savedAt)&&
      [r.cashSales,r.gross,r.delivery,r.orders,r.opening,r.withdrawals,r.counted,r.expected].every(unsigned)&&
      r.cashSales<=r.gross&&r.delivery<=r.gross&&
      Number.isSafeInteger(r.cashSales+r.opening)&&r.expected===r.cashSales+r.opening-r.withdrawals&&
      r.difference===r.counted-r.expected&&Number.isSafeInteger(r.revision)&&r.revision>0&&
      typeof r.reason==='string'&&r.reason.trim()===r.reason&&r.reason.length<=200&&
      (r.revision===1?r.reason==='':r.reason.length>0);
  }
  function validateStored(value){
    if(!Array.isArray(value)||value.length>100000)return false;
    const days=new Map();
    for(const r of value){
      if(!validRecord(r))return false;
      let ranges=days.get(r.day);
      if(!ranges){ranges=[];days.set(r.day,ranges);}
      const old=ranges.find(x=>same(x,r));
      if(old){
        if(r.revision!==old.revision+1)return false;
        old.revision=r.revision;
      }else{
        if(r.revision!==1||ranges.some(x=>overlaps(x,r)))return false;
        ranges.push({day:r.day,start:r.start,end:r.end,revision:1});
      }
    }
    return true;
  }
  function append(saved,fields,now=new Date()){
    if(!Array.isArray(saved))throw new Error('No se pudo leer el historial de cortes.');
    if(!canClose(fields,now))throw new Error('Elige un turno válido que no termine en el futuro.');
    const previous=latest(saved,fields);
    if(saved.some(x=>overlaps(x,fields)&&!same(x,fields)))throw new Error('El horario coincide con otro corte guardado. Ajusta el rango.');
    const reason=previous?String(fields.reason||'').trim():'';
    if(previous&&!reason)throw new Error('Indica por qué corriges el corte.');
    const picked=Object.fromEntries(['day','start','end','cashSales','gross','delivery','orders','opening','withdrawals','counted','expected','difference'].map(key=>[key,fields[key]]));
    const row={...picked,savedAt:now.toISOString(),revision:previous?previous.revision+1:1,reason};
    if(!validRecord(row))throw new Error('Revisa los importes del corte.');
    return [...saved,row];
  }
  const dailyRecord=(daily,day)=>daily.find(r=>r.day===day);
  const latestOpening=(daily,day)=>dailyRecord(daily,day)?.openings.at(-1)??null;
  const latestClose=(daily,day)=>dailyRecord(daily,day)?.closes.at(-1)??null;
  function suggestOpening(daily,day,legacy=[]){
    const prior=daily.reduce((last,r)=>r.day<day&&(!last||r.day>last.day)?r:last,null);
    const old=legacy.reduce((last,r)=>r.day<day&&r.start==='00:00'&&r.end==='23:59'&&
      (!last||r.day>last.day||r.day===last.day&&r.revision>last.revision)?r:last,null);
    return prior&&(!old||prior.day>=old.day)?{day:prior.day,amount:prior.openings.at(-1).amount}
      :old?{day:old.day,amount:old.opening}:null;
  }
  const dailyDate=(day,instant)=>validDay(day)&&typeof instant==='string'&&instant.length<=40&&!!local(instant)&&day<=local(instant).day;
  function validDailyVersion(r,index,day){
    return r&&typeof r==='object'&&r.revision===index+1&&dailyDate(day,r.savedAt)&&
      typeof r.reason==='string'&&r.reason.trim()===r.reason&&r.reason.length<=200&&
      (index===0?r.reason==='':r.reason.length>0);
  }
  // El desglose no existía en los cierres anteriores; no se reconstruye
  // desde ventas que pueden haberse corregido después de guardar el corte.
  function validDeliverySnapshot(r){
    if(r.notebookFees!==undefined&&(!unsigned(r.notebookFees)||r.notebookFees+r.delivery>r.gross))return false;
    if(r.deliveryCount===undefined&&r.deliveryGross===undefined)return true;
    return unsigned(r.deliveryCount)&&unsigned(r.deliveryGross)&&
      r.deliveryCount<=r.orders&&r.deliveryGross>=r.delivery&&r.deliveryGross<=r.gross&&
      (r.deliveryCount>0||r.deliveryGross===0);
  }
  // Un aporte queda a nombre de quien lo dejó. El saldo atraviesa los cortes,
  // pero el efectivo de cada día parte exclusivamente del fondo contado ese día.
  const clean=s=>typeof s==='string'?s.trim().replace(/\s+/g,' '):'';
  const personKey=s=>clean(s).normalize('NFC').toLocaleLowerCase('es-MX');
  const delta=m=>m.kind==='loan'?m.amount:m.kind==='swap'?0:-m.amount;
  function ledger(moves=[]){
    const result={inflow:0,outflow:0,net:0,count:moves.length};
    for(const m of moves){
      const n=delta(m);
      result.net+=n;
      if(n>0)result.inflow+=n;
      else result.outflow-=n;
    }
    return result;
  }
  function balances(daily,day){
    const people=new Map();
    for(const row of daily.filter(r=>r.day<=day&&r.moves?.length).sort((a,b)=>a.day.localeCompare(b.day))){
      for(const m of row.moves){
        if(m.kind!=='loan'&&m.kind!=='refund')continue;
        const key=personKey(m.label),prior=people.get(key);
        const amount=(prior?.amount||0)+delta(m);
        if(!unsigned(amount))throw new Error('La devolución supera el saldo pendiente de '+m.label+'.');
        if(amount)people.set(key,{name:prior?.name||m.label,amount});
        else people.delete(key);
      }
    }
    return [...people.values()];
  }
  function validMove(m,day){
    return !!m&&['loan','refund','buy','swap'].includes(m.kind)&&unsigned(m.amount)&&m.amount>0&&
      m.amount<=99999999999&&m.label===clean(m.label)&&m.label.length<=80&&
      (m.kind==='swap'?m.label==='':!!m.label)&&dailyDate(day,m.savedAt)&&local(m.savedAt).day===day;
  }
  function appendMove(daily,{day,kind,amount,label,revision},cashSales,now=new Date()){
    const record=dailyRecord(daily,day),opening=latestOpening(daily,day);
    if(!opening)throw new Error('Registra primero el fondo de apertura.');
    if(record.closes.length)throw new Error('La caja de hoy ya tiene un cierre guardado.');
    const rows=record.moves||[];
    if(revision!==rows.length)throw new Error('Hubo otro movimiento. Vuelve a abrir Movimientos.');
    const move={kind,amount,label:kind==='swap'?'':clean(label),savedAt:now.toISOString()};
    if(!validMove(move,day))throw new Error('Revisa la fecha, el importe y el nombre o concepto.');
    const moves=[...rows,move];
    const next=daily.map(r=>r===record?{...r,moves}:r);
    balances(next,day);
    const available=opening.amount+cashSales+ledger(rows).net;
    if(!unsigned(cashSales)||!unsigned(available+delta(move))||kind==='swap'&&amount>available)
      throw new Error('No hay suficiente efectivo en caja para ese movimiento.');
    if(!validateDaily(next))throw new Error('No se puede registrar el movimiento. Revisa la fecha y la hora.');
    return next;
  }
  function validDailyClose(r,index,day,openings,moves=[]){
    if(!validDailyVersion(r,index,day)||![r.cashSales,r.gross,r.delivery,r.orders,r.opening,r.withdrawals,r.counted,r.expected].every(unsigned)||
      !Number.isSafeInteger(r.openingRevision)||r.openingRevision<1||!validDeliverySnapshot(r)||
      (r.inventory!==undefined&&!inventory.validateSnapshot(r.inventory,day)))return false;
    const opening=openings[r.openingRevision-1],net=ledger(moves).net;
    if((moves.length||r.moveCount!==undefined||r.moveNet!==undefined)&&
      (r.moveCount!==moves.length||r.moveNet!==net))return false;
    return !!opening&&opening.amount===r.opening&&Date.parse(opening.savedAt)<=Date.parse(r.savedAt)&&
      (!moves.length||Date.parse(moves.at(-1).savedAt)<=Date.parse(r.savedAt))&&
      r.cashSales<=r.gross&&r.delivery<=r.gross&&Number.isSafeInteger(r.cashSales+r.opening)&&
      r.expected===r.cashSales+r.opening+net-r.withdrawals&&r.difference===r.counted-r.expected;
  }
  const chronological=(row,index,list)=>!index||Date.parse(row.savedAt)>=Date.parse(list[index-1].savedAt);
  function validateDaily(value){
    if(!Array.isArray(value)||value.length>100000)return false;
    const days=new Set();
    for(const r of value){
      if(!r||!validDay(r.day)||days.has(r.day)||!Array.isArray(r.openings)||!r.openings.length||!Array.isArray(r.closes)||
        !r.openings.every((q,i,a)=>validDailyVersion(q,i,r.day)&&unsigned(q.amount)&&chronological(q,i,a))||
        (r.moves!==undefined&&(!Array.isArray(r.moves)||r.moves.length>10000||
          !r.moves.every((m,i,a)=>validMove(m,r.day)&&chronological(m,i,a))))||
        !r.closes.every((q,i,a)=>validDailyClose(q,i,r.day,r.openings,r.moves)&&chronological(q,i,a)&&
          (!i||q.openingRevision>=a[i-1].openingRevision))) return false;
      days.add(r.day);
    }
    try{balances(value,'9999-12-31');}catch{return false;}
    return true;
  }
  function appendOpening(daily,fields,now=new Date()){
    const {day,amount}=fields,savedAt=now.toISOString();
    if(!dailyDate(day,savedAt))throw new Error('No puedes registrar una apertura futura.');
    if(!unsigned(amount))throw new Error('Escribe un fondo inicial válido.');
    if(amount===0&&fields.zeroConfirmed!==true)throw new Error('Confirma que abres sin fondo.');
    const cur=dailyRecord(daily,day),prior=cur?.openings??[];
    const reason=prior.length?String(fields.reason||'').trim():'';
    if(prior.length&&!reason)throw new Error('Indica por qué corriges la apertura.');
    if(prior.at(-1)?.amount===amount)throw new Error('El fondo ya está registrado con ese importe.');
    const row={amount,savedAt,revision:prior.length+1,reason};
    if(!validDailyVersion(row,prior.length,day)||prior.length&&Date.parse(savedAt)<Date.parse(prior.at(-1).savedAt))
      throw new Error('Revisa la hora del dispositivo y el motivo de corrección.');
    const changed={...cur,day,openings:[...prior,row],closes:cur?.closes??[]};
    return cur?daily.map(r=>r===cur?changed:r):[...daily,changed];
  }
  function appendDailyClose(daily,fields,now=new Date()){
    const {day}=fields,savedAt=now.toISOString();
    if(!dailyDate(day,savedAt))throw new Error('No puedes cerrar una fecha futura.');
    const cur=dailyRecord(daily,day),opening=cur?.openings.at(-1);
    if(!opening)throw new Error('Registra el fondo de apertura antes de cerrar la caja.');
    const reason=cur.closes.length?String(fields.reason||'').trim():'';
    if(cur.closes.length&&!reason)throw new Error('Indica por qué corriges el cierre.');
    if(fields.opening!==opening.amount||fields.openingRevision!==opening.revision)
      throw new Error('El fondo de apertura cambió. Revísalo antes de guardar.');
    const amounts=Object.fromEntries(['cashSales','gross','delivery','orders','opening','openingRevision','withdrawals','counted','expected','difference'].map(k=>[k,fields[k]]));
    if(fields.deliveryCount!==undefined||fields.deliveryGross!==undefined){
      amounts.deliveryCount=fields.deliveryCount;
      amounts.deliveryGross=fields.deliveryGross;
    }
    if(fields.notebookFees)amounts.notebookFees=fields.notebookFees;
    if(fields.inventory!==undefined)amounts.inventory=fields.inventory;
    if(cur.moves?.length||fields.moveCount!==undefined){
      if(fields.moveCount!==(cur.moves?.length||0)||fields.moveNet!==ledger(cur.moves).net)
        throw new Error('Los movimientos cambiaron. Reabre el corte y revisa la caja.');
      amounts.moveCount=fields.moveCount;amounts.moveNet=fields.moveNet;
    }
    const row={...amounts,savedAt,revision:cur.closes.length+1,reason};
    if(!validDailyClose(row,cur.closes.length,day,cur.openings,cur.moves)||
      cur.closes.length&&Date.parse(savedAt)<Date.parse(cur.closes.at(-1).savedAt))throw new Error('Revisa los importes y la fecha del cierre.');
    return daily.map(r=>r===cur?{...r,closes:[...cur.closes,row]}:r);
  }
  return {local,validRange,canClose,inRange,same,overlaps,latest,validateStored,append,balances,ledger,delta,appendMove,
    dailyRecord,latestOpening,latestClose,suggestOpening,validateDaily,appendOpening,appendDailyClose};
})(typeof module==='undefined'?DailyInventory:require('./inventory.js'));

if(typeof module!=='undefined')module.exports=CashClose;

const drawerDays=new Map();
const drawerKeys=['opening','withdrawals','counted','reason'];
let savedCashCloses=[], savedDailyCash=[], drawerSales=[];
async function loadCashCloses(){
  const [saved,daily]=await Promise.all([Storage.getSetting('cashCloses'),Storage.getSetting('cashDaily')]);
  if(saved!=null&&!CashClose.validateStored(saved)||daily!=null&&!CashClose.validateDaily(daily))
    throw new Error('No se pudo leer el historial de caja.');
  savedCashCloses=saved??[];
  savedDailyCash=daily??[];
  drawerDays.clear();
}
const deliveryCountLabel=n=>`${n} ${n===1?'pedido cobrado':'pedidos cobrados'}`;
function cutTotals(report){
  return `<div class="cutBreakdown">
    <div class="cutDomicile"><span>Total de folios a domicilio (incluye envío)</span><b data-cut="delivery-gross">${money(report.deliveries.gross)}</b><small data-cut="delivery-count">${deliveryCountLabel(report.deliveries.count)}</small></div>
    <div><span>Solo tarifas de envío · para el repartidor</span><b data-cut="delivery">${money(report.deliveries.total+(report.notebookFees||0))}</b></div>
    <div><span>Venta de productos</span><b data-cut="products">${money(report.total-report.deliveries.total-(report.notebookFees||0))}</b></div>
  </div>`;
}
const drawerMoneyInput=n=>(n/100).toFixed(2);
function cashMovementRows(day,expanded=false){
  const moves=CashClose.dailyRecord(savedDailyCash,day)?.moves??[];
  const {net}=CashClose.ledger(moves);
  const people=CashClose.balances(savedDailyCash,day);
  if(!moves.length&&!people.length)return '';
  const labels={loan:'Aporte',refund:'Devolución',buy:'Compra',swap:'Cambio de billete'};
  return `<details class="panel movementLog" ${expanded?'open':''}><summary>Movimientos · ${moves.length} · Neto ${money(net)}</summary>
    ${moves.map(m=>`<div class="row"><div>${labels[m.kind]} · ${m.kind==='swap'?money(m.amount):htmlText(m.label)}<small>${clock(m.savedAt)}</small></div><b>${CashClose.delta(m)>0?'+':''}${money(CashClose.delta(m))}</b></div>`).join('')}
    ${people.map(p=>`<div class="row"><span>Por devolver a ${htmlText(p.name)}</span><b>${money(p.amount)}</b></div>`).join('')}
  </details>`;
}
function drawerPanel(report,sales=[],review=""){
  drawerSales=sales;
  const day=selectedDay, now=CashClose.local(new Date());
  const opening=CashClose.latestOpening(savedDailyCash,day), lastClose=CashClose.latestClose(savedDailyCash,day);
  const suggested=!opening?CashClose.suggestOpening(savedDailyCash,day,savedCashCloses):null;
  const values=drawerDays.get(day)||{
    opening:opening?drawerMoneyInput(opening.amount):'',
    withdrawals:lastClose?drawerMoneyInput(lastClose.withdrawals):'',
    counted:lastClose?drawerMoneyInput(lastClose.counted):'',reason:''
  };
  const cash=report.payments.Efectivo||0;
  const versions=CashClose.dailyRecord(savedDailyCash,day);
  const legacyCount=savedCashCloses.filter(r=>r.day===day).length;
  const input=(key,label,placeholder,readonly=false)=>`<label class="field">${label}<input data-drawer-field="${key}" inputmode="decimal" maxlength="12" placeholder="${placeholder}" value="${htmlText(values[key]||'')}" ${readonly?'readonly':''}></label>`;
  const openingActions=day>now.day?'' : opening
    ? `<button class="secondary" data-cash-close="open-edit">Corregir fondo</button>`
    : `<button class="secondary" data-cash-close="open">Registrar apertura</button>
       <button class="secondary" data-cash-close="zero">Abrir sin fondo ($0)</button>
       ${suggested?`<button class="quiet" data-cash-close="use-suggested" data-amount="${suggested.amount}">Usar último fondo como sugerencia · ${money(suggested.amount)}</button>`:''}`;
  return `<section class="panel cashDrawer" data-drawer-day="${day}">
      <h2>Apertura y cierre de caja</h2>
      <p class="hint">Horario habitual: 8:00 a. m. a 4:00 p. m., hora de Mérida. El corte cuenta todos los pagos de la fecha, incluso fuera de ese horario.</p>
      <p class="hint" id="drawerOpeningState">${opening?`Fondo registrado: ${money(opening.amount)} · ${htmlText(fmtDate(new Date(opening.savedAt),{hour:'numeric',minute:'2-digit'}))}.`:'Apertura sin registrar. El cuadre mostrado es provisional.'}</p>
      <div class="drawerInputs">${input('opening','Fondo inicial','Por confirmar',!!opening)}</div>
      <div class="fileActions">${openingActions}</div>
      <div class="row"><span>Ventas cobradas en efectivo</span><b id="drawerCashSales">${money(cash)}</b></div>
      <p class="hint">No incluye tarjeta ni transferencia. Si ya entregaste efectivo al repartidor, anótalo en retiros. No repitas devoluciones de ventas anuladas que ya quedaron fuera del corte.</p>
      ${cashMovementRows(day)}
      ${day===now.day&&opening&&!lastClose?'<button class="secondary" data-movements>Registrar movimiento</button>':''}
      <p class="hint">Las compras y devoluciones ya registradas se descuentan una sola vez. Anota únicamente otros retiros.</p>
      <div class="drawerInputs">${input('withdrawals','Otros retiros de efectivo (opcional)','0.00')}${input('counted','Efectivo contado','Por contar')}</div>
      <div class="row"><span>Efectivo esperado</span><b id="drawerExpected">${money(cash)}</b></div>
      <p class="hint" id="drawerResult" role="status">Captura el efectivo contado para ver la diferencia.</p>
      ${review}
      <label class="field" id="drawerReasonField" hidden>Motivo de la corrección<input data-drawer-field="reason" maxlength="200" value="${htmlText(values.reason||'')}"></label>
      <p class="hint" id="drawerCloseHint" role="status"></p>
      <div class="fileActions"><button class="primary" data-cash-close="save" disabled>Guardar cierre del día</button>
        <button class="secondary" data-cash-close="history">Cortes guardados · ${(versions?.closes.length??0)+legacyCount}</button></div>
      <small>Los cortes guardados conservan el cuadre de ese momento. No modifican las ventas ni el Excel.</small>
    </section>`;
}
function drawerFields(panel){
  return Object.fromEntries(drawerKeys.map(key=>[key,panel.querySelector('[data-drawer-field="'+key+'"]').value]));
}
function drawerValues(day,values,sales,openingRecord){
  const subset=CashClose.inRange(sales,{day,start:'00:00',end:'23:59'}),report=Model.summarize(subset);
  const cashSales=report.payments.Efectivo||0;
  const parse=(key,empty)=>values[key].trim()?cents(values[key]):empty;
  const opening=openingRecord?.amount??parse('opening',0),withdrawals=parse('withdrawals',0),counted=parse('counted',null);
  const ledger=CashClose.ledger(CashClose.dailyRecord(savedDailyCash,day)?.moves);
  const cut=Reports.cashCut(cashSales,opening+ledger.inflow,withdrawals+ledger.outflow,counted);
  return {cashSales,moveCount:ledger.count,moveNet:ledger.net,gross:report.total,delivery:report.deliveries.total,
    deliveryCount:report.deliveries.count,deliveryGross:report.deliveries.gross,
    notebookFees:report.notebookFees||0,orders:subset.filter(t=>!t.notebook).length,opening,withdrawals,counted,cut};
}
function refreshDrawer(){
  const panel=$('[data-drawer-day]');
  if(!panel)return;
  const values=drawerFields(panel),day=panel.dataset.drawerDay;
  const opening=CashClose.latestOpening(savedDailyCash,day),old=CashClose.latestClose(savedDailyCash,day);
  drawerDays.set(day,values);
  const snapshot=drawerValues(day,values,drawerSales,opening),cut=snapshot.cut;
  const future=day>CashClose.local(new Date()).day;
  $('#drawerCashSales').textContent=money(snapshot.cashSales);
  $('#drawerExpected').textContent=cut?money(cut.expected):'—';
  $('#drawerResult').textContent=!cut?'Revisa los importes. Los retiros no pueden superar el efectivo disponible.'
    :cut.difference===null?'Captura el efectivo contado para ver la diferencia.'
    :cut.difference===0?'Cuadra: sin diferencia.'
    :cut.difference<0?'Faltan '+money(-cut.difference)+'.':'Sobran '+money(cut.difference)+'.';
  const field=$('#drawerReasonField');field.hidden=!old;field.style.display=old?'':'none';
  const button=panel.querySelector('[data-cash-close="save"]');
  button.textContent=old?'Guardar corrección':'Guardar cierre del día';
  button.disabled=future||!opening||!cut||cut.difference===null||!!(old&&!values.reason.trim());
  $('#drawerCloseHint').textContent=future?'No puedes guardar un cierre de una fecha futura.'
    :!opening?'Confirma la apertura antes de guardar el cierre, incluso si es de $0.'
    :old&&opening.revision!==old.openingRevision?'Cambió el fondo desde el último cierre. Guarda una corrección con motivo para que el cierre use la nueva apertura.'
    :old&&(old.gross!==snapshot.gross||old.orders!==snapshot.orders||old.cashSales!==snapshot.cashSales)?'Los cobros de esta fecha cambiaron desde el cierre guardado. Revisa el efectivo contado y guarda una corrección con motivo si corresponde.'
    :old?'Se guardará una nueva versión. El cierre anterior se conserva.':'';
}
function drawerDetails(r,label,expanded=false,canEdit=false){
  return `<details class="panel" ${expanded?'open':''}>
    <summary>${label} · Versión ${r.revision}</summary>
    <p class="hint">Guardado: ${htmlText(fmtDate(new Date(r.savedAt),{dateStyle:'medium',timeStyle:'short'}))}</p>
    ${r.reason?'<p><b>Motivo:</b> '+htmlText(r.reason)+'</p>':''}
    <div class="row"><span>Total cobrado</span><b>${money(r.gross)}</b></div>
    ${r.deliveryGross===undefined?'':`<div class="row"><span>Total de folios a domicilio (incluye envío)<small>${deliveryCountLabel(r.deliveryCount)}</small></span><b data-saved-delivery-gross>${money(r.deliveryGross)}</b></div>`}
    <div class="row"><span>Solo tarifas de envío · para el repartidor</span><b>${money(r.delivery+(r.notebookFees||0))}</b></div>
    <div class="row"><span>Venta de productos</span><b>${money(r.gross-r.delivery-(r.notebookFees||0))}</b></div>
    <div class="row"><span>Cobros en efectivo</span><b>${money(r.cashSales)}</b></div>
    <div class="row"><span>Fondo inicial</span><b>${money(r.opening)}</b></div>
    ${r.moveCount?`<div class="row"><span>Movimientos · ${r.moveCount}</span><b>${money(r.moveNet)}</b></div>`:''}
    <div class="row"><span>Retiros</span><b>${money(r.withdrawals)}</b></div>
    <div class="row"><span>Efectivo esperado</span><b>${money(r.expected)}</b></div>
    <div class="row"><span>Efectivo contado</span><b>${money(r.counted)}</b></div>
    <div class="row"><span>Diferencia</span><b>${r.difference===0?'Sin diferencia':(r.difference<0?'Faltan ':'Sobran ')+money(Math.abs(r.difference))}</b></div>
    ${r.inventory?`<details class="invReview"><summary>Existencias al guardar el cierre</summary>${invRowsMarkup(r.inventory.rows)}</details>`:''}
    ${canEdit?'<button class="secondary" data-cash-close="edit">Corregir este cierre</button>':''}
  </details>`;
}
function cashCloseHistory(){
  const day=selectedDay,daily=CashClose.dailyRecord(savedDailyCash,day),closes=daily?.closes??[];
  const old=savedCashCloses.filter(r=>r.day===day).slice().sort((a,b)=>b.start.localeCompare(a.start)||b.revision-a.revision);
  modalView('cashCloses','Cortes guardados',
    `<p class="hint">${htmlText(day)} · Hora de Mérida. Los importes muestran lo que quedó guardado.</p>`+
    (closes.length?[...closes].reverse().map((r,i)=>drawerDetails(r,'Cierre del día',i===0,i===0)).join('')
      :'<p class="empty">Aún no hay cierre diario guardado para esta fecha.</p>')+
    cashMovementRows(day)+(daily?`<details class="panel"><summary>Historial del fondo de apertura</summary>
      ${[...daily.openings].reverse().map(r=>`<div class="row"><div><b>Apertura · Versión ${r.revision}</b><small>${htmlText(fmtDate(new Date(r.savedAt),{dateStyle:'medium',timeStyle:'short'}))}</small>${r.reason?'<small>Motivo: '+htmlText(r.reason)+'</small>':''}</div><b>${money(r.amount)}</b></div>`).join('')}</details>`:'')+
    (old.length?'<h3>Cortes por turno anteriores (solo lectura)</h3><p class="hint">Se conservan tal como estaban. No se convierten ni recalculan con el cierre diario.</p>'+
      old.map(r=>drawerDetails(r,r.start+' a '+r.end)).join(''):''));
}
function openingDialog(action,panel){
  const day=panel.dataset.drawerDay,existing=CashClose.latestOpening(savedDailyCash,day),zero=action==='zero';
  const value=zero?'0':existing?drawerMoneyInput(existing.amount):drawerFields(panel).opening;
  modalView('cashOpening',zero?'Confirmar apertura sin fondo':existing?'Corregir fondo de apertura':'Confirmar fondo de apertura',
    `<p class="hint">${htmlText(day)} · ${zero?'Confirma que el efectivo de apertura es $0.':'Confirma cuánto efectivo había en la caja al abrir.'}</p>
    <label class="field">Fondo de apertura<input id="drawerOpeningAmount" inputmode="decimal" maxlength="12" value="${htmlText(value)}" ${zero?'readonly':''}></label>
    ${existing?'<p class="hint">Se conserva la apertura anterior y, si ya hubo cierre, quedará intacto hasta que guardes un cierre corregido.</p><label class="field">Motivo obligatorio<input id="drawerOpeningReason" maxlength="200"></label>':''}
    <div class="fileActions"><button class="primary" data-cash-close="open-confirm" data-opening-day="${day}" data-zero-confirmed="${zero?'yes':'no'}">${zero?'Confirmar fondo de $0':existing?'Guardar corrección de apertura':'Confirmar apertura'}</button></div>`);
}
async function saveOpening(button){
  const day=button.dataset.openingDay,amount=cents($('#drawerOpeningAmount').value),reason=$('#drawerOpeningReason')?.value||'';
  const zeroConfirmed=button.dataset.zeroConfirmed==='yes';
  if(!Number.isSafeInteger(amount)||amount<0){notice('Escribe un fondo inicial válido.');return;}
  if(amount===0&&!zeroConfirmed){
    $('#drawerOpeningAmount').readOnly=true;
    button.dataset.zeroConfirmed='yes';button.textContent='Confirmar fondo de $0';
    notice('Vuelve a tocar para confirmar que no había fondo.');return;
  }
  const prev=CashClose.latestOpening(savedDailyCash,day)?.revision??0;
  saving=true;button.disabled=true;
  try{
    savedDailyCash=await Storage.updateSetting('cashDaily',stored=>{
      const current=stored??[];
      if((CashClose.latestOpening(current,day)?.revision??0)!==prev)throw new Error('La apertura cambió. Vuelve a abrir Historial.');
      return CashClose.appendOpening(current,{day,amount,reason,zeroConfirmed});
    });
    const values=drawerDays.get(day)||{};
    drawerDays.set(day,{...values,opening:drawerMoneyInput(amount)});
    modal.close();dialog='';
    await history();
    notice('Fondo de apertura guardado.');
  }catch(e){notice(e.message||'No se pudo guardar la apertura.');}
  finally{saving=false;button.disabled=false;refreshDrawer();}
}
async function saveDrawer(button){
  const panel=button.closest('[data-drawer-day]');
  if(!panel||button.disabled)return;
  const values=drawerFields(panel),day=panel.dataset.drawerDay;
  const opening=CashClose.latestOpening(savedDailyCash,day);
  if(!opening)return;
  const previous=drawerValues(day,values,drawerSales,opening);
  if(!previous.cut||previous.cut.difference===null)return;
  saving=true;button.disabled=true;
  try{
    const [orders,inventory]=await Promise.all([Storage.activity(),readInventory()]);
    const sales=orders.filter(Model.reportable);
    const next=drawerValues(day,values,sales,opening);
    if(['cashSales','gross','delivery','deliveryCount','deliveryGross','notebookFees','orders'].some(k=>next[k]!==previous[k])){
      drawerSales=sales;notice('Cambiaron las ventas de este día. Revisa los importes antes de guardar.');return;
    }
    const {cut,...amounts}=next;
    const seen=CashClose.latestClose(savedDailyCash,day)?.revision??0;
    savedDailyCash=await Storage.updateSetting('cashDaily',stored=>{
      const current=stored??[];
      if((CashClose.latestClose(current,day)?.revision??0)!==seen)throw new Error('El cierre cambió. Vuelve a abrir Historial.');
      return CashClose.appendDailyClose(current,{day,...amounts,...cut,inventory:inventorySnapshot(inventory,orders,day),openingRevision:opening.revision,reason:values.reason});
    });
    values.reason='';drawerDays.set(day,values);
    await history();
    if(view==='historial'&&selectedDay===day)cashCloseHistory();
  }catch(e){notice(e.message||'No se pudo guardar el cierre.');}
  finally{saving=false;refreshDrawer();}
}
function handleCashClose(button){
  const action=button.dataset.cashClose;
  if(!action)return false;
  const panel=$('[data-drawer-day]');
  if(action==='history')cashCloseHistory();
  else if(action==='save')saveDrawer(button);
  else if(['open','zero','open-edit'].includes(action)&&panel)openingDialog(action,panel);
  else if(action==='open-confirm')saveOpening(button);
  else if(action==='use-suggested'&&panel){
    panel.querySelector('[data-drawer-field="opening"]').value=drawerMoneyInput(Number(button.dataset.amount));
    refreshDrawer();
  }else if(action==='edit'&&panel){
    const saved=CashClose.latestClose(savedDailyCash,selectedDay);
    if(saved){
      const values={withdrawals:drawerMoneyInput(saved.withdrawals),counted:drawerMoneyInput(saved.counted),reason:''};
      for(const key of Object.keys(values))panel.querySelector('[data-drawer-field="'+key+'"]').value=values[key];
      close();refreshDrawer();
      panel.querySelector('[data-drawer-field="counted"]').focus();
    }
  }
  return true;
}
