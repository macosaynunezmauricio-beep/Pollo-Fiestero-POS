"""Pruebas sin conexión con datos ficticios de caja."""
from os import environ
from playwright.sync_api import sync_playwright, expect

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=environ.get('CHROME_BIN'), args=['--no-sandbox'])
    errors = []
    for w,h in [(320,568),(390,780),(1024,720)]:
        page = browser.new_page(viewport={'width':w,'height':h},locale='es-MX')
        page.clock.set_fixed_time("2026-12-18T19:00:00Z")
        page.on('pageerror',lambda e: errors.append(str(e)))
        page.goto('http://127.0.0.1:8363')
        q = page.locator
        expect(q('[data-product=entero]')).to_be_visible()
        page.evaluate("""async()=>{
          const {customer}=await Storage.saveCustomer({name:'Ágata Prueba',phone:'0000007654'});
          async function seed(n,day,qty,paid,extra={},closed=false){
            const now=new Date(day+'T18:30:00Z');
            const t=Model.initial({orderId:'orden-'+n,day,time:now.toISOString(),
              total:18500*qty,items:[{...Model.products[0],qty:qty}],method:paid?'Efectivo':null,
              received:paid?18500*qty:null,change:paid?0:null,...extra},now,closed);
            return Storage.checkout(t);
          }
          await seed(1,'2026-12-18',1,false,{customerId:customer.id,
            delivery:{type:'delivery',colonia:'Chuminópolis',address:'Calle de prueba',fee:0},deliveryPhone:'0000004158'});
          await seed(2,'2026-12-18',2,true,{},true);
          await seed(3,'2026-12-16',1,true,{},true);
          await seed(4,'2026-12-15',3,true,{},true);
          await seed(5,'2026-12-08',1,true,{},true);
          await seed(6,'2026-12-09',1,false);
        }""")
        page.reload()
        q('#navOrders').click()
        q('[data-order-filter=ready]').click()
        expect(q('[data-order-filter=ready]')).to_have_attribute('aria-pressed','true')
        for term,folio in [('agata','1'),('CHUMINOPOLIS','1'),('prueba chumi','1'),
                           ('+52 000 000 7654','1'),('4158','1'),('#0002','2'),('folio 6','6')]:
            q('#orderSearch').fill(term)
            expect(q('#ordersBody [data-ticket]')).to_have_attribute('data-ticket',folio)
            expect(q('#orderSearch')).to_be_focused()
            assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
        expect(q('[data-quick-pay="6"]')).to_be_visible()
        expect(q('.quickOrder')).to_have_count(0)
        for term in ['#0003','<img src=x>']:
            q('#orderSearch').fill(term)
            expect(q('.orderMatch')).to_contain_text('Sin coincidencias')
        q('#clearOrders').click()
        expect(q('[data-order-filter=ready]')).to_have_attribute('aria-pressed','true')
        q('#navMore').click()
        q('#navHist').click()
        q('[data-history-tab=trend]').click()
        expect(q('.trendTotal strong')).to_have_text('$1,110')
        expect(q('.insightGrid b')).to_have_text(['3','$370','12–13 h'])
        expect(q('.comparison')).to_contain_text('+500')
        expect(q('.productRank b')).to_have_text('6')
        expect(q('.productRank .rise')).to_have_text('+5')
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
        q('[data-cut-day="2026-12-15"]').click()
        expect(q('#day')).to_have_value('2026-12-15')
        expect(q('[data-history-tab=cut]')).to_have_attribute('aria-pressed','true')
        page.close()
    browser.close()
    assert not errors,errors
print('OK · Pedidos entre estados, teléfono, colonia, folio, ventas, hora pico y acceso al corte.')
