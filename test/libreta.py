"""Libreta diaria, cobros reales y revisión local en Caja."""
import json
from os import environ
from pathlib import Path
from tempfile import TemporaryDirectory
from openpyxl import load_workbook
from playwright.sync_api import sync_playwright, expect

URL='http://127.0.0.1:8363/'
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=environ.get('CHROME_BIN'),args=['--no-sandbox'])
    p=browser.new_page(viewport={'width':1024,'height':600},locale='es-MX')
    p.set_default_timeout(6000)
    errors=[]
    p.on('pageerror',lambda e:errors.append(e.stack))
    p.add_init_script("""window.prints=0;window.sends=0;
      window.Termica={automatica:()=>true,imprimir:()=>{prints++;return true}};
      window.RepartoPiloto={modo:()=>'operativo',estado:()=>'listo',tieneInternet:()=>true,
        operativaPreparada:()=>true,vincular:()=>{},enviar:()=>sends++};""")
    p.goto(URL)
    q=p.locator
    tap=p.click
    tap('[data-product=medio]')
    tap('[data-quick-cash]:visible')
    expect(q('.lastCheckout')).to_contain_text('$120')
    tap('[data-product=cuarto]')
    tap('#navMore')
    tap('#navHist')
    tap('[data-book=open]')
    day=p.evaluate('selectedDay')
    def keep():
        return p.evaluate("""async()=>{await pending;return [await Storage.range(),await Storage.draft(),
            await Storage.pilotPending(),order,pausedDrafts,prints,sends,lastCheckout]}""")
    before=keep()
    sheet={'formato':'PF-LIBRETA-1','fecha':day,'productos':[
        {'id':'dos','cantidad':1},{'id':'entero','cantidad':1},{'id':'cuarto','cantidad':1}],
        'pagos':{'tarjeta':200,'transferencia':0},'dudas':['¿Un cuarto? <b>Revisar</b>']}
    raw=json.dumps(sheet,ensure_ascii=False)
    q('#bookFile').set_input_files({'name':'hoja.json','mimeType':'application/json','buffer':raw.encode()})
    expect(q('#bookTotal')).to_contain_text('$605')
    assert q('.bookWarn b b').count()==0 and '<b>Revisar</b>' in q('#bookReview').inner_text()
    expect(q('.bookWarn').first).to_contain_text('$120')
    for width,height in [(320,480),(800,600),(1024,600)]:
        p.set_viewport_size({'width':width,'height':height})
        assert p.evaluate("""()=>[...document.querySelectorAll('.checkoutScroll,.checkoutFooter,.bookWrap')].every(el=>
            el.scrollWidth<=el.clientWidth+1&&(el.id==='bookReview'||el.getBoundingClientRect().bottom<=innerHeight+1))"""),width
    tap('[data-book=cash]')
    expect(q('#bookEfectivo')).to_have_value('405')
    p.check('#bookConfirm')
    expect(q('[data-book=save]')).to_be_disabled()
    p.check('#bookMixed')
    p.check('#bookDoubt0')
    expect(q('[data-book=save]')).to_be_enabled()
    assert keep()==before
    q('[data-book=save]').evaluate('el=>{el.click();el.click()}')
    expect(q('.summary strong')).to_have_text('$725')
    expect(q('#drawerCashSales')).to_have_text('$525')
    metrics=q('.inventoryPanel [data-inv-result=chicken] .invMetrics')
    expect(metrics).to_contain_text('En folios 0.5 pollos')
    expect(metrics).to_contain_text('En libreta 3.25 pollos')
    assert keep()==before
    assert p.evaluate("""async()=>{const all=await Storage.activity(),day=selectedDay,info=Reports.insights(Reports.period(day,'week'),all,day,Model);
        const row=DailyInventory.rows([],all,day).find(x=>x.id==='chicken');
        const file=await Backup.encrypt(await Storage.backup(),'clave-de-prueba');
        const data=(await Backup.decrypt(file,'clave-de-prueba')).data;
        return row.recorded===15&&row.folios.length===1&&all.length===2&&info.count===1&&info.average===12000&&
          data.ventas.length===1&&data.settings.libretas.length===1&&data.settings.libretas[0].total===60500}"""
    )
    tap('#openExport')
    with TemporaryDirectory() as folder:
        with p.expect_download() as d:
            tap('[data-excel=day]')
        path=Path(folder)/'ventas.xlsx'
        d.value.save_as(path)
        wb=load_workbook(path)
        assert wb['Resumen diario']['L2'].value==725 and wb['Resumen diario']['B2'].value==1
        assert wb['Resumen diario']['I2'].value==525 and wb['Libreta']['G2'].value==605
        assert wb['Ventas'].max_row==2 and wb['Pedidos por origen'].max_row==2 and wb['Detalle por producto'].max_row==5
    tap('#modal .x')
    tap('[data-history-tab=trend]')
    expect(q('.trendTotal strong')).to_have_text('$725')
    tap('[data-history-tab=cut]')
    tap('[data-book=detail]')
    tap('[data-book=open]')
    # El selector nativo entrega bloques base64, incluso con caracteres multibyte partidos.
    p.evaluate("""raw=>{const bytes=new TextEncoder().encode(raw);let i=0;
      window.Archivos={readBackupChunk:()=>i<bytes.length?btoa(String.fromCharCode(bytes[i++])):'',
                       closeBackup:()=>{delete window.Archivos}};
      window.cajaBackupPicked(true)}""",raw)
    tap('[data-book=cash]')
    expect(q('#bookBalance')).to_contain_text('ya está guardada')
    expect(q('[data-book=save]')).to_be_disabled()
    tap('#modal .x')
    tap('[data-book=detail]')
    tap('[data-book=edit]')
    p.fill('[data-book-id=cuarto] [data-bqty]','2')
    expect(q('#bookBalance')).to_contain_text('Faltan $70')
    tap('[data-book=cash]')
    p.fill('#bookReason','Había dos rayas')
    for name in ['Mixed','Replace','Confirm']:
        p.check('#book'+name)
    tap('[data-book=save]')
    expect(q('.summary strong')).to_have_text('$795')
    assert before==keep()
    p.reload()
    tap('#navMore')
    tap('#navHist')
    expect(q('.summary strong')).to_have_text('$795')
    tap('[data-book=detail]')
    tap('#modal details:last-of-type > summary')
    p.fill('#bookReason','Fecha equivocada')
    tap('[data-book=remove]')
    expect(q('.summary strong')).to_have_text('$120')
    assert p.evaluate("async()=>(await Storage.getSetting('libretas')).length")==3
    tap('[data-book=open]')
    tap('[data-book=manual]')
    tap('[data-book=add]')
    tap('[data-book=cash]')
    p.check('#bookMixed')
    p.check('#bookConfirm')
    tap('[data-book=save]')
    expect(q('.summary strong')).to_have_text('$305')
    assert p.evaluate("""async()=>{const day=selectedDay,ctx=await Storage.notebookDay(day);
      const open=CashClose.appendOpening([],{day,amount:145500});
      const v=drawerValues(day,{withdrawals:'',counted:'1760'},await Storage.activity(),open[0].openings[0]);
      const {cut,...fields}=v;
      await Storage.updateSetting('cashDaily',()=>CashClose.appendDailyClose(open,{...fields,...cut,day,openingRevision:1}));
      try{await Storage.notebookDay(day,{day,stamp:ctx.stamp,removed:true,replace:true,reason:'Tarde'});return false;}
      catch(e){return e.message.includes('cierre')&&v.orders===1&&v.gross===30500&&cut.difference===0;}}""")
    assert not errors,errors
    browser.close()
    print('OK · libreta, folios, visor, existencias, archivo, respaldo, corrección, retiro y cierre')
