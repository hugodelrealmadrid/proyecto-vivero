/* Pruebas de la parte de Maya Juana Mercado Ontiveros (Grupo Friends):
 * UC4.2 Consultar Estado de Tarea, UC6.1 Crear Paquete (definir precio) y UC6.5 Eliminar Paquete. */
import test from "node:test";
import assert from "node:assert/strict";
import { createFriendsRepo } from "../src/modules/friends/repoFriends.js";
import { dia } from "../src/modules/friends/datosPrueba.js";
import { filtrarTareas, motivoNoEliminar, paqueteDuplicado, validarNuevoPaquete } from "../src/modules/friends/reglas.js";

const nuevo = (opciones = {}) => createFriendsRepo(null, opciones); // solo memoria
const ADMIN = 1;
const SUPERVISORA_CENTRAL = 2;
const SUPERVISOR_QUILLACOLLO = 3;
const DISENADORA = 4;
const JARDINERO = 5; // Pedro Quispe Choque (trabajador 1)

const IMAGEN = { nombre: "arco.png", datos: "data:image/png;base64,iVBORw0KGgo=" };
const paqueteNuevo = (extra = {}) => ({
  nombre: "Baby Shower Pastel",
  tipo_evento: "Baby shower",
  estilo: "Pastel",
  descripcion: "Centros de mesa con suculentas y lavanda en macetas de barro.",
  imagenes: [IMAGEN],
  elementos: [
    { tipo: "PLANTA", ref_id: "4", cantidad: "20" }, // suculenta 10 → 200
    { tipo: "PLANTA", ref_id: "2", cantidad: "10" }, // lavanda 18 → 180
    { tipo: "MATERIAL", ref_id: "3", cantidad: "20" }, // maceta 12 → 240
    { tipo: "SERVICIO", ref_id: "2", cantidad: "1" }, // transporte 120
  ],
  precio: "1200",
  ...extra,
});
const COSTO_NUEVO = 740;

/* ------------------------------ UC4.2 ------------------------------ */

test("UC4.2 el Supervisor ve solo las tareas de su sucursal y el Administrador todas", async () => {
  const repo = nuevo();
  repo.usarPerfil(SUPERVISORA_CENTRAL);
  const central = await repo.consultarTareas();
  assert.equal(central.length, 5);
  assert.ok(central.every((t) => t.sucursal_id === 1));
  repo.usarPerfil(SUPERVISOR_QUILLACOLLO);
  assert.deepEqual((await repo.consultarTareas()).map((t) => t.codigo), ["TAR-00006"]);
  repo.usarPerfil(ADMIN);
  assert.equal((await repo.consultarTareas()).length, 6);
});

test("UC4.2 el Trabajador solo consulta las tareas que tiene asignadas (RNF)", async () => {
  const repo = nuevo();
  repo.usarPerfil(JARDINERO);
  const mias = await repo.consultarTareas();
  assert.deepEqual(mias.map((t) => t.id).sort(), [1, 2]);
  assert.deepEqual((await repo.opcionesConsulta()).trabajadores, []); // no filtra por otros trabajadores
  await assert.rejects(repo.detalleTarea(3), /solo consulta sus tareas/);
});

test("UC4.2 filtros por estado, fecha y trabajador; sin coincidencias devuelve lista vacía (2.a)", async () => {
  const repo = nuevo();
  repo.usarPerfil(SUPERVISORA_CENTRAL);
  assert.deepEqual((await repo.consultarTareas({ estado: "EN_TRABAJO" })).map((t) => t.id), [2]);
  assert.deepEqual((await repo.consultarTareas({ fecha_programada: dia(3) })).map((t) => t.id).sort(), [1, 2]);
  assert.deepEqual((await repo.consultarTareas({ trabajador_id: "1", estado: "PENDIENTE" })).map((t) => t.id), [1]);
  assert.deepEqual(await repo.consultarTareas({ estado: "CANCELADA" }), []);
  const opciones = await repo.opcionesConsulta();
  assert.ok(opciones.trabajadores.some((t) => t.nombre === "Pedro Quispe Choque"));
  assert.ok(!opciones.trabajadores.some((t) => t.nombre === "Ana Torrico Lima")); // es de Quillacollo
});

test("UC4.2 filtro de tareas sin trabajador (Pendiente de asignación)", () => {
  const tareas = [{ id: 1, trabajador_id: null, estado: "PENDIENTE_ASIGNACION" }, { id: 2, trabajador_id: 4, estado: "PENDIENTE" }];
  assert.deepEqual(filtrarTareas(tareas, { trabajador_id: "SIN" }).map((t) => t.id), [1]);
  assert.deepEqual(filtrarTareas(tareas, { trabajador_id: "4" }).map((t) => t.id), [2]);
  assert.equal(filtrarTareas(tareas, {}).length, 2);
});

test("UC4.2 detalle: datos, materiales, estado actual e historial con fecha, hora y usuario", async () => {
  const repo = nuevo();
  repo.usarPerfil(SUPERVISORA_CENTRAL);
  const registrada = await repo.registrarTarea({
    clave: "maya-1", sucursal_id: 1, tipo_trabajo: "Riego", descripcion: "Riego del jardín de entrada",
    ubicacion: "Vivero Central, entrada", fecha_programada: dia(4), prioridad: "ALTA",
    materiales: [{ material_id: 4, cantidad: 2 }], modo_asignacion: "MANUAL", trabajador_id: 2,
  });
  const t = await repo.detalleTarea(registrada.id);
  assert.equal(t.tipo_trabajo, "Riego");
  assert.equal(t.trabajador, "Rosa Mamani Flores");
  assert.equal(t.estado_actual, "PENDIENTE");
  assert.equal(t.materiales[0].material, "Abono compost (bolsa 10 kg)");
  assert.equal(t.historial.length, 1);
  assert.equal(t.historial[0].estado_nuevo, "PENDIENTE");
  assert.equal(t.historial[0].usuario, "Lucía Fernández Vega");
  assert.ok(!Number.isNaN(Date.parse(t.historial[0].fecha)));
  // Las tareas de los datos de prueba muestran su estado de partida.
  const semilla = await repo.detalleTarea(2);
  assert.equal(semilla.historial[0].estado_nuevo, "EN_TRABAJO");
  assert.equal(semilla.historial[0].sintetico, true);
});

test("UC4.2 el estado mostrado coincide con el último cambio registrado (RNF)", async () => {
  const repo = nuevo();
  repo.usarPerfil(SUPERVISORA_CENTRAL);
  const db = repo._db();
  const t = db.tareas.find((x) => x.id === 1);
  t.estado = "EN_TRABAJO"; // como lo haría UC4.3
  db.historial_tareas.push({ id: 9001, tarea_id: 1, estado_anterior: "PENDIENTE", estado_nuevo: "EN_TRABAJO", usuario: "Pedro Quispe Choque", fecha: new Date().toISOString(), motivo: "Inicio" });
  const detalle = await repo.detalleTarea(1);
  assert.equal(detalle.estado_actual, "EN_TRABAJO");
  assert.equal(detalle.historial.at(-1).estado_nuevo, detalle.estado_actual);
});

test("UC4.2 tarea eliminada por otro usuario (3.a) y consultar no modifica nada (*.a)", async () => {
  const repo = nuevo();
  repo.usarPerfil(SUPERVISORA_CENTRAL);
  const antes = JSON.stringify(repo._db());
  await repo.consultarTareas({ estado: "PENDIENTE" });
  await repo.detalleTarea(1);
  assert.equal(JSON.stringify(repo._db()), antes);
  repo._db().tareas = repo._db().tareas.filter((t) => t.id !== 5);
  await assert.rejects(repo.detalleTarea(5), (e) => e.campo === "no_existe" && /ya no está disponible/.test(e.message));
});

/* ------------------------------ UC6.1 ------------------------------ */

test("UC6.1 validaciones: obligatorios (9.a) y precio inválido (9.b)", () => {
  const vacio = validarNuevoPaquete({ elementos: [], imagenes: [] });
  assert.deepEqual(Object.keys(vacio), ["nombre", "tipo_evento", "estilo", "descripcion", "imagenes", "elementos", "precio"]);
  for (const precio of ["", "abc", "0", "-5"]) assert.match(validarNuevoPaquete(paqueteNuevo({ precio })).precio, /mayor que 0/);
  assert.match(validarNuevoPaquete(paqueteNuevo({ precio: "10.555" })).precio, /dos decimales/);
  assert.match(validarNuevoPaquete(paqueteNuevo({ imagenes: [{ nombre: "x.pdf", datos: "data:application/pdf;base64,AA" }] })).imagenes, /imagen/);
  assert.match(validarNuevoPaquete(paqueteNuevo({ elementos: [{ tipo: "PLANTA", ref_id: "1", cantidad: "0" }] })).elementos, /mayor que 0/);
  assert.deepEqual(validarNuevoPaquete(paqueteNuevo()), {});
});

test("UC6.1 permisos: solo el Diseñador o el Administrador crean paquetes", async () => {
  const repo = nuevo();
  repo.usarPerfil(SUPERVISORA_CENTRAL);
  await assert.rejects(repo.crearPaquete(paqueteNuevo()), /Diseñador/);
  repo.usarPerfil(JARDINERO);
  await assert.rejects(repo.crearPaquete(paqueteNuevo()), /Diseñador/);
});

test("UC6.1 calcula el costo referencial y registra el paquete Disponible sin reservar inventario", async () => {
  const repo = nuevo();
  repo.usarPerfil(DISENADORA);
  assert.equal(await repo.costoNuevoPaquete(paqueteNuevo().elementos), COSTO_NUEVO);
  const reservasAntes = repo._db().reservas.length;
  const { paquete } = await repo.crearPaquete(paqueteNuevo(), { clave: "maya-p1" });
  assert.equal(paquete.estado, "DISPONIBLE");
  assert.equal(paquete.precio, 1200);
  assert.equal(paquete.costo_referencial, COSTO_NUEVO);
  assert.equal(paquete.cliente_id, null);
  assert.equal(paquete.imagenes.length, 1);
  assert.equal(repo._db().reservas.length, reservasAntes);
  const catalogo = await repo.listarPaquetes();
  assert.ok(catalogo.some((p) => p.nombre === "Baby Shower Pastel" && p.estado === "DISPONIBLE"));
  const bitacora = await repo.bitacora();
  assert.ok(bitacora.some((b) => b.accion === "INSERT" && b.entidad === "paquete" && b.entidad_id === paquete.id && b.usuario === "Andrea Salazar Ríos"));
});

test("UC6.1 precio menor al costo (9.c): advierte y permite mantenerlo si se confirma", async () => {
  const repo = nuevo();
  repo.usarPerfil(DISENADORA);
  await assert.rejects(repo.crearPaquete(paqueteNuevo({ precio: "500" })), (e) => e.campo === "precio_bajo" && e.datos.costo === COSTO_NUEVO);
  assert.ok(!repo._db().paquetes.some((p) => p.nombre === "Baby Shower Pastel"));
  const r = await repo.crearPaquete(paqueteNuevo({ precio: "500" }), { confirmaPrecioBajo: true });
  assert.equal(r.paquete.precio, 500);
  assert.equal(r.precio_menor_al_costo, true);
});

test("UC6.1 paquete con las mismas características (9.d): mismo nombre o mismos elementos", async () => {
  const repo = nuevo();
  repo.usarPerfil(DISENADORA);
  await assert.rejects(repo.crearPaquete(paqueteNuevo({ nombre: "  boda jardín   CLÁSICO " })), (e) => e.campo === "duplicado" && e.datos.nombre === "Boda Jardín Clásico");
  const copiaBoda = {
    nombre: "Otra boda", tipo_evento: "boda", estilo: "clásico",
    elementos: [
      { tipo: "SERVICIO", ref_id: 2, cantidad: 1 }, { tipo: "PLANTA", ref_id: 1, cantidad: 40 }, { tipo: "PLANTA", ref_id: 3, cantidad: 10 },
      { tipo: "MATERIAL", ref_id: 3, cantidad: 20 }, { tipo: "MATERIAL", ref_id: 7, cantidad: 10 }, { tipo: "SERVICIO", ref_id: 1, cantidad: 1 },
    ],
  };
  assert.equal(paqueteDuplicado(copiaBoda, repo._db().paquetes)?.id, 1);
  assert.equal(paqueteDuplicado({ ...copiaBoda, estilo: "Moderno" }, repo._db().paquetes), null);
});

test("UC6.1 reintento con la misma clave no duplica y la falla al guardar no registra nada (*.a)", async () => {
  const repo = nuevo();
  repo.usarPerfil(DISENADORA);
  await repo.crearPaquete(paqueteNuevo(), { clave: "maya-p2" });
  const otra = await repo.crearPaquete(paqueteNuevo(), { clave: "maya-p2" });
  assert.equal(otra.repetido, true);
  assert.equal(repo._db().paquetes.filter((p) => p.nombre === "Baby Shower Pastel").length, 1);

  const caido = nuevo({ fallarAntesDeGuardar: true });
  caido.usarPerfil(DISENADORA);
  const total = caido._db().paquetes.length;
  await assert.rejects(caido.crearPaquete(paqueteNuevo()), /conexión/);
  assert.equal(caido._db().paquetes.length, total);
  assert.equal(caido._db().bitacora.length, 0);
});

/* ------------------------------ UC6.5 ------------------------------ */

test("UC6.5 elimina un paquete Disponible sin asociación y deja la bitácora", async () => {
  const repo = nuevo();
  repo.usarPerfil(DISENADORA);
  const v = await repo.verificarEliminacion(2);
  assert.equal(v.puede, true);
  const r = await repo.eliminarPaquete(2, { version: v.version });
  assert.equal(r.nombre, "Cumpleaños Suculento");
  assert.ok(!repo._db().paquetes.some((p) => p.id === 2));
  const registro = (await repo.bitacora()).find((b) => b.accion === "DELETE" && b.entidad_id === 2);
  assert.equal(registro.usuario, "Andrea Salazar Ríos");
  assert.ok(!Number.isNaN(Date.parse(registro.fecha)));
  assert.equal(registro.cambios.antes.nombre, "Cumpleaños Suculento");
});

test("UC6.5 no elimina paquetes asociados a un cliente o proyecto (6.a)", async () => {
  const repo = nuevo();
  repo.usarPerfil(DISENADORA);
  for (const id of [3, 4, 5]) {
    const v = await repo.verificarEliminacion(id);
    assert.equal(v.puede, false);
    await assert.rejects(repo.eliminarPaquete(id), (e) => e.campo === "asociado" && /no puede eliminarse/.test(e.message));
  }
  assert.equal(repo._db().paquetes.length, 5);
  assert.match(motivoNoEliminar({ estado: "DISPONIBLE", cliente_id: null }, { tareas: 1 }), /tarea/);
  assert.match(motivoNoEliminar({ estado: "DISPONIBLE", cliente_id: null }, { reservas: 1 }), /reservados/);
  assert.equal(motivoNoEliminar({ estado: "DISPONIBLE", cliente_id: null }), "");
});

test("UC6.5 paquete ya eliminado (3.a), permisos y cambios de otro usuario", async () => {
  const repo = nuevo();
  repo.usarPerfil(DISENADORA);
  await repo.eliminarPaquete(1);
  await assert.rejects(repo.verificarEliminacion(1), (e) => e.campo === "no_existe");
  await assert.rejects(repo.eliminarPaquete(1), (e) => e.campo === "no_existe");
  await assert.rejects(repo.eliminarPaquete(2, { version: 99 }), (e) => e.campo === "version");
  assert.ok(repo._db().paquetes.some((p) => p.id === 2));
  repo.usarPerfil(SUPERVISORA_CENTRAL);
  await assert.rejects(repo.eliminarPaquete(2), /Diseñador/);
});

test("UC6.5 atomicidad: si falla la eliminación el paquete permanece registrado (9.a)", async () => {
  const repo = nuevo({ fallarAntesDeGuardar: true });
  repo.usarPerfil(DISENADORA);
  await assert.rejects(repo.eliminarPaquete(2), /conexión/);
  assert.ok(repo._db().paquetes.some((p) => p.id === 2));
  assert.equal(repo._db().bitacora.length, 0);
});
