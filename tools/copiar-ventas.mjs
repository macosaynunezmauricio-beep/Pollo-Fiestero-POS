// Node 22+ and Android SDK Platform Tools (adb). Both apps must be installed.
import {execFileSync} from 'node:child_process';
import {setTimeout as pause} from 'node:timers/promises';

const oldPackage='mx.pollofiestero.pos';
const newPackage='mx.pollofiestero.pos.caja';
const activity='mx.pollofiestero.pos.MainActivity';
const adb=(...args)=>execFileSync('adb',args,{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();

async function withCaja(pkg, action){
  adb('shell','am','start','-W','-n',pkg+'/'+activity);
  let port;
  try{
    for(let attempt=0;attempt<45;attempt++){
      const pid=adb('shell','pidof',pkg,'||','true');
      if(pid && adb('shell','cat','/proc/net/unix').includes('webview_devtools_remote_'+pid)){
        port=adb('forward','tcp:0','localabstract:webview_devtools_remote_'+pid);
        break;
      }
      await pause(1000);
    }
    if(!port)throw new Error('No se abrió el acceso de depuración de '+pkg+'. Comprueba Android System WebView.');
    let target;
    for(let attempt=0;attempt<20 && !target;attempt++){
      const pages=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
      target=pages.find(p=>p.url==='https://caja.invalid/index.html' && p.type==='page');
      if(!target)await pause(500);
    }
    if(!target)throw new Error('No se encontró la pantalla de caja de '+pkg);
    const socket=new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve,reject)=>{socket.onopen=resolve;socket.onerror=reject;});
    let id=0;
    function evaluate(expression){
      return new Promise((resolve,reject)=>{
        const request=++id;
        const timeout=setTimeout(()=>{socket.removeEventListener('message',reply);reject(new Error('La caja tardó demasiado en responder.'));},90000);
        function reply(event){
          const msg=JSON.parse(event.data);
          if(msg.id!==request)return;
          clearTimeout(timeout);socket.removeEventListener('message',reply);
          if(msg.error||msg.result.exceptionDetails)reject(new Error(msg.error?.message||msg.result.exceptionDetails.exception?.description||'Error al leer los datos.'));
          else resolve(msg.result.result.value);
        }
        socket.addEventListener('message',reply);
        socket.send(JSON.stringify({id:request,method:'Runtime.evaluate',params:{expression,awaitPromise:true,returnByValue:true}}));
      });
    }
    try{return await action(evaluate);}finally{socket.close();}
  }finally{if(port)adb('forward','--remove','tcp:'+port);}
}

async function readSales(){
  return new Promise((resolve,reject)=>{
    const open=indexedDB.open('pollo-fiestero-pos');
    open.onerror=()=>reject(open.error);
    open.onsuccess=()=>{
      const db=open.result;
      if(!db.objectStoreNames.contains('ventas')){db.close();reject(new Error('La caja anterior aún no crea su base de datos. Abre la app una vez e inténtalo de nuevo.'));return;}
      const request=db.transaction('ventas').objectStore('ventas').getAll();
      request.onsuccess=()=>{db.close();resolve(request.result);};
      request.onerror=()=>{db.close();reject(request.error);};
    };
  });
}
async function mergeSales(sales){
  return new Promise((resolve,reject)=>{
    const open=indexedDB.open('pollo-fiestero-pos');
    open.onerror=()=>reject(open.error);
    open.onsuccess=()=>{
      const db=open.result;
      if(!db.objectStoreNames.contains('ventas')){db.close();reject(new Error('La caja nueva aún no crea su base de datos. Abre la app una vez e inténtalo de nuevo.'));return;}
      const tx=db.transaction('ventas','readwrite');
      const store=tx.objectStore('ventas'),orders=store.index('orden');
      let i=0,added=0,renumbered=0;
      tx.onabort=()=>{db.close();reject(tx.error||new Error('Se canceló la copia.'));};
      tx.oncomplete=()=>{db.close();resolve({added,renumbered});};
      function next(){
        if(i===sales.length)return;
        const sale={...sales[i++]};
        const seen=orders.getKey(sale.orderId);
        seen.onsuccess=()=>{
          if(seen.result!==undefined){next();return;}
          const folio=store.getKey(sale.id);
          folio.onsuccess=()=>{
            if(folio.result!==undefined){delete sale.id;renumbered++;}
            const add=store.add(sale);
            add.onsuccess=()=>{added++;next();};
          };
        };
      }
      next();
    };
  });
}
try{
  const devices=adb('devices').split(/\r?\n/).slice(1).filter(line=>/\sdevice$/.test(line));
  if(devices.length!==1)throw new Error('Conecta un solo teléfono y acepta la depuración USB.');
  for(const pkg of [oldPackage,newPackage]){
    if(!adb('shell','pm','path',pkg).startsWith('package:'))throw new Error('Instala las dos versiones de la caja antes de empezar.');
  }
  const sales=await withCaja(oldPackage,run=>run('('+readSales.toString()+')()'));
  if(!sales.length){console.log('La caja anterior no tiene ventas guardadas.');}
  else{
    const result=await withCaja(newPackage,run=>run('('+mergeSales.toString()+')('+JSON.stringify(sales)+')'));
    console.log('Ventas copiadas: '+result.added+'. Ya presentes: '+(sales.length-result.added)+'. Folios reasignados por coincidencia: '+result.renumbered+'.');
  }
}catch(e){console.error('No se completó la copia. '+e.message);process.exitCode=1;}
