/* Módulo 1 · Gestión de sucursales (Grupo Mapache)
 * UC1 Registrar · UC2 Editar · UC3 Dar de baja · UC4 Asignar personal · UC5 Consultar listado. */
import { useEffect, useState } from "react";
import Modal from "../../components/Modal.jsx";
import { repo } from "../mapache/repo.js";
import { Campo, Estado, Marco, Mensajes, Tabla, useCarga } from "../mapache/Marco.jsx";
import { ROLES_PERMISOS, fecha, nombreRol, validarSucursal } from "../mapache/rules.js";

const VACIO = { nombre: "", direccion: "", telefono: "" };

/* UC1 y UC2 comparten el formulario (UC2 3a: el de UC1 precargado). Validación en tiempo real. */
function FormularioSucursal({ inicial, titulo, onGuardar, onCerrar }) {
  const [datos, setDatos] = useState(inicial ?? VACIO);
  const [tocado, setTocado] = useState({});
  const [errorServidor, setErrorServidor] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const errores = validarSucursal(datos);
  const visibles = Object.fromEntries(Object.entries(errores).filter(([c]) => tocado[c]));
  if (errorServidor?.campo && !visibles[errorServidor.campo]) visibles[errorServidor.campo] = errorServidor.mensaje;

  const cambiar = (campo) => (e) => {
    setDatos({ ...datos, [campo]: e.target.value });
    setTocado({ ...tocado, [campo]: true });
    setErrorServidor(null);
  };
  async function enviar(e) {
    e.preventDefault();
    setTocado({ nombre: true, direccion: true, telefono: true });
    if (Object.keys(errores).length) return; // 4b / 4c: no guarda
    setOcupado(true);
    try {
      await onGuardar(datos);
    } catch (err) {
      setErrorServidor({ campo: err.campo ?? (/nombre/i.test(err.message) ? "nombre" : null), mensaje: err.message });
    } finally {
      setOcupado(false);
    }
  }
  const campo = (name, etiqueta, extra = {}) => (
    <Campo etiqueta={etiqueta} error={visibles[name]}>
      <input value={datos[name]} onChange={cambiar(name)} aria-invalid={!!visibles[name]} {...extra} />
    </Campo>
  );
  return (
    <Modal title={titulo} onClose={onCerrar}>
      <form onSubmit={enviar} noValidate>
        {campo("nombre", "Nombre de la sucursal", { maxLength: 100, autoFocus: true })}
        {campo("direccion", "Dirección", { maxLength: 200 })}
        {campo("telefono", "Teléfono", { maxLength: 20, inputMode: "tel", placeholder: "Ej.: 4401010 o +591 70000000" })}
        {errorServidor && !errorServidor.campo && <p className="form-message error" role="alert">{errorServidor.mensaje}</p>}
        <p className="field-hint">El código (SUC-001…) se asigna automáticamente. El personal se asigna después con «Asignar personal».</p>
        <div className="action-row">
          <button type="button" className="button" onClick={onCerrar}>Cancelar</button>
          <button className="button primary" disabled={ocupado}>{ocupado ? "Guardando…" : "Guardar"}</button>
        </div>
      </form>
    </Modal>
  );
}

/* UC5: detalle de una sucursal (personal y stock). */
function DetalleSucursal({ sucursal, onCerrar }) {
  const { datos, error } = useCarga(
    () => Promise.all([repo.listarPersonal(), repo.listarStock(sucursal.id)]).then(([p, s]) => ({ personal: p.filter((e) => e.sucursal_id === sucursal.id), stock: s })),
    [sucursal.id],
  );
  return (
    <Modal title={`${sucursal.codigo} · ${sucursal.nombre}`} onClose={onCerrar}>
      <p>{sucursal.direccion} · Tel. {sucursal.telefono}</p>
      <p>Estado: <Estado valor={sucursal.estado} /> · Registrada el {fecha(sucursal.fecha_registro)}{sucursal.fecha_baja ? ` · Baja el ${fecha(sucursal.fecha_baja)}` : ""}</p>
      <Mensajes error={error} />
      {!datos && !error && <p role="status">Cargando detalle…</p>}
      {datos && (
        <>
          <h3>Personal asignado ({datos.personal.length})</h3>
          <Tabla
            filas={datos.personal}
            vacio="Sin personal asignado."
            columnas={[
              { titulo: "Nombre", valor: (e) => e.nombre },
              { titulo: "Rol", valor: (e) => nombreRol(e.rol) },
              { titulo: "Puesto", valor: (e) => e.puesto ?? "—" },
              { titulo: "Desde", valor: (e) => fecha(e.desde) },
            ]}
          />
          <h3>Stock de materiales</h3>
          <Tabla
            clave="stock_id"
            filas={datos.stock}
            vacio="Sin materiales registrados."
            columnas={[
              { titulo: "Material", valor: (s) => s.material },
              { titulo: "Disponible", valor: (s) => `${s.disponible} ${s.unidad}` },
              { titulo: "Umbral", valor: (s) => s.umbral },
            ]}
          />
        </>
      )}
      <div className="action-row">
        <button className="button" onClick={onCerrar}>Cerrar</button>
      </div>
    </Modal>
  );
}

/* UC3: baja con confirmación explícita del personal (1a) y del stock (1b). */
function BajaSucursal({ sucursal, onHecho, onCerrar }) {
  const { datos: resumen, error: errorCarga } = useCarga(
    () =>
      Promise.all([repo.listarPersonal(), repo.listarStock(sucursal.id)]).then(([p, s]) => ({
        personal: p.filter((e) => e.sucursal_id === sucursal.id),
        stock: s.filter((x) => Number(x.disponible) > 0),
      })),
    [sucursal.id],
  );
  const [confirmaPersonal, setCP] = useState(false);
  const [confirmaStock, setCS] = useState(false);
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const falta = resumen && ((resumen.personal.length > 0 && !confirmaPersonal) || (resumen.stock.length > 0 && !confirmaStock));
  async function confirmar() {
    setError("");
    setOcupado(true);
    try {
      await repo.darDeBajaSucursal(sucursal.id, { confirmaPersonal, confirmaStock });
      onHecho(`Sucursal ${sucursal.codigo} dada de baja. Ya no admite nuevas operaciones y conserva su historial.`);
    } catch (e) {
      setError(e.message);
    } finally {
      setOcupado(false);
    }
  }
  return (
    <Modal title={`Dar de baja ${sucursal.codigo}`} onClose={onCerrar}>
      <p>
        <strong>{sucursal.nombre}</strong> quedará inactiva y <strong>no podrá recibir nuevas operaciones</strong>. Su historial de
        ventas, personal e inventario se conserva.
      </p>
      {!resumen && !errorCarga && <p role="status">Revisando personal y stock…</p>}
      {resumen && resumen.personal.length > 0 && (
        <div className="notice-box">
          <p><strong>Personal asignado ({resumen.personal.length}):</strong> {resumen.personal.map((e) => e.nombre).join(", ")}.</p>
          <p>Puedes reasignarlo antes con «Asignar personal», o confirmar que quede sin sucursal.</p>
          <label className="check-row">
            <input type="checkbox" checked={confirmaPersonal} onChange={(e) => setCP(e.target.checked)} />
            Confirmo que el personal quede sin sucursal asignada
          </label>
        </div>
      )}
      {resumen && resumen.stock.length > 0 && (
        <div className="notice-box">
          <p><strong>Stock de materiales:</strong> {resumen.stock.map((x) => `${x.material} (${x.disponible} ${x.unidad})`).join(", ")}.</p>
          <label className="check-row">
            <input type="checkbox" checked={confirmaStock} onChange={(e) => setCS(e.target.checked)} />
            Confirmo que este stock se da de baja como pérdida («Baja por cierre de sucursal»)
          </label>
        </div>
      )}
      <Mensajes error={error || errorCarga} />
      <div className="action-row">
        <button className="button" onClick={onCerrar}>Cancelar</button>
        <button className="button primary" onClick={confirmar} disabled={!resumen || falta || ocupado}>
          {ocupado ? "Procesando…" : "Confirmar baja"}
        </button>
      </div>
    </Modal>
  );
}

/* UC4: asignar personal. Permisos automáticos por rol; reasignar solo con confirmación (3a). */
function AsignarPersonal({ sucursal, onHecho, onCerrar }) {
  const { datos, error: errorCarga } = useCarga(() => Promise.all([repo.listarPersonal(), repo.listarPuestos()]), []);
  const [empleado, setEmpleado] = useState("");
  const [puesto, setPuesto] = useState("");
  const [pregunta, setPregunta] = useState("");
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [personal, puestos] = datos ?? [[], []];
  const actuales = personal.filter((e) => e.sucursal_id === sucursal.id);
  const elegibles = personal.filter((e) => e.sucursal_id !== sucursal.id);
  const elegido = personal.find((e) => String(e.id) === empleado);

  async function asignar(reasignar = false) {
    setError("");
    setOcupado(true);
    try {
      await repo.asignarPersonal(sucursal.id, empleado, puesto, { reasignar });
      onHecho(`${elegido.nombre} fue asignado a ${sucursal.nombre} con los permisos de ${nombreRol(elegido.rol)}.`);
    } catch (e) {
      if (e.campo === "reasignar") setPregunta(e.message);
      else setError(e.message);
    } finally {
      setOcupado(false);
    }
  }
  return (
    <Modal title={`Asignar personal a ${sucursal.nombre}`} onClose={onCerrar}>
      {!datos && !errorCarga && <p role="status">Cargando personal…</p>}
      {datos && (
        <>
          {actuales.length > 0 && (
            <p className="field-hint">Personal actual: {actuales.map((e) => `${e.nombre} (${nombreRol(e.rol)})`).join(", ")}.</p>
          )}
          {elegibles.length === 0 ? (
            <p>No hay personal registrado para asignar. El registro de empleados se hace en el módulo Personal.</p>
          ) : (
            <Campo etiqueta="Empleado" ayuda="Primero aparecen los que no tienen sucursal; los demás se pueden reasignar con confirmación.">
              <select value={empleado} onChange={(e) => { setEmpleado(e.target.value); setPregunta(""); }}>
                <option value="">Selecciona un empleado…</option>
                {[...elegibles].sort((a, b) => Number(!!a.sucursal_id) - Number(!!b.sucursal_id)).map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.nombre} — {nombreRol(e.rol)} {e.sucursal_id ? `(actual: ${e.sucursal})` : "(sin sucursal)"}
                  </option>
                ))}
              </select>
            </Campo>
          )}
          {puestos.length === 0 ? (
            <p className="form-message error">No hay puestos activos. Se registran en el módulo Personal.</p>
          ) : (
            <Campo etiqueta="Puesto en la sucursal">
              <select value={puesto} onChange={(e) => setPuesto(e.target.value)}>
                <option value="">Selecciona un puesto…</option>
                {puestos.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
              </select>
            </Campo>
          )}
          {elegido && (
            <div className="notice-box">
              <p><strong>Permisos que recibirá ({nombreRol(elegido.rol)}):</strong></p>
              <p>{(ROLES_PERMISOS[elegido.rol] ?? ["Sin permisos operativos: el empleado no tiene un rol de personal."]).join(" · ")}</p>
            </div>
          )}
        </>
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
      <Mensajes error={error || errorCarga} />
      {!pregunta && (
        <div className="action-row">
          <button className="button" onClick={onCerrar}>Cancelar</button>
          <button className="button primary" onClick={() => asignar(false)} disabled={!empleado || !puesto || ocupado}>Asignar</button>
        </div>
      )}
    </Modal>
  );
}

function ListadoSucursales() {
  const { datos: sucursales, error, recargar } = useCarga(() => repo.listarSucursales(), []);
  const [mensaje, setMensaje] = useState("");
  const [filtro, setFiltro] = useState("ACTIVA");
  const [busqueda, setBusqueda] = useState("");
  const [modal, setModal] = useState(null);
  useEffect(() => {
    if (sucursales && sucursales.length === 0) setFiltro("todas");
  }, [sucursales]);
  const abrir = (tipo, sucursal) => { setMensaje(""); setModal({ tipo, sucursal }); };
  const hecho = (texto) => { setModal(null); setMensaje(texto); recargar(); };
  const visibles = (sucursales ?? []).filter(
    (s) => (filtro === "todas" || s.estado === filtro) && `${s.codigo} ${s.nombre}`.toLowerCase().includes(busqueda.toLowerCase()),
  );

  return (
    <>
      <div className="action-row mapache-toolbar">
        <input className="inline-select" type="search" placeholder="Buscar por nombre o código" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} aria-label="Buscar sucursal" />
        <select aria-label="Filtrar por estado" value={filtro} onChange={(e) => setFiltro(e.target.value)} className="inline-select">
          <option value="ACTIVA">Activas</option>
          <option value="INACTIVA">Inactivas</option>
          <option value="todas">Todas</option>
        </select>
        <button className="button primary" onClick={() => abrir("registrar")}>Registrar sucursal</button>
      </div>
      <Mensajes mensaje={mensaje} error={error} />
      {!sucursales && !error && <p role="status">Cargando sucursales…</p>}
      {sucursales && sucursales.length === 0 && (
        <div className="notice-box">
          <p><strong>Aún no hay sucursales registradas.</strong> Registra la primera para empezar a asignar personal e inventario.</p>
        </div>
      )}
      {sucursales && sucursales.length > 0 && (
        <Tabla
          filas={visibles}
          vacio="Ninguna sucursal coincide con el filtro."
          columnas={[
            { titulo: "Código", valor: (s) => s.codigo },
            { titulo: "Nombre", valor: (s) => s.nombre },
            { titulo: "Dirección", valor: (s) => s.direccion },
            { titulo: "Teléfono", valor: (s) => s.telefono },
            { titulo: "Personal", valor: (s) => s.personal },
            { titulo: "Estado", valor: (s) => <Estado valor={s.estado} /> },
            { titulo: "Registrada", valor: (s) => fecha(s.fecha_registro) },
            {
              titulo: "Acciones",
              valor: (s) => (
                <div className="action-row">
                  <button className="button" onClick={() => abrir("detalle", s)}>Ver detalle</button>
                  {s.estado === "ACTIVA" && (
                    <>
                      <button className="button" onClick={() => abrir("editar", s)}>Editar</button>
                      <button className="button" onClick={() => abrir("asignar", s)}>Asignar personal</button>
                      <button className="button" onClick={() => abrir("baja", s)}>Dar de baja</button>
                    </>
                  )}
                </div>
              ),
            },
          ]}
        />
      )}
      {modal?.tipo === "registrar" && (
        <FormularioSucursal
          titulo="Registrar sucursal"
          onCerrar={() => setModal(null)}
          onGuardar={async (d) => {
            const s = await repo.registrarSucursal(d);
            setFiltro("ACTIVA");
            hecho(`Sucursal ${s.codigo} «${s.nombre}» registrada como activa y agregada al listado.`);
          }}
        />
      )}
      {modal?.tipo === "editar" && (
        <FormularioSucursal
          titulo={`Editar ${modal.sucursal.codigo}`}
          inicial={{ nombre: modal.sucursal.nombre, direccion: modal.sucursal.direccion, telefono: modal.sucursal.telefono }}
          onCerrar={() => setModal(null)}
          onGuardar={async (d) => {
            await repo.editarSucursal(modal.sucursal.id, d);
            hecho(`Datos de ${modal.sucursal.codigo} actualizados.`);
          }}
        />
      )}
      {modal?.tipo === "detalle" && <DetalleSucursal sucursal={modal.sucursal} onCerrar={() => setModal(null)} />}
      {modal?.tipo === "baja" && <BajaSucursal sucursal={modal.sucursal} onHecho={hecho} onCerrar={() => setModal(null)} />}
      {modal?.tipo === "asignar" && <AsignarPersonal sucursal={modal.sucursal} onHecho={hecho} onCerrar={() => setModal(null)} />}
    </>
  );
}

export default function Sucursales() {
  return (
    <Marco titulo="Gestión de sucursales" descripcion="Registra, consulta, edita, da de baja y asigna personal a cada sucursal (UC1–UC5).">
      <ListadoSucursales />
    </Marco>
  );
}
