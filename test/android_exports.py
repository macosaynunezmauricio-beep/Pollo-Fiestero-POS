"""Upgrade the previous APK and verify the Android file and share pickers on an emulator."""
import re
import subprocess
import time
import xml.etree.ElementTree as ET
from pathlib import Path
from tempfile import TemporaryDirectory

from openpyxl import load_workbook
from PIL import Image
from playwright.sync_api import sync_playwright
from pypdf import PdfReader

PACKAGE = 'mx.pollofiestero.pos'

def adb(*args):
    return subprocess.check_output(['adb', *args], text=True).strip()

def start(p, package=PACKAGE):
    adb('shell', 'am', 'start', '-n', package+'/mx.pollofiestero.pos.MainActivity')
    for _ in range(45):
        pid = adb('shell','pidof',package)
        sockets = adb('shell','cat','/proc/net/unix')
        if pid and 'webview_devtools_remote_'+pid in sockets:
            break
        time.sleep(1)
    else:
        raise AssertionError('No se abrió la caja en el emulador.')
    adb('forward','tcp:9222','localabstract:webview_devtools_remote_'+pid)
    browser = p.chromium.connect_over_cdp('http://localhost:9222')
    page = browser.contexts[0].pages[0]
    page.locator('[data-product="entero"]').wait_for(timeout=45000)
    return page

def press_save():
    for _ in range(20):
        adb('shell','uiautomator','dump','/sdcard/caja-ui.xml')
        root=ET.fromstring(adb('shell','cat','/sdcard/caja-ui.xml'))
        for node in root.iter('node'):
            a=node.attrib
            if a.get('text','').lower() in {'save','guardar'} and a.get('enabled')=='true':
                x,y,x2,y2=map(int,re.findall(r'\d+',a['bounds']))
                adb('shell','input','tap',str((x+x2)//2),str((y+y2)//2))
                return
        time.sleep(.5)
    raise AssertionError('El selector de documentos no mostró Guardar.')

def collect(folder,extension):
    for _ in range(25):
        paths=adb('shell','find','/sdcard/Download','/sdcard/Documents','-iname','*.'+extension,'2>/dev/null','||','true').splitlines()
        for path in paths:
            if 'Fiestero' in path:
                target=Path(folder)/('export.'+extension)
                adb('pull',path,str(target))
                if target.stat().st_size>0:
                    return target
        time.sleep(.5)
    raise AssertionError('Falta el archivo .'+extension)

with sync_playwright() as p, TemporaryDirectory() as out:
    adb('install','-r','/tmp/pos-anterior/Pollo-Fiestero-POS.apk')
    page=start(p)
    page.locator('[data-product="entero"]').click()
    if page.locator('.mobileBag').is_visible():
        page.locator('.mobileBag').click()
    page.locator('[data-pay]:visible').click()
    page.locator('#finish').click()
    page.get_by_role('heading',name='Venta guardada').wait_for()
    adb('shell','am','force-stop',PACKAGE)
    adb('install','-r','app/build/outputs/apk/debug/app-debug.apk')
    page=start(p,PACKAGE+'.caja')
    for expected in ['Ventas copiadas: 1','Ya presentes: 1']:
        copied=subprocess.check_output(['node','tools/copiar-ventas.mjs'],text=True)
        assert expected in copied, copied
    page.locator('#navHist').click()
    page.locator('.ticket').first.click()
    assert 'Folio 0001'.lower() in page.locator('#modalBody').inner_text().lower()
    for ext in ['png','pdf']:
        page.locator('[data-receipt="'+ext+'"]').click()
        press_save()
        file=collect(out,ext)
        if ext=='png':
            with Image.open(file) as image:
                image.verify()
        else:
            assert '$185' in PdfReader(file).pages[0].extract_text()
    page.locator('[data-receipt="share"]').click()
    for _ in range(40):
        resumed=adb('shell','dumpsys','activity','activities')
        if any('ChooserActivity' in line and 'Resumed' in line for line in resumed.splitlines()):
            break
        time.sleep(.25)
    else:
        raise AssertionError('No se abrió el selector para compartir el recibo.')
    adb('shell','input','keyevent','4')
    page.locator('.x').click()
    page.locator('#openExport').click()
    page.locator('[data-excel="all"]').click()
    press_save()
    workbook=load_workbook(collect(out,'xlsx'))
    assert workbook['Resumen diario']['L2'].value==185
    print('Migración desde 1.0, venta conservada, PNG, PDF y XLSX guardados; selector para compartir abierto.')
