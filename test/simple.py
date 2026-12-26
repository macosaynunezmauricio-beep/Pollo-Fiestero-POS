"""Caja 1.4.33. Venta, navegación y continuidad en teléfono y tablet."""
from os import environ
from playwright.sync_api import sync_playwright, expect

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=environ.get('CHROME_BIN'),args=['--no-sandbox'])
    errors=[]
    for w,h in [(320,640),(360,740),(390,820),(800,600),(1024,600),(1280,800)]:
        p=browser.new_page(viewport=dict(width=w,height=h),locale='es-MX')
        p.set_default_timeout(5000)
        p.on('pageerror',lambda e:errors.append(str(e)))
        p.goto('http://127.0.0.1:8363')
        q=p.locator

        def tap(selector):
            q(selector).click()

        expect(q('[data-product=entero]')).to_be_visible()
        expect(q('header nav button')).to_have_count(3)
        expect(q('#navHist')).to_be_hidden()
        expect(q('[data-show-paused]')).to_have_count(0)
        tap('[data-start-day]')
        expect(q('#shiftCash')).to_be_visible()
        tap('#modal .x')
        tap('[data-opening-later]')
        p.reload()
        expect(q('[data-product=entero]')).to_be_visible()
        expect(q('[data-start-day]')).to_have_count(0)
        assert q('[data-product]').evaluate_all("""cards=>cards.length===5 && cards.every(c=>{
          const r=c.getBoundingClientRect();
          return r.height>=44 && r.bottom<=innerHeight && c.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
        })"""),w
        tap('[data-product=entero]')
        tap('#navMore')
        expect(q('#moreMenu')).to_be_visible()
        assert p.evaluate("posBack() && !document.querySelector('#moreMenu').open && count()===1")
        tap('[data-group="2"]')
        tap('[data-product=spaghetti]')
        tap('[data-product=spaghetti]')
        expect(q('[data-quick-cash]:visible')).to_contain_text('$235')
        expect(q('[data-pay]:visible')).to_have_text('Otros pagos y cambio')
        tap('[data-review-cart]:visible')
        expect(q('#checkoutTotal')).to_have_text('$235')
        tap('#modal .x')
        tap('[data-pay]:visible')
        tap('[data-cash-amount="500"]')
        expect(q('#checkoutStatus')).to_have_text('Cambio $265')
        tap('#finish')
        expect(q('.lastCheckout')).to_contain_text('Cambio $265')
        tap('#navOrders')
        expect(q('.ordersTitle [data-open-counter]')).to_be_visible()
        tap('[data-recent]')
        expect(q('[data-recent-id]')).to_have_count(1)
        tap('#modal .x')
        tap('#navCaja')
        tap('[data-product=cuarto]')
        tap('[data-fast-delivery]:visible')
        expect(q('#zoneSearch')).to_be_visible()
        tap('#modal .x')
        expect(q('[data-quick-cash]')).to_have_count(0)
        tap('[data-fast-delivery]:visible')
        tap('[data-delivery-type=pickup]')
        tap('#modal .x')
        expect(q('[data-quick-cash]:visible')).to_contain_text('$70')
        assert p.evaluate("""async()=>{
          const rows=await Storage.range(),t=rows[0];
          return rows.length===1 && t.total===23500 && t.received===50000 && t.change===26500 &&
            count()===1 && orderTotal()===7000 && !orderDelivery() && document.body.scrollWidth<=innerWidth;
        }"""),w
        p.close()
    browser.close()
    assert not errors,errors
    print('OK · Menú, apertura, cinco presentaciones visibles, venta con cambio, últimos folios y entrega en seis tamaños.')
