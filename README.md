# Pollo Fiestero POS

Caja para Android de El Pollo Fiestero, Mérida. El catálogo y las ventas funcionan sin conexión. Las imágenes del menú son ilustrativas.

## Caja y Hora pico · 1.4.35

- Las teclas de pollo y poc-chuc muestran la porción y el precio. Los complementos de Caja conservan sus fotos. Al tocar **1½ pollos** se ilumina ese atajo y la orden muestra un entero y un medio. Al volver a abrir la app se muestran las porciones individuales.
- En una venta local, el total está en el botón verde **Cobrar · Efectivo exacto**. Toca **Orden actual** para revisar la venta o **Otros pagos y cambio** si necesitas dar cambio o usar otro método.
- En **Hora pico → Resumen del día** consulta el total por método, el efectivo esperado y las ventas por producto. Desde ahí puedes registrar movimientos, abrir el día, revisar existencias y configurar la impresora. Los tres métodos de cobro siguen en la cuadrícula.

## Venta ágil · 1.4.34

- En Caja y Hora pico, **1½ pollos** agrega un entero y un medio a precios vigentes. Deshacer quita ambos. Las parejas de enteros se registran como Dos pollos si está disponible y cuesta menos. Los folios anteriores conservan sus precios.
- En un folio pagado hoy de mostrador pendiente de entregar, **Cobrar extra** registra los complementos adicionales en el mismo folio. Usa el método del nuevo pago. Si eliges efectivo y dejas el importe en blanco, se registra exacto. La reimpresión detalla los pagos. Una corrección posterior de importe o método requiere confirmar el total corregido con un método único.
- **Mostrador** muestra lo pendiente de cocina y los folios listos o por cobrar. Los pedidos mixtos descuentan la parte lista. Se excluyen domicilios y borradores.
- **Deshacer entrega** conserva el cobro y restaura la etapa previa dentro de los 15 segundos siguientes a cada entrega local. Funciona desde Caja, Hora pico, Pedidos y Mostrador.

## Caja simplificada · 1.4.33

- **Caja** conserva la orden en curso. **Hora pico** abre la cuadrícula. **En pausa** permite retomar hasta dos borradores sin folio.
- **Pedidos** muestra el contador de pendientes y da acceso a **Mostrador** y **Últimos folios**.
- **Más** reúne Clientes, Historial, Existencias, Recibir caja, Ajuste de precios, la vinculación de Reparto en Android y Ayuda y capacitación.
- Para ensayar sin instalación usa `python3 tools/probar_mostrador.py /tmp/Caja.html --simple`. La prueba abre Caja con seis folios ficticios en una base independiente, sin conexión al reparto.

## Usar la caja

1. Toca una presentación de pollo, poc-chuc o complemento. Cada toque agrega una unidad. En teléfono, **Orden actual** abre las cantidades y el total.
2. En **Poc-chuc → Poc-chuc a granel**, escribe el importe. La caja indica los gramos y el precio de referencia. Los pesos se redondean al gramo más próximo.
3. Si ya recibiste el importe justo, **Efectivo exacto** cobra al instante. Para el resto usa **Otros pagos y cambio** y confirma una vez. En efectivo puedes indicar cuánto entrega el cliente y consultar el cambio. El pago por terminal o banca se hace por separado.
4. En **Más → Historial**, selecciona la fecha en el calendario para revisar el corte, los recibos, el desglose por método y producto y los volúmenes vendidos. Los pollos se suman por cuartos y el poc-chuc por gramos, incluido el granel.

El borrador y los recibos se guardan en el dispositivo. Cobrar guarda la venta y retira el borrador en una sola transacción. Desinstalar la aplicación o borrar sus datos puede eliminar el historial.

## Libreta · Caja operativa 1.4.32

1. Fotografía la hoja con todas las rayas y la fecha. Tapa datos de clientes. En el chat pide convertirla al formato **PF-LIBRETA-1**. Si hay varias fotos del día, pide un solo archivo con los totales de las ventas cobradas que faltan en la tablet. En **Historial → Importar libreta → Indicaciones para otro chat** puedes copiar las instrucciones y el catálogo de la caja.
2. En **Más → Historial → Importar libreta** elige el archivo o pega el texto. Para capturar sin foto, selecciona la fecha del corte y usa **Capturar a mano**. Revisa cantidades, precios, tarifas de envío y pagos. La fecha de un archivo sale de la hoja aunque se cargue otro día. El fondo inicial, aportes personales, gastos y porciones iniciales se registran aparte.
3. Si ya hay folios, comprueba cuáles se anotaron en ambos lugares. Excluye los folios ya registrados, incluso los pendientes de pago. El resumen de rayas por sí solo no identifica qué clientes coinciden. Confirma los importes y guarda antes del cierre.
4. **Ver libreta** permite corregir o retirar la hoja con motivo. Solo la última versión vigente de cada fecha suma al efectivo, al corte, al consumo de existencias, a Hora pico, a las tendencias y a Excel. El registro de versiones se conserva en el respaldo cifrado. La importación no genera folios, horas, recibos, repartos, comisiones ni avisos. Las métricas por pedido usan solo folios reales. El archivo Excel separa la libreta y la incluye en Resumen diario y Detalle por producto.

Ejemplo ficticio del archivo JSON, en UTF-8 y hasta 128 KB.

```json
{
  "formato": "PF-LIBRETA-1",
  "fecha": "2026-01-02",
  "productos": [{"id":"dos","cantidad":1},{"id":"entero","cantidad":1},{"id":"cuarto","cantidad":1}],
  "pagos": {"efectivo":405,"tarjeta":0,"transferencia":200},
  "envios": 0,
  "total": 605,
  "dudas": []
}
```

- Precio en pesos por presentación. Omite `precio` para usar el catálogo de la tablet. La promoción `dos` es una sola raya de dos pollos. Usa `tres` para tres cuartos. Una fila por producto con cantidad entera. Para `granel` y `granelt` indica `precio` por porción de poc-chuc o tortillas respectivamente, agrupando por importe. La app calcula el peso según sus tarifas.
- Usa pesos con hasta dos decimales para los pagos. Deja los importes desconocidos en `null`. Caja exige confirmarlos. En `envios` indica solo la suma de tarifas cobradas, separada del precio de productos. Omite `total` si se desconoce. Si aparece, debe coincidir con productos más envíos y con los pagos.
- `dudas` acepta observaciones breves que se deben revisar antes de guardar. Nunca adivines rayas borrosas ni conviertas una transferencia, aporte o cantidad entre paréntesis en una venta adicional.
- Para practicar sin instalar usa `python3 tools/probar_mostrador.py /tmp/Libreta.html --libreta`. La hoja ficticia se abre en una base independiente.

## Ayuda y relevo · Caja operativa 1.4.31

- **Más → Ayuda y capacitación → Paso a paso** ofrece nueve lecciones cortas con precios de ejemplo. Se puede repetir una lección sin pistas o ensayar una venta libre en **Practicar** con los precios actuales del menú. Las órdenes de práctica viven en memoria, sin acceso de escritura a ventas, clientes, inventario, impresora ni reparto. Solo se recuerda en este equipo el avance, el tamaño de letra y si se consultaron las novedades.
- **¿Qué hace este botón?** permite explorar la pantalla abierta. En las ventanas de cobro y edición, el botón **?** activa la misma consulta. Toca **Mover** para apartar el aviso y **Salir** para volver a operar. Preguntas y Errores permiten buscar por palabra.
- **Más → Recibir caja** está disponible durante el turno. Lee los pendientes de todas las fechas y separa los borradores sin folio. Un mismo folio puede necesitar pago y preparación. Se muestra una sola vez por filtro. La consulta no abre ni cierra turnos. El efectivo esperado utiliza la misma cuenta del día que Hora pico e incluye el efecto de los aportes y devoluciones.
- **Último cobro** muestra el pago vigente más recientemente registrado hoy, incluso después de guardar otro pedido sin cobrar o reiniciar la aplicación. El corte conserva la fecha contable del folio. Si se anula un cobro se recupera el anterior vigente.
- Para practicar sin instalar, usa `python3 tools/probar_mostrador.py /tmp/Ayuda.html --ayuda`. Abre Ayuda y deja seis folios ficticios en Caja para ensayar el relevo. Para probar la capacitación y el relevo en el servidor de pruebas local, ejecuta `python3 test/ayuda.py`.

## Hoja de hora pico · 1.4.30

En **Caja → Hora pico** se mantiene la misma orden y el mismo catálogo. Toca **‹ Caja** para volver a la vista normal. La captura directa es para mostrador. **Revisar y dar cambio** permite ajustar cantidades, recibir billetes y añadir notas. Al pagar, el folio sigue en Mostrador hasta que se entregue.

1. En **Resumen del día → Abrir día** registra únicamente el fondo de la tienda y las existencias iniciales en porciones. El cero agota ese producto y el espacio en blanco deja el conteo sin activar. En **Existencias** puedes sumar entradas durante la jornada.
2. **Complementos → Elegir** incluye los productos nuevos y las tortillas a granel. De inicio se ven todos. Marca los que quieras o usa **Con existencia inicial**, ajusta y guarda. La selección se conserva en la caja y su respaldo. Ocultar un producto mantiene su disponibilidad en la vista normal.
3. **Resumen del día → Movimientos** registra aportes con nombre libre, devoluciones parciales o completas, compras por el gasto neto y cambios de billete de igual valor. El corte suma el fondo, las ventas en efectivo y los aportes, y resta compras, devoluciones y otros retiros. No dupliques movimientos en otros retiros. Los saldos pendientes por persona se conservan para el día siguiente. Registra los movimientos antes del cierre.
4. **1½ pollos** registra las dos presentaciones a sus precios configurados. **Deshacer** quita la última pulsación. Confirma que ya recibiste el pago antes de tocar **Efectivo exacto**, **Tarjeta** o **Transferencia**. **Guardar sin cobrar** reserva inventario y mantiene el pago pendiente.
5. **Impresora** es opcional. Vincula en Android una térmica ESC/POS Bluetooth clásico con perfil serie, permite el acceso y elige la impresora. Cada cobro de mostrador enviará un recibo y una comanda de 32 columnas con el mismo folio. La impresión se encola después del cobro. Verifica la salida de papel, en especial en equipos de corte manual. Si falla o falta papel, revisa primero el folio y usa **Tickets → Reimprimir ambas copias**. Las copias se identifican como reimpresión. Para desactivarla usa **Hora pico → Resumen del día → Impresora**.

Para practicar sin instalar, genera la hoja aislada con `python3 tools/probar_mostrador.py /tmp/HoraPico.html --hora-pico`. El fondo de $1,455 y el aporte de $300 corresponden únicamente a esa prueba. La aplicación conserva los datos locales de la versión anterior.

## Mostrador en hora pico · 1.4.29

Desde **Pedidos**, toca **Mostrador** para ver todos los pedidos de mostrador abiertos, incluso los pagados. Los domicilios siguen en **Pedidos**. Un borrador en pausa todavía no tiene folio.

1. Captura la orden y toca **Guardar sin cobrar** o cóbrala. Canta el folio a cocina.
2. Toca su tarjeta. Para un complemento ya registrado, usa **Extras en mano** y ajusta el contador. Para sumar otro, toca el producto de la lista inferior. Revisa el total y guarda. Una marca en mano no agrega un segundo cobro. Si el folio ya se pagó, un cambio de importe requiere **Modificar pedido**.
3. Marca la salida de cocina. Los mixtos separan pollo y poc chuc. Toca de nuevo una marca si te equivocaste. El cobro se puede registrar antes de que salga la comida.
4. En el tablero, **Entregar** se habilita cuando el folio está pagado y completo. Durante 15 segundos, **Deshacer entrega** recupera la última tarjeta y deja el pago intacto. La bitácora conserva ambos movimientos.

Para ensayar sin instalar ni conectar el reparto, ejecuta `python3 tools/probar_mostrador.py /tmp/Mostrador.html` y abre el archivo en Chrome. La prueba usa los archivos de la rama y seis ventas ficticias en una base local separada. **Reiniciar prueba** restablece únicamente ese ensayo.

## Gráfica, Excel y recibos

En **Historial**, la gráfica muestra ingresos en pesos. La semana va de lunes a domingo, el mes muestra días y el año muestra meses. Usa las flechas para comparar periodos y toca la línea o abre el desglose para leer el importe exacto. Un día transcurrido sin ventas vale cero. Los días futuros quedan pendientes.

En **Exportar a Excel** elige el día del corte, el periodo de la gráfica o todo el historial. El libro XLSX contiene **Resumen diario**, **Ventas** y **Detalle por producto**. Los pesos, cantidades, fechas y horas son valores de hoja de cálculo. La venta a granel conserva sus kilogramos registrados.

Desde cualquier recibo (también desde un folio antiguo) puedes guardar una imagen PNG, generar un PDF con texto o compartir la imagen mediante el selector de Android. Los archivos se generan sin conexión. Elige una carpeta en el selector de documentos para conservar una copia fuera de la app.

## Reglas de granel

El importe permitido va de $100 a $360 MXN inclusive. Los tramos toman como referencia el cuarto, el medio y los tres cuartos. El tramo de tres cuartos continúa por arriba de $280. La tarifa de $370/kg se aplica solo al kilo entero del menú. Los importes exactos de una presentación conservan su peso anunciado.

| Importe solicitado | Presentación de referencia |
| --- | --- |
| $100 a $120 | 250 g por $120 ($480/kg) |
| Mayor a $120 y hasta $205 | 500 g por $205 ($410/kg) |
| Mayor a $205 y hasta $360 | 750 g por $280 (aprox. $373.33/kg) |

Ejemplo: $150 equivalen a 366 g, usando la referencia de medio kilo. El cálculo usa la proporción exacta antes de redondear. El catálogo, las reglas y las pruebas se encuentran en `app/src/main/assets/model.js` y `test/model.test.cjs`.

## Descargar y compilar

En **Releases**, abre la versión de prueba y descarga directamente **Pollo-Fiestero-POS.apk**. También está disponible en **GitHub → Actions → Compilar APK → ejecución terminada → Artifacts → Pollo-Fiestero-POS**. Descarga y descomprime el ZIP para obtener la APK de prueba. Se requiere Android 8 o posterior con Android System WebView actualizado.

Para desarrollo local, abre la raíz en Android Studio, usa JDK 17, Gradle 8.11.1 y Android SDK 36. Ejecuta `gradle :app:assembleDebug`. Las pruebas de reglas se ejecutan con `node --test test/*.test.cjs`.

La compilación de prueba usa la firma de depuración del entorno. GitHub intenta reutilizarla mediante caché. Para actualizaciones estables en una caja con ventas reales, conserva una clave de firma permanente y una copia de seguridad de los datos.

### Copiar ventas desde la primera APK

La edición 1.1 se instala como **Pollo Fiestero Caja** junto a la primera app. Si ya usaste la primera APK, conserva ambas instaladas. Para copiar los recibos, conecta el teléfono a una computadora con Node 22 o posterior y Android Platform Tools (`adb`), habilita la depuración USB en el teléfono y acepta la conexión. Abre una vez ambas aplicaciones. En la computadora ejecuta `node tools/copiar-ventas.mjs` desde el proyecto. También puedes descargar el script desde Releases y ejecutar `node copiar-ventas.mjs` en su carpeta.

El programa copia recibos directamente entre las dos cajas del mismo teléfono. Mantiene fechas, importes, artículos y folios. Si ya existe otro recibo con el mismo folio, le asigna al recibo copiado un folio disponible. Puedes repetir la copia sin duplicar ventas. Verifica el corte desde Historial y desactiva la depuración USB cuando termines.

## Pedidos, cobros y bitácora

- Desde **Caja**, cobra al capturar o usa **Guardar sin cobrar**. Ambos crean un folio en **Pedidos**.
- Cambia de **En preparación** a **Lista** y luego a **Entregada**. Puedes registrar el pago antes o después de la entrega. **Por cobrar** muestra los pendientes incluso si ya se entregaron.
- En un pedido sin pagar y aún no entregado, **Corregir cantidades** permite reducir o quitar líneas y exige un motivo. El pedido vuelve a preparación. Para quitar todo usa **Anular**. Si ya se pagó, anula solo tras devolver/revertir externamente el pago; si hace falta, captura el pedido correcto con un folio nuevo.
- Anular no borra folio, productos ni cobro original. La **Bitácora** conserva fecha, hora, motivo y antes/después; también se exporta a Excel. Los cortes de ventas muestran cobros vigentes por fecha de pago (excluyen folios anulados); no son una conciliación bancaria. Las devoluciones confirmadas se consultan en la bitácora, no se procesan en la app.
- Los recibos anteriores conservan sus datos y quedan «Sin seguimiento»: la app no presume si se prepararon o entregaron. Los datos y la bitácora están en ese dispositivo; no hay usuarios identificados ni sincronización. La bitácora no se puede editar desde la interfaz, pero se puede perder si se borran los datos de la app o se desinstala. Exporta regularmente.

### Cobro rápido (1.3.0)

En celular, toca el total **Cobrar**. En una sola pantalla puedes revisar cantidades, elegir método, calcular cambio y confirmar. **Confirmar cobro** deja el pedido para preparar; **Cobrar y marcar entregado** es solo para cuando el cliente ya se llevó su pedido en mostrador. **Guardar sin cobrar** registra el pedido pendiente. Después de guardar vuelves a Caja de inmediato y puedes abrir el último recibo o pedido desde el aviso. En Pedidos, **Por cobrar** es un filtro que incluye entregas pendientes de pago sin duplicar filas en pantalla.

### Cartera de clientes

En **Clientes** puedes registrar nombre, celular mexicano de 10 dígitos y, si
se necesita, dirección. Puedes buscar por nombre o número, editar la ficha o
eliminarla sin tocar las ventas. El celular evita duplicados, con o sin +52.
Durante el cobro, **Agregar cliente (opcional)** permite elegir una ficha o
darla de alta en el momento. La orden guarda solo el identificador de la ficha:
el detalle del pedido muestra los datos vigentes, no una copia de la dirección
de esa fecha. Los datos personales no se incluyen en los recibos ni en Excel.

La cartera es local a esta instalación. A partir de esta edición la APK
desactiva el respaldo en la nube de Android para la app; el Excel sigue
disponible como copia de los reportes de ventas, no como respaldo de la cartera.
No borres los datos ni desinstales la app al actualizar.

### Zonas de reparto y envíos a domicilio

En la pantalla de cobro, **Entrega** permite elegir **Mostrador** o
**A domicilio**. A domicilio, busca la colonia en el catálogo de zonas
(`app/src/main/assets/zones.js`) y la tarifa se aplica sola a la nota:
$15 cerca del local, $20 el anillo siguiente, $25 oriente/sur y los barrios
del Centro (ahí se cobra por el tiempo en el tráfico, no por la distancia) y
$30 en los bordes de la zona. El Centro también tiene entradas por rango de
calles (**Centro — cercano** $15, hasta la calle 36 entre las 57 y la 65, y
**Centro — intermedio** $20). Si el cliente elegido tiene colonia en su ficha,
se propone automáticamente. Para colonias no listadas hay **tarifa manual**
($15 a $30, y $35 solo como excepción fuera de la zona, pasando Villa Magna
del Sur); queda registrada como manual en la nota.

Cobertura: al poniente se llega hasta Av. Itzáes y no se cruza; al sur el
límite es Villa Magna del Sur / el Periférico; San Pedro Cholul y Cholul
quedan fuera. Editar el catálogo es cambiar la lista en `zones.js`.

El envío **no es un producto**: no aparece en el desglose por producto ni en
los conteos de pollos o poc-chuc, pero sí suma al total de la nota, al recibo
y a la bitácora. El envío es del repartidor: en el corte del **Historial** se
muestra la partida **Envíos del día (a entregar al repartidor)** con el monto
y el número de pedidos (solo ventas cobradas y no anuladas), y en Excel va en
su propia columna en **Ventas** y **Resumen diario**, para apartarlo de lo
cobrado y entregarlo al repartidor al final de la jornada.

### Respaldo completo de la caja

En **Historial → Respaldo de la caja → Crear respaldo** elige una contraseña
de al menos 12 caracteres y guarda el archivo `.pfbackup` fuera de la app.
La copia se cifra en el dispositivo (AES-256-GCM con una clave derivada de
la contraseña) e incluye folios, ventas, pedidos, bitácora, clientes y la
orden abierta. Guarda la contraseña por separado; no hay recuperación sin ella.
En otro teléfono con una caja vacía, usa **Restaurar respaldo**, selecciona
el archivo y revisa su fecha y contenido antes de confirmar. La restauración
no combina cajas ni sobrescribe ventas o clientes. No borres ni desinstales
tu caja original para probar. El Excel sigue siendo un reporte, no un respaldo.

Para fijar la firma fuera de la caché, el secreto de CI `POS_SIGNING_STORE_B64`
debe contener una copia segura de **la misma clave que firma la APK instalada**.
La compilación no inventa una clave nueva si no encuentra la existente, y solo
publica después de comprobar que su certificado coincide con el último APK.

### Cuadre de efectivo y domicilio por pedido (rama de prueba)

En **Historial → Corte diario** se distinguen el total cobrado, el envío para
el repartidor y el importe de productos. Para cuadrar el cajón, captura el
fondo inicial y los retiros en efectivo si los hubo; al ingresar el efectivo
contado se muestra el faltante, sobrante o que cuadra. El cálculo usa solo lo
cobrado en efectivo según el corte. Es una hoja de cuadre para la sesión, no
un asiento contable ni una modificación de los folios.

En **Caja → A domicilio**, el domicilio y la referencia se guardan en el
pedido, no en la ficha del cliente. Puedes copiar el domicilio de la ficha
como punto de partida y editarlo sin cambiar la dirección habitual. La
dirección queda visible en el detalle interno del pedido y no en recibos
compartibles o Excel. Cobrar un domicilio lo deja en preparación; el botón
para cobrar y entregar de inmediato sigue disponible solo en mostrador.

### Cierre guardado y disponibilidad (rama de prueba)

En **Historial → Corte diario**, registra al abrir el fondo real que quedó para
dar cambio. Puedes usar como referencia el fondo del día anterior, pero debes
confirmar cuánto dejaste hoy, incluso si es $0. Al cerrar, la caja suma el fondo
y los cobros en efectivo del día de Mérida y resta los retiros. El horario de
operación de 8:00 a 16:00 es orientativo: no excluye pagos registrados más tarde.
El cierre guarda lo esperado, lo contado y la diferencia. Las correcciones
requieren un motivo; los cortes por horario de versiones anteriores se
conservan como consulta. No cambia los folios, las ventas ni el Excel.

En **Caja → Existencias → Agotados de hoy** puedes marcar una presentación como
**Agotado por hoy** o reactivarla. Se bloquean las nuevas cantidades, sin
borrar lo que ya estaba en un pedido. El catálogo vuelve a estar disponible
al cambiar el día en Mérida. Los cortes y la disponibilidad se incluyen en
el respaldo cifrado de esta versión; las copias anteriores siguen abriendo.

### Caja de mostrador (1.4.13)

Al revisar un pedido, el pie muestra el total, el cambio y las tres formas de
pago. Toca **Cobrar** para registrar la venta o **Guardar sin cobrar** para
crear un folio pendiente. El pedido queda en preparación. Cuando el cliente
recoge un pedido pagado, caja puede marcarlo entregado desde el aviso del folio.
En **Cambiar entrega** puedes elegir **A domicilio**. La colonia del cliente
propone su tarifa una vez que eliges ese tipo de entrega.

En el aviso del folio, **PDF** abre el
selector de Android para guardar la comanda de cocina con folio, hora,
cantidades y nota. Después puedes imprimirla con una app compatible.

### Captura en hora pico (1.4.14)

Los complementos usan tarjetas compactas con nombre, foto y precio en el orden del catálogo.
Cada toque agrega una unidad de la presentación elegida. **Deshacer** retira únicamente
la última unidad agregada al borrador, incluso si era una porción a granel. Puedes seguir
ajustando cualquier renglón con **+** y **−**. Una vez que se guarda el folio,
la caja abre **Pollo** para el siguiente pedido.

### Apertura y existencias (1.4.18)

- **Más → Existencias → Inicio** permite guardar el fondo, pollos remojados, kilos de
  poc-chuc y los complementos que se van a controlar en una sola operación.
  Puedes tocar **Después** y volver por **Existencias → Inicio**. Los productos
  del último registro se muestran primero con cantidades en blanco. Un campo
  vacío queda sin control. Escribe 0 para registrar que se inició sin unidades.
- **Existencias → Día → Agregar** permite reponer un solo producto. Para
  varias reposiciones usa **Entrada**. El registro distingue el inicio de
  las entradas posteriores y conserva la hora. **Salida** registra la
  merma, consumo y otras salidas sin folio, con su motivo.
- **Agotados de hoy** permite suspender y reactivar productos manualmente.
  Si al cobrar se supera la cantidad disponible de un producto controlado,
  un aviso permite registrar la entrada y volver al pedido sin perder datos.
  El aviso por sí solo no bloquea la venta.
- **Complementos incluidos** permite descontar inventario sin cobrar extras.
  Se inicia sin reglas. Configura una por presentación y complemento. Por
  ejemplo, una porción por pollo entero y dos por la presentación de dos pollos.
  Los productos a granel aplican la regla por porción, independientemente del peso.
  No repitas una porción incluida como salida manual. Los complementos que
  aparezcan como línea de venta cuentan como adicionales. Los folios conservan
  las reglas vigentes al registrarlos, incluso al corregir cantidades. Los
  anulados quedan fuera del cálculo.

### Pedidos y corte (1.4.18)

- En **A domicilio** puedes buscar al cliente antes de la colonia. Al guardar
  o elegir una ficha, la caja propone la tarifa de la zona y llena el
  domicilio vacío cuando es compatible con la selección. Revisa la dirección.
  Puedes editarla para este pedido sin cambiar la ficha.
- En **Pedidos**, revisa los productos y toca **Cobrar** junto al importe.
  El cobro se registra al confirmarlo. Entregar y cobrar siguen siendo acciones
  independientes.
- **Historial → Corte diario** reúne efectivo, pendientes y existencias. Revisa
  los folios con entrega pendiente antes de contar. La cantidad disponible
  descuenta todos los folios vigentes de la fecha del pedido. La existencia
  física esperada incluye los apartados que todavía no se marcaron entregados.
  Si se preparó un pedido en otra fecha, comprueba el folio en su día de origen.
- En **Contar sobrantes** incluye lo remojado, lo preparado y lo apartado que
  queda en el local. Para el poc-chuc usa la misma base de peso que al inicio
  y registra la merma si corresponde. Las diferencias se muestran primero y
  puedes abrir el detalle de los demás productos. No se ajusta el efectivo.
- Los cierres anteriores conservan su cálculo original. El respaldo cifrado
  incluye las reglas, movimientos y cortes. Usa la 1.4.18 o posterior para
  restaurar copias creadas con esta versión.


### Modificar un folio
En **Pedidos**, abre el folio y toca **Modificar pedido**. Puedes subir o bajar cantidades, quitar una línea con 0, añadir productos y elegir la forma de pago. El total incluye el mismo envío. Si el pedido no estaba pagado, el método es una preferencia para el cobro posterior, nunca un cobro nuevo. Si los productos de un pedido listo cambian, regresa a preparación; uno ya entregado conserva esa marca.

Para un cobro de hoy con corte abierto, puedes corregir el método y el importe del mismo folio. Confirma primero que hiciste el cobro o la devolución que corresponda fuera de la app. La caja no vuelve a cobrar ni modifica un corte guardado. Cada edición guarda el motivo y los valores anteriores y nuevos en la bitácora.
