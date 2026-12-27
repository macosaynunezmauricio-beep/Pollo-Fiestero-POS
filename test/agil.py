"""Prueba local. Atajos de pollo, cobro adicional y entregas en la misma Caja."""
from os import environ
from playwright.sync_api import sync_playwright, expect

errors = []
with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=environ.get('CHROME_BIN'),args=['--no-sandbox'])
    for w,h in [(320,480),(800,600),(1024,600)]:
        page=browser.new_page(viewport={'width':w,'height':h},locale='es-MX')
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.add_init_script("""window.RepartoPiloto={modo:()=> 'operativo',estado:()=> 'sin-vinculo',
            tieneInternet:()=>false,operativaPreparada:()=>true,vincular:()=>{},reintentarAvisos:()=>{}};""")
        page.goto('http://127.0.0.1:8363')
        q=page.locator
        def tap(selector):
            q(selector).click(timeout=5000)
        pair='[data-product=unoMedio]'
        exact='[data-quick-cash]:visible'
        expect(q(pair)).to_contain_text('$305')
        tap(pair)
        expect(q(exact)).to_contain_text('$305')
        tap('[data-undo-unit]:visible')
        expect(q(exact)).to_be_disabled()
        tap(pair)
        tap(exact)
        expect(q('.lastCheckout')).to_contain_text('$305')
        tap('[data-last-deliver]')
        expect(q('#pickupUndo [data-reopen-local="1"]')).to_be_visible()
        assert q(exact).evaluate("b=>b.getBoundingClientRect().bottom<=innerHeight")
        tap('#pickupUndo [data-reopen-local="1"]')
        expect(q('[data-last-deliver]')).to_be_visible()
        assert page.evaluate("""async()=>{const a=await Storage.getOrder(1);return a.stage==='active'&&a.items.length===2&&
            Model.summarize([a]).quarters===6&&a.total===30500&&a.audit.at(-1).kind==='pickup-reopen'}""")
        for sku in ['entero','entero','entero','cuarto']:
            tap('[data-product='+sku+']')
        expect(q(exact)).to_contain_text('$605')
        tap(exact)
        expect(q('.lastCheckout')).to_contain_text('$605')
        tap('[data-last-checkout]')
        tap('[data-charge-extra]')
        tap('[data-plus-extra=platano]')
        q('#extraReceived').fill('30')
        expect(q('[data-confirm-extra]')).to_be_disabled()
        q('#extraReceived').fill('50')
        expect(q('#extraBalance')).to_contain_text('Cambio $15')
        tap('[data-extra-method=Tarjeta]')
        expect(q('[data-confirm-extra]')).to_contain_text('$35')
        assert page.evaluate("""()=>document.documentElement.scrollWidth<=innerWidth&&
          document.querySelector('#modal').scrollWidth<=document.querySelector('#modal').clientWidth+1&&
          document.querySelector('#modal').scrollLeft===0&&
          document.querySelector('#modalTitle').getBoundingClientRect().left>=document.querySelector('#modal').getBoundingClientRect().left&&
          document.querySelector('[data-confirm-extra]').getBoundingClientRect().bottom<=innerHeight"""),w
        q('[data-confirm-extra]').evaluate('b=>{b.click();b.click()}')
        expect(q('#modal')).not_to_be_visible()
        expect(q('.lastCheckout')).to_contain_text('Tarjeta · $35')
        tap('#navOrders')
        tap('.ordersTitle [data-open-counter]')
        expect(q('#needChicken')).to_have_text('4¾')
        expect(q('#needPoc')).to_have_text('0.000 kg')
        expect(q('#needPay')).to_have_text('0')
        tap('[data-counter-id="2"]')
        tap('[data-part=all]')
        expect(q('#needGive')).to_have_text('1')
        expect(q('#needChicken')).to_have_text('1½')
        tap('[data-counter-action=extras]')
        tap('[data-extra-charge]')
        tap('[data-plus-extra=refresco]')
        q('#extraReceived').fill('100')
        tap('[data-confirm-extra]')
        expect(q('[data-counter-id="2"]')).to_contain_text('$665')
        assert page.evaluate("""async()=>{
          const rows=await Storage.range(),t=await Storage.getOrder(2),report=Model.summarize(rows);
          return rows.length===2&&report.quarters===19&&report.sides===2&&report.total===97000&&
            report.payments.Efectivo===93500&&report.payments.Tarjeta===3500&&
            t.stage==='ready'&&t.extraPayments.length===2&&t.extraPayments[1].change===7500&&
            t.received===60500&&t.change===0&&t.items[0].id==='dos'&&!(await Storage.pilotPending()).length;
        }""")
        tap('#navOrders')
        tap('[data-order-filter=ready]')
        tap('[data-quick-id="2"][data-quick-kind=delivered]')
        tap('#pickupUndo [data-reopen-local="2"]')
        expect(q('[data-quick-id="2"][data-quick-kind=delivered]')).to_be_visible()
        tap('#navCaja')
        tap('[data-rush=enter]')
        tap('[data-rush-item=unoMedio]')
        tap('[data-rush-pay="1"]')
        expect(q('[data-last-checkout]')).to_contain_text('$305')
        tap('[data-last-deliver]')
        tap('#pickupUndo [data-reopen-local="3"]')
        expect(q('[data-last-deliver]')).to_be_visible()
        assert page.evaluate("""async()=>{const t=await Storage.getOrder(3);return t.stage==='active'&&
          t.method==='Tarjeta'&&t.total===30500&&(await Storage.range()).length===3}""")
        page.close()
        assert not errors,errors
        print('OK · 1½, promoción, dos extras con pago propio, producción y entregas',w,h)
    browser.close()
