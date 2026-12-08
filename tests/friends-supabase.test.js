/* Pruebas del repositorio de Friends conectado a vivero-db (borrador rc2_26).
 * No usan la base real: un cliente falso registra qué función se llamó y con qué datos. */
import test from "node:test";
import assert from "node:assert/strict";
import { createFriendsSupabaseRepo, estadoPaqueteApp, estadoTareaApp, imagenParaSubir } from "../src/modules/friends/supabaseFriends.js";

/** Cliente falso: responde según el nombre de la función y guarda cada llamada. */
function clienteFalso(respuestas = {}) {
  const llamadas = [];
  return {
    llamadas,
    async rpc(nombre, args) {
      llamadas.push({ nombre, args });
      const r = respuestas[nombre];
      if (r instanceof Error) return { data: null, error: { code: r.code, message: r.message } };
      return { data: typeof r === "function" ? r(args) : r ?? null, error: null };
    },
  };
}

const manana = () => {
  const d = new Date(Date.now() + 86400000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const filaBase = (extra = {}) => ({
  id: 7, sucursal_id: 8, sucursal: "Sucursal Demo", tipo: "Riego", descripcion: "Regar", ubicacion: "Jardín",
  fecha_programada: manana(), prioridad: "MEDIA", estado: "PENDIENTE", trabajador_id: null, trabajador: "",
  version: 1, materiales: [], ...extra,
});

test("estados de tarea: la base se traduce a los estados de la aplicación", () => {
  assert.equal(estadoTareaApp("PENDIENTE", null), "PENDIENTE_ASIGNACION");
  assert.equal(estadoTareaApp("PENDIENTE", 3), "PENDIENTE");
  assert.equal(estadoTareaApp("EN_PROGRESO", 3), "EN_TRABAJO");
  assert.equal(estadoTareaApp("COMPLETADA", 3), "COMPLETADO");
  assert.equal(estadoTareaApp("CANCELADA", null), "CANCELADA");
});

test("estados de paquete: salen de la asignación, la cotización y el proyecto", () => {
  assert.equal(estadoPaqueteApp(null), "DISPONIBLE");
  assert.equal(estadoPaqueteApp({ cotizacion_estado: "ENVIADA" }), "COTIZADO");
  assert.equal(estadoPaqueteApp({ cotizacion_estado: "ACEPTADA" }), "ACEPTADO");
  assert.equal(estadoPaqueteApp({ cotizacion_estado: "ACEPTADA", proyecto_estado: "EN_PROGRESO" }), "EN_EJECUCION");
});

test("UC4.1: registrar sin trabajador envía los datos limpios a friends_registrar_tarea", async () => {
  const cliente = clienteFalso({ friends_registrar_tarea: () => filaBase() });
  const repo = createFriendsSupabaseRepo(cliente);
  const r = await repo.registrarTarea({
    sucursal_id: 8, tipo_trabajo: "Riego", descripcion: "  Regar   el jardín ", ubicacion: "Jardín", fecha_programada: manana(),
    prioridad: "MEDIA", modo_asignacion: "SIN_TRABAJADOR", materiales: [{ material_id: "11", cantidad: "2,5" }], clave: "no-es-uuid",
  });
  const llamada = cliente.llamadas.find((x) => x.nombre === "friends_registrar_tarea");
  assert.equal(llamada.args.p_descripcion, "Regar el jardín");
  assert.equal(llamada.args.p_empleado, null);
  assert.deepEqual(llamada.args.p_materiales, [{ material_id: 11, cantidad: 2.5 }]);
  assert.equal(llamada.args.p_clave, null, "una clave que no es uuid no se envía");
  assert.equal(r.estado, "PENDIENTE_ASIGNACION");
  assert.equal(r.codigo, "TAR-00007");
});

test("UC4.1: los datos inválidos no llegan a la base", async () => {
  const cliente = clienteFalso();
  const repo = createFriendsSupabaseRepo(cliente);
  await assert.rejects(() => repo.registrarTarea({ tipo_trabajo: "Riego", modo_asignacion: "SIN_TRABAJADOR" }), { campo: "descripcion" });
  assert.equal(cliente.llamadas.length, 0);
});

test("UC4.1 automática: elige al trabajador disponible de menor carga con la especialidad", async () => {
  const cliente = clienteFalso({
    friends_trabajadores: [
      { id: 1, nombre: "Ana", especialidad: "Riego", carga: 3, tareas_del_dia: 0 },
      { id: 2, nombre: "Beto", especialidad: "Riego", carga: 1, tareas_del_dia: 2 },
      { id: 3, nombre: "Ciro", especialidad: "Riego", carga: 2, tareas_del_dia: 1 },
    ],
    friends_registrar_tarea: (args) => filaBase({ trabajador_id: args.p_empleado, trabajador: "Ciro" }),
  });
  const repo = createFriendsSupabaseRepo(cliente);
  const r = await repo.registrarTarea({
    sucursal_id: 8, tipo_trabajo: "Riego", descripcion: "Regar", ubicacion: "Jardín", fecha_programada: manana(),
    prioridad: "ALTA", modo_asignacion: "AUTOMATICA", materiales: [],
  });
  // Beto tiene menos carga, pero ya tiene 2 tareas ese día: no está disponible.
  assert.equal(cliente.llamadas.at(-1).args.p_empleado, 3);
  assert.equal(r.estado, "PENDIENTE");
});

test("sin el SQL aplicado se avisa que falta el borrador rc2_26", async () => {
  const error = Object.assign(new Error("Could not find the function"), { code: "PGRST202" });
  const repo = createFriendsSupabaseRepo(clienteFalso({ friends_tareas: error }));
  await assert.rejects(() => repo.consultarTareas(), /borrador de Friends \(rc2_26\)/);
});

test("un cambio simultáneo (40001) se marca como error de versión", async () => {
  const error = Object.assign(new Error("Otra persona modificó la tarea"), { code: "40001" });
  const repo = createFriendsSupabaseRepo(clienteFalso({ friends_cambiar_estado_tarea: error }));
  await assert.rejects(() => repo.cambiarEstadoTarea(7, "INICIAR", {}, { version: 1 }), { campo: "version" });
});

test("UC6.3: el catálogo del cliente filtra y nunca trae el costo", async () => {
  const repo = createFriendsSupabaseRepo(clienteFalso({
    friends_catalogo_paquetes: [
      { id: 1, nombre: "Boda clásica", descripcion: "Flores blancas", tipo_evento: "Boda", estilo: "Clásico", precio: 900, imagenes: [], elementos: [] },
      { id: 2, nombre: "Cumple", descripcion: "Globos y plantas", tipo_evento: "Cumpleaños", estilo: "Moderno", precio: 300, imagenes: [], elementos: [] },
    ],
  }));
  const lista = await repo.consultarCatalogoPaquetes({ evento: "Boda" });
  assert.deepEqual(lista.map((p) => p.id), [1]);
  assert.equal("costo_referencial" in lista[0], false);
});

test("UC6.2 y UC6.6: sin rc2_28 aplicado avisan, y la lista de paquetes sigue funcionando", async () => {
  const cliente = { rpc: async (nombre) => (nombre === "friends_paquetes"
    ? { data: [{ id: 1, nombre: "Boda", precio: 10, elementos: [], asignacion: null }], error: null }
    : { data: null, error: { code: "PGRST202", message: "no existe" } }) };
  const repo = createFriendsSupabaseRepo(cliente);
  assert.equal((await repo.listarPaquetes())[0].estado, "DISPONIBLE");
  await assert.rejects(() => repo.sucursalesParaPaquetes(), { campo: "pendiente", message: /(rc2_28)/ });
});

test("UC6.6: el paquete asignado muestra cliente, fecha y cotización pendiente de reenvío", async () => {
  const respuestas = {
    friends_paquetes: [{ id: 5, nombre: "Boda", precio: 100, elementos: [], asignacion: { proyecto_id: 3, cotizacion_estado: "BORRADOR" } }],
    friends_asignaciones: [{ paquete_id: 5, cliente_id: 1, cliente: "Ana", fecha_entrega: "2030-01-01", cotizaciones: [{ id: 9, version: 1, numero: "COT-0005-v1", estado: "BORRADOR" }], reservas: [{ id: 4, material: "Sustrato", cantidad: 1, estado: "ACTIVA" }] }],
  };
  const repo = createFriendsSupabaseRepo({ rpc: async (nombre) => ({ data: respuestas[nombre], error: null }) });
  const [p] = await repo.listarPaquetes();
  assert.equal(p.estado, "COTIZADO");
  assert.equal(p.cliente, "Ana");
  assert.equal(p.cotizaciones.at(-1).estado, "PENDIENTE_REENVIO");
  assert.equal(p.cotizaciones.at(-1).codigo, "COT-0005-v1");
  assert.equal(p.reservas[0].consumida, 0);
});

test("notificaciones: traen el destinatario y su tipo para la tabla de avisos", async () => {
  const cliente = clienteFalso({
    friends_yo: { id: "u1", nombre: "Jardinero Demo Friends", rol: "jardinero", sucursal_id: 8 },
    friends_mis_notificaciones: [{ id: 1, mensaje: "Tienes una tarea nueva", fecha: "2026-12-06T18:00:00Z", medio: "APP", leida: false }],
  });
  const repo = createFriendsSupabaseRepo(cliente);
  await repo.cargarPerfil();
  const [aviso] = await repo.listarNotificaciones();
  assert.equal(aviso.destinatario, "Jardinero Demo Friends");
  assert.equal(aviso.destinatario_tipo, "JARDINERO");
  assert.equal(aviso.estado, "ENVIADA");
});

test("UC4.3 completar: envía lo realmente usado a friends_completar_tarea (una sola transacción)", async () => {
  const cliente = clienteFalso({ friends_completar_tarea: filaBase({ estado: "COMPLETADA", trabajador_id: 3, trabajador: "Jardinero" }) });
  const repo = createFriendsSupabaseRepo(cliente);
  const r = await repo.cambiarEstadoTarea(7, "COMPLETAR", { materiales_usados: [{ material_id: "12", cantidad: "3" }] }, { version: 2 });
  assert.equal(r.tarea.estado, "COMPLETADO");
  assert.equal(cliente.llamadas.length, 1);
  assert.deepEqual(cliente.llamadas[0], {
    nombre: "friends_completar_tarea",
    args: { p_tarea: 7, p_version: 2, p_materiales: [{ material_id: 12, cantidad: 3 }] },
  });
});

test("UC4.3 completar: una cantidad negativa no llega a la base", async () => {
  const cliente = clienteFalso();
  const repo = createFriendsSupabaseRepo(cliente);
  await assert.rejects(() => repo.cambiarEstadoTarea(7, "COMPLETAR", { materiales_usados: [{ material_id: 12, cantidad: "-1" }] }, { version: 2 }), /igual o mayor que 0/);
  assert.equal(cliente.llamadas.length, 0);
});

test("sin el segundo borrador se avisa que falta rc2_27", async () => {
  const error = Object.assign(new Error("Could not find the function"), { code: "PGRST202" });
  const repo = createFriendsSupabaseRepo(clienteFalso({ friends_completar_tarea: error }));
  await assert.rejects(() => repo.cambiarEstadoTarea(7, "COMPLETAR", {}, { version: 2 }), /borrador de Friends \(rc2_27\)/);
});

test("imágenes: solo JPG, PNG o WEBP se convierten para subir", () => {
  const png = imagenParaSubir({ nombre: "a.png", datos: "data:image/png;base64,iVBORw0KGgo=" });
  assert.equal(png.extension, "png");
  assert.equal(png.archivo.type, "image/png");
  assert.ok(png.archivo.size > 0);
  assert.throws(() => imagenParaSubir({ nombre: "a.gif", datos: "data:image/gif;base64,R0lGOD==" }), /JPG, PNG o WEBP/);
});

test("UC6.1 crear paquete: sube las imágenes a la carpeta del paquete y registra sus rutas", async () => {
  const subidas = [];
  const fila = { id: 41, nombre: "Boda verde", tipo_evento: "Boda", estilo: "Rústico", precio: 50, elementos: [], imagenes: [] };
  const cliente = clienteFalso({
    friends_elementos: { plantas: [{ id: 10, nombre: "Lavanda", costo: 10 }], materiales: [], servicios: [] },
    friends_paquetes: [],
    friends_crear_paquete: fila,
    friends_guardar_imagenes: (args) => ({ ...fila, imagenes: args.p_rutas.map((ruta) => ({ bucket: "paquetes", ruta })) }),
  });
  cliente.storage = {
    from: (bucket) => ({
      async upload(ruta, archivo, opciones) { subidas.push({ bucket, ruta, tipo: opciones.contentType }); return { data: { path: ruta }, error: null }; },
      getPublicUrl: (ruta) => ({ data: { publicUrl: `https://ejemplo/${bucket}/${ruta}` } }),
    }),
  };
  const repo = createFriendsSupabaseRepo(cliente);
  const r = await repo.crearPaquete({
    nombre: "Boda verde", tipo_evento: "Boda", estilo: "Rústico", descripcion: "Prueba", precio: "50",
    elementos: [{ tipo: "PLANTA", ref_id: "10", cantidad: "2" }],
    imagenes: [{ nombre: "foto.png", datos: "data:image/png;base64,iVBORw0KGgo=" }],
  });
  assert.equal(subidas.length, 1);
  assert.equal(subidas[0].bucket, "paquetes");
  assert.match(subidas[0].ruta, /^41\/1-\d+\.png$/);
  const guardar = cliente.llamadas.find((l) => l.nombre === "friends_guardar_imagenes");
  assert.deepEqual(guardar.args, { p_paquete: 41, p_rutas: [subidas[0].ruta] });
  assert.equal(r.paquete.imagenes.length, 1);
});

test("UC4.4 bitácora: la cancelación muestra el motivo guardado en el historial de la tarea", async () => {
  const cliente = clienteFalso({
    friends_bitacora_retiros: [
      { id: 1, tarea_id: "5", accion: "UPDATE", descripcion: "Regar", usuario: "Admin", fecha: "2026-12-06" },
      { id: 2, tarea_id: "9", accion: "DELETE", descripcion: "Podar", usuario: "Admin", fecha: "2026-12-06" },
    ],
    friends_detalle_tarea: () => filaBase({ historial: [
      { estado_nuevo: "PENDIENTE", motivo: "Registro de la tarea" },
      { estado_nuevo: "CANCELADA", motivo: "Lluvia toda la semana" },
    ] }),
  });
  const repo = createFriendsSupabaseRepo(cliente);
  const [cancelada, eliminada] = await repo.bitacoraRetiroTareas();
  assert.equal(cancelada.accion, "CANCELAR");
  assert.equal(cancelada.motivo, "Lluvia toda la semana");
  assert.equal(eliminada.accion, "ELIMINAR");
  assert.equal(eliminada.motivo, "");
  assert.equal(cliente.llamadas.filter((l) => l.nombre === "friends_detalle_tarea").length, 1);
});

test("UC6.2: clientes con el mismo nombre se distinguen por su número", async () => {
  const repo = createFriendsSupabaseRepo(clienteFalso({
    friends_datos_paquetes: { sucursales: [], proyectos: [], clientes: [{ id: 2, nombre: "Cliente" }, { id: 3, nombre: "Cliente" }, { id: 6, nombre: "Ana Pérez" }] },
  }));
  const lista = await repo.buscarClientes("");
  assert.deepEqual(lista.map((c) => c.nombre), ["Cliente (n.º 2)", "Cliente (n.º 3)", "Ana Pérez"]);
});
