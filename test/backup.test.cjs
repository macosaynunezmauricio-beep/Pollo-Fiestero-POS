const test=require('node:test');
const assert=require('node:assert/strict');
const Backup=require('../app/src/main/assets/backup.js');
const Model=require('../app/src/main/assets/model.js');
const phrase='Frase de prueba local';
const time='2026-12-02T20:00:00.000Z';
const items=[{...Model.bulk(15000),qty:1}];
const sale=Model.initial({orderId:'prueba-folio',customerId:2,items,total:15000,time,day:'2026-12-02',method:'Efectivo'},new Date(time));
const copy={ventas:[{...sale,id:27}],clientes:[{id:2,name:'Cliente local',phone:'9990000000',address:'Calle privada'}],orden:{id:'borrador-2',items}};
test('respaldo cifra los datos y conserva folios, clientes, orden y bitácora',async()=>{
  const a=await Backup.encrypt(copy,phrase), b=await Backup.encrypt(copy,phrase);
  assert.notDeepEqual(a,b);
  assert.ok(!Buffer.from(a).includes('Calle privada'));
  assert.deepEqual((await Backup.decrypt(a,phrase)).data,copy);
  await assert.rejects(Backup.decrypt(a,'Contraseña incorrecta'),/incorrecta/);
  a[a.length-1]^=1;
  await assert.rejects(Backup.decrypt(a,phrase),/dañado/);
});
test('se rechazan formatos, contraseñas cortas y copias con folios duplicados',async()=>{
  await assert.rejects(Backup.decrypt(new TextEncoder().encode('{}'),phrase),/compatible/);
  await assert.rejects(Backup.encrypt(copy,'123'),/12/);
  await assert.rejects(Backup.encrypt({...copy,ventas:[copy.ventas[0],copy.ventas[0]]},phrase),/válidos/);
});
test('una copia conserva dos pausas y evita recuperar un folio o borrador dos veces',async()=>{
  const row=id=>({at:Date.parse(time),draft:{id,items,kitchenNote:'Cortar aparte'}});
  const saved=rows=>({...copy,settings:{pausedDrafts:rows}});
  const valid=saved([row('pausa-1'),row('pausa-2')]);
  const bytes=await Backup.encrypt(valid,phrase);
  assert.deepEqual((await Backup.decrypt(bytes,phrase)).data,valid);
  for(const invalid of [[row('pausa-1'),row('pausa-2'),row('pausa-3')],
      [row('borrador-2')],[row('prueba-folio')],[row('misma'),row('misma')],
      [{at:1,draft:{id:'incompleto',items:[]}}]]){
    await assert.rejects(Backup.encrypt(saved(invalid),phrase),/ajustes/);
  }
});
