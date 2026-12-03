import { useState } from "react";
import { repo } from "../modules/mapache/repo.js";
import { useCarga, Mensajes, Tabla, Estado, Campo } from "../modules/mapache/Marco.jsx";
import { fechaHora } from "../modules/mapache/rules.js";
import { IncidenciasDinamita } from "./DinamitaGestion.jsx";

const columnas = [
  { titulo: "Pedido", valor: (entrega) => entrega.pedido_id },
  { titulo: "Dirección", valor: (entrega) => entrega.direccion },
  { titulo: "Referencia", valor: (entrega) => entrega.referencia || "—" },
  { titulo: "Programada", valor: (entrega) => fechaHora(entrega.fecha_programada) },
  { titulo: "Estado", valor: (entrega) => <Estado valor={entrega.estado} /> },
];

export default function ConductorPage({ cliente = false }) {
  const listar = cliente ? repo.listarEntregasCliente : repo.listarEntregasConductor;
  const { datos, error, recargar } = useCarga(listar, [listar]);
  const [pendiente, setPendiente] = useState(null);
  const [errorConfirmacion, setErrorConfirmacion] = useState("");
  const [mensaje, setMensaje] = useState("");
  const [incidencia, setIncidencia] = useState(null);
  const [version, setVersion] = useState(0);
  async function ejecutar(id, accion, confirmacion) {
    setPendiente(id);
    setErrorConfirmacion("");
    setMensaje("");
    try {
      await accion();
      setMensaje(confirmacion);
      await recargar();
    } catch (err) {
      setErrorConfirmacion(err.message);
    } finally {
      setPendiente(null);
    }
  }
  const columnasVisibles = cliente ? [...columnas, {
    titulo: "Recepción",
    valor: (entrega) => entrega.estado === "EN_CAMINO" && (
      <button type="button" className="button" disabled={pendiente !== null} onClick={() =>
        ejecutar(entrega.id, () => repo.confirmarRecepcion(entrega.id), "Recepción confirmada.")}>
        {pendiente === entrega.id ? "Confirmando…" : "Confirmar que recibí el pedido"}
      </button>
    ),
  }] : [...columnas, {
    titulo: "Acciones",
    valor: (e) => <div className="action-row">
      {e.estado === "ASIGNADA" && <button className="button" disabled={pendiente !== null} onClick={() =>
        ejecutar(e.id, () => repo.despacharPedido(e.pedido_id), "Recorrido iniciado. Se registró el despacho.")}>Iniciar recorrido</button>}
      {["ASIGNADA", "EN_CAMINO"].includes(e.estado) && <button className="button" disabled={pendiente !== null}
        onClick={() => setIncidencia(e)}>Registrar incidencia</button>}
    </div>,
  }];
  return (
    <><section className="section-panel">
      <div className="panel-heading">
        <div>
          <h1>{cliente ? "Mis entregas" : "Mis entregas asignadas"}</h1>
          <p>Consulta la dirección, el horario y el estado de tus entregas.</p>
        </div>
        <button type="button" className="button" onClick={recargar}>Actualizar</button>
      </div>
      <Mensajes mensaje={mensaje} error={error || errorConfirmacion} />
      {datos === null && !error && <p role="status">Cargando entregas…</p>}
      {datos?.length === 0 && <p>{cliente ? "Aún no tienes entregas." : "Aún no tienes entregas asignadas."}</p>}
      {datos?.length > 0 && <Tabla columnas={columnasVisibles} filas={datos} />}
      {incidencia && <form key={incidencia.id} onSubmit={(evento) => {
        evento.preventDefault();
        const motivo = new FormData(evento.currentTarget).get("motivo");
        ejecutar(incidencia.id, async () => {
          await repo.registrarIncidencia(incidencia.id, motivo);
          setIncidencia(null);
          setVersion((v) => v + 1);
        }, "Incidencia registrada.");
      }}>
        <h2>Incidencia del pedido #{incidencia.pedido_id}</h2>
        <Campo etiqueta="Motivo"><textarea name="motivo" required maxLength={500} /></Campo>
        <button className="button primary" disabled={pendiente !== null}>Guardar incidencia</button>
        <button type="button" className="button" disabled={pendiente !== null} onClick={() => setIncidencia(null)}>Cancelar</button>
      </form>}
    </section>
    {!cliente && <IncidenciasDinamita recarga={version} />}</>
  );
}
