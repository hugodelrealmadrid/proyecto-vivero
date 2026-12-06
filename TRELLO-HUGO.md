# Evidencias de Hugo David García Salazar · FRIENDS

El tablero [FRIENDS](https://trello.com/b/SFcQySt1) respondió con un error de autorización. Los textos están listos para copiar en las tarjetas existentes de Hugo según su título. Si cancelación y eliminación comparten tarjeta, se pueden publicar ambos comentarios en la misma tarjeta.

## UC4.4 · Cancelar tarea

Implementé la cancelación para Administración y Supervisión de la sucursal. El modal muestra la tarea, el trabajador, el estado y el efecto sobre los materiales. La operación exige motivo, confirmación y versión. Deja la tarea en Cancelada, conserva su historial y la bitácora, libera solo el saldo propio sin consumir y devuelve el saldo compartido dentro de su paquete. Los avisos fallidos quedan pendientes de reenvío.

- Código en `TareasHugo.jsx` (`ModalTareaHugo`), `operacionesHugo.js` (`cancelarTarea()`, `accionesRetiroTarea()`) y `reglasHugo.js` (`motivoNoRetirarTarea()`).
- [Commit de implementación bdf6246](https://github.com/hugodelrealmadrid/proyecto-vivero/commit/bdf62464aba74f090f8fd0feafd41f72db8c95a2) · [PR #6 en borrador](https://github.com/hugodelrealmadrid/proyecto-vivero/pull/6).
- `npm test` aprobó 148 pruebas, 40 nuevas. Verifiqué en Edge la cancelación como Supervisora, el cierre del modal, el cambio de estado, el historial y la bitácora. Las pruebas automatizadas cubren permisos, versión, reservas compartidas, avisos fallidos y reversión al fallar la escritura.
- Capturas listas para adjuntar desde `.data/friends-hugo-evidencias/uc44-cancelacion.png` y `.data/friends-hugo-evidencias/uc44-bitacora.png`.
- Funcional con datos de prueba. El envío real de avisos y la integración con base de datos están pendientes. D-05 sigue abierta para reportes.

## UC4.4 · Eliminar tarea

Implementé la eliminación definitiva de tareas pendientes que jamás se iniciaron. Se revisan el historial, las fechas y el consumo. La confirmación indica el alcance, se libera el saldo propio y la bitácora conserva una copia de la tarea y su historial. Los reintentos con la misma clave conservan la operación original.

- Código en `TareasHugo.jsx` (`ModalTareaHugo`, `BitacoraRetiroTareas`), `operacionesHugo.js` (`eliminarTarea()`) y `reglasHugo.js` (`motivoNoRetirarTarea()`).
- [Commit de implementación bdf6246](https://github.com/hugodelrealmadrid/proyecto-vivero/commit/bdf62464aba74f090f8fd0feafd41f72db8c95a2) · [PR #6 en borrador](https://github.com/hugodelrealmadrid/proyecto-vivero/pull/6).
- `npm test` aprobó 148 pruebas, 40 nuevas. En Edge eliminé una tarea nunca iniciada, verifiqué su entrada de bitácora y comprobé la restricción para tareas iniciadas y reabiertas. Las pruebas cubren la restauración al fallar el guardado y el rechazo por versión o por sucursal.
- Captura lista para adjuntar desde `.data/friends-hugo-evidencias/uc44-bitacora.png`.
- Funcional con datos de prueba. La trazabilidad y el control de cambios siguen en el almacenamiento local del navegador.

## UC6.3 · Consultar catálogo de paquetes

Implementé el catálogo de paquetes disponibles con fotos, precio de venta, búsqueda por nombre o descripción y filtros combinados. El detalle muestra plantas, materiales, servicios y cantidades. El Cliente recibe los campos permitidos por la proyección del catálogo y las operaciones administrativas verifican el perfil antes de devolver costos.

- Código en `CatalogoPaquetes.jsx` (`CatalogoPaquetes`, `DetalleCatalogo`), `operacionesHugo.js` (`consultarCatalogoPaquetes()`, `detalleCatalogoPaquete()`) y `reglasHugo.js` (`filtrarCatalogo()`, `perteneceAlCatalogo()`).
- [Commit de implementación bdf6246](https://github.com/hugodelrealmadrid/proyecto-vivero/commit/bdf62464aba74f090f8fd0feafd41f72db8c95a2) · [PR #6 en borrador](https://github.com/hugodelrealmadrid/proyecto-vivero/pull/6).
- `npm test` aprobó 148 pruebas, 40 nuevas, y el build compiló. En Edge comprobé filtros, limpieza, imágenes, detalle, pérdida de disponibilidad con dos pestañas y el portal del Cliente a 390 px.
- Capturas listas para adjuntar desde `.data/friends-hugo-evidencias/uc63-catalogo.png` y `.data/friends-hugo-evidencias/uc63-cliente-movil.png`.
- Funcional con datos de prueba. El aislamiento de costos en producción requiere autorización del servidor y separar los datos internos del almacenamiento del Cliente.
