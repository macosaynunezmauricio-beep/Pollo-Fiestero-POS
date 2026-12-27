'use strict';

const DailyInventory = ((model) => {
  // Integers only in storage: quarters of chicken, grams, and sale portions.
  const products=[
    {id:'chicken',name:'Pollo remojado',unit:'pollos',scale:4},
    {id:'poc',name:'Poc-chuc remojado',unit:'kg',scale:1000},
    ...model.products.filter(p=>p.group===2).map(p=>({id:p.id,name:p.name,unit:'porciones',scale:1})),
    {id:'granelt',name:'Tortillas a granel',unit:'kg',scale:1000}
  ];
  const builtIn=products.slice();
  const byId=new Map(products.map(p=>[p.id,p]));
  function syncCatalog(){
    products.splice(0,products.length,...builtIn,...model.products.filter(p=>model.customId(p.id))
      .map(p=>({id:p.id,name:p.name,unit:'porciones',scale:1})));
    byId.clear();
    for(const p of products)byId.set(p.id,p);
    sources.splice(0,sources.length,...model.products,...bulkSources);
  }
  const knownId=id=>byId.has(id)||model.customId(id);
  const actions=['opening','add','other','count'];
  const validDay=day=>typeof day==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(day)&&
    Number.isFinite(Date.parse(day+'T12:00:00Z'))&&new Date(day+'T12:00:00Z').toISOString().slice(0,10)===day;
  const max=10_000_000;
  const quantity=n=>Number.isSafeInteger(n)&&n>=0&&n<=max;
  const reasonOk=s=>typeof s==='string'&&s.trim()===s&&s.length<=180;
  const validTime=s=>typeof s==='string'&&s.length<=30&&Number.isFinite(Date.parse(s));
  const stateFor=(data,day)=>data.find(d=>d.day===day);
  function parse(id,raw){
    const p=byId.get(id),text=String(raw??'').trim().replace(',','.');
    if(!p||!/^\d{1,8}(\.\d{1,3})?$/.test(text))return null;
    const [whole,fraction='']=text.split('.');
    const divisor=10**fraction.length, numerator=Number(whole)*divisor+Number(fraction);
    const amount=numerator*p.scale/divisor;
    return quantity(amount)?amount:null;
  }
  const input=(id,n)=>n===null||n===undefined?'':String(n/byId.get(id).scale);
  const totalsFor=events=>{
    const map=new Map();
    for(const e of events){
      const row=map.get(e.id)??{opening:null,added:0,other:0,counted:null};
      if(e.kind==='opening')row.opening=e.amount;
      if(e.kind==='add')row.added+=e.amount;
      if(e.kind==='other')row.other+=e.amount;
      if(e.kind==='count')row.counted=e.amount;
      map.set(e.id,row);
    }
    return map;
  };
  function validateStored(value){
    if(!Array.isArray(value)||value.length>10_000)return false;
    const seen=new Set();
    for(const d of value){
      if(!d||!validDay(d.day)||seen.has(d.day)||!Array.isArray(d.events)||!d.events.length||d.events.length>6000)return false;
      seen.add(d.day);
      const opened=new Set(),sums=new Map();
      for(const e of d.events){
        if(!e||!knownId(e.id)||!actions.includes(e.kind)||!quantity(e.amount)||!validTime(e.at)||
          d.day>model.businessDay(new Date(e.at))||!reasonOk(e.reason))return false;
        if(e.kind==='opening'){
          if(opened.has(e.id)&&!e.reason)return false;
          opened.add(e.id);
        }else if(e.kind==='add'||e.kind==='other'){
          if(!e.amount||!opened.has(e.id)||(e.kind==='other'&&!e.reason))return false;
          const key=e.kind+':'+e.id, sum=(sums.get(key)||0)+e.amount;
          if(!quantity(sum))return false;
          sums.set(key,sum);
        }else if(!opened.has(e.id))return false;
      }
    }
    return true;
  }
  function save(data,{day,kind,values,reason='',revision},now=new Date()){
    if(!validateStored(data)||!validDay(day)||day>model.businessDay(now)||!actions.includes(kind)||
      !Array.isArray(values)||!values.length||new Set(values.map(x=>x.id)).size!==values.length)
      throw new Error('Revisa la fecha y las cantidades de existencias.');
    reason=String(reason).trim();
    if(!reasonOk(reason))throw new Error('El motivo no puede superar 180 caracteres.');
    const prior=stateFor(data,day),past=prior?.events??[],old=totalsFor(past);
    if(revision!==undefined&&revision!==past.length)throw new Error('Las existencias cambiaron. Cierra y vuelve a abrir el registro.');
    const events=[];
    for(const {id,amount} of values){
      const p=byId.get(id), previous=old.get(id);
      if(!p||!quantity(amount))throw new Error('Revisa las cantidades de existencias.');
      if(kind==='opening'&&previous?.opening===amount||kind==='count'&&previous?.counted===amount)continue;
      if(kind!=='opening'&&previous?.opening==null)throw new Error('Registra primero la existencia inicial de '+p.name+'.');
      if(kind==='opening'&&previous?.opening!=null&&!reason)throw new Error('Anota un motivo para corregir la existencia inicial.');
      if((kind==='add'||kind==='other')&&!amount)throw new Error('Escribe una cantidad mayor a cero para '+p.name+'.');
      if(kind==='other'&&!reason)throw new Error('Anota el motivo de la salida.');
      events.push({id,kind,amount,reason,at:now.toISOString()});
    }
    if(!events.length)throw new Error('No hay cambios para guardar.');
    const next={day,events:[...past,...events]};
    const result=prior?data.map(x=>x===prior?next:x):[...data,next];
    if(!validateStored(result))throw new Error('El registro excede el límite de cantidades o movimientos.');
    return result;
  }
  function lineQty(line){
    const qty=line.qty;
    if(!Number.isSafeInteger(qty)||qty<=0)return null;
    const catalog=model.products.find(p=>p.id===line.id);
    if(catalog?.group===0)return ['chicken',catalog.quarters*qty];
    if(catalog?.group===1||line.id?.startsWith('granel-')){
      const grams=Number.isSafeInteger(line.grams)&&line.grams>0?line.grams:catalog?.grams;
      return grams?['poc',grams*qty]:null;
    }
    if(line.id?.startsWith('granelt-')){
      return Number.isSafeInteger(line.grams)&&line.grams>0?['granelt',line.grams*qty]:null;
    }
    return (catalog?.group===2||model.customId(line.id))?[line.id,qty]:null;
  }
  // Cada folio conserva sus propias reglas. Al corregir cantidades se vuelve
  // a calcular el consumo, sin añadir líneas de venta ni cambiar importes.
  const bulkSources=[{id:'granel',name:'Poc-chuc a granel (por porción)'},
    {id:'granelt',name:'Tortillas a granel (por porción)'}];
  const sources=[...model.products,...bulkSources];
  const sourceId=id=>id.startsWith('granel-')?'granel':id.startsWith('granelt-')?'granelt':id;
  function validRules(rules){
    const seen=new Set();
    return Array.isArray(rules)&&rules.length<=(sources.length+100)*(products.length+100)&&rules.every(r=>{
      if(!r||(!sources.some(p=>p.id===r.from)&&!model.customId(r.from))||(!products.slice(2).some(p=>p.id===r.id)&&!model.customId(r.id))||
        r.from===r.id||!quantity(r.amount)||!r.amount||seen.has(r.from+':'+r.id))return false;
      seen.add(r.from+':'+r.id);
      return true;
    });
  }
  // Si la tienda solo configuró los incluidos de un entero, una pareja
  // automática conserva esos consumos. Las reglas explícitas de dos mandan.
  function rulesFor(items,rules){
    const fallback=items.some(p=>p.autoPairs&&p.id==='dos')&&!rules.some(r=>r.from==='dos');
    return rules.filter(r=>items.some(p=>sourceId(p.id)===r.from)||fallback&&r.from==='entero');
  }
  function usage(items,rules=[]){
    const quantities=new Map();
    const add=(id,n)=>quantities.set(id,(quantities.get(id)||0)+n);
    for(const line of items){
      const value=lineQty(line);
      if(!value)continue;
      add(...value);
      const fallback=line.autoPairs&&line.id==='dos'&&!rules.some(r=>r.from==='dos');
      const source=fallback?'entero':sourceId(line.id);
      for(const r of rules)if(r.from===source)add(r.id,(fallback?line.autoPairs*2:line.qty)*r.amount);
    }
    return quantities;
  }
  function shortages(rows,items,rules){
    const used=usage(items,rules);
    const short=rows.filter(r=>r.opening!==null&&used.has(r.id)&&used.get(r.id)>r.expected);
    return {used,short};
  }
  function tally(orders,day){
    const used=new Map();
    for(const order of orders){
      if(order.day!==day||model.stage(order)==='void')continue;
      // Lo que el cliente ya tomó se vende una sola vez y dejó el mostrador.
      const held=new Map();
      for(const p of order.items??[]){
        const n=model.inHand(p);
        if(!n)continue;
        const [id,amount]=lineQty({...p,qty:n})||[];
        if(id)held.set(id,(held.get(id)||0)+amount);
      }
      for(const [id,amount] of usage(order.items??[],order.includedRules)){
        const row=used.get(id)??{recorded:0,pending:0,folios:new Set()};
        row.recorded+=amount;
        if(order.notebook)row.fromNotebook=(row.fromNotebook||0)+amount;
        if(['active','ready'].includes(model.stage(order)))row.pending+=amount-(held.get(id)||0);
        if(Number.isSafeInteger(order.id)&&order.id>0)row.folios.add(order.id);
        used.set(id,row);
      }
    }
    return used;
  }
  function rows(data,orders,day){
    const stock=totalsFor(stateFor(data,day)?.events??[]),used=tally(orders,day);
    return products.map(p=>{
      const s=stock.get(p.id)??{opening:null,added:0,other:0,counted:null};
      const u=used.get(p.id)??{recorded:0,pending:0,folios:new Set()};
      const expected=s.opening===null?null:s.opening+s.added-s.other-u.recorded;
      // Un apartado ya no se ofrece, pero sigue físicamente hasta la entrega.
      const physical=expected===null?null:expected+u.pending;
      return {id:p.id,...s,recorded:u.recorded,...(u.fromNotebook?{fromNotebook:u.fromNotebook}:{}),pending:u.pending,folios:[...u.folios].sort((a,b)=>a-b),
        expected,physical,difference:physical===null||s.counted===null?null:s.counted-physical};
    });
  }
  const relevant=r=>r.opening!==null||r.recorded>0;
  const stats=rs=>({
    unstarted:rs.filter(r=>r.recorded>0&&r.opening===null).length,
    uncounted:rs.filter(r=>r.opening!==null&&r.counted===null).length,
    differences:rs.filter(r=>r.difference!==null&&r.difference!==0||r.expected!==null&&r.expected<0).length
  });
  function validateSnapshot(s,day){
    if(!s||s.day!==day||!validDay(s.day)||!Array.isArray(s.rows)||!s.rows.length||s.rows.length>builtIn.length+100)return false;
    const ids=new Set();
    for(const r of s.rows){
      if(!r||!knownId(r.id)||ids.has(r.id)||!relevant(r)||!(r.opening===null||quantity(r.opening))||
        ![r.added,r.other].every(quantity)||!(r.counted===null||quantity(r.counted))||
        ![r.recorded,r.pending].every(x=>Number.isSafeInteger(x)&&x>=0)||r.pending>r.recorded||
        (r.fromNotebook!==undefined&&(!Number.isSafeInteger(r.fromNotebook)||r.fromNotebook<0||r.fromNotebook>r.recorded-r.pending))||
        !Array.isArray(r.folios)||r.folios.length>10000||!r.folios.every((n,i)=>Number.isSafeInteger(n)&&n>0&&(!i||n>r.folios[i-1])))return false;
      const expected=r.opening===null?null:r.opening+r.added-r.other-r.recorded;
      // Hasta la 1.4.17 el corte comparaba contra el disponible. Preservarlo intacto.
      const physical=expected===null?null:expected+r.pending;
      const legacy=r.physical===undefined;
      if((!legacy&&r.physical!==physical)||r.expected!==expected||
        r.difference!==(expected===null||r.counted===null?null:r.counted-(legacy?expected:physical))||
        (r.opening===null&&(r.counted!==null||r.added||r.other)))return false;
      ids.add(r.id);
    }
    return true;
  }
  const validHidden=ids=>Array.isArray(ids)&&ids.length<=builtIn.length+100&&new Set(ids).size===ids.length&&
    ids.every(id=>typeof id==='string'&&(builtIn.slice(2).some(p=>p.id===id)||model.customId(id)));
  return {products,byId,sources,validHidden,syncCatalog,validRules,rulesFor,usage,shortages,parse,input,validateStored,stateFor,save,rows,relevant,stats,validateSnapshot};
})(typeof module==='undefined'?Model:require('./model.js'));
if(typeof module!=='undefined')module.exports=DailyInventory;
