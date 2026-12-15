const test=require('node:test');
const assert=require('node:assert/strict');
const M=require('../app/src/main/assets/model.js');
const I=require('../app/src/main/assets/inventory.js');
const S=require('../app/src/main/assets/stock.js');
const B=require('../app/src/main/assets/backup.js');
const id='extra-'+'1'.repeat(32), day='2026-12-15', now=new Date(day+'T18:30:00Z');
test('precios y complementos mantienen importes históricos y participan en existencias y respaldo',async()=>{
 const old={...M.products.find(p=>p.id==='refresco'),qty:1};
 let cfg=M.mergePrices(undefined,{refresco:3200,granelt:5000});
 cfg=M.addExtra(cfg,id,'Ensalada de nopal',2850);
 assert.throws(()=>M.addExtra(cfg,'extra-'+'2'.repeat(32),'Ensalada de Nópal',3000),/repetirse/);
 assert.throws(()=>M.mergePrices(cfg,{refresco:NaN}),/precios/);
 try{
  M.applyCatalog(cfg);I.syncCatalog();
  assert.equal(M.total([old]),2500);
  assert.equal(M.editProduct('refresco').price,3200);
  assert.equal(M.bulkTortillas(2000).grams,400);
  const line={...M.editProduct(id),qty:2};
  assert.equal(M.total([line]),5700);
  assert.equal(I.usage([line]).get(id),2);
  const stock=I.save([],{day,kind:'opening',values:[{id,amount:5}]},now);
  assert.equal(I.rows(stock,[{id:1,day,stage:'delivered',items:[line]}],day).find(p=>p.id===id).physical,3);
  assert.equal(S.toggled(null,id,day).ids[0],id);
  const backup=await B.encrypt({ventas:[],clientes:[],orden:null,settings:{productCatalog:cfg}},'Frase catálogo de prueba');
  assert.deepEqual((await B.decrypt(backup,'Frase catálogo de prueba')).data.settings.productCatalog,cfg);
  assert.throws(()=>M.mergePrices(cfg,{pc250:89900}),/menor a mayor/);
 }finally{M.applyCatalog();I.syncCatalog();}
});
