# Grupo Friends · Módulos 4 (Tareas) y 6 (Paquetes)

Integrantes: Maya Juana Mercado Ontiveros, Mayerli Quinteros Silva, José Manuel Yanarico Quispe y Hugo David García Salazar.

## Ramas

| Rama | Para qué |
| --- | --- |
| `friends-integracion` | Rama del grupo. Sale de `dinamita-integracion` (Mapache + Dinamita). Aquí se unen las partes de los cuatro. |
| `friends-mayerli` | Parte de Mayerli. Se une a `friends-integracion` con un Pull Request. |
| `friends-maya` | Parte de Maya. Se une a `friends-integracion` con un Pull Request. |

Cada integrante crea su rama desde `friends-integracion` (por ejemplo `friends-maya`, `friends-jose`, `friends-hugo`), trabaja en `src/modules/friends/` y abre un Pull Request hacia `friends-integracion`.

```cmd
git fetch origin
git checkout -b friends-maya origin/friends-integracion
```

## Datos de prueba

Por indicación de la ingeniera, el grupo trabaja con datos de prueba propios mientras se integra la base común. Están en `src/modules/friends/datosPrueba.js` y se guardan en el navegador (localStorage). Las fechas se calculan desde el día de hoy para que la demostración funcione cualquier día.

- 2 sucursales (Central y Quillacollo), con los mismos nombres que usa el Grupo Mapache.
- 10 trabajadores con especialidad, disponibilidad y carga: uno con licencia, uno dado de baja, uno ausente mañana y Pedro con 2 tareas dentro de 3 días (lleno ese día).
- 7 materiales con existencias por sucursal, 6 plantas y 4 servicios con costo referencial.
- 5 paquetes: 2 Disponibles (catálogo), 1 Cotizado, 1 Aceptado y 1 En ejecución con material ya consumido.
- 6 tareas y sus reservas, para que la carga de trabajo no empiece en cero.
- 6 perfiles para «Probar como»: Administrador, Supervisora de la Central, Supervisor de Quillacollo, Diseñadora, Jardinero y Cliente.

El botón **Reiniciar datos de prueba** vuelve a los datos iniciales.

## Parte de Mayerli Quinteros Silva

| Caso de uso / historia | Dónde está |
| --- | --- |
| UC4.1 Registrar Tarea (HU-4.1a, 4.1b, 4.1c) | `Tareas.jsx` → `RegistrarTarea`; `repoFriends.js` → `registrarTarea()` |
| UC4.5 Visualizar Trabajador (HU-4.5) | `Tareas.jsx` → `VisualizarTrabajadores`; `repoFriends.js` → `listarTrabajadores()`, `detalleTrabajador()`, `verificarTrabajador()` |
| UC6.4 Modificar Paquete (HU-6.4a, 6.4b) | `Paquetes.jsx` → `ModificarPaquete`; `repoFriends.js` → `previsualizarCambios()`, `modificarPaquete()` |
| Reglas puras (validaciones, asignación automática, costos) | `reglas.js` |
| Pruebas (23) | `tests/friends.test.js` |

Pantallas: **Tareas y decoración → Tareas** (`#tareas/tarea`) y **Tareas y decoración → Paquetes de decoración** (`#tareas/paquete`).

### Qué cubre

- **UC4.1**: campos obligatorios y fecha no pasada (4.a); asignación manual desde UC4.5, automática por especialidad, disponibilidad y menor carga, o sin trabajador como «Pendiente de asignación» (4.b); verificación de materiales (5.a); la tarea de un paquete usa primero la reserva del paquete y solo reserva lo adicional; resumen y confirmación (paso 6); tarea, reservas e historial en una sola operación todo o nada; notificación al trabajador, que queda pendiente de reenvío si falla; un reintento del mismo formulario no duplica la tarea; solo el Supervisor de la sucursal o el Administrador registran.
- **UC4.5**: solo trabajadores activos de la sucursal del Supervisor, con especialidad, disponibilidad en la fecha, carga (tareas Pendiente / En Trabajo) y motivo cuando no está disponible; filtros por especialidad, disponibilidad y carga; detalle con sus tareas activas; «Seleccionar» revalida la disponibilidad (9.a) y vuelve al formulario sin asignar todavía; consultar no cambia nada.
- **UC6.4**: Disponible (2.a) recalcula costo y precio y actualiza el catálogo sin reservas ni cotización; asignado (Cotizado, Aceptado, En ejecución) libera lo quitado sin tocar lo consumido, reserva lo nuevo, genera una nueva cotización y avisa al Cliente sin mostrarle el costo; en ejecución exige motivo y deja auditoría (3.a); alerta si el costo sube más del 10 % (6.a); materiales insuficientes (7.a); cancelar no cambia nada (8.a); control de versión para no pisar cambios de otro usuario; todo o nada.

### Decisiones pendientes que se aplicaron como propuesta

- **D-01** desempate de la asignación automática: menor carga y luego orden alfabético.
- **D-03** nueva cotización de un paquete Aceptado / En ejecución: queda «pendiente de aprobación».
- **D-04** modificar un paquete asignado: se modifica el paquete del cliente; los Disponibles son el catálogo.
- **D-08** precio menor al costo: solo se muestra un aviso.

## Parte de Maya Juana Mercado Ontiveros

| Caso de uso / historia | Dónde está |
| --- | --- |
| UC4.2 Consultar Estado de Tarea (HU-4.2a, 4.2b) | `Tareas.jsx` → `ConsultarTareas`, `DetalleTarea`; `repoFriends.js` → `consultarTareas()`, `opcionesConsulta()`, `detalleTarea()` |
| UC6.1 Crear Paquete y definir precio (HU-6.1a, 6.1b) | `Paquetes.jsx` → `CrearPaquete`; `repoFriends.js` → `costoNuevoPaquete()`, `crearPaquete()` |
| UC6.5 Eliminar Paquete (HU-6.5) | `Paquetes.jsx` → `EliminarPaquete`; `repoFriends.js` → `verificarEliminacion()`, `eliminarPaquete()` |
| Reglas puras (filtros, validación del paquete, duplicados, cuándo se puede eliminar) | `reglas.js` (sección «Parte de Maya») |
| Pruebas (17) | `tests/friends-maya.test.js` |

Pantallas: **Tareas** (`#tareas/tarea`): la lista de tareas con filtros y el botón «Ver estado»; **Paquetes de decoración** (`#tareas/paquete`): botones «Crear paquete» y «Eliminar».

Para José y Hugo: `ConsultarTareas` recibe `acciones={(t) => …}` para agregar sus botones (modificar, cancelar, eliminar) en cada fila sin tocar la lista.

### Qué cubre

- **UC4.2**: el Supervisor ve las tareas de su sucursal, el Trabajador solo las suyas y el Administrador todas; filtros por estado, fecha y trabajador (incluye «Sin trabajador»); sin tareas o sin coincidencias muestra el aviso (2.a); el detalle muestra tipo, descripción, ubicación, fecha, prioridad, trabajador, materiales, estado actual e historial de cambios de estado con fecha, hora, usuario y motivo; la tarea eliminada por otro usuario avisa y vuelve a la lista (3.a); un error al consultar permite reintentar (4.a); consultar no modifica nada. Las tareas de los datos de prueba no traen historial: se muestra el estado con el que se cargaron.
- **UC6.1**: formulario con nombre, tipo de evento, estilo, descripción, imágenes (1 a 3, máx. 400 KB) y elementos con cantidades; costo referencial calculado al momento (paso 7); campos obligatorios (9.a); precio mayor que 0 con dos decimales (9.b); precio menor al costo con aviso y casilla para mantenerlo (9.c); paquete con el mismo nombre o con el mismo tipo, estilo y elementos (9.d) con opción de modificar o cancelar; resumen y confirmación (paso 10); se registra como «Disponible» sin reservar inventario, con bitácora; un reintento no duplica; todo o nada; solo Diseñador o Administrador.
- **UC6.5**: muestra nombre, estado, precio y elementos; solo elimina si está «Disponible» y sin cliente, proyecto, tareas ni reservas (6.a); pide confirmar avisando que no se puede deshacer (8.a cancela); registra en la bitácora usuario, fecha y hora con una copia de los datos; paquete ya eliminado (3.a); si falla, el paquete queda registrado (9.a); control de versión; solo Diseñador o Administrador.

### Decisiones pendientes que se aplicaron como propuesta

- **D-06** eliminación definitiva o baja lógica: eliminación definitiva del catálogo; la bitácora conserva una copia de los datos del paquete.
- **D-07** consulta de tareas por el Cliente: no se le da acceso; sigue recibiendo solo notificaciones.
- **D-08** precio menor al costo: igual que en UC6.4, solo se avisa; en UC6.1 el Diseñador debe marcar que desea mantenerlo.

## Parte de José Yanarico

| Caso de uso / historia | Dónde está |
| --- | --- |
| UC4.3 Modificar / Reasignar Tarea (HU-4.3a, 4.3b, 4.3c) | `ModificarTarea.jsx` → `ModificarTarea`, `CambiarEstadoTarea`, botones `BotonesTareaJose`; `operacionesJose.js` → `modificarTarea()`, `candidatosReasignacion()`, `cambiarEstadoTarea()` |
| UC6.2 Crear Paquete Personalizado (HU-6.2a, 6.2b) | `PaquetesJose.jsx` → `PaquetePersonalizado`; `operacionesJose.js` → `previsualizarPersonalizado()`, `crearPaquetePersonalizado()`, `reenviarCotizacion()` |
| UC6.6 Asignar Paquete a Cliente/Proyecto (HU-6.6a, 6.6b) | `PaquetesJose.jsx` → `AsignarPaquete`, `AprobarCotizacion`; `operacionesJose.js` → `previsualizarAsignacion()`, `asignarPaquete()`, `registrarAprobacion()` |
| Reglas puras (transiciones de estado, validación de edición, paquete personalizado, asignación, aprobación) | `reglasJose.js` |
| Pruebas (43) | `tests/friends-jose.test.js` |
| Base real (UC6.2 y UC6.6) | `supabase/borradores/rc2_28_friends_paquetes.sql` (aplicado en vivero-db el 07/12/2026) → `supabaseFriends.js` |

Se engancha en `repoFriends.js` con una sola línea (`...operacionesJose(contextoJose)`), y en `Tareas.jsx` / `Paquetes.jsx` con los botones y el modal de cada pantalla.

### Qué cubre

- **UC4.3**: el Supervisor modifica tipo, descripción, ubicación, fecha, prioridad y trabajador de tareas Pendiente de asignación, Pendiente o En Trabajo; las Completadas y Canceladas se bloquean. Reasignar exige motivo, mismo sucursal, especialidad y disponibilidad, y no se permite con la tarea En Trabajo; se notifica al trabajador anterior y al nuevo y queda historial con valores anteriores y nuevos. Control de versión: si otra pestaña cambió la tarea se muestra el conflicto y se puede cargar lo actual. Iniciar, Completar (descuenta materiales y libera lo sobrante, todo o nada) y Reabrir (con motivo, devuelve inventario y revalida reservas).
- **UC6.2**: paquete personalizado para un cliente con código único, estado «Cotizado», fuera del catálogo; reserva materiales de la sucursal elegida, genera cotización v1 y la notifica; faltante de inventario, precio menor al costo (con confirmación) y reintento sin duplicar; todo o nada. Si la notificación falla, la cotización queda pendiente y se puede reenviar.
- **UC6.6**: asigna un paquete del catálogo a un cliente (y proyecto del mismo cliente): crea la copia del cliente (tipo «Asignado»), con reservas y cotización; si ya existe el vínculo para esa fecha se reutiliza. Aprobar cotización pasa de Cotizado a Aceptado con evidencia (5 a 300 caracteres).

### Decisiones tomadas

- **D-02** sin decidir en la documentación: se usó la propuesta (reabrir devuelve el inventario descontado y exige motivo; una tarea En Trabajo no se reasigna).
- Los paquetes asignados son una copia del cliente: el del catálogo nunca se consume.

## Parte de Hugo David García Salazar

| Caso de uso / historia | Pantalla | Repositorio y reglas |
| --- | --- | --- |
| UC4.4 · Cancelar tarea | `TareasHugo.jsx` → `BotonesTareaHugo`, `ModalTareaHugo` | `operacionesHugo.js` → `accionesRetiroTarea()`, `cancelarTarea()` · `reglasHugo.js` → `motivoNoRetirarTarea()` |
| UC4.4 · Eliminar tarea | `TareasHugo.jsx` → `ModalTareaHugo`, `BitacoraRetiroTareas` | `operacionesHugo.js` → `eliminarTarea()`, `bitacoraRetiroTareas()` · `reglasHugo.js` → `motivoNoRetirarTarea()` |
| UC6.3 · Consultar catálogo y detalle | `CatalogoPaquetes.jsx` → `CatalogoPaquetes`, `DetalleCatalogo` | `operacionesHugo.js` → `consultarCatalogoPaquetes()`, `detalleCatalogoPaquete()` · `reglasHugo.js` → `perteneceAlCatalogo()`, `filtrarCatalogo()` |

### Cancelación, eliminación y reservas

- El Administrador puede operar en todas las sucursales. El Supervisor solo puede operar en su sucursal. El formulario muestra el resumen, el trabajador, el estado y los materiales afectados. Cada operación exige confirmación y la versión leída. Si hay un cambio de versión, se puede cargar el resumen actualizado y volver a confirmar.
- Se puede cancelar una tarea Pendiente de asignación, Pendiente o En Trabajo. Se exige motivo y se guarda el cambio a Cancelada con estado anterior, usuario, fecha y hora. Las tareas canceladas siguen disponibles en la consulta y el historial conforme al alcance de cada perfil. La carga se recalcula con los estados activos de UC4.5.
- Se puede eliminar una tarea Pendiente de asignación o Pendiente que jamás se inició. Se revisan los estados anterior y nuevo del historial, las fechas de inicio, finalización y reapertura, y la evidencia de consumo. Una tarea reabierta conserva su antecedente de ejecución. Al eliminar se quita el registro del listado y la bitácora guarda su copia y el historial asociado.
- Las reservas propias pierden solo el saldo activo sin consumir. El saldo compartido de la tarea vuelve a quedar disponible dentro del paquete. La reserva original del paquete, las reservas de terceros y la existencia física conservan sus valores. Los consumos previos de la tarea de ejemplo de Quillacollo se reconocen al cancelar o completar para evitar contarlos dos veces.
- Se registra aviso para el trabajador asignado, el supervisor de la sucursal cuando es distinto del autor y el cliente del paquete vinculado, cuando corresponda. Los avisos pendientes se pueden reenviar desde la lista de notificaciones de prueba. La misma clave de operación con el mismo usuario, tarea, versión y motivo evita repetir efectos al reintentar después de guardar.

### Catálogo y acceso del Cliente

- El catálogo muestra paquetes Disponibles sin vínculo de cliente o proyecto y excluye los personalizados y asignados. Ofrece búsqueda por nombre o descripción, filtros combinables de evento, estilo y rango inclusivo de precio, limpieza de filtros, fotos y detalle de plantas, materiales y servicios con cantidades. Al abrir el detalle se comprueba la disponibilidad vigente.
- El listado y el detalle proyectan campos explícitos, incluidas las imágenes y los componentes. Devuelven el precio de venta y excluyen el costo referencial, los costos individuales, las cotizaciones y demás información interna. Las operaciones de detalle administrativo, componentes, costos, previsualizaciones y cotización comprueban los permisos del perfil en el repositorio.
- El perfil Cliente de prueba puede recorrer el catálogo con «Probar como». Una cuenta Usuario/Cliente también puede entrar desde **Mi jardín → Paquetes de decoración** (`#usuarios/paquetes`) y la ruta administrativa de tareas exige su propio rol. Los registros de demostración siguen en `localStorage`. La separación de rutas y proyecciones del navegador no sustituye la autorización del servidor ni impide inspeccionar los datos locales o el código fuente. La versión detecta cambios guardados por otra pestaña antes de confirmar. La aplicación carece de transacciones entre dispositivos y de un servicio real de notificaciones en Friends.

### Demostración y pruebas

1. Ejecuta `npm ci` y `npm run dev`. Inicia sesión con la cuenta administrativa de prueba del README y abre **Tareas y decoración → Tareas**. Elige la Supervisora de Central.
2. Usa **Cancelar** en «Fumigación de rosales del invernadero 2». Cierra primero el modal para comprobar que la tarea sigue igual. Vuelve a abrirlo, escribe un motivo y confirma. Comprueba el historial con **Ver estado**, el aviso y la bitácora.
3. Usa **Eliminar** en «Poda de árboles frutales» y comprueba la bitácora. Abre «Mantenimiento del jardín de la Casa Ortiz» en la lista para contrastar las acciones disponibles. Reabre «Riego de almácigos» con un motivo y comprueba que sigue sin ofrecer **Eliminar**.
4. Abre **Paquetes de decoración** y cambia a Cliente. Busca `suculentas`, combina `Cumpleaños`, `Moderno` y un máximo de `1000`, limpia los filtros y abre un detalle. Con la cuenta Usuario del README, abre **Mi jardín → Paquetes de decoración** para revisar la misma vista desde una ventana móvil.

La base integrada de Mayerli, Maya y José aprobó 108 pruebas. `tests/friends-hugo.test.js` añade 40 pruebas. La suite completa aprobó 148, con 0 fallos, y `npm run build` compiló correctamente. Playwright con Edge verificó la cancelación, el cierre del modal, la eliminación, el historial, la bitácora, las restricciones de ejecución y reapertura, el catálogo con imágenes y filtros, el detalle, la pérdida de disponibilidad en otra pestaña y el acceso Cliente a 390 px.

### Decisiones pendientes

- **D-05** continúa pendiente. Como propuesta operativa, la tarea cancelada permanece en la consulta y el historial según los permisos de UC4.2. El tratamiento en reportes requiere confirmación del equipo.
- El repositorio no incluía los documentos originales de UC4.4 y UC6.3. Las reglas se implementaron con el encargo y las convenciones de Friends. Queda por cotejar con las tarjetas originales el desglose de historias y la matriz de destinatarios.
- La integración de Friends en una base de datos real y la autorización del catálogo en servidor quedan pendientes. Orden de revisión y fusión en `friends-integracion`: Maya (#4), José (#5) y Hugo.

## Verificar

```cmd
npm test
npm run build
npm run dev
```

Entrar con la cuenta de prueba del README (`admin@gmail.com`) y abrir `#tareas/tarea` o `#tareas/paquete`. Usar «Probar como» para cambiar de rol.
