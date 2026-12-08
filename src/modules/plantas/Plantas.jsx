import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import Modal from "../../components/Modal.jsx";
import { categoriasPlanta } from "./catalogo.js";
import { plantasRepo } from "./repo.js";
import { repo as viveroRepo } from "../mapache/repo.js";
import "./plantas.css";

const secciones = [
  ["resumen_plantas", "Resumen"], ["planta", "Catálogo"], ["lote_planta", "Inventario y lotes"],
  ["actividad_cuidado", "Cuidados"], ["bajas_plantas", "Bajas"], ["ordenes_plantas", "Órdenes"], ["reportes_plantas", "Reportes"],
];
const salud = ["Saludable", "Requiere mantenimiento", "En recuperación", "Enferma", "Dañada", "Agotada", "Dada de baja"];
const tiposActividad = ["Riego", "Poda", "Fertilización", "Fumigación", "Trasplante", "Limpieza", "Control de plagas", "Tratamiento de enfermedades", "Cambio de sustrato", "Inspección de salud", "Mantenimiento general"];
const motivosBaja = ["Planta muerta", "Enfermedad", "Plaga", "Daño físico", "Pérdida", "Deterioro", "Retiro definitivo", "Otros"];
const fechaCorta = (x) => x ? new Date(x).toLocaleDateString("es-BO") : "—";
const bs = (x) => `Bs ${Number(x || 0).toLocaleString("es-BO", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const suma = (list, field) => list.reduce((s, x) => s + Number(x[field] || 0), 0);
const nombrePlanta = (data, id) => data.plantas.find((p) => p.id === id)?.nombre || "Planta archivada";

function ImagenPlanta({ planta, grande = false }) {
  const [error, setError] = useState(false);
  return <div className={`plant-image-wrap${grande ? " large" : ""}`}>
    {planta.imagen && !error ? <img className={`plant-image${grande ? " large" : ""}`} src={planta.imagen} alt={`Fotografía de ${planta.nombre}`} onError={() => setError(true)} />
      : <div className={`plant-image plant-image-fallback${grande ? " large" : ""}`} role="img" aria-label={`Imagen no disponible de ${planta.nombre}`}><span>🌱</span><small>Foto pendiente</small></div>}
    {planta.fotoFuente && planta.fotoAtribucion && <a className="plant-image-credit" href={planta.fotoFuente} target="_blank" rel="noreferrer" title={`Licencia ${planta.fotoLicencia || ""}`}>Foto: {planta.fotoAtribucion}</a>}
  </div>;
}

function DialogForm({ title, close, submit, children, error, button = "Guardar" }) {
  return <Modal title={title} onClose={close}><form className="planta-form" onSubmit={submit} noValidate>{children}{error && <p className="form-message error" role="alert">{error}</p>}<div className="action-row"><button className="button" type="button" onClick={close}>Cancelar</button><button className="button primary">{button}</button></div></form></Modal>;
}
const Field = ({ label, children }) => <label className="planta-field"><span>{label}</span>{children}</label>;

function HojaImpresion({ children }) {
  return createPortal(<div className="plant-sheet-print" aria-hidden="true">{children}</div>, document.body);
}

function ReporteImprimible({ titulo, data, lineas }) {
  return <div className="plant-print"><header><strong>El Jardín del Mapache</strong><span>{new Date().toLocaleString("es-BO")}</span></header><h1>{titulo}</h1><table><thead><tr>{lineas[0].map((c) => <th key={c}>{c}</th>)}</tr></thead><tbody>{lineas.slice(1).map((row, i) => <tr key={i}>{row.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody></table><p>{data.length} registro(s) · Datos locales de demostración</p></div>;
}

export default function Plantas({ entity }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [modal, setModal] = useState(null);
  const [mensaje, setMensaje] = useState("");
  const [busqueda, setBusqueda] = useState("");
  const [categoria, setCategoria] = useState("Todas");
  const [estado, setEstado] = useState("Todos");
  const [vista, setVista] = useState("tarjetas");
  const [detalle, setDetalle] = useState(null);
  const [responsableFiltro, setResponsableFiltro] = useState("");
  const [ordenFiltro, setOrdenFiltro] = useState("Todas");
  const seccion = entity?.key || "resumen_plantas";
  const cargar = async () => { try { setData(await plantasRepo.listar()); setError(""); } catch (e) { setError(e.message); } };
  const supabaseConfigurado = viveroRepo.modo === "supabase";
  useEffect(() => { if (supabaseConfigurado) { setError("Supabase está configurado, pero falta integrar el esquema remoto de Plantas. La aplicación detuvo este módulo para no sustituir errores ni mezclar datos locales y compartidos."); return; } cargar(); }, []);
  const plantas = data?.plantas || [], lotes = data?.lotes || [], activities = data?.actividades || [];
  const activos = plantas.filter((p) => p.estado === "ACTIVA");
  const lotesActivos = lotes.filter((l) => l.disponible > 0 && l.salud !== "Dada de baja");
  const stock = suma(lotes, "disponible");
  const inventarioValor = lotes.reduce((s, l) => s + l.disponible * Number(plantas.find((p) => p.id === l.plantaId)?.precio || 0), 0);
  const pendientes = activities.filter((a) => ["Pendiente", "Programada", "En proceso"].includes(a.estado));
  const vencidas = activities.filter((a) => ["Pendiente", "Programada"].includes(a.estado) && a.fecha < new Date().toISOString().slice(0, 10));
  const bajas = data?.bajas || [], ordenes = data?.ordenes || [];
  const lista = useMemo(() => activos.filter((p) => (categoria === "Todas" || p.categoria === categoria) && (estado === "Todos" || p.estado === estado) && `${p.nombre} ${p.cientifico}`.toLocaleLowerCase("es").includes(busqueda.toLocaleLowerCase("es"))), [activos, categoria, estado, busqueda]);

  async function ejecutar(fn, success) { try { const val = await fn(); setModal(null); setMensaje(success); setError(""); await cargar(); return val; } catch (e) { setError(e.message); return null; } }
  async function guardarPlanta(datos, id) { try { await plantasRepo.guardarPlanta(datos, id); setModal(null); setMensaje('Planta guardada correctamente.'); setError(''); await cargar(); return null; } catch (e) { return e.message || 'No se pudo guardar la planta. Revisa los datos e inténtalo de nuevo.'; } }
  const tabs = <nav className="plant-tabs" aria-label="Secciones de plantas">{secciones.map(([key, label]) => <a key={key} href={`#plantas/${key}`} className={seccion === key ? "active" : ""} aria-current={seccion === key ? "page" : undefined}>{label}</a>)}</nav>;
  const header = <><div className="plant-module-header"><div><p className="eyebrow">GESTIÓN DEL VIVERO</p><h2>{entity?.name || "Gestión de plantas"}</h2><p>Catálogo, trazabilidad y cuidados en un solo lugar.</p></div><span className="plant-demo-badge"><i /> {supabaseConfigurado ? "Supabase configurado · módulo pendiente" : "Modo demostración local"}</span></div>{tabs}<div className="plant-notice">{supabaseConfigurado ? "La integración Supabase de este módulo necesita el DDL base de Plantas, que no está en este checkout. La vista local queda detenida mientras Supabase esté configurado." : "Los valores de precios y existencias son datos de demostración. Se guardan en este navegador."}</div>{mensaje && <p className="form-message plant-success" role="status">{mensaje}</p>}{error && <p className="form-message error" role="alert">{error}</p>}</>;
  const editar = (p = null) => { setError(""); setModal({ tipo: "planta", p }); };
  const tile = (title, value, hint = "") => <article className="plant-stat" key={title}><span>{title}</span><strong>{value}</strong><small>{hint}</small></article>;

  return <section className="section-panel plant-module">{header}
    {!data && !error ? <p role="status">Cargando datos del vivero…</p> : null}
    {data && <>
      {seccion === "resumen_plantas" && <>
        <div className="plant-stats">{[
          tile("Especies registradas", activos.length, "Catálogo activo"), tile("Plantas disponibles", stock, "Unidades en lotes"),
          tile("Lotes activos", lotesActivos.length), tile("Saludables", lotes.filter((l) => l.salud === "Saludable").length),
          tile("Enfermas", lotes.filter((l) => l.salud === "Enferma").length), tile("Requieren mantenimiento", lotes.filter((l) => l.salud === "Requiere mantenimiento").length),
          tile("Stock bajo", lotes.filter((l) => l.disponible > 0 && l.disponible <= 3).length, "Hasta 3 unidades por lote"), tile("Cuidados pendientes", pendientes.length),
          tile("Cuidados vencidos", vencidas.length), tile("Órdenes pendientes", ordenes.filter((o) => ["Borrador", "Pendiente", "Aprobada"].includes(o.estado)).length),
          tile("Plantas dadas de baja", bajas.length), tile("Valor referencial", bs(inventarioValor), "Cálculo de demostración"),
        ]}</div>
        <div className="plant-dashboard-actions"><div><h3>Catálogo inicial</h3><p>{activos.length} especies con fichas de cuidado y datos de ejemplo.</p></div><button className="button primary" onClick={() => editar()}>Registrar planta</button></div>
        <div className="plant-card-grid">{activos.slice(0, 6).map((p) => <PlantCard key={p.id} plant={p} stock={suma(lotes.filter((l) => l.plantaId === p.id), "disponible")} open={() => setDetalle(p)} edit={() => editar(p)} />)}</div>
      </>}

      {seccion === "planta" && <>
        <div className="plant-toolbar"><input aria-label="Buscar planta" placeholder="Buscar por nombre común o científico" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} /><select aria-label="Filtrar categoría" value={categoria} onChange={(e) => setCategoria(e.target.value)}><option>Todas</option>{categoriasPlanta.map((c) => <option key={c}>{c}</option>)}</select><select aria-label="Filtrar estado" value={estado} onChange={(e) => setEstado(e.target.value)}><option>Todos</option><option>ACTIVA</option><option>INACTIVA</option></select><div className="plant-view-toggle"><button className={vista === "tarjetas" ? "active" : ""} onClick={() => setVista("tarjetas")}>Tarjetas</button><button className={vista === "tabla" ? "active" : ""} onClick={() => setVista("tabla")}>Tabla</button></div><button className="button primary" onClick={() => editar()}>Registrar planta</button></div>
        {vista === "tarjetas" ? <div className="plant-card-grid">{lista.map((p) => <PlantCard key={p.id} plant={p} stock={suma(lotes.filter((l) => l.plantaId === p.id), "disponible")} open={() => setDetalle(p)} edit={() => editar(p)} baja={() => { setError(""); setModal({ tipo: "baja", p }); }} />)}</div> : <div className="table-scroll"><table className="plant-table"><thead><tr><th>Planta</th><th>Categoría</th><th>Precio demo</th><th>Existencia</th><th>Estado</th><th>Acciones</th></tr></thead><tbody>{lista.map((p) => <tr key={p.id}><td>{p.nombre}<small>{p.cientifico}</small></td><td>{p.categoria}</td><td>{bs(p.precio)}</td><td>{suma(lotes.filter((l) => l.plantaId === p.id), "disponible")}</td><td>{p.estado}</td><td><button className="link-button" onClick={() => setDetalle(p)}>Detalles</button> · <button className="link-button" onClick={() => editar(p)}>Editar</button></td></tr>)}</tbody></table></div>}
        {!lista.length && <p className="plant-empty">No hay plantas que coincidan con estos filtros.</p>}
      </>}

      {seccion === "lote_planta" && <>
        <div className="plant-toolbar"><span>{stock} unidades · {lotesActivos.length} lotes con existencia</span><button className="button primary" onClick={() => { setError(""); setModal({ tipo: "lote" }); }}>Registrar lote</button></div>
        <div className="table-scroll"><table className="plant-table"><thead><tr><th>Lote</th><th>Planta</th><th>Ubicación</th><th>Inicial</th><th>Disponible</th><th>Salud</th><th>Ingreso</th><th>Acciones</th></tr></thead><tbody>{lotes.map((l) => <tr key={l.id}><td>{l.codigo}</td><td>{nombrePlanta(data, l.plantaId)}</td><td>{l.ubicacion}</td><td>{l.inicial}</td><td>{l.disponible}</td><td><select aria-label={`Salud ${l.codigo}`} value={l.salud} onChange={(e) => ejecutar(() => plantasRepo.actualizarSalud(l.id, e.target.value), "Estado de salud actualizado.")}>{salud.map((s) => <option key={s}>{s}</option>)}</select></td><td>{fechaCorta(l.ingreso)}</td><td><button className="link-button" onClick={() => { setError(""); setModal({ tipo: "movimiento", lote: l }); }}>Entrada o salida</button> · <button className="link-button" onClick={() => { setError(""); setModal({ tipo: "baja", p: plantas.find((p) => p.id === l.plantaId), lote: l }); }}>Baja</button></td></tr>)}</tbody></table></div>
        <h3>Movimientos recientes</h3><div className="table-scroll"><table className="plant-table"><thead><tr><th>Fecha</th><th>Lote</th><th>Movimiento</th><th>Cantidad</th><th>Motivo</th></tr></thead><tbody>{data.movimientos.slice(0, 30).map((m) => <tr key={m.id}><td>{fechaCorta(m.fecha)}</td><td>{lotes.find((l) => l.id === m.loteId)?.codigo || "—"}</td><td>{m.tipo}</td><td>{m.cantidad}</td><td>{m.motivo}</td></tr>)}</tbody></table></div>
      </>}

      {seccion === "actividad_cuidado" && <>
        <div className="plant-toolbar"><span>{pendientes.length} pendientes · {vencidas.length} vencidas</span><input aria-label="Filtrar responsable" placeholder="Filtrar por responsable" value={responsableFiltro} onChange={(e) => setResponsableFiltro(e.target.value)} /><button className="button primary" onClick={() => { setError(""); setModal({ tipo: "actividad" }); }}>Programar cuidado</button></div>
        <div className="table-scroll"><table className="plant-table"><thead><tr><th>Fecha</th><th>Planta / lote</th><th>Tipo</th><th>Responsable</th><th>Descripción</th><th>Estado</th><th></th></tr></thead><tbody>{activities.filter((a) => !responsableFiltro || (a.responsable || "").toLocaleLowerCase("es").includes(responsableFiltro.toLocaleLowerCase("es"))).map((a) => <tr key={a.id}><td>{a.fecha}{a.hora ? ` · ${a.hora}` : ""}</td><td>{nombrePlanta(data, a.plantaId)}{a.loteId ? ` · ${lotes.find((l) => l.id === a.loteId)?.codigo || ""}` : ""}</td><td>{a.tipo}</td><td>{a.responsable || "Sin asignar"}</td><td>{a.descripcion}</td><td><select value={a.estado} aria-label={`Estado ${a.tipo}`} onChange={(e) => ejecutar(() => plantasRepo.guardarActividad({ ...a, estado: e.target.value }, a.id), "Actividad actualizada.")}>{["Pendiente", "Programada", "En proceso", "Completada", "Cancelada"].map((s) => <option key={s}>{s}</option>)}</select></td><td><button className="link-button" onClick={() => { setError(""); setModal({ tipo: "actividad", actividad: a }); }}>Editar</button></td></tr>)}</tbody></table></div>
      </>}

      {seccion === "bajas_plantas" && <><div className="plant-toolbar"><span>Registro lógico · historial conservado</span><button className="button primary" onClick={() => { setError(""); setModal({ tipo: "baja" }); }}>Registrar baja</button></div><div className="table-scroll"><table className="plant-table"><thead><tr><th>Fecha</th><th>Planta</th><th>Lote</th><th>Cantidad</th><th>Motivo</th><th>Responsable</th><th>Observaciones</th></tr></thead><tbody>{bajas.map((b) => <tr key={b.id}><td>{fechaCorta(b.fecha)}</td><td>{nombrePlanta(data, b.plantaId)}</td><td>{lotes.find((l) => l.id === b.loteId)?.codigo || "Todos"}</td><td>{b.cantidad}</td><td>{b.motivo}</td><td>{b.responsable}</td><td>{b.observaciones || "—"}</td></tr>)}</tbody></table></div>{!bajas.length && <p className="plant-empty">Aún no hay bajas registradas.</p>}</>}

      {seccion === "ordenes_plantas" && <><div className="plant-toolbar"><span>{ordenes.length} órdenes · no modifican el stock de materiales</span><select aria-label="Filtrar órdenes por estado" value={ordenFiltro} onChange={(e) => setOrdenFiltro(e.target.value)}><option>Todas</option>{["Borrador", "Pendiente", "Aprobada", "Rechazada", "Enviada", "Recibida", "Cancelada"].map((s) => <option key={s}>{s}</option>)}</select><button className="button primary" onClick={() => { setError(""); setModal({ tipo: "orden" }); }}>Crear orden</button></div><div className="table-scroll"><table className="plant-table"><thead><tr><th>Número</th><th>Fecha</th><th>Sucursal</th><th>Proveedor</th><th>Responsable</th><th>Ítems</th><th>Total demo</th><th>Estado</th><th>Acciones</th></tr></thead><tbody>{ordenes.filter((o) => ordenFiltro === "Todas" || o.estado === ordenFiltro).map((o) => <tr key={o.id}><td>{o.numero}</td><td>{fechaCorta(o.fecha)}</td><td>{o.sucursal}</td><td>{o.proveedor}</td><td>{o.responsable}</td><td>{o.items.length}</td><td>{bs(o.total)}</td><td><select aria-label={`Estado ${o.numero}`} value={o.estado} onChange={(e) => ejecutar(() => plantasRepo.actualizarEstadoOrden(o.id, e.target.value), "Estado de orden actualizado. La orden no recibió materiales.")}>{["Borrador", "Pendiente", "Aprobada", "Rechazada", "Enviada", "Recibida", "Cancelada"].map((s) => <option key={s}>{s}</option>)}</select></td><td>{o.estado === "Borrador" && <button className="link-button" onClick={() => { setError(""); setModal({ tipo: "orden", orden: o }); }}>Editar</button>} <button className="link-button" onClick={() => setModal({ tipo: "verOrden", orden: o })}>Ver / imprimir</button></td></tr>)}</tbody></table></div>{!ordenes.length && <p className="plant-empty">No hay órdenes todavía.</p>}</>}

      {seccion === "reportes_plantas" && <Reports data={data} />}
    </>}

    {data && modal?.tipo === "planta" && <PlantForm plant={modal.p} close={() => setModal(null)} save={(v) => guardarPlanta(v, modal.p?.id)} />}
    {data && modal?.tipo === "lote" && <LotForm plants={activos} close={() => setModal(null)} save={(v) => ejecutar(() => plantasRepo.crearLote(v), "Lote registrado. Se anotó el movimiento inicial.")} />}
    {data && modal?.tipo === "movimiento" && <MovementForm lote={modal.lote} close={() => setModal(null)} save={(v) => ejecutar(() => plantasRepo.mover(modal.lote.id, v.tipo, v.cantidad, v.motivo), "Movimiento registrado.")} />}
    {data && modal?.tipo === "actividad" && <ActivityForm plants={activos} lots={lotes} activity={modal.actividad} close={() => setModal(null)} save={(v) => ejecutar(() => plantasRepo.guardarActividad(v, modal.actividad?.id), "Actividad guardada.")} />}
    {data && modal?.tipo === "baja" && <DisposalForm plants={activos} lots={lotes} plant={modal.p} lot={modal.lote} close={() => setModal(null)} save={(v) => ejecutar(() => plantasRepo.darDeBaja(v), "Baja registrada; el historial se conservó.")} />}
    {data && modal?.tipo === "orden" && <OrderForm order={modal.orden} close={() => setModal(null)} save={(v) => ejecutar(() => plantasRepo.crearOrden(v, modal.orden?.id), modal.orden ? "Orden actualizada." : "Orden creada en estado Borrador. No se registró una recepción.")} />}
    {data && modal?.tipo === "verOrden" && <>
      <Modal title={`Orden ${modal.orden.numero}`} onClose={() => setModal(null)}>
        <OrderDocument order={modal.orden} />
        <div className="action-row">
          <button className="button primary" onClick={() => window.print()}>Imprimir / PDF</button>
          <button className="button" onClick={() => setModal(null)}>Cerrar</button>
        </div>
      </Modal>
      <HojaImpresion><OrderDocument order={modal.orden} /></HojaImpresion>
    </>}
    {data && detalle && <Modal title={detalle.nombre} onClose={() => setDetalle(null)}><div className="plant-detail"><ImagenPlanta planta={detalle} grande /><p><em>{detalle.cientifico}</em> · {detalle.categoria}</p><p>{detalle.descripcion}</p><dl><dt>Precio referencial demo</dt><dd>{bs(detalle.precio)}</dd><dt>Iluminación</dt><dd>{detalle.iluminacion}</dd><dt>Riego</dt><dd>{detalle.riego}</dd><dt>Suelo</dt><dd>{detalle.suelo}</dd><dt>Mantenimiento</dt><dd>{detalle.cuidados}</dd></dl><h3>Lotes y ubicaciones</h3>{lotes.filter((l) => l.plantaId === detalle.id).map((l) => <p key={l.id}>{l.codigo} · {l.ubicacion} · {l.disponible} disponibles · {l.salud}</p>)}<h3>Historial de cuidado</h3>{activities.filter((a) => a.plantaId === detalle.id).map((a) => <p key={a.id}>{a.fecha} · {a.tipo} · {a.estado}</p>)}<button className="button primary" onClick={() => { setDetalle(null); editar(detalle); }}>Editar ficha</button></div></Modal>}
  </section>;
}

function PlantCard({ plant, stock, open, edit, baja }) {
  return <article className="plant-card"><ImagenPlanta planta={plant} /><div className="plant-card-body"><span className="plant-category">{plant.categoria}</span><h3>{plant.nombre}</h3><p><em>{plant.cientifico}</em></p><div className="plant-card-meta"><span>{bs(plant.precio)} <small>demo</small></span><span>{stock} disponibles</span></div><div className="plant-card-actions"><button className="button" onClick={open}>Ver detalles</button><button className="button" onClick={edit}>Editar</button>{baja && <button className="link-button" onClick={baja}>Baja</button>}</div></div></article>;
}

function PlantForm({ plant, close, save }) {
  const [v, setV] = useState(plant || { nombre: "", cientifico: "", categoria: categoriasPlanta[0], precio: "", descripcion: "", iluminacion: "", riego: "", suelo: "", cuidados: "", imagen: "", estado: "ACTIVA" }); const [error, setError] = useState("");
  return <DialogForm title={plant ? "Editar planta" : "Registrar planta"} close={close} error={error} submit={async (e) => { e.preventDefault(); setError(""); const problema = await save({ ...v, precio: Number(v.precio) }); if (problema) setError(problema); }}><div className="plant-form-grid"><Field label="Nombre común"><input required maxLength={120} value={v.nombre} onChange={(e) => setV({ ...v, nombre: e.target.value })} /></Field><Field label="Nombre científico"><input required maxLength={160} value={v.cientifico} onChange={(e) => setV({ ...v, cientifico: e.target.value })} /></Field><Field label="Categoría"><select value={v.categoria} onChange={(e) => setV({ ...v, categoria: e.target.value })}>{categoriasPlanta.map((c) => <option key={c}>{c}</option>)}</select></Field><Field label="Precio referencial (Bs)"><input type="number" min="0" step="0.01" value={v.precio} onChange={(e) => setV({ ...v, precio: e.target.value })} /></Field><Field label="Iluminación"><input value={v.iluminacion} onChange={(e) => setV({ ...v, iluminacion: e.target.value })} /></Field><Field label="Frecuencia de riego"><input value={v.riego} onChange={(e) => setV({ ...v, riego: e.target.value })} /></Field><Field label="Tipo de suelo"><input value={v.suelo} onChange={(e) => setV({ ...v, suelo: e.target.value })} /></Field><Field label="Imagen (ruta o URL) "><input type="text" value={v.imagen || ""} onChange={(e) => setV({ ...v, imagen: e.target.value })} placeholder="Ruta local o URL opcional" /></Field><Field label="Estado"><select value={v.estado} onChange={(e) => setV({ ...v, estado: e.target.value })}><option value="ACTIVA">Activa</option><option value="INACTIVA">Inactiva</option></select></Field><Field label="Descripción"><textarea rows="3" value={v.descripcion} onChange={(e) => setV({ ...v, descripcion: e.target.value })} /></Field><Field label="Recomendaciones de mantenimiento"><textarea rows="3" value={v.cuidados} onChange={(e) => setV({ ...v, cuidados: e.target.value })} /></Field></div></DialogForm>;
}
function LotForm({ plants, close, save }) { const [v, setV] = useState({ plantaId: plants[0]?.id, codigo: "", ubicacion: "Vivero central", cantidad: "", salud: "Saludable", observaciones: "" }); const [err, setErr] = useState(""); return <DialogForm title="Registrar lote" close={close} error={err} submit={async (e) => { e.preventDefault(); setErr(""); await save(v); }}><Field label="Planta"><select value={v.plantaId} onChange={(e) => setV({ ...v, plantaId: e.target.value })}>{plants.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}</select></Field><Field label="Código de lote"><input value={v.codigo} onChange={(e) => setV({ ...v, codigo: e.target.value })} placeholder="Generado automáticamente" /></Field><Field label="Sucursal o ubicación"><input required value={v.ubicacion} onChange={(e) => setV({ ...v, ubicacion: e.target.value })} /></Field><Field label="Cantidad inicial"><input type="number" min="1" step="1" required value={v.cantidad} onChange={(e) => setV({ ...v, cantidad: e.target.value })} /></Field><Field label="Salud"><select value={v.salud} onChange={(e) => setV({ ...v, salud: e.target.value })}>{salud.slice(0, 6).map((s) => <option key={s}>{s}</option>)}</select></Field><Field label="Observaciones"><textarea value={v.observaciones} onChange={(e) => setV({ ...v, observaciones: e.target.value })} /></Field></DialogForm>; }
function MovementForm({ lote, close, save }) { const [v, setV] = useState({ tipo: "ENTRADA", cantidad: "", motivo: "" }); const [err, setErr] = useState(""); return <DialogForm title={`Movimiento · ${lote.codigo}`} close={close} error={err} submit={async (e) => { e.preventDefault(); setErr(""); await save(v); }}><p>Disponible: {lote.disponible}</p><Field label="Tipo"><select value={v.tipo} onChange={(e) => setV({ ...v, tipo: e.target.value })}><option>ENTRADA</option><option>SALIDA</option></select></Field><Field label="Cantidad"><input type="number" min="1" step="1" required value={v.cantidad} onChange={(e) => setV({ ...v, cantidad: e.target.value })} /></Field><Field label="Motivo"><input required value={v.motivo} onChange={(e) => setV({ ...v, motivo: e.target.value })} /></Field></DialogForm>; }
function ActivityForm({ plants, lots, activity, close, save }) { const [v, setV] = useState(activity || { plantaId: plants[0]?.id || "", loteId: "", tipo: tiposActividad[0], fecha: new Date().toISOString().slice(0,10), hora: "", responsable: "", descripcion: "", observaciones: "", resultado: "", proximaFecha: "", estado: "Programada" }); const [err, setErr] = useState(""); return <DialogForm title={activity ? "Editar actividad" : "Programar actividad"} close={close} error={err} submit={async (e) => { e.preventDefault(); setErr(""); await save(v); }}><Field label="Planta"><select value={v.plantaId} onChange={(e) => setV({ ...v, plantaId: e.target.value, loteId: "" })}>{plants.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}</select></Field><Field label="Lote (opcional)"><select value={v.loteId || ""} onChange={(e) => setV({ ...v, loteId: e.target.value })}><option value="">Toda la planta</option>{lots.filter((l) => l.plantaId === v.plantaId).map((l) => <option key={l.id} value={l.id}>{l.codigo}</option>)}</select></Field><Field label="Tipo"><select value={v.tipo} onChange={(e) => setV({ ...v, tipo: e.target.value })}>{tiposActividad.map((x) => <option key={x}>{x}</option>)}</select></Field><Field label="Fecha"><input required type="date" value={v.fecha} onChange={(e) => setV({ ...v, fecha: e.target.value })} /></Field><Field label="Hora"><input type="time" value={v.hora || ""} onChange={(e) => setV({ ...v, hora: e.target.value })} /></Field><Field label="Responsable"><input value={v.responsable || ""} onChange={(e) => setV({ ...v, responsable: e.target.value })} /></Field><Field label="Descripción"><textarea required value={v.descripcion} onChange={(e) => setV({ ...v, descripcion: e.target.value })} /></Field><Field label="Observaciones"><textarea value={v.observaciones || ""} onChange={(e) => setV({ ...v, observaciones: e.target.value })} /></Field><Field label="Resultado"><input value={v.resultado || ""} onChange={(e) => setV({ ...v, resultado: e.target.value })} /></Field><Field label="Próxima fecha"><input type="date" value={v.proximaFecha || ""} onChange={(e) => setV({ ...v, proximaFecha: e.target.value })} /></Field><Field label="Estado"><select value={v.estado} onChange={(e) => setV({ ...v, estado: e.target.value })}>{["Pendiente", "Programada", "En proceso", "Completada", "Cancelada"].map((s) => <option key={s}>{s}</option>)}</select></Field></DialogForm>; }
function DisposalForm({ plants, lots, plant, lot, close, save }) { const [v, setV] = useState({ plantaId: plant?.id || plants[0]?.id || "", loteId: lot?.id || "", cantidad: "", motivo: motivosBaja[0], responsable: "", observaciones: "" }); const [confirmed, setConfirmed] = useState(false); const [err, setErr] = useState(""); const options = lots.filter((l) => l.plantaId === v.plantaId && l.disponible > 0); return <DialogForm title="Confirmar baja lógica" close={close} error={err} button="Dar de baja" submit={async (e) => { e.preventDefault(); if (!confirmed) return setErr("Confirma la operación para continuar."); setErr(""); await save(v); }}><Field label="Planta"><select disabled={!!plant} value={v.plantaId} onChange={(e) => setV({ ...v, plantaId: e.target.value, loteId: "" })}>{plants.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}</select></Field><Field label="Lote (vacío = toda la planta)"><select disabled={!!lot} value={v.loteId} onChange={(e) => setV({ ...v, loteId: e.target.value })}><option value="">Planta completa</option>{options.map((l) => <option key={l.id} value={l.id}>{l.codigo} · {l.disponible} disponibles</option>)}</select></Field>{v.loteId && <Field label="Cantidad"><input required type="number" min="1" max={lots.find((l) => l.id === v.loteId)?.disponible} value={v.cantidad} onChange={(e) => setV({ ...v, cantidad: e.target.value })} /></Field>}<Field label="Motivo"><select value={v.motivo} onChange={(e) => setV({ ...v, motivo: e.target.value })}>{motivosBaja.map((x) => <option key={x}>{x}</option>)}</select></Field><Field label="Responsable"><input required value={v.responsable} onChange={(e) => setV({ ...v, responsable: e.target.value })} /></Field><Field label="Observaciones"><textarea value={v.observaciones} onChange={(e) => setV({ ...v, observaciones: e.target.value })} /></Field><label className="plant-confirm"><input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} /> Confirmo el registro permanente de esta baja en el historial.</label></DialogForm>; }
function OrderForm({ order, close, save }) { const [v, setV] = useState(order ? { ...order, items: order.items.map((i) => ({ ...i })) } : { sucursal: "Vivero central", proveedor: "", responsable: "", observaciones: "", items: [{ nombre: "", unidad: "unidad", cantidad: 1, precio: 0 }] }); const [err, setErr] = useState(""); const change = (i, k, val) => setV({ ...v, items: v.items.map((x,j) => i === j ? { ...x, [k]: val } : x) }); const total = v.items.reduce((s,x) => s + Number(x.cantidad || 0)*Number(x.precio || 0), 0); return <DialogForm title={order ? `Editar ${order.numero}` : "Nueva orden de suministros"} close={close} error={err} submit={async (e) => { e.preventDefault(); setErr(""); await save(v); }}><p>Orden local de demostración. No crea una compra ni recibe stock.</p><Field label="Sucursal solicitante"><input required value={v.sucursal} onChange={(e) => setV({ ...v, sucursal: e.target.value })} /></Field><Field label="Proveedor"><input required value={v.proveedor} onChange={(e) => setV({ ...v, proveedor: e.target.value })} /></Field><Field label="Responsable"><input required value={v.responsable} onChange={(e) => setV({ ...v, responsable: e.target.value })} /></Field>{v.items.map((it,i) => <div className="plant-order-line" key={i}><Field label={`Suministro ${i+1}`}><input required value={it.nombre} onChange={(e) => change(i,"nombre",e.target.value)} placeholder="Sustrato, compost…" /></Field><Field label="Unidad"><input value={it.unidad} onChange={(e) => change(i,"unidad",e.target.value)} /></Field><Field label="Cantidad"><input type="number" min="1" value={it.cantidad} onChange={(e) => change(i,"cantidad",e.target.value)} /></Field><Field label="Precio unitario"><input type="number" min="0" step="0.01" value={it.precio} onChange={(e) => change(i,"precio",e.target.value)} /></Field><button type="button" className="link-button" disabled={v.items.length === 1} onClick={() => setV({ ...v, items: v.items.filter((_,j) => i !== j) })}>Quitar</button></div>)}<button type="button" className="button" onClick={() => setV({ ...v, items: [...v.items, { nombre: "", unidad: "unidad", cantidad: 1, precio: 0 }] })}>Agregar suministro</button><Field label="Observaciones"><textarea value={v.observaciones} onChange={(e) => setV({ ...v, observaciones: e.target.value })} /></Field><p className="plant-order-total">Total referencial demo: <strong>{bs(total)}</strong></p></DialogForm>; }
function OrderDocument({ order }) {
  return (
    <article className="plant-print plant-order-doc">
      <header>
        <div>
          <strong>El Jardín del Mapache</strong>
          <p>Órdenes de suministros</p>
        </div>
        <span>{order.numero}</span>
      </header>
      <h1>Orden de compra · {order.estado}</h1>
      <dl>
        <div><dt>Fecha</dt><dd>{fechaCorta(order.fecha)}</dd></div>
        <div><dt>Sucursal</dt><dd>{order.sucursal || "—"}</dd></div>
        <div><dt>Proveedor</dt><dd>{order.proveedor || "—"}</dd></div>
        <div><dt>Responsable</dt><dd>{order.responsable || "—"}</dd></div>
      </dl>
      <table>
        <thead>
          <tr><th>Suministro</th><th>Cantidad</th><th>Unidad</th><th>Precio unitario</th><th>Subtotal</th></tr>
        </thead>
        <tbody>
          {order.items.map((i, n) => (
            <tr key={n}><td>{i.nombre}</td><td>{i.cantidad}</td><td>{i.unidad}</td><td>{bs(i.precio)}</td><td>{bs(i.subtotal)}</td></tr>
          ))}
        </tbody>
      </table>
      <p className="plant-order-total-line">Total: {bs(order.total)}</p>
      <p className="plant-order-notes"><span>Observaciones</span>{order.observaciones || "Sin observaciones."}</p>
      <small>Documento local de demostración; no constituye una recepción de materiales.</small>
    </article>
  );
}
function Reports({ data }) { const [seleccion, setSeleccion] = useState("Inventario general"); const plantMap = new Map(data.plantas.map((p) => [p.id,p])); const reportes = { "Inventario general": ["Planta", "Categoría", "Lote", "Sucursal", "Cantidad", "Salud"], "Stock bajo": ["Planta", "Lote", "Cantidad"], "Estado de salud": ["Planta", "Lote", "Salud", "Cantidad"], "Historial de actividades": ["Fecha", "Planta", "Tipo", "Responsable", "Estado"], "Historial de bajas": ["Fecha", "Planta", "Lote", "Cantidad", "Motivo"], "Órdenes de compra": ["Orden", "Fecha", "Proveedor", "Sucursal", "Total"] }; const rows = seleccion === "Historial de actividades" ? data.actividades.map((a) => [a.fecha,nombrePlanta(data,a.plantaId),a.tipo,a.responsable||"—",a.estado]) : seleccion === "Historial de bajas" ? data.bajas.map((b) => [fechaCorta(b.fecha),nombrePlanta(data,b.plantaId),data.lotes.find((l)=>l.id===b.loteId)?.codigo||"Todos",b.cantidad,b.motivo]) : seleccion === "Órdenes de compra" ? data.ordenes.map((o) => [o.numero,fechaCorta(o.fecha),o.proveedor,o.sucursal,bs(o.total)]) : data.lotes.filter((l) => seleccion !== "Stock bajo" || (l.disponible > 0 && l.disponible <= 3)).map((l) => { const p = plantMap.get(l.plantaId); return seleccion === "Stock bajo" ? [p?.nombre,l.codigo,l.disponible] : seleccion === "Estado de salud" ? [p?.nombre,l.codigo,l.salud,l.disponible] : [p?.nombre,p?.categoria,l.codigo,l.ubicacion,l.disponible,l.salud]; }); const lines = [reportes[seleccion],...rows]; const csv = () => { const escape = (v) => `"${String(v ?? "").replaceAll('"','""')}"`; const blob = new Blob(["\ufeff"+lines.map((r)=>r.map(escape).join(",")).join("\r\n")],{type:"text/csv;charset=utf-8"}); const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download=`reporte-plantas-${Date.now()}.csv`;a.click();URL.revokeObjectURL(a.href); }; return <><div className="plant-toolbar"><select value={seleccion} onChange={(e)=>setSeleccion(e.target.value)}>{Object.keys(reportes).map((x)=><option key={x}>{x}</option>)}</select><button className="button" onClick={csv}>Exportar CSV</button><button className="button primary" onClick={()=>window.print()}>Imprimir / PDF</button></div><div className="plant-report"><ReporteImprimible titulo={seleccion} data={rows} lineas={lines} /></div><HojaImpresion><ReporteImprimible titulo={seleccion} data={rows} lineas={lines} /></HojaImpresion></>; }
