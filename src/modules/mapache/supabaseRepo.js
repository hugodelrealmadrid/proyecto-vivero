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
      const { data } = await client.auth.getSession();
      if (!data.session) return null;
      return (await rpc("mapache_yo")) ?? { nombre: data.session.user.email, roles: [] };
    },
    async iniciarSesion(correo, clave) {
      const { error } = await client.auth.signInWithPassword({ email: correo, password: clave });
      if (error) throw new ReglaError("Correo o contraseña incorrectos.");
    },
    async cerrarSesion() {
      await client.auth.signOut();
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
    listarCompras: () => lista("mapache_listar_compras"),
    listarMovimientos: () => lista("mapache_listar_movimientos"),
    listarAlertas: () => lista("mapache_listar_alertas"),
    verificarStock: () => rpc("mapache_verificar_stock"),
    atenderAlerta: (id) => rpc("atender_alerta", { p_alerta: id }),
  };
}
