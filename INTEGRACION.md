# Integración Dinamita y Mapache

La aplicación usa Supabase Auth cuando están configuradas las variables de .env.example. Copiar el ejemplo a .env, completar la clave publicable del proyecto y ejecutar npm ci y npm run dev. Las cuatro cuentas de demostración se administran desde Supabase. No se versionan credenciales ni datos de cuentas.

Las migraciones de esta rama parten de la base Vivero RC2 aplicada hasta rc2_16_lotes_por_tipo. Los archivos rc2_17 a rc2_25 reflejan las migraciones ya aplicadas en vivero-db. Para este proyecto existente no volver a ejecutarlas. El archivo histórico supabase/mapache_vivero_db.sql queda como referencia del módulo Mapache; rc2_17 es la versión registrada para el despliegue. Una base vacía requiere antes el esquema base de Vivero.

La migración `supabase/migrations/20261209080000_dinamita_clientes_stock_pedidos.sql` añade la validación de CI/NIT y correo duplicados, el stock visible para clientes y el límite de pedidos según el disponible de la sucursal. Se aplicó en `vivero-db` el 9 de diciembre de 2026 desde SQL Editor, después de `rc2_28_friends_paquetes`. Como SQL Editor no registra el archivo en el historial de migraciones, la función nueva usa `create or replace` para admitir una aplicación posterior mediante el sistema de migraciones. Los pedidos pendientes reducen el disponible mostrado; la aprobación sigue reservando los lotes mediante el flujo existente. La función de stock se corrigió el mismo día para descontar cada reserva activa una sola vez.

Para las pruebas se cargaron en `Sucursal Central` 10 unidades de `Romero Demo Vivero` y 8 de `Albahaca Demo Vivero`, cada una con producto, subtipo planta, stock, lote saludable y movimiento de entrada. Se comprobó que `dinamita_stock_cliente()` muestra ambas cantidades para un perfil de cliente. También se repusieron 12 unidades de `Lavanda Demo Vivero` en su lote existente, pero un pedido pendiente anterior de 10.000 unidades deja su disponibilidad para nuevos pedidos en 0; no se modificó ese pedido.

## Recorridos de demostración

- Compras y sucursales: alta de material y proveedor, compra, comprobante imprimible y movimiento de inventario.
- Cliente: Mi jardín → Mis pedidos para registrar un pedido, y Mis entregas para confirmar recepción.
- Supervisor: Clientes y ventas → Pedidos para aprobar, asignar y despachar, o confirmar que volvió físicamente un despacho.
- Conductor: Mis entregas asignadas. El listado se limita a sus propias entregas.
- Administrador: resumen con datos de vivero-db y acceso a los módulos.

Verificación: npm test y npm run build. El recorrido de Dinamita se probó en el navegador con el pedido de demostración #10. Los datos de demostración son propios del entorno y se preparan por separado.

## Verificación de cierre

| Área | Evidencia |
| --- | --- |
| Mapache · Sucursales | UC3 y UC4 verificados en una transacción revertida. La reasignación requiere confirmación y conserva historial. El cierre con personal y existencias requiere ambas confirmaciones. |
| Mapache · Compras | El comprobante CMP-000008 se verificó en la demostración anterior. |
| Dinamita · Clientes y ventas | Alta y edición de clientes, venta directa, reintento idempotente, rechazo por falta de stock y alcance del historial probados en Supabase. La venta directa registra el importe y el método declarado. |
| Dinamita · Pedidos y entregas | Inicio de ruta por conductor asignado, incidencia y confirmación de recepción probados en Supabase. El pedido #10 muestra el lote DEMO-LAV-01 en la reserva y en la salida. |
| Aplicación | Compilación y 25 pruebas automatizadas aprobadas. La aceptación completa de las pantallas nuevas con todas las cuentas sigue pendiente. |
