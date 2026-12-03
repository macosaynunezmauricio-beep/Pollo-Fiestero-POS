'use strict';

const CashClose=(()=>{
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
      const at=local(s.paidAt||s.time);
      return at&&at.day===range.day&&at.time>=range.start&&at.time<=range.end;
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
  return {local,validRange,canClose,inRange,same,overlaps,latest,validateStored,append};
})();

if(typeof module!=='undefined')module.exports=CashClose;

const drawerDays=new Map(),drawerFixedEnd=new Set();
const drawerKeys=['opening','withdrawals','counted','start','end','reason'];
let savedCashCloses=[], drawerSales=[];
async function loadCashCloses(){
  const saved=await Storage.getSetting('cashCloses');
  if(saved!=null&&!CashClose.validateStored(saved))throw new Error('No se pudo leer el historial de cortes.');
  savedCashCloses=saved??[];
  drawerDays.clear();drawerFixedEnd.clear();
}
function cutTotals(report){
  return `<div class="cutBreakdown">
    <div><span>Para el repartidor</span><b data-cut="delivery">${money(report.deliveries.total)}</b></div>
    <div><span>Venta de productos</span><b data-cut="products">${money(report.total-report.deliveries.total)}</b></div>
  </div>`;
}
function drawerPanel(report,sales=[]){
  drawerSales=sales;
  const now=CashClose.local(new Date());
  const values={start:'00:00',...drawerDays.get(selectedDay)};
  // Reopening the cut includes new payments unless a specific closing time was chosen.
  if(!drawerFixedEnd.has(selectedDay))values.end=selectedDay===now.day?now.time:'23:59';
  const cash=report.payments.Efectivo||0;
  const input=(key,label,placeholder)=>`<label class="field">${label}<input data-drawer-field="${key}" inputmode="decimal" maxlength="12" placeholder="${placeholder}" value="${htmlText(values[key]||'')}"></label>`;
  const time=(key,label)=>`<label class="field">${label}<input data-drawer-field="${key}" type="time" value="${htmlText(values[key]||'')}"></label>`;
  return `<section class="panel cashDrawer" data-drawer-day="${selectedDay}">
      <h2>Cuadre y cierre de turno</h2>
      <p class="hint">Elige el horario del turno, en hora de Mérida. Incluye los pagos hechos desde el minuto de inicio hasta el minuto de fin. Para el día completo elige 00:00 a 23:59.</p>
      <div class="drawerInputs">${time('start','Inicio del turno')}${time('end','Fin del turno')}</div>
      <div class="row"><span>Ventas cobradas en efectivo en el turno</span><b id="drawerCashSales">${money(cash)}</b></div>
      <p class="hint">No incluye tarjeta ni transferencia. Si ya entregaste efectivo al repartidor, anótalo en retiros. No repitas devoluciones de ventas anuladas que ya quedaron fuera del corte.</p>
      <div class="drawerInputs">${input('opening','Fondo inicial (opcional)','0.00')}${input('withdrawals','Retiros de efectivo (opcional)','0.00')}${input('counted','Efectivo contado','Por contar')}</div>
      <div class="row"><span>Efectivo esperado</span><b id="drawerExpected">${money(cash)}</b></div>
      <p class="hint" id="drawerResult" role="status">Captura el efectivo contado para ver la diferencia.</p>
      <label class="field" id="drawerReasonField" hidden>Motivo de la corrección<input data-drawer-field="reason" maxlength="200" value="${htmlText(values.reason||'')}"></label>
      <p class="hint" id="drawerCloseHint" role="status"></p>
      <div class="fileActions"><button class="primary" data-cash-close="save" disabled>Guardar corte</button><button class="secondary" data-cash-close="history">Cortes guardados · ${savedCashCloses.filter(r=>r.day===selectedDay).length}</button></div>
      <small>Los cortes guardados conservan el cuadre de ese momento. No modifican ventas ni el Excel.</small>
    </section>`;
}
function drawerFields(panel){
  return Object.fromEntries(drawerKeys.map(key=>[key,panel.querySelector('[data-drawer-field="'+key+'"]').value]));
}
function drawerValues(range,values,sales){
  if(!CashClose.validRange(range))return null;
  const subset=CashClose.inRange(sales,range),report=Model.summarize(subset);
  const cashSales=report.payments.Efectivo||0;
  const parse=(key,empty)=>values[key].trim()?cents(values[key]):empty;
  const opening=parse('opening',0),withdrawals=parse('withdrawals',0),counted=parse('counted',null);
  const cut=Reports.cashCut(cashSales,opening,withdrawals,counted);
  return {cashSales,gross:report.total,delivery:report.deliveries.total,orders:subset.length,opening,withdrawals,counted,cut};
}
function refreshDrawer(){
  const panel=$('[data-drawer-day]');
  if(!panel)return;
  const values=drawerFields(panel),day=panel.dataset.drawerDay;
  drawerDays.set(day,values);
  const range={day,start:values.start,end:values.end};
  const snapshot=drawerValues(range,values,drawerSales),cut=snapshot?.cut;
  const old=CashClose.latest(savedCashCloses,range);
  const clash=savedCashCloses.some(r=>CashClose.overlaps(r,range)&&!CashClose.same(r,range));
  const canClose=CashClose.canClose(range);
  $('#drawerCashSales').textContent=snapshot?money(snapshot.cashSales):'—';
  $('#drawerExpected').textContent=cut?money(cut.expected):'—';
  $('#drawerResult').textContent=!snapshot?'El inicio no puede ser posterior al fin del turno.'
    :!cut?'Revisa los importes. Los retiros no pueden superar el efectivo disponible.'
    :cut.difference===null?'Captura el efectivo contado para ver la diferencia.'
    :cut.difference===0?'Cuadra: sin diferencia.'
    :cut.difference<0?'Faltan '+money(-cut.difference)+'.':'Sobran '+money(cut.difference)+'.';
  const field=$('#drawerReasonField');field.hidden=!old;field.style.display=old?'':'none';
  const button=panel.querySelector('[data-cash-close="save"]');
  button.textContent=old?'Guardar corrección':'Guardar corte';
  button.disabled=!canClose||!!clash||!cut||cut.difference===null||!!(old&&!values.reason.trim());
  $('#drawerCloseHint').textContent=!canClose&&snapshot?'No puedes guardar un corte que termina en el futuro.'
    :clash?'Este horario coincide con otro corte. Ajusta el rango.'
    :old?'Se guardará una nueva versión. El corte anterior se conserva.':'';
}
const drawerMoneyInput=n=>(n/100).toFixed(2);
function cashCloseHistory(){
  const rows=savedCashCloses.filter(r=>r.day===selectedDay).slice().sort((a,b)=>b.start.localeCompare(a.start)||b.revision-a.revision);
  const range=r=>r.start==='00:00'&&r.end==='23:59'?'Día completo · 00:00 a 23:59':r.start+' a '+r.end;
  modalView('cashCloses','Cortes guardados',
    `<p class="hint">${htmlText(selectedDay)} · Hora de Mérida. Los importes muestran lo que quedó guardado.</p>`+
    (rows.length?rows.map(r=>`<details class="panel" ${CashClose.latest(rows,r)===r?'open':''}>
        <summary>${range(r)} · Versión ${r.revision}</summary>
        <p class="hint">Guardado: ${htmlText(fmtDate(new Date(r.savedAt),{dateStyle:'medium',timeStyle:'short'}))}</p>
        ${r.reason?'<p><b>Motivo:</b> '+htmlText(r.reason)+'</p>':''}
        <div class="row"><span>Total cobrado</span><b>${money(r.gross)}</b></div>
        <div class="row"><span>Para el repartidor</span><b>${money(r.delivery)}</b></div>
        <div class="row"><span>Venta de productos</span><b>${money(r.gross-r.delivery)}</b></div>
        <div class="row"><span>Cobros en efectivo</span><b>${money(r.cashSales)}</b></div>
        <div class="row"><span>Fondo inicial</span><b>${money(r.opening)}</b></div>
        <div class="row"><span>Retiros</span><b>${money(r.withdrawals)}</b></div>
        <div class="row"><span>Efectivo esperado</span><b>${money(r.expected)}</b></div>
        <div class="row"><span>Efectivo contado</span><b>${money(r.counted)}</b></div>
        <div class="row"><span>Diferencia</span><b>${r.difference===0?'Sin diferencia':(r.difference<0?'Faltan ':'Sobran ')+money(Math.abs(r.difference))}</b></div>
        ${CashClose.latest(rows,r)===r?`<button class="secondary" data-cash-close="edit" data-start="${r.start}" data-end="${r.end}">Corregir este turno</button>`:''}
      </details>`).join(''):'<p class="empty">Aún no hay cortes guardados para este día.</p>'));
}
async function saveDrawer(button){
  const panel=button.closest('[data-drawer-day]');
  if(!panel||button.disabled)return;
  const values=drawerFields(panel),range={day:panel.dataset.drawerDay,start:values.start,end:values.end};
  const previous=drawerValues(range,values,drawerSales);
  if(!previous?.cut||previous.cut.difference===null)return;
  saving=true;button.disabled=true;
  try{
    const sales=(await Storage.range()).filter(Model.reportable);
    const next=drawerValues(range,values,sales);
    if(['cashSales','gross','delivery','orders'].some(k=>next[k]!==previous[k])){
      drawerSales=sales;notice('Cambiaron las ventas de este turno. Revisa los importes antes de guardar.');return;
    }
    const {cut,...amounts}=next;
    const versionSeen=CashClose.latest(savedCashCloses,range)?.revision??0;
    savedCashCloses=await Storage.updateSetting('cashCloses',stored=>{
      const current=stored??[];
      if((CashClose.latest(current,range)?.revision??0)!==versionSeen)throw new Error('Otro corte cambió. Abre el historial y vuelve a intentarlo.');
      return CashClose.append(current,{...range,...amounts,...cut,reason:values.reason});
    });
    drawerFixedEnd.add(range.day);
    values.reason='';drawerDays.set(range.day,values);
    await history();
    if(view==='historial'&&selectedDay===range.day)cashCloseHistory();
  }catch(e){notice(e.message||'No se pudo guardar el corte.');}
  finally{saving=false;refreshDrawer();}
}
function handleCashClose(button){
  const action=button.dataset.cashClose;
  if(!action)return false;
  if(action==='history')cashCloseHistory();
  else if(action==='save')saveDrawer(button);
  else if(action==='edit'){
    const range={day:selectedDay,start:button.dataset.start,end:button.dataset.end};
    const saved=CashClose.latest(savedCashCloses,range),panel=$('[data-drawer-day]');
    if(saved&&panel){
      const values={start:saved.start,end:saved.end,opening:drawerMoneyInput(saved.opening),
        withdrawals:drawerMoneyInput(saved.withdrawals),counted:drawerMoneyInput(saved.counted),reason:''};
      for(const key of drawerKeys)panel.querySelector('[data-drawer-field="'+key+'"]').value=values[key];
      drawerFixedEnd.add(range.day);
      close();refreshDrawer();
      panel.querySelector('[data-drawer-field="counted"]').focus();
    }
  }
  return true;
}
