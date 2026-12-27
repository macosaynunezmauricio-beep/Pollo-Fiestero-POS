"""Upgrade the previous APK and verify the Android file and share pickers on an emulator."""
import json
import urllib.request
from websocket import create_connection
import re
import subprocess
import time
import xml.etree.ElementTree as ET
from pathlib import Path
from tempfile import TemporaryDirectory

from openpyxl import load_workbook
from PIL import Image

from pypdf import PdfReader

PACKAGE = 'mx.pollofiestero.pos'

def adb(*args):
    return subprocess.check_output(['adb', *args], text=True).strip()

class Page:
    def __init__(self,url):
        self.ws=create_connection(url,timeout=20,suppress_origin=True)
        self.id=0

    def evaluate(self,js):
        self.id+=1
        self.ws.send(json.dumps({'id':self.id,'method':'Runtime.evaluate','params':{'expression':js,'returnByValue':True}}))
        while True:
            msg=json.loads(self.ws.recv())
            if msg.get('id')!=self.id:
                continue
            result=msg['result']
            if 'exceptionDetails' in result:
                raise RuntimeError(result['exceptionDetails'])
            return result['result'].get('value')

    def wait(self,expr):
        for _ in range(90):
            if self.evaluate(expr):
                return
            time.sleep(.5)
        raise AssertionError('No apareció '+expr+' · '+str(self.evaluate('document.body.innerText')))

    def click(self,selector):
        el='document.querySelector('+json.dumps(selector)+')'
        self.wait(el+' && !'+el+'.disabled')
        self.evaluate(el+'.click()')

def start(package=PACKAGE):
    adb('shell','am','start','-W','-n',package+'/mx.pollofiestero.pos.MainActivity')
    for _ in range(60):
        pid=adb('shell','pidof',package,'||','true')
        if pid and 'webview_devtools_remote_'+pid in adb('shell','cat','/proc/net/unix'):
            break
        time.sleep(1)
    else:
        raise AssertionError('No se abrió la caja en el emulador: '+package)
    adb('forward','tcp:9222','localabstract:webview_devtools_remote_'+pid)
    for _ in range(45):
        with urllib.request.urlopen('http://localhost:9222/json/list') as response:
            targets=json.load(response)
        target=next((t for t in targets if t.get('url')=='https://caja.invalid/index.html'),None)
        if target:
            page=Page(target['webSocketDebuggerUrl'])
            page.wait("""document.querySelector('[data-product="entero"]') !== null""")
            return page
        time.sleep(1)
    raise AssertionError('No se abrió el catálogo en '+package)

def press_save(page):
    for _ in range(60):
        activities=adb('shell','dumpsys','activity','activities')
        if any('documentsui' in line.lower() and 'Resumed' in line for line in activities.splitlines()):
            break
        time.sleep(.5)
    else:
        raise AssertionError('No se abrió el selector: '+str(page.evaluate("document.getElementById('modalBody')?.innerText")))
    path='/data/local/tmp/caja-ui.xml'
    root=None
    for _ in range(12):
        adb('shell','rm','-f',path)
        adb('shell','uiautomator','dump',path)
        xml=adb('shell','cat',path,'2>/dev/null','||','true')
        if not xml.startswith('<?xml'):
            time.sleep(1)
            continue
        root=ET.fromstring(xml)
        for node in root.iter('node'):
            a=node.attrib
            if a.get('text','').lower() in {'save','guardar'} and a.get('enabled')=='true':
                x,y,x2,y2=map(int,re.findall(r'\d+',a['bounds']))
                adb('shell','input','tap',str((x+x2)//2),str((y+y2)//2))
                return
        time.sleep(.5)
    raise AssertionError('El selector no mostró Guardar. '+ (ET.tostring(root,encoding='unicode')[-5000:] if root is not None else 'Sin árbol visible.'))

def collect(folder,extension,name_part='Fiestero'):
    deadline=time.monotonic()+60
    while time.monotonic()<deadline:
        paths=adb('shell','find','/sdcard/Download','/sdcard/Documents','-iname','*.'+extension,'2>/dev/null','||','true').splitlines()
        for path in paths:
            if name_part in path:
                target=Path(folder)/('export.'+extension)
                try:
                    adb('pull',path,str(target))
                except subprocess.CalledProcessError:
                    continue
                if target.stat().st_size>0:
                    return target
        time.sleep(.5)
    raise AssertionError('Falta el archivo .'+extension)

with TemporaryDirectory() as out:
    adb('install','-r','/tmp/pos-anterior/Pollo-Fiestero-POS.apk')
    page=start()
    page.click('[data-product="entero"]')
    if page.evaluate("getComputedStyle(document.querySelector('.mobileBag')).display!=='none'"):
        page.click('.mobileBag')
        page.click('#modalBody [data-pay]')
    else:
        page.click('.bag [data-pay]')
    page.click('#finish')
    page.wait("document.getElementById('modalTitle')?.textContent==='Venta guardada'")
    page.ws.close()
    adb('shell','am','force-stop',PACKAGE)
    adb('install','-r','/tmp/caja-anterior/Pollo-Fiestero-POS.apk')
    page=start(PACKAGE+'.caja')
    for expected in ['Ventas copiadas: 1','Ya presentes: 1']:
        copied=subprocess.check_output(['node','tools/copiar-ventas.mjs'],text=True)
        assert expected in copied, copied
    page.ws.close()
    adb('install','-r','app/build/outputs/apk/debug/app-debug.apk')
    installed=adb('shell','dumpsys','package',PACKAGE+'.caja')
    assert 'targetSdk=36' in installed
    page=start(PACKAGE+'.caja')
    page.click('#navMore')
    page.click('#navHist')
    page.click('#chargedReceipts .ticket')
    page.wait("document.querySelector('#modal').open && document.querySelector('#modalBody').innerText.toLowerCase().includes('folio 0001')")
    adb('shell','input','keyevent','4')
    page.wait("!document.querySelector('#modal').open")
    page.click('#chargedReceipts .ticket')
    for ext in ['png','pdf']:
        page.click('[data-receipt="'+ext+'"]')
        press_save(page)
        file=collect(out,ext)
        if ext=='png':
            with Image.open(file) as image:
                image.verify()
        else:
            assert '$185' in PdfReader(file).pages[0].extract_text()
    page.click('[data-receipt="share"]')
    for _ in range(40):
        resumed=adb('shell','dumpsys','activity','activities')
        if any('ChooserActivity' in line and 'Resumed' in line for line in resumed.splitlines()):
            break
        time.sleep(.25)
    else:
        raise AssertionError('No se abrió el selector para compartir el recibo.')
    adb('shell','input','keyevent','4')
    page.click('.x')
    page.click('#openExport')
    page.click('[data-excel="all"]')
    press_save(page)
    workbook=load_workbook(collect(out,'xlsx'))
    assert workbook['Resumen diario']['L2'].value==185
    print('Migración desde 1.0, venta conservada, PNG, PDF y XLSX guardados; selector para compartir abierto.')
    # Exercise the new checkout directly on the updated APK.
    assert 'Bitácora' in workbook.sheetnames and 'Pedidos por origen' in workbook.sheetnames
    page.click('.x')
    page.click('#navCaja')
    page.click('[data-group="2"]')
    extras = ['sopa', 'charro', 'charro4', 'arroz', 'granelt',
              'salsa-verde', 'salsa-tomate-poc', 'salsa-tomate-pollo']
    for product in extras:
        selector = json.dumps(f'[data-product="{product}"] img')
        page.wait(f'document.querySelector({selector})?.naturalWidth > 0')
    print('APK: fotos de los ocho complementos cargadas desde el catálogo.')
    page.click('[data-group="0"]')
    def checkout():
        page.click('[data-product="entero"]')
        mobile=page.evaluate("getComputedStyle(document.querySelector('.mobileBag')).display!=='none'")
        page.click('.mobileBag' if mobile else '.bag [data-pay]')
        page.wait("document.querySelector('#modalTitle')?.textContent==='Revisar y cobrar'")
    checkout()
    page.wait("document.querySelector('#finish')?.textContent==='Cobrar $185 en efectivo'")
    page.click('#finish')
    page.wait("!document.querySelector('#modal').open && document.querySelector('.lastCheckout')?.textContent.includes('Pagado')")
    page.click('[data-last-comanda]')
    press_save(page)
    comanda=PdfReader(collect(out,'pdf','Comanda-0002')).pages[0].extract_text()
    assert 'Pollo entero' in comanda and '0002' in comanda and '$185' not in comanda
    assert page.evaluate("!document.querySelector('#modal').open")
    page.click('[data-last-deliver]')
    page.wait("document.querySelector('.lastCheckout')?.textContent.includes('Entregada')")
    page.click('[data-last-checkout]')
    page.wait("document.querySelector('#modal').open && document.querySelector('#modalBody').innerText.toLowerCase().includes('folio 0002')")
    page.click('.x')
    checkout()
    page.click('#modalBody [data-hold]')
    page.wait("!document.querySelector('#modal').open && document.querySelector('.lastCheckout')?.textContent.includes('Por cobrar')")
    page.click('[data-last-checkout]')
    page.wait("document.querySelector('#modal .badge.unpaid')?.textContent==='Por cobrar'")
    page.click('[data-order-action="edit"]')
    page.click('[data-edit-step="1"]')
    page.wait("document.querySelector('#editTotal')?.textContent==='$350'")
    page.evaluate("document.querySelector('#editMethod').value='Transferencia';document.querySelector('#auditReason').value='Prueba de edición en Android'")
    page.click('[data-commit-order="edit"]')
    page.wait("document.querySelector('#modal .badge.unpaid')?.textContent==='Por cobrar' && document.querySelector('#modalBody .sum b')?.textContent==='$350'")
    assert 'Pago previsto: Transferencia' in page.evaluate("document.querySelector('#modalBody').innerText")
    page.click('[data-order-action="ready"]')
    page.click('[data-order-action="delivered"]')
    page.wait("document.querySelector('#modal .badge.delivered')?.textContent==='Entregada'")
    page.click('[data-order-action="void"]')
    page.evaluate("document.querySelector('#auditReason').value='Pedido de prueba cancelado'")
    page.click('[data-commit-order="void"]')
    page.wait("document.querySelector('#modal .badge.void')?.textContent==='Anulada'")
    assert 'Pedido de prueba cancelado' in page.evaluate("document.querySelector('.audit').innerText")
    page.click('.x')
    page.click('#navOrders')
    page.click('[data-order-filter="delivered"]')
    page.wait("document.querySelector('[data-ticket=\"2\"] .badge.paid')?.textContent==='Pagado'")
    page.click('#navMore')
    page.click('#navHist')
    page.wait("document.querySelector('.summary strong')?.textContent==='$370'")
    assert page.evaluate("document.querySelectorAll('#chargedReceipts button[data-ticket]').length") == 2
    assert page.evaluate("document.querySelectorAll('#ordersByOrigin [data-origin-order]').length") == 3
    assert page.evaluate("document.querySelector('#ordersByOrigin [data-origin-order=\"3\"] .badge.void').textContent") == 'Anulada'
    print('APK: cobro directo, vuelta a caja, venta de mostrador entregada y pedido pendiente anulado con bitácora.')
    page.click('[data-book=open]')
    page.evaluate("""document.querySelector('#bookText').value=JSON.stringify({
        formato:'PF-LIBRETA-1',fecha:'2025-01-05',productos:[{id:'dos',cantidad:1},{id:'medio',cantidad:1}],
        pagos:{efectivo:350,tarjeta:120,transferencia:0}})""")
    page.click('[data-book=paste]')
    page.click('#bookConfirm')
    page.click('[data-book=save]')
    page.wait("document.querySelector('.summary strong')?.textContent==='$470'")
    page.wait("document.querySelector('#drawerCashSales')?.textContent==='$350'")
    assert page.evaluate("document.querySelectorAll('#chargedReceipts [data-ticket]').length")==0
    page.click('#today')
    page.wait("document.querySelector('.summary strong')?.textContent==='$370'")
    print('APK: libreta en otra fecha, con pagos por separado y sin crear folios.')
    # Verify the customer workflow in the packaged assets, not only browser files.
    page.click('#navMore')
    page.click('#navCustomers')
    page.click('[data-new-customer]')
    page.click('#clientColonia')
    page.evaluate("""var field=document.querySelector('#clientColonia');field.value='esperanza';
      field.dispatchEvent(new Event('input',{bubbles:true}));""")
    page.wait("document.querySelector('#clientColoniaResults [data-client-colonia]')?.textContent.includes('Esperanza')")
    page.click('#clientColoniaResults [data-client-colonia]')
    page.wait("document.querySelector('#clientColoniaResults').hidden && document.querySelector('#clientColonia').value.includes('Esperanza')")
    page.evaluate("document.querySelector('#clientName').value='Cliente de prueba';document.querySelector('#clientPhone').value='+52 999 000 0000';document.querySelector('#clientAddress').value='Dirección de prueba';document.querySelector('#customerForm').requestSubmit()")
    page.wait("document.querySelector('.customerTicket')?.textContent.includes('Cliente de prueba')")
    page.ws.close()
    adb('shell','am','force-stop',PACKAGE+'.caja')
    page=start(PACKAGE+'.caja')
    checkout()
    page.click('[data-pick-customer]')
    page.evaluate("""var search=document.querySelector('#pickCustomerSearch');search.value='sin coincidencia';search.dispatchEvent(new Event('input',{bubbles:true}));""")
    page.wait("!document.querySelector('#pickCustomerList [data-select-customer]')")
    page.evaluate("""var search=document.querySelector('#pickCustomerSearch');search.value='direccion de pru';search.dispatchEvent(new Event('input',{bubbles:true}));""")
    page.wait("document.querySelector('#pickCustomerList [data-select-customer]')?.textContent.includes('Dirección de prueba')")
    page.click('[data-select-customer]')
    page.wait("document.querySelector('.customerCheckout')?.textContent.includes('Cliente de prueba')")
    assert page.evaluate("document.querySelector('#checkoutTotal').textContent==='$185' && !document.querySelector('[data-zone-toggle]')")
    page.click('[data-hold]')
    page.wait("!document.querySelector('#modal').open && document.querySelector('.lastCheckout')?.textContent.includes('Por cobrar')")
    page.click('[data-last-checkout]')
    page.wait("document.querySelector('.clientSummary')?.textContent.includes('Dirección de prueba')")
    print('APK: alta local de cliente, persistencia tras cerrar la app y vinculación al pedido.')
    page.click('.x')
    page.click('#navMore')
    page.click('#navHist')
    page.click('#openBackup')
    page.click('[data-backup-action="create"]')
    page.evaluate("""document.querySelector('#backupPassword').value='Sólo pruebas de Android';document.querySelector('#backupRepeat').value='Sólo pruebas de Android'""")
    page.click('[data-backup-action="save"]')
    press_save(page)
    saved_backup=collect(out,'pfbackup').read_bytes()
    assert saved_backup.startswith(b'POLLO-FIESTERO-CAJA/1')
    assert b'9990000000' not in saved_backup and b'Cliente de prueba' not in saved_backup
    print('APK: respaldo cifrado de la caja guardado mediante el selector de Android.')
    page.click('.x')
    page.click('#navCaja')
    checkout()
    page.click('#checkoutOptions > summary')
    page.click('[data-delivery-type="delivery"]')
    page.click('[data-zone-toggle]')
    page.evaluate("""var search=document.querySelector('#zoneSearch');search.value='Villa Fontana';search.dispatchEvent(new Event('input',{bubbles:true}));""")
    page.click('[data-zone="villa-fontana"]')
    assert page.evaluate("!document.querySelector('[data-counter]')")
    page.evaluate("""var addr=document.querySelector('#orderAddress');addr.value='Domicilio de prueba';addr.dispatchEvent(new Event('input',{bubbles:true}));""")
    page.click('#finish')
    page.wait("!document.querySelector('#modal').open && document.querySelector('.lastCheckout')?.textContent.includes('Pagado')")
    assert page.evaluate("!document.querySelector('[data-last-deliver]')")
    page.click('[data-last-checkout]')
    page.wait("document.querySelector('.badge.active')?.textContent==='En preparación' && document.querySelector('.deliveryAddress')?.textContent==='Domicilio de prueba'")
    page.click('.x')
    page.click('#navMore')
    page.click('#navHist')
    page.wait("document.querySelector('[data-cut=delivery]')?.textContent==='$20'")
    assert page.evaluate("document.querySelector('[data-cut=products]').textContent==='$555'")
    page.evaluate("""var drawer=document.querySelector('[data-drawer-field=counted]');drawer.value='570';drawer.dispatchEvent(new Event('input',{bubbles:true}));""")
    page.wait("document.querySelector('#drawerResult')?.textContent==='Faltan $5.'")
    print('APK: domicilio de folio, cobro sin autoentrega y cuadre de efectivo comprobados.')
    page.click('[data-cash-close="zero"]')
    page.click('[data-cash-close="open-confirm"]')
    page.wait("document.querySelector('#drawerOpeningState')?.textContent.includes('Fondo registrado: $0')")
    page.click('[data-cash-close="save"]')
    page.wait("document.querySelector('#modalTitle')?.textContent==='Cortes guardados' && document.querySelector('#modalBody').innerText.includes('Faltan $5')")
    page.click('.x')
    page.click('#navCaja')
    page.click('[data-group="2"]')
    page.click('#navMore')
    page.click('[data-inventory-open]')
    page.click('#openStock')
    page.click('[data-stock-toggle="spaghetti"]')
    page.wait("document.querySelector('[data-stock-toggle=spaghetti]')?.textContent==='Reactivar'")
    page.click('.x')
    page.wait("document.querySelector('[data-product=spaghetti]')?.disabled")
    page.ws.close()
    adb('shell','am','force-stop',PACKAGE+'.caja')
    page=start(PACKAGE+'.caja')
    page.click('[data-group="2"]')
    page.wait("document.querySelector('[data-product=spaghetti]')?.disabled")
    page.click('#navMore')
    page.click('#navHist')
    page.click('[data-cash-close="history"]')
    page.wait("document.querySelector('#modalBody').innerText.includes('Faltan $5')")
    print('APK: corte y producto agotado se conservaron después de cerrar y abrir la caja.')

    # The date control is available in the packaged WebView and never charges today twice.
    page.click('.x')
    page.evaluate("""window.retroAt=new Date(Date.now()-86400000);
      window.retroDay=Model.businessDay(window.retroAt);
      Storage.checkout(Model.initial({orderId:'android-prior-day-fixture',day:window.retroDay,time:window.retroAt.toISOString(),
        total:18500,method:null,items:[{...Model.products[0],qty:1}]},window.retroAt))
        .then(t=>{window.retroId=t.id});""")
    page.wait("Number.isInteger(window.retroId)")
    page.click('#navOrders')
    page.click('[data-order-filter=unpaid]')
    page.click('[data-ticket="'+str(page.evaluate('window.retroId'))+'"]')
    page.click('[data-order-action=pay]')
    page.evaluate("""document.querySelector('#orderPaidDay').value=window.retroDay;
      document.querySelector('#orderPaidDay').dispatchEvent(new Event('input',{bubbles:true}));""")
    page.click('[data-commit-order=pay]')
    page.wait("document.querySelector('.orderEventDates')?.textContent.includes(window.retroDay)")
    page.click('.x')
    page.click('#navMore')
    page.click('#navHist')
    page.wait("document.querySelector('.summary strong')?.textContent==='$575'")
    page.wait("document.querySelector('#latePaymentRecords')?.textContent.includes('$185')")
    print('APK: captura tardía excluida del corte de hoy y folio visible para revisión.')

    # Open and use the new view in the packaged WebView (not just Chrome).
    page.click('#navCaja')
    page.click('#navMore')
    page.click('[data-inventory-open]')
    page.wait("document.querySelector('#modalTitle')?.textContent==='Existencias del día'")
    page.evaluate("document.querySelector('[data-inv-qty=chicken]').value='10'")
    page.click('[data-inv-save]')
    page.wait("document.querySelector('#fileFeedback')?.textContent.includes('inicial guardada')")
    page.click('[data-inv-mode=add]')
    page.evaluate("document.querySelector('[data-inv-qty=chicken]').value='2'")
    page.click('[data-inv-save]')
    page.wait("document.querySelector('#fileFeedback')?.textContent.includes('Entrada agregada')")
    page.click('#modal [data-close]')
    page.click('#navMore')
    page.click('#navHist')
    page.wait("document.querySelector('.inventoryPanel [data-inv-result=chicken]')?.textContent.includes('Agregado 2 pollos')")
    print('APK: captura de inicio y reposición separadas en el corte de existencias.')

    page.click('#navCaja')
    page.click('[data-group="0"]')
    page.click('#navMore')
    page.click('[data-price-settings]')
    page.wait("!!document.querySelector('[data-adjust-price=entero]')")
    page.evaluate("document.querySelector('[data-adjust-price=entero]').value='195'")
    page.click('[data-save-prices]')
    page.wait("document.querySelector('#fileFeedback')?.textContent.includes('Precios guardados')")
    page.click('[data-price-group="2"]')
    page.click('[data-new-extra]')
    page.evaluate("document.querySelector('#extraName').value='Ensalada de nopal';document.querySelector('#extraPrice').value='28.50'")
    page.click('[data-save-extra]')
    page.wait("document.querySelector('#fileFeedback')?.textContent.includes('Complemento agregado')")
    page.ws.close()
    adb('shell','am','force-stop',PACKAGE+'.caja')
    page=start(PACKAGE+'.caja')
    page.wait("document.querySelector('[data-product=entero]')?.textContent.includes('$195')")
    page.click('[data-group="2"]')
    page.wait("document.querySelector('[data-product^=extra-]')?.textContent.includes('$28.50')")
    page.click('[data-product^=extra-]')
    assert page.evaluate("orderTotal()===2850")
    page.click('#navMore')
    page.click('#navHist')
    page.click('#chargedReceipts [data-ticket="1"]')
    page.wait("document.querySelector('#modalBody .sum b')?.textContent==='$185'")
    print('APK: precios y complemento persisten; recibo previo no cambió.')

    # Cobrar exactamente el complemento creado arriba con su precio en centavos.
    page.click('#modal [data-close]')
    page.click('#navCaja')
    mobile=page.evaluate("getComputedStyle(document.querySelector('.mobileBag')).display!=='none'")
    page.click(('.mobileCheckout' if mobile else '.bag')+' [data-quick-cash="2850"]')
    page.wait("lastCheckout?.saved?.total===2850 && !!document.querySelector('[data-last-deliver]')")
    assert page.evaluate("""!modal.open && !count() && lastCheckout.saved.method==='Efectivo'
      && lastCheckout.saved.received===2850 && lastCheckout.saved.change===0
      && Model.stage(lastCheckout.saved)==='active'""")
    print('APK: cobro de mostrador exacto con centavos y entrega pendiente.')
    page.click('#navOrders')
    page.click('.ordersTitle [data-open-counter]')
    page.wait("document.querySelector('.counterActions')?.textContent.includes('Pagado · $28.50')")
    page.click('[data-part="all"]')
    page.wait("document.querySelector('[data-counter-action=give]')?.disabled===false")
    page.click('[data-counter-action="give"]')
    # DevTools devuelve los nodos DOM como {} al pedir valores por copia.
    page.wait("lastCheckout?.saved?.stage==='delivered' && !!document.querySelector('[data-counter-action=undo]')")
    page.click('[data-counter-action="undo"]')
    page.wait("lastCheckout.saved.stage==='ready' && lastCheckout.saved.total===2850")
    print('APK: Mostrador conserva el pago al corregir la entrega.')
