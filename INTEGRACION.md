# Integración Dinamita y Mapache

La aplicación usa Supabase Auth cuando están configuradas las variables de .env.example. Copiar el ejemplo a .env, completar la clave publicable del proyecto y ejecutar npm ci y npm run dev. Las cuatro cuentas de demostración se administran desde Supabase. No se versionan credenciales ni datos de cuentas.

Las migraciones de esta rama parten de la base Vivero RC2 aplicada hasta rc2_16_lotes_por_tipo. Los archivos rc2_17 a rc2_23 reflejan las migraciones ya aplicadas en vivero-db. Para este proyecto existente no volver a ejecutarlas. El archivo histórico supabase/mapache_vivero_db.sql queda como referencia del módulo Mapache; rc2_17 es la versión registrada para el despliegue. Una base vacía requiere antes el esquema base de Vivero.

## Recorridos de demostración

- Compras y sucursales: alta de material y proveedor, compra, comprobante imprimible y movimiento de inventario.
- Cliente: Mi jardín → Mis pedidos para registrar un pedido, y Mis entregas para confirmar recepción.
- Supervisor: Clientes y ventas → Pedidos para aprobar, asignar y despachar, o confirmar que volvió físicamente un despacho.
- Conductor: Mis entregas asignadas. El listado se limita a sus propias entregas.
- Administrador: resumen con datos de vivero-db y acceso a los módulos.

Verificación: npm test y npm run build. El recorrido de Dinamita se probó en el navegador con el pedido de demostración #10. Los datos de demostración son propios del entorno y se preparan por separado.
