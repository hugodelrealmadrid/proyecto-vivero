/* Pruebas de la parte de José Manuel Yanarico Quispe (Grupo Friends):
 * UC4.3 Modificar / Reasignar Tarea (HU-4.3a, 4.3b, 4.3c)
 * UC6.2 Crear Paquete Personalizado (HU-6.2a, 6.2b)
 * UC6.6 Asignar Paquete a Proyecto / Cliente (HU-6.6a, 6.6b)
 * Cada prueba lleva el tipo de prueba que pide la tarjeta de Trello (Principal, Restricción, Error…). */
import test from "node:test";
import assert from "node:assert/strict";
import { createFriendsRepo } from "../src/modules/friends/repoFriends.js";
import { dia } from "../src/modules/friends/datosPrueba.js";
import {
  ACCIONES_ESTADO,
  cambiosDeTarea,
  esDelCatalogo,
  transicionPermitida,
  validarAprobacion,
  validarAsignacion,
  validarEdicionTarea,
  validarMaterialesUsados,
  validarPaquetePersonalizado,
} from "../src/modules/friends/reglasJose.js";

const nuevo = (opciones = {}) => createFriendsRepo(null, opciones); // solo memoria
const ADMIN = 1;
const LUCIA = 2; // Supervisora de la Sucursal Central
const JORGE = 3; // Supervisor de la Sucursal Quillacollo
const ANDREA = 4; // Diseñadora
const PEDRO = 5; // Jardinero (trabajador 1)

/** Almacenamiento falso compartido por dos "pestañas" (dos repos) para probar la concurrencia. */
const almacenCompartido = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) };
};

const rechaza = async (promesa, campo, texto) => {
  await assert.rejects(promesa, (e) => {
    assert.equal(e.name, "ReglaError", e.message);
    if (campo) assert.equal(e.campo, campo, `campo esperado «${campo}», llegó «${e.campo}»: ${e.message}`);
    if (texto) assert.match(e.message, texto);
    return true;
  });
};

// Tarea 5 (Central): Poda, Sofía Céspedes (trabajador 4), dentro de 5 días, sin materiales.
const edicion5 = (extra = {}) => ({
  tipo_trabajo: "Poda", descripcion: "Poda de árboles frutales", ubicacion: "Huerto norte",
  fecha_programada: dia(5), prioridad: "MEDIA", trabajador_id: 4, ...extra,
});

/* =========================== HU-4.3a · Modificar y reasignar =========================== */

test("HU-4.3a Principal: modificar guarda los cambios y registra valores anteriores y nuevos", async () => {
  const repo = nuevo();
  repo.usarPerfil(LUCIA);
  const r = await repo.modificarTarea(5, edicion5({ descripcion: "Poda de los frutales del huerto", prioridad: "ALTA" }), { version: 1 });
  assert.equal(r.tarea.version, 2);
  assert.equal(r.tarea.prioridad, "ALTA");
  assert.equal(r.tarea.estado, "PENDIENTE");
  assert.deepEqual(r.cambios.map((c) => c.campo).sort(), ["descripcion", "prioridad"]);
  const detalle = await repo.detalleTarea(5);
  const entrada = detalle.historial.at(-1);
  assert.match(entrada.motivo, /«Poda de árboles frutales» → «Poda de los frutales del huerto»/);
  assert.match(entrada.motivo, /«Media» → «Alta»/);
  const auditoria = (await repo.bitacora()).find((b) => b.entidad === "tarea" && b.entidad_id === 5);
  assert.equal(auditoria.cambios.antes.prioridad, "MEDIA");
  assert.equal(auditoria.cambios.despues.prioridad, "ALTA");
  assert.equal(r.notificaciones.length, 1); // se avisa a Sofía
});

test("HU-4.3a Principal: reasignar actualiza la carga de ambos, pide motivo y avisa al anterior y al nuevo", async () => {
  const repo = nuevo();
  repo.usarPerfil(LUCIA);
  const cargaAntes = Object.fromEntries((await repo.listarTrabajadores({ sucursal_id: 1, fecha_programada: dia(5) })).map((t) => [t.id, t.carga]));
  await rechaza(repo.modificarTarea(5, edicion5({ trabajador_id: 1 })), "motivo", /motivo de la reasignación/);

  const r = await repo.modificarTarea(5, edicion5({ trabajador_id: 1, motivo: "Sofía se va a capacitación" }), { version: 1 });
  assert.equal(r.reasignada, true);
  assert.equal(r.tarea.trabajador, "Pedro Quispe Choque");
  const cargaDespues = Object.fromEntries((await repo.listarTrabajadores({ sucursal_id: 1, fecha_programada: dia(5) })).map((t) => [t.id, t.carga]));
  assert.equal(cargaDespues[4], cargaAntes[4] - 1); // Sofía baja
  assert.equal(cargaDespues[1], cargaAntes[1] + 1); // Pedro sube
  const avisos = await repo.listarNotificaciones();
  assert.ok(avisos.some((a) => a.destinatario === "Sofía Céspedes Rojas" && /reasignada/.test(a.mensaje)));
  assert.ok(avisos.some((a) => a.destinatario === "Pedro Quispe Choque" && /Se te reasignó/.test(a.mensaje)));
  const detalle = await repo.detalleTarea(5);
  assert.match(detalle.historial.at(-1).motivo, /Reasignación.*Motivo: Sofía se va a capacitación/);
});

test("HU-4.3a Restricción: no se reasigna a un trabajador de otra sucursal ni sin disponibilidad o especialidad", async () => {
  const repo = nuevo();
  repo.usarPerfil(LUCIA);
  await rechaza(repo.modificarTarea(5, edicion5({ trabajador_id: 8, motivo: "x" })), "trabajador_id", /otra sucursal/);
  await rechaza(repo.modificarTarea(5, edicion5({ trabajador_id: 1, fecha_programada: dia(3), motivo: "x" })), "trabajador_id", /no está disponible/); // Pedro ya tiene 2 tareas ese día
  await rechaza(repo.modificarTarea(5, edicion5({ trabajador_id: 2, motivo: "x" })), "trabajador_id", /especialidad/); // Rosa es de Riego
  // el Supervisor de otra sucursal tampoco puede tocar la tarea
  repo.usarPerfil(JORGE);
  await rechaza(repo.modificarTarea(5, edicion5({ descripcion: "Otra" })), "permiso");
  assert.equal((await repo.detalleTarea(5).catch(() => null)), null); // y ni siquiera la consulta
});

test("HU-4.3a Restricción: una tarea Cancelada (o Completada) está bloqueada", async () => {
  const repo = nuevo();
  repo.usarPerfil(LUCIA);
  repo._db().tareas.find((t) => t.id === 5).estado = "CANCELADA";
  await rechaza(repo.datosEdicionTarea(5), "estado", /Cancelada/);
  await rechaza(repo.modificarTarea(5, edicion5({ descripcion: "Cambio" })), "estado", /no puede modificarse/);
  await rechaza(repo.modificarTarea(4, edicion5({ descripcion: "Cambio" })), "estado", /Completado/); // tarea 4 ya está Completada
});

test("HU-4.3a Error: con datos inválidos no se aplica ningún cambio", async () => {
  const repo = nuevo();
  repo.usarPerfil(LUCIA);
  const antes = JSON.stringify(repo._db());
  await rechaza(repo.modificarTarea(5, edicion5({ descripcion: "   " }), { version: 1 }), "descripcion");
  await rechaza(repo.modificarTarea(5, edicion5({ fecha_programada: dia(-3) }), { version: 1 }), "fecha_programada", /anterior a hoy/);
  await rechaza(repo.modificarTarea(5, edicion5({ prioridad: "URGENTE" }), { version: 1 }), "prioridad");
  await rechaza(repo.modificarTarea(5, edicion5(), { version: 1 }), "sin_cambios"); // sin cambios tampoco se registra nada
  assert.equal(JSON.stringify(repo._db()), antes);
});

test("HU-4.3a: una tarea Pendiente de asignación pasa a Pendiente al elegir trabajador; En Trabajo no se reasigna", async () => {
  const repo = nuevo();
  repo.usarPerfil(LUCIA);
  const sin = await repo.registrarTarea({
    tipo_trabajo: "Riego", descripcion: "Riego de macizos", ubicacion: "Patio", fecha_programada: dia(6), prioridad: "BAJA",
    modo_asignacion: "SIN_TRABAJADOR", materiales: [], clave: "sin-trabajador",
  });
  assert.equal(sin.estado, "PENDIENTE_ASIGNACION");
  const r = await repo.modificarTarea(sin.id, { tipo_trabajo: "Riego", descripcion: "Riego de macizos", ubicacion: "Patio", fecha_programada: dia(6), prioridad: "BAJA", trabajador_id: 2 });
  assert.equal(r.tarea.estado, "PENDIENTE");
  assert.equal(r.tarea.trabajador, "Rosa Mamani Flores");
  // tarea 2 está En Trabajo (Pedro): se pueden cambiar datos, pero no al trabajador
  await rechaza(repo.modificarTarea(2, { tipo_trabajo: "Mantenimiento de jardín", descripcion: "Mantenimiento del jardín de la Casa Ortiz", ubicacion: "Calle Jordán #455", fecha_programada: dia(3), prioridad: "ALTA", trabajador_id: 4, motivo: "x" }), "trabajador_id", /En Trabajo/);
  const ok = await repo.modificarTarea(2, { tipo_trabajo: "Mantenimiento de jardín", descripcion: "Mantenimiento completo del jardín", ubicacion: "Calle Jordán #455", fecha_programada: dia(3), prioridad: "ALTA", trabajador_id: 1 });
  assert.equal(ok.tarea.descripcion, "Mantenimiento completo del jardín");
});

/* =========================== HU-4.3b · Transiciones de estado =========================== */

test("HU-4.3b Principal: iniciar → completar guarda la fecha de inicio y el historial", async () => {
  const repo = nuevo();
  repo.usarPerfil(PEDRO); // Pedro es el trabajador de la tarea 1
  const i = await repo.cambiarEstadoTarea(1, "INICIAR");
  assert.equal(i.tarea.estado, "EN_TRABAJO");
  assert.ok(repo._db().tareas.find((t) => t.id === 1).iniciada_en, "debe guardar fecha y hora de inicio");
  const c = await repo.cambiarEstadoTarea(1, "COMPLETAR");
  assert.equal(c.tarea.estado, "COMPLETADO");
  const estados = (await repo.detalleTarea(1)).historial.map((h) => h.estado_nuevo);
  assert.deepEqual(estados.slice(-2), ["EN_TRABAJO", "COMPLETADO"]);
  assert.equal((await repo.listarNotificaciones()).filter((n) => n.destinatario_tipo === "SUPERVISOR").length, 2); // avisa a la Supervisora
});

test("HU-4.3b Restricción: transiciones no permitidas se bloquean", async () => {
  const repo = nuevo();
  repo.usarPerfil(LUCIA);
  repo._db().tareas.find((t) => t.id === 5).estado = "CANCELADA";
  await rechaza(repo.cambiarEstadoTarea(5, "INICIAR"), "transicion", /Cancelada/); // Cancelada → En Trabajo
  await rechaza(repo.cambiarEstadoTarea(1, "COMPLETAR"), "transicion", /Pendiente/); // no se completa sin iniciar
  await rechaza(repo.cambiarEstadoTarea(4, "INICIAR"), "transicion", /Completado/);
  await rechaza(repo.cambiarEstadoTarea(1, "REABRIR", { motivo: "x" }), "transicion"); // solo se reabre lo Completado
  assert.equal(transicionPermitida("INICIAR", "PENDIENTE"), true);
  assert.equal(transicionPermitida("INICIAR", "CANCELADA"), false);
  assert.deepEqual(Object.keys(ACCIONES_ESTADO), ["INICIAR", "COMPLETAR", "REABRIR"]);
});

test("HU-4.3b Permisos: el Trabajador solo cambia sus tareas y reabrir es solo del Supervisor", async () => {
  const repo = nuevo();
  repo.usarPerfil(PEDRO);
  await rechaza(repo.cambiarEstadoTarea(3, "INICIAR"), "permiso"); // la tarea 3 es de Carlos
  await repo.cambiarEstadoTarea(2, "COMPLETAR"); // la 2 es suya y está En Trabajo
  await rechaza(repo.cambiarEstadoTarea(2, "REABRIR", { motivo: "x" }), "permiso");
});

test("HU-4.3b Principal: al completar se descuentan los materiales usados y se liberan los sobrantes", async () => {
  const repo = nuevo();
  repo.usarPerfil(LUCIA);
  assert.equal(repo.disponible(1, 2), 7); // 8 de insecticida - 1 reservado por la tarea 3
  await repo.cambiarEstadoTarea(3, "INICIAR");
  await rechaza(repo.cambiarEstadoTarea(3, "COMPLETAR", { materiales_usados: [{ material_id: 2, cantidad: "-1" }] }), "materiales_usados");
  await rechaza(repo.cambiarEstadoTarea(3, "COMPLETAR", { materiales_usados: [{ material_id: 9, cantidad: "1" }] }), "materiales_usados", /no pertenece/);
  const r = await repo.cambiarEstadoTarea(3, "COMPLETAR", { materiales_usados: [{ material_id: 2, cantidad: "0,5" }] });
  assert.equal(r.tarea.estado, "COMPLETADO");
  const existencia = repo._db().existencias.find((e) => e.sucursal_id === 1 && e.material_id === 2);
  assert.equal(existencia.cantidad, 7.5); // se descontó lo usado
  assert.equal(repo.disponible(1, 2), 7.5); // y se liberó el medio litro sobrante
  const reserva = repo._db().reservas.find((x) => x.tarea_id === 3);
  assert.equal(reserva.consumida, 0.5);
  assert.equal(reserva.liberada, 0.5);
  assert.notEqual(reserva.estado, "ACTIVA");
});

test("HU-4.3b: lo usado de un paquete se descuenta de su reserva y el resto queda para otras tareas", async () => {
  const repo = nuevo();
  repo.usarPerfil(LUCIA);
  const tarea = await repo.registrarTarea({
    tipo_trabajo: "Decoración de evento", descripcion: "Montaje del arco", ubicacion: "Salón Real", fecha_programada: dia(4), prioridad: "ALTA",
    paquete_id: 3, materiales: [{ material_id: 3, cantidad: "5" }], modo_asignacion: "AUTOMATICA", clave: "montaje",
  });
  assert.equal(tarea.reservas[0].desde_paquete, 5);
  await repo.cambiarEstadoTarea(tarea.id, "INICIAR");
  await repo.cambiarEstadoTarea(tarea.id, "COMPLETAR", { materiales_usados: [{ material_id: 3, cantidad: "4" }] });
  assert.equal(repo._db().existencias.find((e) => e.sucursal_id === 1 && e.material_id === 3).cantidad, 76);
  assert.equal(repo._db().reservas.find((x) => x.id === 102).consumida, 4);
  assert.equal(repo._db().tareas.find((t) => t.id === tarea.id).materiales[0].desde_paquete, 4);
  const catalogo = await repo.catalogoTarea(1);
  const restante = catalogo.paquetes.find((p) => p.id === 3).reservado.find((m) => m.material_id === 3).restante;
  assert.equal(restante, 16); // 20 reservadas por el paquete - 4 usadas (el sobrante vuelve al paquete)
});

test("HU-4.3b Error: si falla el descuento de materiales la tarea no cambia de estado (todo o nada)", async () => {
  const repo = nuevo({ fallarDescuento: true });
  repo.usarPerfil(LUCIA);
  await repo.cambiarEstadoTarea(3, "INICIAR");
  const antes = JSON.stringify(repo._db());
  await assert.rejects(repo.cambiarEstadoTarea(3, "COMPLETAR", { materiales_usados: [{ material_id: 2, cantidad: "1" }] }), /descuento de materiales/);
  assert.equal(JSON.stringify(repo._db()), antes);
  assert.equal(repo._db().tareas.find((t) => t.id === 3).estado, "EN_TRABAJO");
  assert.equal(repo._db().existencias.find((e) => e.sucursal_id === 1 && e.material_id === 2).cantidad, 8);
});

test("HU-4.3b Restricción: un reintento no descuenta dos veces", async () => {
  const repo = nuevo();
  repo.usarPerfil(LUCIA);
  await repo.cambiarEstadoTarea(3, "INICIAR");
  const control = { clave: "completar-3" };
  await repo.cambiarEstadoTarea(3, "COMPLETAR", { materiales_usados: [{ material_id: 2, cantidad: "1" }] }, control);
  const otra = await repo.cambiarEstadoTarea(3, "COMPLETAR", { materiales_usados: [{ material_id: 2, cantidad: "1" }] }, control);
  assert.equal(otra.repetida, true);
  assert.equal(repo._db().existencias.find((e) => e.sucursal_id === 1 && e.material_id === 2).cantidad, 7);
  assert.equal((await repo.detalleTarea(3)).historial.filter((h) => h.estado_nuevo === "COMPLETADO").length, 1);
});

test("HU-4.3b Alternativo: reabrir con motivo vuelve a Pendiente y revalida las reservas", async () => {
  const repo = nuevo();
  repo.usarPerfil(LUCIA);
  await repo.cambiarEstadoTarea(3, "INICIAR");
  await repo.cambiarEstadoTarea(3, "COMPLETAR", { materiales_usados: [{ material_id: 2, cantidad: "1" }] });
  assert.equal(repo.disponible(1, 2), 7);
  await rechaza(repo.cambiarEstadoTarea(3, "REABRIR"), "motivo", /motivo/); // sin motivo se rechaza
  const r = await repo.cambiarEstadoTarea(3, "REABRIR", { motivo: "Faltó fumigar el invernadero 3" });
  assert.equal(r.tarea.estado, "PENDIENTE");
  assert.equal(repo._db().existencias.find((e) => e.sucursal_id === 1 && e.material_id === 2).cantidad, 8); // se devuelve lo descontado
  assert.equal(repo.disponible(1, 2), 7); // y vuelve a quedar reservado 1 litro
  assert.equal(repo._db().reservas.filter((x) => x.tarea_id === 3 && x.estado === "ACTIVA").length, 1);
  const motivo = (await repo.detalleTarea(3)).historial.at(-1).motivo;
  assert.match(motivo, /Faltó fumigar el invernadero 3/);
});

test("HU-4.3b Error: no se puede reabrir si el inventario ya no alcanza para reservar de nuevo", async () => {
  const repo = nuevo();
  repo.usarPerfil(LUCIA);
  await repo.cambiarEstadoTarea(3, "INICIAR");
  await repo.cambiarEstadoTarea(3, "COMPLETAR", { materiales_usados: [{ material_id: 2, cantidad: "1" }] });
  repo._db().reservas.push({ id: 9001, material_id: 2, sucursal_id: 1, cantidad: 7.5, consumida: 0, estado: "ACTIVA", paquete_id: null, tarea_id: null, creada_en: new Date().toISOString() });
  const antes = JSON.stringify(repo._db());
  await rechaza(repo.cambiarEstadoTarea(3, "REABRIR", { motivo: "Revisión" }), "reservas", /no alcanza/);
  assert.equal(JSON.stringify(repo._db()), antes); // todo o nada
});

/* =========================== HU-4.3c · Concurrencia y notificaciones =========================== */

test("HU-4.3c Concurrencia: dos pestañas editando; la segunda se rechaza y muestra los cambios actuales", async () => {
  const almacen = almacenCompartido();
  const pestanaA = createFriendsRepo(almacen);
  const pestanaB = createFriendsRepo(almacen);
  pestanaA.usarPerfil(LUCIA);
  pestanaB.usarPerfil(LUCIA);
  const leidoPorA = await pestanaA.datosEdicionTarea(5);
  const leidoPorB = await pestanaB.datosEdicionTarea(5);
  assert.equal(leidoPorA.version, leidoPorB.version);

  await pestanaA.modificarTarea(5, edicion5({ prioridad: "ALTA" }), { version: leidoPorA.version });
  await assert.rejects(pestanaB.modificarTarea(5, edicion5({ descripcion: "Texto de B" }), { version: leidoPorB.version }), (e) => {
    assert.equal(e.campo, "version");
    assert.equal(e.datos.actual.prioridad, "ALTA"); // muestra lo que cambió el otro
    assert.equal(e.datos.actual.version, 2);
    return true;
  });
  assert.equal(pestanaA._db().tareas.find((t) => t.id === 5).descripcion, "Poda de árboles frutales"); // lo de B no se guardó
});

test("HU-4.3c Concurrencia: cambiar de estado también invalida las ediciones que se hicieron con la versión anterior", async () => {
  const repo = nuevo();
  repo.usarPerfil(LUCIA);
  const abierta = await repo.datosEdicionTarea(1);
  await repo.cambiarEstadoTarea(1, "INICIAR");
  await rechaza(repo.modificarTarea(1, { tipo_trabajo: abierta.tipo_trabajo, descripcion: "Otra descripción", ubicacion: abierta.ubicacion, fecha_programada: abierta.fecha_programada, prioridad: abierta.prioridad, trabajador_id: abierta.trabajador_id }, { version: abierta.version }), "version", /Otra persona/);
  await rechaza(repo.cambiarEstadoTarea(1, "COMPLETAR", {}, { version: abierta.version }), "version");
});

test("HU-4.3c Error: un reintento tras un corte de red no duplica el historial", async () => {
  const repo = nuevo();
  repo.usarPerfil(LUCIA);
  const control = { version: 1, clave: "editar-5-a" };
  await repo.modificarTarea(5, edicion5({ prioridad: "ALTA" }), control);
  const reintento = await repo.modificarTarea(5, edicion5({ prioridad: "ALTA" }), control);
  assert.equal(reintento.repetida, true);
  const entradas = repo._db().historial_tareas.filter((h) => h.tarea_id === 5 && h.clave === "editar-5-a");
  assert.equal(entradas.length, 1);
  assert.equal(repo._db().tareas.find((t) => t.id === 5).version, 2);
});

test("HU-4.3c Notificación: si el envío falla queda pendiente de reenvío y la modificación se conserva", async () => {
  const repo = nuevo({ fallarNotificaciones: true });
  repo.usarPerfil(LUCIA);
  const r = await repo.modificarTarea(5, edicion5({ prioridad: "ALTA" }));
  assert.deepEqual(r.notificaciones, ["PENDIENTE"]);
  assert.equal(r.tarea.prioridad, "ALTA");
  assert.equal((await repo.listarNotificaciones()).filter((n) => n.estado === "PENDIENTE").length, 1);
});

test("UC4.3 reglas puras: validación, diferencias y materiales usados", () => {
  assert.deepEqual(validarEdicionTarea(edicion5(), { fecha_programada: dia(5) }, dia(0)), {});
  assert.ok(validarEdicionTarea(edicion5({ tipo_trabajo: "" }), {}, dia(0)).tipo_trabajo);
  // una fecha que ya pasó se acepta solo si no se cambió
  assert.deepEqual(validarEdicionTarea(edicion5({ fecha_programada: dia(-1) }), { fecha_programada: dia(-1) }, dia(0)), {});
  assert.ok(validarEdicionTarea(edicion5({ fecha_programada: dia(-1) }), { fecha_programada: dia(2) }, dia(0)).fecha_programada);
  assert.deepEqual(cambiosDeTarea({ ...edicion5() }, edicion5()), []);
  assert.deepEqual(cambiosDeTarea({ ...edicion5() }, edicion5({ trabajador_id: 1 })).map((c) => c.campo), ["trabajador_id"]);
  const lineas = [{ material_id: 2, cantidad: 1 }];
  assert.equal(validarMaterialesUsados(lineas, [{ material_id: 2, cantidad: "0" }]), "");
  assert.match(validarMaterialesUsados(lineas, [{ material_id: 2, cantidad: "abc" }]), /igual o mayor que 0/);
});

/* =========================== HU-6.2a / HU-6.2b · Paquete personalizado =========================== */

const personalizado = (extra = {}) => ({
  nombre: "Boda en Hacienda La Palma", cliente_id: 1, sucursal_id: 1, ubicacion: "Hacienda La Palma, Cochabamba",
  fecha_entrega: dia(12), descripcion: "Arco floral y mesas con lavanda.",
  elementos: [
    { tipo: "PLANTA", ref_id: "2", cantidad: "20" }, // lavanda 18 → 360
    { tipo: "MATERIAL", ref_id: "3", cantidad: "10" }, // macetas 12 → 120
    { tipo: "MATERIAL", ref_id: "6", cantidad: "4" }, // guirnaldas 45 → 180
    { tipo: "SERVICIO", ref_id: "1", cantidad: "1" }, // montaje 300
  ],
  precio: "1500",
  ...extra,
});
const COSTO_PERSONALIZADO = 960;

test("HU-6.2a Principal: crea el paquete con código único, estado Cotizado y sin implicar aceptación", async () => {
  const repo = nuevo();
  repo.usarPerfil(ANDREA);
  const r = await repo.crearPaquetePersonalizado(personalizado(), { clave: "p1" });
  assert.equal(r.paquete.estado, "COTIZADO");
  assert.equal(r.paquete.tipo, "PERSONALIZADO");
  assert.equal(r.paquete.codigo, "PER-0001");
  assert.equal(r.paquete.cliente, "Carla Méndez Ortiz");
  assert.equal(r.paquete.ubicacion, "Hacienda La Palma, Cochabamba");
  assert.equal(r.paquete.fecha_entrega, dia(12));
  assert.equal(r.costo, COSTO_PERSONALIZADO);
  assert.notEqual(r.paquete.estado, "ACEPTADO");
  assert.notEqual(r.paquete.estado, "EN_EJECUCION");
  assert.equal(repo._db().tareas.filter((t) => t.paquete_id === r.paquete.id).length, 0); // no inicia ejecución
});

test("HU-6.2a Restricción: el paquete personalizado NO aparece en el catálogo general", async () => {
  const repo = nuevo();
  repo.usarPerfil(ANDREA);
  const r = await repo.crearPaquetePersonalizado(personalizado());
  const catalogo = (await repo.listarPaquetes()).filter(esDelCatalogo);
  assert.deepEqual(catalogo.map((p) => p.id), [1, 2]); // solo los dos del catálogo original
  assert.ok(!catalogo.some((p) => p.id === r.paquete.id));
});

test("HU-6.2a Restricción: cada paquete personalizado recibe un código único", async () => {
  const repo = nuevo();
  repo.usarPerfil(ANDREA);
  const a = await repo.crearPaquetePersonalizado(personalizado({ nombre: "Evento A" }), { clave: "a" });
  const b = await repo.crearPaquetePersonalizado(personalizado({ nombre: "Evento B" }), { clave: "b" });
  assert.deepEqual([a.paquete.codigo, b.paquete.codigo], ["PER-0001", "PER-0002"]);
});

test("HU-6.2a Error: cliente inexistente, fecha inválida o datos faltantes se rechazan sin guardar nada", async () => {
  const repo = nuevo();
  repo.usarPerfil(ANDREA);
  const antes = JSON.stringify(repo._db());
  await rechaza(repo.crearPaquetePersonalizado(personalizado({ cliente_id: 99 })), "cliente_id", /no existe/);
  await rechaza(repo.crearPaquetePersonalizado(personalizado({ cliente_id: "" })), "cliente_id");
  await rechaza(repo.crearPaquetePersonalizado(personalizado({ fecha_entrega: dia(-1) })), "fecha_entrega", /anterior a hoy/);
  await rechaza(repo.crearPaquetePersonalizado(personalizado({ fecha_entrega: "31/12/2026" })), "fecha_entrega", /fecha válida/);
  await rechaza(repo.crearPaquetePersonalizado(personalizado({ ubicacion: "  " })), "ubicacion");
  await rechaza(repo.crearPaquetePersonalizado(personalizado({ nombre: "" })), "nombre");
  await rechaza(repo.crearPaquetePersonalizado(personalizado({ elementos: [] })), "elementos");
  await rechaza(repo.crearPaquetePersonalizado(personalizado({ precio: "0" })), "precio");
  assert.equal(JSON.stringify(repo._db()), antes);
});

test("HU-6.2a: el cálculo no duplica cargos y avisa si el precio es menor al costo", async () => {
  const repo = nuevo();
  repo.usarPerfil(ANDREA);
  await rechaza(
    repo.crearPaquetePersonalizado(personalizado({ elementos: [{ tipo: "SERVICIO", ref_id: "1", cantidad: "1" }, { tipo: "SERVICIO", ref_id: "1", cantidad: "1" }] })),
    "elementos", /repetido/,
  );
  const vista = await repo.previsualizarPersonalizado({ elementos: personalizado().elementos, sucursal_id: 1 });
  assert.equal(vista.costo, COSTO_PERSONALIZADO);
  assert.equal(vista.reservas.length, 2); // solo los materiales se reservan
  await rechaza(repo.crearPaquetePersonalizado(personalizado({ precio: "500" })), "precio_bajo", /menor que el costo/);
  const r = await repo.crearPaquetePersonalizado(personalizado({ precio: "500" }), { confirmaPrecioBajo: true });
  assert.equal(r.paquete.precio, 500);
});

test("HU-6.2a Permisos: solo el Diseñador o el Administrador crean paquetes personalizados", async () => {
  const repo = nuevo();
  repo.usarPerfil(LUCIA);
  await rechaza(repo.crearPaquetePersonalizado(personalizado()), "permiso");
  await rechaza(repo.buscarClientes("carla"), "permiso");
  repo.usarPerfil(ADMIN);
  assert.equal((await repo.crearPaquetePersonalizado(personalizado())).paquete.estado, "COTIZADO");
  repo.usarPerfil(ANDREA);
  assert.deepEqual((await repo.buscarClientes("sol")).map((c) => c.nombre), ["Eventos Sol S.R.L."]);
  assert.equal((await repo.buscarClientes("")).length, 3);
});

test("HU-6.2b Principal: con stock suficiente reserva los materiales vinculados al paquete y envía la cotización", async () => {
  const repo = nuevo();
  repo.usarPerfil(ANDREA);
  const macetasAntes = repo.disponible(1, 3);
  const r = await repo.crearPaquetePersonalizado(personalizado());
  const reservas = repo._db().reservas.filter((x) => x.paquete_id === r.paquete.id);
  assert.deepEqual(reservas.map((x) => [x.material_id, x.cantidad, x.estado]).sort(), [[3, 10, "ACTIVA"], [6, 4, "ACTIVA"]]);
  assert.equal(repo.disponible(1, 3), macetasAntes - 10);
  assert.equal(r.cotizacion.estado, "ENVIADA");
  assert.equal(r.cotizacion.codigo, `COT-${String(r.paquete.id).padStart(4, "0")}-v1`);
  const aviso = (await repo.listarNotificaciones()).find((n) => n.destinatario_tipo === "CLIENTE" && n.mensaje.includes(r.cotizacion.codigo));
  assert.equal(aviso.estado, "ENVIADA");
  assert.ok(!aviso.mensaje.includes("960"), "el Cliente no ve el costo referencial"); // T-10
  assert.match(aviso.mensaje, /Bs 1500\.00/);
});

test("HU-6.2b Error: con stock insuficiente se informa y no se guarda a medias", async () => {
  const repo = nuevo();
  repo.usarPerfil(ANDREA);
  const antes = JSON.stringify(repo._db());
  await rechaza(
    repo.crearPaquetePersonalizado(personalizado({ elementos: [{ tipo: "MATERIAL", ref_id: "6", cantidad: "100" }, { tipo: "PLANTA", ref_id: "1", cantidad: "5" }], precio: "9000" })),
    "elementos", /Stock insuficiente: Guirnalda de luces LED \(faltan 89 unidad\)/,
  );
  assert.equal(JSON.stringify(repo._db()), antes); // sin paquete, sin reservas, sin cotización
});

test("HU-6.2b Error: si falla el envío la cotización queda pendiente de reenvío sin repetir reservas", async () => {
  const almacen = almacenCompartido();
  const conFalla = createFriendsRepo(almacen, { fallarNotificaciones: true });
  conFalla.usarPerfil(ANDREA);
  const r = await conFalla.crearPaquetePersonalizado(personalizado());
  assert.equal(r.cotizacion.estado, "PENDIENTE_REENVIO");
  assert.equal(r.notificacion, "PENDIENTE");
  const reservasAntes = conFalla._db().reservas.filter((x) => x.paquete_id === r.paquete.id).length;
  assert.equal(reservasAntes, 2);
  assert.deepEqual(await conFalla.reenviarCotizacion(r.paquete.id), { reenviada: false, codigo: r.cotizacion.codigo }); // sigue sin red

  const conRed = createFriendsRepo(almacen); // la red vuelve (otra sesión sobre los mismos datos)
  conRed.usarPerfil(ANDREA);
  const reenvio = await conRed.reenviarCotizacion(r.paquete.id);
  assert.equal(reenvio.reenviada, true);
  const guardado = conRed._db();
  assert.equal(guardado.cotizaciones.find((x) => x.paquete_id === r.paquete.id).estado, "ENVIADA");
  assert.equal(guardado.reservas.filter((x) => x.paquete_id === r.paquete.id).length, reservasAntes); // no se repiten reservas
  assert.equal(guardado.notificaciones.filter((n) => n.estado === "PENDIENTE").length, 0);
  await rechaza(conRed.reenviarCotizacion(r.paquete.id), "sin_pendientes");
});

test("HU-6.2b Idempotencia: reintentar el guardado con la misma clave no duplica paquete ni reservas", async () => {
  const repo = nuevo();
  repo.usarPerfil(ANDREA);
  const a = await repo.crearPaquetePersonalizado(personalizado(), { clave: "form-1" });
  const b = await repo.crearPaquetePersonalizado(personalizado(), { clave: "form-1" });
  assert.equal(b.repetido, true);
  assert.equal(a.paquete.id, b.paquete.id);
  assert.equal(repo._db().paquetes.filter((p) => p.tipo === "PERSONALIZADO").length, 1);
  assert.equal(repo._db().reservas.filter((x) => x.paquete_id === a.paquete.id).length, 2);
});

test("UC6.2 reglas puras: validación del formulario", () => {
  assert.deepEqual(validarPaquetePersonalizado(personalizado(), dia(0)), {});
  assert.deepEqual(Object.keys(validarPaquetePersonalizado({}, dia(0))).slice(0, 3), ["nombre", "cliente_id", "sucursal_id"]);
});

/* =========================== HU-6.6a · Asignar paquete =========================== */

const asignacion = (extra = {}) => ({ cliente_id: 1, proyecto_id: 1, sucursal_id: 1, ubicacion: "Colegio Don Bosco, salón principal", fecha_entrega: dia(8), ...extra });

test("HU-6.6a Principal: asignar crea el vínculo, reserva los materiales y cotiza sin consumir el catálogo", async () => {
  const repo = nuevo();
  repo.usarPerfil(ANDREA);
  const macetasAntes = repo.disponible(1, 3);
  const r = await repo.asignarPaquete(2, asignacion());
  assert.equal(r.reutilizado, false);
  assert.equal(r.paquete.estado, "COTIZADO");
  assert.equal(r.paquete.tipo, "ASIGNADO");
  assert.equal(r.paquete.origen_id, 2);
  assert.equal(r.paquete.cliente, "Carla Méndez Ortiz");
  assert.equal(r.paquete.proyecto_id, 1);
  assert.equal(r.paquete.ubicacion, "Colegio Don Bosco, salón principal");
  assert.equal(repo._db().paquetes.find((p) => p.id === 2).estado, "DISPONIBLE"); // el catálogo sigue Disponible
  assert.equal(repo.disponible(1, 3), macetasAntes - 30); // 30 macetas reservadas
  assert.equal(r.cotizacion.estado, "ENVIADA");
  assert.equal(repo._db().asignaciones.length, 1);
  assert.deepEqual((await repo.listarPaquetes()).filter(esDelCatalogo).map((p) => p.id), [1, 2]);
});

test("HU-6.6a Error: un proyecto de otro cliente se rechaza", async () => {
  const repo = nuevo();
  repo.usarPerfil(ANDREA);
  await repo.datosAsignacion(2); // carga los proyectos de prueba antes de comparar
  const antes = JSON.stringify(repo._db());
  await rechaza(repo.asignarPaquete(2, asignacion({ proyecto_id: 2 })), "proyecto_id", /pertenece a otro cliente/); // el proyecto 2 es de Eventos Sol
  await rechaza(repo.asignarPaquete(2, asignacion({ proyecto_id: 99 })), "proyecto_id", /no existe/);
  assert.equal(JSON.stringify(repo._db()), antes);
  const sinProyecto = await repo.asignarPaquete(2, asignacion({ proyecto_id: "" })); // el proyecto es opcional
  assert.equal(sinProyecto.paquete.proyecto_id, null);
});

test("HU-6.6a Restricción: asignar otra vez reutiliza el vínculo sin duplicar vínculos ni reservas", async () => {
  const repo = nuevo();
  repo.usarPerfil(ANDREA);
  const a = await repo.asignarPaquete(2, asignacion());
  const reservasAntes = repo._db().reservas.length;
  const b = await repo.asignarPaquete(2, asignacion());
  assert.equal(b.reutilizado, true);
  assert.equal(b.paquete.id, a.paquete.id);
  assert.equal(repo._db().asignaciones.length, 1);
  assert.equal(repo._db().reservas.length, reservasAntes);
  assert.equal(repo._db().paquetes.filter((p) => p.origen_id === 2).length, 1);
  // otra fecha para el mismo cliente sí es otro vínculo
  const c = await repo.asignarPaquete(2, asignacion({ fecha_entrega: dia(20) }));
  assert.notEqual(c.paquete.id, a.paquete.id);
  // re-asignar el paquete ya asignado actualiza sus datos sin tocar reservas
  const cambioUbicacion = await repo.asignarPaquete(a.paquete.id, asignacion({ ubicacion: "Nueva ubicación del salón" }));
  assert.equal(cambioUbicacion.reutilizado, true);
  assert.equal(cambioUbicacion.paquete.ubicacion, "Nueva ubicación del salón");
  assert.equal(repo._db().reservas.filter((x) => x.paquete_id === a.paquete.id).length, 1);
  // un paquete asignado no se pasa a otro cliente
  await rechaza(repo.asignarPaquete(a.paquete.id, asignacion({ cliente_id: 2, proyecto_id: 2 })), "cliente_id", /ya está asignado/);
});

test("HU-6.6a Error: sin fecha o ubicación se rechaza", async () => {
  const repo = nuevo();
  repo.usarPerfil(ANDREA);
  await rechaza(repo.asignarPaquete(2, asignacion({ fecha_entrega: "" })), "fecha_entrega");
  await rechaza(repo.asignarPaquete(2, asignacion({ fecha_entrega: dia(-2) })), "fecha_entrega", /anterior a hoy/);
  await rechaza(repo.asignarPaquete(2, asignacion({ ubicacion: "" })), "ubicacion");
  await rechaza(repo.asignarPaquete(2, asignacion({ cliente_id: 77 })), "cliente_id", /no existe/);
  await rechaza(repo.asignarPaquete(77, asignacion()), "no_existe");
  assert.equal(repo._db().paquetes.length, 5);
});

test("HU-6.6a Error: sin disponibilidad se informa y no se guarda nada", async () => {
  const repo = nuevo();
  repo.usarPerfil(ANDREA);
  await repo.datosAsignacion(2); // carga los proyectos de prueba antes de comparar
  repo._db().existencias.find((e) => e.sucursal_id === 1 && e.material_id === 3).cantidad = 40; // el paquete Graduación ya reserva 20 → quedan 20 libres y se piden 30
  const antes = JSON.stringify(repo._db());
  const vista = await repo.previsualizarAsignacion(2, { sucursal_id: 1 });
  assert.equal(vista.reservas[0].falta, 10);
  await rechaza(repo.asignarPaquete(2, asignacion()), "elementos", /Stock insuficiente: Maceta de barro N\.° 5 \(faltan 10 unidad\)/);
  assert.equal(JSON.stringify(repo._db()), antes);
});

test("HU-6.6a Permisos: solo el Diseñador o el Administrador asignan", async () => {
  const repo = nuevo();
  repo.usarPerfil(LUCIA);
  await rechaza(repo.asignarPaquete(2, asignacion()), "permiso");
  await rechaza(repo.datosAsignacion(2), "permiso");
  repo.usarPerfil(ANDREA);
  const datos = await repo.datosAsignacion(2);
  assert.equal(datos.clientes.length, 3);
  assert.ok(datos.proyectos.every((p) => datos.clientes.some((c) => c.id === p.cliente_id)));
});

test("UC6.6 reglas puras: validación de la asignación y de la aprobación", () => {
  assert.deepEqual(validarAsignacion(asignacion(), dia(0)), {});
  assert.deepEqual(Object.keys(validarAsignacion({}, dia(0))), ["cliente_id", "sucursal_id", "fecha_entrega", "ubicacion"]);
  assert.deepEqual(validarAprobacion({ evidencia: "Mensaje de WhatsApp del cliente" }), {});
  assert.ok(validarAprobacion({ evidencia: "ok" }).evidencia);
});

/* =========================== HU-6.6b · Aprobación de la cotización =========================== */

test("HU-6.6b Principal: aprobar la cotización vigente con evidencia pasa el paquete a Aceptado", async () => {
  const repo = nuevo();
  repo.usarPerfil(ANDREA);
  const vigente = await repo.cotizacionVigente(3);
  assert.equal(vigente.vigente, true);
  const r = await repo.registrarAprobacion(3, { evidencia: "Mensaje de WhatsApp de Carla del 04/12 aceptando Bs 1700", cotizacion_id: vigente.id }, { version: 1 });
  assert.equal(r.paquete.estado, "ACEPTADO");
  assert.equal(r.cotizacion.estado, "APROBADA");
  assert.match(r.cotizacion.evidencia, /WhatsApp/);
  const auditoria = (await repo.bitacora()).find((b) => b.entidad === "paquete" && b.entidad_id === 3 && b.cambios.accion === "APROBAR_COTIZACION");
  assert.equal(auditoria.cambios.antes.estado, "COTIZADO");
  assert.equal(auditoria.cambios.despues.estado, "ACEPTADO");
  assert.match(auditoria.cambios.evidencia, /WhatsApp/);
});

test("HU-6.6b Restricción: la aceptación NO vuelve a reservar, cobrar ni iniciar trabajos", async () => {
  const repo = nuevo();
  repo.usarPerfil(ANDREA);
  const reservas = JSON.stringify(repo._db().reservas);
  const tareas = JSON.stringify(repo._db().tareas);
  const disponible = repo.disponible(1, 3);
  await repo.registrarAprobacion(3, { evidencia: "Firma del cliente en la cotización" });
  assert.equal(JSON.stringify(repo._db().reservas), reservas);
  assert.equal(JSON.stringify(repo._db().tareas), tareas);
  assert.equal(repo.disponible(1, 3), disponible);
  assert.notEqual(repo._db().paquetes.find((p) => p.id === 3).estado, "EN_EJECUCION");
});

test("HU-6.6b Error: sin evidencia se rechaza", async () => {
  const repo = nuevo();
  repo.usarPerfil(ANDREA);
  await rechaza(repo.registrarAprobacion(3, { evidencia: "" }), "evidencia");
  await rechaza(repo.registrarAprobacion(3, { evidencia: "ok" }), "evidencia");
  assert.equal(repo._db().paquetes.find((p) => p.id === 3).estado, "COTIZADO");
});

test("HU-6.6b Restricción: una cotización que ya no es vigente o un paquete que no está Cotizado se rechaza", async () => {
  const repo = nuevo();
  repo.usarPerfil(ANDREA);
  // aparece una versión más reciente: la v1 ya no es vigente
  repo._db().cotizaciones.push({ id: 900, paquete_id: 3, version: 2, costo: 0, precio: 1800, estado: "ENVIADA", fecha: new Date().toISOString() });
  await rechaza(repo.registrarAprobacion(3, { evidencia: "Mensaje del cliente", cotizacion_id: 1 }), "cotizacion", /ya no está vigente/);
  await repo.registrarAprobacion(3, { evidencia: "Mensaje del cliente", cotizacion_id: 900 }); // la vigente sí
  await rechaza(repo.registrarAprobacion(3, { evidencia: "Mensaje del cliente" }), "estado", /solo se registra la aprobación de un paquete Cotizado/);
  await rechaza(repo.registrarAprobacion(2, { evidencia: "Mensaje del cliente" }), "estado"); // Disponible (catálogo)
  await rechaza(repo.registrarAprobacion(3, { evidencia: "Mensaje del cliente" }, { version: 1 }), "estado");
  await rechaza(repo.registrarAprobacion(99, { evidencia: "Mensaje del cliente" }), "no_existe");
});

test("HU-6.6b: un paquete recién asignado se aprueba con su cotización y la versión que leyó la pantalla", async () => {
  const repo = nuevo();
  repo.usarPerfil(ANDREA);
  const a = await repo.asignarPaquete(2, asignacion());
  await rechaza(repo.registrarAprobacion(a.paquete.id, { evidencia: "Mensaje del cliente" }, { version: 99 }), "version");
  const r = await repo.registrarAprobacion(a.paquete.id, { evidencia: "Mensaje del cliente" }, { version: a.paquete.version });
  assert.equal(r.paquete.estado, "ACEPTADO");
  assert.equal(r.paquete.version, 2);
  repo.usarPerfil(LUCIA);
  await rechaza(repo.registrarAprobacion(a.paquete.id, { evidencia: "Mensaje del cliente" }), "permiso");
});
