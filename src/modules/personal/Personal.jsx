/* CU01 Registrar personal y asignar puesto
 * CU02 Actualizar datos del personal
 * CU03 Dar de baja al personal */
import { useEffect, useState } from "react";
import Modal from "../../components/Modal.jsx";
import { Campo, Mensajes, Tabla } from "../mapache/Marco.jsx";
import { personalRepo } from "./repo.js";
import "./personal.css";

const VACIO = { nombres: "", apellidos: "", documento: "", telefono: "", idPuesto: 2 };
const nombrePuesto = (puestos, id) => puestos.find((p) => p.idPuesto === Number(id))?.nombre || "—";

function FormularioTrabajador({ titulo, inicial, puestos, onGuardar, onCerrar }) {
  const [datos, setDatos] = useState(inicial);
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const cambiar = (campo) => (e) => setDatos({ ...datos, [campo]: e.target.value });
  async function enviar(e) {
    e.preventDefault();
    setError("");
    setOcupado(true);
    try {
      await onGuardar(datos);
    } catch (err) {
      setError(err.message);
      setOcupado(false);
    }
  }
  return (
    <Modal title={titulo} onClose={onCerrar}>
      <form className="personal-form" onSubmit={enviar} noValidate>
        <Campo etiqueta="Nombres"><input required value={datos.nombres} onChange={cambiar("nombres")} autoFocus /></Campo>
        <Campo etiqueta="Apellidos"><input required value={datos.apellidos} onChange={cambiar("apellidos")} /></Campo>
        <Campo etiqueta="Documento"><input required inputMode="numeric" value={datos.documento} onChange={cambiar("documento")} placeholder="Cédula de identidad" /></Campo>
        <Campo etiqueta="Teléfono"><input required inputMode="tel" value={datos.telefono} onChange={cambiar("telefono")} /></Campo>
        <Campo etiqueta="Puesto">
          <select value={datos.idPuesto} onChange={cambiar("idPuesto")}>
            {puestos.filter((p) => p.estado === "Activo").map((p) => (
              <option key={p.idPuesto} value={p.idPuesto}>{p.nombre} — {p.descripcion}</option>
            ))}
          </select>
        </Campo>
        {error && <p className="form-message error" role="alert">{error}</p>}
        <div className="action-row">
          <button type="button" className="button" onClick={onCerrar}>Cancelar</button>
          <button className="button primary" disabled={ocupado}>{ocupado ? "Guardando…" : "Guardar"}</button>
        </div>
      </form>
    </Modal>
  );
}

function FormularioBaja({ trabajador, onGuardar, onCerrar }) {
  const [motivo, setMotivo] = useState("");
  const [observacion, setObservacion] = useState("");
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  async function enviar(e) {
    e.preventDefault();
    setError("");
    setOcupado(true);
    try {
      await onGuardar({ idTrabajador: trabajador.idTrabajador, motivo, observacion });
    } catch (err) {
      setError(err.message);
      setOcupado(false);
    }
  }
  return (
    <Modal title="Dar de baja al personal" onClose={onCerrar}>
      <form className="personal-form" onSubmit={enviar} noValidate>
        <p>{trabajador.nombres} {trabajador.apellidos} · {trabajador.documento}</p>
        <Campo etiqueta="Motivo"><input required value={motivo} onChange={(e) => setMotivo(e.target.value)} autoFocus placeholder="Renuncia, fin de contrato…" /></Campo>
        <Campo etiqueta="Observación"><textarea rows="3" value={observacion} onChange={(e) => setObservacion(e.target.value)} /></Campo>
        {error && <p className="form-message error" role="alert">{error}</p>}
        <div className="action-row">
          <button type="button" className="button" onClick={onCerrar}>Cancelar</button>
          <button className="button primary" disabled={ocupado}>{ocupado ? "Guardando…" : "Confirmar baja"}</button>
        </div>
      </form>
    </Modal>
  );
}

export default function Personal() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [mensaje, setMensaje] = useState("");
  const [busqueda, setBusqueda] = useState("");
  const [modal, setModal] = useState(null);

  const cargar = async () => {
    try { setData(await personalRepo.listar()); setError(""); }
    catch (e) { setError(e.message); }
  };
  useEffect(() => { cargar(); }, []);

  async function ejecutar(fn, textoOk) {
    try {
      await fn();
      setModal(null);
      setMensaje(textoOk);
      setError("");
      await cargar();
    } catch (e) {
      throw e;
    }
  }

  const puestos = data?.puestos || [];
  const trabajadores = data?.trabajadores || [];
  const bajas = data?.bajas || [];
  const q = busqueda.toLocaleLowerCase("es");
  const visibles = trabajadores.filter((t) => `${t.nombres} ${t.apellidos} ${t.documento} ${nombrePuesto(puestos, t.idPuesto)}`.toLocaleLowerCase("es").includes(q));

  return (
    <section className="section-panel">
      <div className="panel-heading">
        <div>
          <h2>Gestión de personal</h2>
          <p>Registra trabajadores, asigna su puesto, actualiza sus datos o dalos de baja. El historial de la baja se conserva.</p>
        </div>
        <button className="button primary" onClick={() => { setMensaje(""); setModal({ tipo: "registrar" }); }}>Registrar personal</button>
      </div>
      <p className="form-message mapache-modo">Modo de prueba: el personal se guarda solo en este navegador y no cambia las cuentas de acceso.</p>
      <Mensajes mensaje={mensaje} error={error} />
      <div className="personal-buscar">
        <input aria-label="Buscar personal" placeholder="Buscar por nombre, documento o puesto" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
      </div>
      {!data && !error && <p role="status">Cargando personal…</p>}
      {data && (
        <>
          <Tabla
            clave="idTrabajador"
            vacio="Todavía no hay personal. Usa «Registrar personal» para el CU01."
            filas={visibles}
            columnas={[
              { titulo: "Nombres", valor: (t) => t.nombres },
              { titulo: "Apellidos", valor: (t) => t.apellidos },
              { titulo: "Documento", valor: (t) => t.documento },
              { titulo: "Teléfono", valor: (t) => t.telefono },
              { titulo: "Puesto", valor: (t) => nombrePuesto(puestos, t.idPuesto) },
              { titulo: "Estado", valor: (t) => t.estado },
              { titulo: "Acciones", valor: (t) => (
                <div className="action-row">
                  {t.estado === "Activo" && <button type="button" className="text-button" onClick={() => { setMensaje(""); setModal({ tipo: "editar", trabajador: t }); }}>Actualizar</button>}
                  {t.estado === "Activo" && <button type="button" className="text-button" onClick={() => { setMensaje(""); setModal({ tipo: "baja", trabajador: t }); }}>Dar de baja</button>}
                </div>
              ) },
            ]}
          />
          <h3>Historial de bajas</h3>
          <Tabla
            clave="idBajaPersonal"
            vacio="Aún no hay bajas. El CU03 las deja registradas aquí."
            filas={bajas}
            columnas={[
              { titulo: "Fecha", valor: (b) => b.fechaBaja },
              { titulo: "Trabajador", valor: (b) => { const t = trabajadores.find((x) => x.idTrabajador === b.idTrabajador); return t ? `${t.nombres} ${t.apellidos}` : "—"; } },
              { titulo: "Motivo", valor: (b) => b.motivo },
              { titulo: "Observación", valor: (b) => b.observacion || "—" },
            ]}
          />
        </>
      )}
      {modal?.tipo === "registrar" && (
        <FormularioTrabajador
          titulo="Registrar personal y asignar puesto"
          inicial={VACIO}
          puestos={puestos}
          onCerrar={() => setModal(null)}
          onGuardar={(datos) => ejecutar(() => personalRepo.registrarTrabajador(datos), "Personal registrado y puesto asignado.")}
        />
      )}
      {modal?.tipo === "editar" && (
        <FormularioTrabajador
          titulo="Actualizar datos del personal"
          inicial={{ nombres: modal.trabajador.nombres, apellidos: modal.trabajador.apellidos, documento: modal.trabajador.documento, telefono: modal.trabajador.telefono, idPuesto: modal.trabajador.idPuesto }}
          puestos={puestos}
          onCerrar={() => setModal(null)}
          onGuardar={(datos) => ejecutar(() => personalRepo.actualizarTrabajador(modal.trabajador.idTrabajador, datos), "Datos del personal actualizados.")}
        />
      )}
      {modal?.tipo === "baja" && (
        <FormularioBaja
          trabajador={modal.trabajador}
          onCerrar={() => setModal(null)}
          onGuardar={(datos) => ejecutar(() => personalRepo.darBajaTrabajador(datos), "Baja registrada. El trabajador quedó inactivo y el historial se conservó.")}
        />
      )}
    </section>
  );
}
