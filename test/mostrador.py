"""Mostrador de Caja. Comprueba el flujo real con seis clientes y un domicilio ficticio."""
from os import environ
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

URL='http://127.0.0.1:8363'
seed=(Path(__file__).resolve().parents[1]/'tools'/'mostrador_demo.js').read_text()
errors=[]
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=environ.get('CHROME_BIN'),args=['--no-sandbox'])

    def start(w,h):
        page=browser.new_page(viewport={'width':w,'height':h},locale='es-MX')
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.add_init_script("""window.RepartoPiloto={modo:()=> 'operativo',estado:()=> 'sin-vinculo',
            tieneInternet:()=>false,operativaPreparada:()=>true,vincular:()=>{},reintentarAvisos:()=>{}};""")
        page.goto(URL)
        page.locator('[data-product=entero]').wait_for()
        page.evaluate(seed+';demoMostrador()')
        page.reload()
        page.locator('#navOrders').click()
        page.locator('.ordersTitle [data-open-counter]').click()
        return page

    for w,h in [(320,480),(390,780),(660,360),(800,600),(1024,600)]:
        page=start(w,h)
        q=page.locator
        expect(q('[data-counter-id]')).to_have_count(6)
        expect(q('[data-counter-id="44"]')).to_contain_text('en mano')
        expect(q('[data-counter-id="42"]')).to_contain_text('Pagado')
        expect(q('[data-counter-action=give]')).to_be_disabled()
        q('[data-part=chicken]').evaluate('b=>{b.click();b.click()}')
        expect(q('[data-counter-id="46"]')).to_contain_text('Falta poc chuc')
        assert page.evaluate("""()=>{
          const queue=document.getElementById('counterQueue');
          return document.documentElement.scrollWidth<=innerWidth&&queue.clientHeight>80&&
            [...document.querySelectorAll('.counterActions button')].every(b=>{
              const r=b.getBoundingClientRect();
              return r.height>=44&&r.bottom<=innerHeight&&r.top>=0&&b.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));
            });
        }"""),(w,h)
        q('[data-counter-action=pay]').click()
        expect(q('#finish')).to_contain_text('Efectivo exacto · $305')
        q('#finish').evaluate('b=>{b.click();b.click()}')
        expect(q('[data-counter-id="46"]')).to_contain_text('Pagado')
        expect(q('[data-counter-action=give]')).to_be_disabled()
        page.reload()
        q('#navOrders').click()
        q('.ordersTitle [data-open-counter]').click()
        expect(q('[data-counter-id="46"]')).to_contain_text('Falta poc chuc')
        q('[data-part=poc]').click()
        expect(q('[data-counter-action=give]')).to_be_enabled()
        q('[data-counter-action=give]').click()
        expect(q('[data-counter-id]')).to_have_count(5)
        q('[data-counter-action=undo]').click()
        expect(q('[data-counter-id="46"]')).to_contain_text('Listo')
        assert page.evaluate("""async()=>{
          const t=await Storage.getOrder(46),rows=await Storage.range();
          return !Model.orderDates(t).delivered&&t.audit.filter(e=>e.kind==='pay').length===1&&
            t.stage==='ready'&&t.change===0&&rows.length===6&&
            Model.summarize(rows.filter(Model.reportable)).total===42500&&!(await Storage.pilotPending()).length;
        }""")
        q('[data-counter-id="41"]').click()
        q('[data-counter-action=pay]').click()
        q('[data-cash-amount="200"]').click()
        q('#finish').click()
        expect(q('#toast')).to_contain_text('Cambio $15')
        q('[data-counter-action=give]').click()
        expect(q('[data-counter-id="41"]')).to_have_count(0)
        assert q('#counterQueue').evaluate('e=>e.children[1].dataset.counterId')=='42'
        q('[data-counter-id="44"]').click()
        q('[data-counter-action=extras]').click()
        q('[data-extra-add=refresco]').click()
        expect(q('#extrasTotal')).to_have_text('Total $255')
        q('[data-extra-save]').evaluate('b=>{b.click();b.click()}')
        expect(q('[data-counter-id="44"]')).to_contain_text('$255')
        assert page.evaluate("""async()=>{
          const t=await Storage.getOrder(44);
          return t.items.length===3&&t.items[2].inHand===1&&t.total===25500&&!Model.paid(t);
        }""")
        page.close()
        print('OK · seis lugares, dos parrillas, efectivo, cambio, extras y corrección de entrega',w,h)

    page=start(390,780)
    q=page.locator
    q('[data-counter-action=new]').click()
    q('[data-product=entero]').click()
    q('[data-fast-delivery]:visible').click()
    q('#zoneSearch').fill('Villa Fontana')
    q('[data-zone=villa-fontana]').click()
    q('[data-hold]').click()
    expect(q('#navOrders')).to_contain_text('7')
    q('[data-product=medio]').click()
    q('[data-quick-hold]:visible').click()
    expect(q('#navOrders')).to_contain_text('8')
    q('[data-product=cuarto]').click()
    q('#navOrders').click()
    q('.ordersTitle [data-open-counter]').click()
    expect(q('[data-counter-id]')).to_have_count(7)
    expect(q('[data-counter-id="47"]')).to_have_count(0)
    expect(q('[data-counter-id="48"]')).to_contain_text('½ pollo')
    q('[data-counter-action=detail]').click()
    q('[data-order-action=edit]').click()
    q('[data-replace-line]').click()
    q('#editProduct').select_option('entero')
    q('[data-commit-order=edit]').click()
    expect(q('[data-counter-id="48"]')).to_contain_text('$185')
    q('[data-counter-action=extras]').click()
    q('[data-extra-add=papas]').click()
    q('.x').click()
    expect(q('[data-counter-id="48"]')).to_contain_text('$185')
    page.evaluate("""async()=>{
      const day=Model.businessDay(new Date());
      await Storage.updateSetting('inventoryDaily',()=>DailyInventory.save([],
        {day,kind:'opening',values:[{id:'papas',amount:1}]}));
    }""")
    q('[data-counter-action=extras]').click()
    q('[data-extra-add=papas]').click()
    q('[data-extra-save]').click()
    expect(q('#fileFeedback')).to_contain_text('existencias')
    q('.x').click()
    expect(q('[data-counter-id="48"]')).to_contain_text('$185')
    q('[data-counter-id="44"]').click()
    q('[data-counter-action=extras]').click()
    q('[data-extra-less=papas]').click()
    expect(q('#extrasTotal')).to_have_text('Total $230')
    q('[data-extra-save]').click()
    expect(q('[data-counter-id="44"]')).not_to_contain_text('en mano')
    q('[data-counter-action=pay]').click()
    q('[data-order-method=Tarjeta]').click()
    q('#finish').click()
    expect(q('[data-counter-id="44"]')).to_contain_text('Pagado')
    q('[data-counter-action=extras]').click()
    expect(q('[data-extra-add]')).to_have_count(0)
    q('[data-extra-more=papas]').click()
    q('[data-extra-save]').click()
    expect(q('[data-counter-id="44"]')).to_contain_text('en mano')
    q('[data-counter-action=new]').click()
    expect(q('[data-quick-cash]:visible')).to_contain_text('$70')
    assert page.evaluate("""async()=>{
      const data=await Storage.backup(),t=await Storage.getOrder(44);
      return t.total===23000&&t.method==='Tarjeta'&&t.items[1].qty===1&&t.items[1].inHand===1&&
        (await Storage.pilotPending()).length===1&&data.ventas.length===8&&
        data.orden.items[0].id==='cuarto'&&data.ventas.find(v=>v.id===44).items[1].inHand===1;
    }""")
    print('OK · siete folios de mostrador, un domicilio aislado, sustitución, existencias, tarjeta y bolsa intacta.')
    browser.close()
    assert not errors,errors
