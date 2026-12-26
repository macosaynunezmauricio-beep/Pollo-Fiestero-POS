"""Cobro de mostrador en la caja local, con dinero y ventas de prueba."""
from os import environ
from playwright.sync_api import sync_playwright, expect

URL = 'http://127.0.0.1:8363'
QUICK = '[data-quick-cash]:visible'

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=environ.get('CHROME_BIN'), args=['--no-sandbox'])
    errors = []
    for width, height in [(320, 480), (390, 780), (800, 600), (1024, 600), (1280, 800)]:
        page = browser.new_page(viewport={'width': width, 'height': height}, locale='es-MX')
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto(URL)
        q = page.locator
        fast = q(QUICK)
        expect(fast).to_be_disabled()
        for item in ('dos', 'entero', 'cuarto'):
            q('[data-product='+item+']').click()
        expect(fast).to_have_accessible_name('Efectivo exacto Cobrar $605')
        assert page.evaluate("""() => {
            const b=[...document.querySelectorAll('[data-quick-cash]')].find(e=>e.offsetWidth);
            const r=b.getBoundingClientRect();
            return r.top>=0 && r.bottom<=innerHeight && r.height>=44
                && document.documentElement.scrollWidth<=innerWidth
                && b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
        }"""), width
        fast.evaluate('e=>{e.click(); e.click()}')
        expect(q('.lastCheckout')).to_contain_text('$605')
        expect(q('[data-last-deliver]')).to_be_visible()
        expect(fast).to_be_disabled()
        assert page.evaluate("""async()=>{
          const sales=await Storage.range(), [s]=sales, totals=Model.summarize(sales.filter(Model.reportable));
          return sales.length===1 && s.audit.length===1 && s.method==='Efectivo' && s.received===60500
            && s.change===0 && s.paidDay===s.day && Model.stage(s)==='active' && !s.reparto
            && s.items.length===3 && totals.payments.Efectivo===60500 && totals.quarters===13
            && totals.total===60500 && !(await Storage.draft()) && !modal.open && !count();
        }"""), width
        q('[data-last-deliver]').click()
        expect(q('.lastCheckout')).to_contain_text('Entregada')
        q('#navMore').click()
        q('#navHist').click()
        expect(q('#chargedReceipts [data-ticket="1"]')).to_contain_text('$605')
        page.reload()
        expect(q(QUICK)).to_be_disabled()
        assert page.evaluate("""async()=>{
          const sales=await Storage.range();
          return sales.length===1 && Model.stage(sales[0])==='delivered'
            && Model.summarize(sales).total===60500;
        }""")
        page.close()
    print('OK: cinco tamaños, doble toque, un folio de $605, 13 cuartos, entrega y recarga.')

    page = browser.new_page(viewport={'width': 390, 'height': 790}, locale='es-MX')
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(URL)
    q = page.locator
    fast = q(QUICK)
    q('[data-product=entero]').click()
    q('.mobileBag').click()
    q('#received').fill('500')
    q('#checkoutNote > summary').click()
    q('#kitchenNote').fill('Cortar en ocho')
    q('[data-method=Tarjeta]').click()
    q('#modal .x').click()
    q('[data-product=medio]').click()
    expect(fast).to_contain_text('$305')
    q('[data-undo-unit]:visible').click()
    expect(fast).to_contain_text('$185')
    page.evaluate("""() => {
      window.realCheckout=Storage.checkout;
      Storage.checkout=async()=>{throw Error('Fallo de prueba')};
    }""")
    fast.click()
    expect(q('#toast')).to_contain_text('La orden sigue abierta')
    expect(fast).to_be_enabled()
    assert page.evaluate("""async()=>!(await Storage.range()).length && (await Storage.draft()).items.length===1""")
    page.evaluate('() => { Storage.checkout=window.realCheckout; }')
    fast.click()
    expect(q('.lastCheckout')).to_contain_text('$185')
    assert page.evaluate("""async()=>{
      const [s]=await Storage.range();
      return s.method==='Efectivo' && s.received===18500 && !s.change && s.kitchenNote==='Cortar en ocho';
    }""")
    q('[data-product=cuarto]').click()
    q('[data-fast-delivery]:visible').click()
    q('#modal .x').click()
    expect(q('[data-quick-cash]')).to_have_count(0)
    page.evaluate('() => finish(true,orderTotal())')
    assert page.evaluate("async()=>(await Storage.range()).length===1 && count()===1")
    page.reload()
    expect(q('.mobileBag')).to_be_enabled()
    expect(q('[data-quick-cash]')).to_have_count(0)
    print('OK: conserva nota y borrador, ignora pago previo, excluye domicilio sin colonia.')
    page.close()

    page = browser.new_page(viewport={'width': 1024, 'height': 600}, locale='es-MX')
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(URL)
    q = page.locator
    fast = q(QUICK)
    q('[data-product=entero]').click()
    page.evaluate("""async()=>{
      const day=Model.businessDay(new Date());
      await Storage.updateSetting('inventoryDaily',()=>DailyInventory.save([],{
        day,kind:'opening',values:[{id:'chicken',amount:4}]
      }));
      await Stock.setOut('entero',true);
    }""")
    fast.click()
    expect(q('#fileFeedback')).to_contain_text('No se registró el cobro')
    assert page.evaluate('async()=>!(await Storage.range()).length')
    q('#modal .x').click()
    page.evaluate("() => Stock.setOut('entero',false)")
    fast.click()
    expect(q('.lastCheckout')).to_contain_text('$185')
    q('[data-product=cuarto]').click()
    fast.click()
    expect(q('#checkoutStock [data-shortage=chicken]')).to_be_visible()
    assert page.evaluate("""async()=> (await Storage.range()).length===1
        && (await Storage.draft()).items[0].id==='cuarto'""")
    expect(q('#finish')).to_be_enabled()
    assert not errors, errors
    print('OK: agotado y faltante pasan a revisión. El efectivo y el borrador siguen intactos.')
    page.close()

    for width in (390, 1024):
        page = browser.new_page(viewport={'width':width,'height':750},locale='es-MX')
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto(URL)
        q=page.locator
        q('[data-product=medio]').click()
        q('[data-pay]:visible').click()
        q('[data-hold]').click()
        q('[data-last-checkout]').click()
        q('[data-order-action=edit]').click()
        save=q('[data-commit-order=edit]')
        if width==390:
            q('[data-edit-step="-1"]').click()
            expect(save).to_be_disabled()
            expect(q('#editPaymentHint')).to_contain_text('reemplazo')
            expect(q('#modalBody')).not_to_contain_text('Anular')
        else:
            q('[data-replace-line]').click()
            expect(save).to_be_disabled()
            q('[data-cancel-replace]').click()
            expect(q('[data-edit-qty]')).to_have_value('1')
            q('[data-replace-line]').click()
        q('#editProduct').select_option('entero')
        expect(q('#editTotal')).to_have_text('$185')
        expect(save).to_be_enabled()
        assert page.evaluate("async()=>(await Storage.range())[0].total===12000")
        save.click()
        expect(q('#modalTitle')).to_contain_text('Folio 0001')
        expect(q('.badge.unpaid')).to_be_visible()
        assert page.evaluate("""async()=>{
            const all=await Storage.range(), [s]=all, audit=s.audit;
            const stock=DailyInventory.rows([],all,s.day).find(r=>r.id==='chicken');
            return all.length===1 && s.id===1 && s.total===18500 && !Model.paid(s)
              && s.items.length===1 && s.items[0].id==='entero' && stock.recorded===4
              && audit.length===2 && audit[1].kind==='edit' && audit[1].before.total===12000
              && Model.summarize(all.filter(Model.reportable)).total===0;
        }""")
        q('[data-order-action=pay]').click()
        q('[data-commit-order=pay]').click()
        expect(q('.badge.paid')).to_be_visible()
        assert page.evaluate("async()=>Model.summarize(await Storage.range()).payments.Efectivo===18500")
        page.close()
    assert not errors,errors
    print('OK: medio por entero en el mismo folio, pendiente hasta cobrar, inventario y bitácora.')
    browser.close()
