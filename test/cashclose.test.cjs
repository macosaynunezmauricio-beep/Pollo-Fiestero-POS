'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const Close=require('../app/src/main/assets/cut.js');

const now=new Date('2026-12-04T00:00:00.000Z');
const sameDay={day:'2026-12-03',start:'08:00',end:'12:59'};
const afternoon={day:'2026-12-03',start:'13:00',end:'17:00'};
const initial={...sameDay,cashSales:40000,gross:60000,delivery:5000,orders:4,
  opening:15000,withdrawals:5000,counted:49000,expected:50000,difference:-1000};
const later={...initial,...afternoon};
test('turno sigue la fecha de Mérida y la hora de cobro, con minutos extremos inclusivos',()=>{
  assert.deepEqual(Close.local('2026-12-03T05:59:59.999Z'),{day:'2026-12-02',time:'23:59'});
  assert.deepEqual(Close.local('2026-12-03T06:00:00.000Z'),{day:'2026-12-03',time:'00:00'});
  const sales=[
    {id:1,time:'2026-12-03T01:00:00.000Z',paidAt:'2026-12-03T14:00:00.000Z'},
    {id:2,time:'2026-12-03T18:59:59.999Z'},
    {id:3,time:'2026-12-03T19:00:00.000Z'},
    {id:4,time:'2026-12-03T13:59:59.999Z'},
    {id:5,time:'no es fecha'},
  ];
  assert.deepEqual(Close.inRange(sales,sameDay).map(x=>x.id),[1,2]);
  assert.deepEqual(Close.inRange(sales,afternoon).map(x=>x.id),[3]);
  assert.deepEqual(Close.inRange(sales,{...sameDay,start:'13:00'}),[]);
});
test('cierre no permite futuro, fechas inexistentes ni rangos inversos',()=>{
  assert.equal(Close.canClose({...sameDay,end:'18:00'},now),true);
  assert.equal(Close.canClose({...sameDay,end:'18:01'},now),false);
  assert.equal(Close.canClose({...sameDay,day:'2026-12-04'},now),false);
  assert.equal(Close.canClose({...sameDay,day:'2026-02-30'},now),false);
  assert.equal(Close.canClose({...sameDay,start:'12:00',end:'11:00'},now),false);
  assert.throws(()=>Close.append([],{...initial,end:'18:05'},now),/futuro/);
});
test('los turnos no se superponen; corregir exige motivo y preserva el cierre previo',()=>{
  const first=Close.append([],initial,now);
  assert.equal(first[0].revision,1);
  assert.equal(first[0].reason,'');
  const two=Close.append(first,later,now);
  assert.equal(two.length,2);
  assert.equal(first.length,1);
  assert.throws(()=>Close.append(two,{...initial,end:'13:00'},now),/coincide/);
  assert.throws(()=>Close.append(two,initial,now),/por qué/);
  const revised=Close.append(two,{...initial,counted:50000,difference:0,reason:'  Reconteo  '},now);
  assert.equal(revised.length,3);
  assert.equal(revised[0].counted,49000);
  assert.equal(revised[0].difference,-1000);
  assert.equal(Close.latest(revised,initial).reason,'Reconteo');
  assert.equal(Close.latest(revised,initial).revision,2);
  assert.equal(Close.latest(revised,later).revision,1);
  assert.ok(Close.validateStored(revised));
});
test('el respaldo rechaza totales inconsistentes, duplicados y una corrección sin original',()=>{
  const [row]=Close.append([],initial,now);
  assert.ok(Close.validateStored([]));
  assert.ok(Close.validateStored([row]));
  assert.equal(Close.validateStored({}),false);
  assert.equal(Close.validateStored([row,{...row}]),false);
  assert.equal(Close.validateStored([{...row,counted:0}]),false);
  assert.equal(Close.validateStored([{...row,revision:2,reason:'Corrección'}]),false);
  assert.equal(Close.validateStored([row,{...row,start:'12:58',end:'15:00'}]),false);
  assert.equal(Close.validateStored([{...row,savedAt:'2026-12-03T15:00:00Z'}]),false);
  const cents=Close.append([],{...initial,counted:0,difference:-50000},now);
  assert.equal(cents[0].counted,0);
});

const dailyDay='2026-12-03';
const openTime=new Date('2026-12-03T14:00:00Z');
const closeTime=new Date('2026-12-04T00:00:00Z');
const opening={day:dailyDay,amount:15000};
const dailyFields={day:dailyDay,cashSales:40000,gross:60000,delivery:5000,orders:4,opening:15000,openingRevision:1,
  withdrawals:5000,counted:49000,expected:50000,difference:-1000};
test('apertura diaria explícita, incluidos cero confirmado y ninguna apertura automática',()=>{
  assert.equal(Close.latestOpening([],dailyDay),null);
  assert.throws(()=>Close.appendDailyClose([],dailyFields,closeTime),/apertura/);
  assert.throws(()=>Close.appendOpening([],{...opening,amount:0},openTime),/Confirma/);
  const zero=Close.appendOpening([],{...opening,amount:0,zeroConfirmed:true},openTime);
  assert.equal(Close.latestOpening(zero,dailyDay).amount,0);
  assert.ok(Close.validateDaily(zero));
  assert.throws(()=>Close.appendOpening([],{...opening,day:'2026-12-04'},openTime),/futura/);
  const previous=Close.appendOpening([],{...opening,day:'2026-12-02'},openTime);
  assert.deepEqual(Close.suggestOpening(previous,dailyDay),{day:'2026-12-02',amount:15000});
  assert.equal(Close.latestOpening(previous,dailyDay),null);
  assert.equal(Close.suggestOpening(previous,'2026-12-02'),null);
});
test('habrá un solo cierre diario y correcciones auditadas; una nueva apertura no cambia el cierre viejo',()=>{
  const open=Close.appendOpening([],opening,openTime);
  const closed=Close.appendDailyClose(open,dailyFields,closeTime);
  const version=Close.latestClose(closed,dailyDay);
  assert.deepEqual(version,{...Object.fromEntries(Object.entries(dailyFields).filter(([k])=>k!=='day')),
    savedAt:closeTime.toISOString(),revision:1,reason:''});
  assert.equal(open[0].closes.length,0);
  assert.throws(()=>Close.appendDailyClose(closed,dailyFields,closeTime),/corriges el cierre/);
  assert.throws(()=>Close.appendOpening(closed,{...opening,amount:14000},closeTime),/corriges la apertura/);
  const revisedOpening=Close.appendOpening(closed,{...opening,amount:14000,reason:' Se contó un billete dos veces '},closeTime);
  assert.equal(Close.latestOpening(revisedOpening,dailyDay).revision,2);
  assert.equal(Close.latestClose(revisedOpening,dailyDay).opening,15000);
  assert.throws(()=>Close.appendDailyClose(revisedOpening,{...dailyFields,reason:'Otra versión'},closeTime),/fondo.*cambió/);
  const revised=Close.appendDailyClose(revisedOpening,{...dailyFields,opening:14000,openingRevision:2,
    expected:49000,difference:0,reason:' Apertura corregida '},closeTime);
  assert.equal(revised[0].closes.length,2);
  assert.equal(revised[0].closes[0].difference,-1000);
  assert.equal(revised[0].closes[1].reason,'Apertura corregida');
  assert.equal(Close.latestClose(revised,dailyDay).difference,0);
  assert.ok(Close.validateDaily(revised));
  assert.equal(Close.validateDaily([...revised,...revised]),false);
  assert.equal(Close.validateDaily([{...revised[0],openings:revised[0].openings.slice(0,1)}]),false);
});
test('el cierre incluye cobros antes de las 8 y después de las 4, sin arrastrar otra fecha',()=>{
  const payments=[
    {id:1,time:'2026-12-03T13:27:00.000Z'},                 // 7:27 local
    {id:2,time:'2026-12-03T16:15:00.000Z'},                 // Durante el turno
    {id:3,time:'2026-12-03T16:30:00.000Z',paidAt:'2026-12-03T22:01:00.000Z'}, // 16:01 local
    {id:4,time:'2026-12-04T05:59:59.999Z'},                 // 23:59 local
    {id:5,time:'2026-12-04T06:00:00.000Z'},                 // Otro día
    {id:6,time:'2026-12-03T05:59:59.999Z'},                 // Día anterior
  ];
  assert.deepEqual(Close.inRange(payments,{day:dailyDay,start:'00:00',end:'23:59'}).map(s=>s.id),[1,2,3,4]);
});

test('el cierre conserva el total y conteo a domicilio sin imponerlos a los cortes viejos',()=>{
  const opened=Close.appendOpening([],opening,openTime);
  const old=Close.appendDailyClose(opened,dailyFields,closeTime);
  assert.equal(Close.latestClose(old,dailyDay).deliveryGross,undefined);
  assert.ok(Close.validateDaily(old));
  const deliveryFields={...dailyFields,deliveryCount:2,deliveryGross:27500};
  const saved=Close.appendDailyClose(old,{...deliveryFields,reason:'Agregar desglose'},closeTime);
  assert.equal(Close.latestClose(saved,dailyDay).deliveryGross,27500);
  assert.equal(Close.latestClose(saved,dailyDay).deliveryCount,2);
  assert.equal(Close.latestClose(saved,dailyDay).delivery,5000);
  assert.ok(Close.validateDaily(JSON.parse(JSON.stringify(saved))));
  for(const invalid of [{deliveryCount:5},{deliveryGross:65000},{deliveryGross:4999},{deliveryCount:undefined}]){
    assert.throws(()=>Close.appendDailyClose(opened,{...deliveryFields,...invalid},closeTime),/Revisa/);
  }
});
