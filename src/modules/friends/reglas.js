/* Reglas de negocio del Grupo Friends (Módulo 4 Tareas y Módulo 6 Paquetes).
 * Funciones puras: las usan la interfaz, el repositorio de prueba y las pruebas automáticas.
 * Parte de Mayerli Quinteros Silva: UC4.1 Registrar Tarea, UC4.5 Visualizar Trabajador y
 * UC6.4 Modificar Paquete. */

export class ReglaError extends Error {
  constructor(message, campo, datos) {
    super(message);
    this.name = "ReglaError";
    this.campo = campo; // campo del formulario que hay que corregir (si corresponde)
    this.datos = datos; // información extra para la pantalla (por ejemplo, el aumento de costo)
  }
}

/* ---------------------------- Catálogos fijos ---------------------------- */

/** Estados de una tarea según el informe (UC4.2). */
export const ESTADOS_TAREA = {
  PENDIENTE_ASIGNACION: "Pendiente de asignación",
  PENDIENTE: "Pendiente",
  EN_TRABAJO: "En Trabajo",
  COMPLETADO: "Completado",
  CANCELADA: "Cancelada",
};

/** Estados que cuentan como "carga de trabajo" (HU-4.5: carga = tareas Pendiente / En Trabajo). */
export const ESTADOS_ACTIVOS = ["PENDIENTE", "EN_TRABAJO"];

/** Estados de un paquete de decoración (UC6.1 a UC6.6). */
export const ESTADOS_PAQUETE = {
  DISPONIBLE: "Disponible",
  COTIZADO: "Cotizado",
  ACEPTADO: "Aceptado",
  EN_EJECUCION: "En ejecución",
};

/** Paquetes vinculados a un cliente: al modificarlos se ajustan reservas y se cotiza de nuevo. */
export const ESTADOS_ASIGNADOS = ["COTIZADO", "ACEPTADO", "EN_EJECUCION"];

export const PRIORIDADES = ["ALTA", "MEDIA", "BAJA"];

/** Tipo de trabajo → especialidad que debe tener el trabajador (UC4.1 paso 4). */
export const TIPOS_TRABAJO = {
  "Poda": "Poda y mantenimiento",
  "Mantenimiento de jardín": "Poda y mantenimiento",
  "Riego": "Riego",
  "Control de plagas": "Fitosanidad",
  "Trasplante": "Propagación y trasplante",
  "Decoración de evento": "Decoración",
};

/** Máximo de tareas activas de un trabajador en un mismo día para considerarlo disponible. */
export const TAREAS_POR_DIA = 2;

/** Aumento de costo que dispara la alerta de UC6.4 extensión 6.a. */
export const LIMITE_AUMENTO = 0.1;

/* ---------------------------- Utilidades ---------------------------- */

export const normalizar = (texto) => String(texto ?? "").trim().replace(/\s+/g, " ");
export const aNumero = (valor) => Number(String(valor ?? "").trim().replace(",", "."));
export const redondear = (n) => Math.round(Number(n) * 100) / 100;

/** Fecha local de hoy en formato AAAA-MM-DD (el input type="date" usa este formato). */
export function hoy(ahora = new Date()) {
  const mes = String(ahora.getMonth() + 1).padStart(2, "0");
  const dia = String(ahora.getDate()).padStart(2, "0");
  return `${ahora.getFullYear()}-${mes}-${dia}`;
}

export const codigoTarea = (id) => `TAR-${String(id).padStart(5, "0")}`;
export const codigoCotizacion = (paqueteId, version) => `COT-${String(paqueteId).padStart(4, "0")}-v${version}`;

export const bs = (n) =>
  `Bs ${Number(n ?? 0).toLocaleString("es-BO", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const fecha = (iso) => {
  if (!iso) return "—";
  // Las fechas AAAA-MM-DD se muestran sin convertir de zona horaria para no perder un día.
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso.split("-").reverse().join("/");
  return new Date(iso).toLocaleDateString("es-BO");
};

/* ---------------------------- UC4.1 Registrar Tarea ---------------------------- */

/** Valida el formulario de UC4.1 (extensión 4.a). Devuelve { campo: mensaje }. */
export function validarTarea(datos, fechaHoy = hoy()) {
  const errores = {};
  if (!TIPOS_TRABAJO[datos.tipo_trabajo]) errores.tipo_trabajo = "Selecciona el tipo de trabajo.";
  const descripcion = normalizar(datos.descripcion);
  if (!descripcion) errores.descripcion = "La descripción es obligatoria.";
  else if (descripcion.length > 500) errores.descripcion = "La descripción no puede superar 500 caracteres.";
  const ubicacion = normalizar(datos.ubicacion);
  if (!ubicacion) errores.ubicacion = "La ubicación o dirección es obligatoria.";
  else if (ubicacion.length > 200) errores.ubicacion = "La ubicación no puede superar 200 caracteres.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(datos.fecha_programada ?? ""))) errores.fecha_programada = "Ingresa una fecha programada válida.";
  else if (datos.fecha_programada < fechaHoy) errores.fecha_programada = "La fecha programada no puede ser anterior a hoy.";
  if (!PRIORIDADES.includes(datos.prioridad)) errores.prioridad = "Selecciona la prioridad.";
  const error = validarMaterialesTarea(datos.materiales ?? []);
  if (error) errores.materiales = error;
  return errores;
}

/** Líneas de materiales { material_id, cantidad }: la lista puede estar vacía. */
export function validarMaterialesTarea(materiales) {
  const vistos = new Set();
  for (const [i, linea] of materiales.entries()) {
    const n = i + 1;
    if (!linea.material_id) return `Material ${n}: selecciona el material.`;
    if (vistos.has(String(linea.material_id))) return `Material ${n}: el material está repetido; suma las cantidades en una sola línea.`;
    vistos.add(String(linea.material_id));
    const cantidad = aNumero(linea.cantidad);
    if (!Number.isFinite(cantidad) || cantidad <= 0) return `Material ${n}: la cantidad debe ser mayor que 0.`;
  }
  return "";
}

/** ¿El trabajador tiene la especialidad que pide el tipo de trabajo? */
export const especialidadCompatible = (trabajador, tipoTrabajo) =>
  !tipoTrabajo || trabajador.especialidad === TIPOS_TRABAJO[tipoTrabajo];

/**
 * Asignación automática (UC4.1 paso 4 y HU-4.1b): entre los trabajadores disponibles en la fecha
 * y con la especialidad requerida, elige al de menor carga. Desempate (D-01, propuesta pendiente
 * de aprobar por el equipo): menor carga y luego orden alfabético del nombre.
 * Devuelve el trabajador elegido o null si no hay ninguno (extensión 4.b).
 */
export function elegirAutomatico(trabajadores, tipoTrabajo) {
  const aptos = trabajadores.filter((t) => t.disponible_fecha && especialidadCompatible(t, tipoTrabajo));
  aptos.sort((a, b) => a.carga - b.carga || a.nombre.localeCompare(b.nombre, "es"));
  return aptos[0] ?? null;
}

/* ---------------------------- UC6.4 Modificar Paquete ---------------------------- */

/** Costo referencial = suma de cantidad × costo de cada elemento (UC6.1 paso 7 / UC6.4 paso 6). */
export function costoReferencial(elementos, costoDe) {
  return redondear(elementos.reduce((total, el) => total + aNumero(el.cantidad) * Number(costoDe(el) ?? 0), 0));
}

/** Variación del costo respecto al original (0.15 = +15 %). */
export const variacionCosto = (anterior, nuevo) => (Number(anterior) > 0 ? (Number(nuevo) - Number(anterior)) / Number(anterior) : 0);

/** Precio sugerido: conserva el margen que tenía el paquete al recalcular el costo. */
export function precioSugerido(precioAnterior, costoAnterior, costoNuevo) {
  if (!(Number(costoAnterior) > 0)) return redondear(precioAnterior);
  return redondear((Number(precioAnterior) * Number(costoNuevo)) / Number(costoAnterior));
}

/** Valida los cambios de UC6.4. Devuelve { campo: mensaje }. */
export function validarCambiosPaquete(datos, { enEjecucion = false, asignado = false } = {}) {
  const errores = {};
  const nombre = normalizar(datos.nombre);
  if (!nombre) errores.nombre = "El nombre del paquete es obligatorio.";
  else if (nombre.length > 120) errores.nombre = "El nombre no puede superar 120 caracteres.";
  if (normalizar(datos.especificaciones).length > 1000) errores.especificaciones = "Las especificaciones no pueden superar 1000 caracteres.";
  const precioTexto = String(datos.precio ?? "").trim().replace(",", ".");
  const precio = Number(precioTexto);
  if (!precioTexto || !Number.isFinite(precio) || precio <= 0) errores.precio = "El precio debe ser un número mayor que 0.";
  else if (!/^\d+(\.\d{1,2})?$/.test(precioTexto)) errores.precio = "El precio admite como máximo dos decimales.";
  const elementos = datos.elementos ?? [];
  if (!elementos.length) errores.elementos = "El paquete debe tener al menos un elemento.";
  else {
    const vistos = new Set();
    for (const [i, el] of elementos.entries()) {
      const clave = `${el.tipo}-${el.ref_id}`;
      if (!el.tipo || !el.ref_id) { errores.elementos = `Elemento ${i + 1}: selecciona la planta, material o servicio.`; break; }
      if (vistos.has(clave)) { errores.elementos = `Elemento ${i + 1}: está repetido; suma las cantidades en una sola línea.`; break; }
      vistos.add(clave);
      const cantidad = aNumero(el.cantidad);
      if (!Number.isFinite(cantidad) || cantidad <= 0) { errores.elementos = `Elemento ${i + 1}: la cantidad debe ser mayor que 0.`; break; }
    }
  }
  if (asignado && datos.fecha_entrega !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(String(datos.fecha_entrega ?? "")))
    errores.fecha_entrega = "Ingresa la fecha de entrega.";
  if (enEjecucion && !normalizar(datos.motivo)) errores.motivo = "El paquete está en ejecución: indica el motivo o la solicitud del Cliente (extensión 3.a).";
  return errores;
}
