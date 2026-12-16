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
