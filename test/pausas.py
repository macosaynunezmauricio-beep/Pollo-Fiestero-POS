"""Caja principal. Datos ficticios. El transporte de reparto se deja sin conexión."""
from os import environ
from playwright.sync_api import sync_playwright, expect

URL = 'http://127.0.0.1:8363'
PAUSE = 'main [data-pause-draft]:visible'
HOLD = 'main [data-quick-hold]:visible'
RESUME = '#modal [data-resume-draft]'

def paused(q):
    q('[data-show-paused]').click()
    return q(RESUME)

errors = []

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=environ.get('CHROME_BIN'),args=['--no-sandbox'])

    def start(width=390,height=780):
        page=browser.new_page(viewport={'width':width,'height':height},locale='es-MX')
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.add_init_script("""window.RepartoPiloto={modo:()=> 'operativo',estado:()=> 'sin-vinculo',
            tieneInternet:()=>false,operativaPreparada:()=>true,vincular:()=>{},reintentarAvisos:()=>{}};""")
        page.goto(URL)
        expect(page.locator('[data-product=entero]')).to_be_visible()
        return page

    for w,h in [(320,480),(390,780),(800,600),(1024,600),(1280,800)]:
        page=start(w,h)
        q=page.locator
        for selector in ('[data-pause-draft]','[data-quick-hold]'):
            expect(q('main '+selector).first).to_be_disabled()
            expect(q('main '+selector).last).to_be_disabled()
            expect(q('main '+selector+':visible')).to_have_count(0)
        q('[data-product=medio]').click()
        for sel in [PAUSE,HOLD,'[data-quick-cash]:visible','[data-pay]:visible']:
            assert q(sel).evaluate("""e=>{
              const r=e.getBoundingClientRect();
              return r.height>=44 && r.bottom<=innerHeight && r.top>=0 &&
                e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)) &&
                document.documentElement.scrollWidth<=innerWidth;
            }"""),(w,sel)
        q(PAUSE).evaluate('b=>{b.click();b.click()}')
        expect(q('[data-show-paused]')).to_have_text('En pausa (1)')
        q('[data-product=entero]').click()
        q('[data-pay]:visible').click()
        q('#received').fill('500')
        q('#checkoutNote > summary').click()
        q('#kitchenNote').fill('Cortar en ocho')
        q('#modal [data-pause-draft]').click()
        expect(q('[data-show-paused]')).to_have_text('En pausa (2)')
        q('[data-product=dos]').click()
        expect(q(PAUSE)).to_be_disabled()
        page.wait_for_selector('body[data-draft=saved]')
        page.reload()
        expect(q('[data-show-paused]')).to_have_text('En pausa (2)')
        expect(q('[data-quick-cash]:visible')).to_contain_text('$350')
        assert page.evaluate("""async()=> !(await Storage.range()).length && !(await Storage.pilotPending()).length
           && document.documentElement.scrollWidth<=innerWidth && pendingFolios.size===0""")
        paused(q).filter(has_text='Medio pollo').click()
        expect(q('[data-quick-cash]:visible')).to_contain_text('$120')
        expect(q('[data-show-paused]')).to_have_text('En pausa (2)')
        expect(paused(q).filter(has_text='Dos pollos')).to_have_count(1)
        q('#modal .x').click()
        q(HOLD).evaluate("e=>{e.click();e.click()}")
        expect(q('.lastCheckout')).to_contain_text('Por cobrar')
        expect(q('#navOrders')).to_contain_text('1')
        assert page.evaluate("""async()=>{
          const all=await Storage.range(),[s]=all;
          return !modal.open&&all.length===1&&!Model.reportable(s)&&s.method===null&&!s.kitchenNote
            &&s.total===12000&&s.received==null&&s.change==null&&!s.paidDay&&!s.paidAt&&s.audit.length===1
            &&DailyInventory.rows([],all,s.day).find(r=>r.id==='chicken').recorded===2;
        }""")
        paused(q).filter(has_text='Pollo entero').click()
        expect(q('[data-quick-cash]:visible')).to_contain_text('$185')
        q('[data-pay]:visible').click()
        expect(q('#kitchenNote')).to_have_value('Cortar en ocho')
        expect(q('#received')).to_have_value('')
        q('#modal .x').click()
        q('#navOrders').click()
        q('[data-recent]').click()
        q('[data-recent-id="1"]').click()
        q('[data-order-action=edit]').click()
        q('[data-replace-line]').click()
        q('#editProduct').select_option('entero')
        q('[data-commit-order=edit]').click()
        expect(q('#modalTitle')).to_contain_text('Folio 0001')
        q('.x').click()
        q('#navCaja').click()
        assert page.evaluate("""async()=>view==='caja' && order.kitchenNote==='Cortar en ocho'
          && (await Storage.getOrder(1)).total===18500 && (await Storage.range()).length===1
          && (await Storage.getSetting('pausedDrafts')).length===1""")
        page.close()
    print('OK · Tres capturas, recarga, cambio de bolsa, guardado directo y corrección del folio desde Caja.')

    page=start()
    q=page.locator
    q('[data-product=entero]').click()
    q('[data-fast-delivery]:visible').click()
    q('[data-save-customer-checkout]').click()
    q('#clientName').fill('Cliente de prueba')
    q('#clientPhone').fill('9990000001')
    q('#clientColonia').fill('Esperanza')
    q('#customerForm [type=submit]').click()
    expect(q('#deliveryPhone')).to_have_value('9990000001')
    q('#deliveryPhone').fill('9990000002')
    q('#checkoutDeliveryChange > summary').click()
    q('#expectedCash').fill('500')
    q('#modal [data-pause-draft]').click()
    expect(paused(q)).to_contain_text('Cliente de prueba')
    q('#modal .x').click()
    assert page.evaluate("""async()=>{
      const copy=await Storage.backup(),d=copy.settings.pausedDrafts[0].draft;
      return !(await Storage.pilotPending()).length && !copy.ventas.length && !d.deliveryPhoneDraft
        && d.shareDeliveryPhone===false && d.expectedCashDraft==='500' && d.delivery.colonia==='Esperanza';
    }""")
    q('#navMore').click()
    q('[data-price-settings]').click()
    expect(q('#toast')).to_contain_text('en pausa')
    q('[data-product=cuarto]').click()
    q('[data-quick-cash]:visible').click()
    expect(q('.lastCheckout')).to_contain_text('$70')
    page.reload()
    paused(q).click()
    expect(q(HOLD)).to_have_text('Guardar y enviar Sin cobrar')
    expect(q('[data-quick-cash]')).to_have_count(0)
    q(HOLD).click()
    expect(q('.lastCheckout')).to_contain_text('Dirección pendiente')
    assert page.evaluate("""async()=>{
      const all=await Storage.range(),[local,remote]=all,out=await Storage.pilotPending();
      return all.length===2 && !local.customerId && !local.deliveryPhone && !local.expectedCash
        && remote.total===20000 && remote.method===null && remote.expectedCash===50000
        && remote.customerId && remote.deliveryPhone==='9990000002'
        && out.length===1 && out[0].cobrarCentavos===20000 && out[0].direccion.includes('9990000002')
        && !(await Storage.getSetting('pausedDrafts'));
    }""")
    q('[data-product=entero]').click()
    q('[data-fast-delivery]:visible').click()
    q('.x').click()
    q(HOLD).click()
    expect(q('#fileFeedback')).to_contain_text('Selecciona una colonia')
    q('#zoneSearch').fill('Villa Fontana')
    q('[data-zone=villa-fontana]').click()
    q('#deliveryPhone').fill('123')
    q('.x').click()
    q(HOLD).click()
    expect(q('#fileFeedback')).to_contain_text('teléfono')
    q('#shareDeliveryPhone').uncheck()
    q('.x').click()
    q(HOLD).click()
    expect(q('.lastCheckout')).to_contain_text('Folio 0003')
    assert page.evaluate("""async()=>{
      const s=await Storage.getOrder(3);
      return !s.deliveryPhone && s.withholdDeliveryPhone && !s.expectedCash && !s.customerId;
    }""")
    page.close()
    print('OK · El cliente, el permiso de contacto y el cambio quedan en su pedido. Solo se envía al registrar.')

    page=start()
    q=page.locator
    q('[data-product=entero]').click()
    page.evaluate("""async()=>{
      const day=Model.businessDay(new Date());
      await Stock.setOut('entero',true);
      window.realSwitch=Storage.switchDraft;
      Storage.switchDraft=async()=>{throw Error('Fallo de prueba')};
    }""")
    q(PAUSE).click()
    expect(q('#toast')).to_contain_text('sigue abierta')
    page.evaluate("()=>{Storage.switchDraft=window.realSwitch}")
    q(HOLD).click()
    expect(q('#fileFeedback')).to_contain_text('existencias')
    assert page.evaluate("async()=>!(await Storage.range()).length && (await Storage.draft()).items.length===1")
    q('.x').click()
    page.evaluate("() => Stock.setOut('entero',false)")
    q(HOLD).click()
    expect(q('.lastCheckout')).to_contain_text('Folio 0001')
    for i in range(2,8):
        q('[data-product=cuarto]').click()
        q(HOLD).click()
        expect(q('.lastCheckout')).to_contain_text('Folio '+str(i).zfill(4))
    q('#navOrders').click()
    q('[data-recent]').click()
    expect(q('[data-recent-id]')).to_have_count(5)
    assert q('[data-recent-id]').evaluate_all('els=>els.map(e=>Number(e.dataset.recentId))')==[7,6,5,4,3]
    browser.close()
    assert not errors, errors
    print('OK · Fallo de guardado, producto agotado y los cinco folios más recientes.')
