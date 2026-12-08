# Implementación Code³ · Gestión de plantas

## Estado de la entrega

Se incorporó el flujo local de demostración del módulo de Plantas en la rama `feature/code3-plantas`. La rama ya existía y estaba limpia antes de empezar. No se hicieron `push` ni `merge`.

El modo local permite recorrer altas y ediciones de especies, lotes y movimientos; cuidados; bajas lógicas; órdenes de suministros; reportes; e impresión/CSV. Los cambios se guardan en `localStorage` y permanecen al recargar el mismo navegador. El módulo identifica precios y cantidades como datos de demostración.

## Funciones incluidas

- Catálogo de 50 especies con nombre científico, categoría, descripción individual, precio referencial, luz, riego, suelo y recomendaciones.
- Filtro por nombre común/científico, categoría y estado; vistas de tarjetas y tabla; ficha detallada.
- Lotes con cantidades iniciales, ubicación, estado de salud, entradas/salidas y movimientos históricos. El sistema rechaza cantidades negativas y salidas superiores al disponible.
- Actividades con tipo, planta/lote, fecha/hora, responsable, descripción, observaciones, resultado, próxima fecha y estado; edición e historial.
- Bajas lógicas con motivo obligatorio, responsable, confirmación, cantidad limitada al disponible e historial conservado.
- Órdenes de demostración con múltiples suministros, subtotales, total, estados, edición mientras están en borrador, filtro por estado y documento imprimible. Cambiar la orden a “Recibida” no registra stock.
- Resumen calculado desde los registros de demostración; exportación CSV e impresión de reportes.
- Diseño adaptable mediante tarjetas y tablas desplazables en pantallas pequeñas; conservación de la paleta existente.

## Archivos creados o modificados

- Creados: `src/modules/plantas/catalogo.js`, `src/modules/plantas/repo.js`, `src/modules/plantas/Plantas.jsx`, `src/modules/plantas/plantas.css`, `tests/plantas.test.js`, `IMPLEMENTACION-CODE3-PLANTAS.md`.
- Modificados: `src/modules.js`, `src/modules/registry.jsx`, `src/pages/ModulePage.jsx`.

## Arquitectura y datos

La capa de demostración de Plantas está separada en `src/modules/plantas/repo.js`; no comparte ni altera los datos locales del equipo Mapache. La clave de almacenamiento local es `mapache.plantas.demo.v1`. Las existencias iniciales se crean como lotes de demostración y todos los ajustes registrados conservan su movimiento.

El checkout contiene referencias al esquema base y al uso de `producto`, `planta`, `stock`, `existencia`, `planta_lote` y `movimiento_stock`, pero no trae el DDL base que define completamente sus columnas, restricciones y permisos. Tampoco hay credenciales Supabase configuradas en `.env`. Por eso no se añadieron migraciones especulativas ni se modificó la base compartida. Si la aplicación detecta variables Supabase, el módulo muestra un aviso y detiene el uso local en vez de ocultar errores o reemplazar datos remotos con datos simulados.

No se generó un archivo de carga SQL de demostración. El catálogo se siembra localmente y de forma idempotente en el navegador. Las tablas de compras, materiales y proveedores de Mapache no se duplican ni se actualizan desde estas órdenes locales.

## Imágenes

El catálogo incluye 50 fotografías descargadas desde iNaturalist y servidas como recursos locales en `public/plantas/`; las fuentes, autores y licencias se registran en `src/modules/plantas/atribuciones.json`. Se aceptaron solo fotos con licencias CC0, CC BY, CC BY-SA o dominio público. Las tarjetas muestran el crédito enlazado a la observación original. Si una foto no carga, se muestra el reemplazo visual.

## Supabase

La integración Supabase de las plantas queda pendiente hasta disponer del DDL base de la rama/esquema `vivero-db` y las reglas de autorización aprobadas para Code³. Antes de implementarla:

1. Obtener el DDL de las tablas base de producto, planta, stock, existencia, lote, movimientos, actividades y relaciones de personal/sucursal.
2. Confirmar el acceso RLS y las operaciones transaccionales permitidas para Code³.
3. Preparar migraciones aditivas para actividades, bajas y órdenes, reutilizando las tablas de plantas/lotes y catálogos compartidos.
4. Revisar cada migración con el equipo antes de ejecutarla en la base compartida. Ninguna migración se ejecutó desde este cambio.

`.env` y `.env.*` están excluidos en `.gitignore`. Solo se usa una clave `anon`/publicable en el cliente según `.env.example`; no se incorpora una `service_role` al frontend.

## Ejecución

```bash
npm install
npm run dev
```

Sin credenciales, entra en Administración → Plantas e inventario. Los primeros registros de demostración aparecen al abrir el módulo. Los datos permanecen en el mismo navegador. Con variables Supabase configuradas se presenta el aviso de integración pendiente descrito arriba.

## Verificaciones realizadas

- `npm test`: 152 pruebas aprobadas, 0 fallidas; incluye cuatro pruebas nuevas del catálogo, persistencia, movimientos, bajas y totales.
- `npm run build`: correcto.
- `npm run dev`: inició en `http://127.0.0.1:5184/`; la ruta del módulo, el resumen de 50 especies, búsqueda, filtros, reporte y formulario de alta se revisaron en el navegador.
- `npm start`: inició con la compilación de producción; la página principal respondió y sirvió el `index.html` compilado.
- Las pruebas contra una base Supabase y la validación visual en un tamaño móvil específico no se ejecutaron.

## Criterios y limitaciones

| Criterio | Estado |
| --- | --- |
| CU04 registro/edición local y catálogo de 50 especies | Implementado en modo local |
| CU05 lotes, movimientos, cantidades no negativas y salud | Implementado en modo local |
| CU06 actividades e historial local | Implementado en modo local |
| CU07 baja lógica e historial local | Implementado en modo local |
| CU08 órdenes, cálculo, estados e impresión local | Implementado en modo local |
| Supabase, políticas RLS y transacciones compartidas | Pendiente: falta DDL base y configuración |
| 50 fotografías reales con licencias y atribuciones verificadas | Pendiente: límite de solicitudes de Commons |
| Exportación CSV e impresión/PDF del reporte/orden | Implementado mediante impresión del navegador y CSV |

Los responsables de trabajadores se escriben como texto en el modo local; la integración del selector con el módulo de personal depende del esquema de identidad y sucursales. El inventario por sucursal del modo local usa el campo de ubicación capturado en el lote.

## Commit y Pull Request

Después de revisar los cambios, desde la raíz del repo:

```bash
git add src/modules.js src/modules/registry.jsx src/pages/ModulePage.jsx src/modules/plantas tests/plantas.test.js IMPLEMENTACION-CODE3-PLANTAS.md
git commit -m "feat: agrega módulo local de gestión de plantas"
git push -u origin feature/code3-plantas
```

Luego abre un Pull Request de `feature/code3-plantas` hacia `code3`. Estos pasos son instrucciones; no se ejecutó commit, push ni merge.
