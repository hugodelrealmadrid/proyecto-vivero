# Evidencias de Mayerli Quinteros Silva · FRIENDS

Textos para pegar como comentario en las tarjetas del tablero [FRIENDS](https://trello.com/b/SFcQySt1). Cada sección lleva el título de su tarjeta. El texto de las historias y criterios es el mismo de la sección 17 del informe final.

Casos de uso a mi cargo: UC4.1 Registrar Tarea, UC4.5 Visualizar Trabajador y UC6.4 Modificar Paquete (6 historias, 26 puntos, todas con prioridad «Debe»).

---

## HU-4.1a · Registrar tarea

Épica EP-01 · prioridad Debe · 5 puntos

**Historia:** Como Supervisor quiero registrar una tarea con tipo, descripción, ubicación, fecha, prioridad y materiales para organizar el trabajo.

**Criterios:** No acepta campos vacíos ni fecha pasada; muestra un resumen antes de confirmar; la tarea queda "Pendiente" con código TAR-00000.

Implementé el formulario de registro con tipo de trabajo, descripción, ubicación, fecha programada, prioridad, paquete opcional y materiales. Los campos vacíos y la fecha anterior a hoy muestran su error junto al campo (extensión 4.a). Antes de guardar aparece un resumen para confirmar. La tarea se guarda como "Pendiente", con su historial y un código correlativo TAR-00001, TAR-00002…

- Pantalla: `src/modules/friends/Tareas.jsx` → `RegistrarTarea()` (formulario «Paso 2» y resumen «Paso 6»).
- Reglas: `src/modules/friends/reglas.js` → `validarTarea()`, `validarMaterialesTarea()`, `codigoTarea()`.
- Datos: `src/modules/friends/repoFriends.js` → `registrarTarea()`. Con la base: `supabaseFriends.js` → `registrarTarea()` y la función SQL `friends_registrar_tarea` (`supabase/borradores/rc2_26_friends.sql`).
- Pruebas en `tests/friends.test.js`: «UC4.1 validaciones: campos obligatorios y fecha pasada (4.a)» y «UC4.1 manual: guarda Pendiente con el trabajador, historial y notificación».
- [Commit 5166859](https://github.com/hugodelrealmadrid/proyecto-vivero/commit/5166859cb7e224d974357bb86f5f4f5099bc6dfb) · [PR #3](https://github.com/hugodelrealmadrid/proyecto-vivero/pull/3) (rama friends-mayerli, 04/12/2026).
- Estado: **Terminada**. Funciona con datos de prueba y con vivero-db (TAR-00007 registrada el 07/12/2026).

## HU-4.1b · Asignación automática del trabajador

Épica EP-01 · prioridad Debe · 3 puntos

**Historia:** Como Supervisor quiero que el sistema asigne automáticamente al trabajador disponible con la especialidad requerida y menor carga para repartir el trabajo con justicia.

**Criterios:** Elige por especialidad, disponibilidad y menor carga; desempata por orden alfabético; si no hay nadie, permite registrar "Pendiente de asignación".

El registro ofrece tres modos de asignación: elegir al trabajador, asignación automática o registrar sin trabajador. La automática filtra a los trabajadores disponibles en la fecha con la especialidad que pide el tipo de trabajo. Después elige al de menor carga y, si hay empate, al primero por orden alfabético (decisión D-01). Si nadie cumple, el sistema avisa y permite registrar la tarea como "Pendiente de asignación" (extensión 4.b).

- Regla: `src/modules/friends/reglas.js` → `elegirAutomatico()` y `especialidadCompatible()`.
- Uso: `repoFriends.js` → `registrarTarea()`, bloque «Paso 4: trabajador elegido o asignación automática».
- Pantalla: `Tareas.jsx` → `RegistrarTarea()`. El resumen muestra «Asignación automática (especialidad, disponibilidad y menor carga)» o «Sin trabajador: queda Pendiente de asignación» ([PR #15](https://github.com/hugodelrealmadrid/proyecto-vivero/pull/15)).
- Pruebas: «UC4.1 automática: elige menor carga y desempata por nombre (D-01)», «UC4.1 sin trabajador disponible (4.b)…» y «UC4.1 manual: rechaza trabajador no disponible, de otra especialidad o de otra sucursal».
- [Commit 5166859](https://github.com/hugodelrealmadrid/proyecto-vivero/commit/5166859cb7e224d974357bb86f5f4f5099bc6dfb) · [PR #3](https://github.com/hugodelrealmadrid/proyecto-vivero/pull/3).
- Estado: **Terminada**. Probada con vivero-db: TAR-00007 quedó asignada automáticamente a Jardinero Demo Friends.

## HU-4.1c · Reserva de materiales y aviso al trabajador

Épica EP-01 · prioridad Debe · 5 puntos

**Historia:** Como Supervisor quiero que se reserven los materiales de la tarea y se avise al trabajador para que el trabajo no se detenga.

**Criterios:** Verifica stock; si la tarea es de un paquete usa su reserva y solo reserva lo adicional; todo o nada; el aviso queda pendiente de reenvío si falla; un reintento no duplica la tarea.

Antes de guardar se verifica el disponible de cada material en la sucursal. Si la tarea pertenece a un paquete, primero se usa lo que el paquete ya tiene reservado y solo se reserva lo que falta. Si algo no alcanza, no se guarda nada y se muestra qué falta (extensión 5.a). La tarea, las reservas y el historial se guardan en una sola operación, todo o nada. Después se avisa al trabajador: si el aviso falla, la tarea queda guardada y el aviso pendiente de reenvío. Cada formulario lleva una clave, así un reintento devuelve la tarea ya creada y no la duplica.

- Datos: `repoFriends.js` → `registrarTarea()` (idempotencia con `clave`, verificación de stock y transacción) y `reenviarPendientes()`.
- Base de datos: `supabase/borradores/rc2_26_friends.sql` → `friends_registrar_tarea` y `private.friends_reservar_material`.
- Al completar una tarea se descuenta lo usado y se libera el sobrante: `rc2_27_friends_consumo_e_imagenes.sql` → `friends_completar_tarea` (acordado con Mapache).
- Pruebas: «UC4.1 reserva materiales y rechaza inventario insuficiente sin guardar a medias (5.a)», «UC4.1 tarea de un paquete usa su reserva y solo reserva lo adicional (T-03)», «UC4.1 reintento con la misma clave no duplica la tarea ni las reservas (T-05)», «UC4.1 atomicidad…» y «UC4.1 si la notificación falla la tarea se guarda y el aviso queda pendiente de reenvío».
- [Commit 5166859](https://github.com/hugodelrealmadrid/proyecto-vivero/commit/5166859cb7e224d974357bb86f5f4f5099bc6dfb) · [PR #3](https://github.com/hugodelrealmadrid/proyecto-vivero/pull/3) · consumo de materiales: [commit 83d8e3e](https://github.com/hugodelrealmadrid/proyecto-vivero/commit/83d8e3e31b4a707e522e0299dd91c32d82e1ffd5), [PR #10](https://github.com/hugodelrealmadrid/proyecto-vivero/pull/10).
- Estado: **Terminada**. Probada con vivero-db: tarea con 5 bolsas de Mulch reservadas; al completarla con 3 usadas salieron 3 del inventario y volvieron 2 al disponible.

## HU-4.5 · Visualizar trabajadores

Épica EP-01 · prioridad Debe · 3 puntos

**Historia:** Como Supervisor quiero ver los trabajadores de mi sucursal con su especialidad, disponibilidad y carga para elegir al responsable.

**Criterios:** Solo trabajadores activos de su sucursal; filtros por especialidad, disponibilidad y carga; detalle con tareas activas; al seleccionar revalida la disponibilidad; consultar no cambia nada.

La lista muestra solo los trabajadores activos de la sucursal, con especialidad, disponibilidad para la fecha y número de tareas activas. Se filtra por especialidad, por solo disponibles y por carga máxima; sin resultados avisa (extensión 3.a). El detalle muestra sus tareas activas. Al elegir a un trabajador desde el registro, el sistema vuelve a revisar que siga disponible (extensiones 5.a y 9.a). Consultar no modifica la carga ni asigna nada. El Supervisor de otra sucursal y el Jardinero no tienen acceso.

- Pantalla: `src/modules/friends/Tareas.jsx` → `VisualizarTrabajadores()`. Se abre desde Registrar tarea («Paso 3») y desde la pestaña Trabajadores.
- Datos: `repoFriends.js` → `listarTrabajadores()`, `detalleTrabajador()`, `verificarTrabajador()`. Con la base: función SQL `friends_trabajadores` (`rc2_26_friends.sql`).
- Pruebas: «UC4.5 lista solo trabajadores activos de la sucursal…», «UC4.5 filtros por especialidad, disponibilidad y carga…», «UC4.5 permisos…» y «UC4.5 detalle muestra tareas activas y consultar no modifica la carga ni asigna».
- [Commit 5166859](https://github.com/hugodelrealmadrid/proyecto-vivero/commit/5166859cb7e224d974357bb86f5f4f5099bc6dfb) · [PR #3](https://github.com/hugodelrealmadrid/proyecto-vivero/pull/3).
- Estado: **Terminada**. Probada con vivero-db con las cuentas de Supervisor y Administrador.

## HU-6.4a · Modificar paquete con vista previa

Épica EP-02 · prioridad Debe · 5 puntos

**Historia:** Como Diseñador quiero modificar los elementos y la fecha de un paquete y ver el nuevo costo y precio para ajustarlo al cliente.

**Criterios:** Vista previa en vivo; alerta si el costo sube más de 10 %; materiales insuficientes avisa; cancelar no cambia nada; control de versión.

El formulario permite cambiar nombre, especificaciones, precio, fecha de entrega y elementos (plantas, materiales y servicios). Mientras se edita, la vista previa recalcula el costo referencial y sugiere un precio que conserva el margen. Si el costo sube más de 10 %, aparece una alerta y hay que confirmarla (extensión 6.a). Si falta material, avisa y no guarda (extensión 7.a). Cancelar no cambia nada. Cada paquete tiene una versión: si otro usuario lo cambió mientras se editaba, el guardado se rechaza.

- Pantalla: `src/modules/friends/Paquetes.jsx` → `ModificarPaquete()`.
- Reglas: `reglas.js` → `costoReferencial()`, `variacionCosto()`, `precioSugerido()`, `validarCambiosPaquete()` y `LIMITE_AUMENTO` (10 %).
- Datos: `repoFriends.js` → `previsualizarCambios()` y `modificarPaquete()`. Con la base: función SQL `friends_modificar_paquete` (`rc2_26_friends.sql`).
- Pruebas: «UC6.4 validaciones del formulario», «UC6.4 permisos: solo Diseñador o Administrador», «UC6.4 Disponible (2.a): recalcula costo y precio, sin reservas ni cotización», «UC6.4 alerta de aumento mayor al 10 % (6.a) exige confirmar» y «UC6.4 materiales insuficientes (7.a) y cambios concurrentes no aplican nada».
- [Commit 5166859](https://github.com/hugodelrealmadrid/proyecto-vivero/commit/5166859cb7e224d974357bb86f5f4f5099bc6dfb) · [PR #3](https://github.com/hugodelrealmadrid/proyecto-vivero/pull/3).
- Estado: **Terminada**. Probada con vivero-db con la cuenta de Diseñador.

## HU-6.4b · Ajuste de reservas y nueva cotización al modificar un paquete asignado

Épica EP-03 · prioridad Debe · 5 puntos

**Historia:** Como Diseñador quiero que al modificar un paquete asignado se ajusten las reservas y se envíe una nueva cotización al Cliente.

**Criterios:** Libera lo quitado sin tocar lo consumido; reserva lo nuevo; genera cotización v2 pendiente de aprobación; en ejecución exige motivo y deja auditoría; todo o nada.

Si el paquete ya está asignado a un cliente, al guardar se libera lo que se quitó sin tocar lo ya consumido y se reserva lo nuevo. Además se genera la siguiente cotización (COT-0005-v2…) y se avisa al Cliente, que solo ve el precio de venta y nunca el costo. Si el paquete está en ejecución, hay que escribir el motivo y queda en la auditoría (extensión 3.a). Todo se guarda en una sola operación: si algo falla, el paquete y sus reservas quedan como estaban.

- Datos: `repoFriends.js` → `modificarPaquete()` (bloques «Pasos 9 y 10», «Paso 11» y «Pasos 12 y 13»). Código de cotización: `reglas.js` → `codigoCotizacion()`.
- Pantalla: `Paquetes.jsx` → `ModificarPaquete()` (tabla de reservas en la vista previa) y `DetallePaquete()`.
- Pruebas: «UC6.4 asignado: libera lo quitado, reserva lo nuevo, nueva cotización y aviso al cliente», «UC6.4 en ejecución (3.a): exige motivo, conserva lo consumido y deja auditoría» y «UC6.4 atomicidad: si falla el guardado el paquete y sus reservas quedan como estaban».
- [Commit 5166859](https://github.com/hugodelrealmadrid/proyecto-vivero/commit/5166859cb7e224d974357bb86f5f4f5099bc6dfb) · [PR #3](https://github.com/hugodelrealmadrid/proyecto-vivero/pull/3) · código de cotización y consumido en el detalle: [commit 4b77a9d](https://github.com/hugodelrealmadrid/proyecto-vivero/commit/4b77a9d5af5e972eebdf0a73b323e2e7b692b508), [PR #14](https://github.com/hugodelrealmadrid/proyecto-vivero/pull/14).
- Estado: **Terminada**.

## HU-BD · Conectar módulos 4 y 6 a Supabase (trabajo de equipo)

Escribí el SQL de conexión con las funciones `friends_*` y el repositorio `supabaseFriends.js`, que se activa con `VITE_FRIENDS_SUPABASE=1`. Di acceso al Diseñador y al Jardinero y probé con las cuentas reales de Administrador, Supervisor, Diseñador y Jardinero. Agregué el consumo de materiales al completar una tarea y las imágenes de paquetes en Storage. Uní con main el trabajo de José en Supabase y corregí los errores encontrados en las pruebas.

- SQL: `supabase/borradores/rc2_26_friends.sql` ([commit d686c56](https://github.com/hugodelrealmadrid/proyecto-vivero/commit/d686c56e7b6854db399873cf67b4832cb4398734)), `rc2_27_friends_consumo_e_imagenes.sql` y `rc2_29_friends_solo_clientes.sql`.
- Código: `src/modules/friends/supabaseFriends.js`. Pruebas en `tests/friends-supabase.test.js`.
- PR: [#10](https://github.com/hugodelrealmadrid/proyecto-vivero/pull/10) (conexión, consumo e imágenes), [#11](https://github.com/hugodelrealmadrid/proyecto-vivero/pull/11) (unión con el trabajo de José), [#12](https://github.com/hugodelrealmadrid/proyecto-vivero/pull/12) (motivo en la bitácora de cancelaciones), [#14](https://github.com/hugodelrealmadrid/proyecto-vivero/pull/14) (código de cotización) y [#15](https://github.com/hugodelrealmadrid/proyecto-vivero/pull/15) (lista de clientes sin cuentas del personal y texto «Sin trabajador»).
- Estado: **Terminada**. Los 11 casos de uso funcionan con vivero-db; `npm test` aprueba las 166 pruebas del proyecto y el build compila.
