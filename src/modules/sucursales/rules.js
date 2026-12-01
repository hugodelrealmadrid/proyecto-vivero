/* Reglas de negocio de Gestión de sucursales (UC1-UC4).
 * Son funciones puras: las usan el repositorio local, la interfaz y las pruebas.
 * La base de datos (supabase/sucursales.sql) aplica las mismas reglas. */

export const ROLES_PERMISOS = {
  supervisor: ["ver_sucursal", "gestionar_tareas", "registrar_ventas", "ver_stock"],
  jardinero: ["ver_tareas_asignadas", "registrar_actividad_cuidado"],
  disenador: ["ver_paquetes", "gestionar_paquetes"],
  conductor: ["ver_entregas_asignadas", "actualizar_estado_entrega"],
};

export const ROLES_NOMBRE = {
  supervisor: "Supervisor",
  jardinero: "Jardinero",
  disenador: "Diseñador de ambientes",
  conductor: "Conductor",
};

const TELEFONO = /^[0-9+()\-\s]{6,20}$/;

export const normalizar = (texto) =>
  String(texto ?? "").trim().replace(/\s+/g, " ");

/** Valida los datos del formulario (UC1 4b/4c y UC2 4b). Devuelve { campo: mensaje }. */
export function validarSucursal(datos) {
  const errores = {};
  if (!normalizar(datos.nombre)) errores.nombre = "El nombre es obligatorio.";
  else if (normalizar(datos.nombre).length > 100)
    errores.nombre = "El nombre no puede superar 100 caracteres.";
  if (!normalizar(datos.direccion))
    errores.direccion = "La dirección es obligatoria.";
  else if (normalizar(datos.direccion).length > 200)
    errores.direccion = "La dirección no puede superar 200 caracteres.";
  const telefono = normalizar(datos.telefono);
  if (!telefono) errores.telefono = "El teléfono es obligatorio.";
  else if (!TELEFONO.test(telefono))
    errores.telefono =
      "El teléfono solo admite números, +, -, paréntesis y espacios (6 a 20 caracteres).";
  return errores;
}

export const mismoNombre = (a, b) =>
  normalizar(a).toLocaleLowerCase("es") === normalizar(b).toLocaleLowerCase("es");

/** Genera el siguiente código SUC-001, SUC-002... (UC1: código automático y secuencial). */
export function siguienteCodigo(sucursales) {
  const max = sucursales.reduce((m, s) => {
    const n = /^SUC-(\d+)$/.exec(s.codigo)?.[1];
    return n ? Math.max(m, Number(n)) : m;
  }, 0);
  return `SUC-${String(max + 1).padStart(3, "0")}`;
}

export class ReglaError extends Error {
  constructor(message, campo) {
    super(message);
    this.name = "ReglaError";
    this.campo = campo;
  }
}
