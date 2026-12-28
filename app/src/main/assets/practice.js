'use strict';
// Sólo datos de ensayo. Sin folios, clientes, inventarios, cobros ni puentes de Android.
// Las acciones de práctica usan un vocabulario propio y se resuelven dentro de #learn.
const Practice=(()=>{
  const step=(screen,hint,answers,correct=0,why='')=>({screen,hint,answers,correct,why});
  const input=(screen,hint,label,expect)=>({screen,hint,label,expect});
  const lessons=[
    ['Primer cobro','Un pollo y un billete de $200',[
      step('“Un pollo, por favor. Le pago con $200.”','En Hora pico toca 1 pollo.',['¼ pollo · $70','½ pollo · $120','1 pollo · $185','2 pollos · $350'],2),
      step('1 pollo · Total $185','El cliente te da $200. Revisa el cambio antes de cobrar.',['Efectivo exacto','Revisar y dar cambio','Guardar sin cobrar'],1,'Efectivo exacto registra la venta de inmediato. Aquí debes devolver $15.'),
      step('Efectivo recibido','Marca el billete que te entregó.',['$100','$200','$500','Exacto'],1),
      step('Recibido $200 · Cambio $15','Confirma el cobro una sola vez y devuelve el cambio.',['Cobrar $185','Guardar sin cobrar']),
      step('P01 · Pagado · Falta el pollo','Localiza el folio en Mostrador para seguir la preparación.',['Historial','Mostrador'],1),
      step('P01 · Cocina acaba de sacar el pollo','Marca lo que ya salió de cocina.',['Salió el pollo','Extras en mano']),
      step('P01 · Listo y pagado','El cliente recibió la bolsa. Cierra el folio.',['Cobrar de nuevo','Entregar #P01'],1,'El pago ya está registrado. Solo falta confirmar la entrega.')
    ],'Devolviste $15 y entregaste el pedido. El cobro y la entrega son pasos distintos.'],
    ['Hora pico','Tres pollos y un cuarto en tres toques',[
      step('“Tres pollos y un cuarto.”','Empieza con la presentación de dos pollos.',['1 pollo · $185','2 pollos · $350','¼ pollo · $70'],1),
      step('2 pollos · $350','Agrega el pollo entero que falta.',['1 pollo · $185','2 pollos · $350','¼ pollo · $70']),
      step('3 pollos · $535','Completa con un cuarto.',['½ pollo · $120','¼ pollo · $70','¾ pollo · $150'],1),
      step('3¼ pollos · Recibiste $605 justos','Ya tienes el efectivo completo. Elige el cobro directo.',['Efectivo exacto $605','Tarjeta','Transferencia']),
      step('P02 · La venta aparece como pagada','¿Dónde confirmarías el importe si te interrumpen?',['Cobrar otra vez','Último cobro'],1)
    ],'El folio P02 quedó pagado por $605. Sigue pendiente de entrega.'],
    ['Corregir un pedido','Cambiar medio pollo por uno entero',[
      step('P03 · ½ pollo · Guardado sin cobrar','Abre el mismo folio en Pedidos.',['Anular pedido','Modificar pedido'],1),
      step('P03 · Medio pollo · $120','Toca Cambiar junto al medio pollo.',['Cambiar','Agregar al pedido']),
      step('Sustituir medio pollo','Escoge la presentación nueva y aplica el cambio.',['Pollo entero','Dos pollos']),
      input('P03 · Nuevo total $185','Escribe un motivo breve, por ejemplo “Cambio del cliente”.','Motivo','text'),
      step('P03 · 1 pollo · $185 por cobrar','Guarda la sustitución sin crear otro folio.',['Guardar cambios','Nueva venta'])
    ],'El cliente conserva el folio P03 y el pedido sigue por cobrar.'],
    ['Interrupciones','Pausar, retomar y guardar sin cobrar',[
      step('Llega una llamada. El cliente sigue eligiendo.','Aparta el borrador sin generar un folio.',['Guardar sin cobrar','Pausar'],1,'Guardar sin cobrar genera un folio y reserva productos. La orden aún no está confirmada.'),
      step('Terminó la llamada · Una orden en pausa','Recupera el pedido que dejaste a medias.',['Nueva venta','Retomar'],1),
      step('Confirmó el pedido. Pagará al recoger.','Guarda el pedido con pago pendiente.',['Efectivo exacto','Guardar sin cobrar'],1),
      step('P04 · El cliente regresa y paga','Abre el folio original y registra el dinero recibido.',['Registrar cobro','Crear otro pedido'])
    ],'Una pausa conserva el borrador. Guardar sin cobrar aparta productos y genera un folio.'],
    ['Domicilios','Colonia, dirección pendiente y cambio',[
      step('“Mándame un pollo a domicilio.”','Después de elegir el producto, cambia la entrega.',['Domicilio','Efectivo exacto']),
      step('Cliente de prueba · Sin dirección escrita','Selecciona la colonia para incluir el envío.',['Confirmar sin colonia','Colonia de prueba · $30'],1),
      step('Pedido $185 + envío $30 · Pagará con $500','El efectivo lo recibirá el repartidor. Anota el billete previsto.',['Cobrar $215','Anotar cambio para reparto'],1),
      input('Total $215 · Pagará con $500','Escribe cuánto dará el cliente al recibir.','Pagará con','500'),
      step('Llevar $285 de cambio · Dirección pendiente','Guarda el pedido para reparto con pago pendiente.',['Guardar y enviar sin cobrar','Efectivo exacto']),
      step('P05 · Ya te mandaron la dirección','Antes de salir, abre el folio y completa el domicilio.',['Entregado','Agregar dirección'],1)
    ],'El cambio previsto no registra un pago. Si falta la dirección, complétala antes de salir.'],
    ['Abrir el día','Fondo y existencias iniciales',[
      step('Hay $1,455 del negocio y $300 prestados para cambio.','Registra primero el fondo de la tienda.',['Abrir día','Cobrar']),
      input('Fondo del negocio · $1,455','Excluye por ahora el aporte personal.','Fondo inicial','1455'),
      input('Hay cuatro porciones de papas.','Escribe cuántas porciones están disponibles.','Papas cambray','4'),
      step('Hoy no vas a contar las salchichas.','Deja la cantidad en blanco para vender sin llevar conteo.',['Poner 0','Dejar en blanco'],1,'El cero indica que el producto está agotado.'),
      step('Fondo $1,455 · Papas 4','Confirma la apertura.',['Guardar apertura','Guardar cierre del día'])
    ],'El aporte de $300 se registra en Resumen del día, Movimientos.'],
    ['Movimientos','Anotar un préstamo y una compra',[
      step('Fondo $1,455 · Te prestan $300.','En Resumen del día, abre Movimientos y registra el aporte.',['Compra','Aportar cambio','Cambiar billete'],1),
      input('Aportar cambio','Escribe el nombre de quien puso el dinero.','Nombre de prueba','text'),
      input('El aporte fue de $300.','Anota el importe en pesos.','Importe','300'),
      step('Efectivo esperado $1,755 · Compraste tortillas por $80.','Registra el gasto neto, aunque hayas usado un billete mayor.',['Devolver cambio','Compra · $80'],1),
      step('Efectivo esperado $1,675 · Devuelves el préstamo.','Selecciona a la persona y registra lo que le regresaste.',['Devolver cambio · $300','Compra · $300'])
    ],'Quedan $1,375. Las compras y los préstamos no son ventas.'],
    ['Recibir caja y cerrar','Revisar pendientes y comparar el efectivo',[
      step('Llegas a cubrir la caja durante el turno.','Revisa lo que sigue abierto sin iniciar otro día.',['Abrir día','Recibir caja'],1),
      step('P08 · Pagado · Falta poc chuc','Ya salió el pollo. ¿Qué queda pendiente?',['Cobrar otra vez','Esperar el poc chuc'],1),
      step('Termina el día. Ya se resolvieron los pendientes.','Busca el corte diario.',['Historial','Clientes']),
      input('Contaste $1,560 en el cajón.','Anota el efectivo físico, sin sumar tarjetas o transferencias.','Efectivo contado','1560'),
      step('Esperado $1,560 · Contado $1,560 · Diferencia $0','Una vez revisados los movimientos, guarda el cierre.',['Guardar cierre del día','Aportar cambio'])
    ],'El relevo es una consulta. Solo el cierre guarda el corte.'],
    ['Reto de mostrador','Seis clientes, dos extras y un WhatsApp',[
      step('Seis personas esperan. Los folios P11 a P16 ya están registrados.','Busca todos los pedidos de la barra en una sola pantalla.',['Clientes','Mostrador'],1),
      step('P11 y P12 ya tomaron las papas de su pedido.','En cada folio marca el complemento que ya está en mano.',['Cobrar papas otra vez','Extras en mano'],1),
      step('P11, P12 y P13 · Tres pollos pagados. Cocina los entregó y los clientes recibieron sus bolsas.','Marca la salida y la entrega en cada folio.',['Salió el pollo y Entregar','Registrar cobro']),
      step('P14 y P15 esperan poc chuc. P16 pidió ambos. Solo salió el pollo del P16.','Marca únicamente lo que salió en el folio mixto.',['Entregar #P16','Salió el pollo · P16'],1),
      step('Entra un WhatsApp para envío a domicilio.','Captura la nueva orden aparte.',['Agregar al P16','Nuevo pedido a domicilio'],1),
      step('P14 y P15 están listos y pagados. P16 todavía espera poc chuc.','Entrega los pedidos completos a sus clientes.',['Entregar P14 y P15','Entregar también P16'])
    ],'Quedan el mixto P16 y el domicilio. Puedes revisarlos al recibir caja.']
  ];
  let lesson=0,position=0,guided=true,completed=new Set(),page,session;
  const key='pf.capacitacion.1431';
  function load(){
    try{completed=new Set(JSON.parse(localStorage.getItem(key)||'[]').filter(i=>Number.isInteger(i)&&lessons[i]));}catch{}
  }
  function list(tests=false){
    load();
    const rows=lessons.map(([title,desc],i)=>`<button class="lesson" data-lesson="${i}" data-guided="${!tests}">
      <span class="lessonNum${completed.has(i)&&!tests?' graduated':''}">${completed.has(i)&&!tests?'✓':i+1}</span>
      <span><b>${title}</b><small>${desc}</small></span><span aria-hidden="true">›</span></button>`).join('');
    return `${tests?'<button class="primary" data-free>Practicar una venta libre</button><h3>Retos sin pistas</h3>':
      '<div class="courseHead"><h3>Elige una lección</h3><span>'+completed.size+' de '+lessons.length+' completas</span></div>'}
      <div class="lessonGrid">${rows}</div>`;
  }
  const flag='<div class="practiceFlag">PRÁCTICA · Sin ventas reales</div>';
  function show(html){
    page.innerHTML=flag+html;
    page.scrollTop=0;
  }
  function draw(){
    const [name,,steps,done]=lessons[lesson];
    const s=steps[position];
    if(!s){
      completed.add(lesson);
      try{localStorage.setItem(key,JSON.stringify([...completed]));}catch{}
      show(`<div class="exercise"><h2>✓ ${name}</h2><p>${done}</p>
        <div class="exerciseActions">${lesson+1<lessons.length?`<button class="primary" data-lesson="${lesson+1}" data-guided="${guided}">Siguiente lección</button>`:''}
        <button class="secondary" data-lesson="${lesson}" data-guided="${!guided}">${guided?'Intentar sin pistas':'Repetir con guía'}</button></div></div>`);
      return;
    }
    const controls=s.answers?s.answers.map((text,i)=>
      `<button class="secondary${guided&&s.correct===i?' practiceTarget':''}" data-answer="${i}">${text}</button>`).join(''):
      `<label class="field">${s.label}<input id="sampleInput" autocomplete="off" maxlength="50" inputmode="${s.expect==='text'?'text':'decimal'}"></label>
      <button class="primary" data-answer="input">Continuar</button>`;
    show(`<section class="exercise">
      <div class="courseHead"><strong>${name}</strong><small>Paso ${position+1} de ${steps.length}</small></div>
      <progress value="${position+1}" max="${steps.length}" aria-label="Progreso"></progress>
      <h2>${s.screen}</h2>
      <div class="practiceCue" ${guided?'':'hidden'}>${s.hint}</div>
      <div class="exerciseActions">${controls}</div>
      <div id="tryAgain" role="status"></div>
      <div class="courseHead">${position?'<button class="quiet" data-previous>‹ Paso anterior</button>':''}
      ${guided?'':'<button class="quiet" data-hint>Ver pista</button>'}</div></section>`);
  }
  function feedback(msg){page.querySelector('#tryAgain').textContent=msg;}
  function answer(value){
    const s=lessons[lesson][2][position];
    if(!s)return;
    if(s.answers){
      if(Number(value)!==s.correct)return feedback(s.why||'Intenta de nuevo. '+s.hint);
    }else{
      const raw=page.querySelector('#sampleInput').value.trim();
      if(s.expect==='text'?!raw:!/^\d+(?:[.,]0{1,2})?$/.test(raw)||Number.parseInt(raw,10)!==Number(s.expect))
        return feedback('Revisa el dato. '+s.hint);
    }
    position++;draw();
  }
  // En venta libre se usan copias de los productos del catálogo y sus precios vigentes.
  function free(){
    session={products:Model.products.map(p=>({id:p.id,name:p.name,price:p.price,group:p.group})),
      bag:[],group:0,stage:'order',received:0,method:'',paid:false,done:[]};
    renderFree();
  }
  const total=()=>session.bag.reduce((n,i)=>n+session.products[i].price,0);
  function renderFree(){
    const s=session,amount=total(),units=new Set(s.bag);
    const detail=[...units].map(i=>s.bag.filter(k=>i===k).length+' × '+htmlText(s.products[i].name)).join(' · ');
    const summary=`<div class="practiceCart"><span>${detail||'Elige los productos'}</span><strong>${money(amount)}</strong></div>`;
    const actions=(pairs,disabled=false)=>'<div class="exerciseActions">'+pairs.map(([id,label])=>
      `<button class="secondary" data-practice="${id}" ${disabled?'disabled':''}>${label}</button>`).join('')+'</div>';
    const paid=s.paid?`<div class="practiceCue">Pagado con ${s.method} · ${money(amount)}${s.method==='efectivo'?' · Cambio '+money(s.received-amount):''}</div>`:'';
    let html='';
    if(s.stage==='order'){
      html=`<div class="courseHead"><h3>Venta libre</h3><button class="quiet" data-practice="undo" ${s.bag.length?'':'disabled'}>Deshacer</button></div>
        <div class="shiftFilters">${Model.groups.map((n,i)=>`<button class="secondary" data-practice-group="${i}" aria-pressed="${s.group===i}">${n}</button>`).join('')}</div>
        <div class="lessonGrid freeProducts">${s.products.map((p,i)=>p.group===s.group?
          `<button class="secondary" data-practice-product="${i}">${htmlText(p.name)}<small>${money(p.price)}</small></button>`:'').join('')}</div>`;
    }else if(s.stage==='pay'){
      html=`<h3>Folio de prueba · P01</h3><label class="field">Efectivo recibido<input inputmode="decimal" autocomplete="off" id="practiceCash" maxlength="10"></label>
        <div id="practiceChange" class="practiceCue" role="status">Escribe el importe o elige un billete.</div>
        ${actions([[100,'$100'],[200,'$200'],[500,'$500'],['exact','Exacto']])}
        ${actions([['charge','Cobrar '+money(amount)],['card','Tarjeta'],['transfer','Transferencia'],['back','Volver']])}`;
    }else if(s.stage==='kitchen'){
      const mains=[...new Set(s.bag.map(i=>s.products[i].group).filter(g=>g!==2))];
      if(!mains.length)mains.push(2);
      html='<h3>P01 · Mostrador</h3>'+(paid||'<div class="practiceCue">Por cobrar</div>')+
        actions(mains.map(g=>['part'+g,(s.done.includes(g)?'✓ ':'')+['Salió el pollo','Salió el poc chuc','Marcar listo'][g]]))+
        (!s.paid?actions([['pay','Registrar cobro']]):'')+actions([['give','Entregar #P01']],!s.paid||mains.some(g=>!s.done.includes(g)));
    }else{
      html='<h2>✓ P01 entregado</h2>'+paid+actions([['again','Practicar otra venta']]);
    }
    show(`<section class="exercise freeSale">${summary}${html}
      ${s.stage==='order'?actions([['pay','Revisar y dar cambio'],['quick','Efectivo exacto · '+money(amount)],['hold','Guardar sin cobrar']],!amount):''}
      <div id="tryAgain" role="status"></div><button class="quiet" data-free>Reiniciar práctica</button></section>`);
  }
  function change(){
    const box=page.querySelector('#practiceCash');
    session.received=cents(box.value);
    const ok=Number.isSafeInteger(session.received)&&session.received>=total();
    page.querySelector('#practiceChange').textContent=ok?'Cambio '+money(session.received-total()):'Revisa el importe recibido.';
    return ok;
  }
  function simulate(id){
    const s=session;
    if(id==='again')return free();
    if(id==='undo')s.bag.pop();
    if(id==='hold'){s.held=true;s.stage='kitchen';}
    if(id==='pay')s.stage='pay';
    if(id==='back')s.stage=s.held?'kitchen':'order';
    if(['100','200','500','exact'].includes(id)){
      page.querySelector('#practiceCash').value=id==='exact'?String(total()/100):id;
      return change();
    }
    if(['quick','charge','transfer','card'].includes(id)){
      if(id==='charge'&&!change())return;
      if(id==='quick')s.received=total();
      s.method=id==='transfer'?'transferencia':id==='card'?'tarjeta':'efectivo';
      s.stage='kitchen';s.paid=true;
    }
    if(id.startsWith('part')){
      const g=Number(id.slice(-1));
      s.done=s.done.includes(g)?s.done.filter(n=>n!==g):[...s.done,g];
    }
    if(id==='give'&&s.paid)s.stage='done';
    renderFree();
  }
  function click(b,target){
    page=target;
    const d=b.dataset;
    if(d.lesson!==undefined){
      lesson=Number(d.lesson);position=0;guided=d.guided==='true';draw();
    }else if(d.answer!==undefined)answer(d.answer);
    else if(d.hint!==undefined){page.querySelector('.practiceCue').hidden=false;b.hidden=true;}
    else if(d.previous!==undefined&&position>0){position--;draw();}
    else if(d.free!==undefined)free();
    else if(d.practice)simulate(d.practice);
    else if(d.practiceGroup!==undefined){session.group=Number(d.practiceGroup);renderFree();}
    else if(d.practiceProduct!==undefined){
      const y=page.scrollTop;
      session.bag.push(Number(d.practiceProduct));renderFree();page.scrollTop=y;
    }
  }
  return {list,click,change};
})();
