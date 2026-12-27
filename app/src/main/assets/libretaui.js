'use strict';
const NotebookUI=(()=>{
  let state=null;
  const amount=c=>c==null?'':String(c/100);
  const dayLabel=day=>new Intl.DateTimeFormat('es-MX',{timeZone:'UTC',dateStyle:'long'}).format(new Date(day+'T12:00:00Z'));
  const action=(key,title,kind='secondary')=>`<button type="button" class="${kind}" data-book="${key}">${title}</button>`;
  const onlySheet=ctx=>ctx.prior&&!ctx.prior.removed?ctx.prior:null;
  function panel(sheet){
    return `<section class="bookPanel"><div>${sheet?
      `<b>Libreta · ${money(sheet.total)}</b><small>Incluida en el corte${sheet.fees?' · '+money(sheet.fees)+' de envío':''}</small>`:
      '<b>Ventas en papel</b><small>Trae las ventas que faltan en Caja.</small>'}</div>
      ${sheet?action('detail','Ver libreta'):action('open','Importar libreta')}</section>`;
  }
  function promptForChat(){
    return [
      'Convierte la foto de la libreta de El Pollo Fiestero a un archivo .json UTF-8 para Caja. Usa este formato de ejemplo, con los datos reales de la foto.',
      JSON.stringify({formato:Notebook.format,fecha:selectedDay,productos:[{id:'entero',cantidad:1}],pagos:{efectivo:null,tarjeta:null,transferencia:null},envios:0,dudas:[]}),
      'Confirma la fecha y pregunta si la hoja repite folios de la tablet. Incluye solo ventas cobradas que faltan en Caja. Una fila por id con cantidad entera. Las porciones iniciales entre paréntesis, el fondo de caja, los aportes y gastos van aparte. No guardes nombres ni teléfonos.',
      'Usa pesos, con hasta dos decimales. Pagos sin confirmar en null. En envios suma solo las tarifas cobradas. Si está escrito el total vendido, incluye total. Señala en dudas lo que deba revisar. Si falta un dato esencial, pregúntame antes de generar el archivo. No inventes cantidades.',
      'Para granel (poc-chuc) o granelt (tortillas) especifica precio en pesos por porción y agrupa por importe. Para los demás productos omite precio salvo que haya un cambio confirmado.',
      'Catálogo de la tablet en pesos',
      ...Model.products.map(p=>p.id+' = '+p.name+' · '+amount(p.price))
    ].join('\\n');
  }
  function open(){
    state=null;
    modalView('notebook','Importar libreta',`<div class="bookStart">
      <p>Manda al chat la foto de la hoja con la fecha y todas las rayas. Descarga el archivo de ventas que recibas.</p>
      ${action('file','Elegir archivo de libreta','primary')}
      <input id="bookFile" type="file" accept=".json,.txt,application/json,text/plain" hidden>
      <details><summary>También puedes pegar el texto</summary>
        <label class="field">Datos del chat<textarea id="bookText" maxlength="${Notebook.maximum}" rows="5" placeholder="Pega aquí el contenido del archivo"></textarea></label>
        ${action('paste','Revisar datos')}</details>
      <details><summary>Indicaciones para otro chat</summary>
        <p class="hint">Copia este texto junto con la foto para compartir el formato y tu catálogo de precios.</p>
        <textarea id="bookPrompt" readonly rows="5" aria-label="Instrucciones para convertir la foto">${htmlText(promptForChat())}</textarea>
        ${action('select','Seleccionar texto','quiet')}</details>
      <p class="hint">Primero verás los totales. Solo se guardan al confirmar.</p>
      ${action('manual','Capturar a mano · '+dayLabel(selectedDay),'quiet')}
    </div>`);
    $('#bookFile').onchange=async e=>{
      const picker=e.target,file=picker.files?.[0];picker.value='';
      if(!file)return;
      try{
        if(file.size>Notebook.maximum)throw new Error('El archivo supera 128 KB. Elige el JSON de la libreta.');
        const raw=await file.text();
        if(picker.isConnected&&modal.open)read(raw);
      }catch(e){notice(e.message||'No se pudo abrir el archivo.');}
    };
  }
  function android(){
    const decoder=new TextDecoder('utf-8',{fatal:true});
    let chunk,text='',size=0;
    while((chunk=Archivos.readBackupChunk())!==''){
      if(chunk===null)throw new Error('No se pudo leer el archivo de libreta.');
      const bytes=Uint8Array.from(atob(chunk),ch=>ch.charCodeAt(0));
      size+=bytes.length;
      if(size>Notebook.maximum)throw new Error('Elige el archivo JSON de la libreta, de hasta 128 KB.');
      text+=decoder.decode(bytes,{stream:true});
    }
    read(text+decoder.decode());
  }
  function read(text){
    try{review(Notebook.parse(text));}catch(e){notice(e.message);}
  }
  function breakdown(row){
    return `<div class="bookBreak">${row.items.map(p=>`<div><span>${p.qty} × ${htmlText(p.name)}</span><b>${money(p.qty*p.price)}</b></div>`).join('')}
      ${row.fees?`<div><span>Tarifas de envío</span><b>${money(row.fees)}</b></div>`:''}
      <p>${Model.methods.map(m=>m+' '+money(row.split[m])).join(' · ')}</p></div>`;
  }
  async function detail(){
    const day=selectedDay;
    const ctx=await Storage.notebookDay(day),prior=onlySheet(ctx);
    if(view!=='historial'||day!==selectedDay||modal.open)return;
    if(!prior){notice('La libreta cambió. Vuelve a abrir Historial.');return;}
    state={ctx,day};
    modalView('notebook','Libreta · '+money(prior.total),`<div class="bookWrap">
      <b>${dayLabel(day)} · Versión ${prior.revision}</b>${breakdown(prior)}
      <p class="hint">Incluida en el corte y las existencias. No genera folios, impresiones ni repartos.</p>
      <details><summary>Historial de cambios</summary>${ctx.log.slice().reverse().map(r=>`<p>
        <b>${r.revision} · ${r.removed?'Retirada':money(r.total)}</b> · ${htmlText(fmtDate(new Date(r.savedAt),{dateStyle:'short',timeStyle:'short'}))}
        ${r.reason?' · '+htmlText(r.reason):''}</p>${r.removed||r===prior?'':breakdown(r)}`).join('')}</details>
      ${ctx.closed?'<p>El día ya tiene cierre.</p>':`<details><summary>Retirar la libreta de esta fecha</summary>
        <p>Se quitarán ${money(prior.total)} y sus cantidades del día. Se conserva la bitácora y todos los folios.</p>
        <label class="field">Motivo<input id="bookReason" maxlength="160"></label>
        ${action('remove','Confirmar retiro de la libreta')}</details>`}</div>`,
      ctx.closed?action('exit','Cerrar'):`<div class="bookActions">${action('open','Cargar otra hoja')}${action('edit','Corregir libreta','primary')}</div>`);
    $('.checkoutScroll').scrollTop=0;
  }
  const checkBox=(id,text)=>`<label class="bookCheck"><input type="checkbox" id="${id}"><span>${text}</span></label>`;
  function row(p){
    const id=Notebook.idOf(p),current=Model.products.find(x=>x.id===id),bulk=!current;
    return `<div class="bookLine" data-book-id="${id}">
      <div><b>${htmlText(p.name)}</b><small data-line-sum></small></div>
      <label>Cantidad<input data-bqty inputmode="numeric" maxlength="4" value="${p.qty}"></label>
      <label>${bulk?'Porción $':'Precio $'}<input data-bprice inputmode="decimal" maxlength="8" value="${amount(p.price)}"></label>
      <button type="button" data-book="drop" aria-label="Quitar ${htmlText(p.name)}">×</button>
    </div>`;
  }
  function warning(ctx){
    if(!ctx.real.length)return '';
    const paid=Model.summarize(ctx.paid);
    return `<div class="bookWarn"><b>La tablet ya tiene ${ctx.real.length} ${ctx.real.length===1?'folio relacionado':'folios relacionados'} · ${money(paid.total)} cobrados en esta fecha</b>
      <details><summary>Comparar con la tablet</summary>${ctx.real.map(t=>`<p>Folio ${folio(t)} · ${Model.paid(t)?money(t.total)+' · '+Model.saleDay(t):'Sin cobrar'}<br>
      ${t.items.map(p=>p.qty+' × '+htmlText(p.name)).join(', ')}</p>`).join('')}</details>
      Excluye de la hoja los folios de la tablet, incluso los pendientes. Caja no puede distinguir una misma venta en papel y en pantalla.</div>`;
  }
  async function review(draft){
    const {day,items,fees,split,doubts,control}=draft;
    const anchor=$('#modalBody').firstElementChild;
    try{
      if(!Model.allowedPaymentDay({day:'2000-01-01'},day,Model.businessDay(new Date())))throw new Error('Selecciona una fecha válida en el corte.');
      const ctx=await Storage.notebookDay(day),prior=onlySheet(ctx);
      if(!modal.open||dialog!=='notebook'||!anchor.isConnected)return;
      if(ctx.closed)throw new Error('El '+dayLabel(day)+' ya tiene cierre. No se modificó la caja.');
      state={day,ctx,control};
      const groups=Model.groups.map((name,g)=>`<optgroup label="${name}">${Model.products.filter(p=>p.group===g).map(
        p=>`<option value="${p.id}">${htmlText(p.name)}</option>`).join('')}</optgroup>`).join('');
      modalView('notebook','Revisar libreta',`<div class="bookWrap" id="bookReview">
        <div class="bookDate"><strong>${dayLabel(day)}</strong>${action('open','Cambiar archivo','quiet')}</div>
        ${warning(ctx)}
        ${prior?`<div class="bookWarn"><b>Ya guardaste ${money(prior.total)} de libreta.</b> Esta versión sustituirá la hoja completa de ese día.
          <details><summary>Ver hoja actual</summary>${breakdown(prior)}</details></div>`:''}
        ${doubts.length?`<div class="bookWarn"><b>Confirma en el papel y corrige debajo</b>${doubts.map((s,i)=>checkBox('bookDoubt'+i,htmlText(s))).join('')}</div>`:''}
        <h3>Productos cobrados</h3>
        <p class="hint">Una raya por presentación. Dos pollos en promoción cuentan como una venta de «Dos pollos». Omite las porciones iniciales entre paréntesis.</p>
        <div id="bookLines">${items.map(row).join('')}</div>
        <div class="bookAdd"><select id="bookSelect" aria-label="Producto a agregar">${groups}<option value="granel">Poc-chuc a granel</option><option value="granelt">Tortillas a granel</option></select>
          ${action('add','Agregar')}</div>
        <label class="bookFees">Tarifas de envío cobradas ($)<input id="bookFees" inputmode="decimal" value="${amount(fees)}" maxlength="12"></label>
        <h3>Pagos de la libreta</h3>
        <p class="hint">Solo lo cobrado. El fondo, los aportes de cambio, las compras y los retiros se registran por separado.</p>
        <div class="bookPayments">${Model.methods.map(m=>`<label>${m} ($)<input id="book${m}" inputmode="decimal" maxlength="12" placeholder="Sin dato" value="${amount(split[m])}"></label>`).join('')}</div>
        ${action('cash','El resto fue en efectivo','quiet')}
        ${control==null?'':`<p>Total escrito en la hoja · <b>${money(control)}</b></p>`}
        ${ctx.real.length?checkBox('bookMixed','Quité las ventas que ya están en la tablet.'):''}
        ${prior?`<label class="field">Motivo de la corrección<input id="bookReason" maxlength="160"></label>${checkBox('bookReplace','Sustituir la libreta anterior de este día.') }`:''}
        ${checkBox('bookConfirm','Verifiqué fecha, cantidades y pagos con la libreta.')}
      </div>`,`<div class="bookActions"><div role="status"><b id="bookTotal"></b><small id="bookBalance"></small></div>
        ${action('save',prior?'Guardar corrección':'Guardar libreta','primary')}</div>`);
      $('.checkoutScroll').scrollTop=0;
      $('#bookReview').addEventListener('input',e=>{
        if(e.target.type!=='checkbox')$('#bookConfirm').checked=false;
        update();
      });
      update();
    }catch(e){notice(e.message);}
  }
  function readItems(){
    const items=[];
    for(const el of $('#bookLines').children){
      const q=el.querySelector('[data-bqty]').value.trim(),price=cents(el.querySelector('[data-bprice]').value);
      const label=el.querySelector('[data-line-sum]'),id=el.dataset.bookId;
      label.textContent='';
      const p=Notebook.line(id,/^\d+$/.test(q)?Number(q):NaN,price);
      const regular=Model.products.find(x=>x.id===id);
      const extra=regular?(regular.price===price?'':' · Catálogo '+money(regular.price)):' · '+p.grams*p.qty+' g';
      label.textContent=(p.qty?money(price*p.qty):'Se omite')+extra;
      if(p.qty)items.push(p);
    }
    return items;
  }
  function values(){
    const split=Object.fromEntries(Model.methods.map(m=>[m,cents($('#book'+m).value)]));
    return {day:state.day,control:state.control,items:readItems(),fees:cents($('#bookFees').value),split,
      stamp:state.ctx.stamp,mixed:!!$('#bookMixed')?.checked,replace:!!$('#bookReplace')?.checked,reason:$('#bookReason')?.value.trim()||''};
  }
  const allCash=()=>!$('#bookTarjeta').value.trim()&&!$('#bookTransferencia').value.trim();
  function update(){
    $('#fileFeedback').textContent='';
    $('[data-book=cash]').textContent=allCash()?'Todo fue en efectivo':'El resto fue en efectivo';
    const save=$('[data-book=save]'),label=$('#bookBalance'),title=$('#bookTotal');
    save.disabled=true;
    title.textContent='Revisar libreta';
    try{
      const draft=values(),total=Model.total(draft.items)+draft.fees;
      if(Number.isFinite(total))title.textContent='Libreta · '+money(total);
      const paid=Object.values(draft.split).reduce((a,b)=>a+b,0);
      if(Number.isFinite(paid)&&paid!==total&&Number.isFinite(total)){
        label.textContent=(paid<total?'Faltan ':'Sobran ')+money(Math.abs(total-paid))+' en pagos';return;
      }
      Notebook.check(draft);
      const prev=onlySheet(state.ctx);
      if(prev&&Notebook.signature(prev)===Notebook.signature(draft))throw new Error('Esta hoja ya está guardada.');
      const gross=Model.summarize(state.ctx.paid).total+total;
      const pending=$('#bookReview input[type=checkbox]:not(:checked)');
      const reminder=prev&&!draft.reason?'Falta el motivo':pending?.id.startsWith('bookDoubt')?'Revisa las dudas':pending?'Confirma abajo':'';
      label.textContent='Cuadra · Día '+money(gross)+(reminder?' · '+reminder:'');
      save.disabled=!!reminder;
    }catch(e){label.textContent=e.message;}
  }
  function fillCash(){
    const draft=values(),total=Model.total(draft.items)+draft.fees;
    const other=allCash()?0:draft.split.Tarjeta+draft.split.Transferencia;
    if(!Number.isFinite(other))throw new Error('Completa tarjeta y transferencia. Escribe 0 si no hubo.');
    if(!Number.isFinite(total)||total<other)throw new Error('Revisa el total y los pagos registrados.');
    if(allCash())$('#bookTarjeta').value=$('#bookTransferencia').value='0';
    $('#bookEfectivo').value=amount(total-other);
  }
  async function save(removed){
    const {day,ctx}=state;
    const draft=removed?{day,stamp:ctx.stamp,removed:true,replace:true,reason:$('#bookReason').value.trim()}:values();
    if(!removed){update();if($('[data-book=save]').disabled)return;}
    saving=true;
    try{
      const result=await Storage.notebookDay(day,draft);
      modal.close();dialog='';state=null;
      selectedDay=day;trendAnchor=day;historyTab='cut';
      await history();
      notice(removed?'Libreta retirada. Se conservaron los folios.':'Libreta guardada · '+money(result.total),true);
    }finally{saving=false;}
  }
  async function handle(b,key){
    if(key==='open')return open();
    if(key==='detail')return detail();
    if(dialog!=='notebook')return;
    if(key==='exit')return close();
    if(key==='file'){
      if(window.Archivos){
        if(!Archivos.openBackup())notice('Ya hay un selector de archivos abierto.');
      }else $('#bookFile').click();
      return;
    }
    if(key==='select'){$('#bookPrompt').focus();$('#bookPrompt').select();return;}
    if(key==='paste')return read($('#bookText').value);
    if(key==='manual')return review({day:selectedDay,items:[],fees:0,doubts:[],split:{}});
    if(key==='edit')return review({...state.ctx.prior,doubts:[]});
    if(key==='save'||key==='remove')return save(key==='remove');
    if(key==='cash')fillCash();
    if(key==='drop')b.closest('[data-book-id]').remove();
    if(key==='add'){
      const id=$('#bookSelect').value,lines=$('#bookLines');
      const bulk=id==='granel'||id==='granelt';
      const existing=!bulk&&Array.from(lines.children).find(el=>el.dataset.bookId===id);
      if(lines.children.length>=300&&!existing)throw new Error('Máximo 300 líneas.');
      if(!existing){
        const p=Notebook.line(id,1,bulk?(id==='granel'?10000:500):undefined);
        lines.insertAdjacentHTML('beforeend',row(p));
        if(bulk)lines.lastElementChild.querySelector('[data-bprice]').value='';
      }
      const input=(existing||lines.lastElementChild).querySelector(bulk?'[data-bprice]':'[data-bqty]');
      input.focus();input.select();
      if(existing){notice('Este producto ya está en la lista. Edita su cantidad.');return;}
    }
    $('#bookConfirm').checked=false;
    update();
  }
  document.querySelector('#modal').addEventListener('close',()=>{if(!modal.open)state=null;});
  function click(b){
    if(!b.dataset.book)return false;
    handle(b,b.dataset.book).catch(e=>notice(e.message||'No se guardó la libreta.'));
    return true;
  }
  return {panel,android,click};
})();
