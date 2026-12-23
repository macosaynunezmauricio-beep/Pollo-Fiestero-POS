'use strict';
// La libreta es un resumen de cobros por día. Nunca entra al almacén de folios.
const Notebook=((model,inventory)=>{
  const format='PF-LIBRETA-1',maximum=128*1024;
  const validMoney=n=>Number.isSafeInteger(n)&&n>=0&&n<=99999999999;
  const validQty=n=>Number.isInteger(n)&&n>=0&&n<=9999;
  const dateOK=(day,today)=>model.allowedPaymentDay({day:'2000-01-01'},day,today);
  const fail=message=>{throw new Error(message);};
  function fields(v,keys){
    if(!v||typeof v!=='object'||Array.isArray(v))fail('Revisa el formato del archivo de libreta.');
    const bad=Object.keys(v).find(k=>!keys.includes(k));
    if(bad!==undefined)fail('Campo desconocido en la libreta · '+bad.slice(0,50));
  }
  function pesos(n){
    if(typeof n!=='number'||!/^\d{1,9}(\.\d{1,2})?$/.test(String(n)))fail('Escribe los importes en pesos, con dos decimales como máximo.');
    return Math.round(n*100);
  }
  function line(id,qty,price){
    if(!validQty(qty))fail('Revisa las cantidades. Usa números enteros de 0 a 9999.');
    const p=id==='granel'?model.bulk(price):id==='granelt'?model.bulkTortillas(price):
      model.products.find(x=>x.id===id);
    if(!p)fail(id==='granel'||id==='granelt'?'Revisa el importe de cada porción a granel.':'Producto desconocido · '+String(id).slice(0,60));
    const amount=price===undefined?p.price:price;
    if(!validMoney(amount)||amount<100||amount>9999999)fail('Revisa el precio de '+p.name+'.');
    return {id:p.id,name:p.name,price:amount,qty,group:p.group,quarters:p.quarters,grams:p.grams};
  }
  function parse(text,today=model.businessDay(new Date())){
    if(typeof text!=='string'||!text.trim()||text.length>maximum)fail('Elige el archivo de libreta o pega su contenido. Máximo 128 KB.');
    let data;
    try{
      const raw=text.trim();
      data=JSON.parse(raw);
      // JSON.parse por sí solo descartaría la primera de dos claves iguales.
      const keys=raw.match(/"(?:[^"\\]|\\.)*"\s*:/g)||[];
      const count=v=>v&&typeof v==='object'?(Array.isArray(v)?0:Object.keys(v).length)+Object.values(v).reduce((n,x)=>n+count(x),0):0;
      if(keys.length!==count(data))throw new Error();
    }catch{fail('Archivo ilegible o con campos repetidos. Usa el JSON completo que recibiste en el chat.');}
    fields(data,['formato','fecha','productos','pagos','envios','total','dudas']);
    if(data.formato!==format)fail('Usa un archivo PF-LIBRETA-1. La foto se envía al chat.');
    if(!dateOK(data.fecha,today))fail('La fecha de la hoja es inválida o futura.');
    if(!Array.isArray(data.productos)||!data.productos.length||data.productos.length>300)fail('Revisa la lista de productos de la libreta.');
    const items=data.productos.map(p=>{
      fields(p,['id','cantidad','precio']);
      if(typeof p.id!=='string')fail('Falta identificar un producto.');
      return line(p.id,p.cantidad,p.precio===undefined?undefined:pesos(p.precio));
    });
    if(new Set(items.map(p=>p.id)).size!==items.length)fail('Hay productos repetidos. Agrupa las rayas de cada presentación en una línea.');
    const payments=data.pagos===undefined?{}:data.pagos;
    fields(payments,['efectivo','tarjeta','transferencia']);
    const split={};
    for(const m of model.methods){
      const v=payments[m.toLowerCase()];
      split[m]=v==null?null:pesos(v);
    }
    const doubts=data.dudas===undefined?[]:data.dudas;
    if(!Array.isArray(doubts)||doubts.length>40||doubts.some(s=>typeof s!=='string'||!s.trim()||s.length>200))
      fail('Revisa la lista de dudas de la hoja.');
    return {day:data.fecha,items,split,fees:data.envios===undefined?0:pesos(data.envios),
      control:data.total==null?null:pesos(data.total),doubts};
  }
  const idOf=p=>p.id.startsWith('granelt-')?'granelt':p.id.startsWith('granel-')?'granel':p.id;
  function check({items,split,fees,control}){
    if(!items.length||items.length>300||items.some(p=>!p.qty))fail('Agrega las ventas cobradas de la hoja.');
    if(new Set(items.map(p=>p.id)).size!==items.length)fail('Agrupa las líneas repetidas antes de guardar.');
    const total=model.total(items)+fees;
    if(!validMoney(fees)||!validMoney(total)||!total)fail('Revisa los importes de la libreta.');
    if(control!=null&&control!==total)fail('El total anotado en la hoja no coincide. Revisa los productos y envíos.');
    if(!model.methods.every(m=>validMoney(split[m])))fail('Completa los tres métodos de pago. Usa 0 donde no hubo cobros.');
    if(model.methods.reduce((n,m)=>n+split[m],0)!==total)fail('Los pagos deben sumar el total de la hoja.');
    return total;
  }
  const latest=(rows=[],day)=>{for(let i=rows.length-1;i>=0;i--)if(rows[i].day===day)return rows[i];};
  function active(rows=[],day){
    const days=new Map();
    for(const r of rows)if(!day||r.day===day)days.set(r.day,r);
    return [...days.values()].filter(r=>!r.removed);
  }
  function context(rows,orders,day){
    const prior=latest(rows,day);
    const real=orders.filter(t=>model.stage(t)!=='void'&&(t.day===day||model.saleDay(t)===day)).sort((a,b)=>a.id-b.id);
    const paid=real.filter(t=>model.reportable(t)&&model.saleDay(t)===day);
    const stamp=JSON.stringify([prior?.revision||0,...real.map(t=>[t.id,t.audit?.length,t.total,t.method,t.day,model.saleDay(t)])]);
    return {prior,real,paid,stamp};
  }
  function signature({items,split,fees}){
    return JSON.stringify([items.map(p=>[p.id,p.qty,p.price,p.grams]).sort((a,b)=>a[0].localeCompare(b[0])),
      model.methods.map(m=>split[m]),fees]);
  }
  function append(rows,orders,rules,draft,now=new Date()){
    const {day,stamp,reason='',replace,mixed,removed=false}=draft;
    if(!dateOK(day,model.businessDay(now)))fail('Revisa la fecha de la libreta.');
    const ctx=context(rows,orders,day),prior=ctx.prior;
    if(ctx.stamp!==stamp)fail('Cambió el día. Vuelve a abrir la libreta para revisar los datos actuales.');
    if(prior&&!prior.removed&&(!replace||!reason.trim()||reason.trim().length>160))
      fail('Confirma la corrección y escribe el motivo.');
    const info={day,savedAt:now.toISOString(),revision:(prior?.revision||0)+1,reason:reason.trim().slice(0,160)};
    let entry;
    if(removed){
      if(!prior||prior.removed)fail('No hay una libreta que retirar.');
      entry={...info,removed:true};
    }else{
      if(ctx.real.length&&!mixed)fail('Revisa los folios de la tablet y confirma que son ventas distintas.');
      const items=draft.items.map(p=>line(idOf(p),p.qty,p.price));
      const total=check({...draft,items});
      entry={...info,notebook:true,items,fees:draft.fees,split:Object.fromEntries(model.methods.map(m=>[m,draft.split[m]])),
        total,includedRules:inventory.rulesFor(items,rules)};
      if(prior&&!prior.removed&&signature(prior)===signature(entry))fail('Esa hoja ya está guardada. No se duplicó.');
    }
    const result=[...rows,entry];
    if(!validate(result))fail('No se pudo validar el registro de libreta.');
    return result;
  }
  function validate(rows){
    if(!Array.isArray(rows)||rows.length>10000)return false;
    const map=new Map();
    try{
      for(const r of rows){
        const previous=map.get(r.day);
        if(typeof r.savedAt!=='string'||!Number.isFinite(Date.parse(r.savedAt))||!dateOK(r.day,model.localDay(r.savedAt))||
          r.revision!==(previous?.revision||0)+1||typeof r.reason!=='string'||r.reason.length>160||
          (previous&&!previous.removed&&!r.reason.trim()))return false;
        map.set(r.day,r);
        const base=['day','revision','savedAt','reason'];
        if(r.removed===true){
          fields(r,[...base,'removed']);
          if(!previous||previous.removed)return false;
          continue;
        }
        fields(r,[...base,'notebook','items','total','split','fees','includedRules']);
        fields(r.split,model.methods);
        if(r.notebook!==true||!inventory.validRules(r.includedRules)||!Array.isArray(r.items)||r.total!==check(r))return false;
        for(const p of r.items){
          fields(p,['id','name','qty','price','group','quarters','grams']);
          if(!validQty(p.qty)||!validMoney(p.price)||p.price<100||p.price>9999999||
            typeof p.name!=='string'||!p.name.trim()||p.name.length>200||/[<>]/.test(p.name)||
            !Number.isSafeInteger(p.grams)||p.grams<0||p.grams>1000000)return false;
          const id=idOf(p),catalog=model.products.find(x=>x.id===p.id);
          if(id==='granel'||id==='granelt'){
            if(p.id!==id+'-'+p.price||p.group!==(id==='granel'?1:2)||p.quarters!==0||!p.grams||
              !(id==='granel'?model.bulk(p.price):model.bulkTortillas(p.price)))return false;
          }else if(model.customId(p.id)){
            if(p.group!==2||p.grams!==0||p.quarters!==0)return false;
          }else if(!catalog||p.group!==catalog.group||p.grams!==catalog.grams||p.quarters!==catalog.quarters)return false;
        }
      }
      return true;
    }catch{return false;}
  }
  return {format,maximum,parse,line,idOf,check,latest,active,context,signature,append,validate};
})(typeof Model==='undefined'?require('./model.js'):Model,typeof DailyInventory==='undefined'?require('./inventory.js'):DailyInventory);
if(typeof module!=='undefined')module.exports=Notebook;
