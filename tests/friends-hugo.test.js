import assert from "node:assert/strict";
import test from "node:test";
import { dia, semillaFriends } from "../src/modules/friends/datosPrueba.js";
import { createFriendsRepo } from "../src/modules/friends/repoFriends.js";

const base = new Date(2026, 11, 5, 9);
const motivo = { motivo: "Reprogramación del trabajo" };
const control = { version: 1, confirmar: true, clave: "retiro-de-prueba" };
const nuevo = (opciones) => createFriendsRepo(null, { base, ...opciones });
const estado = (repo) => JSON.stringify(repo._db());
const campo = (nombre) => (error) => error.campo === nombre;
const ids = (filas) => filas.map((p) => p.id);
const tarea = (repo, id) => repo._db().tareas.find((t) => t.id === id);
const reserva = (repo, id) => repo._db().reservas.find((r) => r.id === id);

function almacenamiento() {
  let guardado = null;
  return {
    fallarLectura: false,
    fallarEscritura: false,
    getItem() {
      if (this.fallarLectura) throw new Error("Lectura de prueba fallida");
      return guardado;
    },
    setItem(_clave, valor) {
      if (this.fallarEscritura) throw new Error("Cuota de prueba excedida");
      guardado = valor;
    },
  };
}

function registrarDecoracion(repo, cantidad, clave) {
  return repo.registrarTarea({
    sucursal_id: 1, tipo_trabajo: "Decoración de evento", descripcion: "Montaje de prueba en el vivero",
    ubicacion: "Patio central", fecha_programada: dia(3, base), prioridad: "MEDIA", modo_asignacion: "SIN_TRABAJADOR",
    paquete_id: 3, materiales: [{ material_id: 3, cantidad }], clave,
  });
}

test("UC4.4 cancela como Supervisora, conserva la tarea y reduce la carga", async () => {
  const repo = nuevo();
  const antes = await repo.detalleTrabajador(3, dia(2, base));
  assert.ok((await repo.consultarTareas()).find((t) => t.id === 3).puedeCancelar);
  await repo.cancelarTarea(3, motivo, control);
  const detalle = await repo.detalleTarea(3);
  assert.equal(detalle.estado_actual, "CANCELADA");
  assert.equal(detalle.version, 2);
  assert.equal((await repo.detalleTrabajador(3, dia(2, base))).carga, antes.carga - 1);
  assert.deepEqual(ids(await repo.consultarTareas({ estado: "CANCELADA" })), [3]);
  assert.equal((await repo.bitacoraRetiroTareas())[0].codigo, "TAR-00003");
});

test("UC4.4 rechaza un motivo vacío y una cancelación sin confirmación", async () => {
  const repo = nuevo();
  const antes = estado(repo);
  await assert.rejects(repo.cancelarTarea(3, { motivo: " \n " }, control), campo("motivo"));
  await assert.rejects(repo.cancelarTarea(3, motivo, { ...control, confirmar: false }), campo("confirmar"));
  assert.equal(estado(repo), antes);
});

test("UC4.4 bloquea la cancelación de tareas completadas y ya canceladas", async () => {
  const repo = nuevo();
  await assert.rejects(repo.cancelarTarea(4, motivo, control), campo("estado"));
  await repo.cancelarTarea(2, motivo, control);
  await assert.rejects(repo.cancelarTarea(2, motivo, { ...control, clave: "otra", version: 2 }), campo("estado"));
});

test("UC4.4 bloquea retirar tareas de una sucursal ajena", async () => {
  const repo = nuevo();
  repo.usarPerfil(3);
  await assert.rejects(repo.accionesRetiroTarea(3), campo("permiso"));
  await assert.rejects(repo.cancelarTarea(3, motivo, control), campo("permiso"));
  await assert.rejects(repo.eliminarTarea(3, control), campo("permiso"));
});

test("UC4.4 diseñador, jardinero y cliente carecen de permiso para cancelar y eliminar", async () => {
  const repo = nuevo();
  for (const perfil of [4, 5, 6]) {
    repo.usarPerfil(perfil);
    await assert.rejects(repo.cancelarTarea(1, motivo, control), campo("permiso"));
    await assert.rejects(repo.eliminarTarea(1, control), campo("permiso"));
    const filas = await repo.consultarTareas();
    assert.ok(filas.every((fila) => !fila.puedeCancelar && !fila.puedeEliminar));
    if (perfil === 6) assert.deepEqual(filas, []);
  }
});

test("UC4.4 libera solo saldo propio y conserva consumo, existencias y demás reservas", async () => {
  const repo = nuevo();
  Object.assign(reserva(repo, 108), { cantidad: 3, consumida: 1 });
  const otras = structuredClone(repo._db().reservas.filter((r) => r.id !== 108));
  const existencias = structuredClone(repo._db().existencias);
  const vista = await repo.accionesRetiroTarea(3);
  assert.equal(vista.materiales[0].liberada, 2);
  const disponible = repo.disponible(1, 2);
  await repo.cancelarTarea(3, motivo, control);
  assert.equal(reserva(repo, 108).estado, "CONSUMIDA");
  assert.equal(reserva(repo, 108).cantidad, 1);
  assert.equal(reserva(repo, 108).consumida, 1);
  assert.equal(reserva(repo, 108).liberada, 2);
  assert.equal(repo.disponible(1, 2), disponible + 2);
  assert.deepEqual(repo._db().existencias, existencias);
  assert.deepEqual(repo._db().reservas.filter((r) => r.id !== 108), otras);
});

test("UC4.4 cancelación devuelve solo la porción de la tarea dentro del paquete", async () => {
  const repo = nuevo();
  const primera = await registrarDecoracion(repo, 6, "primera");
  const otra = await registrarDecoracion(repo, 4, "otra");
  const original = structuredClone(reserva(repo, 102));
  const saldo = () => repo.catalogoTarea(1).then((c) => c.paquetes.find((p) => p.id === 3).reservado.find((m) => m.material_id === 3).restante);
  assert.equal(await saldo(), 10);
  assert.equal((await repo.accionesRetiroTarea(primera.id)).materiales[0].devuelta_al_paquete, 6);
  await repo.cancelarTarea(primera.id, motivo, control);
  assert.equal(await saldo(), 16);
  assert.equal(tarea(repo, otra.id).materiales[0].desde_paquete, 4);
  assert.deepEqual(reserva(repo, 102), original);
  assert.equal((await repo.listarNotificaciones()).filter((a) => a.destinatario_tipo === "CLIENTE").length, 1);
});

test("UC4.4 cancelar una tarea en ejecución no devuelve lo ya consumido del paquete", async () => {
  const repo = nuevo();
  repo.usarPerfil(3);
  const antes = structuredClone(repo._db().existencias);
  const vista = await repo.accionesRetiroTarea(6);
  assert.ok(vista.materiales.every((m) => m.devuelta_al_paquete === 0));
  await repo.cancelarTarea(6, motivo, control);
  assert.equal(reserva(repo, 106).consumida, 8);
  assert.equal(reserva(repo, 106).cantidad, 12);
  assert.deepEqual(repo._db().existencias, antes);
});

test("UC4.4 completar una tarea de prueba con consumo previo no descuenta dos veces", async () => {
  const repo = nuevo();
  repo.usarPerfil(3);
  const antes = structuredClone(repo._db().existencias);
  await repo.cambiarEstadoTarea(6, "COMPLETAR", {}, { version: 1 });
  assert.equal(tarea(repo, 6).estado, "COMPLETADO");
  assert.equal(reserva(repo, 106).consumida, 8);
  assert.deepEqual(repo._db().existencias, antes);
});

test("UC4.4 conserva el historial previo y registra estado, motivo, usuario y momento", async () => {
  const repo = nuevo();
  await repo.cambiarEstadoTarea(3, "INICIAR", {}, { version: 1 });
  const anterior = (await repo.detalleTarea(3)).historial[0];
  await repo.cancelarTarea(3, motivo, { ...control, version: 2 });
  const { historial } = await repo.detalleTarea(3);
  assert.deepEqual(historial[0], anterior);
  assert.equal(historial[1].estado_anterior, "EN_TRABAJO");
  assert.equal(historial[1].estado_nuevo, "CANCELADA");
  assert.equal(historial[1].motivo, motivo.motivo);
  assert.equal(historial[1].usuario, "Lucía Fernández Vega");
  assert.ok(Number.isFinite(Date.parse(historial[1].fecha)));
});

test("UC4.4 el Administrador notifica al trabajador asignado y a la Supervisora", async () => {
  const repo = nuevo();
  repo.usarPerfil(1);
  const resultado = await repo.cancelarTarea(3, motivo, control);
  assert.deepEqual(resultado.notificaciones, ["ENVIADA", "ENVIADA"]);
  const avisos = await repo.listarNotificaciones();
  assert.ok(avisos.some((a) => a.destinatario === "Carlos Gutiérrez Paz" && a.mensaje.includes(motivo.motivo)));
  assert.ok(avisos.some((a) => a.destinatario === "Lucía Fernández Vega"));
});

test("UC4.4 fallo de aviso deja la tarea cancelada y permite reenviar el mismo aviso", async () => {
  const storage = almacenamiento();
  const repo = createFriendsRepo(storage, { base, fallarNotificaciones: true });
  const resultado = await repo.cancelarTarea(3, motivo, control);
  assert.deepEqual(resultado.notificaciones, ["PENDIENTE"]);
  assert.equal((await repo.detalleTarea(3)).estado, "CANCELADA");
  const [pendiente] = await repo.listarNotificaciones();
  const conServicio = createFriendsRepo(storage, { base });
  assert.equal(await conServicio.reenviarPendientes(), 1);
  const [enviada] = await conServicio.listarNotificaciones();
  assert.equal(enviada.id, pendiente.id);
  assert.equal(enviada.estado, "ENVIADA");
  assert.equal(await conServicio.reenviarPendientes(), 0);
});

test("UC4.4 repetir la cancelación tras volver a abrir el repositorio no duplica efectos", async () => {
  const storage = almacenamiento();
  const repo = createFriendsRepo(storage, { base });
  await repo.cancelarTarea(3, motivo, control);
  const antes = estado(repo);
  const otra = createFriendsRepo(storage, { base });
  assert.equal((await otra.cancelarTarea(3, motivo, control)).repetida, true);
  assert.equal(estado(otra), antes);
});

test("UC4.4 detecta cambios de versión de José en otra pestaña al cancelar o eliminar", async () => {
  const storage = almacenamiento();
  const repo = createFriendsRepo(storage, { base });
  const otra = createFriendsRepo(storage, { base });
  const vista = await repo.accionesRetiroTarea(3);
  await otra.cambiarEstadoTarea(3, "INICIAR", {}, { version: vista.version });
  const antes = estado(otra);
  await assert.rejects(repo.cancelarTarea(3, motivo, control), campo("version"));
  await assert.rejects(repo.eliminarTarea(3, control), campo("version"));
  assert.equal(estado(repo), antes);
});

test("UC4.4 la cancelación revierte historial, reserva y avisos si falla antes de guardar", async () => {
  const repo = nuevo({ fallarAntesDeGuardar: true });
  const antes = estado(repo);
  await assert.rejects(repo.cancelarTarea(3, motivo, control), /No se guardó/);
  assert.equal(estado(repo), antes);
});

test("UC4.4 elimina una tarea nunca iniciada, guarda su copia y libera su reserva", async () => {
  const repo = nuevo();
  const antes = structuredClone(tarea(repo, 3));
  await repo.eliminarTarea(3, control);
  assert.equal(tarea(repo, 3), undefined);
  assert.equal(reserva(repo, 108).estado, "LIBERADA");
  assert.equal(reserva(repo, 108).liberada, 1);
  const [registro] = await repo.bitacora();
  assert.equal(registro.accion, "DELETE");
  assert.deepEqual(registro.cambios.antes, antes);
  assert.equal(registro.usuario, "Lucía Fernández Vega");
  assert.ok(Number.isFinite(Date.parse(registro.fecha)));
  assert.equal((await repo.listarNotificaciones())[0].destinatario, "Carlos Gutiérrez Paz");
});

test("UC4.4 la eliminación exige confirmación y versión", async () => {
  const repo = nuevo();
  await assert.rejects(repo.eliminarTarea(3, { confirmar: true }), campo("version"));
  await assert.rejects(repo.eliminarTarea(3, { version: 1 }), campo("confirmar"));
  assert.ok(tarea(repo, 3));
});

test("UC4.4 las tareas iniciadas, completadas y canceladas permanecen registradas", async () => {
  const repo = nuevo();
  await assert.rejects(repo.eliminarTarea(2, control), /ya se inició/);
  await assert.rejects(repo.eliminarTarea(4, control), /ya se inició/);
  await repo.cancelarTarea(5, motivo, control);
  await assert.rejects(repo.eliminarTarea(5, { ...control, version: 2 }), /estado actual/);
  assert.equal(repo._db().tareas.length, 6);
});

test("UC4.4 una tarea reabierta después de ejecutar se puede cancelar y jamás eliminar", async () => {
  const repo = nuevo();
  await repo.cambiarEstadoTarea(3, "INICIAR", {}, { version: 1 });
  await repo.cambiarEstadoTarea(3, "COMPLETAR", {}, { version: 2 });
  await repo.cambiarEstadoTarea(3, "REABRIR", { motivo: "Revisión" }, { version: 3 });
  assert.equal(tarea(repo, 3).estado, "PENDIENTE");
  assert.equal(tarea(repo, 3).iniciada_en, undefined);
  delete tarea(repo, 3).reabierta_en;
  await assert.rejects(repo.eliminarTarea(3, { ...control, version: 4 }), /ya se inició/);
  await repo.cancelarTarea(3, motivo, { ...control, version: 4 });
  assert.equal(tarea(repo, 3).estado, "CANCELADA");
  assert.equal(repo.disponible(1, 2), 8);
});

test("UC4.4 bloquea eliminación con fecha de inicio o evidencia de consumo aunque figure pendiente", async () => {
  const repo = nuevo();
  tarea(repo, 1).iniciada_en = base.toISOString();
  reserva(repo, 108).consumida = 0.25;
  for (const id of [1, 3]) await assert.rejects(repo.eliminarTarea(id, control), /ya se inició/);
});

test("UC4.4 eliminar tarea vinculada devuelve el saldo sin liberar la reserva original", async () => {
  const repo = nuevo();
  const registro = await registrarDecoracion(repo, 22, "eliminar-compartida");
  const original = structuredClone(reserva(repo, 102));
  await repo.eliminarTarea(registro.id, control);
  assert.deepEqual(reserva(repo, 102), original);
  assert.equal(repo._db().reservas.find((r) => r.tarea_id === registro.id).liberada, 2);
  assert.equal((await repo.catalogoTarea(1)).paquetes.find((p) => p.id === 3).reservado.find((m) => m.material_id === 3).restante, 20);
  const entrada = (await repo.bitacora()).at(-1);
  assert.equal(entrada.cambios.historial[0].motivo, "Registro de la tarea");
});

test("UC4.4 una tarea inexistente o eliminada por otro usuario se informa", async () => {
  const repo = nuevo();
  await assert.rejects(repo.eliminarTarea(333, control), campo("no_existe"));
  await repo.eliminarTarea(3, control);
  await assert.rejects(repo.eliminarTarea(3, { ...control, clave: "otra" }), campo("no_existe"));
  await assert.rejects(repo.detalleTarea(3), campo("no_existe"));
});

for (const cancelar of [true, false]) {
  const operacion = cancelar ? "cancelación" : "eliminación";
  test(`UC4.4 la ${operacion} revierte los cambios ante un error real de escritura y permite reintentar`, async () => {
    const storage = almacenamiento();
    const repo = createFriendsRepo(storage, { base });
    repo.reiniciar();
    const antes = estado(repo);
    const guardado = storage.getItem();
    const retirar = () => cancelar ? repo.cancelarTarea(3, motivo, control) : repo.eliminarTarea(3, control);
    storage.fallarEscritura = true;
    await assert.rejects(retirar(), /Cuota de prueba excedida/);
    assert.equal(estado(repo), antes);
    assert.equal(storage.getItem(), guardado);
    storage.fallarEscritura = false;
    await retirar();
    const resultado = estado(repo);
    assert.equal((await retirar()).repetida, true);
    assert.equal(estado(repo), resultado);
  });
}

test("UC4.4 un nuevo registro no reutiliza el código de la última tarea eliminada", async () => {
  const repo = nuevo();
  const primero = await registrarDecoracion(repo, 6, "primero");
  await repo.eliminarTarea(primero.id, control);
  const segundo = await registrarDecoracion(repo, 6, "segundo");
  assert.ok(segundo.id > primero.id);
  assert.equal((await repo.eliminarTarea(primero.id, control)).repetida, true);
  assert.ok(tarea(repo, segundo.id));
});

test("UC6.3 solo publica Disponibles del catálogo, excluye personalizados y asignados", async () => {
  const repo = nuevo();
  const datos = repo._db();
  datos.paquetes.push({ ...datos.paquetes[0], id: 40, tipo: "PERSONALIZADO" }, { ...datos.paquetes[0], id: 41, tipo: "ASIGNADO" });
  datos.paquetes.push({ ...datos.paquetes[0], id: 42, proyecto_id: 10 });
  assert.deepEqual(ids(await repo.consultarCatalogoPaquetes()), [1, 2]);
});

for (const [nombre, filtros, esperados] of [
  ["nombre sin tildes", { texto: "jardin clasico" }, [1]],
  ["descripción", { texto: "recuerdo para los invitados" }, [2]],
  ["tipo de evento", { evento: "Boda" }, [1]],
  ["estilo", { estilo: "Moderno" }, [2]],
  ["rango inclusivo", { precioMin: "950", precioMax: "2100" }, [1, 2]],
  ["precio máximo", { precioMax: "1000" }, [2]],
  ["filtros combinados", { texto: "mesas", evento: "Cumpleaños", estilo: "Moderno", precioMin: "900", precioMax: "1000" }, [2]],
  ["sin coincidencias", { evento: "Boda", precioMax: "1000" }, []],
]) {
  test(`UC6.3 filtra por ${nombre}`, async () => {
    assert.deepEqual(ids(await nuevo().consultarCatalogoPaquetes(filtros)), esperados);
  });
}

test("UC6.3 detalle de Cliente permite imágenes, plantas, materiales, servicios y cantidades sin costos", async () => {
  const repo = nuevo();
  repo._db().paquetes[0].costo_referencial = 12345;
  repo._db().paquetes[0].elementos[0].costo = 6789;
  repo._db().paquetes[0].imagenes = [{ nombre: "Foto", datos: "/foto.jpg", costo: 7890 }];
  repo.usarPerfil(6);
  const [ficha] = await repo.consultarCatalogoPaquetes();
  const detalle = await repo.detalleCatalogoPaquete(ficha.id);
  assert.deepEqual(Object.keys(ficha), ["id", "nombre", "descripcion", "tipo_evento", "estilo", "precio", "imagenes"]);
  assert.deepEqual(detalle.plantas, undefined);
  assert.deepEqual(detalle.imagenes, [{ nombre: "Foto", datos: "/foto.jpg" }]);
  assert.deepEqual([...new Set(detalle.elementos.map((e) => e.tipo))], ["PLANTA", "MATERIAL", "SERVICIO"]);
  assert.deepEqual(detalle.elementos[0], { tipo: "PLANTA", nombre: "Rosa roja", cantidad: 40 });
  assert.doesNotMatch(JSON.stringify([ficha, detalle]), /costo|12345|6789|7890/);
});

test("UC6.3 Cliente tampoco recibe costos usando operaciones administrativas ni utilidades", async () => {
  const repo = nuevo();
  repo.usarPerfil(6);
  const llamadas = [
    () => repo.listarPaquetes(), () => repo.detallePaquete(1), () => repo.catalogoElementos(),
    () => repo.costoNuevoPaquete(), () => repo.previsualizarCambios(1, {}), () => repo.catalogoTarea(1),
    () => repo.previsualizarPersonalizado(), () => repo.previsualizarAsignacion(1), () => repo.cotizacionVigente(3),
    () => repo.datosAsignacion(1), () => repo.crearPaquete({}), () => repo.crearPaquetePersonalizado({}),
    () => repo.modificarPaquete(1, {}), () => repo.asignarPaquete(1, {}), () => repo.registrarAprobacion(3, {}),
    () => repo.bitacora(), () => repo.listarNotificaciones(),
  ];
  for (const llamada of llamadas) await assert.rejects(llamada, campo("permiso"));
  assert.throws(() => repo._db(), campo("permiso"));
  await assert.rejects(repo.detalleTarea(1), campo("permiso"));
});

test("UC6.3 actualiza si un paquete deja de estar disponible en otra pestaña", async () => {
  const storage = almacenamiento();
  const repo = createFriendsRepo(storage, { base });
  assert.equal((await repo.detalleCatalogoPaquete(1)).id, 1);
  const cambiada = semillaFriends(base);
  cambiada.paquetes[0].estado = "COTIZADO";
  storage.setItem(null, JSON.stringify(cambiada));
  await assert.rejects(repo.detalleCatalogoPaquete(1), campo("no_disponible"));
  await assert.rejects(repo.detalleCatalogoPaquete(99), campo("no_disponible"));
  assert.deepEqual(ids(await repo.consultarCatalogoPaquetes()), [2]);
});

test("UC6.3 catálogo vacío y fallo de lectura recuperable, sin escribir datos", async () => {
  const storage = almacenamiento();
  const repo = createFriendsRepo(storage, { base });
  storage.fallarLectura = true;
  await assert.rejects(repo.consultarCatalogoPaquetes(), /Lectura de prueba fallida/);
  storage.fallarLectura = false;
  assert.equal((await repo.consultarCatalogoPaquetes()).length, 2);
  await repo.detalleCatalogoPaquete(1);
  assert.equal(storage.getItem(), null);
  const vacio = semillaFriends(base);
  vacio.paquetes = [];
  const antes = JSON.stringify(vacio);
  storage.setItem(null, antes);
  assert.deepEqual(await repo.consultarCatalogoPaquetes(), []);
  assert.equal(storage.getItem(), antes);
});

test("UC6.3 refleja alta, modificación y eliminación en las operaciones de Maya y Mayerli", async () => {
  const repo = nuevo();
  repo.usarPerfil(4);
  const datos = {
    nombre: "Encuentro floral", descripcion: "Orquídeas para una reunión al aire libre", tipo_evento: "Reunión", estilo: "Natural",
    precio: 500, imagenes: [{ nombre: "flor.png", datos: "data:image/png;base64,AA" }],
    elementos: [{ tipo: "PLANTA", ref_id: 5, cantidad: 2 }],
  };
  const { paquete } = await repo.crearPaquete(datos);
  assert.deepEqual(ids(await repo.consultarCatalogoPaquetes({ evento: "Reunión" })), [paquete.id]);
  await repo.modificarPaquete(paquete.id, { ...datos, especificaciones: datos.descripcion, precio: 550 }, { version: paquete.version });
  assert.equal((await repo.detalleCatalogoPaquete(paquete.id)).precio, 550);
  await repo.eliminarPaquete(paquete.id, { version: paquete.version + 1 });
  await assert.rejects(repo.detalleCatalogoPaquete(paquete.id), campo("no_disponible"));
  const siguiente = await repo.crearPaquete(datos);
  assert.notEqual(siguiente.paquete.id, paquete.id);
});

test("UC6.3 los datos previos conservan el acceso al perfil Cliente y a las imágenes de demostración", async () => {
  const storage = almacenamiento();
  const antigua = semillaFriends(base);
  antigua.perfiles.pop();
  delete antigua.tareas[5].materiales[0].cantidad_usada;
  storage.setItem(null, JSON.stringify(antigua));
  const repo = createFriendsRepo(storage, { base });
  repo.usarPerfil(6);
  assert.equal(repo.perfilActual().rol, "cliente");
  assert.ok((await repo.consultarCatalogoPaquetes()).every((p) => p.imagenes[0]?.datos.endsWith(".jpg")));
  assert.equal(JSON.parse(storage.getItem()).perfiles.length, 5);
});
