import { normalizar, redondear } from "./reglas.js";

const ESTADOS_SIN_INICIO = ["PENDIENTE_ASIGNACION", "PENDIENTE"];
const ESTADOS_CON_EJECUCION = ["EN_TRABAJO", "COMPLETADO"];
export const ESTADOS_CANCELABLES = [...ESTADOS_SIN_INICIO, "EN_TRABAJO"];
export const reservasPropiasTarea = (reservas, tarea) => reservas.filter((r) =>
  r.tarea_id === tarea.id && r.paquete_id == null && r.sucursal_id === tarea.sucursal_id);

export function motivoNoRetirarTarea(tarea, accion, historial = [], reservas = []) {
  if (accion === "CANCELAR") {
    return ESTADOS_CANCELABLES.includes(tarea.estado)
      ? "" : "El estado actual de la tarea no permite cancelarla.";
  }
  const iniciada = tarea.iniciada_en || tarea.completada_en || tarea.reabierta_en
    || tarea.materiales.some((linea) => linea.cantidad_usada > 0)
    || reservas.some((reserva) => reserva.consumida > 0)
    || historial.some((cambio) => [cambio.estado_anterior, cambio.estado_nuevo]
      .some((estado) => ESTADOS_CON_EJECUCION.includes(estado)));
  if (iniciada || ESTADOS_CON_EJECUCION.includes(tarea.estado)) return "La tarea ya se inició y no se puede eliminar.";
  return ESTADOS_SIN_INICIO.includes(tarea.estado) ? "" : "El estado actual de la tarea no permite eliminarla.";
}

export const pendienteDelPaquete = (linea) => redondear(Math.max(0,
  (linea.desde_paquete ?? 0) - (linea.cantidad_usada ?? 0),
));

export function perteneceAlCatalogo(paquete) {
  return paquete.estado === "DISPONIBLE" && paquete.cliente_id == null && paquete.proyecto_id == null
    && !["PERSONALIZADO", "ASIGNADO"].includes(paquete.tipo);
}

const comparable = (texto) => normalizar(texto).toLocaleLowerCase("es").normalize("NFD").replace(/\p{Diacritic}/gu, "");

export function filtrarCatalogo(paquetes, { texto = "", evento = "", estilo = "", precioMin = "", precioMax = "" } = {}) {
  const buscar = comparable(texto);
  return paquetes.filter((paquete) =>
    [paquete.nombre, paquete.descripcion].some((campo) => comparable(campo).includes(buscar))
    && (!evento || paquete.tipo_evento === evento)
    && (!estilo || paquete.estilo === estilo)
    && (precioMin === "" || paquete.precio >= Number(precioMin))
    && (precioMax === "" || paquete.precio <= Number(precioMax)));
}
