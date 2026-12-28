"""Porciones, atajo de 1½ y resumen de Hora pico en teléfono y tablet."""
from os import environ
from playwright.sync_api import sync_playwright, expect

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=environ.get('CHROME_BIN'),args=['--no-sandbox'])
    for w,h in [(320,640),(390,800),(800,600),(1024,600),(1280,800)]:
        p=browser.new_page(viewport=dict(width=w,height=h),locale='es-MX')
        errors=[]
        p.on('pageerror',lambda e:errors.append(str(e)))
        p.set_default_timeout(5000)
        p.goto('http://127.0.0.1:8363')
        q=p.locator
        def tap(selector):
            q(selector).click()
        def keys():
            return q('[data-product]').evaluate_all('cards=>cards.map(c=>c.dataset.product)')
        def positions():
            return q('[data-product]').evaluate_all('cards=>cards.map(c=>[c.offsetLeft,c.offsetTop,c.offsetWidth,c.offsetHeight])')
        def check_fit(selector):
            assert q(selector).evaluate_all("""buttons=>buttons.length && buttons.every(b=>
              b.clientWidth>0 && b.scrollWidth<=b.clientWidth+2 && b.clientHeight>=42)"""),(w,selector)
        pair='[data-product=unoMedio]'
        exact='[data-quick-cash]:visible'
        expect(q(pair)).to_be_visible()
        assert keys()==['entero','dos','medio','cuarto','tres','unoMedio']
        assert q('.grid .portion b').all_text_contents()==['1','2','½','¼','¾','1½']
        expect(q('.grid img')).to_have_count(0)
        check_fit('[data-product]')
        before=positions()
        tap(pair)
        assert positions()==before,w
        expect(q('.grid .quantity')).to_have_count(1)
        expect(q(pair+' .quantity')).to_have_text('×1')
        expect(q(exact)).to_contain_text('$305')
        expect(q('#bag .sum')).to_have_count(0)
        expect(q('#bag .bagLines .row')).to_have_count(2)
        check_fit(exact)
        assert q(exact).evaluate('b=>b.getBoundingClientRect().bottom<=innerHeight+1'),w
        tap('[data-review-cart]:visible')
        tap('#paymentCart [data-id=medio][data-delta="-1"]')
        tap('#modal .x')
        expect(q(pair+' .quantity')).to_have_count(0)
        expect(q('[data-product=entero] .quantity')).to_have_text('×1')
        expect(q(exact)).to_contain_text('$185')
        tap('[data-group="1"]')
        assert keys()==['pc250','pc500','pc750','pc1000','granel']
        expect(q('.grid img')).to_have_count(0)
        check_fit('[data-product]')
        tap('[data-group="2"]')
        expect(q('[data-product=spaghetti] img')).to_be_visible()
        tap('[data-rush=enter]')
        expect(q('#rushLedger')).to_have_count(0)
        tap('[data-rush-item=unoMedio]')
        expect(q('[data-rush-item=unoMedio] [data-units]')).to_have_text('×1')
        if w<=390:
            p.evaluate("document.documentElement.dataset.textSize='2'")
            assert q('[data-rush-item=unoMedio]').evaluate("""key=>{
              const label=key.querySelector('.portion').getBoundingClientRect()
              const n=key.querySelector('[data-units]').getBoundingClientRect()
              return n.top>=label.bottom && n.right<=key.getBoundingClientRect().right
            }"""),w
            p.evaluate("document.documentElement.dataset.textSize='0'")
        expect(q('[data-rush-item=entero] [data-units]')).to_have_text('×1')
        expect(q('[data-rush-pay="0"] b')).to_have_text('Cobrar $470')
        expect(q('[data-rush-pay]')).to_have_count(3)
        check_fit('[data-rush-pay]')
        check_fit('[data-rush=summary]')
        tap('[data-undo-unit]')
        expect(q('[data-rush-item=unoMedio] [data-units]')).to_be_empty()
        expect(q('[data-rush-pay="0"] b')).to_have_text('Cobrar $185')
        tap('[data-rush-pay="0"]')
        expect(q('[data-last-checkout]')).to_contain_text('$185')
        tap('[data-rush=summary]')
        expect(q('#rushLedger')).to_contain_text('Efectivo · 1$185')
        expect(q('#rushStock')).to_be_visible()
        expect(q('[data-print-settings]')).to_be_visible()
        tap('.rushSold summary')
        expect(q('.rushSold')).to_contain_text('1 × Pollo entero')
        tap('#modal .x')
        assert p.evaluate("async()=> (await Storage.range()).length===1 && count()===0")
        assert not errors,errors
        p.close()
        print('OK · porciones, desglose, edición, promoción y resumen',w,h)
    browser.close()
