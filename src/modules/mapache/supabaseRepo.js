/* Repositorio Supabase (vivero-db). Todo pasa por funciones RPC:
 *  - mapache_* (supabase/mapache_vivero_db.sql): lecturas con RLS y escrituras atómicas,
 *  - atender_alerta: función del equipo que ya existía en la base.
 * Requiere sesión de Supabase Auth: las reglas de la base usan auth.uid() para saber quién opera. */
import { ReglaError } from "./rules.js";

export function createSupabaseRepo(client) {
  const rpc = async (nombre, args = {}) => {
    const { data, error } = await client.rpc(nombre, args);
    if (error) {
      const sinSesion = error.code === "42501" && /permission denied/i.test(error.message);
      throw new ReglaError(
        sinSesion ? "Inicia sesión con tu cuenta del vivero para operar." : error.message,
        /¿Reasignarlo\?/.test(error.message) ? "reasignar" : undefined,
      );
    }
    return data;
  };
  const lista = async (nombre, args) => (await rpc(nombre, args)) ?? [];

  return {
    modo: "supabase",
    async sesion() {
      const { data, error } = await client.auth.getSession();
      if (error) throw error;
      if (!data.session) return null;
      const perfil = await rpc("mapache_yo");
      if (!perfil) throw new ReglaError("La cuenta no tiene un perfil activo en Vivero.");
      return perfil;
    },
    async iniciarSesion(correo, clave) {
      const { error } = await client.auth.signInWithPassword({ email: correo, password: clave });
      if (error) throw new ReglaError(error.code === "invalid_credentials"
        ? "Correo o contraseña incorrectos."
        : error.message);
    },
    async cerrarSesion() {
      const { error } = await client.auth.signOut();
      if (error) throw error;
    },
    usarActor() {},

    /* Módulo 1 */
    listarSucursales: () => lista("mapache_listar_sucursales"),
    registrarSucursal: (d) => rpc("mapache_registrar_sucursal", { p_nombre: d.nombre, p_direccion: d.direccion, p_telefono: d.telefono }),
    editarSucursal: (id, d) => rpc("mapache_editar_sucursal", { p_id: id, p_nombre: d.nombre, p_direccion: d.direccion, p_telefono: d.telefono }),
    darDeBajaSucursal: (id, c = {}) =>
      rpc("mapache_baja_sucursal", { p_id: id, p_confirma_personal: !!c.confirmaPersonal, p_confirma_stock: !!c.confirmaStock }),
    listarPersonal: () => lista("mapache_listar_personal"),
    listarPuestos: () => lista("mapache_listar_puestos"),
    asignarPersonal: (sucursal, empleado, puesto, c = {}) =>
      rpc("mapache_asignar_personal", { p_sucursal: sucursal, p_empleado: Number(empleado), p_puesto: Number(puesto), p_reasignar: !!c.reasignar }),

    /* Módulo 2 */
    listarMateriales: () => lista("mapache_listar_materiales"),
    registrarMaterial: (d) =>
      rpc("mapache_registrar_material", { p_nombre: d.nombre, p_tipo: d.tipo, p_unidad: d.unidad, p_descripcion: d.descripcion ?? "", p_costo: Number(d.costo || 0) }),
    listarProveedores: () => lista("mapache_listar_proveedores"),
    registrarProveedor: (d) =>
      rpc("mapache_registrar_proveedor", { p_nombre: d.nombre, p_contacto: d.contacto, p_materiales: d.materiales.map(Number) }),
    editarProveedor: (id, d) =>
      rpc("mapache_editar_proveedor", { p_id: id, p_nombre: d.nombre, p_contacto: d.contacto, p_materiales: d.materiales.map(Number) }),
    darDeBajaProveedor: (id) => rpc("mapache_baja_proveedor", { p_id: id }),
    listarStock: (sucursal = null) => lista("mapache_stock", sucursal == null ? {} : { p_sucursal: Number(sucursal) }),
    configurarUmbral: (sucursal, material, umbral) =>
      rpc("mapache_configurar_umbral", { p_sucursal: Number(sucursal), p_material: Number(material), p_umbral: Number(String(umbral).replace(",", ".")) }),
    registrarCompra: (sucursal, proveedor, items) =>
      rpc("mapache_registrar_compra", {
        p_sucursal: Number(sucursal),
        p_proveedor: Number(proveedor),
        p_items: items.map((it) => ({
          material_id: Number(it.material_id),
          cantidad: Number(String(it.cantidad).replace(",", ".")),
          precio_unitario: Number(String(it.precio_unitario).replace(",", ".")),
        })),
      }),
    /* UC13: función registrar_traslado de vivero-db (idempotente por clave). */
    trasladarStock: (origen, destino, cantidad, motivo, clave) =>
      rpc("registrar_traslado", {
        p_origen: Number(origen),
        p_destino: Number(destino),
        p_cantidad: Number(String(cantidad).replace(",", ".")),
        p_motivo: motivo,
        p_clave: clave ?? globalThis.crypto.randomUUID(),
      }),
    listarTraslados: async () => [],
    listarCompras: () => lista("mapache_listar_compras"),
    listarMovimientos: () => lista("mapache_listar_movimientos"),
    listarAlertas: () => lista("mapache_listar_alertas"),
    verificarStock: () => rpc("mapache_verificar_stock"),
    atenderAlerta: (id) => rpc("atender_alerta", { p_alerta: id }),
    listarEntregasConductor: () => lista("entregas_conductor"),
    resumenAdministracion: (dias) => rpc("resumen_administracion", { p_dias: Number(dias) }),
    async listarEntregasCliente() {
      const { data, error } = await client.from("entrega")
        .select("id,pedido_id,direccion:direccion_snapshot,referencia,estado,fecha_programada")
        .order("fecha_programada");
      if (error) throw new ReglaError(error.message);
      return data;
    },
    confirmarRecepcion: (id) => rpc("confirmar_recepcion", { p_entrega: id }),
    pedidosDinamita: () => lista("dinamita_pedidos"),
    stockPedidos: () => lista("dinamita_stock_cliente"),
    recursosEntrega: (sucursal) => rpc("dinamita_recursos", { p_sucursal: sucursal }),
    crearPedido: (sucursal, producto, cantidad, clave) => rpc("dinamita_crear_pedido", {
      p_sucursal: sucursal, p_items: [{ producto_id: producto, cantidad }], p_clave: clave,
    }),
    aprobarPedido: (id) => rpc("aprobar_pedido", { p_id: id }),
    cancelarPedido: (id, motivo) => rpc("dinamita_cancelar_antes_despacho", { p_pedido: id, p_motivo: motivo }),
    asignarEntrega: (id, valores) => rpc("asignar_entrega", {
      p_pedido: id, p_conductor: Number(valores.get("conductor")), p_vehiculo: Number(valores.get("vehiculo")),
      p_direccion: valores.get("direccion"), p_fecha: new Date(valores.get("fecha")).toISOString(),
    }),
    despacharPedido: (id) => rpc("despachar_pedido", { p_pedido: id }),
    confirmarDevolucion: (id, motivo) => rpc("confirmar_devolucion", { p_pedido: id, p_motivo: motivo }),
    clientesDinamita: () => lista("dinamita_clientes"),
    guardarCliente: (cliente, datos) => rpc("dinamita_guardar_cliente", {
      p_cliente: cliente, p_nombres: datos.get("nombres"), p_apellidos: datos.get("apellidos"),
      p_ci_nit: datos.get("ci_nit"), p_telefono: datos.get("telefono"), p_correo: datos.get("correo"),
    }),
    existenciasVenta: (sucursal) => lista("dinamita_existencias_venta", { p_sucursal: sucursal }),
    ventaDirecta: (sucursal, cliente, items, clave) => rpc("dinamita_venta_directa", {
      p_sucursal: sucursal, p_cliente: cliente, p_items: items, p_clave: clave,
    }),
    historialVentas: () => lista("dinamita_historial_ventas"),
    reporteEntregas: () => lista("dinamita_reporte_entregas"),
    listarIncidencias: () => lista("dinamita_incidencias"),
    registrarIncidencia: (entrega, motivo) => rpc("dinamita_registrar_incidencia", {
      p_entrega: entrega, p_motivo: motivo,
    }),
    async catalogoPedidos() {
      const [plantas, sucursales] = await Promise.all([
        client.from("catalogo_productos").select("id,nombre,precio,especie,descripcion").order("nombre"),
        client.from("catalogo_sucursales").select("id,nombre").order("nombre"),
      ]);
      if (plantas.error || sucursales.error) throw plantas.error || sucursales.error;
      return { plantas: plantas.data, sucursales: sucursales.data };
    },
  };
}
