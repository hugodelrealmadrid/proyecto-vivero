/* Módulo 2 · Proveedores (Grupo Mapache)
 * UC6 Registrar proveedor · UC7 Editar datos de proveedor · UC10 Dar de baja proveedor. */
import { useState } from "react";
import Modal from "../../components/Modal.jsx";
import { repo } from "../mapache/repo.js";
import { Campo, Estado, Marco, Mensajes, Tabla, useCarga } from "../mapache/Marco.jsx";
import { fecha, validarProveedor } from "../mapache/rules.js";

function FormularioProveedor({ titulo, inicial, materiales, onGuardar, onCerrar }) {
  const [datos, setDatos] = useState(inicial ?? { nombre: "", contacto: "", materiales: [] });
  const [tocado, setTocado] = useState({});
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const errores = validarProveedor(datos);
  const ver = (c) => (tocado[c] ? errores[c] : undefined);
  const activos = materiales.filter((m) => m.estado === "ACTIVO");
  const alternar = (id) => {
    const set = new Set(datos.materiales);
    set.has(id) ? set.delete(id) : set.add(id);
    setDatos({ ...datos, materiales: [...set] });
    setTocado({ ...tocado, materiales: true });
  };
  async function enviar(e) {
    e.preventDefault();
    setTocado({ nombre: true, contacto: true, materiales: true });
    if (Object.keys(errores).length) return; // 4a: faltan datos obligatorios
    setError("");
    setOcupado(true);
    try {
      await onGuardar(datos);
    } catch (err) {
      setError(err.message);
    } finally {
      setOcupado(false);
    }
  }
  return (
    <Modal title={titulo} onClose={onCerrar}>
      <form onSubmit={enviar} noValidate>
        <Campo etiqueta="Nombre o empresa" error={ver("nombre")}>
          <input value={datos.nombre} maxLength={150} autoFocus onChange={(e) => { setDatos({ ...datos, nombre: e.target.value }); setTocado({ ...tocado, nombre: true }); }} />
        </Campo>
        <Campo etiqueta="Contacto (teléfono, correo o persona)" error={ver("contacto")}>
          <input value={datos.contacto} maxLength={200} onChange={(e) => { setDatos({ ...datos, contacto: e.target.value }); setTocado({ ...tocado, contacto: true }); }} />
        </Campo>
        <fieldset className="mapache-checks">
          <legend>Materiales que provee</legend>
          {activos.length === 0 && <p className="field-hint">No hay materiales en el catálogo. Regístralos en «Materiales».</p>}
          {activos.map((m) => (
            <label key={m.id} className="check-row">
              <input type="checkbox" checked={datos.materiales.includes(m.id)} onChange={() => alternar(m.id)} />
              {m.nombre} <span className="field-hint">({m.tipo})</span>
            </label>
          ))}
          {ver("materiales") && <span className="field-error" role="alert">{ver("materiales")}</span>}
        </fieldset>
        <p className="field-hint">El proveedor queda visible para todas las sucursales.</p>
        {error && <p className="form-message error" role="alert">{error}</p>}
        <div className="action-row">
          <button type="button" className="button" onClick={onCerrar}>Cancelar</button>
          <button className="button primary" disabled={ocupado}>{ocupado ? "Guardando…" : "Guardar"}</button>
        </div>
      </form>
    </Modal>
  );
}

function BajaProveedor({ proveedor, onHecho, onCerrar }) {
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  async function confirmar() {
    setOcupado(true);
    setError("");
    try {
      await repo.darDeBajaProveedor(proveedor.id);
      onHecho(`${proveedor.nombre} quedó inactivo. Su historial de compras se conserva.`);
    } catch (e) {
      setError(e.message); // 2a: compra pendiente de recepción
    } finally {
      setOcupado(false);
    }
  }
  return (
    <Modal title="Dar de baja proveedor" onClose={onCerrar}>
      <p>¿Dejar de trabajar con <strong>{proveedor.nombre}</strong>? Quedará inactivo y no se le podrán registrar nuevas compras. Su historial de compras se conserva.</p>
      <Mensajes error={error} />
      <div className="action-row">
        <button className="button" onClick={onCerrar}>Cancelar</button>
        <button className="button primary" onClick={confirmar} disabled={ocupado}>{ocupado ? "Procesando…" : "Confirmar baja"}</button>
      </div>
    </Modal>
  );
}

function ListadoProveedores() {
  const { datos, error, recargar } = useCarga(() => Promise.all([repo.listarProveedores(), repo.listarMateriales()]), []);
  const [modal, setModal] = useState(null);
  const [mensaje, setMensaje] = useState("");
  const [filtro, setFiltro] = useState("ACTIVO");
  const [proveedores, materiales] = datos ?? [null, []];
  const abrir = (tipo, proveedor) => { setMensaje(""); setModal({ tipo, proveedor }); };
  const hecho = (t) => { setModal(null); setMensaje(t); recargar(); };
  const visibles = (proveedores ?? []).filter((p) => filtro === "todos" || p.estado === filtro);
  return (
    <>
      <div className="action-row mapache-toolbar">
        <select className="inline-select" aria-label="Filtrar por estado" value={filtro} onChange={(e) => setFiltro(e.target.value)}>
          <option value="ACTIVO">Activos</option>
          <option value="INACTIVO">Inactivos</option>
          <option value="todos">Todos</option>
        </select>
        <button className="button primary" onClick={() => abrir("registrar")}>Registrar proveedor</button>
      </div>
      <Mensajes mensaje={mensaje} error={error} />
      {!proveedores && !error && <p role="status">Cargando proveedores…</p>}
      {proveedores && (
        <Tabla
          filas={visibles}
          vacio="No hay proveedores en este estado."
          columnas={[
            { titulo: "Nombre", valor: (p) => p.nombre },
            { titulo: "Tipo de material", valor: (p) => [...new Set(p.materiales.map((m) => m.tipo))].join(", ") || "—" },
            { titulo: "Materiales", valor: (p) => p.materiales.map((m) => m.nombre).join(", ") || "—" },
            { titulo: "Contacto", valor: (p) => p.contacto },
            { titulo: "Estado", valor: (p) => <Estado valor={p.estado} /> },
            { titulo: "Registrado por", valor: (p) => p.registrado_por_nombre ?? "—" },
            { titulo: "Registro", valor: (p) => fecha(p.fecha_registro) },
            { titulo: "Baja", valor: (p) => fecha(p.fecha_baja) },
            {
              titulo: "Acciones",
              valor: (p) =>
                p.estado === "ACTIVO" ? (
                  <div className="action-row">
                    <button className="button" onClick={() => abrir("editar", p)}>Editar</button>
                    <button className="button" onClick={() => abrir("baja", p)}>Dar de baja</button>
                  </div>
                ) : (
                  <span className="field-hint">Sin operaciones</span>
                ),
            },
          ]}
        />
      )}
      {modal?.tipo === "registrar" && (
        <FormularioProveedor
          titulo="Registrar proveedor"
          materiales={materiales}
          onCerrar={() => setModal(null)}
          onGuardar={async (d) => {
            const p = await repo.registrarProveedor(d);
            hecho(`Proveedor «${p.nombre}» registrado y disponible para todas las sucursales.`);
          }}
        />
      )}
      {modal?.tipo === "editar" && (
        <FormularioProveedor
          titulo={`Editar ${modal.proveedor.nombre}`}
          materiales={materiales}
          inicial={{ nombre: modal.proveedor.nombre, contacto: modal.proveedor.contacto, materiales: modal.proveedor.materiales.map((m) => m.id) }}
          onCerrar={() => setModal(null)}
          onGuardar={async (d) => {
            await repo.editarProveedor(modal.proveedor.id, d);
            hecho("Datos del proveedor actualizados. Se usarán en la siguiente compra.");
          }}
        />
      )}
      {modal?.tipo === "baja" && <BajaProveedor proveedor={modal.proveedor} onHecho={hecho} onCerrar={() => setModal(null)} />}
    </>
  );
}

export default function Proveedores() {
  return (
    <Marco titulo="Proveedores" descripcion="Catálogo compartido por todas las sucursales: registrar, editar y dar de baja (UC6, UC7, UC10).">
      <ListadoProveedores />
    </Marco>
  );
}
