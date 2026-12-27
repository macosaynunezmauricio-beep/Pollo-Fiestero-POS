'use strict';
const Storage = (() => {
  let db;
  const realReparto=()=>typeof Pilot!=='undefined'&&Pilot.isReal();
  const pilotOnly=()=>typeof Pilot!=='undefined'&&Pilot.enabled()&&!realReparto();
  const realKey=id=>'reparto-operativo-pendiente:'+id;
  const enrolledKey=id=>'reparto-operativo-folio:'+id;
  function open() {
    return new Promise((resolve,reject)=>{
      const request=indexedDB.open(pilotOnly()?'pollo-fiestero-piloto':'pollo-fiestero-pos',pilotOnly()?3:2);
      request.onupgradeneeded=event=>{
        if(event.oldVersion<1){
          const store=request.result.createObjectStore('ventas',{keyPath:'id',autoIncrement:true});
          store.createIndex('fecha','day');
          store.createIndex('orden','orderId',{unique:true});
          if(pilotOnly()){store.add({id:42});store.delete(42);}
          request.result.createObjectStore('caja');
        }
        if(event.oldVersion<2){
          const clients=request.result.createObjectStore('clientes',{keyPath:'id',autoIncrement:true});
          clients.createIndex('celular','phone',{unique:true});
        }
        if(pilotOnly()&&event.oldVersion<3)request.result.createObjectStore('repartoPendiente',{keyPath:'id'});
      };
      request.onerror=()=>reject(request.error);
      request.onsuccess=()=>{db=request.result; db.onversionchange=()=>db.close(); resolve();};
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
  // El borrador activo y la bandeja se intercambian en una sola transacción.
  // No se toca ventas, existencias ni la cola de envíos al interrumpir la captura.
  function switchDraft(current,requestedId,empty){
    return run(['caja'],'readwrite',(tx,done)=>{
      const box=tx.objectStore('caja');
      const saved=box.get('orden'),list=box.get('pausedDrafts');
      list.onsuccess=()=>{
        const paused=list.result||[];
        const index=paused.findIndex(p=>p.draft.id===requestedId);
        if((saved.result&&saved.result.id!==current.id)||
           paused.some(p=>p.draft.id===current.id)||
           (requestedId?index<0:(!current.items.length||paused.length>=2))){
          tx.abort();return;
        }
        const next=requestedId?paused.splice(index,1)[0].draft:empty;
        if(current.items.length)paused.splice(index<0?paused.length:index,0,{at:Date.now(),draft:current});
        if(paused.length)box.put(paused,'pausedDrafts');
        else box.delete('pausedDrafts');
        box.put(next,'orden');
        done({next,paused});
      };
    });
  }
  // Leer solo los cinco últimos folios por orden de registro.
  function recentOrders(){
    return run(['ventas'],'readonly',(tx,done)=>{
      const result=[],read=tx.objectStore('ventas').openCursor(null,'prev');
      read.onsuccess=()=>{
        const cursor=read.result;
        if(cursor)result.push(cursor.value);
        if(cursor&&result.length<5)cursor.continue();
        else done(result);
      };
    });
  }
  function pilotStores(names){return pilotOnly()?[...names,'repartoPendiente']:realReparto()&&!names.includes('caja')?[...names,'caja']:names;}
  function stagePilot(tx,sale,fresh=false){
    if(realReparto()){
      const event=Pilot.project(sale);
      if(!event)return;
      const box=tx.objectStore('caja'), key=realKey(event.id);
      const enrolled=enrolledKey(event.id);
      if(fresh){if(Pilot.prepareNew()){box.put(true,enrolled);box.put({event},key);}}
      else{const old=box.get(enrolled);old.onsuccess=()=>{if(old.result===true)box.put({event},key);};}
      return;
    }
    if(!pilotOnly())return;
    const event=Pilot.project(sale);
    if(event)tx.objectStore('repartoPendiente').put(event);
  }
  function pilotPending(){
    if(realReparto())return run(['caja'],'readonly',(tx,done)=>{
      const q=tx.objectStore('caja').getAll(IDBKeyRange.bound(realKey(''),realKey('\uffff')));
      q.onsuccess=()=>done(q.result.flatMap(x=>x.event?[x.event]:[]));
    });
    return run(['repartoPendiente'],'readonly',(tx,done)=>{
      const q=tx.objectStore('repartoPendiente').getAll();
      q.onsuccess=()=>done(q.result);
    });
  }
  function pilotAck(id,revision){
    if(realReparto())return run(['caja'],'readwrite',tx=>{
      const box=tx.objectStore('caja'), key=realKey(id), q=box.get(key);
      q.onsuccess=()=>{if(q.result?.event?.revision===revision)box.delete(key);};
    });
    return run(['repartoPendiente'],'readwrite',tx=>{
      const store=tx.objectStore('repartoPendiente'), q=store.get(id);
      q.onsuccess=()=>{if(q.result?.revision===revision)store.delete(id);};
    });
  }
  function checkout(sale,{quick=false}={}) {
    return run(pilotStores(['ventas','caja']),'readwrite',(tx,done)=>{
      const sales=tx.objectStore('ventas');
      const existing=sales.index('orden').get(sale.orderId);
      existing.onsuccess=()=>{
        if (existing.result) { done(existing.result); return; }
        const box=tx.objectStore('caja'), query=box.get('inventoryRules');
        query.onsuccess=()=>{
          const rules=query.result??[];
          if(!DailyInventory.validRules(rules)){tx.abort();return;}
          function save(){
            const applied=DailyInventory.rulesFor(sale.items,rules);
            const record=applied.length?{...sale,includedRules:applied}:sale;
            if(realReparto()&&record.delivery?.type==='delivery'&&Pilot.prepareNew())record.reparto=true;
            const add=sales.add(record);
            add.onsuccess=()=>{const saved={...record,id:add.result};stagePilot(tx,saved,true);done(saved);};
            box.delete('orden');
          }
          if(!quick){save();return;}
          // Revisar dentro de la misma transacción. Si hay faltantes, conservar
          // la orden y devolverla al cobro normal sin generar folio ni pago.
          const stock=box.get('stockDay'),book=box.get('libretas'),inventory=box.get('inventoryDaily');
          inventory.onsuccess=()=>{
            const out=Stock.idsFor(stock.result,sale.day);
            if(sale.items.some(p=>out.includes(Stock.productId(p.id)))){done(null);return;}
            const data=inventory.result??[];
            if(!DailyInventory.validateStored(data)){tx.abort();return;}
            if(!DailyInventory.stateFor(data,sale.day)){save();return;}
            const today=sales.index('fecha').getAll(sale.day);
            today.onsuccess=()=>{
              const rows=DailyInventory.rows(data,today.result.concat(Notebook.active(book.result,sale.day)),sale.day);
              if(DailyInventory.shortages(rows,sale.items,rules).short.length)done(null);
              else save();
            };
          };
        };
      };
    });
  }
  function getOrder(id) {
    return run(['ventas'],'readonly',(tx,done)=>{
      const q=tx.objectStore('ventas').get(id);
      q.onsuccess=()=>done(q.result);
    });
  }
  function orderLocks(t,daily=[],legacy=[]){
    const closed=day=>!!CashClose.latestClose(daily,day);
    return {
      payment:Model.paid(t)&&(closed(Model.saleDay(t))||legacy.some(c=>CashClose.inRange([t],c).length>0)),
      products:closed(t.day)||legacy.some(c=>c.day===t.day&&c.start==='00:00'&&c.end==='23:59')
    };
  }
  async function readOrderLocks(t){
    const [daily,legacy]=await Promise.all([getSetting('cashDaily'),getSetting('cashCloses')]);
    return orderLocks(t,daily,legacy);
  }
  function updateOrder(id,revision,action) {
    const extras=['pickup-extras','charge-extra'].includes(action.kind),editing=extras||action.kind==='edit';
    return run(pilotStores(editing?['ventas','caja']:['ventas']),'readwrite',(tx,done)=>{
      const store=tx.objectStore('ventas'), query=store.get(id);
      const box=editing?tx.objectStore('caja'):null;
      const daily=box?.get('cashDaily'),oldCuts=box?.get('cashCloses'),rules=box?.get('inventoryRules'),stock=box?.get('stockDay');
      const book=extras?box.get('libretas'):null;
      const inventory=extras?box.get('inventoryDaily'):null;
      (inventory||stock||query).onsuccess=()=>{
        try{
          if(!query.result||(query.result.audit||[]).length!==revision)throw new Error('Este pedido cambió. Ciérralo y vuelve a abrirlo.');
          const before=query.result,now=new Date();
          // Solo una solicitud deliberada puede incorporar un pedido anterior
          // que 1.4.23 dejó fuera de reparto por falta de domicilio.
          const enroll=action.kind==='delivery-address'&&action.enroll===true&&!before.reparto;
          if(enroll&&(!realReparto()||!Pilot.prepareNew()))throw new Error('Comprueba la vinculación de reparto.');
          const updated=Model.transition(before,action,now);
          if(enroll)updated.reparto=true;
          function save(){
            store.put(updated);
            stagePilot(tx,updated,enroll);
            done({updated});
          }
          if(editing){
            const changed=updated.items.length!==before.items.length||updated.items.some((p,i)=>
              p.id!==before.items[i].id||p.qty!==before.items[i].qty||p.price!==before.items[i].price);
            const locks=orderLocks(before,daily.result,oldCuts.result);
            if(locks.payment&&(!extras||changed))throw new Error('Este cobro ya está en un corte guardado y no se puede editar.');
            if(changed&&locks.products)throw new Error('Las cantidades ya están en un corte guardado y no se pueden editar.');
            if(changed){
              const previous=new Map(),current=new Map();
              for(const [map,items] of [[previous,before.items],[current,updated.items]])
                for(const p of items)map.set(p.id,(map.get(p.id)||0)+p.qty);
              const unavailable=Stock.idsFor(stock.result,now);
              if([...current].some(([id,qty])=>qty>(previous.get(id)||0)&&unavailable.includes(Stock.productId(id))))
                throw new Error('No se puede aumentar un producto agotado por hoy.');
              const historical=before.includedRules??[],configured=rules.result??[];
              if(!DailyInventory.validRules(configured))throw new Error('No se pudieron leer las reglas de existencias.');
              const newPresentations=updated.items.filter(p=>!before.items.some(x=>Stock.productId(x.id)===Stock.productId(p.id))
                &&!historical.some(r=>r.from===Stock.productId(p.id)));
              const added=DailyInventory.rulesFor(newPresentations,configured);
              if(added.length)updated.includedRules=[...historical,...added.filter(r=>!historical.some(h=>h.from===r.from&&h.id===r.id))];
              // El folio ya descuenta la cantidad original. Comprobar solo
              // el consumo adicional y guardar en la misma transacción.
              if(extras&&DailyInventory.stateFor(inventory.result??[],before.day)){
                const previousUse=DailyInventory.usage(before.items,before.includedRules);
                const newUse=DailyInventory.usage(updated.items,updated.includedRules);
                const dayOrders=store.index('fecha').getAll(before.day);
                dayOrders.onsuccess=()=>{
                  const rows=DailyInventory.rows(inventory.result,dayOrders.result.concat(Notebook.active(book.result,before.day)),before.day);
                  const low=rows.find(r=>r.expected!==null&&
                    (newUse.get(r.id)||0)-(previousUse.get(r.id)||0)>Math.max(0,r.expected));
                  if(low){done({error:'Revisa las existencias de '+DailyInventory.byId.get(low.id).name+'.'});return;}
                  save();
                };
                return;
              }
            }
          }
          save();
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
  // Una lectura consistente para corte, existencias y reportes. Pedidos, reparto
  // y reimpresiones siguen consultando exclusivamente ventas con folio.
  function activity(day){
    return run(['ventas','caja'],'readonly',(tx,done)=>{
      const book=tx.objectStore('caja').get('libretas');
      const index=tx.objectStore('ventas').index('fecha');
      const sales=day?index.getAll(day):index.getAll();
      sales.onsuccess=()=>done(sales.result.concat(Notebook.active(book.result,day)));
    });
  }
  function notebookDay(day,draft){
    return run(['ventas','caja'],draft?'readwrite':'readonly',(tx,done)=>{
      const box=tx.objectStore('caja'),book=box.get('libretas'),daily=box.get('cashDaily');
      const legacy=box.get('cashCloses'),rules=box.get('inventoryRules');
      const sales=tx.objectStore('ventas').getAll();
      sales.onsuccess=()=>{
        try{
          const rows=book.result??[],orders=sales.result;
          const closed=!!CashClose.latestClose(daily.result??[],day)||(legacy.result??[]).some(c=>c.day===day);
          if(!draft){
            done({value:{...Notebook.context(rows,orders,day),closed,log:rows.filter(r=>r.day===day)}});
            return;
          }
          if(closed)throw new Error('Ese día ya tiene cierre. No se modificó la caja.');
          if(day!==draft.day)throw new Error('Cambió la fecha. Reabre la libreta.');
          const result=Notebook.append(rows,orders,rules.result??[],draft);
          box.put(result,'libretas');
          done({value:result.at(-1)});
        }catch(error){done({error});}
      };
    }).then(({value,error})=>{if(error)throw error;return value;});
  }
  function customers() {
    return run(['clientes'],'readonly',(tx,done)=>{
      const q=tx.objectStore('clientes').getAll();
      q.onsuccess=()=>done(q.result);
    });
  }
  function saveDraftCustomer(data,order) {
    return saveCustomer(data,undefined,order);
  }
  function saveCustomer(data,id,draft) {
    return run(draft?['clientes','caja']:['clientes'],'readwrite',(tx,done)=>{
      const store=tx.objectStore('clientes');
      const lookup=store.index('celular').get(data.phone);
      lookup.onsuccess=()=>{
        if(lookup.result && lookup.result.id!==id){done({duplicate:true});return;}
        if(!id){
          const q=store.add(data);
          q.onsuccess=()=>{
            const customer={...data,id:q.result};
            if(draft)tx.objectStore('caja').put({...draft,customerId:customer.id},'orden');
            done({customer});
          };
        }else{
          const q=store.get(id);
          q.onsuccess=()=>{
            if(!q.result){done({missing:true});return;}
            const put=store.put({...data,id});
            put.onsuccess=()=>done({customer:{...data,id}});
          };
        }
      };
    });
  }
  function deleteCustomer(id) {
    return run(['clientes'],'readwrite',tx=>tx.objectStore('clientes').delete(id));
  }
  const settingsKeys=['libretas','pausedDrafts','cashCloses','cashDaily','stockDay','deliveryZones','inventoryDaily','inventoryRules','rushHidden',Model.catalogKey];
  // Verificar el efectivo y registrar el movimiento en la misma transacción.
  function recordMove(fields){
    return run(['ventas','caja'],'readwrite',(tx,done)=>{
      const box=tx.objectStore('caja'),daily=box.get('cashDaily'),book=box.get('libretas');
      const sales=tx.objectStore('ventas').getAll();
      sales.onsuccess=()=>{
        try{
          const paid=sales.result.filter(t=>Model.reportable(t)&&Model.saleDay(t)===fields.day);
          const cash=paid.concat(Notebook.active(book.result,fields.day)).reduce((n,t)=>n+Model.paidBy(t,'Efectivo'),0);
          const value=CashClose.appendMove(daily.result??[],fields,cash);
          box.put(value,'cashDaily');
          done({value});
        }catch(error){done({error});}
      };
    }).then(({value,error})=>{if(error)throw error;return value;});
  }
  function getSetting(key) {
    if(!settingsKeys.includes(key))return Promise.reject(new Error('Ajuste desconocido.'));
    return run(['caja'],'readonly',(tx,done)=>{
      const q=tx.objectStore('caja').get(key);
      q.onsuccess=()=>done(q.result);
    });
  }
  function updateSetting(key,update) {
    if(!settingsKeys.includes(key))return Promise.reject(new Error('Ajuste desconocido.'));
    return run(['caja'],'readwrite',(tx,done)=>{
      const box=tx.objectStore('caja'),q=box.get(key);
      q.onsuccess=()=>{
        try{
          const value=update(q.result);
          box.put(value,key);
          done({value});
        }catch(error){done({error});}
      };
    }).then(result=>{if(result.error)throw result.error;return result.value;});
  }
  // Validar ambos registros antes de escribir. Un error revierte toda la apertura.
  function saveShift(update){
    return run(['caja'],'readwrite',(tx,done)=>{
      const box=tx.objectStore('caja');
      const cash=box.get('cashDaily'),stock=box.get('inventoryDaily');
      stock.onsuccess=()=>{
        let next;
        try{next=update(cash.result??[],stock.result??[]);}
        catch(error){done({error});return;}
        if(next.cash!==undefined)box.put(next.cash,'cashDaily');
        if(next.stock!==undefined)box.put(next.stock,'inventoryDaily');
        done({next});
      };
    }).then(({error,next})=>{if(error)throw error;return next;});
  }
  function stripDraftContact(draft){
    if(!draft)return;
    // Al restaurar en otro dispositivo, no sustituir un número manual o borrado
    // con el de la ficha sin que la cajera vuelva a autorizarlo.
    if(draft.deliveryPhoneDraft!=null)draft.shareDeliveryPhone=false;
    delete draft.deliveryPhoneDraft;
  }
  function backup() {
    return run(['ventas','clientes','caja'],'readonly',(tx,done)=>{
      const out={ventas:[],clientes:[],orden:null,settings:{}},box=tx.objectStore('caja');
      const requests=[
        ['ventas',tx.objectStore('ventas').getAll()],
        ['clientes',tx.objectStore('clientes').getAll()],
        ['orden',box.get('orden')]
      ];
      for(const [key,q] of requests)q.onsuccess=()=>{
        // Una copia restaurada no hereda permisos ni el contacto de una entrega.
        if(key==='ventas')for(const sale of q.result){delete sale.deliveryPhone;delete sale.reparto;}
        if(key==='orden')stripDraftContact(q.result);
        out[key]=q.result??null;done(out);
      };
      for(const key of settingsKeys){
        const q=box.get(key);
        q.onsuccess=()=>{
          if(key==='pausedDrafts')for(const row of q.result||[])stripDraftContact(row.draft);
          if(q.result!==undefined)out.settings[key]=q.result;
          done(out);
        };
      }
    });
  }
  function restore(copy) {
    // Disallow restoring any business backup into the network-connected sandbox.
    if(pilotOnly())return Promise.resolve({occupied:true});
    return run(['ventas','clientes','caja'],'readwrite',(tx,done)=>{
      const sales=tx.objectStore('ventas'), clients=tx.objectStore('clientes'), box=tx.objectStore('caja');
      const a=sales.count(),b=clients.count(),c=box.get('orden');
      const settings=settingsKeys.map(key=>box.get(key));
      settings[settings.length-1].onsuccess=()=>{
        if(a.result||b.result||c.result?.items?.length||settings.some(q=>q.result!==undefined)){
          done({occupied:true});return;
        }
        for(const sale of copy.ventas)sales.add(sale);
        for(const customer of copy.clientes)clients.add(customer);
        if(copy.orden)box.put(copy.orden,'orden');
        else box.delete('orden');
        for(const key of settingsKeys)
          if(Object.prototype.hasOwnProperty.call(copy.settings||{},key))box.put(copy.settings[key],key);
        done({occupied:false});
      };
    });
  }
  return {open,pilotPending,pilotAck,draft,saveDraft,switchDraft,recentOrders,checkout,getOrder,updateOrder,readOrderLocks,byDay,range,activity,notebookDay,customers,saveCustomer,saveDraftCustomer,deleteCustomer,backup,restore,getSetting,updateSetting,saveShift,recordMove};
})();
