'use strict';
const Model = (() => {
  // Prices are integer centavos. Weight is recorded to the nearest gram.
  const groups = ['Pollo', 'Poc-chuc', 'Complementos'];
  const methods = ['Efectivo', 'Tarjeta', 'Transferencia'];
  const rows = [
    ['entero','Pollo entero',185,0,4], ['medio','Medio pollo',120,0,2],
    ['cuarto','Cuarto de pollo',70,0,1], ['tres','Tres cuartos de pollo',150,0,3],
    ['dos','Dos pollos',350,0,8], ['pc250','¼ kg de poc-chuc',120,1,250],
    ['pc500','½ kg de poc-chuc',205,1,500], ['pc750','¾ kg de poc-chuc',280,1,750],
    ['pc1000','Kilo de poc-chuc',370,1,1000],
    ['salchicha','Salchicha asada',25,2], ['asadas','Cebollas asadas',25,2],
    ['curtida','Cebolla curtida',25,2], ['spaghetti','Spaghetti rojo',25,2],
    ['papas','Papas cambray adobadas',25,2], ['colado','Frijol colado',30,2],
    ['charro','Frijol charro',35,2], ['crema','Crema de ajo',35,2],
    ['platano','Plátano frito',35,2]
  ];
  const products = rows.map(([id,name,price,group,units]) => ({
    id,name,price:price*100,group,image:group===1?'cerdo':id,
    quarters:group===0?units:0, grams:group===1?units:0
  }));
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
  function refreshBulkDraft(order) {
    let changed=false;
    const items=order.items.map(line=>{
      const updated=line.id.startsWith('granel-')?bulk(line.price):null;
      if(!updated||updated.grams===line.grams&&updated.rate===line.rate)return line;
      changed=true;
      return {...line,grams:updated.grams,rate:updated.rate};
    });
    return changed?{...order,items}:order;
  }
  function total(items) { return items.reduce((sum,p)=>sum+p.price*p.qty,0); }
  function summarize(sales) {
    const result = {total:0, quarters:0, grams:0, sides:0, payments:{}, products:{}};
    for (const sale of sales) {
      result.total += sale.total;
      result.payments[sale.method]=(result.payments[sale.method]||0)+sale.total;
      for (const p of sale.items) {
        result.quarters+=p.quarters*p.qty;
        result.grams+=p.grams*p.qty;
        if (p.group===2) result.sides+=p.qty;
        const row=result.products[p.name] ||= {qty:0,total:0};
        row.qty+=p.qty;
        row.total+=p.qty*p.price;
      }
    }
    return result;
  }
  function businessDay(date) {
    const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/Merida',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);
    const value=t=>parts.find(p=>p.type===t).value;
    return [value('year'),value('month'),value('day')].join('-');
  }
  return {products,groups,methods,bulk,refreshBulkDraft,total,summarize,businessDay};
})();
if (typeof module!=='undefined') module.exports=Model;
