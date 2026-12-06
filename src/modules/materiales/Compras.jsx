/* Módulo 2 · Compras de material (Grupo Mapache)
 * UC8 Registrar compra de material a proveedor, con total en tiempo real y comprobante. */
import { useState } from "react";
import { createPortal } from "react-dom";
import Modal from "../../components/Modal.jsx";
import { repo } from "../mapache/repo.js";
import { Campo, Estado, Marco, Mensajes, Tabla, useCarga } from "../mapache/Marco.jsx";
import { bs, fecha, fechaHora, totalCompra, validarItemsCompra } from "../mapache/rules.js";

export const PREFILL = "mapache.compra.prefill";
const linea = (material_id = "") => ({ material_id, cantidad: "", precio_unitario: "" });

function leerPrefill() {
  try {
    const v = JSON.parse(sessionStorage.getItem(PREFILL) ?? "null");
    sessionStorage.removeItem(PREFILL);
    return v;
  } catch {
    return null;
  }
}

function DocumentoCompra({ compra }) {
  return (
    <article className="mapache-comprobante" aria-label="Comprobante de compra">
      <header className="comprobante-encabezado">
        <img src={`${import.meta.env.BASE_URL}logo.png`} alt="" width="56" height="56" />
        <div>
          <p>El Jardín del Mapache</p>
          <h3>Comprobante de compra</h3>
        </div>
        <strong className="comprobante-codigo">{compra.comprobante}</strong>
      </header>
      <dl className="comprobante-datos">
        <div><dt>Proveedor</dt><dd>{compra.proveedor}</dd></div>
        <div><dt>Sucursal</dt><dd>{compra.sucursal}</dd></div>
        <div><dt>Registrado por</dt><dd>{compra.usuario ?? "—"}</dd></div>
        <div><dt>Fecha y hora</dt><dd>{fechaHora(compra.fecha)}</dd></div>
      </dl>
      <table className="comprobante-tabla">
        <thead><tr>
          <th scope="col">Material</th><th scope="col">Cantidad</th>
          <th scope="col">Precio unitario</th><th scope="col">Subtotal</th>
        </tr></thead>
        <tbody>
          {compra.items.map((item) => <tr key={item.id}>
            <td>{item.material}</td><td>{item.cantidad} {item.unidad}</td>
            <td>{bs(item.precio_unitario)}</td><td>{bs(item.subtotal)}</td>
          </tr>)}
        </tbody>
      </table>
      <div className="comprobante-total"><span>Total de la compra</span><strong>{bs(compra.total)}</strong></div>
    </article>
  );
}

export function Comprobante({ compra, onCerrar }) {
  return (
    <>
      <Modal title={`Comprobante ${compra.comprobante}`} onClose={onCerrar}>
        <DocumentoCompra compra={compra} />
        <div className="action-row">
          <button className="button" onClick={() => window.print()}>Imprimir o guardar PDF</button>
          <button className="button primary" onClick={onCerrar}>Cerrar</button>
        </div>
      </Modal>
      {createPortal(
        <div className="comprobante-impresion" aria-hidden="true"><DocumentoCompra compra={compra} /></div>,
        document.body,
      )}
    </>
  );
}

function RegistrarCompra({ prefill, onHecho, onCerrar }) {
  const { datos, error: errorCarga } = useCarga(
    () => Promise.all([repo.listarSucursales(), repo.listarProveedores(), repo.listarMateriales()]),
    [],
  );
  const [sucursal, setSucursal] = useState(prefill?.sucursal_id ? String(prefill.sucursal_id) : "");
  const [proveedor, setProveedor] = useState("");
  const [items, setItems] = useState([linea(prefill?.material_id ? String(prefill.material_id) : "")]);
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [sucursales, proveedores, materiales] = datos ?? [[], [], []];
  const activas = sucursales.filter((s) => s.estado === "ACTIVA");
  const provActivos = proveedores.filter((p) => p.estado === "ACTIVO");
  const prov = provActivos.find((p) => String(p.id) === proveedor);
  const delProveedor = new Set(prov?.materiales.map((m) => m.id) ?? []);
  const opciones = materiales.filter((m) => m.estado === "ACTIVO");
  const total = totalCompra(items);
  const cambiar = (i, campo, valor) => setItems(items.map((it, j) => (j === i ? { ...it, [campo]: valor } : it)));

  async function confirmar(e) {
    e.preventDefault();
    setError("");
    if (!sucursal) return setError("Selecciona la sucursal que recibe el material.");
    if (!proveedor) return setError("Selecciona el proveedor.");
    const v = validarItemsCompra(items);
    if (v) return setError(v);
    setOcupado(true);
    try {
      const r = await repo.registrarCompra(sucursal, proveedor, items);
      const compras = await repo.listarCompras();
      onHecho(compras.find((c) => c.id === r.id) ?? null, r.comprobante);
    } catch (err) {
      setError(`${err.message} No se actualizó el stock.`); // 6a: todo o nada
    } finally {
      setOcupado(false);
    }
  }

  return (
    <Modal title="Registrar compra de material" onClose={onCerrar}>
      {!datos && !errorCarga && <p role="status">Cargando…</p>}
      {datos && (
        <form onSubmit={confirmar} noValidate>
          <Campo etiqueta="Sucursal que recibe">
            <select value={sucursal} onChange={(e) => setSucursal(e.target.value)}>
              <option value="">Selecciona una sucursal…</option>
              {activas.map((s) => <option key={s.id} value={s.id}>{s.codigo} · {s.nombre}</option>)}
            </select>
          </Campo>
          <Campo etiqueta="Proveedor">
            <select value={proveedor} onChange={(e) => setProveedor(e.target.value)}>
              <option value="">Selecciona un proveedor…</option>
              {provActivos.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
            </select>
          </Campo>
          {provActivos.length === 0 && (
            <p className="form-message error">
              No hay proveedores activos. <a href="#compras/proveedor">Registra uno primero</a> (UC6).
            </p>
          )}
          <fieldset className="mapache-checks">
            <legend>Materiales</legend>
            {items.map((it, i) => (
              <div className="mapache-linea" key={i}>
                <select aria-label={`Material de la línea ${i + 1}`} value={it.material_id} onChange={(e) => cambiar(i, "material_id", e.target.value)}>
                  <option value="">Material…</option>
                  {opciones.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.nombre} ({m.unidad}){prov && !delProveedor.has(m.id) ? " · no figura en este proveedor" : ""}
                    </option>
                  ))}
                </select>
                <input aria-label={`Cantidad de la línea ${i + 1}`} inputMode="decimal" placeholder="Cantidad" value={it.cantidad} onChange={(e) => cambiar(i, "cantidad", e.target.value)} />
                <input aria-label={`Precio unitario de la línea ${i + 1}`} inputMode="decimal" placeholder="Precio unit. (Bs)" value={it.precio_unitario} onChange={(e) => cambiar(i, "precio_unitario", e.target.value)} />
                <button type="button" className="button" onClick={() => setItems(items.length > 1 ? items.filter((_, j) => j !== i) : [linea()])} aria-label={`Quitar línea ${i + 1}`}>Quitar</button>
              </div>
            ))}
            <button type="button" className="button" onClick={() => setItems([...items, linea()])}>Agregar material</button>
          </fieldset>
          <p className="mapache-total" aria-live="polite">Total de la compra: <strong>{bs(total)}</strong></p>
          <Mensajes error={error || errorCarga} />
          <div className="action-row">
            <button type="button" className="button" onClick={onCerrar}>Cancelar</button>
            <button className="button primary" disabled={ocupado}>{ocupado ? "Registrando…" : "Confirmar compra"}</button>
          </div>
        </form>
      )}
    </Modal>
  );
}

function ListadoCompras({ detalle = false }) {
  const { datos: compras, error, recargar } = useCarga(() => repo.listarCompras(), []);
  const [prefill] = useState(leerPrefill);
  const [modal, setModal] = useState(prefill ? { tipo: "registrar" } : null);
  const [mensaje, setMensaje] = useState("");
  const lineas = (compras ?? []).flatMap((c) => c.items.map((i) => ({ ...i, compra: c })));
  return (
    <>
      <div className="action-row mapache-toolbar">
        <button className="button primary" onClick={() => { setMensaje(""); setModal({ tipo: "registrar" }); }}>Registrar compra</button>
      </div>
      <Mensajes mensaje={mensaje} error={error} />
      {!compras && !error && <p role="status">Cargando compras…</p>}
      {compras && !detalle && (
        <Tabla
          filas={compras}
          vacio="Aún no hay compras registradas."
          columnas={[
            { titulo: "Comprobante", valor: (c) => c.comprobante },
            { titulo: "Fecha", valor: (c) => fecha(c.fecha) },
            { titulo: "Proveedor", valor: (c) => c.proveedor },
            { titulo: "Sucursal", valor: (c) => c.sucursal },
            { titulo: "Usuario", valor: (c) => c.usuario ?? "—" },
            { titulo: "Total", valor: (c) => bs(c.total) },
            { titulo: "Estado", valor: (c) => <Estado valor={c.estado} /> },
            { titulo: "Acciones", valor: (c) => <button className="button" onClick={() => setModal({ tipo: "comprobante", compra: c })}>Ver comprobante</button> },
          ]}
        />
      )}
      {compras && detalle && (
        <Tabla
          filas={lineas}
          vacio="Aún no hay detalle de compras."
          columnas={[
            { titulo: "Comprobante", valor: (l) => l.compra.comprobante },
            { titulo: "Fecha", valor: (l) => fecha(l.compra.fecha) },
            { titulo: "Sucursal", valor: (l) => l.compra.sucursal },
            { titulo: "Material", valor: (l) => l.material },
            { titulo: "Cantidad", valor: (l) => `${l.cantidad} ${l.unidad ?? ""}` },
            { titulo: "Precio unitario", valor: (l) => bs(l.precio_unitario) },
            { titulo: "Subtotal", valor: (l) => bs(l.subtotal) },
          ]}
        />
      )}
      {modal?.tipo === "registrar" && (
        <RegistrarCompra
          prefill={prefill}
          onCerrar={() => setModal(null)}
          onHecho={(compra, codigo) => {
            recargar();
            setMensaje(`Compra ${codigo} registrada. El stock de la sucursal se actualizó.`);
            setModal(compra ? { tipo: "comprobante", compra } : null);
          }}
        />
      )}
      {modal?.tipo === "comprobante" && <Comprobante compra={modal.compra} onCerrar={() => setModal(null)} />}
    </>
  );
}

export default function Compras() {
  return (
    <Marco titulo="Compras de material" descripcion="Registra compras a proveedores: actualiza el stock de la sucursal y genera el comprobante (UC8).">
      <ListadoCompras />
    </Marco>
  );
}

export function DetalleCompras() {
  return (
    <Marco titulo="Detalle de compras" descripcion="Cada material comprado, con su cantidad, precio y subtotal.">
      <ListadoCompras detalle />
    </Marco>
  );
}
