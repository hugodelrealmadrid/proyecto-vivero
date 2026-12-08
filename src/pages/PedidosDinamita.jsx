import { useRef, useState } from "react";
import { useAuth } from "../auth/AuthContext.jsx";
import { repo } from "../modules/mapache/repo.js";
import { Campo, Estado, Mensajes, useCarga } from "../modules/mapache/Marco.jsx";
import { bs, fechaHora } from "../modules/mapache/rules.js";

function Selector({ nombre, etiqueta, opciones }) {
  return <Campo etiqueta={etiqueta}>
    <select name={nombre} required defaultValue="">
      <option value="">Selecciona una opción</option>
      {opciones.map((opcion) => <option key={opcion.id} value={opcion.id}>{opcion.nombre}</option>)}
    </select>
  </Campo>;
}

function NuevoPedido({ ejecutar, ocupado }) {
  const { datos, error } = useCarga(repo.catalogoPedidos);
  const { datos: stock, error: errorStock, recargar: recargarStock } = useCarga(repo.stockPedidos);
  const [sucursal, setSucursal] = useState("");
  const [producto, setProducto] = useState("");
  const [cantidad, setCantidad] = useState(1);
  const intento = useRef(null);
  const disponibles = stock?.filter((fila) => String(fila.sucursal_id) === sucursal) ?? [];
  const saldo = disponibles.find((fila) => String(fila.producto_id) === producto)?.disponible ?? 0;
  async function enviar(evento) {
    evento.preventDefault();
    if (!Number.isInteger(Number(cantidad)) || Number(cantidad) < 1 || Number(cantidad) > saldo) return;
    const valores = [Number(sucursal), Number(producto), Number(cantidad)];
    const firma = JSON.stringify(valores);
    if (intento.current?.firma !== firma) intento.current = { firma, clave: crypto.randomUUID() };
    await ejecutar(async () => {
      await repo.crearPedido(...valores, intento.current.clave);
      intento.current = null;
      setCantidad(1);
    }, "Pedido registrado.");
    await recargarStock();
  }
  if (!datos || !stock) return error || errorStock ? <Mensajes error={error || errorStock} /> : <p role="status">Cargando catálogo y stock…</p>;
  if (!datos.plantas.length || !datos.sucursales.length) return <p>No hay plantas o sucursales disponibles.</p>;
  return <form className="section-panel" onSubmit={enviar}>
    <h2>Nuevo pedido</h2>
    <Mensajes error={error || errorStock} />
    <button type="button" className="button" onClick={recargarStock} disabled={ocupado}>Actualizar stock</button>
    <Campo etiqueta="Sucursal"><select required value={sucursal} onChange={(e) => { setSucursal(e.target.value); setProducto(""); }}><option value="">Selecciona una sucursal</option>{datos.sucursales.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}</select></Campo>
    <Campo etiqueta="Planta"><select required value={producto} onChange={(e) => setProducto(e.target.value)}><option value="">Selecciona una planta</option>{datos.plantas.map((p) => { const disponible = disponibles.find((fila) => fila.producto_id === p.id)?.disponible ?? 0; return <option key={p.id} value={p.id} disabled={!disponible}>{p.nombre} · {bs(p.precio)} · {disponible} disponibles</option>; })}</select></Campo>
    {producto && <p role="status">Quedan {saldo} unidades disponibles en esta sucursal.</p>}
    <Campo etiqueta="Cantidad"><input name="cantidad" type="number" min="1" max={saldo || undefined} step="1" value={cantidad} onChange={(e) => setCantidad(e.target.value)} required /></Campo>
    <button className="button primary" disabled={ocupado || !producto || !saldo || Number(cantidad) > saldo}>Registrar pedido</button>
  </form>;
}

function Asignacion({ pedido, ejecutar, ocupado, cerrar }) {
  const { datos, error } = useCarga(() => repo.recursosEntrega(pedido.sucursal_id), [pedido.sucursal_id]);
  return <form onSubmit={(evento) => {
    evento.preventDefault();
    const valores = new FormData(evento.currentTarget);
    ejecutar(async () => { await repo.asignarEntrega(pedido.id, valores); cerrar(); }, "Entrega asignada.");
  }}>
    <Mensajes error={error} />
    {datos && <>
      <Selector nombre="conductor" etiqueta="Conductor" opciones={datos.conductores} />
      <Selector nombre="vehiculo" etiqueta="Vehículo" opciones={datos.vehiculos} />
      <Campo etiqueta="Dirección"><input name="direccion" required maxLength={500} /></Campo>
      <Campo etiqueta="Fecha y hora local"><input name="fecha" type="datetime-local" required /></Campo>
    </>}
    <button className="button primary" disabled={ocupado || !datos?.conductores.length || !datos?.vehiculos.length}>Guardar asignación</button>
    <button type="button" className="button" onClick={cerrar}>Volver al pedido</button>
  </form>;
}

function Motivo({ devolucion, pedido, ejecutar, ocupado, cerrar }) {
  return <form onSubmit={(evento) => {
    evento.preventDefault();
    const motivo = new FormData(evento.currentTarget).get("motivo");
    ejecutar(async () => {
      if (devolucion) await repo.confirmarDevolucion(pedido.id, motivo);
      else await repo.cancelarPedido(pedido.id, motivo);
      cerrar();
    }, devolucion ? "Devolución confirmada e inventario repuesto." : "Pedido cancelado.");
  }}>
    <Campo etiqueta={devolucion ? "Motivo del retorno físico" : "Motivo de cancelación"}>
      <textarea name="motivo" required maxLength={500} />
    </Campo>
    {devolucion && <label><input type="checkbox" required /> Confirmo que la mercadería volvió físicamente.</label>}
    <button className="button primary" disabled={ocupado}>{devolucion ? "Confirmar devolución" : "Confirmar cancelación"}</button>
    <button type="button" className="button" onClick={cerrar}>Volver al pedido</button>
  </form>;
}

export default function PedidosDinamita({ soloEntregas = false }) {
  const { user } = useAuth();
  const cliente = user.role === "user";
  const { datos, error, recargar } = useCarga(repo.pedidosDinamita);
  const [operacion, setOperacion] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const [mensaje, setMensaje] = useState("");
  const [errorOperacion, setErrorOperacion] = useState("");
  async function ejecutar(accion, confirmacion) {
    setOcupado(true);
    setMensaje("");
    setErrorOperacion("");
    try {
      await accion();
      setMensaje(confirmacion);
      await recargar();
    } catch (err) {
      setErrorOperacion(err.message);
    } finally {
      setOcupado(false);
    }
  }
  const pedidos = datos?.filter((pedido) => !soloEntregas || pedido.estado !== "PENDIENTE") ?? [];
  const cerrar = () => setOperacion(null);
  return <>
    <Mensajes mensaje={mensaje} error={errorOperacion || error} />
    {cliente && <NuevoPedido ejecutar={ejecutar} ocupado={ocupado} />}
    <section className="section-panel">
      <div className="panel-heading">
        <h2>{cliente ? "Mis pedidos" : soloEntregas ? "Preparar y gestionar entregas" : "Pedidos y ventas"}</h2>
        <button className="button" onClick={recargar}>Actualizar</button>
      </div>
      {!datos && !error && <p role="status">Cargando pedidos…</p>}
      {datos && !pedidos.length && <p>Todavía no hay pedidos en esta sección.</p>}
      {pedidos.map((pedido) => {
        const previa = ["PENDIENTE", "APROBADO"].includes(pedido.estado) && !pedido.venta_id;
        const actual = operacion?.id === pedido.id ? operacion.tipo : null;
        const abrir = (tipo) => setOperacion({ id: pedido.id, tipo });
        return <article key={pedido.id} className="section-panel">
          <h3>Pedido #{pedido.id} · {pedido.sucursal}</h3>
          <p>{fechaHora(pedido.fecha)} · {bs(pedido.total ?? 0)} · <Estado valor={pedido.estado} /></p>
          <details>
            <summary>Detalle y reservas</summary>
            <ul>{(pedido.detalle ?? []).map((linea) => <li key={linea.id}>
              {linea.producto} · {linea.cantidad} × {bs(linea.precio)}
              {linea.reservas.length > 0 && <ul>{linea.reservas.map((r) =>
                <li key={r.id}>Lote {r.lote} · {r.cantidad} · <Estado valor={r.estado} /></li>)}</ul>}
            </li>)}</ul>
          </details>
          {pedido.venta_id && <p>Venta #{pedido.venta_id} · <Estado valor={pedido.venta_estado} /></p>}
          {pedido.entrega_id && <p>Entrega #{pedido.entrega_id} · <Estado valor={pedido.entrega_estado} /></p>}
          <div className="action-row">
            {!cliente && pedido.estado === "PENDIENTE" && <button className="button" disabled={ocupado} onClick={() => ejecutar(() => repo.aprobarPedido(pedido.id), "Pedido aprobado e inventario reservado.")}>Aprobar y reservar</button>}
            {!cliente && pedido.estado === "APROBADO" && !pedido.venta_id && !["CANCELADA", "EN_CAMINO"].includes(pedido.entrega_estado) && <button className="button" disabled={ocupado} onClick={() => abrir("asignar")}>{pedido.entrega_estado === "ASIGNADA" ? "Reasignar entrega" : "Asignar entrega"}</button>}
            {!cliente && pedido.entrega_estado === "ASIGNADA" && <button className="button primary" disabled={ocupado} onClick={() => ejecutar(() => repo.despacharPedido(pedido.id), "Despachado. Se registró la venta y la salida de inventario.")}>Despachar pedido</button>}
            {!cliente && pedido.entrega_estado === "EN_CAMINO" && <button className="button" disabled={ocupado} onClick={() => abrir("devolver")}>Registrar devolución</button>}
            {previa && <button className="button" disabled={ocupado} onClick={() => abrir("cancelar")}>Cancelar pedido</button>}
            {cliente && pedido.entrega_id && <a className="button" href="#usuarios/entregas">Ver mis entregas</a>}
            {cliente && pedido.venta_id && <a className="button" href="#usuarios/compras">Ver mis compras</a>}
          </div>
          {actual === "asignar" && <Asignacion pedido={pedido} ejecutar={ejecutar} ocupado={ocupado} cerrar={cerrar} />}
          {(actual === "cancelar" || actual === "devolver") && <Motivo devolucion={actual === "devolver"} pedido={pedido} ejecutar={ejecutar} ocupado={ocupado} cerrar={cerrar} />}
        </article>;
      })}
    </section>
  </>;
}
