/** Integración de módulos:
 * import Plantas from './plantas/Plantas.jsx';
 * export const moduleComponents = { planta: Plantas };
 * Cada componente recibe {group, entity}. Las claves están en src/modules.js.
 * Sin un componente registrado se muestra la tabla vacía del diseño.
 * El equipo implementará aquí formularios, operaciones, API y permisos.
 */
import { lazy } from "react";
import Users from "./personal/Users.jsx";
import Personal from "./personal/Personal.jsx";
// Grupo Mapache · Gestión de sucursales (UC1-UC5)
import Sucursales from "./sucursales/Sucursales.jsx";
// Grupo Mapache · Gestión de material y proveedores (UC6-UC12)
import Proveedores from "./materiales/Proveedores.jsx";
import Compras, { DetalleCompras } from "./materiales/Compras.jsx";
import { Alertas, Materiales, Movimientos, Stock } from "./materiales/Inventario.jsx";
import PedidosDinamita from "../pages/PedidosDinamita.jsx";
import { ClientesDinamita, IncidenciasDinamita, ReporteEntregas, VentasDinamita } from "../pages/DinamitaGestion.jsx";
import { repo } from "./mapache/repo.js";
const Plantas = lazy(() => import("./plantas/Plantas.jsx"));
// Grupo Friends · Módulo 4 Tareas y Módulo 6 Paquetes (datos de prueba propios)
import Tareas from "./friends/Tareas.jsx";
import Paquetes from "./friends/Paquetes.jsx";

export const moduleComponents = {
  planta: Plantas,
  lote_planta: Plantas,
  actividad_cuidado: Plantas,
  bajas_plantas: Plantas,
  ordenes_plantas: Plantas,
  reportes_plantas: Plantas,
  resumen_plantas: Plantas,
  usuario: Users,
  gestion_personal: Personal,
  sucursal: Sucursales,
  proveedor: Proveedores,
  compra: Compras,
  detalle_compra: DetalleCompras,
  material: Materiales,
  stock_material: Stock,
  movimiento_material: Movimientos,
  alerta_stock: Alertas,
  tarea: Tareas,
  paquete: Paquetes,
  ...(repo.modo === "supabase" ? {
    pedido: PedidosDinamita,
    cliente: ClientesDinamita,
    detalle_pedido: PedidosDinamita,
    venta: VentasDinamita,
    detalle_venta: VentasDinamita,
    despacho_pedido: () => <PedidosDinamita soloEntregas />,
    entrega: () => <PedidosDinamita soloEntregas />,
    incidencia: IncidenciasDinamita,
    reporte_entregas: ReporteEntregas,
  } : {}),
};
