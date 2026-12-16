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
    expect(page.locator('#pilotStatus')).to_be_visible()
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
