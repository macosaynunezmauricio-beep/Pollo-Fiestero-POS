'use strict';
const drawerDays=new Map();
const drawerKeys=['opening','withdrawals','counted'];
function cutTotals(report){
  return `<div class="cutBreakdown">
    <div><span>Para el repartidor</span><b data-cut="delivery">${money(report.deliveries.total)}</b></div>
    <div><span>Venta de productos</span><b data-cut="products">${money(report.total-report.deliveries.total)}</b></div>
  </div>`;
}
function drawerPanel(report){
  const values=drawerDays.get(selectedDay)||{};
  const cash=report.payments.Efectivo||0;
  const input=(key,label,placeholder)=>`<label class="field">${label}<input data-drawer-field="${key}" inputmode="decimal" maxlength="12" placeholder="${placeholder}" value="${htmlText(values[key]||'')}"></label>`;
  return `<section class="panel cashDrawer" data-cash-sales="${cash}" data-drawer-day="${selectedDay}">
      <h2>Cuadre de efectivo</h2>
      <div class="row"><span>Ventas cobradas en efectivo</span><b>${money(cash)}</b></div>
      <p class="hint">No incluye tarjeta ni transferencia. Si ya entregaste efectivo al repartidor, anótalo en retiros. No repitas devoluciones de ventas anuladas que ya quedaron fuera del corte.</p>
      <div class="drawerInputs">${input('opening','Fondo inicial (opcional)','0.00')}${input('withdrawals','Retiros de efectivo (opcional)','0.00')}${input('counted','Efectivo contado','Por contar')}</div>
      <div class="row"><span>Efectivo esperado</span><b id="drawerExpected">${money(cash)}</b></div>
      <p class="hint" id="drawerResult" role="status">Captura el efectivo contado para ver la diferencia.</p>
      <small>Los importes capturados son para esta sesión; no modifican ventas ni el Excel.</small>
    </section>`;
}
function refreshDrawer(){
  const panel=$('[data-drawer-day]');
  if(!panel)return;
  const keys=Object.fromEntries(drawerKeys.map(key=>[key,panel.querySelector('[data-drawer-field="'+key+'"]').value]));
  drawerDays.set(panel.dataset.drawerDay,keys);
  const parse=(key,empty)=>keys[key].trim()?cents(keys[key]):empty;
  const cut=Reports.cashCut(Number(panel.dataset.cashSales),parse('opening',0),parse('withdrawals',0),parse('counted',null));
  $('#drawerExpected').textContent=cut?money(cut.expected):'—';
  $('#drawerResult').textContent=!cut?'Revisa los importes. Los retiros no pueden superar el efectivo disponible.'
    :cut.difference===null?'Captura el efectivo contado para ver la diferencia.'
    :cut.difference===0?'Cuadra: sin diferencia.'
    :cut.difference<0?'Faltan '+money(-cut.difference)+'.':'Sobran '+money(cut.difference)+'.';
}
