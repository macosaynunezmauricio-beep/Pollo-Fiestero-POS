"""Capacitación, contador y relevo en Caja. Impresora y reparto ficticios."""
from os import environ
from playwright.sync_api import sync_playwright, expect

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=environ.get('CHROME_BIN'), args=['--no-sandbox'])
    p = browser.new_page(viewport={'width':1024, 'height':650},locale='es-MX')
    p.set_default_timeout(4800)
    errors = []
    p.on('pageerror',lambda e: errors.append(e.stack))
    p.add_init_script("""window.prints=0;window.sends=0;window.links=0;
      window.Termica={automatica:()=>true,imprimir:()=>{prints++;return true}};
      window.RepartoPiloto={modo:()=>'operativo',estado:()=>'listo',tieneInternet:()=>true,
        operativaPreparada:()=>true,vincular:()=>links++,enviar:()=>sends++};""")
    p.goto('http://127.0.0.1:8363')
    q=p.locator
    def tap(sel):
        q(sel).click()
    def snapshot():
        return p.evaluate("""async()=>{await pending;return [await Storage.backup(),await Storage.pilotPending(),
          prints,sends,links,order,pausedDrafts,method,view,group,lastCheckout]}""")
    tap('[data-product=medio]')
    tap('main [data-pause-draft]:visible')
    tap('[data-product=entero]')
    before=snapshot()
    tap('#navMore')
    tap('#navHelp')
    tap('[data-section=news]')
    expect(q('#learnPage')).to_contain_text('1.4.34')
    tap('[data-section=faq]')
    q('#learnSearch').fill('turbo')
    expect(q(".learnQA details:visible").first).to_contain_text("¿Qué es Hora pico?")
    tap('[data-section=errors]')
    q('#learnSearch').fill('ticket')
    expect(q('.learnQA details:visible')).to_have_count(1)
    tap('[data-section=guide]')
    tap('[data-lesson="0"]')
    tap('[data-answer="0"]')
    expect(q('#tryAgain')).to_contain_text('Intenta')
    # Recorrer las nueve lecciones con la guía, incluidos sus campos escritos.
    for n,values in enumerate([[],[],['Cambio'],[],['500'],['1455','4'],['Ana','300'],['1560'],[]]):
        if n: tap('[data-lesson="'+str(n)+'"]')
        for _ in range(12):
            if q('#sampleInput').count():
                q('#sampleInput').fill(values.pop(0))
                tap('[data-answer=input]')
            elif q('.practiceTarget').count():
                tap('.practiceTarget')
            else:
                break
        expect(q('.exercise h2')).to_contain_text('✓')
    tap('[data-section=test]')
    tap('[data-lesson="0"]')
    expect(q('.practiceTarget')).to_have_count(0)
    tap('[data-hint]')
    expect(q('.practiceCue')).to_be_visible()
    tap('[data-section=test]')
    tap('[data-free]')
    tap('[data-practice-product="0"]')
    tap('[data-practice-group="1"]')
    tap('[data-practice-product="5"]')
    tap('[data-practice=hold]')
    tap('[data-practice=part0]')
    tap('[data-practice=pay]')
    tap('[data-practice="500"]')
    expect(q('#practiceChange')).to_have_text('Cambio $195')
    tap('[data-practice=charge]')
    expect(q('[data-practice=give]')).to_be_disabled()
    tap('[data-practice=part1]')
    tap('[data-practice=give]')
    expect(q('.exercise h2')).to_contain_text('entregado')
    tap('[data-inspect]')
    tap('[data-quick-cash]:visible')
    expect(q('#inspectBar')).to_contain_text('inmediatamente')
    q('#pilotStatus').evaluate('b=>b.click()')
    assert p.evaluate('links===0 && posBack()')
    tap('[data-pay]:visible')
    q('#received').fill('200')
    tap('[data-explain]')
    tap('#finish')
    expect(q('#inspectBar')).to_contain_text('Confirma el pago')
    assert p.evaluate('posBack()')
    expect(q('#received')).to_have_value('200')
    tap('[data-close]')
    assert snapshot()==before
    print('OK · Guías, reto libre mixto y consulta conservan datos y borradores, sin impresión ni envío.')
    tap('[data-quick-cash]:visible')
    expect(q('.lastCheckout')).to_contain_text('Último cobro')
    tap('[data-product=cuarto]')
    tap('[data-quick-hold]:visible')
    expect(q('.lastPayment')).to_contain_text('0001')
    expect(q('.lastCheckout')).to_contain_text('Por cobrar')
    tap('[data-product=medio]')
    held=snapshot()
    tap('#navMore')
    tap('[data-handoff]')
    expect(q('#shiftList button')).to_have_count(2)
    expect(q('.shiftDraft')).to_contain_text('Sin folio · 2')
    expect(q('.shiftTotals')).to_contain_text('$70')
    tap('[data-shift-filter=due]')
    expect(q('#shiftList button')).to_have_count(1)
    expect(q('#shiftList')).to_contain_text('#0002')
    tap('[data-shift-filter=cook]')
    expect(q('#shiftList button')).to_have_count(2)
    tap('.checkoutFooter [data-close]')
    assert held==snapshot()
    p.reload()
    expect(q('.lastPayment')).to_contain_text('0001')
    assert p.evaluate('prints===0 && sends===0')
    # Un cobro posterior sobre un folio ya guardado debe desplazar al anterior.
    p.evaluate("""async()=>{const row=await Storage.getOrder(2);
      await commitOrderChange(row,{kind:'pay',method:'Tarjeta'});catalog();}""")
    expect(q('.lastPayment')).to_contain_text('0002')
    p.evaluate("""async()=>{const row=await Storage.getOrder(2);
      await commitOrderChange(row,{kind:'void',reason:'Prueba',refunded:true});catalog();}""")
    expect(q('.lastPayment')).to_contain_text('0001')
    tap('[data-rush=enter]')
    expect(q('[data-paid-folio="1"]')).to_be_visible()
    tap('#navMore')
    tap('#navHelp')
    expect(q('.graduated')).to_have_count(9)
    tap('[data-text="2"]')
    tap('[data-exit-help]')
    p.reload()
    expect(q('html')).to_have_attribute('data-text-size','2')
    tap('[data-rush=enter]')
    expect(q('.rushCharge')).to_be_visible()
    print('OK · Relevo de solo lectura, último cobro tras recarga, pago posterior y anulación.')
    p.evaluate("""document.body.style.fontFamily='DejaVu Sans, sans-serif';
       setPendingOrders(Array.from({length:123},(_,id)=>({id:id+1,stage:'active',time:new Date().toISOString(),items:[{...Model.products[0],qty:1}],total:18500})))""")
    for view in ['rush','caja','mostrador']:
        if view=='caja':tap('[data-rush=leave]')
        if view=='mostrador':
            tap('#navOrders')
            tap('.ordersTitle [data-open-counter]')
        for size in [0,1,2]:
            p.evaluate("n=>document.documentElement.dataset.textSize=n",size)
            for w,h in [(320,640),(375,750),(480,800),(600,960),(720,1050),(768,1024),(800,600),(960,600),(1024,600),(1280,800)]:
                p.set_viewport_size({'width':w,'height':h})
                assert p.evaluate("""() => {
                  const nav=$('#navOrders').getBoundingClientRect(),b=$('.orderCount').getBoundingClientRect();
                  return b.width>0 && b.left>=nav.left && b.right<=nav.right && b.bottom<=nav.bottom &&
                    [...document.querySelectorAll('header nav button')].every(x=>x.scrollWidth<=x.clientWidth+1 &&
                      x.getBoundingClientRect().right<=innerWidth+1) && document.documentElement.scrollWidth<=innerWidth+1;
                }"""),(view,size,w)
    assert not errors,errors
    print('OK · Contador de tres dígitos y Reparto en diez anchos y tres tamaños.')
    browser.close()
