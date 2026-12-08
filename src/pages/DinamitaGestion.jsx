import { useRef, useState } from "react";
import { repo } from "../modules/mapache/repo.js";
import { Campo, Estado, Mensajes, Tabla, useCarga } from "../modules/mapache/Marco.jsx";
import { bs, fechaHora } from "../modules/mapache/rules.js";

const atributosCliente = [
  ["nombres", "Nombres", "text", 150], ["apellidos", "Apellidos", "text", 150],
  ["ci_nit", "CI o NIT", "text", 40], ["telefono", "Teléfono", "tel", 40],
  ["correo", "Correo de contacto", "email", 254],
];

export function ClientesDinamita() {
  const { datos, error, recargar } = useCarga(repo.clientesDinamita);
  const [edicion, setEdicion] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const [mensaje, setMensaje] = useState("");
  const [fallo, setFallo] = useState("");
  async function guardar(evento) {
    evento.preventDefault();
    const valores = new FormData(evento.currentTarget);
    if (!edicion.id && !String(valores.get("ci_nit") ?? "").trim() && !String(valores.get("correo") ?? "").trim()) {
      setFallo("Indica CI/NIT o correo para identificar al cliente y evitar duplicados.");
      return;
    }
    setGuardando(true);
    setFallo("");
    setMensaje("");
    try {
      await repo.guardarCliente(edicion.id ?? null, valores);
      setMensaje(edicion.id ? "Cliente actualizado." : "Cliente registrado.");
      setEdicion(null);
      await recargar();
    } catch (err) {
      setFallo(err.message);
    } finally {
      setGuardando(false);
    }
  }
  return <section className="section-panel">
    <h2>Clientes</h2>
    <Mensajes mensaje={mensaje} error={fallo || error} />
    {!edicion && <button className="button primary" onClick={() => setEdicion({})}>Registrar cliente</button>}
    {edicion && <form key={edicion.id ?? "nuevo"} onSubmit={guardar}>
      {atributosCliente.map(([campo, etiqueta, tipo, longitud]) => <Campo key={campo} etiqueta={etiqueta}>
        <input name={campo} type={tipo} defaultValue={edicion[campo] ?? ""} required={campo === "nombres"} maxLength={longitud} />
      </Campo>)}
      <div className="action-row">
        <button className="button primary" disabled={guardando}>Guardar cliente</button>
        <button className="button" type="button" disabled={guardando} onClick={() => setEdicion(null)}>Cancelar</button>
      </div>
    </form>}
    {datos && <Tabla filas={datos} vacio="No hay clientes registrados." columnas={[
      { titulo: "Cliente", valor: (c) => [c.nombres, c.apellidos].filter(Boolean).join(" ") },
      { titulo: "CI o NIT", valor: (c) => c.ci_nit || "—" },
      { titulo: "Contacto", valor: (c) => [c.telefono, c.correo].filter(Boolean).join(" · ") || "—" },
      { titulo: "Acción", valor: (c) => <button className="button" disabled={guardando} onClick={() => setEdicion(c)}>Editar</button> },
    ]} />}
  </section>;
}

export function CatalogoDinamita() {
  const { datos, error } = useCarga(repo.catalogoPedidos);
  const { datos: stock, error: errorStock, recargar: recargarStock } = useCarga(repo.stockPedidos);
  const [sucursal, setSucursal] = useState("");
  return <section className="section-panel">
    <h1>Catálogo de plantas</h1>
    <Mensajes error={error || errorStock} />
    <button type="button" className="button" onClick={recargarStock}>Actualizar stock</button>
    {datos && <Campo etiqueta="Consultar stock en sucursal"><select value={sucursal} onChange={(e) => setSucursal(e.target.value)}><option value="">Selecciona una sucursal</option>{datos.sucursales.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}</select></Campo>}
    {datos && <Tabla filas={datos.plantas} vacio="Aún no hay plantas activas." columnas={[
      { titulo: "Planta", valor: (p) => p.nombre },
      { titulo: "Especie", valor: (p) => p.especie || "—" },
      { titulo: "Descripción", valor: (p) => p.descripcion || "—" },
      { titulo: "Precio", valor: (p) => bs(p.precio) },
      { titulo: "Disponibles", valor: (p) => sucursal ? (stock?.find((fila) => String(fila.sucursal_id) === sucursal && fila.producto_id === p.id)?.disponible ?? 0) : "Selecciona sucursal" },
    ]} />}
    <a className="button primary" href="#usuarios/pedidos">Hacer un pedido</a>
  </section>;
}

const nuevaLinea = () => ({ id: crypto.randomUUID(), existencia: "", cantidad: 1 });

export function VentaMostrador({ alGuardar }) {
  const { datos: catalogo, error: errorCatalogo } = useCarga(repo.catalogoPedidos);
  const { datos: clientes, error: errorClientes } = useCarga(repo.clientesDinamita);
  const [sucursal, setSucursal] = useState("");
  const [cliente, setCliente] = useState("");
  const [lineas, setLineas] = useState(() => [nuevaLinea()]);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const [mensaje, setMensaje] = useState("");
  const intento = useRef(null);
  const { datos: stock, error: errorStock, recargar } = useCarga(async () => {
    const existencias = sucursal ? await repo.existenciasVenta(Number(sucursal)) : [];
    return { sucursal, existencias };
  }, [sucursal]);
  const existencias = stock?.sucursal === sucursal ? stock.existencias : [];
  const actualizarLinea = (id, cambio) => setLineas((anteriores) =>
    anteriores.map((linea) => linea.id === id ? { ...linea, ...cambio } : linea));
  async function vender(evento) {
    evento.preventDefault();
    const items = lineas.map((l) => ({ existencia_id: Number(l.existencia), cantidad: Number(l.cantidad) }));
    const firma = JSON.stringify([sucursal, cliente, items]);
    if (intento.current?.firma !== firma) intento.current = { firma, clave: crypto.randomUUID() };
    setOcupado(true);
    setError("");
    setMensaje("");
    try {
      const venta = await repo.ventaDirecta(Number(sucursal), cliente ? Number(cliente) : null, items, intento.current.clave);
      intento.current = null;
      setLineas([nuevaLinea()]);
      setMensaje(`Venta #${venta} registrada.`);
      await Promise.all([recargar(), alGuardar()]);
    } catch (err) {
      setError(err.message);
    } finally {
      setOcupado(false);
    }
  }
  return <form className="section-panel" onSubmit={vender}>
    <h2>Venta en mostrador</h2>
    <Mensajes mensaje={mensaje} error={error || errorCatalogo || errorClientes || errorStock} />
    <fieldset disabled={ocupado}>
      <Campo etiqueta="Sucursal">
        <select required value={sucursal} onChange={(e) => { setSucursal(e.target.value); setLineas([nuevaLinea()]); }}>
          <option value="">Selecciona sucursal</option>
          {catalogo?.sucursales.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}
        </select>
      </Campo>
      <Campo etiqueta="Cliente">
        <select value={cliente} onChange={(e) => setCliente(e.target.value)}>
          <option value="">Sin cliente registrado</option>
          {clientes?.map((c) => <option key={c.id} value={c.id}>{[c.nombres, c.apellidos].filter(Boolean).join(" ")}</option>)}
        </select>
      </Campo>
      {sucursal && !existencias.length && <p>No hay lotes disponibles para esta sucursal.</p>}
      {existencias.length > 0 && lineas.map((l, i) => <div className="action-row" key={l.id}>
        <Campo etiqueta={`Lote de la línea ${i + 1}`}>
          <select required value={l.existencia} onChange={(e) => actualizarLinea(l.id, { existencia: e.target.value })}>
            <option value="">Selecciona un lote</option>
            {existencias.map((x) => <option key={x.id} value={x.id}>{x.nombre} · {x.codigo} · {Number(x.disponible)} disponibles · {bs(x.precio)}</option>)}
          </select>
        </Campo>
        <Campo etiqueta={`Cantidad de la línea ${i + 1}`}>
          <input type="number" min="1" step="1" required value={l.cantidad} onChange={(e) => actualizarLinea(l.id, { cantidad: e.target.value })} />
        </Campo>
        {lineas.length > 1 && <button type="button" className="button" onClick={() => setLineas((prev) => prev.filter((x) => x.id !== l.id))}>Quitar línea {i + 1}</button>}
      </div>)}
      <div className="action-row">
        <button type="button" className="button" disabled={!existencias.length || lineas.length >= 100} onClick={() => setLineas((prev) => [...prev, nuevaLinea()])}>Agregar planta</button>
        <button className="button primary" disabled={!existencias.length}>Registrar venta directa</button>
      </div>
    </fieldset>
  </form>;
}

function fechaLocal(iso) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "America/La_Paz" }).format(new Date(iso));
}

function Reporte({ listar, titulo, modalidad, compraCliente = false }) {
  const { datos, error, recargar } = useCarga(listar);
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");
  const [sucursal, setSucursal] = useState("");
  const [estado, setEstado] = useState("");
  const ingresos = modalidad === "ventas";
  const filas = (datos ?? []).filter((x) =>
    (!desde || fechaLocal(x.fecha) >= desde) && (!hasta || fechaLocal(x.fecha) <= hasta)
    && (!sucursal || String(x.sucursal_id) === sucursal) && (!estado || x.estado === estado));
  const sucursales = [...new Map((datos ?? []).map((x) => [x.sucursal_id, x.sucursal])).entries()];
  const estados = [...new Set((datos ?? []).map((x) => x.estado))];
  const columnas = [
    { titulo: ingresos ? "Venta" : "Entrega", valor: (x) => `#${x.id}` },
    { titulo: "Sucursal", valor: (x) => x.sucursal },
    { titulo: ingresos ? "Fecha" : "Programada", valor: (x) => fechaHora(x.fecha) },
    { titulo: "Estado", valor: (x) => <Estado valor={x.estado} /> },
    ...(ingresos ? [
      { titulo: "Origen", valor: (x) => x.pedido_id ? `Pedido #${x.pedido_id}` : x.origen },
      ...(!compraCliente ? [{ titulo: "Cliente", valor: (x) => x.cliente || "Sin cliente registrado" }] : []),
      { titulo: "Total", valor: (x) => bs(x.total) },
      { titulo: "Detalle", valor: (x) => <details><summary>Ver líneas</summary><ul>{x.detalle.map((l) =>
        <li key={l.id}>{l.producto} · {l.cantidad} × {bs(l.precio)}
          {l.salidas?.map((s) => <div key={s.id}>Salida #{s.id} · Lote {s.lote} · {s.cantidad}</div>)}
        </li>)}</ul></details> },
    ] : [
      { titulo: "Pedido", valor: (x) => `#${x.pedido_id}` },
      { titulo: "Conductor", valor: (x) => x.conductor || "—" },
      { titulo: "Vehículo", valor: (x) => x.placa || "—" },
      { titulo: "Recepción", valor: (x) => x.fecha_recepcion ? fechaHora(x.fecha_recepcion) : "—" },
      { titulo: "Incidencias", valor: (x) => x.incidencias },
    ]),
  ];
  return <>
    <section className="section-panel">
      <div className="panel-heading"><h2>{titulo}</h2><button className="button" onClick={recargar}>Actualizar</button></div>
      <Mensajes error={error} />
      <div className="action-row">
        <Campo etiqueta="Desde"><input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} /></Campo>
        <Campo etiqueta="Hasta"><input type="date" min={desde || undefined} value={hasta} onChange={(e) => setHasta(e.target.value)} /></Campo>
        <Campo etiqueta="Sucursal"><select value={sucursal} onChange={(e) => setSucursal(e.target.value)}>
          <option value="">Todas</option>{sucursales.map(([id, nombre]) => <option key={id} value={id}>{nombre}</option>)}
        </select></Campo>
        <Campo etiqueta="Estado"><select value={estado} onChange={(e) => setEstado(e.target.value)}>
          <option value="">Todos</option>{estados.map((e) => <option key={e}>{e}</option>)}
        </select></Campo>
      </div>
      {datos && <>
        <p>{filas.length} registros{ingresos && !compraCliente && ` · Ingresos: ${bs(filas.filter((x) => x.estado === "REGISTRADA").reduce((sum, x) => sum + Number(x.total), 0))}`}</p>
        <Tabla filas={filas} columnas={columnas} vacio="No hay registros para estos filtros." />
      </>}
    </section>
    {modalidad === "ventas" && !compraCliente && <VentaMostrador alGuardar={recargar} />}
  </>;
}

export const VentasDinamita = () => <Reporte listar={repo.historialVentas} modalidad="ventas" titulo="Historial y reporte de ventas" />;
export const ComprasCliente = () => <Reporte listar={repo.historialVentas} modalidad="ventas" titulo="Mis compras" compraCliente />;
export const ReporteEntregas = () => <Reporte listar={repo.reporteEntregas} modalidad="entregas" titulo="Reporte de entregas" />;

export function IncidenciasDinamita({ recarga = 0 }) {
  const { datos, error } = useCarga(repo.listarIncidencias, [recarga]);
  return <section className="section-panel">
    <h2>Incidencias de entrega</h2><Mensajes error={error} />
    {datos && <Tabla filas={datos} vacio="No hay incidencias registradas." columnas={[
      { titulo: "Entrega", valor: (x) => `#${x.entrega_id}` },
      { titulo: "Pedido", valor: (x) => `#${x.pedido_id}` },
      { titulo: "Motivo", valor: (x) => x.motivo },
      { titulo: "Fecha", valor: (x) => fechaHora(x.fecha) },
      { titulo: "Responsable", valor: (x) => x.responsable || "—" },
    ]} />}
  </section>;
}
