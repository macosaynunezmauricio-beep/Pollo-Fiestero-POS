const test=require('node:test');
const assert=require('node:assert/strict');
const Stock=require('../app/src/main/assets/stock.js');

test('marca varias presentaciones y permite reactivar solamente una',()=>{
  const day='2026-12-02';
  let state=Stock.toggled(null,'spaghetti',day);
  state=Stock.toggled(state,'charro',day);
  assert.deepEqual(state,{day,ids:['charro','spaghetti']});
  const restored=Stock.toggled(state,'spaghetti',day);
  assert.deepEqual(restored,{day,ids:['charro']});
  assert.deepEqual(state.ids,['charro','spaghetti']);
});
test('el cambio de día de Mérida restablece la disponibilidad',()=>{
  const before=new Date('2026-12-03T05:59:59Z'), after=new Date('2026-12-03T06:00:00Z');
  const state=Stock.toggled(null,'sopa',before);
  assert.equal(state.day,'2026-12-02');
  assert.deepEqual(Stock.idsFor(state,before),['sopa']);
  assert.deepEqual(Stock.idsFor(state,after),[]);
  assert.deepEqual(Stock.toggled(state,'arroz',after),{day:'2026-12-03',ids:['arroz']});
});
test('granel y tortillas controlan cada importe sin bloquear otras presentaciones',()=>{
  assert.equal(Stock.productId('granel-15000'),'granel');
  assert.equal(Stock.productId('granelt-2000'),'granelt');
  assert.equal(Stock.productId('pc250'),'pc250');
  assert.equal(Stock.productId('granelt-invalid'),'granelt-invalid');
  assert.ok(Stock.forGroup(1).some(p=>p.id==='granel'));
  assert.ok(Stock.forGroup(2).some(p=>p.id==='granelt'));
});
test('rechaza marcas malformadas, duplicadas y fechas imposibles',()=>{
  assert.equal(Stock.validateStored({day:'2028-02-29',ids:['granel','granelt']}),true);
  assert.equal(Stock.validateStored({day:'2026-02-29',ids:[]}),false);
  assert.equal(Stock.validateStored({day:'2026-12-02',ids:['sopa','sopa']}),false);
  assert.equal(Stock.validateStored({day:'2026-12-02',ids:['Producto inexistente']}),false);
  assert.throws(()=>Stock.toggled(null,'granel-15000','2026-12-02'));
});
test('lee y guarda disponibilidad por día, sin invertir accidentalmente una acción repetida',async()=>{
  let persisted;
  global.Storage={
    async getSetting(key){assert.equal(key,'stockDay');return persisted;},
    async updateSetting(key,apply){assert.equal(key,'stockDay');return persisted=apply(persisted);}
  };
  try{
    const day='2026-12-02';
    await Stock.load();
    await Stock.setOut('granelt',true,day);
    await Stock.setOut('granelt',true,day);
    assert.equal(Stock.isOut('granelt-2000',day),true);
    assert.equal(Stock.isOut('granel-20000',day),false);
    assert.equal(Stock.isOut('granelt-2000','2026-12-03'),false);
    await Stock.load();
    assert.equal(Stock.isOut('granelt-2000',day),true);
    await Stock.setOut('granelt',false,day);
    assert.equal(Stock.isOut('granelt-2000',day),false);
  }finally{
    delete global.Storage;
  }
});

test('agota una familia con una sola escritura, conserva otras y vence a medianoche',async()=>{
  let persisted, writes=0;
  global.Storage={
    async getSetting(){return persisted;},
    async updateSetting(key,apply){assert.equal(key,'stockDay');writes++;return persisted=apply(persisted);}
  };
  try{
    const before=new Date('2026-12-03T05:59:59Z'),after=new Date('2026-12-03T06:00:00Z');
    await Stock.setOut('spaghetti',true,before);
    await Stock.setOut('medio',true,before);
    await Stock.setGroupOut(0,true,before);
    assert.equal(writes,3);
    assert.ok(Stock.forGroup(0).every(p=>Stock.isOut(p.id,before)));
    assert.equal(Stock.isOut('spaghetti',before),true);
    assert.equal(Stock.isOut('pc250',before),false);
    assert.deepEqual(Stock.idsFor(persisted,after),[]);
    await Stock.setGroupOut(0,false,before);
    assert.deepEqual(persisted.ids,['spaghetti']);
    await Stock.setGroupOut(1,true,after);
    assert.equal(Stock.isOut('granel-15000',after),true);
    assert.equal(Stock.isOut('spaghetti',after),false);
  }finally{
    delete global.Storage;
  }
});
