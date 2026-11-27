'use strict';
const Storage = (() => {
  let db;
  function open() {
    return new Promise((resolve,reject)=>{
      const request=indexedDB.open('pollo-fiestero-pos',1);
      request.onupgradeneeded=()=>{
        const store=request.result.createObjectStore('ventas',{keyPath:'id',autoIncrement:true});
        store.createIndex('fecha','day');
        store.createIndex('orden','orderId',{unique:true});
        request.result.createObjectStore('caja');
      };
      request.onerror=()=>reject(request.error);
      request.onsuccess=()=>{db=request.result; resolve();};
    });
  }
  function run(names,mode,work) {
    return new Promise((resolve,reject)=>{
      const tx=db.transaction(names,mode);
      let result;
      tx.oncomplete=()=>resolve(result);
      tx.onabort=()=>reject(tx.error||new Error('Operación cancelada'));
      work(tx,value=>{result=value;});
    });
  }
  function draft() {
    return run(['caja'],'readonly',(tx,done)=>{
      const q=tx.objectStore('caja').get('orden');
      q.onsuccess=()=>done(q.result);
    });
  }
  function saveDraft(order) {
    return run(['caja'],'readwrite',tx=>tx.objectStore('caja').put(order,'orden'));
  }
  function checkout(sale) {
    return run(['ventas','caja'],'readwrite',(tx,done)=>{
      const sales=tx.objectStore('ventas');
      const existing=sales.index('orden').get(sale.orderId);
      existing.onsuccess=()=>{
        if (existing.result) { done(existing.result); return; }
        const add=sales.add(sale);
        add.onsuccess=()=>done({...sale,id:add.result});
        tx.objectStore('caja').delete('orden');
      };
    });
  }
  function getOrder(id) {
    return run(['ventas'],'readonly',(tx,done)=>{
      const q=tx.objectStore('ventas').get(id);
      q.onsuccess=()=>done(q.result);
    });
  }
  function updateOrder(id,revision,action) {
    return run(['ventas'],'readwrite',(tx,done)=>{
      const store=tx.objectStore('ventas'), query=store.get(id);
      query.onsuccess=()=>{
        try{
          if(!query.result||(query.result.audit||[]).length!==revision)throw new Error('Este pedido cambió. Ciérralo y vuelve a abrirlo.');
          const updated=Model.transition(query.result,action,new Date());
          store.put(updated);
          done({updated});
        }catch(e){done({error:e.message});}
      };
    }).then(({updated,error})=>{if(error)throw new Error(error);return updated;});
  }
  function byDay(day) {
    return run(['ventas'],'readonly',(tx,done)=>{
      const q=tx.objectStore('ventas').index('fecha').getAll(day);
      q.onsuccess=()=>done(q.result.reverse());
    });
  }
  function range(first,last) {
    return run(['ventas'],'readonly',(tx,done)=>{
      const index=tx.objectStore('ventas').index('fecha');
      const key=first && last ? IDBKeyRange.bound(first,last) : undefined;
      const query=index.getAll(key);
      query.onsuccess=()=>done(query.result);
    });
  }
  return {open,draft,saveDraft,checkout,getOrder,updateOrder,byDay,range};
})();
