/* Repositorio local (modo de prueba, sin Supabase).
 * Guarda los datos en localStorage del navegador (o en memoria durante las pruebas) con la
 * misma forma que devuelven las funciones mapache_* de vivero-db y replica sus reglas,
 * para poder recorrer los 12 casos de uso sin claves ni conexión. */
import {
  ReglaError,
  codigoComprobante,
  estaBajo,
  mensajeAlerta,
  mismoTexto,
  normalizar,
  siguienteCodigo,
  validarItemsCompra,
  validarMaterial,
  validarProveedor,
  validarSucursal,
  validarTraslado,
  validarUmbral,
  aNumero,
} from "./rules.js";

const KEY = "mapache.vivero.v2";
const ahora = () => new Date().toISOString();
const copia = (x) => JSON.parse(JSON.stringify(x));
const T0 = "2026-11-20T14:00:00.000Z";

export function semilla() {
  return {
    seq: 1000,
    sucursales: [
      { id: 1, codigo: "SUC-001", nombre: "Sucursal Central", direccion: "Av. América #1234, Cochabamba", telefono: "4401010", estado: "ACTIVA", fecha_registro: T0, fecha_baja: null },
      { id: 2, codigo: "SUC-002", nombre: "Sucursal Quillacollo", direccion: "Av. Blanco Galindo Km 12, Quillacollo", telefono: "4262020", estado: "ACTIVA", fecha_registro: T0, fecha_baja: null },
    ],
    puestos: [
      { id: 1, nombre: "Supervisor de sucursal" },
      { id: 2, nombre: "Jardinero de vivero" },
      { id: 3, nombre: "Diseñador de ambientes" },
      { id: 4, nombre: "Conductor de reparto" },
    ],
    empleados: [
      { id: 1, nombre: "Lucía Fernández Vega", documento: "1000002", telefono: "70000002", rol: "supervisor" },
      { id: 2, nombre: "Pedro Quispe Choque", documento: "1000003", telefono: "70000003", rol: "jardinero" },
      { id: 3, nombre: "Andrea Salazar Ríos", documento: "1000005", telefono: "70000005", rol: "disenador" },
      { id: 4, nombre: "Miguel Torrez López", documento: "1000006", telefono: "70000006", rol: "conductor" },
      { id: 5, nombre: "Jorge Vargas Cruz", documento: "1000007", telefono: "70000007", rol: "supervisor" },
      { id: 6, nombre: "Elena Rocha Mendoza", documento: "1000008", telefono: "70000008", rol: "jardinero" },
      { id: 7, nombre: "Diego Arce Villca", documento: "1000009", telefono: null, rol: "jardinero" },
    ],
    asignaciones: [
      { id: 1, empleado_id: 1, sucursal_id: 1, puesto_id: 1, desde: T0, hasta: null },
      { id: 2, empleado_id: 2, sucursal_id: 1, puesto_id: 2, desde: T0, hasta: null },
      { id: 3, empleado_id: 3, sucursal_id: 1, puesto_id: 3, desde: T0, hasta: null },
      { id: 4, empleado_id: 4, sucursal_id: 1, puesto_id: 4, desde: T0, hasta: null },
      { id: 5, empleado_id: 5, sucursal_id: 2, puesto_id: 1, desde: T0, hasta: null },
      { id: 6, empleado_id: 6, sucursal_id: 2, puesto_id: 2, desde: T0, hasta: null },
    ],
    materiales: [
      { id: 1, nombre: "Tierra negra (bolsa 25 kg)", tipo: "Sustrato", unidad: "bolsa", descripcion: "Tierra negra cernida", costo: 35, estado: "ACTIVO" },
      { id: 2, nombre: "Insecticida orgánico", tipo: "Fitosanitario", unidad: "litro", descripcion: "Base de neem", costo: 60, estado: "ACTIVO" },
      { id: 3, nombre: "Maceta de barro N.° 5", tipo: "Maceta", unidad: "unidad", descripcion: "", costo: 12, estado: "ACTIVO" },
      { id: 4, nombre: "Abono compost (bolsa 10 kg)", tipo: "Sustrato", unidad: "bolsa", descripcion: "", costo: 28, estado: "ACTIVO" },
    ],
    proveedores: [
      { id: 1, nombre: "Agroinsumos Valle S.R.L.", contacto: "ventas@agrovalle.bo · 4412345", estado: "ACTIVO", fecha_registro: T0, fecha_baja: null, registrado_por_nombre: "Administrador", materiales: [1, 2, 4] },
      { id: 2, nombre: "Cerámica Tunari", contacto: "70712345", estado: "ACTIVO", fecha_registro: T0, fecha_baja: null, registrado_por_nombre: "Administrador", materiales: [3] },
    ],
    stock: [
      { id: 1, sucursal_id: 1, material_id: 1, umbral: 10 },
      { id: 2, sucursal_id: 1, material_id: 2, umbral: 5 },
      { id: 3, sucursal_id: 2, material_id: 3, umbral: 10 },
      { id: 4, sucursal_id: 1, material_id: 3, umbral: 8 },
    ],
    compras: [
      { id: 1, proveedor_id: 1, sucursal_id: 1, usuario: "Administrador", fecha: T0, estado: "REGISTRADA", items: [{ id: 1, material_id: 1, cantidad: 40, precio_unitario: 35 }, { id: 2, material_id: 2, cantidad: 3, precio_unitario: 60 }] },
      { id: 2, proveedor_id: 2, sucursal_id: 2, usuario: "Administrador", fecha: T0, estado: "REGISTRADA", items: [{ id: 3, material_id: 3, cantidad: 25, precio_unitario: 12 }] },
    ],
    movimientos: [
      { id: 1, stock_id: 1, tipo: "ENTRADA", cantidad: 40, referencia: null, origen: "Compra", usuario: "Administrador", fecha: T0 },
      { id: 2, stock_id: 2, tipo: "ENTRADA", cantidad: 3, referencia: null, origen: "Compra", usuario: "Administrador", fecha: T0 },
      { id: 3, stock_id: 3, tipo: "ENTRADA", cantidad: 25, referencia: null, origen: "Compra", usuario: "Administrador", fecha: T0 },
    ],
    alertas: [],
    bitacora: [],
  };
}

/** Datos de demostración para el navegador: más sucursales, personal, proveedores, compras, stock,
 * un traslado ya hecho y materiales bajo el umbral (para ver alertas). Las pruebas usan semilla(). */
export function semillaDemo() {
  const d = semilla();
  const T1 = "2026-12-01T15:00:00.000Z";
  d.sucursales.push(
    { id: 3, codigo: "SUC-003", nombre: "Sucursal Sacaba", direccion: "Av. Villazón Km 6, Sacaba", telefono: "4723030", estado: "ACTIVA", fecha_registro: T1, fecha_baja: null },
    { id: 4, codigo: "SUC-004", nombre: "Sucursal Tiquipaya", direccion: "Calle Bolívar #45, Tiquipaya", telefono: "4310404", estado: "ACTIVA", fecha_registro: T1, fecha_baja: null },
    { id: 5, codigo: "SUC-005", nombre: "Sucursal Cala Cala (cerrada)", direccion: "Av. Oquendo #890, Cochabamba", telefono: "4505050", estado: "INACTIVA", fecha_registro: T0, fecha_baja: T1 },
  );
  d.empleados.push(
    { id: 8, nombre: "Rosa Mamani Cori", documento: "1000010", telefono: "70000010", rol: "jardinero" },
    { id: 9, nombre: "Carlos Poma Ledezma", documento: "1000011", telefono: "70000011", rol: "conductor" },
    { id: 10, nombre: "Sofía Luna Paz", documento: "1000012", telefono: "70000012", rol: "supervisor" },
    { id: 11, nombre: "Marco Gutiérrez Soto", documento: "1000013", telefono: "70000013", rol: "disenador" },
    { id: 12, nombre: "Elvira Cori Rojas", documento: "1000014", telefono: "70000014", rol: "jardinero" },
  );
  d.asignaciones.push(
    { id: 7, empleado_id: 10, sucursal_id: 3, puesto_id: 1, desde: T1, hasta: null },
    { id: 8, empleado_id: 11, sucursal_id: 3, puesto_id: 3, desde: T1, hasta: null },
    { id: 9, empleado_id: 12, sucursal_id: 3, puesto_id: 2, desde: T1, hasta: null },
  );
  d.materiales.push(
    { id: 5, nombre: "Semillas de lechuga (sobre)", tipo: "Semilla", unidad: "sobre", descripcion: "", costo: 5, estado: "ACTIVO" },
    { id: 6, nombre: "Fertilizante NPK (kg)", tipo: "Fertilizante", unidad: "kg", descripcion: "", costo: 22, estado: "ACTIVO" },
    { id: 7, nombre: "Maceta plástica N.° 3", tipo: "Maceta", unidad: "unidad", descripcion: "", costo: 6, estado: "ACTIVO" },
    { id: 8, nombre: "Manguera de riego 15 m", tipo: "Herramienta", unidad: "unidad", descripcion: "", costo: 45, estado: "ACTIVO" },
  );
  d.proveedores.push(
    { id: 3, nombre: "Semillas Andinas Ltda.", contacto: "ventas@semillasandinas.bo · 4455566", estado: "ACTIVO", fecha_registro: T1, fecha_baja: null, registrado_por_nombre: "Administrador", materiales: [5] },
    { id: 4, nombre: "Ferretería Agro Sur", contacto: "70855443", estado: "ACTIVO", fecha_registro: T1, fecha_baja: null, registrado_por_nombre: "Administrador", materiales: [6, 7, 8] },
    { id: 5, nombre: "Insumos del Valle (antiguo)", contacto: "4400099", estado: "INACTIVO", fecha_registro: T0, fecha_baja: T1, registrado_por_nombre: "Administrador", materiales: [1] },
  );
  const existencias = [[5, 2, 1, 8], [6, 3, 1, 10], [7, 3, 3, 10], [8, 3, 5, 20], [9, 1, 5, 15], [10, 2, 6, 10], [11, 1, 6, 10], [12, 3, 7, 20], [13, 2, 2, 4]];
  existencias.forEach(([id, sucursal_id, material_id, umbral]) => d.stock.push({ id, sucursal_id, material_id, umbral }));
  // compra: [id, proveedor, sucursal, [[material, cantidad, precio, stock]]]
  let linea = 10;
  let mov = 10;
  [
    [3, 1, 2, [[1, 18, 35, 5], [2, 6, 60, 13]]],
    [4, 1, 3, [[1, 30, 35, 6]]],
    [5, 2, 3, [[3, 14, 12, 7]]],
    [6, 3, 3, [[5, 12, 5, 8]]],
    [7, 3, 1, [[5, 60, 5, 9]]],
    [8, 4, 2, [[6, 25, 22, 10]]],
    [9, 4, 1, [[6, 4, 22, 11]]],
    [10, 4, 3, [[7, 50, 6, 12]]],
  ].forEach(([id, proveedor_id, sucursal_id, items]) => {
    d.compras.push({
      id, proveedor_id, sucursal_id, usuario: "Administrador", fecha: T1, estado: "REGISTRADA",
      items: items.map(([material_id, cantidad, precio_unitario]) => ({ id: linea++, material_id, cantidad, precio_unitario })),
    });
    items.forEach(([, cantidad, , stock_id]) =>
      d.movimientos.push({ id: mov++, stock_id, tipo: "ENTRADA", cantidad, referencia: null, origen: "Compra", usuario: "Administrador", fecha: T1 }));
  });
  // UC13: un traslado ya registrado de 5 bolsas de tierra negra, Central -> Quillacollo
  const salida = { id: mov++, stock_id: 1, tipo: "SALIDA", cantidad: -5, referencia: "Traslado #1 hacia Sucursal Quillacollo: Reparto inicial entre sucursales", origen: "Traslado", usuario: "Administrador", fecha: T1 };
  const entrada = { id: mov++, stock_id: 5, tipo: "ENTRADA", cantidad: 5, referencia: "Traslado #1 desde Sucursal Central: Reparto inicial entre sucursales", origen: "Traslado", usuario: "Administrador", fecha: T1 };
  d.movimientos.push(salida, entrada);
  d.traslados = [{
    id: 1, origen_stock_id: 1, destino_stock_id: 5, origen_sucursal_id: 1, destino_sucursal_id: 2, material_id: 1,
    cantidad: 5, motivo: "Reparto inicial entre sucursales", clave: "demo-traslado-1", usuario: "Administrador", fecha: T1,
    detalle: { salida_id: salida.id, entrada_id: entrada.id },
  }];
  return d;
}

export function createLocalRepo(storage = globalThis.localStorage) {
  let memoria = null;
  let actor = "Administrador";
  const nueva = () => (storage ? semillaDemo() : semilla());
  const db = () => {
    if (memoria) return memoria;
    try {
      const raw = storage?.getItem(KEY);
      memoria = raw ? JSON.parse(raw) : nueva();
    } catch {
      memoria = nueva();
    }
    return memoria;
  };
  const guardar = () => {
    try {
      storage?.setItem(KEY, JSON.stringify(memoria));
    } catch {
      /* sin almacenamiento: queda en memoria */
    }
  };
  const id = (d) => ++d.seq;
  const auditar = (d, accion, entidad, registro, cambios) =>
    d.bitacora.push({ id: id(d), accion, entidad, entidad_id: String(registro), cambios, usuario: actor, fecha: ahora() });
  const fallar = (errores) => {
    const campo = Object.keys(errores)[0];
    if (campo) throw new ReglaError(errores[campo], campo);
  };

  const sucursal = (d, sid) => d.sucursales.find((s) => s.id === Number(sid));
  const material = (d, mid) => d.materiales.find((m) => m.id === Number(mid));
  const vigente = (d, eid) => d.asignaciones.find((a) => a.empleado_id === eid && a.hasta == null);
  const cantidad = (d, stockId) => d.movimientos.filter((m) => m.stock_id === stockId).reduce((t, m) => t + m.cantidad, 0);

  const filaStock = (d, st) => {
    const s = sucursal(d, st.sucursal_id);
    const m = material(d, st.material_id);
    const c = cantidad(d, st.id);
    return {
      stock_id: st.id, sucursal_id: s.id, sucursal: s.nombre, sucursal_estado: s.estado,
      material_id: m.id, material: m.nombre, tipo: m.tipo, unidad: m.unidad,
      cantidad: c, reservada: 0, disponible: c, umbral: st.umbral, bajo: estaBajo(c, st.umbral),
    };
  };

  /** Equivalente local de private.rc2_generar_alertas_stock (tarea diaria). */
  const generarAlertas = (d) => {
    let creadas = 0;
    for (const st of d.stock) {
      const f = filaStock(d, st);
      if (f.sucursal_estado !== "ACTIVA" || material(d, st.material_id).estado !== "ACTIVO") continue;
      if (!f.bajo || d.alertas.some((a) => a.stock_id === st.id && !a.atendida)) continue;
      d.alertas.push({ id: id(d), stock_id: st.id, fecha: ahora(), mensaje: mensajeAlerta(f.disponible, f.umbral), atendida: false, fecha_atencion: null, atendida_por: null });
      creadas++;
    }
    return creadas;
  };

  /** Crea el stock del material en la sucursal si no existe (como mapache_asegurar_existencia). */
  const asegurarStock = (d, sid, mid, umbral) => {
    const m = material(d, mid);
    if (!m || m.estado !== "ACTIVO") throw new ReglaError("El material no existe o no está activo.");
    let st = d.stock.find((x) => x.sucursal_id === Number(sid) && x.material_id === m.id);
    if (!st) {
      st = { id: id(d), sucursal_id: Number(sid), material_id: m.id, umbral };
      d.stock.push(st);
    }
    return st;
  };

  const sucursalActiva = (d, sid) => {
    const s = sucursal(d, sid);
    if (!s || s.estado !== "ACTIVA") throw new ReglaError("La sucursal no existe o está inactiva.");
    return s;
  };

  const validarSuc = (d, datos, idActual) => {
    fallar(validarSucursal(datos));
    if (d.sucursales.some((s) => s.id !== idActual && mismoTexto(s.nombre, datos.nombre)))
      throw new ReglaError("Ya existe una sucursal con ese nombre. Corrige el nombre.", "nombre");
  };

  const validarProv = (d, datos, idActual) => {
    fallar(validarProveedor(datos));
    if (datos.materiales.some((mid) => material(d, mid)?.estado !== "ACTIVO"))
      throw new ReglaError("Algún material seleccionado no existe o no está activo.", "materiales");
    if (d.proveedores.some((p) => p.id !== idActual && mismoTexto(p.nombre, datos.nombre) && mismoTexto(p.contacto, datos.contacto)))
      throw new ReglaError("Ya existe un proveedor con ese nombre y contacto.", "nombre");
  };

  return {
    modo: "local",
    async sesion() {
      return { nombre: actor, roles: ["administrador"] };
    },
    usarActor(nombre) {
      if (nombre) actor = nombre;
    },

    /* ------------------------------ Módulo 1: sucursales ------------------------------ */
    /** UC5 */
    async listarSucursales() {
      const d = db();
      return copia(d.sucursales)
        .map((s) => ({ ...s, personal: d.asignaciones.filter((a) => a.sucursal_id === s.id && a.hasta == null).length }))
        .sort((a, b) => a.codigo.localeCompare(b.codigo));
    },
    /** UC1 */
    async registrarSucursal(datos) {
      const d = db();
      validarSuc(d, datos, null);
      const s = {
        id: id(d), codigo: siguienteCodigo(d.sucursales), nombre: normalizar(datos.nombre),
        direccion: normalizar(datos.direccion), telefono: normalizar(datos.telefono),
        estado: "ACTIVA", fecha_registro: ahora(), fecha_baja: null,
      };
      d.sucursales.push(s);
      auditar(d, "INSERT", "sucursal", s.id, { despues: s });
      guardar();
      return copia(s);
    },
    /** UC2 */
    async editarSucursal(sid, datos) {
      const d = db();
      const s = sucursal(d, sid);
      if (!s) throw new ReglaError("La sucursal no existe.");
      if (s.estado !== "ACTIVA") throw new ReglaError("Solo se pueden editar sucursales activas.");
      validarSuc(d, datos, s.id);
      const antes = copia(s);
      Object.assign(s, { nombre: normalizar(datos.nombre), direccion: normalizar(datos.direccion), telefono: normalizar(datos.telefono) });
      auditar(d, "UPDATE", "sucursal", s.id, { antes, despues: s });
      guardar();
      return copia(s);
    },
    /** UC3 */
    async darDeBajaSucursal(sid, { confirmaPersonal = false, confirmaStock = false } = {}) {
      const d = db();
      const s = sucursal(d, sid);
      if (!s) throw new ReglaError("La sucursal no existe.");
      if (s.estado !== "ACTIVA") throw new ReglaError("La sucursal ya está inactiva.");
      const personal = d.asignaciones.filter((a) => a.sucursal_id === s.id && a.hasta == null);
      const stock = d.stock.filter((st) => st.sucursal_id === s.id && cantidad(d, st.id) > 0);
      if (personal.length && !confirmaPersonal)
        throw new ReglaError("La sucursal tiene personal asignado: reasígnalo (Asignar personal) o confirma dejarlo sin sucursal.", "personal");
      if (stock.length && !confirmaStock)
        throw new ReglaError("La sucursal tiene stock de materiales: confirma que se da de baja como pérdida.", "stock");
      const t = ahora();
      personal.forEach((a) => (a.hasta = t));
      stock.forEach((st) =>
        d.movimientos.push({ id: id(d), stock_id: st.id, tipo: "AJUSTE", cantidad: -cantidad(d, st.id), referencia: "Baja por cierre de sucursal", origen: "Ajuste", usuario: actor, fecha: t }),
      );
      const antes = copia(s);
      Object.assign(s, { estado: "INACTIVA", fecha_baja: t });
      auditar(d, "BAJA", "sucursal", s.id, { antes, despues: s, personal_liberado: personal.length, materiales_dados_de_baja: stock.length });
      guardar();
      return copia(s);
    },
    /** UC4 paso 2 */
    async listarPersonal() {
      const d = db();
      return d.empleados
        .map((e) => {
          const a = vigente(d, e.id);
          return {
            ...copia(e),
            sucursal_id: a?.sucursal_id ?? null,
            sucursal: a ? sucursal(d, a.sucursal_id)?.nombre : null,
            puesto_id: a?.puesto_id ?? null,
            puesto: a ? d.puestos.find((p) => p.id === a.puesto_id)?.nombre : null,
            desde: a?.desde ?? null,
          };
        })
        .sort((a, b) => a.nombre.localeCompare(b.nombre));
    },
    async listarPuestos() {
      return copia(db().puestos);
    },
    /** UC4 */
    async asignarPersonal(sid, eid, puestoId, { reasignar = false } = {}) {
      const d = db();
      const s = sucursal(d, sid);
      if (!s) throw new ReglaError("La sucursal no existe.");
      if (s.estado !== "ACTIVA") throw new ReglaError("No se puede asignar personal a una sucursal inactiva.");
      const e = d.empleados.find((x) => x.id === Number(eid));
      if (!e) throw new ReglaError("El empleado no existe o no está activo.");
      if (!d.puestos.some((p) => p.id === Number(puestoId))) throw new ReglaError("Selecciona un puesto activo.", "puesto");
      const actual = vigente(d, e.id);
      const t = ahora();
      if (actual) {
        if (actual.sucursal_id === s.id) throw new ReglaError("El empleado ya está asignado a esta sucursal.");
        if (!reasignar) throw new ReglaError(`El empleado ya está asignado a ${sucursal(d, actual.sucursal_id).nombre}. ¿Reasignarlo?`, "reasignar");
        actual.hasta = t;
      }
      const nueva = { id: id(d), empleado_id: e.id, sucursal_id: s.id, puesto_id: Number(puestoId), desde: t, hasta: null };
      d.asignaciones.push(nueva);
      auditar(d, "INSERT", "asignacion_personal", nueva.id, { despues: nueva });
      guardar();
      return copia(nueva);
    },

    /* ------------------------------ Módulo 2: material y proveedores ------------------------------ */
    async listarMateriales() {
      return copia(db().materiales).sort((a, b) => a.nombre.localeCompare(b.nombre));
    },
    async registrarMaterial(datos) {
      const d = db();
      fallar(validarMaterial(datos));
      if (d.materiales.some((m) => mismoTexto(m.nombre, datos.nombre))) throw new ReglaError("Ya existe un material con ese nombre.", "nombre");
      const m = { id: id(d), nombre: normalizar(datos.nombre), tipo: normalizar(datos.tipo), unidad: normalizar(datos.unidad), descripcion: normalizar(datos.descripcion), costo: aNumero(datos.costo || 0), estado: "ACTIVO" };
      d.materiales.push(m);
      auditar(d, "INSERT", "producto", m.id, { despues: m });
      guardar();
      return { id: m.id };
    },
    async listarProveedores() {
      const d = db();
      return d.proveedores
        .map((p) => ({ ...copia(p), materiales: p.materiales.map((mid) => material(d, mid)).filter(Boolean).map(({ id: mid, nombre, tipo }) => ({ id: mid, nombre, tipo })) }))
        .sort((a, b) => a.nombre.localeCompare(b.nombre));
    },
    /** UC6 */
    async registrarProveedor(datos) {
      const d = db();
      validarProv(d, datos, null);
      const p = { id: id(d), nombre: normalizar(datos.nombre), contacto: normalizar(datos.contacto), estado: "ACTIVO", fecha_registro: ahora(), fecha_baja: null, registrado_por_nombre: actor, materiales: [...new Set(datos.materiales.map(Number))] };
      d.proveedores.push(p);
      auditar(d, "INSERT", "proveedor", p.id, { despues: p });
      guardar();
      return copia(p);
    },
    /** UC7 */
    async editarProveedor(pid, datos) {
      const d = db();
      const p = d.proveedores.find((x) => x.id === Number(pid));
      if (!p) throw new ReglaError("El proveedor no existe.");
      if (p.estado !== "ACTIVO") throw new ReglaError("Solo se pueden editar proveedores activos.");
      validarProv(d, datos, p.id);
      const antes = copia(p);
      Object.assign(p, { nombre: normalizar(datos.nombre), contacto: normalizar(datos.contacto), materiales: [...new Set(datos.materiales.map(Number))] });
      auditar(d, "UPDATE", "proveedor", p.id, { antes, despues: p });
      guardar();
      return copia(p);
    },
    /** UC10 */
    async darDeBajaProveedor(pid) {
      const d = db();
      const p = d.proveedores.find((x) => x.id === Number(pid));
      if (!p) throw new ReglaError("El proveedor no existe.");
      if (p.estado !== "ACTIVO") throw new ReglaError("El proveedor ya está inactivo.");
      if (d.compras.some((c) => c.proveedor_id === p.id && c.estado === "PENDIENTE"))
        throw new ReglaError("El proveedor tiene una compra pendiente de recepción: ciérrala o cancélala antes de darlo de baja.");
      const antes = copia(p);
      Object.assign(p, { estado: "INACTIVO", fecha_baja: ahora() });
      auditar(d, "BAJA", "proveedor", p.id, { antes, despues: p });
      guardar();
      return copia(p);
    },
    /** UC9 */
    async listarStock(sid = null) {
      const d = db();
      return d.stock
        .filter((st) => sid == null || st.sucursal_id === Number(sid))
        .map((st) => filaStock(d, st))
        .sort((a, b) => a.sucursal.localeCompare(b.sucursal) || a.material.localeCompare(b.material));
    },
    /** UC12 */
    async configurarUmbral(sid, mid, umbral) {
      const d = db();
      const error = validarUmbral(umbral);
      if (error) throw new ReglaError(error, "umbral");
      sucursalActiva(d, sid);
      const valor = aNumero(umbral);
      const existe = d.stock.find((x) => x.sucursal_id === Number(sid) && x.material_id === Number(mid));
      const antes = existe?.umbral ?? null;
      const st = asegurarStock(d, sid, mid, valor);
      st.umbral = valor;
      auditar(d, "UMBRAL", "stock", st.id, { antes, despues: valor, sucursal_id: Number(sid), material_id: Number(mid) });
      guardar();
      return copia(st);
    },
    /** UC8 (todo o nada: se valida todo antes de escribir) */
    async registrarCompra(sid, pid, items) {
      const d = db();
      sucursalActiva(d, sid);
      const p = d.proveedores.find((x) => x.id === Number(pid));
      if (!p || p.estado !== "ACTIVO") throw new ReglaError("El proveedor no existe o está inactivo. Regístralo primero (Registrar proveedor).", "proveedor");
      const error = validarItemsCompra(items);
      if (error) throw new ReglaError(error, "items");
      if (items.some((it) => material(d, it.material_id)?.estado !== "ACTIVO")) throw new ReglaError("El material no existe o no está activo.", "items");
      const t = ahora();
      const compra = { id: Math.max(0, ...d.compras.map((c) => c.id)) + 1, proveedor_id: p.id, sucursal_id: Number(sid), usuario: actor, fecha: t, estado: "REGISTRADA", items: [] };
      for (const it of items) {
        const st = asegurarStock(d, sid, it.material_id, 1);
        const linea = { id: id(d), material_id: Number(it.material_id), cantidad: aNumero(it.cantidad), precio_unitario: aNumero(it.precio_unitario) };
        compra.items.push(linea);
        d.movimientos.push({ id: id(d), stock_id: st.id, tipo: "ENTRADA", cantidad: linea.cantidad, referencia: null, origen: "Compra", usuario: actor, fecha: t });
      }
      d.compras.push(compra);
      auditar(d, "INSERT", "compra", compra.id, { despues: compra });
      guardar();
      return { id: compra.id, comprobante: codigoComprobante(compra.id) };
    },
    async listarCompras() {
      const d = db();
      return d.compras
        .map((c) => {
          const items = c.items.map((it) => {
            const m = material(d, it.material_id);
            return { ...it, material: m?.nombre, unidad: m?.unidad, subtotal: it.cantidad * it.precio_unitario };
          });
          return {
            id: c.id, comprobante: codigoComprobante(c.id), fecha: c.fecha, estado: c.estado,
            proveedor_id: c.proveedor_id, proveedor: d.proveedores.find((p) => p.id === c.proveedor_id)?.nombre,
            sucursal_id: c.sucursal_id, sucursal: sucursal(d, c.sucursal_id)?.nombre, usuario: c.usuario,
            total: items.reduce((t, it) => t + it.subtotal, 0), items,
          };
        })
        .sort((a, b) => b.fecha.localeCompare(a.fecha) || b.id - a.id);
    },
    async listarMovimientos() {
      const d = db();
      return d.movimientos
        .map((m) => {
          const st = d.stock.find((x) => x.id === m.stock_id);
          const mat = material(d, st.material_id);
          return { id: m.id, fecha: m.fecha, tipo: m.tipo, cantidad: m.cantidad, referencia: m.referencia, origen: m.origen, usuario: m.usuario, sucursal_id: st.sucursal_id, sucursal: sucursal(d, st.sucursal_id)?.nombre, material_id: mat.id, material: mat.nombre, unidad: mat.unidad };
        })
        .sort((a, b) => b.fecha.localeCompare(a.fecha) || b.id - a.id);
    },
    /** UC11: en modo de prueba la verificación diaria se simula al consultar las alertas. */
    async listarAlertas() {
      const d = db();
      if (generarAlertas(d)) guardar();
      return d.alertas
        .map((a) => {
          const f = filaStock(d, d.stock.find((x) => x.id === a.stock_id));
          return { ...copia(a), sucursal_id: f.sucursal_id, sucursal: f.sucursal, material_id: f.material_id, material: f.material, unidad: f.unidad, disponible: f.disponible, umbral: f.umbral };
        })
        .sort((a, b) => Number(a.atendida) - Number(b.atendida) || b.fecha.localeCompare(a.fecha));
    },
    async verificarStock() {
      const d = db();
      const n = generarAlertas(d);
      guardar();
      return n;
    },
    async atenderAlerta(aid) {
      const d = db();
      const a = d.alertas.find((x) => x.id === Number(aid));
      if (!a) throw new ReglaError("Alerta no autorizada");
      if (!a.atendida) Object.assign(a, { atendida: true, fecha_atencion: ahora(), atendida_por: actor });
      guardar();
    },

    /** UC13: traslada stock entre dos existencias del mismo material en sucursales activas distintas.
     * Todo o nada: se valida antes de escribir; repetir la misma clave no duplica el traslado. */
    async trasladarStock(origenId, destinoId, cantidadTexto, motivo, clave = null) {
      const d = db();
      d.traslados ??= [];
      fallar(validarTraslado({ cantidad: cantidadTexto, motivo }));
      const valor = aNumero(cantidadTexto);
      const texto = normalizar(motivo);
      const previo = clave ? d.traslados.find((t) => t.clave === clave && t.usuario === actor) : null;
      if (previo) {
        if (previo.origen_stock_id === Number(origenId) && previo.destino_stock_id === Number(destinoId) && previo.cantidad === valor && previo.motivo === texto)
          return { id: previo.id, repetido: true };
        throw new ReglaError("La clave ya pertenece a otro traslado.");
      }
      const o = d.stock.find((x) => x.id === Number(origenId));
      const de = d.stock.find((x) => x.id === Number(destinoId));
      if (!o || !de || o.material_id !== de.material_id || o.sucursal_id === de.sucursal_id)
        throw new ReglaError("Las existencias requieren el mismo producto y sucursales activas distintas.", "destino");
      const so = sucursalActiva(d, o.sucursal_id);
      const sd = sucursalActiva(d, de.sucursal_id);
      if (valor > cantidad(d, o.id)) throw new ReglaError("La cantidad supera el stock de la sucursal de origen.", "cantidad");
      const t = ahora();
      const id0 = id(d);
      const salida = { id: id(d), stock_id: o.id, tipo: "SALIDA", cantidad: -valor, referencia: `Traslado #${id0} hacia ${sd.nombre}: ${texto}`, origen: "Traslado", usuario: actor, fecha: t };
      const entrada = { id: id(d), stock_id: de.id, tipo: "ENTRADA", cantidad: valor, referencia: `Traslado #${id0} desde ${so.nombre}: ${texto}`, origen: "Traslado", usuario: actor, fecha: t };
      d.movimientos.push(salida, entrada);
      const traslado = {
        id: id0, origen_stock_id: o.id, destino_stock_id: de.id, origen_sucursal_id: so.id, destino_sucursal_id: sd.id,
        material_id: o.material_id, cantidad: valor, motivo: texto, clave, usuario: actor, fecha: t,
        detalle: { salida_id: salida.id, entrada_id: entrada.id },
      };
      d.traslados.push(traslado);
      auditar(d, "TRASLADO", "traslado_stock", id0, { despues: traslado });
      guardar();
      return { id: id0, repetido: false };
    },
    async listarTraslados() {
      const d = db();
      return (d.traslados ?? [])
        .map((t) => ({ ...copia(t), origen: sucursal(d, t.origen_sucursal_id)?.nombre, destino: sucursal(d, t.destino_sucursal_id)?.nombre, material: material(d, t.material_id)?.nombre }))
        .sort((a, b) => b.fecha.localeCompare(a.fecha) || b.id - a.id);
    },

    /* utilidades de prueba */
    async bitacora() {
      return copia(db().bitacora);
    },
    _db: () => db(),
    reiniciar() {
      memoria = nueva();
      guardar();
    },
  };
}
