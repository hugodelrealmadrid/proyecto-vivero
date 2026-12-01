import { useCallback, useEffect, useState } from "react";
import Modal from "../../components/Modal.jsx";
import EmptyTable from "../../components/EmptyTable.jsx";
import { useAuth } from "../../auth/AuthContext.jsx";
import { repo } from "./repo.js";
import { ROLES_NOMBRE, validarSucursal } from "./rules.js";

const fecha = (iso) => (iso ? new Date(iso).toLocaleDateString("es-BO") : "—");
const VACIO = { nombre: "", direccion: "", telefono: "" };

/* UC1 registrar y UC2 editar comparten el formulario (UC2: "reutiliza el formulario de UC1 precargado"). */
function FormularioSucursal({ inicial, titulo, onGuardar, onCerrar }) {
  const [datos, setDatos] = useState(inicial ?? VACIO);
  const [errores, setErrores] = useState({});
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const cambiar = (campo) => (e) => setDatos({ ...datos, [campo]: e.target.value });
  async function enviar(e) {
    e.preventDefault();
    setError("");
    const v = validarSucursal(datos);
    setErrores(v);
    if (Object.keys(v).length) return; // 4b / 4c: señala los campos y no guarda
    setOcupado(true);
    try {
      await onGuardar(datos);
    } catch (err) {
      setError(err.message); // 4a: nombre repetido, etc.
      if (err.campo) setErrores({ [err.campo]: err.message });
    } finally {
      setOcupado(false);
    }
  }
  const campo = (name, label, extra = {}) => (
    <label className="form-field">
      {label}
      <input value={datos[name]} onChange={cambiar(name)} aria-invalid={!!errores[name]} {...extra} />
      {errores[name] && <span className="field-error" role="alert">{errores[name]}</span>}
    </label>
  );
  return (
    <Modal title={titulo} onClose={onCerrar}>
      <form onSubmit={enviar} noValidate>
        {campo("nombre", "Nombre de la sucursal", { maxLength: 100, autoFocus: true })}
        {campo("direccion", "Dirección", { maxLength: 200 })}
        {campo("telefono", "Teléfono", { maxLength: 20, inputMode: "tel" })}
        {error && !Object.keys(errores).length && <p className="form-message error" role="alert">{error}</p>}
        <div className="action-row">
          <button type="button" className="button" onClick={onCerrar}>Cancelar</button>
          <button className="button primary" disabled={ocupado}>{ocupado ? "Guardando…" : "Guardar"}</button>
        </div>
      </form>
    </Modal>
  );
}

/* UC3: dar de baja con confirmación explícita del personal y del stock. */
function BajaSucursal({ sucursal, actor, onHecho, onCerrar }) {
  const [resumen, setResumen] = useState(null);
  const [confirmaPersonal, setCP] = useState(false);
  const [confirmaStock, setCS] = useState(false);
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => {
    repo.resumenBaja(sucursal.id).then(setResumen).catch((e) => setError(e.message));
  }, [sucursal.id]);
  async function confirmar() {
    setError("");
    setOcupado(true);
    try {
      await repo.darDeBaja(sucursal.id, { confirmaPersonal, confirmaStock }, actor);
      onHecho(`Sucursal ${sucursal.codigo} dada de baja. Se conserva su historial.`);
    } catch (e) {
      setError(e.message);
    } finally {
      setOcupado(false);
    }
  }
  return (
    <Modal title={`Dar de baja ${sucursal.codigo}`} onClose={onCerrar}>
      <p>
        <strong>{sucursal.nombre}</strong> quedará inactiva y <strong>no podrá recibir nuevas operaciones</strong>.
        Su historial de ventas, personal e inventario se conserva.
      </p>
      {!resumen && !error && <p role="status">Revisando personal y stock…</p>}
      {resumen && (
        <>
          {resumen.empleados.length > 0 && (
            <div className="notice-box">
              <p><strong>Personal asignado ({resumen.empleados.length}):</strong> {resumen.empleados.map((e) => e.nombre).join(", ")}.</p>
              <p>Puedes reasignarlo antes con «Asignar personal», o confirmar que quede sin sucursal.</p>
              <label className="check-row">
                <input type="checkbox" checked={confirmaPersonal} onChange={(e) => setCP(e.target.checked)} />
                Confirmo que el personal quede sin sucursal asignada
              </label>
            </div>
          )}
          {resumen.stock.length > 0 && (
            <div className="notice-box">
              <p><strong>Stock de materiales:</strong> {resumen.stock.map((x) => `${x.material} (${x.cantidad})`).join(", ")}.</p>
              <label className="check-row">
                <input type="checkbox" checked={confirmaStock} onChange={(e) => setCS(e.target.checked)} />
                Confirmo que este stock se da de baja como pérdida
              </label>
            </div>
          )}
        </>
      )}
      {error && <p className="form-message error" role="alert">{error}</p>}
      <div className="action-row">
        <button className="button" onClick={onCerrar}>Cancelar</button>
        <button className="button primary" onClick={confirmar} disabled={!resumen || ocupado}>
          {ocupado ? "Procesando…" : "Confirmar baja"}
        </button>
      </div>
    </Modal>
  );
}

/* UC4: asignar personal. Permisos automáticos según el rol; reasignar solo con confirmación. */
function AsignarPersonal({ sucursal, sucursales, actor, onHecho, onCerrar }) {
  const [lista, setLista] = useState(null);
  const [actuales, setActuales] = useState([]);
  const [elegido, setElegido] = useState("");
  const [pregunta, setPregunta] = useState("");
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => {
    Promise.all([repo.personalDisponible(), repo.listarEmpleados(sucursal.id)])
      .then(([d, a]) => { setLista(d); setActuales(a); })
      .catch((e) => setError(e.message));
  }, [sucursal.id]);
  const nombreSucursal = (id) => sucursales.find((s) => s.id === id)?.nombre;
  async function asignar(reasignar = false) {
    setError("");
    setOcupado(true);
    try {
      const emp = await repo.asignarPersonal(sucursal.id, Number(elegido), { reasignar }, actor);
      onHecho(`${emp.nombre} fue asignado a ${sucursal.nombre} con los permisos de ${ROLES_NOMBRE[emp.rol]}.`);
    } catch (e) {
      if (e.campo === "reasignar" || /¿Reasignarlo\?/.test(e.message)) setPregunta(e.message);
      else setError(e.message);
    } finally {
      setOcupado(false);
    }
  }
  return (
    <Modal title={`Asignar personal a ${sucursal.nombre}`} onClose={onCerrar}>
      {actuales.length > 0 && <p className="field-hint">Personal actual: {actuales.map((e) => `${e.nombre} (${ROLES_NOMBRE[e.rol]})`).join(", ")}.</p>}
      {!lista && !error && <p role="status">Cargando personal disponible…</p>}
      {lista && lista.length === 0 && <p>No hay personal disponible (sin sucursal o marcado para reasignar).</p>}
      {lista && lista.length > 0 && (
        <label className="form-field">
          Empleado disponible
          <select value={elegido} onChange={(e) => { setElegido(e.target.value); setPregunta(""); }}>
            <option value="">Selecciona un empleado…</option>
            {lista.map((e) => (
              <option key={e.id} value={e.id} disabled={e.sucursal_id === sucursal.id}>
                {e.nombre} — {ROLES_NOMBRE[e.rol]}{e.sucursal_id ? ` (actual: ${nombreSucursal(e.sucursal_id)})` : " (sin sucursal)"}
              </option>
            ))}
          </select>
        </label>
      )}
      {pregunta && (
        <div className="notice-box" role="alert">
          <p>{pregunta}</p>
          <div className="action-row">
            <button className="button" onClick={() => setPregunta("")}>Cancelar</button>
            <button className="button primary" onClick={() => asignar(true)} disabled={ocupado}>Sí, reasignar</button>
          </div>
        </div>
      )}
      {error && <p className="form-message error" role="alert">{error}</p>}
      {!pregunta && (
        <div className="action-row">
          <button className="button" onClick={onCerrar}>Cancelar</button>
          <button className="button primary" onClick={() => asignar(false)} disabled={!elegido || ocupado}>Asignar</button>
        </div>
      )}
    </Modal>
  );
}

export default function Sucursales({ entity }) {
  const { user } = useAuth();
  const actor = user?.name || user?.email || "Administrador";
  const [sucursales, setSucursales] = useState(null);
  const [error, setError] = useState("");
  const [mensaje, setMensaje] = useState("");
  const [filtro, setFiltro] = useState("todas");
  const [modal, setModal] = useState(null); // { tipo, sucursal }
  const cargar = useCallback(() => {
    repo.listarSucursales().then(setSucursales).catch((e) => setError(e.message));
  }, []);
  useEffect(cargar, [cargar]);
  const hecho = (texto) => { setModal(null); setMensaje(texto); cargar(); };
  const visibles = (sucursales ?? []).filter((s) => filtro === "todas" || s.estado.toLowerCase() === filtro);
  return (
    <section className="section-panel">
      <div className="panel-heading">
        <div>
          <h2>Gestión de sucursales</h2>
          <p>Registra, edita, da de baja y asigna personal a cada sucursal.</p>
        </div>
        <div className="action-row">
          <select aria-label="Filtrar por estado" value={filtro} onChange={(e) => setFiltro(e.target.value)} className="inline-select">
            <option value="todas">Todas</option>
            <option value="activa">Activas</option>
            <option value="inactiva">Inactivas</option>
          </select>
          <button className="button primary" onClick={() => { setMensaje(""); setModal({ tipo: "registrar" }); }}>
            Registrar sucursal
          </button>
        </div>
      </div>
      {repo.modo === "local" && (
        <p className="form-message">Modo de prueba: los datos se guardan solo en este navegador. Para usar Supabase define VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY (ver README).</p>
      )}
      {mensaje && <p className="form-message success" role="status">{mensaje}</p>}
      {error && <p className="form-message error" role="alert">{error}</p>}
      {!sucursales && !error && <p role="status">Cargando sucursales…</p>}
      {sucursales && visibles.length === 0 && <EmptyTable fields={entity.fields} />}
      {visibles.length > 0 && (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                {["Código", "Nombre", "Dirección", "Teléfono", "Estado", "Creada por", "Creada en", "Baja en", "Acciones"].map((h) => (
                  <th key={h} scope="col">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visibles.map((s) => (
                <tr key={s.id}>
                  <td>{s.codigo}</td>
                  <td>{s.nombre}</td>
                  <td>{s.direccion}</td>
                  <td>{s.telefono}</td>
                  <td><span className={`status-badge ${s.estado === "Activa" ? "ok" : "off"}`}>{s.estado}</span></td>
                  <td>{s.creada_por}</td>
                  <td>{fecha(s.creada_en)}</td>
                  <td>{fecha(s.baja_en)}</td>
                  <td>
                    {s.estado === "Activa" ? (
                      <div className="action-row">
                        <button className="button" onClick={() => { setMensaje(""); setModal({ tipo: "editar", sucursal: s }); }}>Editar</button>
                        <button className="button" onClick={() => { setMensaje(""); setModal({ tipo: "asignar", sucursal: s }); }}>Asignar personal</button>
                        <button className="button" onClick={() => { setMensaje(""); setModal({ tipo: "baja", sucursal: s }); }}>Dar de baja</button>
                      </div>
                    ) : (
                      <span className="field-hint">Sin operaciones</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {modal?.tipo === "registrar" && (
        <FormularioSucursal
          titulo="Registrar sucursal"
          onCerrar={() => setModal(null)}
          onGuardar={async (d) => {
            const s = await repo.registrarSucursal(d, actor);
            hecho(`Sucursal ${s.codigo} «${s.nombre}» registrada y agregada al listado.`);
          }}
        />
      )}
      {modal?.tipo === "editar" && (
        <FormularioSucursal
          titulo={`Editar ${modal.sucursal.codigo}`}
          inicial={{ nombre: modal.sucursal.nombre, direccion: modal.sucursal.direccion, telefono: modal.sucursal.telefono }}
          onCerrar={() => setModal(null)}
          onGuardar={async (d) => {
            await repo.editarSucursal(modal.sucursal.id, d, actor);
            hecho(`Datos de ${modal.sucursal.codigo} actualizados.`);
          }}
        />
      )}
      {modal?.tipo === "baja" && <BajaSucursal sucursal={modal.sucursal} actor={actor} onHecho={hecho} onCerrar={() => setModal(null)} />}
      {modal?.tipo === "asignar" && <AsignarPersonal sucursal={modal.sucursal} sucursales={sucursales} actor={actor} onHecho={hecho} onCerrar={() => setModal(null)} />}
    </section>
  );
}
