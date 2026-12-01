/* Repositorio local (sin Supabase): guarda en localStorage del navegador, o en
 * memoria durante las pruebas. Sirve para probar la interfaz sin claves y
 * replica exactamente las reglas de las funciones SQL de Supabase. */
import {
  ReglaError,
  ROLES_PERMISOS,
  mismoNombre,
  normalizar,
  siguienteCodigo,
  validarSucursal,
} from "./rules.js";

const KEY = "mapache.sucursales.v1";
const ahora = () => new Date().toISOString();

export function semilla() {
  return {
    seq: 100,
    sucursales: [
      { id: 1, codigo: "SUC-001", nombre: "Sucursal Central", direccion: "Av. América #1234, Cochabamba", telefono: "4401010", estado: "Activa", creada_por: "Administrador", creada_en: "2026-01-10T12:00:00.000Z", baja_por: null, baja_en: null },
      { id: 2, codigo: "SUC-002", nombre: "Sucursal Quillacollo", direccion: "Av. Blanco Galindo Km 12, Quillacollo", telefono: "4262020", estado: "Activa", creada_por: "Administrador", creada_en: "2026-01-10T12:00:00.000Z", baja_por: null, baja_en: null },
    ],
    empleados: [
      { id: 1, nombre: "Lucía Fernández Vega", rol: "supervisor", documento: "1000002", telefono: "70000002", sucursal_id: 1, disponible: false },
      { id: 2, nombre: "Pedro Quispe Choque", rol: "jardinero", documento: "1000003", telefono: "70000003", sucursal_id: 1, disponible: false },
      { id: 3, nombre: "Andrea Salazar Ríos", rol: "disenador", documento: "1000005", telefono: "70000005", sucursal_id: 1, disponible: false },
      { id: 4, nombre: "Miguel Torrez López", rol: "conductor", documento: "1000006", telefono: "70000006", sucursal_id: 1, disponible: false },
      { id: 5, nombre: "Jorge Vargas Cruz", rol: "supervisor", documento: "1000007", telefono: "70000007", sucursal_id: 2, disponible: false },
      { id: 6, nombre: "Elena Rocha Mendoza", rol: "jardinero", documento: "1000008", telefono: "70000008", sucursal_id: 2, disponible: true },
      { id: 7, nombre: "Diego Arce Villca", rol: "jardinero", documento: "1000009", telefono: null, sucursal_id: null, disponible: false },
    ],
    stock: [
      { id: 1, material: "Tierra negra (bolsa 25 kg)", sucursal_id: 1, cantidad: 40 },
      { id: 2, material: "Insecticida orgánico (litro)", sucursal_id: 1, cantidad: 3 },
      { id: 3, material: "Macetas de barro N.° 5", sucursal_id: 2, cantidad: 25 },
    ],
    movimientos: [],
    bitacora: [],
  };
}

export function createLocalRepo(storage = globalThis.localStorage) {
  let memoria = null;
  const cargar = () => {
    if (memoria) return memoria;
    try {
      const raw = storage?.getItem(KEY);
      memoria = raw ? JSON.parse(raw) : semilla();
    } catch {
      memoria = semilla();
    }
    return memoria;
  };
  const guardar = () => {
    try {
      storage?.setItem(KEY, JSON.stringify(memoria));
    } catch {
      /* sin almacenamiento: se conserva en memoria */
    }
  };
  const copia = (x) => JSON.parse(JSON.stringify(x));
  const sucursal = (db, id) => db.sucursales.find((s) => s.id === Number(id));
  const auditar = (db, entidad, id, accion, detalle, actor) =>
    db.bitacora.push({ id: ++db.seq, entidad, registro_id: id, accion, detalle, usuario: actor, fecha: ahora() });

  const validar = (db, datos, idActual) => {
    const errores = validarSucursal(datos);
    const campo = Object.keys(errores)[0];
    if (campo) throw new ReglaError(errores[campo], campo);
    if (db.sucursales.some((s) => s.id !== idActual && mismoNombre(s.nombre, datos.nombre)))
      throw new ReglaError("Ya existe una sucursal con ese nombre. Corrige el nombre.", "nombre");
  };

  return {
    modo: "local",
    async listarSucursales() {
      return copia(cargar().sucursales).sort((a, b) => a.codigo.localeCompare(b.codigo));
    },
    async listarEmpleados(sucursalId) {
      const db = cargar();
      return copia(db.empleados.filter((e) => e.sucursal_id === Number(sucursalId)));
    },
    /** UC1 */
    async registrarSucursal(datos, actor = "Administrador") {
      const db = cargar();
      validar(db, datos, null);
      const nueva = {
        id: ++db.seq,
        codigo: siguienteCodigo(db.sucursales),
        nombre: normalizar(datos.nombre),
        direccion: normalizar(datos.direccion),
        telefono: normalizar(datos.telefono),
        estado: "Activa",
        creada_por: actor,
        creada_en: ahora(),
        baja_por: null,
        baja_en: null,
      };
      db.sucursales.push(nueva);
      auditar(db, "sucursal", nueva.id, "Crear", `Sucursal ${nueva.codigo} registrada`, actor);
      guardar();
      return copia(nueva);
    },
    /** UC2 */
    async editarSucursal(id, datos, actor = "Administrador") {
      const db = cargar();
      const s = sucursal(db, id);
      if (!s) throw new ReglaError("La sucursal no existe.");
      if (s.estado !== "Activa") throw new ReglaError("Solo se pueden editar sucursales activas.");
      validar(db, datos, s.id);
      Object.assign(s, {
        nombre: normalizar(datos.nombre),
        direccion: normalizar(datos.direccion),
        telefono: normalizar(datos.telefono),
      });
      auditar(db, "sucursal", s.id, "Modificar", `Datos de ${s.codigo} actualizados`, actor);
      guardar();
      return copia(s);
    },
    /** UC3 paso 1: qué personal y stock tiene la sucursal (extensiones 1a y 1b). */
    async resumenBaja(id) {
      const db = cargar();
      const s = sucursal(db, id);
      if (!s) throw new ReglaError("La sucursal no existe.");
      return {
        sucursal: copia(s),
        empleados: copia(db.empleados.filter((e) => e.sucursal_id === s.id)),
        stock: copia(db.stock.filter((x) => x.sucursal_id === s.id && x.cantidad > 0)),
      };
    },
    /** UC3 */
    async darDeBaja(id, { confirmaPersonal = false, confirmaStock = false } = {}, actor = "Administrador") {
      const db = cargar();
      const s = sucursal(db, id);
      if (!s) throw new ReglaError("La sucursal no existe.");
      if (s.estado !== "Activa") throw new ReglaError("La sucursal ya está inactiva.");
      const personal = db.empleados.filter((e) => e.sucursal_id === s.id);
      const stock = db.stock.filter((x) => x.sucursal_id === s.id && x.cantidad > 0);
      if (personal.length && !confirmaPersonal)
        throw new ReglaError("La sucursal tiene personal asignado: reasígnalo (Asignar personal) o confirma dejarlo sin sucursal.", "personal");
      if (stock.length && !confirmaStock)
        throw new ReglaError("La sucursal tiene stock de materiales: confirma que se da de baja como pérdida.", "stock");
      personal.forEach((e) => {
        e.sucursal_id = null;
        e.disponible = false;
      });
      stock.forEach((x) => {
        db.movimientos.push({ id: ++db.seq, stock_id: x.id, tipo: "Baja por cierre de sucursal", cantidad: -x.cantidad, usuario: actor, fecha: ahora() });
        x.cantidad = 0;
      });
      s.estado = "Inactiva";
      s.baja_por = actor;
      s.baja_en = ahora();
      auditar(db, "sucursal", s.id, "Baja", `${s.codigo} dada de baja; ${personal.length} empleados sin sucursal; ${stock.length} stocks en cero`, actor);
      guardar();
      return copia(s);
    },
    /** UC4 paso 2: personal sin sucursal o marcado para reasignar. */
    async personalDisponible() {
      const db = cargar();
      return copia(db.empleados.filter((e) => e.sucursal_id == null || e.disponible));
    },
    /** UC4 */
    async asignarPersonal(sucursalId, empleadoId, { reasignar = false } = {}, actor = "Administrador") {
      const db = cargar();
      const s = sucursal(db, sucursalId);
      if (!s) throw new ReglaError("La sucursal no existe.");
      if (s.estado !== "Activa") throw new ReglaError("No se puede asignar personal a una sucursal inactiva.");
      const e = db.empleados.find((x) => x.id === Number(empleadoId));
      if (!e) throw new ReglaError("El empleado no existe.");
      if (e.sucursal_id === s.id) throw new ReglaError("El empleado ya está asignado a esta sucursal.");
      if (e.sucursal_id != null && !reasignar) {
        const actual = sucursal(db, e.sucursal_id);
        throw new ReglaError(`El empleado ya está asignado a ${actual.nombre}. ¿Reasignarlo?`, "reasignar");
      }
      e.sucursal_id = s.id;
      e.disponible = false;
      e.permisos = ROLES_PERMISOS[e.rol] ?? [];
      auditar(db, "empleado", e.id, "Asignar", `${e.nombre} asignado a ${s.codigo}`, actor);
      guardar();
      return copia(e);
    },
    reiniciar() {
      memoria = semilla();
      guardar();
    },
  };
}
