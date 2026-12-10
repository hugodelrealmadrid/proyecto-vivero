/* CU01–CU03 · Gestión de personal (diagrama Trabajador, Puesto, BajaPersonal).
 * Los datos viven en este navegador. No alteran las cuentas de acceso ni Supabase. */

const KEY = "mapache.personal.demo.v1";
const clone = (v) => JSON.parse(JSON.stringify(v));
const texto = (v) => String(v ?? "").trim();
const hoy = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const PUESTOS = [
  { idPuesto: 1, nombre: "Supervisor", descripcion: "Supervisa la sucursal y las tareas", estado: "Activo" },
  { idPuesto: 2, nombre: "Jardinero", descripcion: "Cuida plantas, lotes y mantenimientos", estado: "Activo" },
  { idPuesto: 3, nombre: "Diseñador", descripcion: "Arma los paquetes de decoración", estado: "Activo" },
  { idPuesto: 4, nombre: "Conductor", descripcion: "Realiza las entregas del vivero", estado: "Activo" },
];

const leer = () => {
  try {
    const value = JSON.parse(localStorage.getItem(KEY));
    if (value?.version === 1) return value;
  } catch { /* almacenamiento vacío o inválido */ }
  const initial = { version: 1, puestos: PUESTOS, trabajadores: [], bajas: [], seq: 1 };
  guardar(initial);
  return initial;
};
const guardar = (d) => localStorage.setItem(KEY, JSON.stringify(d));
const transaccion = (fn) => { const d = leer(); const result = fn(d); guardar(d); return clone(result); };

function validarDatos(datos, d, idExcluido = null) {
  const nombres = texto(datos.nombres);
  const apellidos = texto(datos.apellidos);
  const documento = texto(datos.documento);
  const telefono = texto(datos.telefono);
  if (!nombres || !apellidos || !documento || !telefono) throw Error("Nombres, apellidos, documento y teléfono son obligatorios.");
  if (!/^\d{5,12}$/.test(documento)) throw Error("El documento debe tener entre 5 y 12 dígitos.");
  if (!/^[0-9+\s()-]{7,20}$/.test(telefono)) throw Error("Revisa el teléfono: usa al menos 7 números.");
  const puesto = d.puestos.find((p) => p.idPuesto === Number(datos.idPuesto));
  if (!puesto || puesto.estado !== "Activo") throw Error("Asigna un puesto activo.");
  const duplicado = d.trabajadores.find((t) => t.idTrabajador !== idExcluido && t.documento === documento);
  if (duplicado) throw Error(`Ya existe un trabajador con el documento ${documento}: ${duplicado.nombres} ${duplicado.apellidos}.`);
  return { nombres, apellidos, documento, telefono, idPuesto: puesto.idPuesto };
}

export const personalRepo = {
  modo: "demostracion local",
  async listar() { return clone(leer()); },
  validarDatos(datos, idExcluido = null) { return validarDatos(datos, leer(), idExcluido); },
  async registrarTrabajador(datos) { return transaccion((d) => {
    const limpio = validarDatos(datos, d);
    const trabajador = { idTrabajador: d.seq++, ...limpio, estado: "Activo" };
    d.trabajadores.unshift(trabajador);
    return trabajador;
  }); },
  async actualizarTrabajador(idTrabajador, datos) { return transaccion((d) => {
    const actual = d.trabajadores.find((t) => t.idTrabajador === idTrabajador);
    if (!actual) throw Error("No se encontró el trabajador.");
    if (actual.estado !== "Activo") throw Error("No se puede actualizar un trabajador dado de baja.");
    const limpio = validarDatos(datos, d, idTrabajador);
    Object.assign(actual, limpio);
    return actual;
  }); },
  async darBajaTrabajador({ idTrabajador, motivo, observacion }) { return transaccion((d) => {
    const motivoLimpio = texto(motivo);
    if (!motivoLimpio) throw Error("El motivo de la baja es obligatorio.");
    const actual = d.trabajadores.find((t) => t.idTrabajador === idTrabajador);
    if (!actual) throw Error("No se encontró el trabajador.");
    if (actual.estado !== "Activo") throw Error("Este trabajador ya está de baja.");
    if (d.bajas.some((b) => b.idTrabajador === idTrabajador)) throw Error("Este trabajador ya tiene una baja registrada.");
    actual.estado = "Inactivo";
    const baja = {
      idBajaPersonal: d.seq++,
      idTrabajador,
      fechaBaja: hoy(),
      motivo: motivoLimpio,
      observacion: texto(observacion),
    };
    d.bajas.unshift(baja);
    return baja;
  }); },
};
