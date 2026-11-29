# Diseño: zonas de reparto y costo de envío dentro del POS

Estado: **borrador para aprobación de Mauricio** (2026-11-28). Todavía no hay código.
Objetivo: que quien toma el pedido en caja sepa y anote el costo de envío correcto
sin salir del POS, sin saturar la pantalla de cobro y sin una app separada.

## Principio de diseño

Se separan dos cosas:

1. **Uso diario (en el cobro):** un solo selector de colonia. La tarifa sale sola
   y se suma a la nota. Un toque extra, nada de mapas en la caja.
2. **Administración (casi nunca):** el catálogo de colonias por tarifa vive en un
   archivo de datos (`zones.js`), igual que hoy el menú vive en `model.js`.
   Cambiar una tarifa o agregar una colonia = editar ese archivo (lo puede hacer
   Muse con aprobación). Fase 2, si se quiere: pantalla de configuración dentro
   de la app y mapa con OpenStreetMap.

## Catálogo borrador de zonas (a confirmar por Mauricio)

Base: El Pollo Fiestero, colonia Esperanza, Mérida.

### Tarifa $15 — anillo cercano
- Esperanza (la propia colonia)
- Lázaro Cárdenas
- Cortés Sarmiento
- Chuminópolis
- Jardines de Miraflores
- Centro, rango cercano (hasta ~10 cuadras del local)

### Tarifa $20 — anillo siguiente
- Centro, rango intermedio (~10 cuadras más allá del rango de $15)
- Fidel Velázquez
- Emilio Portes Gil
- Miraflores
- Industrial
- Referencia de calle dada por Mauricio: calle 36 x 59 y 61 → $20

### Tarifa $25 — más lejos
- Referencia de calle dada por Mauricio: calle 36 x 71 y 73 → $25
- (Colonias por nombre: pendientes de que Mauricio las dicte)

### Sin tarifa fija
- **Otra colonia / no listada:** la caja ofrece botones $15 / $20 / $25 / $30 /
  otro importe, y el envío queda registrado como manual en la nota.
- **Recoge en tienda / mostrador:** $0 (opción por defecto).

### Caso especial: Centro por calles
Centro no se cobra por nombre de colonia sino por distancia en cuadras, así que
en el selector aparecen dos entradas en vez de una:

- `Centro — cercano ($15)`
- `Centro — intermedio ($20)`

Pendiente de Mauricio: definir los límites con calles concretas (ej. "de la
calle X a la Y") para escribirlos como ayuda visible junto al selector y que
cualquier empleado acierte sin conocer la zona.

## Flujo en caja (pantalla de cobro)

1. La orden se arma como hoy (productos, cantidades).
2. En la pantalla de cobro, junto al cliente, aparece **Entrega**:
   `Mostrador` | `A domicilio`. Por defecto: Mostrador.
3. Si es a domicilio:
   - Si el cliente elegido tiene colonia guardada en su ficha, se propone sola.
   - Si no, buscador de colonia con el mismo patrón de búsqueda que ya usa la
     cartera de clientes (ignora acentos, busca mientras escribes).
   - Al elegir, aparece la línea **Envío a domicilio — <Colonia>: $XX** y el
     total de la nota se actualiza en el acto (también en el botón móvil
     "Cobrar · total").
4. Se cobra como hoy. El envío queda guardado con el folio, visible en el
   detalle del pedido, en el recibo y en la bitácora.
5. **Corregir cantidades** sigue funcionando: el envío NO se recalcula como
   producto; se conserva y el total se recompone como productos + envío.

## Modelo de datos

La venta (`sale`) gana un campo, sin tocar productos:

```js
sale.delivery = {
  type: 'pickup' | 'delivery',
  zoneId: 'lazaro-cardenas' | null,   // null si fue tarifa manual
  colonia: 'Lázaro Cárdenas',         // texto mostrado en la nota
  fee: 1500                            // centavos, como todo el dinero en la app
}
```

Decisiones clave:

- El envío **no** es un producto falso del menú: así no contamina el desglose
  por producto, ni los conteos de pollos (cuartos) ni de poc-chuc (gramos).
- `sale.total = Model.total(items) + (delivery?.fee || 0)`. Hay que ajustar los
  puntos que hoy recalculan el total solo con productos:
  `Model.transition` (acción `correct`), la validación de efectivo recibido
  (`pay`) y el `snapshot` de la bitácora (debe incluir el envío).
- En el corte, los pagos por método incluyen el envío (es dinero que entró),
  y el Historial muestra una línea aparte **Envíos cobrados: $X (N pedidos)**
  para que el jefe vea cuánto entró por reparto sin mezclarlo con producto.
- En Excel se agrega la columna/fila de envío en Ventas, sin mezclarlo con el
  detalle por producto.
- La ficha de cliente gana un campo opcional `colonia` (además de la dirección
  libre actual). No requiere subir la versión de IndexedDB: los registros de
  `clientes` ya son objetos libres; `zones.js` es estático y no necesita
  almacén nuevo.

## Archivos a tocar (cuando se apruebe)

| Archivo | Cambio |
|---|---|
| `assets/zones.js` (nuevo) | Catálogo de colonias, tarifa, búsqueda sin acentos |
| `assets/model.js` | Total = productos + envío; snapshot y corrección conservan el envío |
| `assets/pos.js` | Selector Entrega/colonia en el cobro; total y botón móvil con envío; recibo con línea de envío |
| `assets/customers.js` | Campo colonia en la ficha; propuesta automática al cobrar |
| `assets/orders.js` | Envío visible en el detalle del pedido y su bitácora |
| `assets/reports.js` / `workbook.js` | Línea de envíos en corte y Excel |
| `test/model.test.cjs` | Pruebas: total con envío, corrección que lo conserva, efectivo sobre total con envío, colonia no listada |

## Fase 2 (opcional, después)

- Pantalla de configuración para editar tarifas sin tocar código.
- Mapa interactivo con OpenStreetMap (gratuito): dibujar una vez los polígonos
  de cada tarifa y pintar la zona según la colonia elegida. La app es offline,
  así que el mapa sería solo de consulta con conexión, nunca requisito para
  cobrar.

## Respuestas de Mauricio (2026-11-28, con mapa de su zona)

- La tarifa **no depende solo de la colonia**: es una mezcla de distancia y
  tiempo de traslado. La lista por colonia es la referencia práctica para caja;
  los casos raros se resuelven con la tarifa manual.
- **Cobertura aproximada** (línea verde en su mapa): zona oriente, parte de la
  zona centro y parte de la zona sur de Mérida. Fuera de esa línea no se
  reparte. En su mapa ya aparecen tarifas de **$30** en los bordes (norte:
  Jardines del Norte; oriente y sur: Mulchechén, Villa Magna del Sur), así que
  el catálogo lleva 4 tarifas: $15 / $20 / $25 / $30.
- Correcciones de Mauricio al borrador (2026-11-28): Fraccionamiento del
  Parque es $20; Waspa es $15; Máximo Ancona, Melchor Ocampo y Felipe Carrillo
  Puerto son $25; los barrios del Centro (Mejorada, Santa Lucía, San Juan) son
  $25 por el tráfico, no por distancia; Centro por calles: $15 desde el local
  (59 x 61 y 63) hasta ~la calle 36 entre las calles 57 y 65, luego $20. El
  límite sur es Villa Magna del Sur: más allá (hasta el Periférico, ej. Plan
  de Ayala Sur) no se reparte, y si se va es **$35 excepcional**. San Pedro
  Cholul/Cholul quedan fuera, se corta antes del Periférico.
- **El envío siempre se cobra.** No hay monto con envío gratis.
- **El envío es del repartidor, pero se liquida al corte:** durante el día el
  dinero entra con cada nota y **al final de la jornada se le pagan al
  repartidor todos sus envíos**. Consecuencia para el diseño:
  - En el corte, los envíos NO son ingreso del negocio: son una partida
    separada **"Envíos del día (a entregar al repartidor): $X — N pedidos"**.
  - El desglose por método de pago debe poder conciliar: de lo cobrado, la
    parte de envíos se aparta para el repartidor y el resto es venta del
    negocio.
  - Si un pedido a domicilio se anula, su envío sale de esa cuenta (la
    bitácora ya registra anulaciones; el envío viaja en el snapshot).

## Preguntas que quedan abiertas

1. Corregir el listado de colonias por tarifa que Muse preparó a partir del
   mapa (borrador en `ZONAS-COLONIAS-BORRADOR.md`).
2. Límites del Centro con calles concretas para $15 y $20 (si aplica tal cual,
   porque Centro también puede resolverse por distancia/tiempo).
