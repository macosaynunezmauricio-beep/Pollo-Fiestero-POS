# Caja principal y Repartidor: activación por separado
La Caja principal conserva paquete, base local y firma; no se copian ventas anteriores. El ensayo 1.4.22 y sus colecciones siguen aislados. La Caja principal no publica hasta tener permiso válido para su instalación y activar «Reparto → Activar reparto real» localmente. El piloto no puede escribir en las colecciones operativas.

- Caja: cajasOperativas/{uidCaja} con enabled y riderUid, concedido exclusivamente por el administrador.
- Repartidor: repartidoresOperativos/{uidRepartidor} con enabled; Android añade una bandeja separada. La notificación no muestra domicilio ni cobro. La bandeja muestra el domicilio solo al repartidor asignado mientras el pedido esté activo.
- Servidor: /operativa/aviso requiere OPERATIVA_ENABLED=1, un destinatario verificado en OPERATIVA_RIDER_UID y su registro en OPERATIVA_FCM_TOKEN. No usa el token del piloto. Mantener la credencial de Firebase en el servidor, no en el APK. Un único repartidor está contemplado en esta primera activación.
- No se suben la cartera, los nombres, el inventario ni los cortes. Desde 1.4.24 la casilla de contacto permite compartir el teléfono del pedido con el repartidor asignado. La Caja mantiene la venta si no hay red. Al sincronizar la entrega o la anulación elimina la ficha de reparto, incluido ese teléfono. El resumen solo conserva el folio, las fechas y los importes.

## Entrega sin calle en Caja 1.4.24

1. Selecciona colonia y tarifa. Al guardar se envía el pedido, incluso sin calle. La opción de compartir el número viene marcada. Se puede editar para este folio o desmarcar sin cambiar la ficha del cliente.
2. En Pedidos, «Sin dirección» agrupa estos folios. «Listo en cocina» mantiene el envío en preparación hasta completar la dirección. Pulsa «Agregar dirección» y actualiza la entrega. Si se captura la calle primero, espera a marcar cocina. No se cobra ni se cambia la tarifa al completar la calle.
3. Solo la combinación de cocina y dirección activa el aviso de recogida. Caja conserva el cierre. Un folio activo de una instalación anterior se puede enviar expresamente al editarlo. Actualizar la app por sí solo no publica pedidos anteriores.
4. Con poca señal, el estado del encabezado cuenta los envíos sin confirmar. Al reconectar sale la última revisión de cada folio. Si se completó sin conexión, el repartidor puede recibir directamente el aviso de recogida.

La ficha de entrega es compatible con 0.2.2. El campo de texto «direccion» de la copia de reparto presenta la calle o un mensaje de espera y, si se autorizó, una segunda línea «Teléfono de entrega · » con diez dígitos. El domicilio local conserva solo la calle. En 0.2.3 el número tiene una acción de marcador en el detalle. El Worker sigue recibiendo solo identificador, revisión y estado. No se requiere publicar reglas, ampliar permisos ni rotar tokens para esta actualización.
- Las reglas de esta carpeta parten de la versión de referencia del piloto. Comparar con las reglas realmente publicadas y aplicar solo el bloque nuevo si hay diferencias. Si la consola no deja comprobar la base existente, no crear otra ni sobrescribir reglas.

## Antes de abrir ventas reales
1. Probar las reglas con el emulador. Verificar en el proyecto real los permisos administrativos, luego agregar el canal sin cambiar el piloto. No usar reglas de prueba.
2. Actualizar Repartidor con la misma firma y elegir reparto real solo para el usuario autorizado; registrar su dispositivo por una vía segura. Mantener las vistas separadas.
3. Después del corte y sin pedidos abiertos, exportar respaldo independiente y verificarlo fuera de la Lenovo. Actualizar Caja sin desinstalar. Cargar el perfil de cliente desde Reparto → Cargar perfil (no es una clave de servidor). Autorizar la instalación en la cuenta del repartidor correcto.
4. En la cuenta operativa probar un único domicilio ficticio, Nuevo pedido → Listo para recoger. Verificar que no aparece en el piloto y que Mostrador no sale. Anular ese folio antes de abrir. Verificar recuperación offline.
5. Si falla, deshabilitar permiso de la Caja (y el interruptor del servidor si aplica). La venta local no se detiene. No borrar datos ni bajar de versión en el turno.

Compilar con gradle -PrepartoOperativo=true :app:assembleDebug. CI entrega una Caja firmada que no puede vincularse sin el perfil privado de configuración y sin permiso explícito en Firebase. Las comprobaciones del paquete candidato no sustituyen la prueba física antes de ventas.
