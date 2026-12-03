import { useState } from "react";
import { repo } from "../modules/mapache/repo.js";
import { useCarga, Mensajes, Tabla, Estado } from "../modules/mapache/Marco.jsx";
import { fechaHora } from "../modules/mapache/rules.js";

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
  async function confirmar(id) {
    setPendiente(id);
    setErrorConfirmacion("");
    try {
      await repo.confirmarRecepcion(id);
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
      <button type="button" className="button" disabled={pendiente !== null} onClick={() => confirmar(entrega.id)}>
        {pendiente === entrega.id ? "Confirmando…" : "Confirmar que recibí el pedido"}
      </button>
    ),
  }] : columnas;
  return (
    <section className="section-panel">
      <div className="panel-heading">
        <div>
          <h1>{cliente ? "Mis entregas" : "Mis entregas asignadas"}</h1>
          <p>Consulta la dirección, el horario y el estado de tus entregas.</p>
        </div>
        <button type="button" className="button" onClick={recargar}>Actualizar</button>
      </div>
      <Mensajes error={error || errorConfirmacion} />
      {datos === null && !error && <p role="status">Cargando entregas…</p>}
      {datos?.length === 0 && <p>{cliente ? "Aún no tienes entregas." : "Aún no tienes entregas asignadas."}</p>}
      {datos?.length > 0 && <Tabla columnas={columnasVisibles} filas={datos} />}
    </section>
  );
}
