/* Reglas de negocio de la parte de José Manuel Yanarico Quispe (Grupo Friends).
 * Funciones puras: las usan la interfaz, el repositorio de prueba y las pruebas automáticas.
 *
 *   UC4.3 Modificar / Reasignar Tarea   → HU-4.3a, HU-4.3b, HU-4.3c
 *   UC6.2 Crear Paquete Personalizado   → HU-6.2a, HU-6.2b
 *   UC6.6 Asignar Paquete a Proyecto / Cliente → HU-6.6a, HU-6.6b
 */
import {
  ESTADOS_PAQUETE,
  ESTADOS_TAREA,
  PRIORIDADES,
  TIPOS_TRABAJO,
  aNumero,
  hoy,
  normalizar,
  validarCambiosPaquete,
} from "./reglas.js";

/* ============================ UC4.3 Modificar / Reasignar Tarea ============================ */

/** HU-4.3a: solo se modifican las tareas Pendiente de asignación, Pendiente o En Trabajo. */
export const ESTADOS_EDITABLES = ["PENDIENTE_ASIGNACION", "PENDIENTE", "EN_TRABAJO"];

/** HU-4.3b: máquina de estados. Cualquier otra transición está prohibida (ej. Cancelada → En Trabajo). */
export const ACCIONES_ESTADO = {
  INICIAR: { desde: ["PENDIENTE"], hasta: "EN_TRABAJO", verbo: "iniciar", etiqueta: "Iniciar" },
  COMPLETAR: { desde: ["EN_TRABAJO"], hasta: "COMPLETADO", verbo: "completar", etiqueta: "Completar" },
  REABRIR: { desde: ["COMPLETADO"], hasta: "PENDIENTE", verbo: "reabrir", etiqueta: "Reabrir" },
};

export const transicionPermitida = (accion, estado) => ACCIONES_ESTADO[accion]?.desde.includes(estado) ?? false;

export const motivoTransicionNoPermitida = (accion, estado) =>
  `Transición no permitida: una tarea «${ESTADOS_TAREA[estado] ?? estado}» no se puede ${ACCIONES_ESTADO[accion]?.verbo ?? "cambiar"}. ` +
  `Solo se puede ${Object.values(ACCIONES_ESTADO).filter((a) => a.desde.includes(estado)).map((a) => a.verbo).join(" o ") || "consultar"} desde ese estado.`;

export const CAMPOS_TAREA = {
  tipo_trabajo: "Tipo de trabajo",
  descripcion: "Descripción",
  ubicacion: "Ubicación",
  fecha_programada: "Fecha programada",
  prioridad: "Prioridad",
  trabajador_id: "Trabajador",
};

/**
 * Valida el formulario de edición (HU-4.3a: «datos inválidos → no se aplica ningún cambio»).
 * La fecha puede quedar como estaba aunque ya haya pasado; si se cambia no puede ser anterior a hoy.
 */
export function validarEdicionTarea(datos, actual, fechaHoy = hoy()) {
  const errores = {};
  if (!TIPOS_TRABAJO[datos.tipo_trabajo]) errores.tipo_trabajo = "Selecciona el tipo de trabajo.";
  const descripcion = normalizar(datos.descripcion);
  if (!descripcion) errores.descripcion = "La descripción es obligatoria.";
  else if (descripcion.length > 500) errores.descripcion = "La descripción no puede superar 500 caracteres.";
  const ubicacion = normalizar(datos.ubicacion);
  if (!ubicacion) errores.ubicacion = "La ubicación o dirección es obligatoria.";
  else if (ubicacion.length > 200) errores.ubicacion = "La ubicación no puede superar 200 caracteres.";
  const fecha = String(datos.fecha_programada ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) errores.fecha_programada = "Ingresa una fecha programada válida.";
  else if (fecha < fechaHoy && fecha !== actual?.fecha_programada) errores.fecha_programada = "La fecha programada no puede ser anterior a hoy.";
  if (!PRIORIDADES.includes(datos.prioridad)) errores.prioridad = "Selecciona la prioridad.";
  return errores;
}

/** Diferencias entre la tarea guardada y los datos nuevos: [{ campo, antes, despues }]. */
export function cambiosDeTarea(actual, nuevo) {
  const normal = {
    tipo_trabajo: normalizar(nuevo.tipo_trabajo),
    descripcion: normalizar(nuevo.descripcion),
    ubicacion: normalizar(nuevo.ubicacion),
    fecha_programada: nuevo.fecha_programada,
    prioridad: nuevo.prioridad,
    trabajador_id: nuevo.trabajador_id ?? null,
  };
  return Object.keys(CAMPOS_TAREA)
    .filter((campo) => (actual[campo] ?? null) !== normal[campo])
    .map((campo) => ({ campo, antes: actual[campo] ?? null, despues: normal[campo] }));
}

/**
 * HU-4.3b: materiales realmente usados al completar. usados = [{ material_id, cantidad }].
 * Devuelve el mensaje del primer problema o "".
 */
export function validarMaterialesUsados(lineas, usados = []) {
  const idsTarea = new Set(lineas.map((l) => Number(l.material_id)));
  const vistos = new Set();
  for (const [i, u] of usados.entries()) {
    const id = Number(u.material_id);
    if (!idsTarea.has(id)) return `Material ${i + 1}: no pertenece a la tarea.`;
    if (vistos.has(id)) return `Material ${i + 1}: está repetido.`;
    vistos.add(id);
    const cantidad = aNumero(u.cantidad);
    if (!Number.isFinite(cantidad) || cantidad < 0) return `Material ${i + 1}: la cantidad usada debe ser un número igual o mayor que 0.`;
  }
  return "";
}

/* ============================ UC6.2 Crear Paquete Personalizado ============================ */

/** Un paquete personalizado es de un cliente: nunca se publica en el catálogo general (HU-6.2a). */
export const esDelCatalogo = (paquete) => paquete.estado === "DISPONIBLE" && paquete.tipo !== "PERSONALIZADO" && paquete.tipo !== "ASIGNADO";

export const codigoPaquetePersonalizado = (n) => `PER-${String(n).padStart(4, "0")}`;

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

/** Valida el formulario de UC6.2 en el orden de la pantalla. Devuelve { campo: mensaje }. */
export function validarPaquetePersonalizado(datos, fechaHoy = hoy()) {
  // El nombre, los elementos (sin repetir cargos) y el precio usan las mismas reglas que UC6.4 y UC6.1.
  const base = validarCambiosPaquete({ nombre: datos.nombre, precio: datos.precio, elementos: datos.elementos });
  const errores = {};
  if (base.nombre) errores.nombre = base.nombre;
  if (!datos.cliente_id) errores.cliente_id = "Selecciona el cliente del paquete.";
  if (!datos.sucursal_id) errores.sucursal_id = "Selecciona la sucursal que proveerá los materiales.";
  const ubicacion = normalizar(datos.ubicacion);
  if (!ubicacion) errores.ubicacion = "La ubicación del evento es obligatoria.";
  else if (ubicacion.length > 200) errores.ubicacion = "La ubicación no puede superar 200 caracteres.";
  const fecha = String(datos.fecha_entrega ?? "");
  if (!FECHA.test(fecha)) errores.fecha_entrega = "Ingresa una fecha válida para el evento.";
  else if (fecha < fechaHoy) errores.fecha_entrega = "La fecha del evento no puede ser anterior a hoy.";
  if (normalizar(datos.descripcion).length > 1000) errores.descripcion = "Las especificaciones no pueden superar 1000 caracteres.";
  if (normalizar(datos.tipo_evento).length > 60) errores.tipo_evento = "El tipo de evento no puede superar 60 caracteres.";
  if (base.elementos) errores.elementos = base.elementos;
  if (base.precio) errores.precio = base.precio;
  return errores;
}

/* ============================ UC6.6 Asignar Paquete a Cliente / Proyecto ============================ */

/**
 * Proyectos de prueba. Los datos de los grupos de Clientes y Proyectos todavía no están integrados:
 * cada proyecto pertenece a un cliente de los datos de prueba del Grupo Friends.
 */
export const PROYECTOS_PRUEBA = [
  { id: 1, nombre: "Graduación Colegio Don Bosco", cliente_id: 1 },
  { id: 2, nombre: "Gala Corporativa Sol 2026", cliente_id: 2 },
  { id: 3, nombre: "Aniversario 25 años", cliente_id: 3 },
  { id: 4, nombre: "Fiesta de Fin de Año Sol", cliente_id: 2 },
];

/** Valida el formulario de UC6.6 (HU-6.6a: falta de fecha o ubicación → se rechaza). */
export function validarAsignacion(datos, fechaHoy = hoy()) {
  const errores = {};
  if (!datos.cliente_id) errores.cliente_id = "Selecciona el cliente.";
  if (!datos.sucursal_id) errores.sucursal_id = "Selecciona la sucursal que proveerá los materiales.";
  const fecha = String(datos.fecha_entrega ?? "");
  if (!FECHA.test(fecha)) errores.fecha_entrega = "Ingresa la fecha del evento.";
  else if (fecha < fechaHoy) errores.fecha_entrega = "La fecha del evento no puede ser anterior a hoy.";
  const ubicacion = normalizar(datos.ubicacion);
  if (!ubicacion) errores.ubicacion = "La ubicación del evento es obligatoria.";
  else if (ubicacion.length > 200) errores.ubicacion = "La ubicación no puede superar 200 caracteres.";
  return errores;
}

/** HU-6.6b: la aprobación de la cotización exige evidencia (por ejemplo, el mensaje o firma del cliente). */
export function validarAprobacion(datos) {
  const errores = {};
  const evidencia = normalizar(datos.evidencia);
  if (!evidencia) errores.evidencia = "Registra la evidencia de la aprobación del cliente.";
  else if (evidencia.length < 5) errores.evidencia = "Describe la evidencia con más detalle (mínimo 5 caracteres).";
  else if (evidencia.length > 300) errores.evidencia = "La evidencia no puede superar 300 caracteres.";
  return errores;
}

/** Cotizaciones que el cliente todavía puede aprobar (la última versión enviada). */
export const COTIZACION_VIGENTE = ["ENVIADA", "PENDIENTE_REENVIO"];

export const textoEstadoPaquete = (estado) => ESTADOS_PAQUETE[estado] ?? estado;
