// Solo para el HTML de práctica. La app instalada comienza con los datos de su caja.
async function demoHoja(){
  const day=Model.businessDay(new Date());
  const history=await Storage.getSetting('cashDaily')||[];
  if(CashClose.latestOpening(history,day))return;
  const values=Object.entries({platano:5,papas:4,spaghetti:8,colado:1,curtida:4})
    .map(([id,amount])=>({id,amount}));
  await Storage.saveShift((daily,stock)=>{
    const open=CashClose.appendOpening(daily,{day,amount:145500});
    return {cash:CashClose.appendMove(open,{day,kind:'loan',amount:30000,label:'Mau',revision:0},0),
      stock:DailyInventory.save(stock,{day,kind:'opening',values})};
  });
  if(!history.length)await Storage.updateSetting('rushHidden',()=>Stock.forGroup(2)
    .filter(p=>!values.some(v=>v.id===p.id)).map(p=>p.id));
}
