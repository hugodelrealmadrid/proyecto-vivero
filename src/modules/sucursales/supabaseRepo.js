/* Repositorio Supabase: lecturas con select y escrituras con las funciones SQL de
 * supabase/sucursales.sql (cada una es una transacción atómica). */
import { ReglaError } from "./rules.js";

const o = (error) => {
  if (error) throw new ReglaError(error.message);
};

export function createSupabaseRepo(client) {
  const rpc = async (nombre, args) => {
    const { data, error } = await client.rpc(nombre, args);
    o(error);
    return data;
  };
  return {
    modo: "supabase",
    async listarSucursales() {
      const { data, error } = await client.from("sucursal").select("*").order("codigo");
      o(error);
      return data;
    },
    async listarEmpleados(sucursalId) {
      const { data, error } = await client.from("empleado").select("*").eq("sucursal_id", sucursalId).order("nombre");
      o(error);
      return data;
    },
    registrarSucursal: (d, actor = "Administrador") =>
      rpc("fn_registrar_sucursal", { p_nombre: d.nombre, p_direccion: d.direccion, p_telefono: d.telefono, p_actor: actor }),
    editarSucursal: (id, d, actor = "Administrador") =>
      rpc("fn_editar_sucursal", { p_id: id, p_nombre: d.nombre, p_direccion: d.direccion, p_telefono: d.telefono, p_actor: actor }),
    async resumenBaja(id) {
      const [{ data: sucursal, error: e1 }, { data: empleados, error: e2 }, { data: stock, error: e3 }] = await Promise.all([
        client.from("sucursal").select("*").eq("id", id).single(),
        client.from("empleado").select("*").eq("sucursal_id", id),
        client.from("stock_material").select("id,cantidad,material:material_id(nombre)").eq("sucursal_id", id).gt("cantidad", 0),
      ]);
      o(e1 || e2 || e3);
      return { sucursal, empleados, stock: stock.map((x) => ({ id: x.id, cantidad: x.cantidad, material: x.material?.nombre })) };
    },
    darDeBaja: (id, c = {}, actor = "Administrador") =>
      rpc("fn_baja_sucursal", { p_id: id, p_confirma_personal: !!c.confirmaPersonal, p_confirma_stock: !!c.confirmaStock, p_actor: actor }),
    async personalDisponible() {
      const { data, error } = await client.from("empleado").select("*").or("sucursal_id.is.null,disponible.eq.true").order("nombre");
      o(error);
      return data;
    },
    asignarPersonal: (sucursalId, empleadoId, c = {}, actor = "Administrador") =>
      rpc("fn_asignar_personal", { p_sucursal: sucursalId, p_empleado: empleadoId, p_reasignar: !!c.reasignar, p_actor: actor }),
  };
}
