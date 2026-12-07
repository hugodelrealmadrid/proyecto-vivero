/* Repositorio del Grupo Friends con datos de prueba (Módulo 4 Tareas y Módulo 6 Paquetes).
 * Guarda los datos en localStorage del navegador (o en memoria durante las pruebas automáticas).
 * Cada operación que escribe se ejecuta dentro de transaccion(): si algo falla a mitad de camino
 * se restaura la copia anterior, así se cumple el "todo o nada" que piden los casos de uso.
 *
 * Parte de Mayerli Quinteros Silva:
 *   UC4.1 Registrar Tarea      → registrarTarea(), catalogoTarea()
 *   UC4.5 Visualizar Trabajador → listarTrabajadores(), detalleTrabajador(), verificarTrabajador()
 *   UC6.4 Modificar Paquete     → previsualizarCambios(), modificarPaquete()
 *
 * Parte de Maya Juana Mercado Ontiveros:
 *   UC4.2 Consultar Estado de Tarea → consultarTareas(), opcionesConsulta(), detalleTarea()
 *   UC6.1 Crear Paquete             → costoNuevoPaquete(), crearPaquete()
 *   UC6.5 Eliminar Paquete          → verificarEliminacion(), eliminarPaquete()
 * El resto de integrantes puede agregar aquí sus operaciones sobre los mismos datos. */
import { PERFIL_CLIENTE_PRUEBA, completarDatosDePrueba, semillaFriends } from "./datosPrueba.js";
import { operacionesHugo } from "./operacionesHugo.js";
import { operacionesJose } from "./operacionesJose.js";
import { createFriendsSupabaseRepo } from "./supabaseFriends.js";
import { clienteSupabase } from "../mapache/repo.js";
import { ESTADOS_CANCELABLES, motivoNoRetirarTarea, pendienteDelPaquete, reservasPropiasTarea } from "./reglasHugo.js";
import {
  ESTADOS_ACTIVOS,
  ESTADOS_ASIGNADOS,
  ESTADOS_TAREA,
  LIMITE_AUMENTO,
  ReglaError,
  TAREAS_POR_DIA,
  TIPOS_TRABAJO,
  aNumero,
  codigoCotizacion,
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

const CLAVE_ALMACEN = "friends.vivero.v1";
const copia = (x) => JSON.parse(JSON.stringify(x));
const ahora = () => new Date().toISOString();

/**
 * @param storage  localStorage del navegador o null (solo memoria, para las pruebas).
 * @param opciones { fallarNotificaciones, fallarAntesDeGuardar, base } para simular errores en pruebas.
 */
export function createFriendsRepo(storage = globalThis.localStorage, opciones = {}) {
  let memoria = null;
  let perfilId = 2; // por defecto: Lucía, Supervisora de la Sucursal Central

  /* ---------------- Almacenamiento ---------------- */
  const leer = () => {
    const guardado = storage?.getItem(CLAVE_ALMACEN);
    return guardado ? completarDatosDePrueba(JSON.parse(guardado)) : semillaFriends(opciones.base);
  };
  const db = () => {
    if (memoria) return memoria;
    try {
      memoria = leer();
    } catch {
      memoria = semillaFriends(opciones.base);
    }
    return memoria;
  };
  const guardar = () => storage?.setItem(CLAVE_ALMACEN, JSON.stringify(memoria));
  const refrescar = () => {
    if (storage) memoria = leer();
  };

  /** Todo o nada: si fn lanza un error se descarta cualquier cambio parcial. */
  const transaccion = (fn) => {
    const d = db();
    const respaldo = JSON.stringify(d);
    try {
      const resultado = fn(d);
      if (opciones.fallarAntesDeGuardar) throw new Error("Se perdió la conexión al guardar. No se guardó ningún cambio.");
      guardar();
      return resultado;
    } catch (error) {
      memoria = JSON.parse(respaldo);
      throw error;
    }
  };

  const nuevoId = (d) => ++d.seq;
  const siguienteId = (d, entidad, registros) => 1 + Math.max(0, ...registros.map((r) => r.id),
    ...d.bitacora.filter((b) => b.entidad === entidad && b.accion === "DELETE").map((b) => b.entidad_id));

  /* ---------------- Perfil y permisos (T-01) ---------------- */
  const perfilesDisponibles = (d) => d.perfiles.some((p) => p.rol === "cliente")
    ? d.perfiles : [...d.perfiles, PERFIL_CLIENTE_PRUEBA];
  const perfil = (d) => perfilesDisponibles(d).find((p) => p.id === perfilId) ?? d.perfiles[0];
  const esAdmin = (p) => p.rol === "administrador";
  const puedeGestionarTareas = (p, sucursalId) => esAdmin(p) || (p.rol === "supervisor" && p.sucursal_id === Number(sucursalId));
  const puedeGestionarPaquetes = (p) => esAdmin(p) || p.rol === "disenador";
  const exigir = (condicion, mensaje) => {
    if (!condicion) throw new ReglaError(mensaje, "permiso");
  };
  const exigirGestionPaquetes = (d) => exigir(puedeGestionarPaquetes(perfil(d)), "Solo el Diseñador (Encargado de Paquetes) o el Administrador pueden gestionar paquetes.");
  const exigirPerfilInterno = (d) => exigir(perfil(d).rol !== "cliente", "Esta consulta es de uso interno.");

  const auditar = (d, accion, entidad, registroId, cambios) =>
    d.bitacora.push({ id: nuevoId(d), accion, entidad, entidad_id: registroId, cambios, usuario: perfil(d).nombre, fecha: ahora() });

  /** Registra una notificación; si el envío falla queda PENDIENTE para reenviarla (no deshace la operación). */
  const notificar = (d, destinatario, mensaje) => {
    const aviso = { id: nuevoId(d), ...destinatario, mensaje, estado: "PENDIENTE", fecha: ahora(), enviada_en: null };
    d.notificaciones.push(aviso);
    if (!opciones.fallarNotificaciones) Object.assign(aviso, { estado: "ENVIADA", enviada_en: ahora() });
    return aviso;
  };

  /* ---------------- Consultas internas ---------------- */
  const sucursal = (d, id) => d.sucursales.find((s) => s.id === Number(id));
  const material = (d, id) => d.materiales.find((m) => m.id === Number(id));
  const trabajador = (d, id) => d.trabajadores.find((t) => t.id === Number(id));
  const paquete = (d, id) => d.paquetes.find((p) => p.id === Number(id));
  const pendiente = (r) => r.cantidad - r.consumida; // lo reservado que todavía no se usó

  /** Disponible = existencia física - reservas activas sin consumir. */
  const disponible = (d, sucursalId, materialId) => {
    const existencia = d.existencias.find((e) => e.sucursal_id === Number(sucursalId) && e.material_id === Number(materialId));
    const reservado = d.reservas
      .filter((r) => r.estado === "ACTIVA" && r.sucursal_id === Number(sucursalId) && r.material_id === Number(materialId))
      .reduce((total, r) => total + pendiente(r), 0);
    return redondear((existencia?.cantidad ?? 0) - reservado);
  };

  const tomadoPorTareas = (d, paqueteId, materialId) =>
    d.tareas
      .filter((t) => t.paquete_id === Number(paqueteId) && ESTADOS_CANCELABLES.includes(t.estado))
      .flatMap((t) => t.materiales)
      .filter((m) => m.material_id === Number(materialId))
      .reduce((total, linea) => total + pendienteDelPaquete(linea), 0);

  /** Saldo sin consumir del paquete, descontando el material comprometido con otras tareas. */
  const restanteDelPaquete = (d, paqueteId, materialId) => {
    const sinConsumir = d.reservas
      .filter((r) => r.paquete_id === Number(paqueteId) && r.material_id === Number(materialId) && r.estado === "ACTIVA")
      .reduce((total, r) => total + pendiente(r), 0);
    return redondear(sinConsumir - tomadoPorTareas(d, paqueteId, materialId));
  };

  /** Datos laborales del trabajador para una fecha: carga, disponibilidad y motivo (UC4.5 paso 4). */
  const filaTrabajador = (d, t, fechaProgramada) => {
    const activas = d.tareas.filter((x) => x.trabajador_id === t.id && ESTADOS_ACTIVOS.includes(x.estado));
    const delDia = fechaProgramada ? activas.filter((x) => x.fecha_programada === fechaProgramada).length : 0;
    let motivo = "";
    if (!t.disponible) motivo = t.nota ?? "No disponible";
    else if (fechaProgramada && t.ausencias.includes(fechaProgramada)) motivo = "Ausente en la fecha programada";
    else if (delDia >= TAREAS_POR_DIA) motivo = `Ya tiene ${delDia} tareas ese día`;
    return {
      id: t.id, nombre: t.nombre, rol: t.rol, especialidad: t.especialidad, sucursal_id: t.sucursal_id,
      sucursal: sucursal(d, t.sucursal_id)?.nombre, carga: activas.length, tareas_del_dia: delDia,
      disponible_fecha: !motivo, motivo_no_disponible: motivo,
    };
  };

  /** Trabajadores activos de la sucursal (RNF: solo información laboral, nada personal). */
  const trabajadoresDeSucursal = (d, sucursalId, fechaProgramada) =>
    d.trabajadores
      .filter((t) => t.activo && t.sucursal_id === Number(sucursalId))
      .map((t) => filaTrabajador(d, t, fechaProgramada));

  const costoDeElemento = (d) => (el) => {
    const lista = el.tipo === "PLANTA" ? d.plantas : el.tipo === "MATERIAL" ? d.materiales : d.servicios;
    return lista.find((x) => x.id === Number(el.ref_id))?.costo;
  };
  const nombreElemento = (d, el) => {
    const lista = el.tipo === "PLANTA" ? d.plantas : el.tipo === "MATERIAL" ? d.materiales : d.servicios;
    return lista.find((x) => x.id === Number(el.ref_id))?.nombre ?? "(no existe)";
  };

  /** Cantidad de cada material que pide la lista de elementos. */
  const materialesDe = (elementos) => {
    const mapa = new Map();
    for (const el of elementos) if (el.tipo === "MATERIAL") mapa.set(Number(el.ref_id), (mapa.get(Number(el.ref_id)) ?? 0) + aNumero(el.cantidad));
    return mapa;
  };

  /** UC6.4 pasos 6, 7 y 9-10: compara reservas actuales con las nuevas cantidades. */
  const planDeReservas = (d, p, elementos) => {
    const nuevas = materialesDe(elementos);
    const actuales = new Map();
    for (const r of d.reservas.filter((x) => x.paquete_id === p.id && x.estado !== "LIBERADA"))
      actuales.set(r.material_id, (actuales.get(r.material_id) ?? 0) + r.cantidad);
    const ids = new Set([...nuevas.keys(), ...actuales.keys()]);
    return [...ids].map((mid) => {
      const reservas = d.reservas.filter((x) => x.paquete_id === p.id && x.material_id === mid && x.estado !== "LIBERADA");
      const antes = actuales.get(mid) ?? 0;
      const despues = nuevas.get(mid) ?? 0;
      const consumido = reservas.reduce((t, r) => t + r.consumida, 0);
      const usadoPorTareas = tomadoPorTareas(d, p.id, mid);
      const minimo = redondear(consumido + usadoPorTareas);
      const libre = disponible(d, p.sucursal_id, mid);
      const reservar = Math.max(0, despues - antes);
      return {
        material_id: mid, material: material(d, mid)?.nombre, unidad: material(d, mid)?.unidad,
        antes, despues, consumido, usado_por_tareas: usadoPorTareas, minimo,
        liberar: Math.max(0, antes - despues), reservar, disponible: libre,
        falta: redondear(Math.max(0, reservar - libre)),
        bajo_minimo: despues < minimo,
      };
    });
  };

  const filaPaquete = (d, p) => ({
    ...copia(p),
    costo_referencial: costoReferencial(p.elementos, costoDeElemento(d)),
    cliente: d.clientes.find((c) => c.id === p.cliente_id)?.nombre ?? null,
    sucursal: sucursal(d, p.sucursal_id)?.nombre ?? null,
    elementos: p.elementos.map((el) => ({ ...el, nombre: nombreElemento(d, el), costo: costoDeElemento(d)(el) })),
    reservas: d.reservas.filter((r) => r.paquete_id === p.id).map((r) => ({ ...r, material: material(d, r.material_id)?.nombre })),
    cotizaciones: d.cotizaciones.filter((c) => c.paquete_id === p.id).map((c) => ({ ...c, codigo: codigoCotizacion(p.id, c.version) })),
  });

  /* ---------------- Apoyo de la parte de Maya (UC4.2) ---------------- */
  /** RNF de UC4.2: el Supervisor ve las tareas de su sucursal y el Trabajador solo las suyas. */
  const puedeVerTarea = (p, t) =>
    esAdmin(p) || (p.rol === "supervisor" && t.sucursal_id === p.sucursal_id) || (p.trabajador_id != null && t.trabajador_id === p.trabajador_id);
  const filaTarea = (d, t) => ({
    ...copia(t), codigo: codigoTarea(t.id), sucursal: sucursal(d, t.sucursal_id)?.nombre,
    trabajador: trabajador(d, t.trabajador_id)?.nombre ?? null, paquete: paquete(d, t.paquete_id)?.nombre ?? null,
    materiales: t.materiales.map((m) => ({ ...m, material: material(d, m.material_id)?.nombre, unidad: material(d, m.material_id)?.unidad })),
  });

  const filaTareaConsulta = (d, t, p) => {
    const fila = filaTarea(d, t);
    if (!puedeGestionarTareas(p, t.sucursal_id)) return fila;
    return {
      ...fila,
      puedeCancelar: !motivoNoRetirarTarea(t, "CANCELAR"),
      puedeEliminar: !motivoNoRetirarTarea(t, "ELIMINAR", d.historial_tareas.filter((h) => h.tarea_id === t.id),
        reservasPropiasTarea(d.reservas, t)),
    };
  };

  /** UC6.5 paso 6 y extensiones 3.a / 6.a. */
  const revisarEliminacion = (d, id) => {
    exigir(puedeGestionarPaquetes(perfil(d)), "Solo el Diseñador (Encargado de Paquetes) o el Administrador pueden eliminar paquetes.");
    const p = paquete(d, id);
    if (!p) throw new ReglaError("El paquete no se encuentra disponible (pudo ser eliminado por otro usuario).", "no_existe");
    const motivo = motivoNoEliminar(p, {
      tareas: d.tareas.filter((t) => t.paquete_id === p.id).length,
      reservas: d.reservas.filter((r) => r.paquete_id === p.id && r.estado !== "LIBERADA").length,
    });
    return { paquete: p, motivo };
  };

  /* Parte de José: las operaciones viven en operacionesJose.js y usan estas mismas piezas del repositorio. */
  const contextoJose = {
    db, perfil, exigir, esAdmin, puedeGestionarTareas, puedeGestionarPaquetes, transaccion, nuevoId, auditar, notificar, ahora, opciones, copia,
    material, trabajador, sucursal, paquete, disponible, restanteDelPaquete, materialesDe, costoDeElemento, filaPaquete,
    refrescar, exigirGestionPaquetes, siguienteId,
  };

  return {
    modo: "prueba",
    ...operacionesJose(contextoJose),
    ...operacionesHugo({ ...contextoJose, filaTarea, pendiente, nombreElemento }),

    /* ---------------- Perfiles de prueba (T-01) ---------------- */
    async listarPerfiles() {
      return copia(perfilesDisponibles(db())).map((p) => ({ ...p, sucursal: sucursal(db(), p.sucursal_id)?.nombre ?? "Todas" }));
    },
    perfilActual() {
      const d = db();
      return { ...copia(perfil(d)), sucursal: sucursal(d, perfil(d).sucursal_id)?.nombre ?? "Todas" };
    },
    usarPerfil(id) {
      if (perfilesDisponibles(db()).some((p) => p.id === Number(id))) perfilId = Number(id);
    },

    /* ---------------- UC4.5 Visualizar Trabajador ---------------- */
    /**
     * Pasos 2-4: trabajadores activos de la sucursal con especialidad, disponibilidad y carga.
     * Filtros: especialidad, solo disponibles en la fecha y carga máxima.
     */
    async listarTrabajadores({ sucursal_id, fecha_programada, especialidad = "", soloDisponibles = false, cargaMaxima = "" } = {}) {
      const d = db();
      const p = perfil(d);
      const sid = sucursal_id ?? p.sucursal_id;
      exigir(sid != null, "Selecciona la sucursal.");
      exigir(puedeGestionarTareas(p, sid), "Solo el Supervisor de la sucursal (o el Administrador) puede ver a sus trabajadores.");
      return trabajadoresDeSucursal(d, sid, fecha_programada)
        .filter((t) => !especialidad || t.especialidad === especialidad)
        .filter((t) => !soloDisponibles || t.disponible_fecha)
        .filter((t) => cargaMaxima === "" || cargaMaxima == null || t.carga <= Number(cargaMaxima))
        .sort((a, b) => Number(b.disponible_fecha) - Number(a.disponible_fecha) || a.carga - b.carga || a.nombre.localeCompare(b.nombre, "es"));
    },

    /** Pasos 5-6: detalle operativo y tareas activas que influyen en su disponibilidad. Solo lectura. */
    async detalleTrabajador(id, fecha_programada) {
      const d = db();
      const t = trabajador(d, id);
      if (!t || !t.activo) throw new ReglaError("El trabajador ya no se encuentra activo.");
      exigir(puedeGestionarTareas(perfil(d), t.sucursal_id), "El trabajador pertenece a otra sucursal.");
      const tareas = d.tareas
        .filter((x) => x.trabajador_id === t.id && ESTADOS_ACTIVOS.includes(x.estado))
        .sort((a, b) => a.fecha_programada.localeCompare(b.fecha_programada))
        .map((x) => ({ id: x.id, codigo: codigoTarea(x.id), tipo_trabajo: x.tipo_trabajo, descripcion: x.descripcion, fecha_programada: x.fecha_programada, estado: x.estado, prioridad: x.prioridad }));
      return { ...filaTrabajador(d, t, fecha_programada), fecha_ingreso: t.fecha_ingreso, ausencias: [...t.ausencias], tareas };
    },

    /** Extensiones 5.a y 9.a: revalida la disponibilidad antes de llevarlo al formulario de UC4.1. */
    async verificarTrabajador(id, sucursal_id, fecha_programada) {
      const d = db();
      exigir(puedeGestionarTareas(perfil(d), sucursal_id), "Solo el Supervisor de la sucursal o el Administrador pueden verificar trabajadores.");
      const t = trabajador(d, id);
      if (!t || !t.activo) throw new ReglaError("El trabajador ya no se encuentra activo.", "trabajador_id");
      if (t.sucursal_id !== Number(sucursal_id)) throw new ReglaError("El trabajador pertenece a otra sucursal.", "trabajador_id");
      const fila = filaTrabajador(d, t, fecha_programada);
      if (!fila.disponible_fecha) throw new ReglaError(`${t.nombre} ya no puede seleccionarse para esa fecha: ${fila.motivo_no_disponible.toLowerCase()}.`, "trabajador_id");
      return fila;
    },

    /* ---------------- UC4.1 Registrar Tarea ---------------- */
    /** Paso 2: datos para el formulario (sucursales permitidas, materiales con disponible y paquetes). */
    async catalogoTarea(sucursal_id) {
      const d = db();
      const p = perfil(d);
      const sucursales = d.sucursales.filter((s) => puedeGestionarTareas(p, s.id));
      const sid = Number(sucursal_id ?? p.sucursal_id ?? sucursales[0]?.id);
      exigir(puedeGestionarTareas(p, sid), "Solo el Supervisor de la sucursal o el Administrador pueden consultar los materiales para tareas.");
      return {
        sucursales: copia(sucursales),
        sucursal_id: sid,
        tipos: Object.keys(TIPOS_TRABAJO),
        especialidades: [...new Set(Object.values(TIPOS_TRABAJO))],
        materiales: d.materiales.map((m) => ({ ...m, disponible: disponible(d, sid, m.id) })),
        paquetes: d.paquetes
          .filter((x) => ESTADOS_ASIGNADOS.includes(x.estado) && x.sucursal_id === sid)
          .map((x) => ({
            id: x.id, nombre: x.nombre, estado: x.estado, cliente: d.clientes.find((c) => c.id === x.cliente_id)?.nombre,
            reservado: [...materialesDe(x.elementos).keys()].map((mid) => ({ material_id: mid, material: material(d, mid)?.nombre, restante: restanteDelPaquete(d, x.id, mid) })),
          })),
      };
    },

    /**
     * Pasos 4 a 9 en una sola operación atómica.
     * datos.modo_asignacion: "MANUAL" (trabajador elegido en UC4.5), "AUTOMATICA" o "SIN_TRABAJADOR" (ext. 4.b).
     * datos.clave: identificador del formulario; un reintento con la misma clave no duplica la tarea.
     */
    async registrarTarea(datos) {
      refrescar();
      const d = db();
      const p = perfil(d);
      const sid = Number(datos.sucursal_id ?? p.sucursal_id);
      exigir(puedeGestionarTareas(p, sid), "Solo el Supervisor de la sucursal (o el Administrador) puede registrar tareas.");

      // Idempotencia: si el mismo formulario ya se guardó, se devuelve la tarea existente.
      const repetida = datos.clave && d.tareas.find((t) => t.clave === datos.clave);
      if (repetida) return { ...copia(repetida), codigo: codigoTarea(repetida.id), repetida: true };

      // Extensión 4.a: campos obligatorios y fecha no pasada.
      const errores = validarTarea(datos, hoy(opciones.base));
      const primero = Object.keys(errores)[0];
      if (primero) throw new ReglaError(errores[primero], primero, errores);

      // Paquete asociado opcional: debe estar asignado a un cliente y ser de la misma sucursal.
      let paq = null;
      if (datos.paquete_id) {
        paq = paquete(d, datos.paquete_id);
        if (!paq || !ESTADOS_ASIGNADOS.includes(paq.estado)) throw new ReglaError("El paquete no existe o no está asignado a un cliente.", "paquete_id");
        if (paq.sucursal_id !== sid) throw new ReglaError("El paquete pertenece a otra sucursal.", "paquete_id");
      }

      // Paso 4: trabajador elegido o asignación automática.
      const candidatos = trabajadoresDeSucursal(d, sid, datos.fecha_programada);
      let elegido = null;
      if (datos.modo_asignacion === "MANUAL") {
        elegido = candidatos.find((t) => t.id === Number(datos.trabajador_id));
        if (!elegido) throw new ReglaError("Selecciona un trabajador activo de la sucursal (Visualizar trabajador).", "trabajador_id");
        if (!elegido.disponible_fecha)
          throw new ReglaError(`${elegido.nombre} ya no está disponible para esa fecha (${elegido.motivo_no_disponible.toLowerCase()}). Elige otro trabajador.`, "trabajador_id");
        if (!especialidadCompatible(elegido, datos.tipo_trabajo))
          throw new ReglaError(`${elegido.nombre} no tiene la especialidad requerida (${TIPOS_TRABAJO[datos.tipo_trabajo]}).`, "trabajador_id");
      } else if (datos.modo_asignacion === "AUTOMATICA") {
        elegido = elegirAutomatico(candidatos, datos.tipo_trabajo);
        if (!elegido)
          throw new ReglaError(
            `No hay trabajadores con la especialidad «${TIPOS_TRABAJO[datos.tipo_trabajo]}» disponibles el ${fecha(datos.fecha_programada)}. Cambia la fecha o registra la tarea sin trabajador.`,
            "sin_trabajador",
          );
      } else if (datos.modo_asignacion !== "SIN_TRABAJADOR") {
        throw new ReglaError("Elige cómo asignar al trabajador.", "modo_asignacion");
      }

      // Paso 5 y extensión 5.a: materiales suficientes, usando primero lo reservado por el paquete.
      const lineas = (datos.materiales ?? []).map((linea) => {
        const mid = Number(linea.material_id);
        if (!material(d, mid)) throw new ReglaError("Algún material seleccionado no existe.", "materiales");
        const cantidad = aNumero(linea.cantidad);
        const desdePaquete = paq ? Math.min(cantidad, Math.max(0, restanteDelPaquete(d, paq.id, mid))) : 0;
        const adicional = redondear(cantidad - desdePaquete);
        return { material_id: mid, cantidad, desde_paquete: desdePaquete, adicional, disponible: disponible(d, sid, mid) };
      });
      const faltantes = lineas.filter((l) => l.adicional > l.disponible);
      if (faltantes.length) {
        const detalle = faltantes.map((l) => `${material(d, l.material_id).nombre}: faltan ${redondear(l.adicional - l.disponible)} ${material(d, l.material_id).unidad}`).join("; ");
        throw new ReglaError(`Inventario insuficiente. ${detalle}. Modifica los materiales, aplaza la tarea o cancela el registro.`, "materiales", faltantes);
      }

      // Pasos 7, 8 y 9: tarea + reservas + historial en una sola transacción; luego la notificación.
      return transaccion((dd) => {
        const tarea = {
          // Correlativo propio de las tareas: TAR-00001, TAR-00002…
          id: siguienteId(dd, "tarea", dd.tareas), sucursal_id: sid, tipo_trabajo: datos.tipo_trabajo, descripcion: normalizar(datos.descripcion),
          ubicacion: normalizar(datos.ubicacion), fecha_programada: datos.fecha_programada, prioridad: datos.prioridad,
          estado: elegido ? "PENDIENTE" : "PENDIENTE_ASIGNACION", trabajador_id: elegido?.id ?? null, paquete_id: paq?.id ?? null,
          materiales: lineas.map(({ material_id, cantidad, desde_paquete }) => ({ material_id, cantidad, desde_paquete })),
          modo_asignacion: datos.modo_asignacion, creada_por: perfil(dd).nombre, creada_en: ahora(), clave: datos.clave ?? null,
        };
        dd.tareas.push(tarea);
        for (const l of lineas.filter((x) => x.adicional > 0))
          dd.reservas.push({ id: nuevoId(dd), material_id: l.material_id, sucursal_id: sid, cantidad: l.adicional, consumida: 0, estado: "ACTIVA", paquete_id: null, tarea_id: tarea.id, creada_en: ahora() });
        dd.historial_tareas.push({ id: nuevoId(dd), tarea_id: tarea.id, estado_anterior: null, estado_nuevo: tarea.estado, usuario: perfil(dd).nombre, fecha: ahora(), motivo: "Registro de la tarea" });
        auditar(dd, "INSERT", "tarea", tarea.id, { despues: tarea });
        let aviso = null;
        if (elegido)
          aviso = notificar(dd, { destinatario_tipo: "TRABAJADOR", destinatario_id: elegido.id, destinatario: elegido.nombre },
            `Nueva tarea ${codigoTarea(tarea.id)}: ${tarea.tipo_trabajo} el ${fecha(tarea.fecha_programada)} en ${tarea.ubicacion}.`);
        return {
          ...copia(tarea), codigo: codigoTarea(tarea.id), trabajador: elegido?.nombre ?? null,
          notificacion: aviso?.estado ?? null,
          reservas: lineas.map((l) => ({ material: material(dd, l.material_id).nombre, desde_paquete: l.desde_paquete, reservado_nuevo: l.adicional })),
        };
      });
    },

    /** Tareas que el perfil puede ver (el detalle completo lo hace UC4.2). */
    async listarTareas() {
      const d = db();
      const p = perfil(d);
      return d.tareas
        .filter((t) => esAdmin(p) || (p.rol === "supervisor" && t.sucursal_id === p.sucursal_id) || (p.trabajador_id && t.trabajador_id === p.trabajador_id))
        .map((t) => ({
          ...copia(t), codigo: codigoTarea(t.id), sucursal: sucursal(d, t.sucursal_id)?.nombre,
          trabajador: trabajador(d, t.trabajador_id)?.nombre ?? null, paquete: paquete(d, t.paquete_id)?.nombre ?? null,
          materiales: t.materiales.map((m) => ({ ...m, material: material(d, m.material_id)?.nombre, unidad: material(d, m.material_id)?.unidad })),
        }))
        .sort((a, b) => b.id - a.id);
    },

    /* ---------------- Notificaciones (apoyo a T-07) ---------------- */
    async listarNotificaciones() {
      exigirPerfilInterno(db());
      return copia(db().notificaciones).sort((a, b) => b.id - a.id);
    },
    /** Reenvía las notificaciones que quedaron pendientes por una falla de envío. */
    async reenviarPendientes() {
      refrescar();
      exigirPerfilInterno(db());
      return transaccion((dd) => {
        const pendientes = dd.notificaciones.filter((n) => n.estado === "PENDIENTE");
        if (!opciones.fallarNotificaciones) pendientes.forEach((n) => Object.assign(n, { estado: "ENVIADA", enviada_en: ahora() }));
        return pendientes.length;
      });
    },

    /* ---------------- UC6.4 Modificar Paquete ---------------- */
    async listarPaquetes() {
      const d = db();
      exigir(puedeGestionarPaquetes(perfil(d)), "Solo el Diseñador (Encargado de Paquetes) o el Administrador pueden gestionar paquetes.");
      return d.paquetes.map((p) => filaPaquete(d, p)).sort((a, b) => a.id - b.id);
    },
    async detallePaquete(id) {
      const d = db();
      exigirGestionPaquetes(d);
      const p = paquete(d, id);
      if (!p) throw new ReglaError("El paquete no se encuentra disponible."); // extensión 2.b
      return {
        ...filaPaquete(d, p),
        auditoria: d.bitacora.filter((b) => b.entidad === "paquete" && b.entidad_id === p.id).reverse(),
      };
    },
    async catalogoElementos() {
      const d = db();
      exigirGestionPaquetes(d);
      return { plantas: copia(d.plantas), materiales: copia(d.materiales), servicios: copia(d.servicios) };
    },

    /** Pasos 6 y 7: recalcula costo y precio sugerido, y revisa reservas y disponibilidad (sin guardar). */
    async previsualizarCambios(id, datos) {
      const d = db();
      exigirGestionPaquetes(d);
      const p = paquete(d, id);
      if (!p) throw new ReglaError("El paquete no se encuentra disponible.");
      const elementos = (datos.elementos ?? []).filter((el) => el.ref_id);
      const costoAnterior = costoReferencial(p.elementos, costoDeElemento(d));
      const costoNuevo = costoReferencial(elementos, costoDeElemento(d));
      const variacion = variacionCosto(costoAnterior, costoNuevo);
      const asignado = ESTADOS_ASIGNADOS.includes(p.estado);
      return {
        costo_anterior: costoAnterior, costo_nuevo: costoNuevo, variacion,
        alerta_aumento: variacion > LIMITE_AUMENTO,
        precio_anterior: p.precio, precio_sugerido: precioSugerido(p.precio, costoAnterior, costoNuevo),
        asignado,
        // Extensión 2.a: un paquete Disponible no reserva inventario, solo se verifica que los elementos existan.
        reservas: asignado ? planDeReservas(d, p, elementos) : [],
      };
    },

    /**
     * Pasos 8 a 13 (atómico): libera y reserva materiales, actualiza el paquete, genera una nueva
     * cotización, notifica al Cliente y deja auditoría.
     * control: { version, confirmaAumento } → versión leída (evita pisar cambios de otro usuario) y
     * confirmación de la alerta de aumento de costo mayor al 10 % (extensión 6.a).
     */
    async modificarPaquete(id, datos, { version, confirmaAumento = false } = {}) {
      refrescar();
      const d = db();
      const yo = perfil(d);
      exigir(puedeGestionarPaquetes(yo), "Solo el Diseñador (Encargado de Paquetes) o el Administrador pueden modificar paquetes.");
      const p = paquete(d, id);
      if (!p) throw new ReglaError("El paquete no se encuentra disponible."); // 2.b
      if (version != null && Number(version) !== p.version)
        throw new ReglaError("Otro usuario modificó este paquete mientras lo editabas. Vuelve a abrirlo para ver los datos actuales.", "version");

      const asignado = ESTADOS_ASIGNADOS.includes(p.estado);
      const enEjecucion = p.estado === "EN_EJECUCION";
      const errores = validarCambiosPaquete(datos, { enEjecucion, asignado });
      if (asignado && !errores.fecha_entrega && datos.fecha_entrega < hoy(opciones.base)) errores.fecha_entrega = "La fecha de entrega no puede ser anterior a hoy.";
      const primero = Object.keys(errores)[0];
      if (primero) throw new ReglaError(errores[primero], primero, errores);

      const elementos = datos.elementos.map((el) => ({ tipo: el.tipo, ref_id: Number(el.ref_id), cantidad: aNumero(el.cantidad) }));
      if (elementos.some((el) => costoDeElemento(d)(el) == null)) throw new ReglaError("Algún elemento ya no existe en el inventario.", "elementos");

      // Paso 6 y extensión 6.a: recálculo y alerta por aumento mayor al 10 %.
      const costoAnterior = costoReferencial(p.elementos, costoDeElemento(d));
      const costoNuevo = costoReferencial(elementos, costoDeElemento(d));
      const variacion = variacionCosto(costoAnterior, costoNuevo);
      if (variacion > LIMITE_AUMENTO && !confirmaAumento)
        throw new ReglaError(`El costo del paquete aumenta ${Math.round(variacion * 100)} % (de ${costoAnterior} a ${costoNuevo}). Confirma si deseas continuar.`, "aumento", { variacion, costoAnterior, costoNuevo });

      // Paso 7 y extensión 7.a: disponibilidad y lo ya consumido.
      const plan = asignado ? planDeReservas(d, p, elementos) : [];
      const bajoMinimo = plan.filter((x) => x.bajo_minimo);
      if (bajoMinimo.length)
        throw new ReglaError(
          `No se puede bajar de lo ya consumido o tomado por tareas: ${bajoMinimo.map((x) => `${x.material} (mínimo ${x.minimo} ${x.unidad})`).join("; ")}.`,
          "elementos", bajoMinimo,
        );
      const faltan = plan.filter((x) => x.falta > 0);
      if (faltan.length)
        throw new ReglaError(
          `Materiales insuficientes: ${faltan.map((x) => `${x.material} (faltan ${x.falta} ${x.unidad})`).join("; ")}. Elige un material alternativo o ajusta las cantidades.`,
          "elementos", faltan,
        );

      return transaccion((dd) => {
        const actual = paquete(dd, id);
        const antes = copia(actual);
        const fecha = ahora();

        // Pasos 9 y 10: liberar lo que sobra (sin tocar lo consumido) y reservar lo nuevo.
        for (const x of plan) {
          let porLiberar = x.liberar;
          const reservas = dd.reservas.filter((r) => r.paquete_id === actual.id && r.material_id === x.material_id && r.estado !== "LIBERADA");
          for (const r of reservas.reverse()) {
            if (porLiberar <= 0) break;
            const puede = Math.min(porLiberar, r.cantidad - Math.max(r.consumida, 0));
            r.cantidad = redondear(r.cantidad - puede);
            r.liberada = redondear((r.liberada ?? 0) + puede);
            porLiberar = redondear(porLiberar - puede);
            if (r.cantidad === 0) r.estado = "LIBERADA";
            else if (r.cantidad === r.consumida) r.estado = "CONSUMIDA";
          }
          if (x.reservar > 0)
            dd.reservas.push({ id: nuevoId(dd), material_id: x.material_id, sucursal_id: actual.sucursal_id, cantidad: x.reservar, consumida: 0, estado: "ACTIVA", paquete_id: actual.id, tarea_id: null, creada_en: fecha });
        }

        // Paso 11: actualizar el paquete (D-04: se cambia la versión del cliente; los Disponibles son el catálogo).
        Object.assign(actual, {
          nombre: normalizar(datos.nombre), especificaciones: normalizar(datos.especificaciones), elementos,
          precio: redondear(aNumero(datos.precio)), version: actual.version + 1, actualizado_en: fecha,
          ...(asignado && datos.fecha_entrega ? { fecha_entrega: datos.fecha_entrega } : {}),
        });

        // Pasos 12 y 13: nueva cotización y aviso al Cliente (solo si el paquete está asignado).
        let cotizacion = null;
        let aviso = null;
        if (asignado) {
          const ultima = Math.max(0, ...dd.cotizaciones.filter((c) => c.paquete_id === actual.id).map((c) => c.version));
          // D-03 (pendiente): en Aceptado / En ejecución la nueva cotización queda pendiente de aprobación.
          cotizacion = { id: nuevoId(dd), paquete_id: actual.id, version: ultima + 1, costo: costoNuevo, precio: actual.precio, estado: actual.estado === "COTIZADO" ? "ENVIADA" : "PENDIENTE_APROBACION", fecha };
          dd.cotizaciones.push(cotizacion);
          const cliente = dd.clientes.find((c) => c.id === actual.cliente_id);
          // El Cliente solo ve el precio de venta, nunca el costo referencial (T-10).
          aviso = notificar(dd, { destinatario_tipo: "CLIENTE", destinatario_id: cliente?.id, destinatario: cliente?.nombre },
            `Tu paquete «${actual.nombre}» fue modificado. Nueva cotización ${codigoCotizacion(actual.id, cotizacion.version)} por Bs ${actual.precio.toFixed(2)}.`);
        }

        auditar(dd, "UPDATE", "paquete", actual.id, {
          antes: { nombre: antes.nombre, especificaciones: antes.especificaciones, elementos: antes.elementos, precio: antes.precio, fecha_entrega: antes.fecha_entrega, costo: costoAnterior },
          despues: { nombre: actual.nombre, especificaciones: actual.especificaciones, elementos: actual.elementos, precio: actual.precio, fecha_entrega: actual.fecha_entrega, costo: costoNuevo },
          motivo: normalizar(datos.motivo) || null,
          durante_ejecucion: enEjecucion,
          reservas: plan.map(({ material, liberar, reservar }) => ({ material, liberar, reservar })),
        });

        return {
          paquete: filaPaquete(dd, actual), costo_anterior: costoAnterior, costo_nuevo: costoNuevo,
          cotizacion: cotizacion ? { ...cotizacion, codigo: codigoCotizacion(actual.id, cotizacion.version) } : null,
          notificacion: aviso?.estado ?? null, reservas: plan,
        };
      });
    },

    /* ======================= Parte de Maya Juana Mercado Ontiveros ======================= */

    /* ---------------- UC4.2 Consultar Estado de Tarea ---------------- */
    /**
     * Paso 2: tareas a las que el perfil tiene acceso, filtradas por estado, fecha o trabajador.
     * Solo lee: consultar no cambia nada (extensión *.a).
     */
    async consultarTareas(filtros = {}) {
      refrescar();
      const d = db();
      const p = perfil(d);
      const visibles = d.tareas.filter((t) => puedeVerTarea(p, t));
      return filtrarTareas(visibles, filtros)
        .map((t) => filaTareaConsulta(d, t, p))
        .sort((a, b) => a.fecha_programada.localeCompare(b.fecha_programada) || b.id - a.id);
    },

    /** Opciones de los filtros: estados y los trabajadores que aparecen en las tareas visibles. */
    async opcionesConsulta() {
      refrescar();
      const d = db();
      const p = perfil(d);
      const visibles = d.tareas.filter((t) => puedeVerTarea(p, t));
      const ids = [...new Set(visibles.map((t) => t.trabajador_id).filter((id) => id != null))];
      return {
        estados: Object.keys(ESTADOS_TAREA),
        // El Trabajador solo ve sus propias tareas: no necesita filtrar por trabajador.
        trabajadores: p.rol === "jardinero" || p.rol === "disenador"
          ? []
          : ids.map((id) => ({ id, nombre: trabajador(d, id)?.nombre ?? `Trabajador ${id}` })).sort((a, b) => a.nombre.localeCompare(b.nombre, "es")),
        hay_sin_trabajador: visibles.some((t) => t.trabajador_id == null),
      };
    },

    /**
     * Pasos 4 y 5: datos de la tarea, estado actual e historial de cambios de estado
     * (fecha, hora y usuario). Extensión 3.a: la tarea ya no existe.
     */
    async detalleTarea(id) {
      refrescar();
      const d = db();
      const p = perfil(d);
      const t = d.tareas.find((x) => x.id === Number(id));
      if (!t) throw new ReglaError("La tarea seleccionada ya no está disponible (pudo ser eliminada por otro usuario) y no puede ser consultada.", "no_existe");
      exigir(puedeVerTarea(p, t), "No tienes acceso a esta tarea: el Trabajador solo consulta sus tareas y el Supervisor las de su sucursal.");
      const historial = d.historial_tareas
        .filter((h) => h.tarea_id === t.id)
        .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.id - b.id)
        .map((h) => ({ ...copia(h), sintetico: false }));
      // Las tareas de los datos de prueba no traen historial: se muestra su estado de partida.
      if (!historial.length)
        historial.push({ id: `inicial-${t.id}`, tarea_id: t.id, estado_anterior: null, estado_nuevo: t.estado, usuario: t.creada_por, fecha: t.creada_en, motivo: "Estado cargado en los datos de prueba", sintetico: true });
      return { ...filaTarea(d, t), estado_actual: t.estado, historial };
    },

    /* ---------------- UC6.1 Crear Paquete ---------------- */
    /** Paso 7: costo referencial de los elementos elegidos (sin guardar nada). */
    async costoNuevoPaquete(elementos = []) {
      const d = db();
      exigirGestionPaquetes(d);
      return costoReferencial(elementos.filter((el) => el.ref_id && Number.isFinite(aNumero(el.cantidad))), costoDeElemento(d));
    },

    /**
     * Pasos 9 a 11 en una sola operación atómica: valida, revisa duplicados y registra el paquete
     * como «Disponible». No reserva inventario (eso ocurre al asignarlo, UC6.6).
     * control.confirmaPrecioBajo: el Diseñador decidió mantener un precio menor al costo (9.c).
     * control.clave: identificador del formulario; un reintento con la misma clave no duplica el paquete.
     */
    async crearPaquete(datos, { confirmaPrecioBajo = false, clave = null } = {}) {
      refrescar();
      const d = db();
      const yo = perfil(d);
      exigir(puedeGestionarPaquetes(yo), "Solo el Diseñador (Encargado de Paquetes) o el Administrador pueden crear paquetes.");

      const repetido = clave && d.paquetes.find((p) => p.clave === clave);
      if (repetido) return { paquete: filaPaquete(d, repetido), repetido: true };

      // Extensiones 9.a y 9.b: datos obligatorios y precio válido.
      const errores = validarNuevoPaquete(datos);
      const primero = Object.keys(errores)[0];
      if (primero) throw new ReglaError(errores[primero], primero, errores);

      const elementos = datos.elementos.map((el) => ({ tipo: el.tipo, ref_id: Number(el.ref_id), cantidad: aNumero(el.cantidad) }));
      if (elementos.some((el) => costoDeElemento(d)(el) == null)) throw new ReglaError("Algún elemento ya no existe en el inventario.", "elementos");
      const nuevo = { nombre: normalizar(datos.nombre), tipo_evento: normalizar(datos.tipo_evento), estilo: normalizar(datos.estilo), elementos };

      // Extensión 9.d: ya existe un paquete con las mismas características.
      const igual = paqueteDuplicado(nuevo, d.paquetes);
      if (igual)
        throw new ReglaError(`Ya existe un paquete con características similares: «${igual.nombre}». Cambia el nombre o los elementos, o cancela la creación.`, "duplicado", { id: igual.id, nombre: igual.nombre });

      // Paso 7 y extensión 9.c: precio menor que el costo referencial (D-08: por ahora solo se advierte).
      const costo = costoReferencial(elementos, costoDeElemento(d));
      const precio = redondear(aNumero(datos.precio));
      if (precio < costo && !confirmaPrecioBajo)
        throw new ReglaError(`El precio (Bs ${precio.toFixed(2)}) es menor que el costo referencial del paquete (Bs ${costo.toFixed(2)}). Modifica el precio o confirma que deseas mantenerlo.`, "precio_bajo", { precio, costo });

      return transaccion((dd) => {
        const fechaHora = ahora();
        const paq = {
          id: siguienteId(dd, "paquete", dd.paquetes),
          ...nuevo, estado: "DISPONIBLE",
          especificaciones: normalizar(datos.descripcion),
          imagenes: (datos.imagenes ?? []).map(({ nombre, datos: url }) => ({ nombre: normalizar(nombre) || "imagen", datos: url })),
          precio, cliente_id: null, sucursal_id: null, fecha_entrega: null, version: 1,
          creado_por: perfil(dd).nombre, creado_en: fechaHora, actualizado_en: fechaHora, clave,
        };
        dd.paquetes.push(paq);
        auditar(dd, "INSERT", "paquete", paq.id, { despues: { nombre: paq.nombre, tipo_evento: paq.tipo_evento, estilo: paq.estilo, elementos, precio, costo }, precio_menor_al_costo: precio < costo });
        return { paquete: filaPaquete(dd, paq), costo, precio_menor_al_costo: precio < costo };
      });
    },

    /* ---------------- UC6.5 Eliminar Paquete ---------------- */
    /** Paso 6 y extensiones 3.a / 6.a: ¿se puede eliminar? Solo lee. */
    async verificarEliminacion(id) {
      const { paquete: p, motivo } = revisarEliminacion(db(), id);
      return { id: p.id, nombre: p.nombre, version: p.version, puede: !motivo, motivo };
    },

    /**
     * Pasos 8 y 9 (atómico): quita el paquete del catálogo y registra en la bitácora el usuario,
     * la fecha y la hora. D-06 (pendiente): por ahora es eliminación definitiva; la bitácora
     * conserva una copia de los datos del paquete eliminado.
     * control.version: versión leída al confirmar; si otro usuario lo cambió, no se elimina.
     */
    async eliminarPaquete(id, { version } = {}) {
      refrescar();
      const { paquete: p, motivo } = revisarEliminacion(db(), id);
      if (motivo) throw new ReglaError(motivo, "asociado"); // 6.a: el paquete permanece registrado
      if (version != null && Number(version) !== p.version)
        throw new ReglaError("Otro usuario modificó este paquete. Vuelve a abrirlo antes de eliminarlo.", "version");
      return transaccion((dd) => {
        const indice = dd.paquetes.findIndex((x) => x.id === Number(id));
        const [eliminado] = dd.paquetes.splice(indice, 1);
        const { imagenes, ...datosPaquete } = eliminado;
        auditar(dd, "DELETE", "paquete", eliminado.id, { antes: { ...datosPaquete, imagenes: (imagenes ?? []).length } });
        return { id: eliminado.id, nombre: eliminado.nombre };
      });
    },

    /* ---------------- Utilidades de prueba ---------------- */
    async bitacora() {
      exigirPerfilInterno(db());
      return copia(db().bitacora);
    },
    disponible: (sucursalId, materialId) => disponible(db(), sucursalId, materialId),
    ...(storage == null || storage !== globalThis.localStorage ? {
      _db: () => { exigirPerfilInterno(db()); return db(); },
    } : {}),
    reiniciar() {
      exigirPerfilInterno(db());
      memoria = semillaFriends(opciones.base);
      guardar();
    },
  };
}

/* Instancia que usa la aplicación. Por defecto, datos de prueba en el navegador. Con
 * VITE_FRIENDS_SUPABASE=1 en .env usa vivero-db (borrador rc2_26: solo después de que se aplique). */
const friendsEnSupabase = import.meta.env?.VITE_FRIENDS_SUPABASE === "1" && clienteSupabase != null;
export const repoFriends = friendsEnSupabase ? createFriendsSupabaseRepo(clienteSupabase) : createFriendsRepo();
export const catalogoFriends = {
  consultarCatalogoPaquetes: repoFriends.consultarCatalogoPaquetes,
  detalleCatalogoPaquete: repoFriends.detalleCatalogoPaquete,
};
