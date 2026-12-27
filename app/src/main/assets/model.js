'use strict';
const Model = (() => {
  // Prices are integer centavos. Weight is recorded to the nearest gram.
  const groups = ['Pollo', 'Poc-chuc', 'Complementos'];
  const methods = ['Efectivo', 'Tarjeta', 'Transferencia'];
  const rows = [
    ['entero','Pollo entero',185,0,4], ['dos','Dos pollos',350,0,8],
    ['medio','Medio pollo',120,0,2], ['cuarto','Cuarto de pollo',70,0,1],
    ['tres','Tres cuartos de pollo',150,0,3], ['pc250','¼ kg de poc-chuc',120,1,250],
    ['pc500','½ kg de poc-chuc',205,1,500], ['pc750','¾ kg de poc-chuc',280,1,750],
    ['pc1000','Kilo de poc-chuc',370,1,1000],
    ['salchicha','Salchicha asada',25,2], ['asadas','Cebollas asadas',25,2],
    ['curtida','Cebolla curtida',25,2], ['spaghetti','Spaghetti rojo',25,2],
    ['papas','Papas cambray adobadas',25,2], ['colado','Frijol colado',30,2],
    ['charro','Frijoles charros ½ litro',35,2], ['charro4','Frijoles charros ¼ litro',20,2],
    ['crema','Crema de ajo',35,2],
    ['platano','Plátano frito',35,2], ['arroz','Arroz',20,2],
    ['sopa','Sopa',30,2], ['salsa-tomate-pollo','Salsa de tomate (pollos)',15,2],
    ['salsa-tomate-poc','Salsa de tomate (poc-chuc)',15,2],
    ['salsa-verde','Salsa verde',15,2], ['refresco','Refresco',25,2]
  ];
  const baseProducts = rows.map(([id,name,price,group,units]) => ({
    id,name,price:price*100,group,image:group===1?'cerdo':id,
    quarters:group===0?units:0, grams:group===1?units:0
  }));
  const products=[...baseProducts];
  const catalogKey='productCatalog';
  const priceOk=n=>Number.isSafeInteger(n)&&n>=100&&n<=9999999;
  const customId=id=>typeof id==='string'&&/^extra-[a-f0-9]{32}$/.test(id);
  const cleanName=s=>String(s??'').trim().replace(/\s+/g,' ');
  const nameKey=s=>cleanName(s).normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
  let catalogConfig;
  const defaultCatalog=()=>({prices:{},extras:[]});
  function validCatalog(value){
    if(!value||!value.prices||typeof value.prices!=='object'||Array.isArray(value.prices)||
      !Array.isArray(value.extras)||value.extras.length>100)return false;
    const names=new Set([...baseProducts.map(p=>nameKey(p.name)),nameKey('Tortillas a granel'),nameKey('Poc-chuc a granel')]),ids=new Set();
    if(!Object.entries(value.prices).every(([id,n])=>priceOk(n)&&(id==='granelt'||baseProducts.some(p=>p.id===id))))return false;
    const bands=['pc250','pc500','pc750','pc1000'].map(id=>value.prices[id]??baseProducts.find(p=>p.id===id).price);
    if(!bands.every((p,i)=>!i||p>=bands[i-1]))return false;
    return value.extras.every(p=>{
      if(!p||!customId(p.id)||ids.has(p.id)||typeof p.name!=='string'||p.name!==cleanName(p.name)||
        !/^[\p{L}\p{N}][\p{L}\p{N} &'’().,/#%+–-]{0,59}$/u.test(p.name)||!priceOk(p.price)||names.has(nameKey(p.name)))return false;
      ids.add(p.id);names.add(nameKey(p.name));return true;
    });
  }
  function applyCatalog(value){
    if(value!==undefined&&!validCatalog(value))throw new Error('No se pudo leer el ajuste de precios.');
    catalogConfig=value;
    const {prices,extras}=value??defaultCatalog();
    products.splice(0,products.length,...baseProducts.map(p=>({...p,price:prices[p.id]??p.price})),
      ...extras.map(p=>({...p,group:2,quarters:0,grams:0})));
  }
  const tortillaRate=()=>catalogConfig?.prices.granelt??4000;
  const hasCatalogConfig=()=>catalogConfig!==undefined;
  function mergePrices(previous,updates){
    const start=previous??defaultCatalog();
    const patch={...updates}, extras=start.extras.map(p=>{
      if(!Object.hasOwn(patch,p.id))return p;
      const price=patch[p.id];delete patch[p.id];return {...p,price};
    });
    const next={prices:{...start.prices,...patch},extras};
    if(!validCatalog(next))throw new Error('Usa precios válidos ($1 a $99,999.99). Las presentaciones de poc-chuc deben conservar el precio de menor a mayor.');
    return next;
  }
  function addExtra(previous,id,name,price){
    const start=previous??defaultCatalog();
    const next={...start,extras:[...start.extras,{id,name:cleanName(name),price}]};
    if(!validCatalog(next))throw new Error('Revisa el nombre y precio. El nombre no puede repetirse y el precio debe ser de al menos $1.');
    return next;
  }
  function bulk(cents) {
    if (!Number.isSafeInteger(cents) || cents<10000 || cents>36000) return null;
    // Solo las tres presentaciones menores sirven de referencia para el granel.
    // Arriba de $280 se conserva la tarifa de ¾ kg; $370 es para el kilo entero.
    const bands = ['pc250','pc500','pc750'].map(id=>products.find(p=>p.id===id));
    const reference = bands.find(p=>cents<=p.price) || bands[2];
    return {id:'granel-'+cents,name:'Poc-chuc a granel',image:'granel',group:1,
      price:cents,quarters:0,grams:Math.round(cents*reference.grams/reference.price),
      rate:reference.price*1000/reference.grams};
  }
  // Las tortillas se venden a granel con tarifa plana: $40 el kilo, sin
  // bandas. El importe define los gramos (1 peso = 25 g).
  function bulkTortillas(cents) {
    if (!Number.isSafeInteger(cents) || cents<500 || cents>12000) return null;
    return {id:'granelt-'+cents,name:'Tortillas a granel',image:'granelt',group:2,
      price:cents,quarters:0,grams:Math.max(1,Math.round(cents*1000/tortillaRate())),rate:tortillaRate()};
  }
  const isBulk=id=>typeof id==='string'&&(id.startsWith('granel-')||id.startsWith('granelt-'));
  function refreshBulkDraft(order) {
    let changed=false;
    const items=order.items.map(line=>{
      const updated=typeof line.id!=='string'?null
        :line.id.startsWith('granelt-')?bulkTortillas(line.price)
        :line.id.startsWith('granel-')?bulk(line.price):null;
      if(!updated||updated.grams===line.grams&&updated.rate===line.rate)return line;
      changed=true;
      return {...line,grams:updated.grams,rate:updated.rate};
    });
    return changed?{...order,items}:order;
  }
  function total(items) { return items.reduce((sum,p)=>sum+p.price*p.qty,0); }
  // El envío vive aparte de los productos: no es una línea del menú y no debe
  // contar en pollos, gramos ni en el desglose por producto.
  function feeOf(delivery) {
    return delivery&&delivery.type==='delivery'&&Number.isSafeInteger(delivery.fee)?delivery.fee:0;
  }
  function totalSale(items,delivery) { return total(items)+feeOf(delivery); }
  function deliveryWithAddress(delivery,address='',reference=''){
    if(!delivery||delivery.type!=='delivery')return delivery;
    return {...delivery,address:String(address||'').trim().slice(0,300),
      reference:String(reference||'').trim().slice(0,200)};
  }
  // Los avisos operativos usan la misma dirección que Caja. Reservamos los
  // textos de espera para que nunca se interpreten como una calle confirmada.
  function hasAddress(d){
    const address=String(d?.address||'').trim();
    return !!address&&!/^(?:list[oa] en cocina\s*·\s*)?(?:(?:direcci[oó]n|domicilio) pendiente|pendiente|sin (?:direcci[oó]n|domicilio))(?:\s*·.*)?$/i.test(address);
  }
  const orderStages={active:'En preparación',ready:'Lista',delivered:'Entregada',void:'Anulada',legacy:'Sin seguimiento'};
  const stage=s=>s.stage||'legacy';
  const paid=s=>methods.includes(s.method);
  const kitchenNote=value=>typeof value==='string'?value.trim().slice(0,180):'';
  const isPickup=s=>!s.delivery||s.delivery.type==='pickup';
  const openPickup=s=>isPickup(s)&&['active','ready'].includes(stage(s));
  const mixedPickup=s=>isPickup(s)&&s.items.some(p=>p.group===0)&&s.items.some(p=>p.group===1);
  const mainLines=items=>items.filter(p=>p.group!==2).map(p=>[p.id,p.qty]);
  const mainsChanged=(a,b)=>JSON.stringify(mainLines(a))!==JSON.stringify(mainLines(b));
  // El atajo existente de Caja sirve cuando todo se entrega junto. Una
  // salida parcial explícita lo bloquea hasta completar la otra parrilla.
  const canDeliverPickup=s=>paid(s)&&openPickup(s)&&!s.readyPart;
  const inHand=p=>p.group===2&&Number.isSafeInteger(p.inHand)&&p.inHand>0?Math.min(p.inHand,p.qty):0;
  function withQuantity(p,qty,held=inHand(p)){
    const line={...p,qty};
    if(p.autoPairs)line.autoPairs=Math.min(p.autoPairs,qty);
    if(held>0)line.inHand=Math.min(qty,held);
    else delete line.inHand;
    return line;
  }
  function kitchenChange(s,{part,done}){
    const mixed=mixedPickup(s);
    if(!openPickup(s)||typeof done!=='boolean'||!(mixed?['chicken','poc']:['all']).includes(part))
      throw new Error('Revisa los productos del folio.');
    const complete=stage(s)==='ready';
    if(done===(complete||s.readyPart===part))throw new Error('La preparación ya cambió.');
    const next={...s,stage:'active'};
    delete next.readyPart;
    if(done&&(!mixed||s.readyPart))next.stage='ready';
    else if(mixed){
      if(done)next.readyPart=part;
      else if(complete)next.readyPart=part==='chicken'?'poc':'chicken';
    }
    return next;
  }
  // Una marca de entrega nunca agrega un producto por sí misma. Las líneas
  // existentes conservan su precio. Los extras nuevos usan el catálogo actual.
  function pickupExtras(s,changes){
    if(!openPickup(s)||!Array.isArray(changes)||changes.length<1||changes.length>150)
      throw new Error('Revisa los extras del folio.');
    const items=s.items.slice(),seen=new Set();
    for(const {id,qty,held} of changes){
      const i=s.items.findIndex(p=>p.id===id);
      const p=i<0?products.find(x=>x.id===id):s.items[i];
      if(!p||p.group!==2||seen.has(id)||!Number.isSafeInteger(qty)||qty<0||qty>999||
          !Number.isSafeInteger(held)||held<0||held>qty||i<0&&!qty)
        throw new Error('Revisa las cantidades de los extras.');
      seen.add(id);
      if(paid(s)&&(i<0||qty!==p.qty))throw new Error('Para ajustar un cobro usa Modificar pedido.');
      if(i<0)items.push(withQuantity(p,qty,held));
      else items[i]=withQuantity(p,qty,held);
    }
    const kept=items.filter(p=>p.qty);
    if(!kept.length||kept.length>150)throw new Error('El folio debe conservar entre 1 y 150 productos.');
    if(kept.length===s.items.length&&kept.every((p,i)=>p.id===s.items[i].id&&p.qty===s.items[i].qty&&inHand(p)===inHand(s.items[i])))
      throw new Error('No hay cambios para guardar.');
    const amount=totalSale(kept,s.delivery);
    if(!Number.isSafeInteger(amount)||paid(s)&&amount!==s.total)throw new Error('Revisa el importe.');
    return {items:kept,total:amount};
  }
  const saleDay=s=>s.paidDay||s.day;
  function allowedPaymentDay(t,value,today){
    if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)||value<t.day||value>today)return false;
    const d=new Date(value+'T00:00:00Z');
    return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===value;
  }
  const paymentTimeKnown=t=>saleDay(t)===localDay(t.paidAt||t.time);
  const reportable=s=>s.notebook===true||paid(s)&&stage(s)!=='void';
  // Los adicionales son cobros separados del mismo folio. El pago inicial
  // conserva su método, efectivo recibido, cambio y hora originales.
  const extraSum=s=>(s.extraPayments||[]).reduce((n,p)=>n+p.amount,0);
  function payments(s){
    if(!paid(s))return [];
    return [{method:s.method,amount:s.total-extraSum(s),time:s.paidAt||s.time,received:s.received,change:s.change},
      ...(s.extraPayments||[])];
  }
  const paidBy=(s,method)=>s.notebook?s.split[method]:s.extraPayments?
    payments(s).reduce((n,p)=>n+(p.method===method?p.amount:0),0):s.method===method?s.total:0;
  const paymentLabel=s=>s.extraPayments?methods.filter(m=>paidBy(s,m)>0).join(' + '):s.method;
  const lastPayment=s=>s.extraPayments?.at(-1)||{time:s.paidAt||s.time,method:s.method,amount:s.total,change:s.change};
  function validExtraPayments(s){
    if(s.extraPayments===undefined)return true;
    if(!Array.isArray(s.extraPayments)||!s.extraPayments.length||!paid(s)||!isPickup(s))return false;
    for(const p of s.extraPayments){
      if(!p||!methods.includes(p.method)||!Number.isSafeInteger(p.amount)||p.amount<1||
        typeof p.time!=='string'||!Number.isFinite(Date.parse(p.time)))return false;
      if(p.method==='Efectivo'?(!Number.isSafeInteger(p.received)||p.received<p.amount||p.change!==p.received-p.amount)
         :p.received!=null||p.change!=null)return false;
    }
    const base=s.total-extraSum(s);
    return Number.isSafeInteger(base)&&base>0&&(s.method!=='Efectivo'||s.received-s.change===base);
  }
  function canChargeExtra(s,day){
    return openPickup(s)&&paid(s)&&saleDay(s)===day&&s.day===day;
  }
  function quoteExtra(s,additions){
    if(!Array.isArray(additions)||!additions.length||additions.length>150||!openPickup(s)||!paid(s))
      throw new Error('Revisa el folio y los adicionales.');
    const items=s.items.slice(),seen=new Set();
    let amount=0;
    for(const {id,qty} of additions){
      const p=products.find(item=>item.id===id);
      if(!p||p.group!==2||seen.has(id)||!Number.isSafeInteger(qty)||qty<1||qty>999)
        throw new Error('Revisa el complemento y su cantidad.');
      seen.add(id);
      const i=items.findIndex(old=>old.id===id);
      if(i>=0&&items[i].price!==p.price)throw new Error('Cambió el precio de ese extra. Revisa el pedido.');
      const old=items[i],n=(old?.qty||0)+qty;
      if(n>999)throw new Error('Usa hasta 999 porciones por producto.');
      if(old)items[i]=withQuantity(old,n,inHand(old));
      else items.push({...p,qty});
      amount+=qty*p.price;
    }
    if(items.length>150||!Number.isSafeInteger(amount)||amount<=0||total(items)!==s.total+amount)
      throw new Error('Revisa el importe del folio.');
    return {items,amount};
  }
  function chargeExtra(s,action,now){
    if(!canChargeExtra(s,businessDay(now)))throw new Error('Elige un folio de mostrador cobrado hoy y pendiente de entrega.');
    const {items,amount}=quoteExtra(s,action.additions);
    if(!methods.includes(action.method)||action.amount!==amount)throw new Error('El importe cambió. Revisa el cobro del extra.');
    const payment={method:action.method,amount,time:now.toISOString()};
    if(action.method==='Efectivo'){
      if(!Number.isSafeInteger(action.received)||action.received<amount)throw new Error('Revisa el efectivo del extra.');
      payment.received=action.received;
      payment.change=action.received-amount;
    }
    const next={...s,items,total:s.total+amount,extraPayments:[...(s.extraPayments||[]),payment]};
    if(!validExtraPayments(next))throw new Error('Revisa los pagos de este folio.');
    return withEvent(next,s,'charge-extra',now,'Adicional · '+action.method+' · $'+(amount/100).toFixed(2));
  }
  function canPlanDeliveryCash(s){
    return s.delivery?.type==='delivery'&&!paid(s)&&['active','ready'].includes(stage(s));
  }
  function deliveryCashPlan(s){
    const expected=s.expectedCash;
    return canPlanDeliveryCash(s)&&Number.isSafeInteger(expected)&&expected>=s.total&&expected>0
      ?{expected,change:expected-s.total}:null;
  }
  const canEditOrder=s=>['active','ready','delivered'].includes(stage(s));
  function editProduct(id){
    const regular=products.find(p=>p.id===id);
    if(regular)return regular;
    const match=/^(granelt?)-(\d+)$/.exec(id);
    return match?(match[1]==='granelt'?bulkTortillas:bulk)(Number(match[2])):null;
  }
  function editOrderItems(s,lines){
    if(!Array.isArray(lines)||lines.length>150)throw new Error('Revisa los productos del pedido.');
    const used=new Set();
    return lines.map(({index,id,qty})=>{
      if(!Number.isSafeInteger(qty)||qty<0||qty>999)throw new Error('Usa cantidades enteras de 0 a 999.');
      const key=index!=null?'i'+index:'p'+id;
      const product=index!=null?(Number.isSafeInteger(index)?s.items[index]:null):editProduct(id);
      if(!product||used.has(key))throw new Error('Revisa los productos del pedido.');
      used.add(key);
      return withQuantity(product,qty);
    }).filter(p=>p.qty>0);
  }
  // La bolsa conserva los toques para +, − y Deshacer. Solo la venta guardada
  // usa la presentación real "dos". Nunca recalcular un folio al consultarlo.
  function pricedItems(items,available=true){
    const one=editProduct('entero'),pair=editProduct('dos');
    if(!available||pair.price>=one.price*2)return items;
    const eligible=p=>p.id==='entero'&&p.price===one.price;
    const n=items.reduce((v,p)=>v+(eligible(p)?p.qty:0),0);
    if(n<2)return items;
    const existing=items.find(p=>p.id==='dos'&&p.price===pair.price);
    const result=[];
    let remaining=n%2,pairs=Math.floor(n/2);
    for(const p of items){
      if(eligible(p)){
        if(!existing&&pairs){result.push({...pair,qty:pairs,autoPairs:pairs});pairs=0;}
        if(remaining){result.push({...p,qty:remaining});remaining=0;}
      }else result.push(p===existing?{...p,qty:p.qty+pairs,autoPairs:(p.autoPairs||0)+pairs}:p);
    }
    return result;
  }
  function production(rows){
    const totals={quarters:0,grams:0,ready:0,unpaid:0};
    for(const t of rows){
      if(!openPickup(t))continue;
      if(!paid(t))totals.unpaid++;
      if(stage(t)==='ready'){totals.ready++;continue;}
      for(const p of t.items){
        if(p.group===0&&t.readyPart!=='chicken')totals.quarters+=p.quarters*p.qty;
        if(p.group===1&&t.readyPart!=='poc')totals.grams+=p.grams*p.qty;
      }
    }
    return totals;
  }
  function orderEditChanges(s,action){
    const raw=editOrderItems(s,action.lines);
    const singles=list=>list.reduce((n,p)=>n+(p.id==='entero'?p.qty:0),0);
    const items=action.promotion&&singles(raw)!==singles(s.items)?pricedItems(raw):raw;
    const totalAmount=totalSale(items,s.delivery);
    if(!items.length)throw new Error('Elige el producto de reemplazo para conservar este folio.');
    if(!Number.isSafeInteger(totalAmount))throw new Error('Revisa el importe del pedido.');
    const changed=items.length!==s.items.length||items.some((p,i)=>p.id!==s.items[i]?.id||p.price!==s.items[i]?.price||p.qty!==s.items[i]?.qty);
    return {items,total:totalAmount,changed,discount:total(raw)-total(items)};
  }
  function snapshot(s){
    return {stage:stage(s),method:s.method||null,total:s.total,received:s.received??null,
      change:s.change??null,paidDay:paid(s)?saleDay(s):null,preferredMethod:s.preferredMethod??null,expectedCash:s.expectedCash??null,delivery:s.delivery?{...s.delivery}:null,
      ...(s.readyPart?{readyPart:s.readyPart}:{}),...(s.extraPayments?{extraPayments:s.extraPayments}:{}),
      items:s.items.map(p=>({id:p.id,name:p.name,qty:p.qty,price:p.price,grams:p.grams,...(inHand(p)?{inHand:inHand(p)}:{})}))};
  }
  function withEvent(next,previous,kind,now,reason=''){
    const event={kind,time:now.toISOString(),reason,before:previous?snapshot(previous):null,after:snapshot(next)};
    return {...next,audit:[...(previous?.audit||[]),event]};
  }
  function initial(s,now,delivered=false){
    const pending={...s,stage:'active',paidDay:s.method?businessDay(now):null,paidAt:s.method?now.toISOString():null};
    if(!deliveryCashPlan(pending))delete pending.expectedCash;
    const created=withEvent(pending,null,s.method?'created-paid':'created',now);
    return delivered&&paid(created)&&created.delivery?.type!=='delivery'?withEvent({...created,stage:'delivered'},created,'delivered',now):created;
  }
  function transition(s,action,now){
    if(stage(s)==='void')throw new Error('Este folio ya fue anulado.');
    const {kind}=action;
    const reason=String(action.reason||'').trim();
    const next={...s};
    if(kind==='pickup-prep'){
      const prepared=kitchenChange(s,action);
      const name=action.part==='chicken'?'Pollo':action.part==='poc'?'Poc chuc':'Pedido';
      return withEvent(prepared,s,kind,now,name+(action.done?' listo':' de nuevo en cocina'));
    }
    if(kind==='charge-extra')return chargeExtra(s,action,now);
    if(kind==='pickup-extras')return withEvent({...s,...pickupExtras(s,action.changes)},s,kind,now,'Extras de mostrador');
    if(kind==='pickup-reopen'&&stage(s)==='delivered'&&isPickup(s)){
      const last=s.audit?.[s.audit.length-1];
      if(last?.kind!=='delivered'||!['active','ready'].includes(last.before?.stage)||last.reason!=='Entrega en mostrador'||
          !Number.isFinite(Date.parse(last.time))||now-Date.parse(last.time)>=15000||now<Date.parse(last.time))throw new Error('Ya no se puede deshacer esta entrega.');
      return withEvent({...s,stage:last.before.stage},s,kind,now,'Entrega marcada por error');
    }
    if(kind==='ready'&&stage(s)==='active'&&!s.readyPart)next.stage='ready';
    else if(kind==='delivered'&&stage(s)==='ready'){
      if(s.reparto&&s.delivery?.type==='delivery'&&!hasAddress(s.delivery))
        throw new Error('Falta la dirección de entrega.');
      next.stage='delivered';
    }
    else if(kind==='delivery-address'&&s.delivery?.type==='delivery'&&['active','ready'].includes(stage(s))){
      next.delivery=deliveryWithAddress(s.delivery,action.address,action.reference);
      if(hasAddress(s.delivery)&&!hasAddress(next.delivery))
        throw new Error('Escribe la dirección corregida antes de guardar.');
      if(!hasAddress(next.delivery))next.delivery.address='';
      if(action.phone&&!/^[0-9]{10}$/.test(action.phone))throw new Error('Revisa el teléfono de entrega.');
      if(action.phone){
        next.deliveryPhone=action.phone;
        delete next.withholdDeliveryPhone;
      }else{
        delete next.deliveryPhone;
        if(action.withholdPhone)next.withholdDeliveryPhone=true;
      }
      if(next.delivery.address===(s.delivery.address||'')&&next.delivery.reference===(s.delivery.reference||'')&&
        next.deliveryPhone===s.deliveryPhone&&next.withholdDeliveryPhone===s.withholdDeliveryPhone&&
        !action.enroll&&!(action.resendPhone&&next.deliveryPhone))throw new Error('No hay cambios para guardar.');
    }
    else if(kind==='delivery-cash'&&canPlanDeliveryCash(s)){
      if(action.expectedCash==null)delete next.expectedCash;
      else{
        next.expectedCash=action.expectedCash;
        if(!deliveryCashPlan(next))throw new Error('El efectivo previsto debe cubrir el total.');
      }
    }
    else if(kind==='pickup-delivered'&&canDeliverPickup(s))next.stage='delivered';
    else if(kind==='pay'&&!paid(s)&&methods.includes(action.method)){
      const today=businessDay(now),day=action.paymentDay??today;
      if(!allowedPaymentDay(s,day,today))throw new Error('Elige una fecha válida entre el día del pedido y hoy.');
      next.method=action.method;next.paidAt=now.toISOString();next.paidDay=day;delete next.expectedCash;delete next.preferredMethod;
      if(action.method==='Efectivo'){
        // s.total ya incluye el envío (se guardó con totalSale al capturar).
        if(!Number.isSafeInteger(action.received)||action.received<s.total)throw new Error('Revisa el efectivo recibido.');
        next.received=action.received;next.change=action.received-s.total;
      }
    }else if(kind==='payment-date'&&paid(s)){
      if(!reason||reason.length>200)throw new Error('Escribe el motivo para corregir la fecha.');
      if(!allowedPaymentDay(s,action.paymentDay,businessDay(now)))throw new Error('Elige una fecha válida entre el día del pedido y hoy.');
      if(saleDay(s)===action.paymentDay)throw new Error('Elige una fecha diferente a la registrada.');
      next.paidDay=action.paymentDay;
    }else if(kind==='edit'&&canEditOrder(s)){
      if(!reason||reason.length>200)throw new Error('Escribe el motivo de la modificación.');
      const edited=orderEditChanges(s,action);
      const selected=action.method||null;
      if(selected!==null&&!methods.includes(selected))throw new Error('Elige una forma de pago válida.');
      if(!edited.changed&&selected===(paid(s)?s.method:s.preferredMethod??null))
        throw new Error('No hay cambios para guardar.');
      next.items=edited.items;next.total=edited.total;
      if(edited.changed){
        const preserve=isPickup(s)&&!mainsChanged(s.items,next.items);
        if(!preserve){
          if(stage(s)==='ready')next.stage='active';
          delete next.readyPart;
        }
      }
      if(paid(s)){
        if(!selected)throw new Error('Indica cómo se pagó este folio.');
        if(saleDay(s)!==businessDay(now))throw new Error('Este cobro pertenece a otro día.');
        if((selected!==s.method||next.total!==s.total)&&action.settled!==true)
          throw new Error('Confirma que el pago final ya quedó ajustado fuera de la app.');
        const reprice=selected!==s.method||next.total!==s.total;
        if(reprice&&s.extraPayments){
          if(!action.consolidate)throw new Error('Confirma cómo quedó liquidado el folio con sus adicionales.');
          delete next.extraPayments;
        }
        next.method=selected;
        if(selected==='Efectivo'&&!next.extraPayments){
          const received=selected===s.method&&next.total===s.total?s.received:action.received;
          if(!Number.isSafeInteger(received)||received<next.total)throw new Error('Revisa el efectivo recibido.');
          next.received=received;next.change=received-next.total;
        }else if(selected!=='Efectivo'){delete next.received;delete next.change;}
      }else{
        if(selected)next.preferredMethod=selected;else delete next.preferredMethod;
        if(selected&&selected!=='Efectivo'||!deliveryCashPlan(next))delete next.expectedCash;
      }
    }else if(kind==='correct'&&!paid(s)&&['active','ready'].includes(stage(s))){
      if(!reason||reason.length>200)throw new Error('Escribe el motivo de la corrección.');
      if(!Array.isArray(action.quantities)||action.quantities.length!==s.items.length||
        action.quantities.some((q,i)=>!Number.isSafeInteger(q)||q<0||q>s.items[i].qty))
        throw new Error('Revisa las cantidades.');
      next.items=s.items.map((p,i)=>withQuantity(p,action.quantities[i])).filter(p=>p.qty);
      delete next.readyPart;
      // La corrección solo toca productos: el envío se conserva y el total
      // se recompone como productos + envío.
      next.total=totalSale(next.items,next.delivery);
      if(!next.items.length)throw new Error('Para quitar todo el pedido, usa Anular.');
      if(next.total===s.total)throw new Error('Reduce al menos una cantidad.');
      next.stage='active';
    }else if(kind==='void'){
      if(!reason||reason.length>200)throw new Error('Escribe el motivo de la anulación.');
      if(paid(s)&&action.refunded!==true)throw new Error('Confirma que el cobro fue devuelto o revertido.');
      next.stage='void';delete next.expectedCash;
    }else throw new Error('Este pedido ya cambió. Vuelve a abrirlo.');
    if(next.stage==='void'||next.stage==='delivered')delete next.deliveryPhone;
    return withEvent(next,s,kind==='pickup-delivered'?'delivered':kind,now,reason);
  }
  function summarize(sales) {
    // Quien llama decide qué ventas entran (la caja pasa solo las
    // reportables: cobradas y no anuladas). Los pagos por método incluyen el
    // envío porque ese dinero sí entró; aparte se suma cuánto de eso es del
    // repartidor para liquidarlo en el corte.
    const result = {total:0, quarters:0, grams:0, sides:0, payments:{}, products:{}, deliveries:{total:0,count:0,gross:0}, productGroups:[]};
    // Desglose agrupado por familia para el corte: se acumula por grupo del
    // catálogo y al final se ordena como el catálogo, con 'Otros' al final.
    const byGroup=new Map();
    const groupOf=p=>{
      if (Number.isInteger(p.group)&&groups[p.group]) return p.group;
      const found=products.find(x=>x.id===p.id);
      return found?found.group:-1;
    };
    const addGrouped=p=>{
      const g=groupOf(p);
      let acc=byGroup.get(g);
      if (!acc) byGroup.set(g,acc={group:g,name:g<0?'Otros':groups[g],qty:0,total:0,quarters:0,grams:0,items:new Map()});
      acc.qty+=p.qty;
      acc.total+=p.qty*p.price;
      acc.quarters+=(p.quarters||0)*p.qty;
      acc.grams+=(p.grams||0)*p.qty;
      // Todas las líneas a granel son una sola presentación de su grupo.
      const bulkLine=isBulk(p.id);
      const tortillaLine=typeof p.id==='string'&&p.id.startsWith('granelt-');
      const key=bulkLine?(tortillaLine?'granelt':'granel'):p.name;
      const item=acc.items.get(key)||{name:bulkLine?(tortillaLine?'Tortillas a granel':'Poc-chuc a granel'):p.name,qty:0,total:0};
      item.qty+=p.qty;
      item.total+=p.qty*p.price;
      acc.items.set(key,item);
    };
    for (const sale of sales) {
      result.total += sale.total;
      if(sale.notebook){
        for(const m of methods)result.payments[m]=(result.payments[m]||0)+sale.split[m];
        if(sale.fees)result.notebookFees=(result.notebookFees||0)+sale.fees;
      }else for(const p of payments(sale))result.payments[p.method]=(result.payments[p.method]||0)+p.amount;
      if (sale.delivery?.type==='delivery') {
        result.deliveries.total+=feeOf(sale.delivery);
        result.deliveries.count++;
        result.deliveries.gross+=sale.total;
      }
      for (const p of sale.items) {
        result.quarters+=p.quarters*p.qty;
        if(groupOf(p)===1)result.grams+=p.grams*p.qty;
        if (p.group===2) result.sides+=p.qty;
        if(!Object.hasOwn(result.products,p.name))Object.defineProperty(result.products,p.name,{value:{qty:0,total:0},enumerable:true});
        const row=result.products[p.name];
        row.qty+=p.qty;
        row.total+=p.qty*p.price;
        addGrouped(p);
      }
    }
    // Presentaciones en el orden del catálogo; el granel, que no es una
    // presentación del catálogo, queda al final de su grupo.
    const catalogOrder=name=>{const i=products.findIndex(x=>x.name===name);return i<0?products.length:i;};
    result.productGroups=[...byGroup.values()]
      .sort((a,b)=>(a.group<0)-(b.group<0)||a.group-b.group)
      .map(acc=>({...acc,items:[...acc.items.values()].sort((a,b)=>catalogOrder(a.name)-catalogOrder(b.name))}));
    return result;
  }
  const localDate=new Intl.DateTimeFormat('en-US',{timeZone:'America/Merida',year:'numeric',month:'2-digit',day:'2-digit'});
  function businessDay(date) {
    const parts=localDate.formatToParts(date);
    const value=t=>parts.find(p=>p.type===t).value;
    return [value('year'),value('month'),value('day')].join('-');
  }
  // Día local (America/Merida) de un instante ISO, en formato YYYY-MM-DD.
  function localDay(iso) {
    const date=new Date(iso);
    return Number.isNaN(date.getTime())?null:businessDay(date);
  }
  // Lee fechas de seguimiento sin reescribir el día en que nació el folio.
  function lastEventDay(t,kinds) {
    const events=Array.isArray(t?.audit)?t.audit:[];
    for(let i=events.length-1;i>=0;i--){
      if(events[i].kind==='pickup-reopen'&&kinds.includes('delivered'))return null;
      if(kinds.includes(events[i].kind)){
        const day=localDay(events[i].time);
        if(day)return day;
      }
    }
    return null;
  }
  const closedDay=t=>lastEventDay(t,['delivered','void'])||t?.day||null;
  function orderDates(t){
    return {placed:t.day, paid:paid(t)?saleDay(t):null,
      delivered:lastEventDay(t,['delivered']), voided:lastEventDay(t,['void'])};
  }
  function dayHistory(rows,day){
    const charged=[],placed=[],other=[],lateRecords=[];
    for(const t of rows){
      if(reportable(t)){
        if(saleDay(t)===day)charged.push(t);
        else if((t.audit||[]).some(e=>['pay','payment-date'].includes(e.kind)&&localDay(e.time)===day))
          lateRecords.push(t);
      }
      if(t.notebook)continue;
      if(t.day===day)placed.push(t);
      else if(!reportable(t)&&(saleDay(t)===day||(t.audit||[]).some(e=>localDay(e.time)===day)))other.push(t);
    }
    return {charged:charged.reverse(),placed:placed.reverse(),other:other.reverse(),lateRecords:lateRecords.reverse()};
  }
  return {products,groups,methods,catalogKey,customId,validCatalog,applyCatalog,hasCatalogConfig,tortillaRate,mergePrices,addExtra,bulk,bulkTortillas,isBulk,refreshBulkDraft,total,feeOf,totalSale,deliveryWithAddress,hasAddress,canPlanDeliveryCash,deliveryCashPlan,canEditOrder,editProduct,pricedItems,production,orderEditChanges,summarize,businessDay,localDay,closedDay,orderStages,stage,paid,kitchenNote,canDeliverPickup,openPickup,mixedPickup,mainsChanged,inHand,pickupExtras,saleDay,reportable,paidBy,payments,paymentLabel,lastPayment,validExtraPayments,canChargeExtra,quoteExtra,allowedPaymentDay,paymentTimeKnown,orderDates,dayHistory,initial,transition};
})();
if (typeof module!=='undefined') module.exports=Model;
