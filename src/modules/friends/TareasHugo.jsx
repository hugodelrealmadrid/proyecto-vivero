import { useState } from "react";
import Modal from "../../components/Modal.jsx";
import { Campo, Mensajes, Tabla, useCarga } from "../mapache/Marco.jsx";
import { ESTADOS_TAREA, fecha } from "./reglas.js";
import { repoFriends as repo } from "./repoFriends.js";
import "./tareasHugo.css";

export function BotonesTareaHugo({ tarea, onAbrir }) {
  return (
    <>
      {tarea.puedeCancelar && <button type="button" className="button" onClick={() => onAbrir({ id: tarea.id, tipo: "CANCELAR" })}>Cancelar</button>}
      {tarea.puedeEliminar && <button type="button" className="button" onClick={() => onAbrir({ id: tarea.id, tipo: "ELIMINAR" })}>Eliminar</button>}
    </>
  );
}

export function ModalTareaHugo({ accion, onCerrar, onHecho }) {
  const { datos: tarea, error, recargar } = useCarga(() => repo.accionesRetiroTarea(accion.id), [accion.id]);
  const [motivo, setMotivo] = useState("");
  const [confirmar, setConfirmar] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [problema, setProblema] = useState(null);
  const [clave] = useState(() => crypto.randomUUID());
  const cancelar = accion.tipo === "CANCELAR";
  const puede = cancelar ? tarea?.cancelar : tarea?.eliminar;

  function cerrar(evento) {
    if (ocupado) return evento?.preventDefault();
    onCerrar();
  }

  async function guardar(evento) {
    evento.preventDefault();
    if (ocupado || !puede || !confirmar) return;
    setOcupado(true);
    setProblema(null);
    try {
      const control = { version: tarea.version, clave, confirmar };
      const resultado = cancelar ? await repo.cancelarTarea(tarea.id, { motivo }, control) : await repo.eliminarTarea(tarea.id, control);
      const pendiente = resultado.notificaciones?.includes("PENDIENTE") ? " Hay notificaciones pendientes de reenvío." : "";
      onHecho(`Tarea ${resultado.codigo} ${cancelar ? "cancelada" : "eliminada"}.${pendiente}`);
    } catch (err) {
      setProblema(err);
    } finally {
      setOcupado(false);
    }
  }

  return (
    <Modal title={cancelar ? "Cancelar tarea" : "Eliminar tarea definitivamente"} onClose={cerrar}>
      <Mensajes error={problema?.message || error} />
      {!tarea && !error && <p role="status">Cargando tarea…</p>}
      {(error || problema?.campo === "version") && (
        <button className="button" type="button" onClick={() => { setConfirmar(false); setProblema(null); recargar(); }}>Cargar datos actuales</button>
      )}
      {tarea && (
        <form className="friends-retiro" onSubmit={guardar}>
          <dl className="profile-details">
            <div><dt>Tarea</dt><dd>{tarea.codigo} · {tarea.tipo_trabajo}</dd></div>
            <div><dt>Descripción</dt><dd>{tarea.descripcion}</dd></div>
            <div><dt>Ubicación</dt><dd>{tarea.ubicacion}</dd></div>
            <div><dt>Fecha programada</dt><dd>{fecha(tarea.fecha_programada)}</dd></div>
            <div><dt>Trabajador</dt><dd>{tarea.trabajador ?? "Sin asignar"}</dd></div>
            <div><dt>Estado</dt><dd>{ESTADOS_TAREA[tarea.estado]}</dd></div>
          </dl>
          <h3>Materiales de la tarea</h3>
          <Tabla filas={tarea.materiales} clave="material_id" vacio="Esta tarea no tiene materiales." columnas={[
            { titulo: "Material", valor: (m) => m.material },
            { titulo: "Se libera al inventario", valor: (m) => `${m.liberada} ${m.unidad}` },
            { titulo: "Vuelve al paquete", valor: (m) => `${m.devuelta_al_paquete} ${m.unidad}` },
          ]} />
          <p className="notice-box">{cancelar
            ? "La tarea quedará Cancelada y conservará su historial. Solo se libera lo reservado sin consumir."
            : "La tarea desaparecerá del listado de forma definitiva. La bitácora conservará sus datos."}</p>
          {puede && !error && <>
            {cancelar && <Campo etiqueta="Motivo de cancelación"><textarea required value={motivo} onChange={(e) => setMotivo(e.target.value)} /></Campo>}
            <label className="check-row"><input type="checkbox" checked={confirmar} onChange={(e) => setConfirmar(e.target.checked)} /> Confirmo {cancelar ? "la cancelación" : "la eliminación definitiva"}.</label>
          </>}
          {!puede && <p role="alert">La tarea ya no admite esta operación.</p>}
          <div className="action-row mapache-toolbar">
            <button type="button" className="button" onClick={cerrar} disabled={ocupado}>Volver</button>
            <button type="submit" className="button primary" disabled={!puede || !confirmar || ocupado || Boolean(error) || ["version", "no_existe"].includes(problema?.campo)}>
              {cancelar ? "Confirmar cancelación" : "Eliminar definitivamente"}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}

export function BitacoraRetiroTareas({ version }) {
  const { datos, error, recargar } = useCarga(() => repo.bitacoraRetiroTareas(), [version]);
  return (
    <details className="friends-avisos">
      <summary>Bitácora de cancelaciones y eliminaciones</summary>
      <Mensajes error={error} />
      {error && <button type="button" className="button" onClick={recargar}>Reintentar</button>}
      {datos && <Tabla filas={datos} vacio="Todavía no hay cancelaciones ni eliminaciones." columnas={[
        { titulo: "Tarea", valor: (b) => `${b.codigo} · ${b.descripcion}` },
        { titulo: "Acción", valor: (b) => b.accion === "CANCELAR" ? "Cancelación" : "Eliminación" },
        { titulo: "Motivo", valor: (b) => b.motivo || "—" },
        { titulo: "Usuario", valor: (b) => b.usuario },
        { titulo: "Fecha y hora", valor: (b) => new Date(b.fecha).toLocaleString("es-BO") },
      ]} />}
    </details>
  );
}
