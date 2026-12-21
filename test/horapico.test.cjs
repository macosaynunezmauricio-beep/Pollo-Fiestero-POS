'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const Cash=require('../app/src/main/assets/cut.js');
const Model=require('../app/src/main/assets/model.js');
const Inventory=require('../app/src/main/assets/inventory.js');
const Thermal=require('../app/src/main/assets/thermal.js');
const Backup=require('../app/src/main/assets/backup.js');
const day='2026-12-21', at=new Date(day+'T15:00:00Z');
const open=Cash.appendOpening([],{day,amount:145500},at);
function move(rows,kind,amount,label,time=at,revision=Cash.dailyRecord(rows,Model.businessDay(time)).moves?.length||0){
  return Cash.appendMove(rows,{day:Model.businessDay(time),kind,amount,label,revision},0,time);
}
const loan=move(open,'loan',30000,'  Mau  ');
const closing={day,opening:145500,openingRevision:1,cashSales:18500,gross:30500,delivery:0,orders:2,
  withdrawals:1000,counted:185000,expected:185000,difference:0,moveCount:2,moveNet:22000};
test('fondo, aporte y compra quedan separados del ingreso y del resto de retiros',()=>{
  const rows=move(loan,'buy',8000,'Tortillas');
  assert.equal(Cash.latestOpening(rows,day).amount,145500);
  assert.deepEqual(Cash.ledger(rows[0].moves),{net:22000,count:2,inflow:30000,outflow:8000});
  const saved=Cash.appendDailyClose(rows,closing,at);
  assert.equal(Cash.latestClose(saved,day).gross,30500);
  assert.equal(Cash.validateDaily(saved),true);
  assert.throws(()=>move(saved,'buy',100,'Pan'),/cierre/);
  assert.throws(()=>Cash.appendDailyClose(rows,{...closing,moveCount:1},at),/movimientos/);
  const tampered=structuredClone(saved);
  tampered[0].moves[1].amount++;
  assert.equal(Cash.validateDaily(tampered),false);
  const correction=Cash.appendOpening(rows,{day,amount:145600,reason:'Recuento'},at);
  assert.deepEqual(correction[0].moves,rows[0].moves);
});
test('se agrupa por persona, se admiten pagos parciales y el saldo pasa al día siguiente',()=>{
  const a=move(move(loan,'loan',5000,'Irene   López'),'refund',10000,'mAu');
  assert.deepEqual(Cash.balances(a,day),[{name:'Mau',amount:20000},{name:'Irene López',amount:5000}]);
  const tomorrow=new Date('2026-12-22T14:00:00Z');
  const b=Cash.appendOpening(a,{day:'2026-12-22',amount:40000},tomorrow);
  const c=move(b,'refund',20000,'Mau',tomorrow);
  assert.equal(Cash.ledger(c[1].moves).net,-20000);
  assert.deepEqual(Cash.balances(c,'2026-12-22'),[{name:'Irene López',amount:5000}]);
  assert.equal(Cash.balances(c,day).length,2);
});
test('billete por monedas, saldo insuficiente, duplicado, importe o nombre inválidos',()=>{
  assert.equal(Cash.ledger(move(loan,'swap',50000,'')[0].moves).net,30000);
  assert.throws(()=>move(loan,'buy',175501,'Tortilla'),/efectivo/);
  assert.throws(()=>move(loan,'refund',30001,'mau'),/saldo/);
  assert.throws(()=>move(loan,'loan',30000,'Mau',at,0),/otro movimiento/);
  for(const [amount,label] of [[1.5,'A'],[0,'A'],[100,'   '],[-1,'A']])assert.throws(()=>move(open,'loan',amount,label));
});
test('respaldo conserva aportes, nombre escrito y selección, sin afectar la caja anterior',async()=>{
  const data={ventas:[],clientes:[],orden:null,settings:{cashDaily:loan,rushHidden:['colado','granelt']}};
  const password='frase de muestra local';
  assert.deepEqual((await Backup.decrypt(await Backup.encrypt(data,password),password)).data,data);
  assert.equal(Inventory.validHidden(['papas','papas']),false);
  assert.equal(Inventory.validHidden(['entero']),false);
  assert.equal(Inventory.validHidden(['pc250']),false);
  assert.equal(Inventory.validHidden(['extra-'+'a'.repeat(32)]),true);
  assert.equal(Cash.validateDaily(open),true);
});
test('dos copias, mismo folio, anchos para 58 mm, sin datos de contacto ni controles ESC',()=>{
  const t={id:18,time:at.toISOString(),method:'Tarjeta',total:12000,stage:'active',
    kitchenNote:'Sin cebolla\u001b@ y picar muy bien el pollo con tijeras',deliveryPhone:'9991234567',
    items:[{...Model.editProduct('pc250'),qty:1}]};
  const [receipt,kitchen]=Thermal.copies(t,Model,c=>'$'+c/100,true);
  for(const text of [receipt,kitchen]){
    assert.match(text,/FOLIO 0018/);
    assert.match(text,/REIMPRESION/);
    assert.doesNotMatch(text,/9991234567|\u001b/);
    assert.ok(text.split('\n').every(line=>line.length<=32));
  }
  assert.match(receipt,/sin valor fiscal/);
  assert.match(kitchen,/Sin cebolla/);
  assert.match(kitchen,/1\/4 kg/);
  assert.doesNotMatch(kitchen,/120|Tarjeta/);
});
