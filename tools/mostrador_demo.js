// Solo en el ensayo sin instalar y en las pruebas. No se empaqueta con Android.
async function demoMostrador(){
  if((await Storage.range()).length)return;
  const examples=[
    ['entero'],['medio'],['entero'],['pc500','papas'],['pc250','spaghetti'],['entero','pc250']
  ];
  const ventas=examples.map((ids,i)=>{
    const time=new Date(Date.now()-(6-i)*30000);
    const items=ids.map(id=>({...Model.editProduct(id),qty:1}));
    const total=Model.total(items),id=41+i;
    const row=Model.initial({id,orderId:'ejemplo-mostrador-'+id,items,total,
      time:time.toISOString(),day:Model.businessDay(time),
      ...(id===42?{method:'Efectivo',received:total,change:0}:{method:null})},time);
    if(id===41)return Model.transition(row,{kind:'pickup-prep',part:'all',done:true},time);
    if(ids.length===2&&items[1].group===2)
      return Model.transition(row,{kind:'pickup-extras',changes:[{id:ids[1],qty:1,held:1}]},time);
    return row;
  });
  await Storage.restore({ventas,clientes:[],orden:null});
}
