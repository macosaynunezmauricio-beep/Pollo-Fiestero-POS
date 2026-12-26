from os import environ
from playwright.sync_api import sync_playwright, expect

with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=environ.get('CHROME_BIN'),args=['--no-sandbox'])
    page=browser.new_page()
    page.add_init_script("""window.RepartoPiloto={
      estado:()=> 'sin-vinculo', tieneInternet:()=>true,
      vincular:()=>{}, reintentarAvisos:()=>{}
    };""")
    page.goto('http://127.0.0.1:8363')
    expect(page.locator('#pilotStatus')).to_have_text('Reparto · Vincular')
    expect(page.locator('header .brand small')).to_contain_text('SOLO PEDIDOS FICTICIOS')
    result=page.evaluate("""async () => {
      const now=new Date(), common={day:Model.businessDay(now),time:now.toISOString(),
        items:[{...Model.products[0],qty:1}],total:18500,method:null};
      const delivery=await Storage.checkout(Model.initial({...common,orderId:'ensayo-domicilio-001',
        delivery:{type:'delivery',name:'Nombre de prueba',address:'No se comparte',phone:'9990000000',fee:0}},now));
      const pickup=await Storage.checkout(Model.initial({...common,orderId:'ensayo-mostrador-001'},now));
      const first=await Storage.pilotPending();
      const ready=await Storage.updateOrder(delivery.id,delivery.audit.length,{kind:'ready'});
      await Storage.pilotAck(first[0].id,first[0].revision);
      const pending=await Storage.pilotPending();
      const restore=await Storage.restore({ventas:[],clientes:[],settings:{}});
      return {delivery:delivery.id,pickup:pickup.id,first,pending,stage:ready.stage,restore};
    }""")
    assert result['delivery']==43 and result['pickup']==44
    assert len(result['first'])==len(result['pending'])==1
    assert result['first'][0]['estado']=='preparando' and result['stage']=='ready'
    assert result['pending'][0]['estado']=='listo' and result['pending'][0]['revision']>result['first'][0]['revision']
    assert set(result['pending'][0])=={'id','folio','estado','revision','creadoMs','cobrarCentavos'}
    assert result['restore']=={'occupied':True}
    normal=browser.new_page()
    normal.goto('http://127.0.0.1:8363')
    expect(normal.locator('#pilotStatus')).to_have_count(0)
    assert normal.evaluate("async()=> (await indexedDB.databases()).map(x=>x.name)") == ['pollo-fiestero-pos']
    print('Ensayo: domicilios, revisiones, ACK, privacidad y separación de la Caja.')

with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=environ.get('CHROME_BIN'),args=['--no-sandbox'])
    page=browser.new_page()
    page.add_init_script("""window.realEnabled=false;window.RepartoPiloto={
        modo:()=> 'operativo', estado:()=> 'sin-vinculo', tieneInternet:()=>false,
        operativaPreparada:()=>window.realEnabled, vincular:()=>{}, reintentarAvisos:()=>{}};""")
    page.goto('http://127.0.0.1:8363')
    page.locator('#navMore').click()
    expect(page.locator('#pilotStatus')).to_be_visible()
    page.locator('#closeMore').click()
    expect(page.locator('header .brand small')).to_have_text('PUNTO DE VENTA')
    r=page.evaluate("""async () => {
      const now=new Date(), common={day:Model.businessDay(now),time:now.toISOString(),
        items:[{...Model.products[0],qty:1}],total:18500,method:null,
        delivery:{type:'delivery',colonia:'Colonia ficticia 1',address:'Prueba 1',reference:'Cruce ficticio',fee:0},
        phone:'Nunca publicar',customerId:44};
      const old=await Storage.checkout(Model.initial({...common,orderId:'real-antes-001'},now));
      window.realEnabled=true;
      await Storage.updateOrder(old.id,old.audit.length,{kind:'ready'});
      const historic=await Storage.pilotPending();
      const fresh=await Storage.checkout(Model.initial({...common,orderId:'real-despues-001'},now));
      const newEvent=(await Storage.pilotPending())[0];
      await Storage.pilotAck(newEvent.id,newEvent.revision);
      const ready=await Storage.updateOrder(fresh.id,fresh.audit.length,{kind:'ready'});
      const delivered=await Storage.updateOrder(ready.id,ready.audit.length,{kind:'delivered'});
      const done=(await Storage.pilotPending())[0];
      const copy=await Storage.backup();
      return {historic,newEvent,done,dbs:(await indexedDB.databases()).map(x=>[x.name,x.version]),copy,stage:delivered.stage};
    }""")
    assert r['historic']==[]
    assert r['dbs']==[['pollo-fiestero-pos',2]]
    assert r['newEvent']['id'].startswith('caja-operativa-') and r['newEvent']['direccion']=='Prueba 1'
    assert 'phone' not in r['newEvent'] and 'customerId' not in r['newEvent']
    assert r['stage']=='delivered' and not ({'direccion','referencias','colonia'} & set(r['done']))
    assert not any('reparto-operativo' in key for key in r['copy']['settings'])
    print('Operativa: no reenvío histórico, no mezclar piloto, entrega borra domicilio del envío, sin migrar la caja.')

# Flujo real con transporte local. No escribe ni genera avisos en Firebase.
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=environ.get('CHROME_BIN'),args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':390,'height':800},locale='es-MX')
    errors=[]
    page.on("pageerror",lambda e: errors.append(str(e)))
    page.add_init_script("""window.sent=[];window.connected=true;
        window.RepartoPiloto={modo:()=> 'operativo',estado:()=> 'listo',tieneInternet:()=>connected,
        operativaPreparada:()=>true, vincular:()=>{}, reintentarAvisos:()=>{},
        enviar(token,raw){
          const event=JSON.parse(raw);sent.push(event);
          setTimeout(()=>window.pilotAck(token,event.id,event.revision,true),0);
        }};""")
    page.goto('http://127.0.0.1:8363')
    from time import monotonic,sleep
    def wait_local(expression):
        deadline=monotonic()+5
        while not page.evaluate(expression):
            assert monotonic()<deadline,(expression,errors,page.evaluate("sent"))
            sleep(.03)
    loc=page.locator
    loc('[data-product=medio]').click()
    loc('.mobileCheckout [data-fast-delivery]').click()
    loc('[data-save-customer-checkout]').click()
    loc('#clientName').fill('Cliente ficticio')
    loc('#clientPhone').fill('+52 999 000 0001')
    loc('#clientColonia').fill('Esperanza')
    loc('#customerForm [type=submit]').click()
    expect(loc('[data-zone-toggle]')).to_contain_text('Esperanza · $15')
    expect(loc('#orderAddress')).to_have_value('')
    expect(loc('#dispatchHint')).to_be_visible()
    expect(loc('#deliveryPhone')).to_have_value('9990000001')
    loc('[data-hold]').click()
    wait_local('sent.length===1')
    first=page.evaluate('sent[0]')
    assert first['estado']=='preparando' and first['cobrarCentavos']==13500
    assert first['direccion']=='Dirección pendiente · Espera a Caja\nTeléfono de entrega · 9990000001'
    assert 'Cliente ficticio' not in str(first)
    expect(loc('.lastCheckout [data-add-address]')).to_be_visible()
    loc('#navOrders').click()
    expect(loc('[data-order-filter=address]')).to_contain_text('Sin dirección · 1')
    loc('[data-order-filter=address]').click()
    loc('[data-quick-kind=ready]').click()
    wait_local('sent.length===2')
    expect(loc('[data-quick-kind=delivered]')).to_have_count(0)
    expect(loc('[data-ticket]')).to_contain_text('Listo en cocina')
    expect(loc('[data-order-filter=ready]')).to_contain_text('Listos · 0')
    second=page.evaluate('sent[1]')
    assert second['estado']=='preparando' and second['direccion'].startswith('Listo en cocina · Dirección pendiente')
    assert second['revision']==2 and first['id']==second['id']
    loc('[data-add-address]').click()
    expect(loc('#deliveryPhone')).to_have_value('9990000001')
    loc('#editAddress').fill('Calle de prueba 10')
    loc('#editReference').fill('Puerta de ejemplo')
    loc('[data-commit-order=delivery-address]').click()
    wait_local('sent.length===3')
    last=page.evaluate('sent[2]')
    assert last['id']==first['id'] and last['estado']=='listo' and last['revision']==3
    assert last['cobrarCentavos']==13500 and last['referencias']=='Puerta de ejemplo'
    sale=page.evaluate("async()=> (await Storage.range())[0]")
    assert sale['stage']=='ready' and sale['method'] is None and sale['total']==13500
    assert sale['delivery']['address']=='Calle de prueba 10' and '9990000001' not in str(sale['audit'])
    assert page.evaluate("async()=> (await Storage.customers())[0].address")==''
    assert '9990000001' not in page.evaluate("async()=> JSON.stringify((await Storage.backup()).ventas)")
    loc('[data-order-filter=ready]').click()
    loc('[data-quick-kind=delivered]').click()
    wait_local('sent.length===4')
    assert page.evaluate("sent[3].estado")=='entregado'
    assert '9990000001' not in page.evaluate("async()=>JSON.stringify([sent[3],await Storage.range()])")
    # La cajera anota primero la calle y desactiva el contacto. Sin red se
    # conserva solo la última revisión por folio hasta reconectar.
    page.evaluate("window.connected=false")
    loc('#navCaja').click()
    loc('[data-product=medio]').click()
    loc('.mobileCheckout [data-fast-delivery]').click()
    loc('#zoneSearch').fill('Villa Fontana')
    loc('#zoneList [data-zone]').click()
    loc('#orderAddress').fill('Calle de ejemplo 88')
    expect(loc('#dispatchHint')).to_be_hidden()
    loc('#deliveryPhone').fill('9990000012')
    loc('#shareDeliveryPhone').uncheck()
    loc('[data-cash-amount="500"]').click()
    loc('#finish').click()
    loc('#navOrders').click()
    loc('[data-order-filter=active]').click()
    loc('[data-quick-kind=ready]').click()
    wait_local("async()=> (await Storage.pilotPending())[0]?.estado==='listo'")
    assert page.evaluate("sent.length")==4
    page.evaluate("window.connected=true;window.dispatchEvent(new Event('online'))")
    wait_local('sent.length===5')
    event=page.evaluate('sent[4]')
    assert event['estado']=='listo' and event['direccion']=='Calle de ejemplo 88'
    assert event['cobrarCentavos']==0 and '9990000012' not in str(event)
    assert not errors,errors
    print('Reparto operativo simulado · cocina primero, dirección primero, mismo folio, contacto, privacidad y reconexión.')

    # Elegir cliente de cartera con un pedido nuevo. El cambio actualiza el mismo envío.
    loc('#navCaja').click()
    loc('[data-product=medio]').click()
    loc('.mobileCheckout [data-fast-delivery]').click()
    loc('[data-pick-customer]').click()
    loc('[data-select-customer="1"]').click()
    expect(loc('#deliveryPhone')).to_have_value('9990000001')
    loc('#orderAddress').fill('Calle de ejemplo 12')
    loc('[data-hold]').click()
    wait_local('sent.length===6')
    assert page.evaluate("sent[5].direccion.endsWith('9990000001')")
    loc('[data-last-checkout]').click()
    loc('[data-order-action=edit]').click()
    loc('[data-replace-line]').click()
    loc('#editProduct').select_option('entero')
    expect(loc('#editTotal')).to_have_text('$200')
    loc('[data-commit-order=edit]').click()
    wait_local('sent.length===7')
    assert page.evaluate("sent[6].id===sent[5].id && sent[6].cobrarCentavos===20000 && sent[6].direccion===sent[5].direccion")
    loc('[data-order-action=delivery-address]').click()
    loc('#shareDeliveryPhone').uncheck()
    loc('[data-commit-order=delivery-address]').click()
    wait_local('sent.length===8')
    assert page.evaluate("sent[7].direccion==='Calle de ejemplo 12'")
    loc('[data-last-checkout]').click()
    expect(loc('[data-order-action=send-contact]')).to_have_count(0)
    loc('[data-order-action=delivery-address]').click()
    expect(loc('#shareDeliveryPhone')).not_to_be_checked()
    loc('#shareDeliveryPhone').check()
    loc('[data-commit-order=delivery-address]').click()
    wait_local('sent.length===9')
    assert page.evaluate("sent[8].direccion===sent[5].direccion")
    loc('[data-last-checkout]').click()
    loc('[data-order-action=delivery-address]').click()
    loc('[data-commit-order=delivery-address]').click()
    wait_local('sent.length===10')
    assert page.evaluate("sent[9].revision===sent[8].revision+1 && sent[9].id===sent[8].id")
    assert not errors,errors
    print('Reparto · cliente guardado, reemplazo, exclusión de teléfono persistente y reenvío.')

    # Un folio antiguo vinculado a un cliente, sin contacto ni exclusión explícita.
    awaitable="""async()=>{
      const now=new Date(), sale={orderId:'folio-anterior-1234',customerId:1,day:Model.businessDay(now),
        time:now.toISOString(),items:[{...Model.products[0],qty:1}],total:20000,method:null,
        delivery:{type:'delivery',colonia:'Esperanza',fee:1500,address:'Calle de prueba'}};
      const saved=await Storage.checkout(Model.initial(sale,now));
      lastCheckout={saved};catalog();Pilot.pump();
    }"""
    page.evaluate(awaitable)
    wait_local('sent.length===11')
    assert page.evaluate("!sent[10].direccion.includes('9990000001')")
    loc('[data-last-checkout]').click()
    loc('[data-order-action=send-contact]').click()
    wait_local('sent.length===12')
    assert page.evaluate("sent[11].id===sent[10].id && sent[11].direccion.endsWith('9990000001')")
    expect(loc('[data-order-action=send-contact]')).to_have_count(0)
    assert not errors,errors
    print('Reparto · un folio anterior permite compartir el teléfono de su ficha sin duplicarlo.')
