/* Reglas de negocio del Grupo Mapache (UC1-UC12).
 * Funciones puras: las usan la interfaz, el repositorio local y las pruebas.
 * Las funciones SQL de supabase/mapache_vivero_db.sql aplican las mismas reglas en la base. */

export class ReglaError extends Error {
  constructor(message, campo) {
    super(message);
    this.name = "ReglaError";
    this.campo = campo;
  }
}

/* UC4: mapeo fijo rol -> permisos (no configurable por el Administrador). En vivero-db el
 * acceso real lo da el rol del perfil más la asignación vigente a la sucursal. */
export const ROLES_PERMISOS = {
  supervisor: ["Ver su sucursal", "Gestionar tareas", "Registrar ventas", "Gestionar stock, compras y proveedores"],
  jardinero: ["Ver tareas asignadas", "Registrar actividades de cuidado", "Consultar inventario de su sucursal"],
  disenador: ["Ver y gestionar paquetes", "Consultar inventario de su sucursal"],
  conductor: ["Ver entregas asignadas", "Actualizar estado de entregas"],
};

export const ROLES_NOMBRE = {
  supervisor: "Supervisor",
  jardinero: "Jardinero",
  disenador: "Diseñador de ambientes",
  conductor: "Conductor",
};

export const nombreRol = (rol) => ROLES_NOMBRE[rol] ?? "Sin rol de personal";

export const normalizar = (texto) => String(texto ?? "").trim().replace(/\s+/g, " ");

export const mismoTexto = (a, b) =>
  normalizar(a).toLocaleLowerCase("es") === normalizar(b).toLocaleLowerCase("es");

const TELEFONO = /^[0-9+()\-\s]{6,20}$/;

const largo = (errores, campo, valor, etiqueta, max) => {
  if (!normalizar(valor)) errores[campo] = `${etiqueta} es obligatorio.`;
  else if (normalizar(valor).length > max) errores[campo] = `${etiqueta} no puede superar ${max} caracteres.`;
};

/* ---------------- Módulo 1: Gestión de sucursales ---------------- */

/** UC1 4b/4c y UC2 4b. Devuelve { campo: mensaje }. */
export function validarSucursal(datos) {
  const errores = {};
  largo(errores, "nombre", datos.nombre, "El nombre", 100);
  if (!normalizar(datos.direccion)) errores.direccion = "La dirección es obligatoria.";
  else if (normalizar(datos.direccion).length > 200) errores.direccion = "La dirección no puede superar 200 caracteres.";
  const telefono = normalizar(datos.telefono);
  if (!telefono) errores.telefono = "El teléfono es obligatorio.";
  else if (!TELEFONO.test(telefono))
    errores.telefono = "El teléfono solo admite números, +, -, paréntesis y espacios (6 a 20 caracteres).";
  return errores;
}

/** UC1 5a: código automático y secuencial SUC-001, SUC-002... */
export function siguienteCodigo(sucursales) {
  const max = sucursales.reduce((m, s) => {
    const n = /^SUC-(\d+)$/.exec(s.codigo)?.[1];
    return n ? Math.max(m, Number(n)) : m;
  }, 0);
  return `SUC-${String(max + 1).padStart(3, "0")}`;
}

/* ---------------- Módulo 2: Material y proveedores ---------------- */

/** UC6 4a y UC7 4a. */
export function validarProveedor(datos) {
  const errores = {};
  largo(errores, "nombre", datos.nombre, "El nombre o empresa", 150);
  largo(errores, "contacto", datos.contacto, "El contacto", 200);
  if (!Array.isArray(datos.materiales) || datos.materiales.length === 0)
    errores.materiales = "Selecciona al menos un material que provee.";
  return errores;
}

export function validarMaterial(datos) {
  const errores = {};
  largo(errores, "nombre", datos.nombre, "El nombre", 150);
  largo(errores, "tipo", datos.tipo, "El tipo de material", 80);
  largo(errores, "unidad", datos.unidad, "La unidad", 30);
  const costo = Number(datos.costo ?? 0);
  if (!Number.isFinite(costo) || costo < 0) errores.costo = "El costo referencial debe ser un número mayor o igual a 0.";
  return errores;
}

/** UC12 4a: número positivo. Devuelve el mensaje de error o "". */
export function validarUmbral(valor) {
  const texto = String(valor ?? "").trim().replace(",", ".");
  if (!texto) return "Ingresa la cantidad mínima.";
  const n = Number(texto);
  if (!Number.isFinite(n)) return "El umbral debe ser un número.";
  if (n <= 0) return "El umbral debe ser un número positivo.";
  return "";
}

export const aNumero = (valor) => Number(String(valor ?? "").trim().replace(",", "."));

/** UC8: valida las líneas { material_id, cantidad, precio_unitario }. Devuelve mensaje o "". */
export function validarItemsCompra(items) {
  if (!Array.isArray(items) || items.length === 0) return "Agrega al menos un material a la compra.";
  for (const [i, it] of items.entries()) {
    const n = i + 1;
    if (!it.material_id) return `Línea ${n}: selecciona el material.`;
    const cantidad = aNumero(it.cantidad);
    const precio = aNumero(it.precio_unitario);
    if (!Number.isFinite(cantidad) || cantidad <= 0) return `Línea ${n}: la cantidad debe ser mayor que 0.`;
    if (!Number.isFinite(precio) || precio < 0) return `Línea ${n}: el precio debe ser un número mayor o igual a 0.`;
  }
  return "";
}

/** UC8 4: total en tiempo real. */
export const totalCompra = (items) =>
  Math.round(
    items.reduce((t, it) => {
      const c = aNumero(it.cantidad);
      const p = aNumero(it.precio_unitario);
      return Number.isFinite(c) && Number.isFinite(p) ? t + c * p : t;
    }, 0) * 100,
  ) / 100;

export const codigoComprobante = (id) => `CMP-${String(id).padStart(6, "0")}`;

/** UC11: un material está bajo cuando lo disponible es menor que su umbral. */
export const estaBajo = (disponible, umbral) => Number(umbral) > 0 && Number(disponible) < Number(umbral);

export const mensajeAlerta = (disponible, umbral) =>
  `Stock disponible ${disponible} por debajo del mínimo ${umbral}`;

export const bs = (n) =>
  `Bs ${Number(n ?? 0).toLocaleString("es-BO", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const fecha = (iso) => (iso ? new Date(iso).toLocaleDateString("es-BO") : "—");
export const fechaHora = (iso) =>
  iso ? new Date(iso).toLocaleString("es-BO", { dateStyle: "short", timeStyle: "short" }) : "—";

/* ---------------- UC13: trasladar stock entre sucursales ---------------- */

/** UC13 4a: cantidad positiva con hasta 3 decimales y motivo obligatorio. Devuelve { campo: mensaje }. */
export function validarTraslado({ cantidad, motivo }) {
  const errores = {};
  const texto = String(cantidad ?? "").trim().replace(",", ".");
  const n = Number(texto);
  if (!texto) errores.cantidad = "Ingresa la cantidad a trasladar.";
  else if (!Number.isFinite(n)) errores.cantidad = "La cantidad debe ser un número.";
  else if (n <= 0) errores.cantidad = "La cantidad debe ser mayor que 0.";
  else if (!/^\d+(\.\d{1,3})?$/.test(texto)) errores.cantidad = "La cantidad admite hasta 3 decimales.";
  if (!normalizar(motivo)) errores.motivo = "El motivo es obligatorio.";
  return errores;
}
