/* Pruebas de la parte de Mayerli Quinteros Silva (Grupo Friends):
 * UC4.1 Registrar Tarea, UC4.5 Visualizar Trabajador y UC6.4 Modificar Paquete. */
import test from "node:test";
import assert from "node:assert/strict";
import { createFriendsRepo } from "../src/modules/friends/repoFriends.js";
import { dia } from "../src/modules/friends/datosPrueba.js";
import { elegirAutomatico, validarCambiosPaquete, validarTarea } from "../src/modules/friends/reglas.js";

const nuevo = (opciones = {}) => createFriendsRepo(null, opciones); // solo memoria
const SUPERVISORA_CENTRAL = 2;
const SUPERVISOR_QUILLACOLLO = 3;
const DISENADORA = 4;
const JARDINERO = 5;

const tarea = (extra = {}) => ({
  clave: `prueba-${Math.random()}`,
  sucursal_id: 1,
  tipo_trabajo: "Poda",
  descripcion: "Poda de rosales",
  ubicacion: "Vivero Central, patio 1",
  fecha_programada: dia(4),
  prioridad: "MEDIA",
  materiales: [],
  modo_asignacion: "AUTOMATICA",
  ...extra,
});

/* ------------------------------ UC4.5 ------------------------------ */

test("UC4.5 lista solo trabajadores activos de la sucursal con especialidad, disponibilidad y carga", async () => {
  const repo = nuevo();
  const lista = await repo.listarTrabajadores({ sucursal_id: 1, fecha_programada: dia(3) });
  assert.ok(lista.every((t) => t.sucursal_id === 1));
  assert.ok(!lista.some((t) => t.nombre === "Diego Arce Villca")); // inactivo
  const pedro = lista.find((t) => t.nombre === "Pedro Quispe Choque");
  assert.equal(pedro.carga, 2);
  assert.equal(pedro.disponible_fecha, false); // ya tiene 2 tareas ese día
  assert.match(pedro.motivo_no_disponible, /2 tareas/);
  assert.equal(lista.find((t) => t.nombre === "Marco Antezana Soria").disponible_fecha, false); // licencia
});

test("UC4.5 filtros por especialidad, disponibilidad y carga; sin resultados devuelve lista vacía (3.a)", async () => {
  const repo = nuevo();
  const poda = await repo.listarTrabajadores({ sucursal_id: 1, fecha_programada: dia(3), especialidad: "Poda y mantenimiento" });
  assert.deepEqual(poda.map((t) => t.nombre).sort(), ["Pedro Quispe Choque", "Sofía Céspedes Rojas"]);
  const disponibles = await repo.listarTrabajadores({ sucursal_id: 1, fecha_programada: dia(3), especialidad: "Poda y mantenimiento", soloDisponibles: true });
  assert.deepEqual(disponibles.map((t) => t.nombre), ["Sofía Céspedes Rojas"]);
  const sinCarga = await repo.listarTrabajadores({ sucursal_id: 1, cargaMaxima: 0 });
  assert.ok(sinCarga.every((t) => t.carga === 0));
  assert.deepEqual(await repo.listarTrabajadores({ sucursal_id: 1, especialidad: "Inexistente" }), []);
});

test("UC4.5 permisos: el supervisor de otra sucursal y el jardinero no ven trabajadores", async () => {
  const repo = nuevo();
  repo.usarPerfil(SUPERVISOR_QUILLACOLLO);
  await assert.rejects(repo.listarTrabajadores({ sucursal_id: 1 }), /Supervisor de la sucursal/);
  assert.ok((await repo.listarTrabajadores({})).every((t) => t.sucursal_id === 2));
  repo.usarPerfil(JARDINERO);
  await assert.rejects(repo.listarTrabajadores({ sucursal_id: 1 }), /Supervisor/);
});

test("UC4.5 detalle muestra tareas activas y consultar no modifica la carga ni asigna", async () => {
  const repo = nuevo();
  const antes = JSON.stringify(repo._db());
  const detalle = await repo.detalleTrabajador(1, dia(3));
  assert.equal(detalle.tareas.length, 2);
  await repo.verificarTrabajador(4, 1, dia(3));
  assert.equal(JSON.stringify(repo._db()), antes);
  await assert.rejects(repo.verificarTrabajador(1, 1, dia(3)), /ya no puede seleccionarse/); // 5.a / 9.a
});

/* ------------------------------ UC4.1 ------------------------------ */

test("UC4.1 validaciones: campos obligatorios y fecha pasada (4.a)", async () => {
  const errores = validarTarea({ materiales: [] });
  assert.deepEqual(Object.keys(errores), ["tipo_trabajo", "descripcion", "ubicacion", "fecha_programada", "prioridad"]);
  assert.match(validarTarea(tarea({ fecha_programada: dia(-1) })).fecha_programada, /anterior a hoy/);
  const repo = nuevo();
  await assert.rejects(repo.registrarTarea(tarea({ descripcion: "" })), /descripción es obligatoria/);
  assert.equal(repo._db().tareas.length, 6);
});

test("UC4.1 manual: guarda Pendiente con el trabajador, historial y notificación", async () => {
  const repo = nuevo();
  const t = await repo.registrarTarea(tarea({ modo_asignacion: "MANUAL", trabajador_id: 4 }));
  assert.equal(t.estado, "PENDIENTE");
  assert.equal(t.trabajador, "Sofía Céspedes Rojas");
  assert.match(t.codigo, /^TAR-\d{5}$/);
  assert.equal(t.creada_por, "Lucía Fernández Vega");
  assert.equal(t.notificacion, "ENVIADA");
  assert.equal(repo._db().historial_tareas.at(-1).estado_nuevo, "PENDIENTE");
  const aviso = (await repo.listarNotificaciones())[0];
  assert.equal(aviso.destinatario, "Sofía Céspedes Rojas");
});

test("UC4.1 manual: rechaza trabajador no disponible, de otra especialidad o de otra sucursal", async () => {
  const repo = nuevo();
  await assert.rejects(repo.registrarTarea(tarea({ modo_asignacion: "MANUAL", trabajador_id: 1, fecha_programada: dia(3) })), /ya no está disponible/);
  await assert.rejects(repo.registrarTarea(tarea({ modo_asignacion: "MANUAL", trabajador_id: 2 })), /especialidad/);
  await assert.rejects(repo.registrarTarea(tarea({ modo_asignacion: "MANUAL", trabajador_id: 8 })), /activo de la sucursal/);
});

test("UC4.1 automática: elige menor carga y desempata por nombre (D-01)", async () => {
  const repo = nuevo();
  // dia(3): Pedro está lleno, queda Sofía.
  const a = await repo.registrarTarea(tarea({ fecha_programada: dia(3) }));
  assert.equal(a.trabajador, "Sofía Céspedes Rojas");
  const empate = elegirAutomatico(
    [
      { nombre: "Zoe", especialidad: "Riego", carga: 1, disponible_fecha: true },
      { nombre: "Ana", especialidad: "Riego", carga: 1, disponible_fecha: true },
      { nombre: "Beto", especialidad: "Riego", carga: 0, disponible_fecha: false },
    ],
    "Riego",
  );
  assert.equal(empate.nombre, "Ana");
});

test("UC4.1 sin trabajador disponible (4.b): avisa y permite registrar como Pendiente de asignación", async () => {
  const repo = nuevo();
  await assert.rejects(repo.registrarTarea(tarea({ tipo_trabajo: "Trasplante" })), (e) => e.campo === "sin_trabajador");
  const t = await repo.registrarTarea(tarea({ tipo_trabajo: "Trasplante", modo_asignacion: "SIN_TRABAJADOR" }));
  assert.equal(t.estado, "PENDIENTE_ASIGNACION");
  assert.equal(t.trabajador_id, null);
  assert.equal(t.notificacion, null); // se omite el paso 9
});

test("UC4.1 reserva materiales y rechaza inventario insuficiente sin guardar a medias (5.a)", async () => {
  const repo = nuevo();
  const antes = repo.disponible(1, 4);
  await repo.registrarTarea(tarea({ materiales: [{ material_id: 4, cantidad: 5 }] }));
  assert.equal(repo.disponible(1, 4), antes - 5);
  const tareas = repo._db().tareas.length;
  await assert.rejects(
    repo.registrarTarea(tarea({ materiales: [{ material_id: 4, cantidad: 2 }, { material_id: 2, cantidad: 50 }] })),
    /Inventario insuficiente\. Insecticida orgánico: faltan/,
  );
  assert.equal(repo._db().tareas.length, tareas);
  assert.equal(repo.disponible(1, 4), antes - 5);
});

test("UC4.1 tarea de un paquete usa su reserva y solo reserva lo adicional (T-03)", async () => {
  const repo = nuevo();
  repo.usarPerfil(SUPERVISOR_QUILLACOLLO);
  // Paquete 5 reservó 12 macetas; la tarea 6 ya tomó 8 → quedan 4 en la reserva del paquete.
  const reservasAntes = repo._db().reservas.length;
  const t = await repo.registrarTarea(
    tarea({ sucursal_id: 2, tipo_trabajo: "Decoración de evento", paquete_id: 5, fecha_programada: dia(2), materiales: [{ material_id: 3, cantidad: 6 }] }),
  );
  assert.equal(t.trabajador, "Ana Torrico Lima");
  assert.deepEqual(t.reservas, [{ material: "Maceta de barro N.° 5", desde_paquete: 4, reservado_nuevo: 2 }]);
  assert.equal(repo._db().reservas.length, reservasAntes + 1);
  // Con la reserva del paquete agotada, la siguiente tarea reserva todo aparte.
  const t2 = await repo.registrarTarea(
    tarea({ sucursal_id: 2, tipo_trabajo: "Decoración de evento", paquete_id: 5, fecha_programada: dia(4), materiales: [{ material_id: 3, cantidad: 1 }] }),
  );
  assert.equal(t2.reservas[0].desde_paquete, 0);
});

test("UC4.1 reintento con la misma clave no duplica la tarea ni las reservas (T-05)", async () => {
  const repo = nuevo();
  const datos = tarea({ clave: "formulario-123", materiales: [{ material_id: 1, cantidad: 2 }] });
  const a = await repo.registrarTarea(datos);
  const reservas = repo._db().reservas.length;
  const b = await repo.registrarTarea(datos);
  assert.equal(b.id, a.id);
  assert.equal(b.repetida, true);
  assert.equal(repo._db().reservas.length, reservas);
});

test("UC4.1 atomicidad: si falla el guardado no queda ni la tarea ni la reserva (*.a)", async () => {
  const repo = nuevo({ fallarAntesDeGuardar: true });
  const reservas = repo._db().reservas.length;
  await assert.rejects(repo.registrarTarea(tarea({ materiales: [{ material_id: 1, cantidad: 2 }] })), /conexión/);
  assert.equal(repo._db().tareas.length, 6);
  assert.equal(repo._db().reservas.length, reservas);
});

test("UC4.1 si la notificación falla la tarea se guarda y el aviso queda pendiente de reenvío", async () => {
  const repo = nuevo({ fallarNotificaciones: true });
  const t = await repo.registrarTarea(tarea());
  assert.equal(t.notificacion, "PENDIENTE");
  assert.ok(repo._db().tareas.some((x) => x.id === t.id));
});

test("UC4.1 permisos: el jardinero y el supervisor de otra sucursal no registran", async () => {
  const repo = nuevo();
  repo.usarPerfil(JARDINERO);
  await assert.rejects(repo.registrarTarea(tarea()), /Solo el Supervisor/);
  repo.usarPerfil(SUPERVISOR_QUILLACOLLO);
  await assert.rejects(repo.registrarTarea(tarea({ sucursal_id: 1 })), /Solo el Supervisor/);
});

/* ------------------------------ UC6.4 ------------------------------ */

const cambios = (p, extra = {}) => ({
  nombre: p.nombre,
  especificaciones: p.especificaciones,
  precio: String(p.precio),
  fecha_entrega: p.fecha_entrega ?? undefined,
  elementos: p.elementos.map(({ tipo, ref_id, cantidad }) => ({ tipo, ref_id, cantidad })),
  ...extra,
});

test("UC6.4 validaciones del formulario", () => {
  const errores = validarCambiosPaquete({ nombre: "", precio: "0", elementos: [] }, { enEjecucion: true });
  assert.deepEqual(Object.keys(errores).sort(), ["elementos", "motivo", "nombre", "precio"]);
  assert.match(validarCambiosPaquete({ nombre: "X", precio: "10.555", elementos: [{ tipo: "PLANTA", ref_id: 1, cantidad: 1 }] }).precio, /dos decimales/);
});

test("UC6.4 permisos: solo Diseñador o Administrador", async () => {
  const repo = nuevo();
  await assert.rejects(repo.listarPaquetes(), /Diseñador/);
  repo.usarPerfil(DISENADORA);
  assert.equal((await repo.listarPaquetes()).length, 5);
});

test("UC6.4 Disponible (2.a): recalcula costo y precio, sin reservas ni cotización", async () => {
  const repo = nuevo();
  repo.usarPerfil(DISENADORA);
  const p = await repo.detallePaquete(2);
  const reservas = repo._db().reservas.length;
  const datos = cambios(p, { elementos: [...cambios(p).elementos.map((e) => (e.ref_id === 4 && e.tipo === "PLANTA" ? { ...e, cantidad: 32 } : e))] });
  const vista = await repo.previsualizarCambios(2, datos);
  assert.equal(vista.costo_nuevo, vista.costo_anterior + 20);
  assert.equal(vista.reservas.length, 0);
  const r = await repo.modificarPaquete(2, { ...datos, precio: String(vista.precio_sugerido) }, { version: p.version });
  assert.equal(r.cotizacion, null);
  assert.equal(r.notificacion, null);
  assert.equal(repo._db().reservas.length, reservas);
  assert.equal(r.paquete.version, 2);
  assert.equal((await repo.bitacora()).at(-1).accion, "UPDATE");
});

test("UC6.4 alerta de aumento mayor al 10 % (6.a) exige confirmar", async () => {
  const repo = nuevo();
  repo.usarPerfil(DISENADORA);
  const p = await repo.detallePaquete(2);
  const datos = cambios(p, { elementos: [...cambios(p).elementos, { tipo: "PLANTA", ref_id: 5, cantidad: 2 }] });
  await assert.rejects(repo.modificarPaquete(2, datos, { version: p.version }), (e) => e.campo === "aumento" && e.datos.variacion > 0.1);
  const r = await repo.modificarPaquete(2, datos, { version: p.version, confirmaAumento: true });
  assert.equal(r.paquete.elementos.length, 4);
});

test("UC6.4 asignado: libera lo quitado, reserva lo nuevo, nueva cotización y aviso al cliente", async () => {
  const repo = nuevo();
  repo.usarPerfil(DISENADORA);
  const p = await repo.detallePaquete(3); // Cotizado: 8 guirnaldas y 20 macetas reservadas
  const libresAntes = repo.disponible(1, 3);
  const elementos = cambios(p).elementos
    .filter((e) => !(e.tipo === "MATERIAL" && e.ref_id === 3)) // quita las macetas
    .map((e) => (e.tipo === "MATERIAL" && e.ref_id === 6 ? { ...e, cantidad: 10 } : e)); // 8 → 10 guirnaldas
  elementos.push({ tipo: "MATERIAL", ref_id: 7, cantidad: 4 }); // agrega cinta
  const r = await repo.modificarPaquete(3, cambios(p, { elementos }), { version: p.version, confirmaAumento: true });
  assert.equal(repo.disponible(1, 3), libresAntes + 20); // macetas liberadas
  const reservas = repo._db().reservas.filter((x) => x.paquete_id === 3 && x.estado === "ACTIVA");
  assert.equal(reservas.filter((x) => x.material_id === 6).reduce((t, x) => t + x.cantidad, 0), 10);
  assert.equal(reservas.filter((x) => x.material_id === 7).reduce((t, x) => t + x.cantidad, 0), 4);
  assert.equal(r.cotizacion.codigo, "COT-0003-v2");
  assert.equal(r.cotizacion.estado, "ENVIADA");
  assert.equal(r.notificacion, "ENVIADA");
  const aviso = (await repo.listarNotificaciones())[0];
  assert.equal(aviso.destinatario, "Carla Méndez Ortiz");
  assert.ok(!/costo/i.test(aviso.mensaje)); // el cliente no ve el costo referencial
});

test("UC6.4 en ejecución (3.a): exige motivo, conserva lo consumido y deja auditoría", async () => {
  const repo = nuevo();
  repo.usarPerfil(DISENADORA);
  const p = await repo.detallePaquete(5); // Tierra: 6 reservadas, 4 consumidas
  const sinTierraExtra = cambios(p).elementos.map((e) => (e.tipo === "MATERIAL" && e.ref_id === 1 ? { ...e, cantidad: 3 } : e));
  await assert.rejects(repo.modificarPaquete(5, cambios(p, { elementos: sinTierraExtra }), { version: p.version }), /motivo/);
  await assert.rejects(
    repo.modificarPaquete(5, cambios(p, { elementos: sinTierraExtra, motivo: "El cliente pidió menos tierra" }), { version: p.version }),
    /ya consumido/,
  );
  const cinco = cambios(p).elementos.map((e) => (e.tipo === "MATERIAL" && e.ref_id === 1 ? { ...e, cantidad: 5 } : e));
  const r = await repo.modificarPaquete(5, cambios(p, { elementos: cinco, motivo: "El cliente pidió menos tierra" }), { version: p.version });
  const tierra = repo._db().reservas.find((x) => x.id === 105);
  assert.equal(tierra.cantidad, 5);
  assert.equal(tierra.consumida, 4);
  assert.equal(r.cotizacion.estado, "PENDIENTE_APROBACION");
  const auditoria = (await repo.bitacora()).at(-1);
  assert.equal(auditoria.cambios.durante_ejecucion, true);
  assert.equal(auditoria.cambios.motivo, "El cliente pidió menos tierra");
});

test("UC6.4 materiales insuficientes (7.a) y cambios concurrentes no aplican nada", async () => {
  const repo = nuevo();
  repo.usarPerfil(DISENADORA);
  const p = await repo.detallePaquete(4);
  const copiaAntes = JSON.stringify(repo._db());
  const muchas = cambios(p).elementos.map((e) => (e.tipo === "MATERIAL" && e.ref_id === 6 ? { ...e, cantidad: 100 } : e));
  await assert.rejects(repo.modificarPaquete(4, cambios(p, { elementos: muchas }), { version: p.version, confirmaAumento: true }), /Materiales insuficientes/);
  await assert.rejects(repo.modificarPaquete(4, cambios(p), { version: p.version - 1 }), /Otro usuario/);
  assert.equal(JSON.stringify(repo._db()), copiaAntes);
});

test("UC6.4 atomicidad: si falla el guardado el paquete y sus reservas quedan como estaban", async () => {
  const repo = nuevo({ fallarAntesDeGuardar: true });
  repo.usarPerfil(DISENADORA);
  const p = await repo.detallePaquete(3);
  const copiaAntes = JSON.stringify(repo._db());
  const elementos = cambios(p).elementos.filter((e) => !(e.tipo === "MATERIAL" && e.ref_id === 3));
  await assert.rejects(repo.modificarPaquete(3, cambios(p, { elementos }), { version: p.version, confirmaAumento: true }), /conexión/);
  assert.equal(JSON.stringify(repo._db()), copiaAntes);
});
