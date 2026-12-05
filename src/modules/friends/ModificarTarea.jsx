/* Módulo 4 · UC4.3 Modificar / Reasignar Tarea (Grupo Friends)
 * Parte de José Manuel Yanarico Quispe:
 *   HU-4.3a  ModificarTarea        → repoFriends.datosEdicionTarea(), candidatosReasignacion(), modificarTarea()
 *   HU-4.3b  CambiarEstadoTarea    → repoFriends.leerTarea(), cambiarEstadoTarea()  (iniciar · completar · reabrir)
 *   HU-4.3c  panel de conflicto de versión dentro de ModificarTarea (otra persona editó primero)
 * Los botones de cada fila de «Tareas» salen de BotonesTareaJose (se pasan a ConsultarTareas con
 * acciones={…}) y los diálogos de ModalTareaJose. Reglas: reglasJose.js · lógica: operacionesJose.js. */
import { useState } from "react";
import Modal from "../../components/Modal.jsx";
import { Campo, Mensajes, Tabla, useCarga } from "../mapache/Marco.jsx";
import { repoFriends as repo } from "./repoFriends.js";
import { ESTADOS_TAREA, aNumero, fecha, hoy, redondear } from "./reglas.js";
import { CAMPOS_TAREA, validarEdicionTarea } from "./reglasJose.js";

const PRIORIDAD = { ALTA: "Alta", MEDIA: "Media", BAJA: "Baja" };
const nuevaClave = (prefijo) => `${prefijo}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

/* ============================ Botones de cada fila ============================ */

/**
 * Botones de la fila según el rol y el estado de la tarea. Modificar queda visible para el Supervisor
 * en cualquier estado: si la tarea está Cancelada o Completada el diálogo explica por qué está bloqueada.
 */
export function BotonesTareaJose({ tarea, perfil, onAbrir }) {
  const esSupervisor = perfil.rol === "administrador" || (perfil.rol === "supervisor" && perfil.sucursal_id === tarea.sucursal_id);
  const esDueno = perfil.trabajador_id != null && tarea.trabajador_id === perfil.trabajador_id;
  const puedeCambiarEstado = esSupervisor || esDueno;
  return (
    <>
      {esSupervisor && (
        <button type="button" className="button" onClick={() => onAbrir({ tipo: "modificar", id: tarea.id })}>
          {tarea.estado === "PENDIENTE_ASIGNACION" ? "Asignar / modificar" : "Modificar / reasignar"}
        </button>
      )}
      {puedeCambiarEstado && tarea.estado === "PENDIENTE" && (
        <button type="button" className="button primary" onClick={() => onAbrir({ tipo: "INICIAR", id: tarea.id })}>Iniciar</button>
      )}
      {puedeCambiarEstado && tarea.estado === "EN_TRABAJO" && (
        <button type="button" className="button primary" onClick={() => onAbrir({ tipo: "COMPLETAR", id: tarea.id })}>Completar</button>
      )}
      {esSupervisor && tarea.estado === "COMPLETADO" && (
        <button type="button" className="button" onClick={() => onAbrir({ tipo: "REABRIR", id: tarea.id })}>Reabrir</button>
      )}
    </>
  );
}

/** Diálogo que corresponde a la acción elegida en la fila. */
export function ModalTareaJose({ accion, onCerrar, onHecho }) {
  if (accion.tipo === "modificar") return <ModificarTarea id={accion.id} onCerrar={onCerrar} onHecho={onHecho} />;
  return <CambiarEstadoTarea id={accion.id} accion={accion.tipo} onCerrar={onCerrar} onHecho={onHecho} />;
}

/* ============================ HU-4.3a Modificar y reasignar ============================ */

function ModificarTarea({ id, onHecho, onCerrar }) {
  const [recarga, setRecarga] = useState(0); // «Cargar datos actuales» tras un conflicto de versión (HU-4.3c)
  const { datos: inicial, error } = useCarga(() => repo.datosEdicionTarea(id), [id, recarga]);

  if (error)
    return (
      <Modal title="Modificar tarea" onClose={onCerrar}>
        <p className="form-message error" role="alert">{error}</p>
        <div className="action-row"><button type="button" className="button primary" onClick={onCerrar}>Volver a la lista</button></div>
      </Modal>
    );
  if (!inicial) return <Modal title="Modificar tarea" onClose={onCerrar}><p role="status">Cargando la tarea…</p></Modal>;
  return <FormularioEdicion key={`${inicial.id}-${inicial.version}`} inicial={inicial} onCerrar={onCerrar} onHecho={onHecho} onRecargar={() => setRecarga((n) => n + 1)} />;
}

function FormularioEdicion({ inicial, onHecho, onCerrar, onRecargar }) {
  const [datos, setDatos] = useState({
    tipo_trabajo: inicial.tipo_trabajo, descripcion: inicial.descripcion, ubicacion: inicial.ubicacion,
    fecha_programada: inicial.fecha_programada, prioridad: inicial.prioridad, trabajador_id: inicial.trabajador_id ?? "", motivo: "",
  });
  const [clave] = useState(() => nuevaClave(`editar-${inicial.id}`)); // un reintento tras un corte no duplica el historial (HU-4.3c)
  const [tocado, setTocado] = useState({});
  const [problema, setProblema] = useState(null); // { campo, mensaje, datos }
  const [ocupado, setOcupado] = useState(false);
  const { datos: candidatos } = useCarga(() => repo.candidatosReasignacion(inicial.id, datos.fecha_programada, datos.tipo_trabajo), [inicial.id, datos.fecha_programada, datos.tipo_trabajo]);

  const errores = validarEdicionTarea(datos, inicial, hoy());
  const visibles = Object.fromEntries(Object.entries(errores).filter(([campo]) => tocado[campo]));
  if (problema?.campo && !problema.datos && problema.campo in datos && !visibles[problema.campo]) visibles[problema.campo] = problema.mensaje;

  const trabajadorActual = inicial.trabajador_id ?? "";
  const cambiaTrabajador = String(datos.trabajador_id) !== String(trabajadorActual);
  const reasigna = cambiaTrabajador && trabajadorActual !== "";
  const cambiar = (campo, valor) => {
    setDatos({ ...datos, [campo]: valor });
    setTocado({ ...tocado, [campo]: true });
    setProblema(null);
  };

  async function guardar(e) {
    e.preventDefault();
    setTocado(Object.fromEntries(Object.keys(datos).map((campo) => [campo, true])));
    if (Object.keys(errores).length) return;
    if (reasigna && !datos.motivo.trim()) {
      setProblema({ campo: "motivo", mensaje: "Indica el motivo de la reasignación." });
      return;
    }
    setOcupado(true);
    setProblema(null);
    try {
      const r = await repo.modificarTarea(inicial.id, { ...datos, trabajador_id: datos.trabajador_id === "" ? null : Number(datos.trabajador_id) }, { version: inicial.version, clave });
      const cambios = r.cambios.map((c) => CAMPOS_TAREA[c.campo].toLowerCase()).join(", ");
      const partes = [`Tarea ${r.tarea.codigo} ${r.reasignada ? "reasignada" : "actualizada"} (versión ${r.tarea.version}): ${cambios}`];
      if (r.reasignada) partes.push(`ahora la tiene ${r.tarea.trabajador}`);
      if (r.notificaciones?.includes("ENVIADA")) partes.push("se notificó a los involucrados");
      if (r.notificaciones?.includes("PENDIENTE")) partes.push("alguna notificación quedó pendiente de reenvío");
      onHecho(`${partes.join("; ")}.`);
    } catch (err) {
      setProblema({ campo: err.campo, mensaje: err.message, datos: err.datos });
    } finally {
      setOcupado(false);
    }
  }

  // HU-4.3c: otra persona guardó primero; se rechaza y se muestran los datos actuales.
  if (problema?.campo === "version")
    return (
      <Modal title={`Modificar tarea ${inicial.codigo}`} onClose={onCerrar}>
        <div className="notice-box" role="alert">
          <p><strong>{problema.mensaje}</strong></p>
          {problema.datos?.actual && (
            <dl className="friends-resumen">
              <div><dt>Estado actual</dt><dd>{ESTADOS_TAREA[problema.datos.actual.estado]} (versión {problema.datos.actual.version})</dd></div>
              <div><dt>Descripción</dt><dd>{problema.datos.actual.descripcion}</dd></div>
              <div><dt>Fecha programada</dt><dd>{fecha(problema.datos.actual.fecha_programada)}</dd></div>
              <div><dt>Prioridad</dt><dd>{PRIORIDAD[problema.datos.actual.prioridad]}</dd></div>
              <div><dt>Trabajador</dt><dd>{problema.datos.actual.trabajador ?? "Sin trabajador"}</dd></div>
            </dl>
          )}
        </div>
        <div className="action-row">
          <button type="button" className="button" onClick={onCerrar}>Cerrar sin guardar</button>
          <button type="button" className="button primary" onClick={onRecargar}>Cargar datos actuales y editar</button>
        </div>
      </Modal>
    );

  const lista = candidatos ?? [];
  return (
    <Modal title={`Modificar tarea ${inicial.codigo}`} onClose={onCerrar}>
      <form onSubmit={guardar} noValidate>
        <p>
          <span className={`status-badge ${inicial.estado === "EN_TRABAJO" ? "ok" : "off"}`}>{inicial.estado_texto}</span>{" "}
          Versión {inicial.version}. Al guardar se registran en el historial los valores anteriores y nuevos.
        </p>
        <Campo etiqueta="Tipo de trabajo" error={visibles.tipo_trabajo}>
          <select value={datos.tipo_trabajo} onChange={(e) => cambiar("tipo_trabajo", e.target.value)} autoFocus>
            {inicial.tipos.map((t) => <option key={t}>{t}</option>)}
          </select>
        </Campo>
        <Campo etiqueta="Descripción" error={visibles.descripcion}>
          <textarea value={datos.descripcion} maxLength={500} onChange={(e) => cambiar("descripcion", e.target.value)} />
        </Campo>
        <Campo etiqueta="Ubicación / dirección" error={visibles.ubicacion}>
          <input value={datos.ubicacion} maxLength={200} onChange={(e) => cambiar("ubicacion", e.target.value)} />
        </Campo>
        <div className="friends-dos-columnas">
          <Campo etiqueta="Fecha programada" error={visibles.fecha_programada}>
            <input type="date" min={inicial.fecha_programada < hoy() ? undefined : hoy()} value={datos.fecha_programada} onChange={(e) => cambiar("fecha_programada", e.target.value)} />
          </Campo>
          <Campo etiqueta="Prioridad" error={visibles.prioridad}>
            <select value={datos.prioridad} onChange={(e) => cambiar("prioridad", e.target.value)}>
              {Object.entries(PRIORIDAD).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
            </select>
          </Campo>
        </div>
        <Campo
          etiqueta="Trabajador responsable"
          error={visibles.trabajador_id}
          ayuda={inicial.puede_reasignar ? "Solo se ofrecen trabajadores de esta sucursal. Los no disponibles en la fecha o sin la especialidad aparecen bloqueados." : "La tarea ya está En Trabajo: no se puede cambiar de trabajador."}
        >
          <select value={datos.trabajador_id} disabled={!inicial.puede_reasignar} onChange={(e) => cambiar("trabajador_id", e.target.value)}>
            {trabajadorActual === "" && <option value="">Sin trabajador (pendiente de asignación)</option>}
            {lista.map((t) => (
              <option key={t.id} value={t.id} disabled={!t.es_actual && (!t.disponible_fecha || !t.especialidad_ok)}>
                {t.nombre} — {t.especialidad} · {t.carga} tareas activas
                {t.es_actual ? " (actual)" : !t.especialidad_ok ? " — otra especialidad" : !t.disponible_fecha ? ` — ${t.motivo_no_disponible}` : ""}
              </option>
            ))}
          </select>
        </Campo>
        {reasigna && (
          <Campo etiqueta="Motivo de la reasignación (obligatorio)" error={visibles.motivo ?? (problema?.campo === "motivo" ? problema.mensaje : "")}>
            <textarea value={datos.motivo} maxLength={300} onChange={(e) => cambiar("motivo", e.target.value)} />
          </Campo>
        )}
        {cambiaTrabajador && <p className="field-hint">Se notificará al trabajador anterior y al nuevo, y la carga de ambos se actualiza al guardar.</p>}
        {problema && problema.campo !== "version" && !(problema.campo in datos) && <p className="form-message error" role="alert">{problema.mensaje}</p>}
        <div className="action-row">
          <button type="button" className="button" onClick={onCerrar}>Cancelar</button>
          <button className="button primary" disabled={ocupado}>{ocupado ? "Guardando…" : "Guardar cambios"}</button>
        </div>
      </form>
    </Modal>
  );
}

/* ============================ HU-4.3b Iniciar · completar · reabrir ============================ */

const TITULO = { INICIAR: "Iniciar tarea", COMPLETAR: "Completar tarea", REABRIR: "Reabrir tarea" };

function CambiarEstadoTarea({ id, accion, onHecho, onCerrar }) {
  const { datos: tarea, error } = useCarga(() => repo.leerTarea(id), [id]);
  const [usadas, setUsadas] = useState({});
  const [motivo, setMotivo] = useState("");
  const [problema, setProblema] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [clave] = useState(() => nuevaClave(`estado-${id}`)); // un reintento no descuenta dos veces

  const cantidadUsada = (linea) => usadas[linea.material_id] ?? String(linea.cantidad);
  const invalida = (linea) => {
    const n = aNumero(cantidadUsada(linea));
    return !Number.isFinite(n) || n < 0;
  };

  async function confirmar(e) {
    e.preventDefault();
    if (accion === "REABRIR" && !motivo.trim()) { setProblema("Indica el motivo para reabrir la tarea."); return; }
    if (accion === "COMPLETAR" && tarea.materiales.some(invalida)) { setProblema("La cantidad usada de cada material debe ser un número igual o mayor que 0."); return; }
    setOcupado(true);
    setProblema("");
    try {
      const datos = accion === "COMPLETAR"
        ? { materiales_usados: tarea.materiales.map((l) => ({ material_id: l.material_id, cantidad: cantidadUsada(l) })) }
        : { motivo };
      const r = await repo.cambiarEstadoTarea(id, accion, datos, { version: tarea.version, clave });
      const partes = [`Tarea ${r.tarea.codigo} ahora está «${ESTADOS_TAREA[r.tarea.estado]}»`];
      if (r.detalle) partes.push(r.detalle);
      onHecho(`${partes.join(". ")}.`);
    } catch (err) {
      setProblema(err.message);
    } finally {
      setOcupado(false);
    }
  }

  const titulo = tarea ? `${TITULO[accion]} ${tarea.codigo}` : TITULO[accion];
  if (error)
    return (
      <Modal title={TITULO[accion]} onClose={onCerrar}>
        <p className="form-message error" role="alert">{error}</p>
        <div className="action-row"><button type="button" className="button primary" onClick={onCerrar}>Volver a la lista</button></div>
      </Modal>
    );
  if (!tarea) return <Modal title={TITULO[accion]} onClose={onCerrar}><p role="status">Cargando la tarea…</p></Modal>;

  return (
    <Modal title={titulo} onClose={onCerrar}>
      <form onSubmit={confirmar} noValidate>
        <p>
          <strong>{tarea.tipo_trabajo}</strong> · {tarea.descripcion} · {fecha(tarea.fecha_programada)} · Estado actual: {ESTADOS_TAREA[tarea.estado]}
          {tarea.trabajador && <> · {tarea.trabajador}</>}
        </p>

        {accion === "INICIAR" && <p>La tarea pasará a «En Trabajo» y se guardará la fecha y hora de inicio.</p>}

        {accion === "COMPLETAR" && (
          <>
            <p>Indica los materiales realmente usados. Se descuentan del inventario y lo que sobre de lo reservado se libera.</p>
            {tarea.materiales.length === 0 && <p className="field-hint">Esta tarea no tiene materiales reservados.</p>}
            {tarea.materiales.length > 0 && (
              <Tabla
                clave="material_id"
                filas={tarea.materiales}
                vacio=""
                columnas={[
                  { titulo: "Material", valor: (l) => l.material },
                  { titulo: "Reservado", valor: (l) => `${l.cantidad} ${l.unidad}` },
                  {
                    titulo: "Usado",
                    valor: (l) => (
                      <input
                        aria-label={`Cantidad usada de ${l.material}`}
                        inputMode="decimal"
                        value={cantidadUsada(l)}
                        onChange={(e) => { setUsadas({ ...usadas, [l.material_id]: e.target.value }); setProblema(""); }}
                      />
                    ),
                  },
                  {
                    titulo: "Se libera",
                    valor: (l) => {
                      const sobra = redondear(l.cantidad - aNumero(cantidadUsada(l)));
                      return invalida(l) ? "—" : sobra > 0 ? `${sobra} ${l.unidad}` : sobra < 0 ? `usa ${-sobra} más` : "—";
                    },
                  },
                ]}
              />
            )}
          </>
        )}

        {accion === "REABRIR" && (
          <>
            <p>La tarea vuelve a «Pendiente»: se devuelve al inventario lo descontado y se revalidan las reservas de materiales.</p>
            <Campo etiqueta="Motivo de la reapertura (obligatorio)">
              <textarea value={motivo} maxLength={300} onChange={(e) => { setMotivo(e.target.value); setProblema(""); }} autoFocus />
            </Campo>
          </>
        )}

        <Mensajes error={problema} />
        <div className="action-row">
          <button type="button" className="button" onClick={onCerrar}>Cancelar</button>
          <button className="button primary" disabled={ocupado}>{ocupado ? "Guardando…" : TITULO[accion].replace(" tarea", "")}</button>
        </div>
      </form>
    </Modal>
  );
}
