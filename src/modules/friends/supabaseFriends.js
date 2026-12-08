/* Repositorio del Grupo Friends conectado a vivero-db (Supabase). BORRADOR.
 * Ofrece las mismas operaciones que repoFriends.js (datos de prueba) para que las pantallas no
 * cambien, pero cada operación llama a una función friends_* de supabase/borradores/rc2_26_friends.sql.
 * Solo se usa con VITE_FRIENDS_SUPABASE=1 en .env, después de que Franz aplique ese SQL.
 *
 * La base guarda los estados de otra forma; aquí se traducen a los de la aplicación:
 *   tarea   PENDIENTE sin trabajador → PENDIENTE_ASIGNACION · PENDIENTE → PENDIENTE
 *           EN_PROGRESO → EN_TRABAJO · COMPLETADA → COMPLETADO · CANCELADA → CANCELADA
 *   paquete sin asignación → DISPONIBLE · cotización ACEPTADA → ACEPTADO
 *           proyecto EN_PROGRESO → EN_EJECUCION · el resto de asignados → COTIZADO
 *
 * UC6.2 y UC6.6 usan supabase/borradores/rc2_28_friends_paquetes.sql.
 * Pendiente: imágenes de paquetes y el descuento de materiales al completar. */
import { filtrarCatalogo, motivoNoRetirarTarea } from "./reglasHugo.js";
import { cambiosDeTarea, validarAprobacion, validarAsignacion, validarEdicionTarea, validarPaquetePersonalizado } from "./reglasJose.js";
import {
  ESTADOS_ASIGNADOS,
  ESTADOS_PAQUETE,
  ESTADOS_TAREA,
  LIMITE_AUMENTO,
  ReglaError,
  TAREAS_POR_DIA,
  TIPOS_TRABAJO,
  aNumero,
  codigoTarea,
  costoReferencial,
  elegirAutomatico,
  especialidadCompatible,
  fecha,
  filtrarTareas,
  hoy,
  motivoNoEliminar,
  normalizar,
  paqueteDuplicado,
  precioSugerido,
  redondear,
  validarCambiosPaquete,
  validarNuevoPaquete,
  validarTarea,
  variacionCosto,
} from "./reglas.js";

/* ---------------------------- Traducción de estados ---------------------------- */

const TAREA_A_APP = { EN_PROGRESO: "EN_TRABAJO", COMPLETADA: "COMPLETADO", CANCELADA: "CANCELADA" };
const ACCION_A_BASE = { INICIAR: "INICIAR", COMPLETAR: "COMPLETAR", REABRIR: "REABRIR" };
// Motivo que se guarda cuando se actualiza un paquete del catálogo sin motivo escrito (la columna es obligatoria).
const MOTIVO_CAMBIO_CATALOGO = "Actualización del catálogo";
// Funciones que agrega el segundo borrador (consumo de materiales e imágenes de paquetes).
const FUNCIONES_RC2_27 = new Set(["friends_completar_tarea", "friends_guardar_imagenes"]);
// Funciones de UC6.2 y UC6.6 (José), en el borrador rc2_28.
const FUNCIONES_RC2_28 = new Set(["friends_datos_paquetes", "friends_asignaciones", "friends_disponibilidad", "friends_crear_personalizado",
  "friends_asignar_paquete", "friends_reenviar_cotizacion", "friends_aprobar_cotizacion"]);
// Bucket de Storage donde se guardan las imágenes de los paquetes (una carpeta por paquete).
const BUCKET_PAQUETES = "paquetes";
const EXTENSION_IMAGEN = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

/** Convierte la imagen leída en el formulario (data URL) en un archivo para subir a Storage. */
export function imagenParaSubir(imagen) {
  const coincide = /^data:([^;,]+);base64,(.*)$/s.exec(imagen?.datos ?? "");
  if (!coincide || !EXTENSION_IMAGEN[coincide[1]])
    throw new ReglaError(`«${imagen?.nombre ?? "La imagen"}» debe ser JPG, PNG o WEBP.`, "imagenes");
  const binario = atob(coincide[2]);
  const bytes = new Uint8Array(binario.length);
  for (let i = 0; i < binario.length; i += 1) bytes[i] = binario.charCodeAt(i);
  return { tipo: coincide[1], extension: EXTENSION_IMAGEN[coincide[1]], archivo: new Blob([bytes], { type: coincide[1] }) };
}

/** Estado de la tarea como lo entiende la aplicación. */
export function estadoTareaApp(estadoBase, trabajadorId) {
  if (estadoBase === "PENDIENTE") return trabajadorId == null ? "PENDIENTE_ASIGNACION" : "PENDIENTE";
  return TAREA_A_APP[estadoBase] ?? estadoBase;
}

/** Estado del paquete: sale de su asignación, de la última cotización y del proyecto. */
export function estadoPaqueteApp(asignacion) {
  if (!asignacion) return "DISPONIBLE";
  if (asignacion.proyecto_estado === "EN_PROGRESO") return "EN_EJECUCION";
  if (asignacion.cotizacion_estado === "ACEPTADA") return "ACEPTADO";
  return "COTIZADO";
}

/** La base pide un uuid como clave de reintento; otras claves se ignoran. */
const claveUuid = (clave) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(clave ?? "")) ? clave : null;

export function createFriendsSupabaseRepo(client) {
  let ultimaSucursal = null; // sucursal consultada en Visualizar trabajador (el detalle la reutiliza)
  let perfil = { id: "sesion", nombre: "Cargando…", rol: "sin-rol", sucursal_id: null, trabajador_id: null, sucursal: "" };

  /** Datos para paquetes; si dos clientes se llaman igual, se agrega su número para poder distinguirlos. */
  const datosPaquetes = async () => {
    const datos = await rpc("friends_datos_paquetes");
    const repetidos = new Map();
    for (const c of datos.clientes ?? []) repetidos.set(c.nombre, (repetidos.get(c.nombre) ?? 0) + 1);
    const clientes = (datos.clientes ?? []).map((c) => (repetidos.get(c.nombre) > 1 ? { ...c, nombre: `${c.nombre} (n.º ${c.id})` } : c));
    return { ...datos, clientes };
  };

  /** Indica en qué borrador está una función, para avisar cuál falta aplicar. */
  const borradorDe = (nombre) => {
    if (FUNCIONES_RC2_27.has(nombre)) return "rc2_27";
    if (FUNCIONES_RC2_28.has(nombre)) return "rc2_28";
    return "rc2_26";
  };

  /** Llama a una función de la base y convierte su error en un mensaje para la pantalla. */
  const rpc = async (nombre, args = {}) => {
    const { data, error } = await client.rpc(nombre, args);
    if (error) {
      if (error.code === "PGRST202")
        throw new ReglaError(`Falta aplicar en la base el borrador de Friends (${borradorDe(nombre)}).`, "pendiente");
      const campo = error.code === "40001" ? "version" : error.code === "42501" ? "permiso" : undefined;
      throw new ReglaError(error.message, campo);
    }
    return data;
  };

  /** Sube las imágenes a la carpeta del paquete y registra sus rutas en imagen_paquete. */
  const subirImagenes = async (paqueteId, archivos) => {
    if (!archivos.length) return rpc("friends_detalle_paquete", { p_paquete: Number(paqueteId) });
    const rutas = [];
    for (const [i, img] of archivos.entries()) {
      const ruta = `${paqueteId}/${i + 1}-${Date.now()}.${img.extension}`;
      const { error } = await client.storage.from(BUCKET_PAQUETES).upload(ruta, img.archivo, { contentType: img.tipo, upsert: false });
      if (error) throw new ReglaError(`El paquete se creó, pero la imagen ${i + 1} no se pudo subir: ${error.message}`, "imagenes");
      rutas.push(ruta);
    }
    return rpc("friends_guardar_imagenes", { p_paquete: Number(paqueteId), p_rutas: rutas });
  };

  /* ---------------------------- Filas para las pantallas ---------------------------- */

  const filaTarea = (t) => ({
    ...t,
    codigo: codigoTarea(t.id),
    tipo_trabajo: t.tipo,
    estado_base: t.estado,
    estado: estadoTareaApp(t.estado, t.trabajador_id),
    trabajador: t.trabajador_id == null ? null : t.trabajador,
    paquete_id: null,
    paquete: null,
    materiales: (t.materiales ?? []).map((m) => ({ ...m, cantidad_usada: m.utilizada ?? 0, desde_paquete: 0 })),
  });

  const urlImagen = (img) => client.storage?.from(img.bucket).getPublicUrl(img.ruta)?.data?.publicUrl ?? "";

  /** Cotización de la base como la usan las pantallas (BORRADOR = pendiente de envío). */
  // La base envía el código como "numero"; la pantalla lo muestra como "codigo".
  const cotizacionApp = (c) => ({ ...c, codigo: c.codigo ?? c.numero, estado: c.estado === "BORRADOR" ? "PENDIENTE_REENVIO" : c.estado === "ACEPTADA" ? "APROBADA" : c.estado });
  const conCodigo = (c) => c && { ...c, codigo: c.numero };

  /** Datos de asignación por paquete. Sin rc2_28 aplicado, las pantallas siguen funcionando sin ellos. */
  const asignaciones = async () => {
    try {
      return new Map((await rpc("friends_asignaciones")).map((a) => [a.paquete_id, a]));
    } catch (e) {
      if (e.campo === "pendiente") return new Map();
      throw e;
    }
  };

  const filaPaquete = (p, extra) => ({
    ...p,
    estado: estadoPaqueteApp(p.asignacion),
    estado_texto: ESTADOS_PAQUETE[estadoPaqueteApp(p.asignacion)],
    proyecto_id: p.asignacion?.proyecto_id ?? null,
    sucursal_id: p.asignacion?.sucursal_id ?? null,
    cliente_id: extra?.cliente_id ?? null,
    cliente: extra?.cliente ?? null,
    sucursal: extra?.sucursal ?? null,
    fecha_entrega: extra?.fecha_entrega ?? null,
    ubicacion: extra?.ubicacion ?? null,
    costo_referencial: costoReferencial(p.elementos, (el) => el.costo),
    imagenes: (p.imagenes ?? []).map((img, i) => ({ nombre: `${p.nombre} · foto ${i + 1}`, datos: urlImagen(img) })),
    // La reserva del paquete aún no se consume por tareas: lo consumido y liberado parte en 0.
    reservas: (extra?.reservas ?? []).map((r) => ({ ...r, consumida: r.consumida ?? r.utilizada ?? 0 })),
    cotizaciones: (extra?.cotizaciones ?? []).map(cotizacionApp),
  });

  /** Fila de trabajador con su disponibilidad para la fecha (misma regla que los datos de prueba). */
  const filaTrabajador = (t) => {
    const motivo = t.tareas_del_dia >= TAREAS_POR_DIA ? `Ya tiene ${t.tareas_del_dia} tareas ese día` : "";
    return { ...t, rol: t.rol ?? "jardinero", disponible_fecha: !motivo, motivo_no_disponible: motivo };
  };

  const trabajadores = async (sucursalId, fechaProgramada) =>
    (await rpc("friends_trabajadores", { p_sucursal: Number(sucursalId), p_fecha: fechaProgramada || null })).map(filaTrabajador);

  const detalle = async (id) => {
    const d = await rpc("friends_detalle_tarea", { p_tarea: Number(id) });
    return { ...filaTarea(d), historial: d.historial ?? [] };
  };

  const historialApp = (h) => ({
    ...h,
    estado_anterior: h.estado_anterior == null ? null : estadoTareaApp(h.estado_anterior, 0),
    estado_nuevo: estadoTareaApp(h.estado_nuevo, 0),
    sintetico: false,
  });

  /** Reglas de retiro de Hugo con los datos de la base. */
  const retiro = (t) => {
    const reservas = t.materiales.map((m) => ({ consumida: m.utilizada ?? 0 }));
    const historial = (t.historial ?? []).map(historialApp);
    return {
      cancelar: !motivoNoRetirarTarea(t, "CANCELAR"),
      eliminar: !motivoNoRetirarTarea(t, "ELIMINAR", historial, reservas),
    };
  };

  const esGestor = (sucursalId) =>
    perfil.rol === "administrador" || (perfil.rol === "supervisor" && perfil.sucursal_id === Number(sucursalId));

  const elementosCatalogo = () => rpc("friends_elementos");
  const costoCon = (catalogo) => (el) => {
    const lista = el.tipo === "PLANTA" ? catalogo.plantas : el.tipo === "MATERIAL" ? catalogo.materiales : catalogo.servicios;
    return lista.find((x) => x.id === Number(el.ref_id))?.costo;
  };
  const elementosParaBase = (elementos) =>
    elementos.filter((el) => el.ref_id).map((el) => ({ tipo: el.tipo, ref_id: Number(el.ref_id), cantidad: aNumero(el.cantidad) }));

  const primerError = (errores) => {
    const campo = Object.keys(errores)[0];
    if (campo) throw new ReglaError(errores[campo], campo, errores);
  };

  return {
    modo: "supabase",

    /* ---------------- Perfil: sale de la sesión, no hay «Probar como» ---------------- */
    async cargarPerfil() {
      const yo = await rpc("friends_yo");
      let sucursalId = yo.sucursal_id;
      let sucursal = "Todas";
      // El Administrador no tiene sucursal propia: las pantallas abren la primera que gestiona.
      if (["administrador", "supervisor"].includes(yo.rol)) {
        const c = await rpc("friends_catalogo_tarea", { p_sucursal: sucursalId });
        sucursalId = c.sucursal_id;
        sucursal = c.sucursales.find((s) => s.id === c.sucursal_id)?.nombre ?? sucursal;
      }
      perfil = { ...yo, sucursal_id: sucursalId, sucursal };
      return perfil;
    },
    perfilActual: () => ({ ...perfil }),
    async listarPerfiles() {
      return [{ ...perfil }];
    },
    usarPerfil() {},
    reiniciar() {
      throw new ReglaError("Con la base de datos real no se reinician los datos.");
    },

    /* ---------------- UC4.5 Visualizar Trabajador (Mayerli) ---------------- */
    async listarTrabajadores({ sucursal_id, fecha_programada, especialidad = "", soloDisponibles = false, cargaMaxima = "" } = {}) {
      ultimaSucursal = sucursal_id ?? perfil.sucursal_id;
      const lista = await trabajadores(ultimaSucursal, fecha_programada);
      return lista
        .filter((t) => !especialidad || t.especialidad === especialidad)
        .filter((t) => !soloDisponibles || t.disponible_fecha)
        .filter((t) => cargaMaxima === "" || cargaMaxima == null || t.carga <= Number(cargaMaxima))
        .sort((a, b) => Number(b.disponible_fecha) - Number(a.disponible_fecha) || a.carga - b.carga || a.nombre.localeCompare(b.nombre, "es"));
    },
    async detalleTrabajador(id, fecha_programada) {
      const fila = (await trabajadores(ultimaSucursal ?? perfil.sucursal_id, fecha_programada)).find((t) => t.id === Number(id));
      if (!fila) throw new ReglaError("El trabajador ya no se encuentra activo.");
      const tareas = (await rpc("friends_tareas")).map(filaTarea)
        .filter((t) => t.trabajador_id === fila.id && ["PENDIENTE", "EN_TRABAJO"].includes(t.estado))
        .map((t) => ({ id: t.id, codigo: t.codigo, tipo_trabajo: t.tipo_trabajo, descripcion: t.descripcion, fecha_programada: t.fecha_programada, estado: t.estado, prioridad: t.prioridad }));
      return { ...fila, fecha_ingreso: null, ausencias: [], tareas };
    },
    async verificarTrabajador(id, sucursal_id, fecha_programada) {
      const fila = (await trabajadores(sucursal_id, fecha_programada)).find((t) => t.id === Number(id));
      if (!fila) throw new ReglaError("El trabajador ya no se encuentra activo o pertenece a otra sucursal.", "trabajador_id");
      if (!fila.disponible_fecha) throw new ReglaError(`${fila.nombre} ya no puede seleccionarse para esa fecha: ${fila.motivo_no_disponible.toLowerCase()}.`, "trabajador_id");
      return fila;
    },

    /* ---------------- UC4.1 Registrar Tarea (Mayerli) ---------------- */
    async catalogoTarea(sucursal_id) {
      const c = await rpc("friends_catalogo_tarea", { p_sucursal: sucursal_id == null ? null : Number(sucursal_id) });
      return {
        ...c,
        tipos: Object.keys(TIPOS_TRABAJO),
        especialidades: [...new Set(Object.values(TIPOS_TRABAJO))],
        paquetes: [], // vincular una tarea a un paquete llega con UC6.6
      };
    },
    async registrarTarea(datos) {
      const errores = validarTarea(datos, hoy());
      primerError(errores);
      const sid = Number(datos.sucursal_id ?? perfil.sucursal_id);
      let elegido = null;
      if (datos.modo_asignacion === "MANUAL" || datos.modo_asignacion === "AUTOMATICA") {
        const candidatos = await trabajadores(sid, datos.fecha_programada);
        if (datos.modo_asignacion === "MANUAL") {
          elegido = candidatos.find((t) => t.id === Number(datos.trabajador_id));
          if (!elegido) throw new ReglaError("Selecciona un trabajador activo de la sucursal (Visualizar trabajador).", "trabajador_id");
          if (!elegido.disponible_fecha) throw new ReglaError(`${elegido.nombre} ya no está disponible para esa fecha. Elige otro trabajador.`, "trabajador_id");
          if (!especialidadCompatible(elegido, datos.tipo_trabajo))
            throw new ReglaError(`${elegido.nombre} no tiene la especialidad requerida (${TIPOS_TRABAJO[datos.tipo_trabajo]}).`, "trabajador_id");
        } else {
          elegido = elegirAutomatico(candidatos, datos.tipo_trabajo);
          if (!elegido)
            throw new ReglaError(`No hay trabajadores con la especialidad «${TIPOS_TRABAJO[datos.tipo_trabajo]}» disponibles el ${fecha(datos.fecha_programada)}. Cambia la fecha o registra la tarea sin trabajador.`, "sin_trabajador");
        }
      } else if (datos.modo_asignacion !== "SIN_TRABAJADOR") {
        throw new ReglaError("Elige cómo asignar al trabajador.", "modo_asignacion");
      }
      const t = await rpc("friends_registrar_tarea", {
        p_sucursal: sid, p_tipo: datos.tipo_trabajo, p_descripcion: normalizar(datos.descripcion), p_ubicacion: normalizar(datos.ubicacion),
        p_fecha: datos.fecha_programada, p_prioridad: datos.prioridad, p_empleado: elegido?.id ?? null,
        p_materiales: (datos.materiales ?? []).map((m) => ({ material_id: Number(m.material_id), cantidad: aNumero(m.cantidad) })),
        p_clave: claveUuid(datos.clave),
      });
      const fila = filaTarea(t);
      return {
        ...fila,
        repetida: !!t.repetida,
        notificacion: t.notificado ? "ENVIADA" : null,
        reservas: fila.materiales.map((m) => ({ material: m.material, desde_paquete: 0, reservado_nuevo: m.cantidad })),
      };
    },
    async listarTareas() {
      return (await rpc("friends_tareas")).map(filaTarea).sort((a, b) => b.id - a.id);
    },

    /* ---------------- UC4.2 Consultar Estado de Tarea (Maya) ---------------- */
    async consultarTareas(filtros = {}) {
      const tareas = (await rpc("friends_tareas")).map(filaTarea);
      return filtrarTareas(tareas, filtros).map((t) => (esGestor(t.sucursal_id)
        ? { ...t, puedeCancelar: !motivoNoRetirarTarea(t, "CANCELAR"), puedeEliminar: t.estado.startsWith("PENDIENTE") && t.version <= 1 }
        : t));
    },
    async opcionesConsulta() {
      const tareas = (await rpc("friends_tareas")).map(filaTarea);
      const vistos = new Map(tareas.filter((t) => t.trabajador_id != null).map((t) => [t.trabajador_id, t.trabajador]));
      return {
        estados: Object.keys(ESTADOS_TAREA),
        trabajadores: ["jardinero", "disenador"].includes(perfil.rol)
          ? []
          : [...vistos].map(([id, nombre]) => ({ id, nombre })).sort((a, b) => a.nombre.localeCompare(b.nombre, "es")),
        hay_sin_trabajador: tareas.some((t) => t.trabajador_id == null),
      };
    },
    async detalleTarea(id) {
      const t = await detalle(id);
      return { ...t, estado_actual: t.estado, historial: t.historial.map(historialApp) };
    },

    /* ---------------- UC4.3 Modificar / Reasignar Tarea (José) ---------------- */
    async leerTarea(id) {
      return detalle(id);
    },
    async datosEdicionTarea(id) {
      const t = await detalle(id);
      if (!esGestor(t.sucursal_id)) throw new ReglaError("Solo el Supervisor de la sucursal de la tarea (o el Administrador) puede modificarla.", "permiso");
      if (!["PENDIENTE_ASIGNACION", "PENDIENTE", "EN_TRABAJO"].includes(t.estado))
        throw new ReglaError(`La tarea ${t.codigo} está «${ESTADOS_TAREA[t.estado]}» y no puede modificarse.`, "estado");
      return { ...t, tipos: Object.keys(TIPOS_TRABAJO), puede_reasignar: t.estado !== "EN_TRABAJO", estado_texto: ESTADOS_TAREA[t.estado] };
    },
    async candidatosReasignacion(id, fecha_programada, tipo_trabajo) {
      const t = await detalle(id);
      const lista = await trabajadores(t.sucursal_id, fecha_programada ?? t.fecha_programada);
      return lista
        .map((x) => ({ ...x, es_actual: x.id === t.trabajador_id, especialidad_ok: especialidadCompatible(x, tipo_trabajo ?? t.tipo_trabajo) }))
        .sort((a, b) => Number(b.es_actual) - Number(a.es_actual) || a.nombre.localeCompare(b.nombre, "es"));
    },
    async modificarTarea(id, datos, { version } = {}) {
      const t = await detalle(id);
      primerError(validarEdicionTarea(datos, t, hoy()));
      const nuevo = datos.trabajador_id === "" || datos.trabajador_id == null ? null : Number(datos.trabajador_id);
      const cambios = cambiosDeTarea(t, { ...datos, trabajador_id: nuevo });
      if (!cambios.length) throw new ReglaError("No hay cambios que guardar.", "sin_cambios");
      const r = await rpc("friends_modificar_tarea", {
        p_tarea: Number(id), p_version: version == null ? null : Number(version), p_tipo: datos.tipo_trabajo,
        p_descripcion: normalizar(datos.descripcion), p_ubicacion: normalizar(datos.ubicacion), p_fecha: datos.fecha_programada,
        p_prioridad: datos.prioridad, p_empleado: nuevo, p_motivo: normalizar(datos.motivo) || null,
      });
      return { tarea: filaTarea(r), cambios, reasignada: nuevo !== t.trabajador_id && t.trabajador_id != null, notificaciones: [] };
    },
    async cambiarEstadoTarea(id, accion, datos = {}, { version } = {}) {
      if (!ACCION_A_BASE[accion]) throw new ReglaError("Acción de estado desconocida.", "accion");
      if (accion === "COMPLETAR") {
        // Completar guarda el consumo real de cada material, cierra las reservas y marca la tarea
        // como completada en una sola transacción de la base (acuerdo con Mapache).
        const usados = (datos.materiales_usados ?? []).map((u) => ({ material_id: Number(u.material_id), cantidad: aNumero(u.cantidad) }));
        const invalido = usados.find((u) => !Number.isFinite(u.cantidad) || u.cantidad < 0);
        if (invalido) throw new ReglaError("La cantidad usada de cada material debe ser un número igual o mayor que 0.", "materiales_usados");
        const r = await rpc("friends_completar_tarea", {
          p_tarea: Number(id), p_version: version == null ? null : Number(version), p_materiales: usados.map((u) => ({ ...u, cantidad: redondear(u.cantidad) })),
        });
        return { tarea: filaTarea(r) };
      }
      const r = await rpc("friends_cambiar_estado_tarea", {
        p_tarea: Number(id), p_version: version == null ? null : Number(version), p_accion: ACCION_A_BASE[accion], p_motivo: normalizar(datos.motivo) || null,
      });
      return { tarea: filaTarea(r) };
    },

    /* ---------------- UC4.4 Cancelar / Eliminar Tarea (Hugo) ---------------- */
    async accionesRetiroTarea(id) {
      const t = await detalle(id);
      return { ...t, materiales: t.materiales.map((m) => ({ ...m, liberada: redondear(m.cantidad - (m.utilizada ?? 0)), devuelta_al_paquete: 0 })), ...retiro(t) };
    },
    async cancelarTarea(id, datos = {}, { version, confirmar } = {}) {
      if (!normalizar(datos.motivo)) throw new ReglaError("Indica el motivo de cancelación.", "motivo");
      if (confirmar !== true) throw new ReglaError("Confirma la operación para continuar.", "confirmar");
      await rpc("friends_cambiar_estado_tarea", { p_tarea: Number(id), p_version: Number(version), p_accion: "CANCELAR", p_motivo: normalizar(datos.motivo) });
      return { id: Number(id), codigo: codigoTarea(id), notificaciones: [] };
    },
    async eliminarTarea(id, { version, confirmar } = {}) {
      if (confirmar !== true) throw new ReglaError("Confirma la operación para continuar.", "confirmar");
      await rpc("friends_eliminar_tarea", { p_tarea: Number(id), p_version: Number(version) });
      return { id: Number(id), codigo: codigoTarea(id), notificaciones: [] };
    },
    async bitacoraRetiroTareas() {
      const filas = await rpc("friends_bitacora_retiros");
      // La bitácora de la base no trae el motivo: para cada cancelación se toma del historial de la
      // tarea (último cambio a CANCELADA). Una tarea eliminada ya no tiene historial ni motivo.
      const motivoCancelacion = async (tareaId) => {
        try {
          const d = await rpc("friends_detalle_tarea", { p_tarea: Number(tareaId) });
          const cancelaciones = (d.historial ?? []).filter((h) => h.estado_nuevo === "CANCELADA");
          return cancelaciones.length ? cancelaciones[cancelaciones.length - 1].motivo ?? "" : "";
        } catch {
          return "";
        }
      };
      return Promise.all(filas.map(async (b) => {
        const accion = b.accion === "DELETE" ? "ELIMINAR" : "CANCELAR";
        return {
          id: b.id, codigo: codigoTarea(b.tarea_id), descripcion: b.descripcion, accion,
          motivo: b.motivo ?? (accion === "CANCELAR" ? await motivoCancelacion(b.tarea_id) : ""), usuario: b.usuario, fecha: b.fecha,
        };
      }));
    },

    /* ---------------- Notificaciones ---------------- */
    async listarNotificaciones() {
      // La base solo devuelve las notificaciones propias: el destinatario es la persona con sesión.
      // destinatario_tipo lo usa la tabla de avisos ("Para: Nombre (jardinero)").
      return (await rpc("friends_mis_notificaciones")).map((n) => ({
        ...n, estado: "ENVIADA", destinatario: perfil?.nombre ?? "", destinatario_tipo: (perfil?.rol ?? "usuario").toUpperCase(), enviada_en: n.fecha,
      }));
    },
    async reenviarPendientes() {
      return 0; // en la base las notificaciones se guardan al instante: no quedan pendientes
    },

    /* ---------------- UC6.4 Modificar Paquete (Mayerli) ---------------- */
    async listarPaquetes() {
      const [lista, extras] = await Promise.all([rpc("friends_paquetes"), asignaciones()]);
      return lista.map((p) => filaPaquete(p, extras.get(p.id)));
    },
    async detallePaquete(id) {
      const [p, extras] = await Promise.all([rpc("friends_detalle_paquete", { p_paquete: Number(id) }), asignaciones()]);
      return { ...filaPaquete(p, extras.get(p.id)), auditoria: p.auditoria ?? [] };
    },
    async catalogoElementos() {
      return elementosCatalogo();
    },
    async previsualizarCambios(id, datos) {
      const [p, catalogo] = await Promise.all([rpc("friends_detalle_paquete", { p_paquete: Number(id) }), elementosCatalogo()]);
      const fila = filaPaquete(p);
      const costoAnterior = fila.costo_referencial;
      const costoNuevo = costoReferencial(elementosParaBase(datos.elementos ?? []), costoCon(catalogo));
      const variacion = variacionCosto(costoAnterior, costoNuevo);
      return {
        costo_anterior: costoAnterior, costo_nuevo: costoNuevo, variacion, alerta_aumento: variacion > LIMITE_AUMENTO,
        precio_anterior: fila.precio, precio_sugerido: precioSugerido(fila.precio, costoAnterior, costoNuevo),
        asignado: ESTADOS_ASIGNADOS.includes(fila.estado), reservas: [],
      };
    },
    async modificarPaquete(id, datos, { version, confirmaAumento = false } = {}) {
      const [p, catalogo] = await Promise.all([rpc("friends_detalle_paquete", { p_paquete: Number(id) }), elementosCatalogo()]);
      const fila = filaPaquete(p);
      primerError(validarCambiosPaquete(datos, { enEjecucion: fila.estado === "EN_EJECUCION", asignado: false }));
      const elementos = elementosParaBase(datos.elementos);
      const costoNuevo = costoReferencial(elementos, costoCon(catalogo));
      const variacion = variacionCosto(fila.costo_referencial, costoNuevo);
      if (variacion > LIMITE_AUMENTO && !confirmaAumento)
        throw new ReglaError(`El costo del paquete aumenta ${Math.round(variacion * 100)} % (de ${fila.costo_referencial} a ${costoNuevo}). Confirma si deseas continuar.`,
          "aumento", { variacion, costoAnterior: fila.costo_referencial, costoNuevo });
      const r = await rpc("friends_modificar_paquete", {
        p_paquete: Number(id), p_version: version == null ? null : Number(version), p_nombre: normalizar(datos.nombre),
        p_especificaciones: normalizar(datos.especificaciones), p_precio: redondear(aNumero(datos.precio)), p_elementos: elementos,
        // registro_modificacion.motivo es obligatorio en la base; los paquetes del catálogo no piden motivo.
        p_motivo: normalizar(datos.motivo) || MOTIVO_CAMBIO_CATALOGO,
      });
      return { paquete: filaPaquete(r), costo_anterior: fila.costo_referencial, costo_nuevo: costoNuevo, cotizacion: null, notificacion: null, reservas: [] };
    },

    /* ---------------- UC6.1 Crear Paquete y UC6.5 Eliminar Paquete (Maya) ---------------- */
    async costoNuevoPaquete(elementos = []) {
      return costoReferencial(elementosParaBase(elementos).filter((el) => Number.isFinite(el.cantidad)), costoCon(await elementosCatalogo()));
    },
    async crearPaquete(datos, { confirmaPrecioBajo = false, clave = null } = {}) {
      primerError(validarNuevoPaquete(datos));
      const [catalogo, existentes] = await Promise.all([elementosCatalogo(), rpc("friends_paquetes")]);
      const elementos = elementosParaBase(datos.elementos);
      const nuevo = { nombre: normalizar(datos.nombre), tipo_evento: normalizar(datos.tipo_evento), estilo: normalizar(datos.estilo), elementos };
      const igual = paqueteDuplicado(nuevo, existentes);
      if (igual)
        throw new ReglaError(`Ya existe un paquete con características similares: «${igual.nombre}». Cambia el nombre o los elementos, o cancela la creación.`, "duplicado", { id: igual.id, nombre: igual.nombre });
      const costo = costoReferencial(elementos, costoCon(catalogo));
      const precio = redondear(aNumero(datos.precio));
      if (precio < costo && !confirmaPrecioBajo)
        throw new ReglaError(`El precio (Bs ${precio.toFixed(2)}) es menor que el costo referencial del paquete (Bs ${costo.toFixed(2)}). Modifica el precio o confirma que deseas mantenerlo.`, "precio_bajo", { precio, costo });
      // Las imágenes se convierten antes de crear el paquete: si alguna no sirve, no se crea nada.
      const archivos = (datos.imagenes ?? []).map(imagenParaSubir);
      const r = await rpc("friends_crear_paquete", {
        p_nombre: nuevo.nombre, p_tipo_evento: nuevo.tipo_evento, p_estilo: nuevo.estilo, p_descripcion: normalizar(datos.descripcion),
        p_precio: precio, p_elementos: elementos, p_clave: claveUuid(clave),
      });
      const conImagenes = r.repetido ? r : await subirImagenes(r.id, archivos);
      return { paquete: filaPaquete(conImagenes), costo, precio_menor_al_costo: precio < costo, repetido: !!r.repetido };
    },
    async verificarEliminacion(id) {
      const fila = filaPaquete(await rpc("friends_detalle_paquete", { p_paquete: Number(id) }));
      const motivo = motivoNoEliminar(fila, { tareas: 0, reservas: 0 });
      return { id: fila.id, nombre: fila.nombre, version: fila.version, puede: !motivo, motivo };
    },
    async eliminarPaquete(id, { version } = {}) {
      return rpc("friends_eliminar_paquete", { p_paquete: Number(id), p_version: version == null ? null : Number(version) });
    },

    /* ---------------- UC6.3 Catálogo para el Cliente (Hugo) ---------------- */
    async consultarCatalogoPaquetes(filtros) {
      const lista = (await rpc("friends_catalogo_paquetes")).map((p) => ({
        id: p.id, nombre: p.nombre, descripcion: p.descripcion, tipo_evento: p.tipo_evento, estilo: p.estilo, precio: p.precio,
        imagenes: p.imagenes.map((img, i) => ({ nombre: `${p.nombre} · foto ${i + 1}`, datos: urlImagen(img) })),
      }));
      return filtrarCatalogo(lista, filtros);
    },
    async detalleCatalogoPaquete(id) {
      const p = (await rpc("friends_catalogo_paquetes")).find((x) => x.id === Number(id));
      if (!p) throw new ReglaError("Este paquete ya no está disponible en el catálogo.", "no_disponible");
      return { ...p, imagenes: p.imagenes.map((img, i) => ({ nombre: `${p.nombre} · foto ${i + 1}`, datos: urlImagen(img) })) };
    },

    /* ---------------- UC6.2 Crear Paquete Personalizado (José) · rc2_28 ---------------- */
    async sucursalesParaPaquetes() {
      const { sucursales } = await datosPaquetes();
      const propia = sucursales.find((s) => s.id === perfil.sucursal_id);
      return { sucursales, sucursal_id: (propia ?? sucursales[0])?.id };
    },
    async buscarClientes(texto = "") {
      const { clientes } = await datosPaquetes();
      const q = normalizar(texto).toLocaleLowerCase("es");
      return clientes.filter((c) => !q || c.nombre.toLocaleLowerCase("es").includes(q));
    },
    async previsualizarPersonalizado({ elementos = [], sucursal_id } = {}) {
      const lista = elementosParaBase(elementos).filter((el) => Number.isFinite(el.cantidad));
      return {
        costo: costoReferencial(lista, costoCon(await elementosCatalogo())),
        reservas: sucursal_id ? await rpc("friends_disponibilidad", { p_sucursal: Number(sucursal_id), p_elementos: lista }) : [],
      };
    },
    async crearPaquetePersonalizado(datos, { clave = null, confirmaPrecioBajo = false } = {}) {
      primerError(validarPaquetePersonalizado(datos, hoy()));
      const { costo, reservas } = await this.previsualizarPersonalizado(datos);
      const precio = redondear(aNumero(datos.precio));
      if (precio < costo && !confirmaPrecioBajo)
        throw new ReglaError(`El precio (Bs ${precio.toFixed(2)}) es menor que el costo referencial (Bs ${costo.toFixed(2)}). Modifica el precio o confirma que deseas mantenerlo.`, "precio_bajo", { precio, costo });
      const r = await rpc("friends_crear_personalizado", {
        p_nombre: normalizar(datos.nombre), p_tipo_evento: normalizar(datos.tipo_evento), p_estilo: normalizar(datos.estilo),
        p_descripcion: normalizar(datos.descripcion), p_cliente: Number(datos.cliente_id), p_sucursal: Number(datos.sucursal_id),
        p_ubicacion: normalizar(datos.ubicacion), p_fecha: datos.fecha_entrega, p_precio: precio,
        p_elementos: elementosParaBase(datos.elementos), p_clave: claveUuid(clave),
      });
      const paquete = await this.detallePaquete(r.paquete_id);
      return {
        paquete, costo, reservas, repetido: !!r.repetido,
        cotizacion: conCodigo(paquete.cotizaciones.at(-1)), notificacion: r.notificado ? "ENVIADA" : "PENDIENTE",
      };
    },
    async reenviarCotizacion(paqueteId) {
      return rpc("friends_reenviar_cotizacion", { p_paquete: Number(paqueteId) });
    },

    /* ---------------- UC6.6 Asignar Paquete a Cliente / Proyecto (José) · rc2_28 ---------------- */
    async datosAsignacion(paqueteId) {
      const [paquete, datos] = await Promise.all([this.detallePaquete(paqueteId), datosPaquetes()]);
      return { paquete, ...datos };
    },
    async previsualizarAsignacion(paqueteId, { sucursal_id } = {}) {
      const paquete = await this.detallePaquete(paqueteId);
      const reutiliza = paquete.estado !== "DISPONIBLE";
      return {
        reutiliza,
        reservas: !reutiliza && sucursal_id
          ? await rpc("friends_disponibilidad", { p_sucursal: Number(sucursal_id), p_elementos: elementosParaBase(paquete.elementos) })
          : [],
      };
    },
    async asignarPaquete(paqueteId, datos, { clave = null } = {}) {
      primerError(validarAsignacion(datos, hoy()));
      const { reservas } = await this.previsualizarAsignacion(paqueteId, datos);
      const r = await rpc("friends_asignar_paquete", {
        p_paquete: Number(paqueteId), p_cliente: Number(datos.cliente_id), p_proyecto: datos.proyecto_id ? Number(datos.proyecto_id) : null,
        p_sucursal: Number(datos.sucursal_id), p_ubicacion: normalizar(datos.ubicacion), p_fecha: datos.fecha_entrega, p_clave: claveUuid(clave),
      });
      const paquete = await this.detallePaquete(r.paquete_id);
      if (r.reutilizado) return { paquete, reutilizado: true, actualizado: !!r.actualizado };
      return { paquete, reservas, reutilizado: false, cotizacion: conCodigo(paquete.cotizaciones.at(-1)), notificacion: r.notificado ? "ENVIADA" : "PENDIENTE" };
    },
    async cotizacionVigente(paqueteId) {
      const ultima = (await this.detallePaquete(paqueteId)).cotizaciones.at(-1);
      return ultima ? { ...conCodigo(ultima), vigente: ["ENVIADA", "PENDIENTE_REENVIO"].includes(ultima.estado) } : null;
    },
    async registrarAprobacion(paqueteId, datos, { version } = {}) {
      primerError(validarAprobacion(datos));
      const r = await rpc("friends_aprobar_cotizacion", {
        p_paquete: Number(paqueteId), p_version: version == null ? null : Number(version),
        p_cotizacion: datos.cotizacion_id ?? null, p_evidencia: normalizar(datos.evidencia),
      });
      return { paquete: await this.detallePaquete(paqueteId), cotizacion: { id: r.cotizacion_id, codigo: r.codigo } };
    },
  };
}
