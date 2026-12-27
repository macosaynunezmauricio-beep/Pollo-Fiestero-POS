'use strict';
const Backup=(()=>{
  const version=1, signature='POLLO-FIESTERO-CAJA/1', maximum=32*1024*1024;
  const encode=new TextEncoder(), decode=new TextDecoder('utf-8',{fatal:true});
  const header=encode.encode(signature);
  const number=(n,min=0)=>Number.isSafeInteger(n)&&n>=min;
  const str=(s,len=300)=>typeof s==='string'&&s.length<=len;
  const obj=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
  const id=(s)=>str(s,120)&&/^[a-zA-Z0-9_-]+$/.test(s);
  const product=p=>obj(p)&&id(p.id)&&str(p.name,200)&&!/[<>]/.test(p.name)&&
    [0,1,2].includes(p.group)&&number(p.price)&&number(p.qty,1)&&number(p.grams)&&number(p.quarters)&&
    (p.autoPairs===undefined||p.id==='dos'&&number(p.autoPairs,1)&&p.autoPairs<=p.qty)&&
    (p.inHand===undefined||p.group===2&&number(p.inHand,1)&&p.inHand<=p.qty);
  const items=x=>Array.isArray(x)&&x.length<=3000&&x.every(product);
  function unique(rows,key,optional=false){
    const seen=new Set();
    return rows.every(row=>{
      const val=row[key];
      if(optional&&val==null)return true;
      if(seen.has(val))return false;
      seen.add(val);return true;
    });
  }
  function validPaused(rows,data){
    if(!Array.isArray(rows)||rows.length>2)return false;
    const ids=new Set(data.ventas.map(v=>v.orderId));
    if(data.orden)ids.add(data.orden.id);
    for(const row of rows){
      if(!obj(row)||!number(row.at,1)||row.at>8640000000000000)return false;
      const d=row.draft;
      if(!obj(d)||!id(d.id)||ids.has(d.id)||!items(d.items)||!d.items.length||
         d.deliveryPhoneDraft!==undefined||d.reparto!==undefined||
         (d.customerId!=null&&!number(d.customerId,1))||
         (d.kitchenNote!=null&&!str(d.kitchenNote,180))||
         (d.delivery!=null&&(!obj(d.delivery)||!['pickup','delivery'].includes(d.delivery.type)||
          !number(d.delivery.fee)||d.delivery.colonia!=null&&!str(d.delivery.colonia))))return false;
      ids.add(d.id);
    }
    return true;
  }
  function validate(data) {
    if(!obj(data)||!Array.isArray(data.ventas)||!Array.isArray(data.clientes)||
      !data.ventas.every(s=>obj(s)&&s.notebook===undefined&&number(s.id,1)&&(s.orderId==null||id(s.orderId))&&
        items(s.items)&&(s.extraPayments===undefined||(typeof Model==='undefined'?require('./model.js'):Model).validExtraPayments(s))&&(s.includedRules===undefined||typeof DailyInventory!=='undefined'&&DailyInventory.validRules(s.includedRules))&&number(s.total)&&str(s.day,10)&&/^\d{4}-\d\d-\d\d$/.test(s.day)&&
        str(s.time,40)&&Number.isFinite(Date.parse(s.time))&&
        (s.readyPart===undefined||['chicken','poc'].includes(s.readyPart)&&
          s.delivery?.type!=='delivery'&&s.items.some(p=>p.group===0)&&s.items.some(p=>p.group===1))&&
        (s.audit==null||Array.isArray(s.audit)))||
      !data.clientes.every(c=>obj(c)&&number(c.id,1)&&str(c.name,300)&&
        typeof c.phone==='string'&&/^\d{10}$/.test(c.phone))||
      !unique(data.ventas,'id')||!unique(data.ventas,'orderId',true)||
      !unique(data.clientes,'id')||!unique(data.clientes,'phone')||
      !(data.orden===null||obj(data.orden)&&id(data.orden.id)&&items(data.orden.items)))
      throw new Error('El respaldo no contiene datos válidos de esta caja.');
    if(data.settings!==undefined&&(!obj(data.settings)||
      Object.keys(data.settings).some(key=>!['pausedDrafts','cashCloses','cashDaily','stockDay','deliveryZones','inventoryDaily','inventoryRules','productCatalog','rushHidden','libretas'].includes(key))||
      (Object.hasOwn(data.settings,'libretas')&&!(typeof Notebook==='undefined'?require('./libreta.js'):Notebook).validate(data.settings.libretas))||
      (Object.hasOwn(data.settings,'rushHidden')&&!(typeof DailyInventory==='undefined'?require('./inventory.js'):DailyInventory).validHidden(data.settings.rushHidden))||
      (Object.prototype.hasOwnProperty.call(data.settings,'pausedDrafts')&&!validPaused(data.settings.pausedDrafts,data))||
      (Object.prototype.hasOwnProperty.call(data.settings,'productCatalog')&&
        !(typeof Model==='undefined'?require('./model.js'):Model).validCatalog(data.settings.productCatalog))||
      (Object.prototype.hasOwnProperty.call(data.settings,'cashCloses')&&
        (typeof CashClose==='undefined'||!CashClose.validateStored(data.settings.cashCloses)))||
      (Object.prototype.hasOwnProperty.call(data.settings,'cashDaily')&&
        !(typeof CashClose==='undefined'?require('./cut.js'):CashClose).validateDaily(data.settings.cashDaily))||
      (Object.prototype.hasOwnProperty.call(data.settings,'stockDay')&&
        (typeof Stock==='undefined'||!Stock.validateStored(data.settings.stockDay)))||
      (Object.prototype.hasOwnProperty.call(data.settings,'deliveryZones')&&
        (typeof Zones==='undefined'||!Zones.validateStored(data.settings.deliveryZones)))||
      (Object.prototype.hasOwnProperty.call(data.settings,'inventoryRules')&&
        (typeof DailyInventory==='undefined'||!DailyInventory.validRules(data.settings.inventoryRules)))||
      (Object.prototype.hasOwnProperty.call(data.settings,'inventoryDaily')&&
        (typeof DailyInventory==='undefined'||!DailyInventory.validateStored(data.settings.inventoryDaily)))))
      throw new Error('El respaldo contiene ajustes que esta versión no puede restaurar.');
    return data;
  }
  async function derive(password,salt) {
    const material=await crypto.subtle.importKey('raw',encode.encode(password.normalize('NFC')),'PBKDF2',false,['deriveKey']);
    return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:600000},material,
      {name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  }
  async function encrypt(data,password) {
    if(typeof password!=='string'||password.normalize('NFC').length<12||password.length>128)
      throw new Error('Usa una contraseña de 12 a 128 caracteres.');
    const plaintext=encode.encode(JSON.stringify({version,createdAt:new Date().toISOString(),data:validate(data)}));
    if(plaintext.length+header.length+44>maximum)throw new Error('La caja supera el tamaño máximo del respaldo.');
    const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
    const encrypted=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:header},
      await derive(password,salt),plaintext));
    const file=new Uint8Array(header.length+salt.length+iv.length+encrypted.length);
    file.set(header);file.set(salt,header.length);file.set(iv,header.length+16);file.set(encrypted,header.length+28);
    return file;
  }
  async function decrypt(file,password) {
    if(!(file instanceof Uint8Array)||file.length<header.length+44||file.length>maximum||
        !header.every((x,i)=>file[i]===x))throw new Error('El archivo no es un respaldo compatible de Pollo Fiestero Caja.');
    if(typeof password!=='string'||password.length<12||password.length>128)
      throw new Error('Escribe la contraseña del respaldo.');
    const at=header.length,salt=file.slice(at,at+16),iv=file.slice(at+16,at+28);
    let plaintext;
    try {
      plaintext=await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:header},
        await derive(password,salt),file.subarray(at+28));
    }catch{throw new Error('Contraseña incorrecta o respaldo dañado. No se cambió la caja.');}
    let decoded;
    try{decoded=JSON.parse(decode.decode(plaintext));}catch{throw new Error('El contenido del respaldo no es válido.');}
    if(decoded?.version!==version||!Number.isFinite(Date.parse(decoded.createdAt)))
      throw new Error('La versión del respaldo no es compatible.');
    validate(decoded.data);
    return decoded;
  }
  return {encrypt,decrypt,maximum};
})();
if(typeof module!=='undefined')module.exports=Backup;

let pendingBackup=null, backupFile=null;

function backupDialog(){
  pendingBackup=null;
  backupFile=null;
  modalView('backup','Respaldo de la caja',
    '<p>Copia cifrada de ventas, libretas, pedidos, bitácora, clientes, cortes, disponibilidad, colonias locales, la orden abierta y las órdenes en pausa. No se envía a la nube.</p>'+
    '<p class="hint">Guárdala fuera de la app. Sin la contraseña no se puede recuperar. Para proteger tus ventas, solo se restaura en una caja vacía.</p>'+
    '<div class="fileActions"><button class="primary" data-backup-action="create">Crear respaldo</button>'+
    '<button class="secondary" data-backup-action="choose">Restaurar respaldo</button></div>'+
    '<input id="backupFile" type="file" accept=".pfbackup,application/octet-stream" hidden>');
}

function backupPassword(create){
  modalView(create?'backupCreate':'backupPassword',create?'Crear respaldo cifrado':'Abrir respaldo',
    '<p class="hint">'+(create?'Elige una contraseña de al menos 12 caracteres. Guárdala aparte del archivo.':'Escribe la contraseña con la que protegiste esta copia.')+'</p>'+
    '<label class="field">Contraseña<input id="backupPassword" type="password" maxlength="128" autocomplete="off"></label>'+
    (create?'<label class="field">Repite la contraseña<input id="backupRepeat" type="password" maxlength="128" autocomplete="off"></label>':'')+
    '<button class="primary" data-backup-action="'+(create?'save':'read')+'">'+(create?'Elegir dónde guardar':'Revisar contenido')+'</button>');
}

async function withBackup(button,fn){
  if(saving||busyFile)return;
  saving=true;
  button.disabled=true;
  try{await fn();}
  catch(e){notice(e.message||'No se pudo usar el respaldo.');}
  finally{saving=false;button.disabled=false;}
}

function handleBackup(button){
  if(button.id==='openBackup'){backupDialog();return true;}
  const action=button.dataset.backupAction;
  if(!action)return false;
  if(action==='create')backupPassword(true);
  else if(action==='choose'){
    if(window.Archivos){
      if(!Archivos.openBackup())notice('Ya hay un selector de archivos abierto.');
    }else $('#backupFile').click();
  }else if(action==='save')withBackup(button,async()=>{
    const pass=$('#backupPassword').value;
    if(pass!==$('#backupRepeat').value)throw new Error('Las contraseñas no coinciden.');
    await pending;
    const file=await Backup.encrypt(await Storage.backup(),pass);
    await outputFile(new Blob([file],{type:'application/octet-stream'}),
      'Pollo-Fiestero-respaldo-'+new Date().toISOString().slice(0,19).replace(/:/g,'-')+'.pfbackup');
    backupDialog();
  });
  else if(action==='read')withBackup(button,async()=>{
    if(!backupFile)throw new Error('Vuelve a seleccionar el archivo.');
    pendingBackup=await Backup.decrypt(backupFile,$('#backupPassword').value);
    const {ventas,clientes,orden,settings}=pendingBackup.data;
    const pausedCount=settings?.pausedDrafts?.length||0;
    modalView('backupConfirm','Confirmar restauración',
      '<p>Respaldo del '+htmlText(fmtDate(new Date(pendingBackup.createdAt),{dateStyle:'medium',timeStyle:'short'}))+'.</p>'+
      '<p><b>'+ventas.length+'</b> ventas o pedidos, <b>'+clientes.length+'</b> clientes'+(orden?.items.length?' y un borrador.':'.')+'</p>'+
      (settings?.libretas?'<p>Días con libreta · '+Notebook.active(settings.libretas).length+'</p>':'')+
      (pausedCount?'<p>En pausa · '+pausedCount+'</p>':'')+
      '<p class="hint">Solo se puede restaurar si esta caja no tiene ventas, clientes ni una orden abierta o en pausa. Los folios y la bitácora se conservan.</p>'+
      '<button class="primary" data-backup-action="restore">Restaurar en esta caja</button>');
  });
  else if(action==='restore')withBackup(button,async()=>{
    if(!pendingBackup)return;
    await pending;
    const copy=pendingBackup.data;
    const result=await Storage.restore(copy);
    if(result.occupied)throw new Error('Esta caja ya tiene datos o ajustes de operación. No se cambió nada. Usa una instalación vacía.');
    pendingBackup=null;backupFile=null;lastCheckout=null;
    order=copy.orden||newOrder();
    pausedDrafts=copy.settings?.pausedDrafts||[];lastAddition=null;
    setPendingOrders(copy.ventas);
    await loadProductCatalog();
    await Promise.all([loadCustomers(),loadCashCloses(),Stock.load(),Zones.load()]);
    modal.close();dialog='';catalog();
    notice('Respaldo restaurado. Revisa los pedidos y el corte.');
  });
  return true;
}

if(typeof document!=='undefined'){
  document.addEventListener('change',async e=>{
    if(e.target.id!=='backupFile'||dialog!=='backup')return;
    const file=e.target.files?.[0];
    if(!file)return;
    if(file.size>Backup.maximum){notice('El archivo supera 32 MB.');return;}
    try{backupFile=new Uint8Array(await file.arrayBuffer());if(dialog==='backup')backupPassword(false);}
    catch{notice('No se pudo leer el respaldo.');}
  });
  modalCleanup();
  window.cajaBackupPicked=selected=>{
    if(!selected)return;
    try{
      if(dialog==='notebook'){NotebookUI.android();return;}
      if(dialog!=='backup')return;
      const parts=[];let length=0,chunk;
      while((chunk=Archivos.readBackupChunk())!==''){
        if(chunk===null)throw new Error('No se pudo leer el respaldo o supera 32 MB.');
        const bytes=Uint8Array.from(atob(chunk),c=>c.charCodeAt(0));
        length+=bytes.length;
        if(length>Backup.maximum)throw new Error('El archivo supera 32 MB.');
        parts.push(bytes);
      }
      backupFile=new Uint8Array(length);
      let offset=0;
      for(const bytes of parts){backupFile.set(bytes,offset);offset+=bytes.length;}
      backupPassword(false);
    }catch(e){notice(e.message||'No se pudo leer el respaldo.');}
    finally{Archivos.closeBackup();}
  };
}

function modalCleanup(){
  document.querySelector('#modal').addEventListener('close',e=>{
    if(e.currentTarget.open)return;
    pendingBackup=null;backupFile=null;
  });
}
