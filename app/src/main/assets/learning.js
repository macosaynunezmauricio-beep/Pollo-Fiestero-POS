'use strict';
const Learning=(()=>{
  const hub=document.getElementById('learn');
  const version='1.4.35';
  const sizes=['Normal','Grande','Muy grande'];
  const sections={guide:'Paso a paso',test:'Practicar',faq:'Preguntas',errors:'Errores',news:'Novedades'};
  const faq=[
    ['¿Cómo paso las rayas de la libreta?','Manda una foto completa al chat y pide el archivo PF-LIBRETA-1. Indica la fecha, los pagos y si hay ventas repetidas en la tablet. En Más abre Historial, toca Importar libreta y elige el archivo. Revisa los productos y confirma los cobros. También puedes pegar el texto o capturar los totales a mano.'],
    ['¿Qué se registra de la hoja?','Solo ventas cobradas y sus tarifas de envío. Las porciones entre paréntesis son existencias. Registra por separado la apertura y los movimientos. La libreta se suma al corte y a Excel sin crear folios ni avisar al repartidor.'],
    ['¿Cómo registro la primera venta?','Toca los productos en Caja. Revisa la orden, recibe el dinero y elige el método. Si te dan el importe justo, Efectivo exacto cobra en un toque. El folio identifica el pedido hasta la entrega.',0],
    ['¿Qué es Hora pico?','Es la cuadrícula de Caja para vender en mostrador. Cada toque suma una presentación. Deshacer retira el último toque. Puedes volver a Caja con la misma orden.',1],
    ['¿Cómo doy cambio?','En Hora pico toca Revisar y dar cambio. En Caja usa Otros pagos y cambio. Marca el billete o escribe la cantidad recibida, verifica el cambio y confirma una sola vez.',0],
    ['¿Tarjeta y transferencia mueven dinero?','Confirma primero el pago en la terminal o en la cuenta. En Hora pico estos botones registran la venta al instante. La POS no procesa pagos bancarios.'],
    ['¿Cómo sustituyo un producto?','En Pedidos abre el folio, elige Modificar pedido y toca Cambiar junto al producto. Selecciona el reemplazo, revisa el total, escribe el motivo y guarda los cambios.',2],
    ['¿Cuándo uso Pausar o Guardar sin cobrar?','Pausa hasta dos borradores si todavía están eligiendo. Cuando confirmen el pedido, Guardar sin cobrar le da un folio y reserva productos. Después cobras en ese mismo folio.',3],
    ['¿Cómo registro a un cliente para reparto?','En Domicilio busca al cliente o crea una ficha. Revisa la colonia y el envío. Si lo pide, usa el domicilio de la ficha. Confirma el teléfono que se compartirá y anota el cambio previsto.',4],
    ['¿Cómo cobro poc chuc por importe?','En Poc-chuc elige A granel y escribe los pesos que te pidió el cliente. Revisa los gramos calculados antes de agregarlo.'],
    ['¿Qué complementos se ven hoy?','En Hora pico entra a Complementos y toca Elegir. Marca los de hoy o usa Con existencia inicial. Los demás siguen disponibles en la vista normal.',5],
    ['¿Qué hago si ya agarraron las papas?','En Pedidos abre Mostrador y busca el folio. Si las papas ya están incluidas en la orden, márcalas en Extras en mano. Si faltan, agrégalas una sola vez.',8],
    ['¿Qué significa el número de Pedidos?','Cuenta folios pendientes de preparación, entrega o pago. Cada folio cuenta una vez. El color rojo avisa que hay pedidos que llevan 20 minutos o más esperando.'],
    ['¿Cómo recibo la caja de otra persona?','En Más toca Recibir caja. Revisa los folios y las órdenes en pausa. Comprueba el efectivo esperado y lo que se debe devolver. Cierra la consulta para seguir atendiendo sin abrir otro día.',7],
    ['¿Dónde anoto dinero prestado o compras?','En Más abre Existencias y registra el fondo del negocio. En Hora pico toca Resumen del día y luego Movimientos. En Aportar cambio escribe el nombre y la cantidad. Usa Devolver cambio al reintegrarlo y Compra para los gastos netos.',6],
    ['¿Dónde veo el corte y la evolución de ventas?','En Más abre Historial y elige la fecha para ver ventas por producto y forma de pago. Cuenta el efectivo y revisa diferencias antes de guardar el cierre. En Gráfica puedes comparar periodos.',7],
    ['¿Cómo uso la impresora?','Vincula la térmica compatible en Android y selecciónala en Hora pico, Resumen del día, Impresora. Al cobrar en mostrador se envían dos copias. En Tickets puedes revisarlas y reimprimirlas.']
  ];
  const errors=[
    ['La libreta no cuadra o la cargué dos veces','Comprueba la promoción de dos pollos, los pagos y las tarifas de envío. Solo se guarda una hoja por fecha. En Historial, abre Ver libreta y corrige o retira la hoja antes de cerrar el día. Los folios de la tablet se conservan.'],
    ['No sé si ya cobré','Revisa Último cobro, compara folio, importe y método. Confirma el estado del folio en Pedidos o Historial antes de volver a cobrar. Guardar sin cobrar deja el pago pendiente.'],
    ['El pedido pagado sigue en Mostrador','Todavía falta entregarlo. Marca lo que salió de cocina y, cuando el cliente tenga todo, toca Entregar. En los mixtos revisa las dos parrillas.',8],
    ['Marqué una entrega por accidente','En Caja, Hora pico, Pedidos y Mostrador tienes 15 segundos para deshacer la entrega local del folio. El cobro se conserva. Si ya pasó ese tiempo revisa el folio en Pedidos y avisa al encargado antes de hacer otro movimiento.'],
    ['Agregué algo de más o me equivoqué de producto','En una orden abierta toca Deshacer o resta una unidad. Si ya tiene folio, abre Modificar pedido. Un pedido guardado debe conservar al menos un producto.',2],
    ['Registré un método de pago equivocado','En Modificar pedido elige la forma de pago real y anota el motivo. Si cambió el importe comprueba primero el ajuste con el cliente. Un corte guardado puede bloquear la edición.'],
    ['Falta la dirección o el teléfono','Abre el folio en Pedidos y completa los datos de entrega antes de que salga el repartidor. Revisa la colonia y la opción de compartir el teléfono.',4],
    ['No aparece un complemento o dice Agotado','Verifica la selección en Complementos, luego las porciones en Existencias. Un cero indica agotado. Registra una entrada solo si llegó producto.',5],
    ['No sale el ticket','Comprueba el folio, el papel y la conexión de la impresora. En Tickets elige Reimprimir ambas copias. El cobro original sigue registrado.'],
    ['El reparto está sin internet','Conserva la orden. Revisa el indicador de Reparto cuando regrese la conexión y confirma la recepción con el repartidor. Evita duplicar el pedido.'],
    ['El efectivo no cuadra','Compara el fondo, las ventas en efectivo, las devoluciones, compras y retiros. Los aportes personales se registran por separado. Evita descontar una compra otra vez en otros retiros.',6]
  ];
  const changes=[
    ['Porciones a la vista','Los números grandes indican cuánto pollo o poc chuc agregas por toque. Las posiciones son las mismas. La marca × indica cuántas unidades lleva tu orden.'],
    ['Un solo importe para cobrar','En mostrador el botón verde muestra el total. Úsalo al recibir efectivo exacto. Para dar cambio abre Otros pagos y cambio.'],
    ['Resumen del día','En Hora pico abre Resumen del día para revisar ventas por producto, formas de pago y caja esperada. También encontrarás Movimientos, Existencias e Impresora.'],
    ['Pollo y medio','Un toque agrega un entero y un medio. Deshacer retira los dos. En un pedido, cada pareja de enteros toma el precio de Dos pollos si resulta más barato.'],
    ['Cobrar extra','En el folio pagado de mostrador, antes de entregar, toca Cobrar extra. Agrega los complementos nuevos y cobra solo la diferencia. Cada pago va a su método en el corte.'],
    ['Pendientes de cocina','En Mostrador se suman el pollo y el poc chuc que falta preparar. Al marcar una parte lista se descuenta del pendiente.'],
    ['Entrega por error','Toca Deshacer entrega en los siguientes 15 segundos para recuperar el folio de mostrador con el mismo pago.'],
    ['Caja simplificada','Toca un producto. Con efectivo exacto cobras de inmediato. Para calcular cambio, cobrar con tarjeta o registrar una transferencia toca Otros pagos y cambio.'],
    ['Ver orden','Toca el resumen de la orden para revisar cantidades. En pausa te permite recuperar un pedido sin folio.'],
    ['Pedidos','Aquí están Mostrador, Últimos folios y las órdenes pendientes.'],
    ['Más','Aquí están Clientes, Historial, Existencias, Recibir caja, precios, reparto y ayuda. En Historial consulta el corte del día.'],
    ['Importar libreta','Pasa las ventas en papel desde Historial. Revisa importes, corrige rayas y guarda el resumen del día. El respaldo cifrado incluye las libretas y sus correcciones.'],
    ['Desde Caja 1.4.31','Siguen disponibles la práctica, la ayuda y el relevo.'],
    ['Recibir caja','Revisa pagos pendientes, preparación, entregas, borradores y efectivo esperado en una sola consulta.'],
    ['Último cobro','El pago más reciente de hoy sigue visible aunque guardes otro pedido sin cobrar.'],
    ['Letras y contador','El número de Pedidos tiene su propio espacio. Elige arriba el tamaño de letra que te resulte más cómodo.'],
    ['Capacitación','Practica con pedidos ficticios, revisa errores y explora los botones sin activar sus funciones.']
  ];
  const stored=k=>{try{return localStorage.getItem(k);}catch{return null;}};
  const save=(k,v)=>{try{localStorage.setItem(k,v);}catch{}};
  const currentSize=()=>Number(document.documentElement.dataset.textSize)||0;
  function size(n){
    document.documentElement.dataset.textSize=String(sizes[n]?n:0);
    for(const b of hub.querySelectorAll('[data-text]'))b.setAttribute('aria-pressed',String(Number(b.dataset.text)===currentSize()));
  }
  size(Number(stored('pf.letra')));
  function news(){
    const unread=stored('pf.novedades')!==version;
    document.getElementById('navHelp').classList.toggle('hasNews',unread);
    hub.querySelector('[data-section=news]')?.classList.toggle('hasNews',unread);
  }
  news();
  function open(section='guide'){
    hub.innerHTML=`<div class="learnTop"><h2 id="learnTitle">Ayuda en caja</h2>
      <button class="secondary" data-exit-help>Volver</button></div>
      <div class="learnOptions">
        <button class="secondary inspectLink" data-inspect>¿Qué hace este botón?</button>
        <div class="textSizes" role="group" aria-label="Tamaño de letra"><span>Letra</span>
        ${sizes.map((name,i)=>`<button data-text="${i}" aria-pressed="${i===currentSize()}">${name}</button>`).join('')}</div>
      </div>
      <div class="learnMenu" role="group" aria-label="Ayuda">
      ${Object.entries(sections).map(([id,label])=>`<button data-section="${id}">${label}</button>`).join('')}</div>
      <div id="learnPage"></div>`;
    show(section);
    hub.showModal();
  }
  const normalize=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/turbo/g,'hora pico');
  function findQuestions(value){
    const q=normalize(value.trim()).split(/\s+/);
    let n=0;
    for(const item of hub.querySelectorAll('.learnQA details')){
      const text=normalize(item.textContent);
      item.hidden=!q.every(word=>text.includes(word));
      if(!item.hidden)n++;
    }
    hub.querySelector('#noMatch').hidden=n!==0;
  }
  function show(section){
    const page=hub.querySelector('#learnPage');
    for(const b of hub.querySelectorAll('[data-section]'))b.setAttribute('aria-pressed',String(b.dataset.section===section));
    if(section==='guide'||section==='test')page.innerHTML=Practice.list(section==='test');
    if(section==='faq'||section==='errors'){
      page.innerHTML=`<input type="search" id="learnSearch" autocomplete="off" maxlength="80" aria-label="Buscar en ${sections[section]}" placeholder="Busca una duda, por ejemplo cambio">
        <div class="learnQA">${(section==='faq'?faq:errors).map(([q,a,i])=>`<details><summary>${q}</summary><p>${a}</p>
        ${i===undefined?'':'<button class="quiet" data-lesson="'+i+'" data-guided="true">Practicar este tema ›</button>'}</details>`).join('')}
        <p id="noMatch" hidden>Prueba con otra palabra, como pago, entrega o cambio.</p></div>`;
    }
    if(section==='news'){
      save('pf.novedades',version);
      page.innerHTML=`<h3>Caja ${version}</h3><div class="learnQA">${changes.map(([title,detail])=>`<section><b>${title}</b><p>${detail}</p></section>`).join('')}</div>`;
    }
    news();page.scrollTop=0;hub.scrollTop=0;
  }
  // Se intercepta en captura, antes del propio botón (incluido Reparto) o de Caja.
  const tips=[
    ['[data-quick-cash],[data-rush-pay="0"]','Registra el pago inmediatamente. Úsalo solo cuando ya recibiste el importe justo. Si tienes que dar cambio, revisa el pedido.'],
    ['[data-rush-pay]','Registra el pago al instante. Comprueba primero que la tarjeta o la transferencia se aprobó fuera de Caja.'],
    ['[data-quick-hold],[data-hold]','Guarda el pedido, crea un folio y reserva existencias. Queda por cobrar. Si el reparto está activado, envía el domicilio.'],
    ['[data-pause-draft]','Aparta el borrador sin folio, cobro ni reserva de productos. Puedes tener hasta dos órdenes en pausa.'],
    ['[data-resume-draft],[data-rush=paused]','Recupera una orden que dejaste en pausa. Todavía no tiene folio.'],
    ['[data-pay],[data-quick-pay],[data-order-action=pay],[data-counter-action=pay]','Abre el cobro para revisar la orden, elegir el método y calcular el cambio. El pago se confirma después.'],
    ['#finish,[data-commit-order=pay]','Confirma el pago del pedido. Verifica el importe y que ya recibiste el dinero.'],
    ['#received,[data-cash-amount]','Indica cuánto recibiste del cliente. Caja calcula el cambio. Exacto indica que no hay cambio que devolver.'],
    ['[data-method]','Selecciona cómo pagará el cliente. Revisa los datos antes de confirmar.'],
    ['[data-product],[data-rush-item]','Suma una presentación por toque. Los productos a granel piden el importe. Si aparece agotado, revisa las existencias.'],
    ['[data-undo-unit]','Quita la última presentación agregada al borrador. No anula un folio.'],
    ['[data-delta],[data-edit-step]','Ajusta la cantidad de este producto. Para sustituirlo en un folio guardado usa Cambiar.'],
    ['[data-rush=enter]','Reúne los productos y cobros de mostrador en una cuadrícula y conserva tu orden.'],
    ['[data-rush=leave],#navCaja','Regresa a la captura de ventas. La orden abierta se conserva.'],
    ['[data-rush=summary]','Consulta las ventas, las formas de pago y la caja esperada. También puedes anotar movimientos, revisar existencias y configurar la impresora.'],
    ['[data-rush=choose]','Controla qué complementos quedan a la vista en Hora pico. Los ocultos siguen en Caja.'],
    ['#navMore','Abre Clientes, Historial, Existencias, Recibir caja, precios, reparto y ayuda.'],
    ['[data-show-paused]','Elige la orden que quieres retomar. La actual se pausa si tiene productos.'],
    ['[data-review-cart]','Revisa productos y cantidades sin registrar un cobro.'],
    ['[data-start-day]','Captura fondo de caja y productos disponibles al abrir.'],
    ['#navOrders,[data-order-filter]','Consulta los folios por estado. Los pendientes de pago o entrega se cuentan una vez.'],
    ['#navCustomers,[data-pick-customer]','Busca o registra una ficha para reutilizar su dirección, teléfono y colonia.'],
    ['[data-book]','Revisa la hoja del día. Cuenta solo ventas cobradas que todavía faltan en la tablet.'],
    ['#navHist,[data-history-tab]','Consulta cortes, ventas por producto y método de pago, recibos y evolución de ventas.'],
    ['[data-fast-delivery],[data-delivery-type=delivery]','Cambia a domicilio. Elige la colonia para sumar el envío y revisa los datos del cliente.'],
    ['#expectedCash','Anota con cuánto pagará el cliente para preparar el cambio del repartidor. El pedido sigue sin cobrar.'],
    ['[data-open-counter],[data-counter-id]','Revisa la preparación, los complementos, el pago y la entrega de los pedidos de mostrador.'],
    ['[data-counter-action=prep],[data-order-action=ready],[data-quick-kind=ready]','Marca la salida de cocina. En pedidos mixtos, revisa que hayan salido el pollo y el poc chuc.'],
    ['[data-counter-action=extras]','Marca qué complementos ya recibió el cliente para no contarlos dos veces.'],
    ['[data-last-deliver],[data-counter-action=give],[data-order-action=delivered],[data-order-action=pickup-delivered],[data-quick-kind=delivered]','Confirma la entrega física del pedido. Es un paso distinto del registro del pago.'],
    ['[data-handoff]','Muestra lo que falta por cobrar, preparar y entregar. Puedes consultar el efectivo esperado sin cerrar el día.'],
    ['[data-price-settings]','Ajusta precios o crea complementos para las ventas siguientes.'],
    ['[data-recent],[data-last-checkout],[data-recent-id],[data-ticket],[data-paid-folio]','Consulta pedidos guardados y su estado de pago. Revisa el folio antes de hacer otro cobro.'],
    ['[data-order-action=edit],[data-replace-line]','Corrige el pedido en el mismo folio. Usa Cambiar para sustituir y revisa el total final.'],
    ['[data-order-action=void],[data-commit-order=void]','La anulación retira el pedido de las ventas vigentes. Si se cobró, verifica la devolución. Para sustituir un producto usa Modificar pedido.'],
    ['[data-movements],[data-move-type],[data-move-save]','Registra préstamos, devoluciones, compras o cambios de billete. Estos movimientos se separan de las ventas.'],
    ['[data-inventory-open],[data-inv-mode],[data-inv-save]','Revisa las existencias o la apertura. Al iniciar, cero agota el producto y el campo en blanco deja su conteo desactivado.'],
    ['[data-cash-close=save]','Guarda un cierre del día. Revisa antes el efectivo contado, los retiros y los pendientes. Puede bloquear ediciones de pedidos.'],
    ['[data-tickets],[data-reprint],[data-print-settings]','Configura la impresora o revisa las copias de un folio. Reimprimir no genera otra venta.'],
    ['#pilotStatus','Consulta la conexión con Reparto y los envíos pendientes. Toca aquí fuera de la ayuda para revisar el vínculo.'],
    ['#navHelp,[data-explain]','Consulta las guías, practica ventas ficticias o cambia el tamaño de la letra.'],
    ['[data-close]','Cierra esta ventana y regresa a la pantalla anterior.']
  ];
  let bar,marked;
  function stop(){
    marked?.classList.remove('explained');marked=null;
    bar?.remove();bar=null;
    document.documentElement.classList.remove('inspecting');
  }
  function inspect(){
    if(hub.open)hub.close();
    bar=document.createElement('section');
    bar.id='inspectBar';
    bar.innerHTML='<div role="status"><b>Solo consulta</b><span>Toca un botón para ver su función sin activarlo.</span></div><button class="secondary" data-flip>Mover</button><button class="primary" data-stop>Salir</button>';
    (modal.open?modal:document.body).append(bar);
    document.documentElement.classList.add('inspecting');
    bar.querySelector('[data-stop]').focus({preventScroll:true});
  }
  function explain(target){
    const b=target.closest('button,input,textarea,select,summary,a,label');
    if(!b)return;
    const tip=tips.find(([selector])=>b.matches(selector));
    const name=b.getAttribute('aria-label')||b.textContent.trim().replace(/\s+/g,' ').slice(0,68)||b.placeholder||'Campo';
    marked?.classList.remove('explained');marked=b;b.classList.add('explained');
    bar.querySelector('b').textContent=name;
    bar.querySelector('span').textContent=tip?.[1]||
      (b.matches('input,textarea,select,label')?'Aquí se captura un dato. Sal de la consulta para editarlo.':
        'Consulta este tema en Ayuda, Preguntas. Durante la consulta esta acción está bloqueada.');
  }
  function guard(e){
    if(!bar)return;
    if(e.type==='keydown'&&e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();stop();return;}
    if(e.target instanceof Element&&bar.contains(e.target)){
      if(e.type==='click'){
        e.stopImmediatePropagation();
        if(e.target.closest('[data-stop]'))stop();
        else if(e.target.closest('[data-flip]'))bar.classList.toggle('below');
      }
      return;
    }
    if(e.type==='keydown'&&e.key==='Tab')return;
    e.preventDefault();e.stopImmediatePropagation();
    if((e.type==='pointerdown'&&e.target.closest('button:disabled'))||e.type==='click'||(e.type==='keydown'&&['Enter',' '].includes(e.key)))explain(e.target);
  }
  for(const type of ['pointerdown','click','keydown','contextmenu','beforeinput','submit','change'])
    window.addEventListener(type,guard,true);
  document.getElementById('modal').addEventListener('close',()=>{if(bar&&modal.contains(bar)&&!modal.open)stop();});
  hub.addEventListener('click',e=>{
    e.stopPropagation();
    const b=e.target.closest('button');
    if(!b)return;
    const d=b.dataset;
    if(d.exitHelp!==undefined)hub.close();
    else if(d.section)show(d.section);
    else if(d.inspect!==undefined)inspect();
    else if(d.text!==undefined){size(Number(d.text));save('pf.letra',d.text);}
    else Practice.click(b,hub.querySelector('#learnPage'));
  });
  hub.addEventListener('input',e=>{
    e.stopPropagation();
    if(e.target.id==='learnSearch')findQuestions(e.target.value);
    if(e.target.id==='practiceCash')Practice.change();
  });
  function back(){
    if(bar){stop();return true;}
    if(hub.open){hub.close();return true;}
    return false;
  }
  function click(b){
    if(b.id==='navHelp')open();
    else if(b.hasAttribute('data-explain'))inspect();
    else return false;
    return true;
  }
  return {click,back};
})();
