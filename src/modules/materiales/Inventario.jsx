/* Módulo 2 · Materiales, stock y alertas (Grupo Mapache)
 * Catálogo de materiales · UC9 Consultar stock · UC12 Configurar umbral mínimo
 * Movimientos de material · UC11 Notificar bajo stock. */
import { useRef, useState } from "react";
import Modal from "../../components/Modal.jsx";
import { repo } from "../mapache/repo.js";
import { Campo, Estado, Marco, Mensajes, Tabla, useCarga } from "../mapache/Marco.jsx";
import { fecha, fechaHora, bs, validarMaterial, validarTraslado, validarUmbral } from "../mapache/rules.js";
import { PREFILL } from "./Compras.jsx";

const iniciarCompra = (sucursal_id, material_id) => {
  sessionStorage.setItem(PREFILL, JSON.stringify({ sucursal_id, material_id }));
  window.location.hash = "compras/compra";
};

/* ------------------------------------------------------------------ catálogo de materiales */
function RegistrarMaterial({ onHecho, onCerrar }) {
  const [datos, setDatos] = useState({ nombre: "", tipo: "", unidad: "", descripcion: "", costo: "" });
  const [tocado, setTocado] = useState({});
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const errores = validarMaterial(datos);
  const campo = (k, etiqueta, extra = {}) => (
    <Campo etiqueta={etiqueta} error={tocado[k] ? errores[k] : undefined}>
      <input value={datos[k]} onChange={(e) => { setDatos({ ...datos, [k]: e.target.value }); setTocado({ ...tocado, [k]: true }); }} {...extra} />
    </Campo>
  );
  async function enviar(e) {
    e.preventDefault();
    setTocado({ nombre: true, tipo: true, unidad: true, costo: true });
    if (Object.keys(errores).length) return;
    setOcupado(true);
    setError("");
    try {
      await repo.registrarMaterial(datos);
      onHecho(`Material «${datos.nombre.trim()}» agregado al catálogo.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setOcupado(false);
    }
  }
  return (
    <Modal title="Registrar material" onClose={onCerrar}>
      <form onSubmit={enviar} noValidate>
        {campo("nombre", "Nombre", { maxLength: 150, autoFocus: true })}
        {campo("tipo", "Tipo de material", { maxLength: 80, placeholder: "Sustrato, Maceta, Fitosanitario…", list: "mapache-tipos" })}
        <datalist id="mapache-tipos">
          {["Sustrato", "Abono", "Maceta", "Fitosanitario", "Herramienta", "Semilla", "Riego", "Decoración"].map((t) => <option key={t} value={t} />)}
        </datalist>
        {campo("unidad", "Unidad de medida", { maxLength: 30, placeholder: "unidad, bolsa, litro, kg…" })}
        {campo("costo", "Costo referencial (Bs)", { inputMode: "decimal" })}
        {campo("descripcion", "Descripción (opcional)", { maxLength: 300 })}
        <Mensajes error={error} />
        <div className="action-row">
          <button type="button" className="button" onClick={onCerrar}>Cancelar</button>
          <button className="button primary" disabled={ocupado}>{ocupado ? "Guardando…" : "Guardar"}</button>
        </div>
      </form>
    </Modal>
  );
}

function ListadoMateriales() {
  const { datos, error, recargar } = useCarga(() => repo.listarMateriales(), []);
  const [modal, setModal] = useState(false);
  const [mensaje, setMensaje] = useState("");
  return (
    <>
      <div className="action-row mapache-toolbar">
        <button className="button primary" onClick={() => { setMensaje(""); setModal(true); }}>Registrar material</button>
      </div>
      <Mensajes mensaje={mensaje} error={error} />
      {!datos && !error && <p role="status">Cargando materiales…</p>}
      {datos && (
        <Tabla
          filas={datos}
          vacio="El catálogo de materiales está vacío."
          columnas={[
            { titulo: "Nombre", valor: (m) => m.nombre },
            { titulo: "Tipo", valor: (m) => m.tipo },
            { titulo: "Unidad de medida", valor: (m) => m.unidad },
            { titulo: "Costo referencial", valor: (m) => bs(m.costo) },
            { titulo: "Estado", valor: (m) => <Estado valor={m.estado} /> },
          ]}
        />
      )}
      {modal && <RegistrarMaterial onCerrar={() => setModal(false)} onHecho={(t) => { setModal(false); setMensaje(t); recargar(); }} />}
    </>
  );
}

export function Materiales() {
  return (
    <Marco titulo="Materiales" descripcion="Catálogo de insumos que se compran a proveedores y se controlan por sucursal.">
      <ListadoMateriales />
    </Marco>
  );
}

/* ------------------------------------------------------------------ UC12 umbral mínimo */
function ConfigurarUmbral({ fila, sucursales, materiales, onHecho, onCerrar }) {
  const [sucursal, setSucursal] = useState(fila ? String(fila.sucursal_id) : "");
  const [material, setMaterial] = useState(fila ? String(fila.material_id) : "");
  const [valor, setValor] = useState(fila ? String(fila.umbral) : "");
  const [tocado, setTocado] = useState(false);
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const errorValor = validarUmbral(valor);
  async function enviar(e) {
    e.preventDefault();
    setTocado(true);
    if (!sucursal || !material) return setError("Selecciona la sucursal y el material.");
    if (errorValor) return; // 4a: negativo o no numérico
    setOcupado(true);
    setError("");
    try {
      await repo.configurarUmbral(sucursal, material, valor);
      onHecho("Umbral mínimo configurado. Las alertas ya generadas no cambian.");
    } catch (err) {
      setError(err.message);
    } finally {
      setOcupado(false);
    }
  }
  return (
    <Modal title="Definir umbral mínimo" onClose={onCerrar}>
      <form onSubmit={enviar} noValidate>
        <Campo etiqueta="Sucursal">
          <select value={sucursal} disabled={!!fila} onChange={(e) => setSucursal(e.target.value)}>
            <option value="">Selecciona…</option>
            {sucursales.filter((s) => s.estado === "ACTIVA").map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}
          </select>
        </Campo>
        <Campo etiqueta="Material">
          <select value={material} disabled={!!fila} onChange={(e) => setMaterial(e.target.value)}>
            <option value="">Selecciona…</option>
            {materiales.filter((m) => m.estado === "ACTIVO").map((m) => <option key={m.id} value={m.id}>{m.nombre}</option>)}
          </select>
        </Campo>
        <Campo etiqueta="Cantidad mínima" error={tocado ? errorValor : undefined} ayuda="Cuando lo disponible baje de este número se generará una alerta.">
          <input inputMode="decimal" autoFocus value={valor} onChange={(e) => { setValor(e.target.value); setTocado(true); }} />
        </Campo>
        <Mensajes error={error} />
        <div className="action-row">
          <button type="button" className="button" onClick={onCerrar}>Cancelar</button>
          <button className="button primary" disabled={ocupado}>{ocupado ? "Guardando…" : "Guardar umbral"}</button>
        </div>
      </form>
    </Modal>
  );
}

/* ------------------------------------------------------------------ UC13 traslado de stock */
function TrasladarStock({ fila, stock, onHecho, onCerrar }) {
  const destinos = stock.filter((x) => x.material_id === fila.material_id && x.sucursal_id !== fila.sucursal_id && x.sucursal_estado === "ACTIVA");
  const clave = useRef(globalThis.crypto.randomUUID());
  const [destino, setDestino] = useState(destinos[0]?.stock_id ?? "");
  const [cantidad, setCantidad] = useState("");
  const [motivo, setMotivo] = useState("");
  const [tocado, setTocado] = useState(false);
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const errores = validarTraslado({ cantidad, motivo });
  async function enviar(e) {
    e.preventDefault();
    setTocado(true);
    setError("");
    if (!destino) return setError("Elige la sucursal de destino.");
    if (Object.keys(errores).length) return;
    setOcupado(true);
    try {
      await repo.trasladarStock(fila.stock_id, destino, cantidad, motivo, clave.current);
      const d = destinos.find((x) => String(x.stock_id) === String(destino));
      onHecho(`Se trasladaron ${cantidad} ${fila.unidad} de ${fila.material} desde ${fila.sucursal} hacia ${d?.sucursal}.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setOcupado(false);
    }
  }
  return (
    <Modal title="Trasladar stock" onClose={onCerrar}>
      <form onSubmit={enviar} noValidate>
        <p><strong>{fila.material}</strong> · origen: {fila.sucursal} · disponible: {fila.disponible} {fila.unidad}</p>
        {destinos.length === 0 ? (
          <p className="form-message error" role="alert">
            Ninguna otra sucursal activa tiene este material en stock. Registra primero una compra en la sucursal de destino.
          </p>
        ) : (
          <>
            <Campo etiqueta="Sucursal de destino">
              <select value={destino} onChange={(e) => setDestino(e.target.value)}>
                {destinos.map((x) => <option key={x.stock_id} value={x.stock_id}>{x.sucursal}</option>)}
              </select>
            </Campo>
            <Campo etiqueta="Cantidad" error={tocado ? errores.cantidad : undefined} ayuda="Hasta 3 decimales.">
              <input inputMode="decimal" autoFocus value={cantidad} onChange={(e) => setCantidad(e.target.value)} />
            </Campo>
            <Campo etiqueta="Motivo" error={tocado ? errores.motivo : undefined}>
              <input value={motivo} onChange={(e) => setMotivo(e.target.value)} />
            </Campo>
          </>
        )}
        <Mensajes error={error} />
        <div className="action-row">
          <button type="button" className="button" onClick={onCerrar}>Cancelar</button>
          <button className="button primary" disabled={ocupado || destinos.length === 0}>{ocupado ? "Trasladando…" : "Confirmar traslado"}</button>
        </div>
      </form>
    </Modal>
  );
}

/* ------------------------------------------------------------------ UC9 stock */
function ConsultaStock() {
  const { datos, error, recargar } = useCarga(() => Promise.all([repo.listarStock(), repo.listarSucursales(), repo.listarMateriales()]), []);
  const [sucursal, setSucursal] = useState("todas");
  const [modal, setModal] = useState(null);
  const [mensaje, setMensaje] = useState("");
  const [stock, sucursales, materiales] = datos ?? [null, [], []];
  const filas = (stock ?? [])
    .filter((s) => sucursal === "todas" || String(s.sucursal_id) === sucursal)
    .map((s) => ({ ...s, _clase: s.bajo ? "mapache-bajo" : undefined }));
  return (
    <>
      <div className="action-row mapache-toolbar">
        <select className="inline-select" aria-label="Sucursal" value={sucursal} onChange={(e) => setSucursal(e.target.value)}>
          <option value="todas">Todas las sucursales</option>
          {sucursales.map((s) => <option key={s.id} value={s.id}>{s.nombre}{s.estado !== "ACTIVA" ? " (inactiva)" : ""}</option>)}
        </select>
        <button className="button" onClick={() => { setMensaje(""); setModal({}); }}>Definir umbral mínimo</button>
        <button className="button primary" onClick={() => iniciarCompra(sucursal === "todas" ? null : Number(sucursal), null)}>Registrar compra</button>
      </div>
      <Mensajes mensaje={mensaje} error={error} />
      {!stock && !error && <p role="status">Cargando stock…</p>}
      {stock && filas.length === 0 && (
        <div className="notice-box">
          <p>No hay materiales registrados {sucursal === "todas" ? "" : "en esta sucursal "}todavía. <a href="#compras/compra">Registra una compra</a> para empezar.</p>
        </div>
      )}
      {filas.length > 0 && (
        <Tabla
          clave="stock_id"
          filas={filas}
          vacio=""
          columnas={[
            { titulo: "Sucursal", valor: (s) => s.sucursal },
            { titulo: "Material", valor: (s) => s.material },
            { titulo: "Tipo", valor: (s) => s.tipo ?? "—" },
            { titulo: "Cantidad", valor: (s) => s.cantidad },
            { titulo: "Reservada", valor: (s) => s.reservada },
            { titulo: "Disponible", valor: (s) => <strong>{s.disponible} {s.unidad}</strong> },
            { titulo: "Umbral mínimo", valor: (s) => s.umbral },
            { titulo: "Estado", valor: (s) => (s.bajo ? <span className="status-badge off">Bajo stock</span> : <span className="status-badge ok">Suficiente</span>) },
            {
              titulo: "Acciones",
              valor: (s) =>
                s.sucursal_estado === "ACTIVA" ? (
                  <div className="action-row">
                    <button className="button" onClick={() => { setMensaje(""); setModal({ fila: s }); }}>Umbral</button>
                    {s.cantidad > 0 && <button className="button" onClick={() => { setMensaje(""); setModal({ traslado: s }); }}>Trasladar</button>}
                    {s.bajo && <button className="button" onClick={() => iniciarCompra(s.sucursal_id, s.material_id)}>Reponer</button>}
                  </div>
                ) : (
                  <span className="field-hint">Sucursal inactiva</span>
                ),
            },
          ]}
        />
      )}
      {modal?.traslado && (
        <TrasladarStock
          fila={modal.traslado}
          stock={stock ?? []}
          onCerrar={() => setModal(null)}
          onHecho={(t) => { setModal(null); setMensaje(t); recargar(); }}
        />
      )}
      {modal && !modal.traslado && (
        <ConfigurarUmbral
          fila={modal.fila}
          sucursales={sucursales}
          materiales={materiales}
          onCerrar={() => setModal(null)}
          onHecho={(t) => { setModal(null); setMensaje(t); recargar(); }}
        />
      )}
    </>
  );
}

export function Stock() {
  return (
    <Marco titulo="Stock de materiales" descripcion="Cantidades disponibles por sucursal y umbral mínimo de cada material (UC9, UC12).">
      <ConsultaStock />
    </Marco>
  );
}

/* ------------------------------------------------------------------ movimientos */
function ListadoMovimientos() {
  const { datos, error } = useCarga(() => repo.listarMovimientos(), []);
  return (
    <>
      <Mensajes error={error} />
      {!datos && !error && <p role="status">Cargando movimientos…</p>}
      {datos && (
        <Tabla
          filas={datos}
          vacio="Sin movimientos de material."
          columnas={[
            { titulo: "Fecha", valor: (m) => fechaHora(m.fecha) },
            { titulo: "Sucursal", valor: (m) => m.sucursal },
            { titulo: "Material", valor: (m) => m.material },
            { titulo: "Tipo", valor: (m) => m.tipo },
            { titulo: "Cantidad", valor: (m) => `${m.cantidad > 0 ? "+" : ""}${m.cantidad} ${m.unidad}` },
            { titulo: "Origen", valor: (m) => m.origen },
            { titulo: "Motivo", valor: (m) => m.referencia ?? "—" },
            { titulo: "Usuario", valor: (m) => m.usuario ?? "—" },
          ]}
        />
      )}
    </>
  );
}

export function Movimientos() {
  return (
    <Marco titulo="Movimientos de material" descripcion="Entradas por compra y salidas o ajustes (por ejemplo, baja por cierre de sucursal). Son inmutables.">
      <ListadoMovimientos />
    </Marco>
  );
}

/* ------------------------------------------------------------------ UC11 alertas */
function ListadoAlertas() {
  const { datos, error, recargar } = useCarga(() => repo.listarAlertas(), []);
  const [mensaje, setMensaje] = useState("");
  const [err, setErr] = useState("");
  const [ver, setVer] = useState("pendientes");
  const filas = (datos ?? []).filter((a) => ver === "todas" || !a.atendida);
  const accion = (fn, texto) => async () => {
    setErr("");
    setMensaje("");
    try {
      const r = await fn();
      setMensaje(typeof texto === "function" ? texto(r) : texto);
      recargar();
    } catch (e) {
      setErr(e.message);
    }
  };
  return (
    <>
      <div className="action-row mapache-toolbar">
        <select className="inline-select" aria-label="Mostrar" value={ver} onChange={(e) => setVer(e.target.value)}>
          <option value="pendientes">Pendientes</option>
          <option value="todas">Todas</option>
        </select>
        <button className="button" onClick={accion(() => repo.verificarStock(), (n) => (n ? `Verificación realizada: ${n} alerta(s) nueva(s).` : "Verificación realizada: sin alertas nuevas."))}>
          Verificar stock ahora
        </button>
      </div>
      <p className="field-hint">
        La verificación es automática una vez al día. Solo se alerta a materiales con umbral mínimo definido (UC12); mientras una alerta siga
        pendiente no se repite.
      </p>
      <Mensajes mensaje={mensaje} error={err || error} />
      {!datos && !error && <p role="status">Cargando alertas…</p>}
      {datos && (
        <Tabla
          filas={filas}
          vacio={ver === "pendientes" ? "No hay alertas pendientes: todo el stock está sobre su umbral." : "Sin alertas."}
          columnas={[
            { titulo: "Fecha", valor: (a) => fechaHora(a.fecha) },
            { titulo: "Sucursal", valor: (a) => a.sucursal },
            { titulo: "Material", valor: (a) => a.material },
            { titulo: "Mensaje", valor: (a) => a.mensaje },
            { titulo: "Disponible hoy", valor: (a) => `${a.disponible} ${a.unidad}` },
            { titulo: "Umbral", valor: (a) => a.umbral },
            { titulo: "Estado", valor: (a) => (a.atendida ? <span className="status-badge ok">Atendida {fecha(a.fecha_atencion)}</span> : <span className="status-badge off">Pendiente</span>) },
            {
              titulo: "Acciones",
              valor: (a) =>
                a.atendida ? (
                  <span className="field-hint">{a.atendida_por ? `Por ${a.atendida_por}` : ""}</span>
                ) : (
                  <div className="action-row">
                    <button className="button primary" onClick={() => iniciarCompra(a.sucursal_id, a.material_id)}>Iniciar compra</button>
                    <button className="button" onClick={accion(() => repo.atenderAlerta(a.id), "Alerta marcada como atendida.")}>Marcar atendida</button>
                  </div>
                ),
            },
          ]}
        />
      )}
    </>
  );
}

export function Alertas() {
  return (
    <Marco titulo="Alertas de stock" descripcion="Avisos automáticos cuando un material baja de su umbral mínimo (UC11).">
      <ListadoAlertas />
    </Marco>
  );
}
