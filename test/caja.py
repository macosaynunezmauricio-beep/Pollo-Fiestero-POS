from playwright.sync_api import sync_playwright, expect
from os import environ
from pathlib import Path
from tempfile import TemporaryDirectory
from openpyxl import load_workbook
from pypdf import PdfReader
from PIL import Image
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=environ.get('CHROME_BIN'),args=['--no-sandbox'])
 page=browser.new_page(viewport={'width':390,'height':800},locale='es-MX')
 errors=[]
 page.on('pageerror',lambda e:errors.append(str(e)))
 page.goto('http://127.0.0.1:8363')
 page.get_by_role('button',name='Pollo entero').click()
 page.get_by_role('button',name='Poc-chuc',exact=True).click()
 page.get_by_role('button',name='Poc-chuc a granel').click()
 for amount,weight,rate in [('100','208 g','$480'),('205','500 g','$410'),('205.01','549 g','$373.33'),('280','750 g','$373.33'),('300','804 g','$373.33'),('360','964 g','$373.33')]:
  page.locator('#bulkAmount').fill(amount)
  assert f'{weight} · Referencia {rate} por kg' == page.locator('#bulkHint').inner_text()
 page.locator('#bulkAmount').fill('370')
 assert page.locator('#addBulk').is_disabled()
 page.locator('#bulkAmount').fill('150')
 assert '366 g' in page.locator('#bulkHint').inner_text()
 page.locator('#addBulk').click()
 page.wait_for_selector('body[data-draft=saved]')
 page.reload()
 page.locator('.mobileBag').click()
 assert '$335' in page.locator('#modalBody .sum').inner_text(), page.locator('#modalBody').inner_text()
 page.locator('#modalBody [data-delta="1"]').first.click()
 expect(page.locator('#modalBody .sum')).to_contain_text('$520')
 page.locator('#modalBody [data-delta="-1"]').first.click()
 expect(page.locator('#modalBody .sum')).to_contain_text('$335')
 page.locator('#received').fill('300')
 assert page.locator('#finish').is_disabled()
 page.locator('#received').fill('500')
 assert '$165' in page.locator('#change').inner_text()
 page.locator('#finish').click()
 expect(page.locator('.lastCheckout')).to_contain_text('Cambio $165')
 expect(page.locator('#modal')).not_to_be_visible()
 page.get_by_role('button',name='Ver recibo').click()
 expect(page.locator('#modalTitle')).to_have_text('Recibo de venta')
 expect(page.locator('#modalBody')).to_contain_text('Cambio $165')
 page.locator('.x').click()
 for method in ['Tarjeta','Transferencia']:
  page.locator('[data-group="2"]').click()
  page.locator('[data-product="salchicha"]').click()
  page.locator('.mobileBag').click()
  page.get_by_role('button',name=method,exact=True).click()
  page.locator('[data-counter]' if method=='Tarjeta' else '#finish').click()
  expect(page.locator('.lastCheckout')).to_contain_text('Folio '+('0002' if method=='Tarjeta' else '0003'))
  expect(page.locator('#modal')).not_to_be_visible()
 page.reload()
 page.locator('#navHist').click()
 page.locator('.ticket').first.wait_for()
 assert page.locator('.ticket').count()==3
 assert '$385' in page.locator('.summary').inner_text()
 assert '0.366 kg' in page.locator('.stats').inner_text()
 page.locator('.ticket').last.click()
 assert 'folio 0001' in page.locator('#modalBody').inner_text().lower()
 assert 'Calle 59 entre 14 y 16' in page.locator('#modalBody').inner_text()
 with TemporaryDirectory() as folder:
  for ext in ['png','pdf']:
   with page.expect_download() as d:
    page.locator('[data-receipt="'+ext+'"]').click()
   path=Path(folder)/d.value.suggested_filename
   d.value.save_as(path)
   if ext=='png':
    with Image.open(path) as image:
     assert image.format=='PNG' and image.width>=440
   else:
    text=PdfReader(path).pages[0].extract_text()
    assert 'El Pollo Fiestero' in text and '366 g' in text and '$335' in text
    assert 'Mérida, Yucatán' in text and 'Colonia Esperanza' in text
 page.locator('.x').click()
 for mode in ['month','year','week']:
  page.locator('[data-period="'+mode+'"]').click()
  page.locator('[data-period="'+mode+'"][aria-pressed="true"]').wait_for()
  assert '$385' in page.locator('.trendTotal').inner_text()
 page.locator('[data-move="-1"]').click()
 expect(page.locator(".trendTotal strong")).to_have_text("$0")
 page.locator('[data-move="1"]').click()
 expect(page.locator(".trendTotal strong")).to_have_text("$385")
 page.locator('#openExport').click()
 with TemporaryDirectory() as folder:
  with page.expect_download() as d:
   page.locator('[data-excel="all"]').click()
  path=Path(folder)/d.value.suggested_filename
  d.value.save_as(path)
  wb=load_workbook(path)
  summary,sales,items,audit=wb.worksheets
  assert wb.sheetnames==['Resumen diario','Ventas','Detalle por producto','Bitácora']
  assert audit.max_row==5 and audit['D2'].value=='Pedido registrado y cobrado'
  assert [r[3] for r in list(audit.values)[1:] if r[2]==2]==['Pedido registrado y cobrado','Entregado']
  assert summary.max_row==2 and sales.max_row==4 and items.max_row==5
  assert [summary.cell(2,i).value for i in range(2,13)]==[3,1,185,0.366,150,2,50,335,25,25,385]
  assert summary['A2'].is_date and sales['B2'].is_date and items.auto_filter.ref
  assert items['F3'].value=='Poc-chuc a granel' and items['L3'].value==150
 page.locator('.x').click()
 page.locator('#day').fill('2020-01-01')
 page.get_by_text('Este día aún no tiene ventas registradas.').wait_for()
 page.locator('#today').click()
 page.locator('.ticket').first.wait_for()
 page.locator('#navOrders').click()
 page.locator('[data-order-filter="delivered"]').click()
 expect(page.locator('[data-ticket="2"]')).to_have_count(1)
 expect(page.locator('[data-ticket="2"] .badge.paid')).to_have_text('Pagado')
 page.locator('[data-order-filter="active"]').click()
 expect(page.locator('[data-ticket="1"]')).to_have_count(1)
 expect(page.locator('[data-ticket="2"]')).to_have_count(0)
 page.locator('#navCaja').click()
 assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
 page.wait_for_function('() => ((imgs)=>imgs.every(i=>i.complete&&i.naturalWidth>0))([...document.images])')
 # Capture two units, correct a duplicate, deliver before charging, then refund and void.
 for _ in range(2):
  page.locator('[data-product="entero"]').click()
 page.locator('.mobileBag').click()
 page.locator('#modalBody [data-hold]').click()
 expect(page.locator('.lastCheckout')).to_contain_text('Pedido guardado')
 expect(page.locator('#modal')).not_to_be_visible()
 page.get_by_role('button',name='Ver pedido',exact=True).click()
 expect(page.locator('#modalTitle')).to_have_text('Pedido · Folio 0004')
 expect(page.locator('#modalBody .badge.unpaid')).to_have_text('Por cobrar')
 page.get_by_role('button',name='Corregir cantidades').click()
 page.locator('[data-quantity="0"]').fill('1')
 page.get_by_role('button',name='Guardar corrección').click()
 expect(page.locator('#fileFeedback')).to_contain_text('motivo')
 page.locator('#auditReason').fill('<pedido> duplicado')
 page.get_by_role('button',name='Guardar corrección').click()
 expect(page.locator('#modalBody .sum')).to_contain_text('$185')
 page.get_by_role('button',name='Marcar como listo').click()
 page.get_by_role('button',name='Marcar como entregado').click()
 expect(page.locator('#modalBody .badge.delivered')).to_have_text('Entregada')
 page.locator('.x').click()
 page.reload()
 page.locator('#navOrders').click()
 page.locator('[data-order-filter="unpaid"]').click()
 expect(page.locator('[data-ticket="4"]')).to_have_count(1)
 expect(page.locator('[data-ticket="4"] .badge.delivered')).to_have_text('Entregada')
 page.locator('[data-ticket="4"]').click()
 expect(page.locator('#modalBody .badge.unpaid')).to_have_text('Por cobrar')
 page.get_by_role('button',name='Registrar cobro').click()
 page.locator('#received').fill('200')
 expect(page.locator('#change')).to_have_text('Cambio $15')
 page.get_by_role('button',name='Confirmar cobro').click()
 expect(page.locator('#modalBody .badge.paid')).to_have_text('Pagado')
 page.get_by_role('button',name='Anular y registrar devolución').click()
 page.locator('#auditReason').fill('Cliente canceló')
 page.get_by_role('button',name='Confirmar anulación').click()
 expect(page.locator('#fileFeedback')).to_contain_text('Confirma')
 page.locator('#refundConfirm').check()
 page.get_by_role('button',name='Confirmar anulación').click()
 expect(page.locator('#modalBody .badge.void')).to_have_text('Anulada')
 expect(page.locator('#modalBody .audit')).to_contain_text('<pedido> duplicado')
 expect(page.locator('#modalBody .audit')).to_contain_text('Cliente canceló')
 assert page.locator('#modalBody [data-order-action="receipt"]').count()==0
 page.locator('.x').click()
 page.locator('#navHist').click()
 expect(page.locator('.summary strong')).to_have_text('$385')
 page.locator('[data-ticket="4"]').click()
 expect(page.locator('#modalBody .badge.void')).to_have_text('Anulada')
 page.locator('.x').click()
 page.locator('#openExport').click()
 with TemporaryDirectory() as folder:
  with page.expect_download() as d:
   page.locator('[data-excel="all"]').click()
  path=Path(folder)/d.value.suggested_filename
  d.value.save_as(path)
  wb=load_workbook(path)
  assert wb['Ventas'].max_row==4
  audit=list(wb['Bitácora'].values)
  assert len(audit)==11 and audit[-1][2:5]==(4,'Pedido anulado','Cliente canceló') and audit[-1][-1]==185
 page.locator('.x').click()
 page.locator('#navCaja').click()
 page.set_viewport_size({'width':1100,'height':800})
 assert page.locator('.bag').is_visible()
 assert not errors, errors
 print('OK: catálogo móvil y escritorio, granel, borrador, tres métodos, cambio, recibos, calendario, corte y recarga.')
 page.set_viewport_size({'width':320,'height':630})
 page.locator('#navCustomers').click()
 expect(page.locator('h1')).to_have_text('Cartera de clientes')
 assert page.evaluate('document.documentElement.scrollWidth === innerWidth')
 page.get_by_role('button',name='Agregar cliente',exact=True).click()
 page.locator('#clientName').fill('Ángela <Prueba>')
 page.locator('#clientPhone').fill('123')
 page.get_by_role('button',name='Guardar cliente').click()
 expect(page.locator('#fileFeedback')).to_contain_text('10 dígitos')
 page.locator('#clientPhone').fill('+52 999 000 0000')
 page.locator('#clientAddress').fill('Calle de prueba 10\nColonia de prueba')
 page.get_by_role('button',name='Guardar cliente').click()
 expect(page.locator('.customerTicket')).to_contain_text('Ángela <Prueba>')
 page.get_by_role('button',name='Agregar cliente',exact=True).click()
 page.locator('#clientName').fill('Duplicado')
 page.locator('#clientPhone').fill('9990000000')
 page.get_by_role('button',name='Guardar cliente').click()
 expect(page.locator('#fileFeedback')).to_contain_text('Ya hay un cliente')
 page.locator('.x').click()
 page.locator('#customerSearch').fill('angela')
 expect(page.locator('.customerTicket')).to_have_count(1)
 page.locator('#customerSearch').fill('999 000')
 expect(page.locator('.customerTicket')).to_have_count(1)
 page.locator('.customerTicket').click()
 page.locator('#clientAddress').fill('Calle de prueba 11')
 page.get_by_role('button',name='Guardar cliente').click()
 expect(page.locator('.customerTicket')).to_contain_text('Calle de prueba 11')
 page.locator('#navCaja').click()
 page.locator('[data-group="0"]').click()
 page.locator('[data-product="entero"]').click()
 page.locator('.mobileBag').click()
 page.locator('#received').fill('200')
 page.locator('[data-pick-customer]').click()
 page.locator('#pickCustomerSearch').fill('999000')
 page.locator('[data-select-customer]').click()
 expect(page.locator('.customerCheckout')).to_contain_text('Ángela <Prueba>')
 expect(page.locator('#change')).to_have_text('Cambio $15')
 page.reload()
 page.locator('.mobileBag').click()
 expect(page.locator('.customerCheckout')).to_contain_text('Ángela <Prueba>')
 page.locator('#finish').click()
 expect(page.locator('.lastCheckout')).to_contain_text('Folio 0005')
 page.locator('[data-last-checkout]').click()
 expect(page.locator('#modalBody')).not_to_contain_text('Ángela')
 with TemporaryDirectory() as folder:
  with page.expect_download() as d:
   page.locator('[data-receipt="pdf"]').click()
  path=Path(folder)/d.value.suggested_filename
  d.value.save_as(path)
  assert 'Calle de prueba' not in PdfReader(path).pages[0].extract_text()
 page.locator('[data-receipt-detail]').click()
 expect(page.locator('.clientSummary')).to_contain_text('Calle de prueba 11')
 page.locator('.x').click()
 page.locator('#navCustomers').click()
 page.locator('.customerTicket').click()
 page.get_by_role('button',name='Eliminar cliente',exact=True).click()
 page.get_by_role('button',name='Eliminar de la cartera',exact=True).click()
 expect(page.locator('.customerTicket')).to_have_count(0)
 page.locator('#navOrders').click()
 page.locator('[data-ticket="5"]').click()
 expect(page.locator('#modalBody')).to_contain_text('Cliente eliminado de la cartera.')
 page.locator('.x').click()
 page.locator('#navHist').click()
 expect(page.locator('.summary strong')).to_have_text('$570')
 with TemporaryDirectory() as folder:
  page.locator('#openExport').click()
  with page.expect_download() as d:
   page.locator('[data-excel="all"]').click()
  path=Path(folder)/d.value.suggested_filename
  d.value.save_as(path)
  for sheet in load_workbook(path).worksheets:
   assert not any('Ángela' in str(v) or '9990000000' in str(v) for row in sheet.values for v in row)
 assert not errors, errors
 print('OK: cartera, búsqueda, duplicados, edición, vínculo persistente, privacidad en PDF y Excel y baja sin borrar ventas.')
 # Use isolated data for an encrypted restore, never the previous test context.
 sample=browser.new_page(viewport={'width':390,'height':800},locale='es-MX',accept_downloads=True)
 sample.goto('http://127.0.0.1:8363')
 expect(sample.locator('[data-product="entero"]')).to_be_visible()
 sample.evaluate("""async () => {
   const time=new Date(), items=[{...Model.bulk(15000),qty:1},{...Model.bulkTortillas(4000),qty:1}];
   const c=(await Storage.saveCustomer({name:'Respaldo prueba',phone:'9991231234',address:'Calle protegida',colonia:'Villa Fontana'})).customer;
   const delivery=Zones.delivery(Zones.find('Villa Fontana'));
   const t={orderId:'orden-prueba',customerId:c.id,items,total:Model.totalSale(items,delivery),delivery,method:'Efectivo',time:time.toISOString(),day:Model.businessDay(time)};
   await Storage.checkout(Model.initial(t,time));
   await Storage.saveDraft({id:'borrador-prueba',items:[{...Model.bulkTortillas(4000),qty:1}]});
 }""")
 sample.locator('#navHist').click()
 expect(sample.locator('.stats')).to_contain_text('0.366 kg')
 expect(sample.locator('.stats')).not_to_contain_text('1.366 kg')
 with TemporaryDirectory() as folder:
  sample.locator('#openExport').click()
  with sample.expect_download() as download:
   sample.locator('[data-excel="all"]').click()
  xlsx=Path(folder)/'corte.xlsx'
  download.value.save_as(xlsx)
  w=load_workbook(xlsx)
  detail=list(w['Detalle por producto'].values)
  assert detail[1][8]==0.366 and detail[2][8]==0 and detail[2][12]==1
  assert list(w['Resumen diario'].values)[1][4]==0.366
  sample.locator('.x').click()
  sample.locator('#openBackup').click()
  sample.locator('[data-backup-action=create]').click()
  sample.locator('#backupPassword').fill('Contraseña de prueba')
  sample.locator('#backupRepeat').fill('Contraseña de prueba')
  with sample.expect_download() as download:
   sample.locator('[data-backup-action=save]').click()
  path=Path(folder)/download.value.suggested_filename
  download.value.save_as(path)
  assert path.suffix=='.pfbackup' and b'Calle protegida' not in path.read_bytes()
  def open_backup(target,password):
   target.locator('#backupFile').set_input_files(path)
   target.locator('#backupPassword').fill(password)
   target.locator('[data-backup-action=read]').click()
  open_backup(sample,'Contraseña de prueba')
  sample.locator('[data-backup-action=restore]').click()
  expect(sample.locator('#fileFeedback')).to_contain_text('No se cambió nada')
  target=browser.new_page(viewport={'width':390,'height':800},locale='es-MX')
  target.goto('http://127.0.0.1:8363')
  target.locator('#navHist').click()
  target.locator('#openBackup').click()
  open_backup(target,'Contraseña errónea')
  expect(target.locator('#fileFeedback')).to_contain_text('Contraseña incorrecta')
  target.locator('#backupPassword').fill('Contraseña de prueba')
  target.locator('[data-backup-action=read]').click()
  expect(target.locator('#modalBody')).to_contain_text('un borrador')
  target.locator('[data-backup-action=restore]').click()
  expect(target.locator('.mobileBag')).to_contain_text('$40')
  target.locator('#navHist').click()
  expect(target.locator('.summary strong')).to_have_text('$210')
  target.locator('.ticket').click()
  expect(target.locator('#modalBody')).to_contain_text('Folio 0001')
  target.locator('[data-receipt-detail]').click()
  expect(target.locator('.clientSummary')).to_contain_text('Calle protegida')
  expect(target.locator('.audit summary')).to_contain_text('Bitácora')
 print('OK: corte y Excel separan tortillas; respaldo cifrado, bloqueo de caja ocupada y recuperación en caja vacía.')
 browser.close()
