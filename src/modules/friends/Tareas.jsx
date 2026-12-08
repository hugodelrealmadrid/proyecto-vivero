/* Módulo 4 · Asignación de tareas (Grupo Friends)
 * Parte de Mayerli Quinteros Silva:
 *   UC4.1 Registrar Tarea (HU-4.1a validaciones, HU-4.1b asignación manual/automática,
 *         HU-4.1c reservas y notificación)
 *   UC4.5 Visualizar Trabajador (HU-4.5), que se abre desde el formulario de UC4.1.
 * Parte de Maya Juana Mercado Ontiveros:
 *   UC4.2 Consultar Estado de Tarea (HU-4.2a lista y filtros por rol, HU-4.2b detalle e historial)
 *   → ConsultarTareas y DetalleTarea. ConsultarTareas acepta acciones(t) para que UC4.3 y UC4.4
 *   agreguen sus botones en cada fila. */
import { useCallback, useEffect, useState } from "react";
import Modal from "../../components/Modal.jsx";
import { Campo, Mensajes, Tabla, useCarga } from "../mapache/Marco.jsx";
import { MarcoFriends } from "./MarcoFriends.jsx";
import { BotonesTareaJose, ModalTareaJose } from "./ModificarTarea.jsx";
import { BitacoraRetiroTareas, BotonesTareaHugo, ModalTareaHugo } from "./TareasHugo.jsx";
import { repoFriends as repo } from "./repoFriends.js";
import { dia } from "./datosPrueba.js";
import { ESTADOS_TAREA, TIPOS_TRABAJO, fecha, hoy, validarTarea } from "./reglas.js";

const PRIORIDAD = { ALTA: "Alta", MEDIA: "Media", BAJA: "Baja" };

export function EstadoTarea({ valor }) {
  const ok = ["PENDIENTE", "EN_TRABAJO", "COMPLETADO"].includes(valor);
  return <span className={`status-badge ${ok ? "ok" : "off"}`}>{ESTADOS_TAREA[valor] ?? valor}</span>;
}

/* ============================ UC4.5 Visualizar Trabajador ============================ */

/**
 * Lista de trabajadores de la sucursal con filtros (pasos 2 a 4) y detalle (pasos 5 y 6).
 * Si recibe onSeleccionar se usa dentro de UC4.1: el botón "Seleccionar" revalida la
 * disponibilidad (9.a) y devuelve el trabajador al formulario sin asignarlo todavía.
 */
export function VisualizarTrabajadores({ sucursalId, fechaProgramada, tipoTrabajo, onSeleccionar, onVolver }) {
  const [especialidad, setEspecialidad] = useState(tipoTrabajo ? TIPOS_TRABAJO[tipoTrabajo] : "");
  const [soloDisponibles, setSoloDisponibles] = useState(false);
  const [cargaMaxima, setCargaMaxima] = useState("");
  const [detalle, setDetalle] = useState(null);
  const [error, setError] = useState("");
  const filtros = { sucursal_id: sucursalId, fecha_programada: fechaProgramada, especialidad, soloDisponibles, cargaMaxima };
  const { datos: trabajadores, error: errorCarga, recargar } = useCarga(
    () => repo.listarTrabajadores(filtros),
    [sucursalId, fechaProgramada, especialidad, soloDisponibles, cargaMaxima],
  );

  async function verDetalle(t) {
    setError("");
    try {
      setDetalle(await repo.detalleTrabajador(t.id, fechaProgramada));
    } catch (e) {
      setError(e.message);
    }
  }
  async function seleccionar(t) {
    setError("");
    try {
      // 9.a: la disponibilidad pudo cambiar mientras el Supervisor revisaba la lista.
      onSeleccionar(await repo.verificarTrabajador(t.id, sucursalId, fechaProgramada));
    } catch (e) {
      setError(e.message);
      recargar();
    }
  }
  const hayFiltros = especialidad || soloDisponibles || cargaMaxima !== "";

  return (
    <div className="friends-trabajadores">
      <p className="field-hint">
        {fechaProgramada ? <>Disponibilidad calculada para el <strong>{fecha(fechaProgramada)}</strong>. </> : "Elige una fecha en el formulario para ver la disponibilidad de ese día. "}
        Solo se muestra información laboral. Consultar no asigna ni cambia la carga de nadie.
      </p>
      <div className="action-row mapache-toolbar">
        <select className="inline-select" aria-label="Filtrar por especialidad" value={especialidad} onChange={(e) => setEspecialidad(e.target.value)}>
          <option value="">Todas las especialidades</option>
          {[...new Set(Object.values(TIPOS_TRABAJO))].map((esp) => <option key={esp}>{esp}</option>)}
        </select>
        <select className="inline-select" aria-label="Filtrar por carga" value={cargaMaxima} onChange={(e) => setCargaMaxima(e.target.value)}>
          <option value="">Cualquier carga</option>
          <option value="0">Sin tareas activas</option>
          <option value="1">Hasta 1 tarea</option>
          <option value="2">Hasta 2 tareas</option>
        </select>
        <label className="check-row">
          <input type="checkbox" checked={soloDisponibles} onChange={(e) => setSoloDisponibles(e.target.checked)} disabled={!fechaProgramada} />
          Solo disponibles en la fecha
        </label>
      </div>
      <Mensajes error={error || errorCarga} />
      {!trabajadores && !errorCarga && <p role="status">Cargando trabajadores…</p>}
      {trabajadores && trabajadores.length === 0 && (
        <div className="notice-box" role="status">
          {hayFiltros ? (
            <p><strong>No se encontraron trabajadores con esos criterios.</strong> Quita o cambia los filtros (3.a).</p>
          ) : (
            <p><strong>No hay trabajadores disponibles</strong> en la sucursal para esa fecha. Vuelve al registro para cambiar la fecha o dejar la tarea sin trabajador (2.a).</p>
          )}
        </div>
      )}
      {trabajadores && trabajadores.length > 0 && (
        <Tabla
          filas={trabajadores.map((t) => ({ ...t, _clase: t.disponible_fecha ? "" : "friends-no-disponible" }))}
          vacio=""
          columnas={[
            { titulo: "Trabajador", valor: (t) => t.nombre },
            { titulo: "Especialidad", valor: (t) => t.especialidad },
            {
              titulo: "Disponibilidad",
              valor: (t) => t.disponible_fecha
                ? <span className="status-badge ok">Disponible</span>
                : <span className="status-badge off" title={t.motivo_no_disponible}>{t.motivo_no_disponible}</span>,
            },
            { titulo: "Tareas activas", valor: (t) => t.carga },
            {
              titulo: "Acciones",
              valor: (t) => (
                <div className="action-row">
                  <button type="button" className="button" onClick={() => verDetalle(t)}>Ver detalle</button>
                  {onSeleccionar && (
                    <button type="button" className="button primary" onClick={() => seleccionar(t)} disabled={!t.disponible_fecha}>Seleccionar</button>
                  )}
                </div>
              ),
            },
          ]}
        />
      )}
      {detalle && (
        <div className="notice-box friends-detalle" aria-live="polite">
          <h3>{detalle.nombre}</h3>
          <p>
            {detalle.especialidad} · {detalle.sucursal} · En el vivero desde {fecha(detalle.fecha_ingreso)} ·{" "}
            {detalle.disponible_fecha ? "Disponible para la fecha" : `No disponible: ${detalle.motivo_no_disponible}`}
          </p>
          {detalle.ausencias.length > 0 && <p className="field-hint">Ausencias registradas: {detalle.ausencias.map(fecha).join(", ")}.</p>}
          <Tabla
            filas={detalle.tareas}
            vacio="No tiene tareas activas."
            columnas={[
              { titulo: "Tarea", valor: (x) => x.codigo },
              { titulo: "Trabajo", valor: (x) => x.tipo_trabajo },
              { titulo: "Fecha", valor: (x) => fecha(x.fecha_programada) },
              { titulo: "Prioridad", valor: (x) => PRIORIDAD[x.prioridad] },
              { titulo: "Estado", valor: (x) => <EstadoTarea valor={x.estado} /> },
            ]}
          />
          <div className="action-row">
            <button type="button" className="button" onClick={() => setDetalle(null)}>Cerrar detalle</button>
            {onSeleccionar && detalle.disponible_fecha && (
              <button type="button" className="button primary" onClick={() => seleccionar(detalle)}>Seleccionar a {detalle.nombre.split(" ")[0]}</button>
            )}
          </div>
        </div>
      )}
      {onVolver && (
        <div className="action-row">
          {/* 8.a: volver sin seleccionar a nadie */}
          <button type="button" className="button" onClick={onVolver}>Volver al registro sin seleccionar</button>
        </div>
      )}
    </div>
  );
}

/* ============================ UC4.1 Registrar Tarea ============================ */

const nuevaClave = () => `tarea-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const VACIA = {
  tipo_trabajo: "", descripcion: "", ubicacion: "", fecha_programada: "", prioridad: "MEDIA",
  paquete_id: "", materiales: [], modo_asignacion: "AUTOMATICA", trabajador_id: null, trabajador: null,
};

function RegistrarTarea({ perfil, onHecho, onCerrar }) {
  const [sucursalId, setSucursalId] = useState(perfil.sucursal_id ?? 1);
  const { datos: catalogo, error: errorCatalogo } = useCarga(() => repo.catalogoTarea(sucursalId), [sucursalId]);
  const [datos, setDatos] = useState(VACIA);
  const [clave] = useState(nuevaClave); // mismo formulario = misma clave (un reintento no duplica)
  const [tocado, setTocado] = useState({});
  const [vista, setVista] = useState("formulario"); // formulario | trabajadores | confirmar
  const [problema, setProblema] = useState(null); // error del servidor { campo, mensaje }
  const [ocupado, setOcupado] = useState(false);

  const errores = validarTarea(datos, hoy());
  const visibles = Object.fromEntries(Object.entries(errores).filter(([c]) => tocado[c]));
  if (problema?.campo && problema.campo in VACIA && !visibles[problema.campo]) visibles[problema.campo] = problema.mensaje;
  const paquete = catalogo?.paquetes.find((p) => String(p.id) === String(datos.paquete_id));
  const material = (id) => catalogo?.materiales.find((m) => String(m.id) === String(id));

  const cambiar = (campo, valor) => {
    const siguiente = { ...datos, [campo]: valor };
    // Si cambia la fecha o el tipo, el trabajador elegido debe volver a validarse.
    if ((campo === "fecha_programada" || campo === "tipo_trabajo") && datos.modo_asignacion === "MANUAL")
      Object.assign(siguiente, { trabajador_id: null, trabajador: null });
    setDatos(siguiente);
    setTocado({ ...tocado, [campo]: true });
    setProblema(null);
  };
  const cambiarLinea = (i, campo, valor) =>
    cambiar("materiales", datos.materiales.map((l, j) => (j === i ? { ...l, [campo]: valor } : l)));

  function revisar(e) {
    e.preventDefault();
    setTocado(Object.fromEntries(Object.keys(VACIA).map((c) => [c, true])));
    if (Object.keys(errores).length) return; // 4.a: no continúa hasta corregir
    if (datos.modo_asignacion === "MANUAL" && !datos.trabajador_id) {
      setProblema({ campo: "trabajador_id", mensaje: "Selecciona un trabajador con «Visualizar trabajador» o usa la asignación automática." });
      return;
    }
    setVista("confirmar");
  }

  async function confirmar(modo = datos.modo_asignacion) {
    setOcupado(true);
    setProblema(null);
    try {
      const tarea = await repo.registrarTarea({ ...datos, modo_asignacion: modo, sucursal_id: sucursalId, paquete_id: datos.paquete_id || null, clave });
      const partes = [`Tarea ${tarea.codigo} registrada como «${ESTADOS_TAREA[tarea.estado]}»`];
      if (tarea.trabajador) partes.push(`asignada a ${tarea.trabajador}`);
      const reservado = tarea.reservas.filter((r) => r.reservado_nuevo > 0 || r.desde_paquete > 0);
      if (reservado.length) partes.push(`materiales reservados: ${reservado.map((r) => `${r.material} (${r.desde_paquete ? `${r.desde_paquete} del paquete + ` : ""}${r.reservado_nuevo} nuevos)`).join(", ")}`);
      if (tarea.notificacion === "ENVIADA") partes.push("se notificó al trabajador");
      if (tarea.notificacion === "PENDIENTE") partes.push("la notificación quedó pendiente de reenvío");
      onHecho(`${partes.join("; ")}.`);
    } catch (e) {
      setProblema({ campo: e.campo, mensaje: e.message });
      if (e.campo !== "sin_trabajador") setVista("formulario");
    } finally {
      setOcupado(false);
    }
  }

  if (errorCatalogo) return <Modal title="Registrar tarea" onClose={onCerrar}><Mensajes error={errorCatalogo} /></Modal>;
  if (!catalogo) return <Modal title="Registrar tarea" onClose={onCerrar}><p role="status">Cargando formulario…</p></Modal>;

  /* --- Paso 3: Visualizar trabajador (UC4.5) dentro del registro --- */
  if (vista === "trabajadores")
    return (
      <Modal title="Visualizar trabajador" onClose={() => setVista("formulario")}>
        <VisualizarTrabajadores
          sucursalId={sucursalId}
          fechaProgramada={datos.fecha_programada}
          tipoTrabajo={datos.tipo_trabajo}
          onSeleccionar={(t) => {
            setDatos({ ...datos, modo_asignacion: "MANUAL", trabajador_id: t.id, trabajador: t });
            setProblema(null);
            setVista("formulario");
          }}
          onVolver={() => setVista("formulario")}
        />
      </Modal>
    );

  /* --- Paso 6: resumen y confirmación --- */
  // En modo MANUAL se muestra el nombre del trabajador elegido; los otros dos modos tienen su texto.
  const TEXTO_ASIGNACION = {
    AUTOMATICA: "Asignación automática (especialidad, disponibilidad y menor carga)",
    SIN_TRABAJADOR: "Sin trabajador: queda Pendiente de asignación",
  };
  if (vista === "confirmar")
    return (
      <Modal title="Confirmar registro de tarea" onClose={onCerrar}>
        <dl className="friends-resumen">
          <div><dt>Tipo de trabajo</dt><dd>{datos.tipo_trabajo} <span className="field-hint">(especialidad: {TIPOS_TRABAJO[datos.tipo_trabajo]})</span></dd></div>
          <div><dt>Descripción</dt><dd>{datos.descripcion}</dd></div>
          <div><dt>Ubicación</dt><dd>{datos.ubicacion}</dd></div>
          <div><dt>Fecha programada</dt><dd>{fecha(datos.fecha_programada)}</dd></div>
          <div><dt>Prioridad</dt><dd>{PRIORIDAD[datos.prioridad]}</dd></div>
          <div><dt>Paquete</dt><dd>{paquete ? `${paquete.nombre} (${paquete.cliente})` : "Sin paquete"}</dd></div>
          <div><dt>Trabajador</dt><dd>{TEXTO_ASIGNACION[datos.modo_asignacion] ?? datos.trabajador?.nombre}</dd></div>
          <div><dt>Materiales</dt><dd>{datos.materiales.length ? datos.materiales.map((l) => `${material(l.material_id)?.nombre}: ${l.cantidad} ${material(l.material_id)?.unidad}`).join(" · ") : "Ninguno"}</dd></div>
        </dl>
        <p className="field-hint">Al confirmar se guardan juntas la tarea, la asignación y la reserva de materiales (todo o nada), y se notifica al trabajador.</p>
        {problema?.campo === "sin_trabajador" ? (
          <div className="notice-box" role="alert">
            <p>{problema.mensaje}</p>
            <div className="action-row">
              <button type="button" className="button" onClick={() => { setProblema(null); setVista("formulario"); }}>Cambiar la fecha</button>
              <button type="button" className="button primary" disabled={ocupado} onClick={() => confirmar("SIN_TRABAJADOR")}>Registrar sin trabajador</button>
            </div>
          </div>
        ) : (
          <Mensajes error={problema?.mensaje} />
        )}
        {problema?.campo !== "sin_trabajador" && (
          <div className="action-row">
            <button type="button" className="button" onClick={() => setVista("formulario")}>Volver a editar</button>
            <button type="button" className="button" onClick={onCerrar}>Cancelar registro</button>
            <button type="button" className="button primary" disabled={ocupado} onClick={() => confirmar()}>{ocupado ? "Guardando…" : "Confirmar registro"}</button>
          </div>
        )}
      </Modal>
    );

  /* --- Paso 2: formulario --- */
  return (
    <Modal title="Registrar tarea" onClose={onCerrar}>
      <form onSubmit={revisar} noValidate>
        {catalogo.sucursales.length > 1 && (
          <Campo etiqueta="Sucursal">
            <select value={sucursalId} onChange={(e) => { setSucursalId(Number(e.target.value)); setDatos({ ...datos, paquete_id: "", materiales: [], trabajador_id: null, trabajador: null, modo_asignacion: "AUTOMATICA" }); }}>
              {catalogo.sucursales.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}
            </select>
          </Campo>
        )}
        <Campo etiqueta="Tipo de trabajo" error={visibles.tipo_trabajo}>
          <select value={datos.tipo_trabajo} onChange={(e) => cambiar("tipo_trabajo", e.target.value)} autoFocus>
            <option value="">Selecciona…</option>
            {catalogo.tipos.map((t) => <option key={t}>{t}</option>)}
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
            <input type="date" min={hoy()} value={datos.fecha_programada} onChange={(e) => cambiar("fecha_programada", e.target.value)} />
          </Campo>
          <Campo etiqueta="Prioridad" error={visibles.prioridad}>
            <select value={datos.prioridad} onChange={(e) => cambiar("prioridad", e.target.value)}>
              {Object.entries(PRIORIDAD).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
            </select>
          </Campo>
        </div>
        <Campo etiqueta="Paquete asociado (opcional)" error={visibles.paquete_id} ayuda={paquete ? `Reservado por el paquete y aún sin usar: ${paquete.reservado.map((r) => `${r.material} ${r.restante}`).join(", ") || "nada"}. La tarea usa primero esa reserva.` : "Solo paquetes asignados a un cliente en esta sucursal."}>
          <select value={datos.paquete_id} onChange={(e) => cambiar("paquete_id", e.target.value)}>
            <option value="">Sin paquete</option>
            {catalogo.paquetes.map((p) => <option key={p.id} value={p.id}>{p.nombre} — {p.cliente}</option>)}
          </select>
        </Campo>

        <fieldset className="mapache-checks">
          <legend>Materiales necesarios</legend>
          {datos.materiales.map((l, i) => (
            <div className="mapache-linea" key={i}>
              <select aria-label={`Material ${i + 1}`} value={l.material_id} onChange={(e) => cambiarLinea(i, "material_id", e.target.value)}>
                <option value="">Material…</option>
                {catalogo.materiales.map((m) => <option key={m.id} value={m.id}>{m.nombre} (disp. {m.disponible} {m.unidad})</option>)}
              </select>
              <input aria-label={`Cantidad ${i + 1}`} inputMode="decimal" placeholder="Cantidad" value={l.cantidad} onChange={(e) => cambiarLinea(i, "cantidad", e.target.value)} />
              <button type="button" className="button" onClick={() => cambiar("materiales", datos.materiales.filter((_, j) => j !== i))}>Quitar</button>
            </div>
          ))}
          <button type="button" className="button" onClick={() => cambiar("materiales", [...datos.materiales, { material_id: "", cantidad: "" }])}>Agregar material</button>
          {visibles.materiales && <span className="field-error" role="alert">{visibles.materiales}</span>}
        </fieldset>

        <fieldset className="mapache-checks">
          <legend>Trabajador responsable</legend>
          <label className="check-row">
            <input type="radio" name="modo" checked={datos.modo_asignacion === "AUTOMATICA"} onChange={() => cambiar("modo_asignacion", "AUTOMATICA")} />
            Asignación automática (especialidad, disponibilidad y menor carga)
          </label>
          <label className="check-row">
            <input type="radio" name="modo" checked={datos.modo_asignacion === "MANUAL"} onChange={() => cambiar("modo_asignacion", "MANUAL")} />
            Elegir trabajador
          </label>
          <label className="check-row">
            <input type="radio" name="modo" checked={datos.modo_asignacion === "SIN_TRABAJADOR"} onChange={() => cambiar("modo_asignacion", "SIN_TRABAJADOR")} />
            Registrar sin trabajador (Pendiente de asignación)
          </label>
          {datos.modo_asignacion === "MANUAL" && (
            <div className="action-row">
              <span>{datos.trabajador ? <>Seleccionado: <strong>{datos.trabajador.nombre}</strong> ({datos.trabajador.especialidad}, {datos.trabajador.carga} tareas activas). Provisional hasta confirmar.</> : "Ningún trabajador seleccionado."}</span>
              <button type="button" className="button" onClick={() => setVista("trabajadores")}>Visualizar trabajador</button>
            </div>
          )}
          {visibles.trabajador_id && <span className="field-error" role="alert">{visibles.trabajador_id}</span>}
        </fieldset>

        {problema && !(problema.campo in VACIA) && <p className="form-message error" role="alert">{problema.mensaje}</p>}
        <div className="action-row">
          <button type="button" className="button" onClick={onCerrar}>Cancelar</button>
          <button className="button primary">Revisar y confirmar</button>
        </div>
      </form>
    </Modal>
  );
}

/* ===================== UC4.2 Consultar Estado de Tarea (Maya) ===================== */

const SIN_FILTROS = { estado: "", fecha_programada: "", trabajador_id: "" };
const fechaHora = (iso) => (iso ? new Date(iso).toLocaleString("es-BO", { dateStyle: "short", timeStyle: "short" }) : "—");

/**
 * Pasos 4 y 5: datos de la tarea, estado actual e historial de cambios de estado.
 * Extensión 3.a: la tarea ya no existe → avisa y vuelve a la lista.
 * Extensión 4.a: error al consultar → avisa y permite reintentar.
 */
function DetalleTarea({ id, onCerrar, onYaNoExiste }) {
  const [t, setT] = useState(null);
  const [error, setError] = useState("");
  const [noExiste, setNoExiste] = useState("");
  const recargar = useCallback(() => {
    setError("");
    return repo.detalleTarea(id).then(setT).catch((e) => {
      if (e.campo === "no_existe") setNoExiste(e.message); // 3.a
      else setError(e.message); // 4.a
    });
  }, [id]);
  useEffect(() => { recargar(); }, [recargar]);

  if (noExiste)
    return (
      <Modal title="Consultar estado de tarea" onClose={onYaNoExiste}>
        <p className="form-message error" role="alert">{noExiste}</p>
        <div className="action-row">
          <button type="button" className="button primary" onClick={onYaNoExiste}>Volver a la lista de tareas</button>
        </div>
      </Modal>
    );

  return (
    <Modal title={t ? `Tarea ${t.codigo}` : "Consultar estado de tarea"} onClose={onCerrar}>
      {error && (
        <div className="notice-box" role="alert">
          <p>No fue posible obtener la información de la tarea. {error}</p>
          <button type="button" className="button" onClick={recargar}>Volver a intentar</button>
        </div>
      )}
      {!t && !error && <p role="status">Consultando la tarea…</p>}
      {t && (
        <>
          <p className="friends-estado-actual">Estado actual: <EstadoTarea valor={t.estado_actual} /></p>
          <dl className="friends-resumen">
            <div><dt>Tipo de trabajo</dt><dd>{t.tipo_trabajo}</dd></div>
            <div><dt>Descripción</dt><dd>{t.descripcion}</dd></div>
            <div><dt>Ubicación</dt><dd>{t.ubicacion}</dd></div>
            <div><dt>Fecha programada</dt><dd>{fecha(t.fecha_programada)}</dd></div>
            <div><dt>Prioridad</dt><dd>{PRIORIDAD[t.prioridad] ?? t.prioridad}</dd></div>
            <div><dt>Trabajador asignado</dt><dd>{t.trabajador ?? "Sin trabajador (pendiente de asignación)"}</dd></div>
            <div><dt>Sucursal</dt><dd>{t.sucursal}</dd></div>
            {t.paquete && <div><dt>Paquete</dt><dd>{t.paquete}</dd></div>}
            <div>
              <dt>Materiales</dt>
              {/* Al completar se muestra también lo realmente usado (el resto se liberó al inventario). */}
              <dd>{t.materiales.length ? t.materiales.map((m) => {
                const linea = `${m.material}: ${m.cantidad} ${m.unidad ?? ""}`.trim();
                const usado = m.cantidad_usada ?? 0;
                return usado > 0 || t.estado === "COMPLETADO" ? `${linea} reservadas, ${usado} usadas` : linea;
              }).join(" · ") : "Ninguno"}</dd>
            </div>
          </dl>
          <h3>Historial de cambios de estado</h3>
          <Tabla
            filas={t.historial}
            vacio="Sin cambios de estado registrados."
            columnas={[
              { titulo: "Fecha y hora", valor: (h) => fechaHora(h.fecha) },
              { titulo: "Usuario", valor: (h) => h.usuario ?? "—" },
              {
                titulo: "Cambio",
                // una modificación sin cambio de estado (UC4.3) muestra solo el estado actual
                valor: (h) => (h.estado_anterior && h.estado_anterior !== h.estado_nuevo
                  ? <>{ESTADOS_TAREA[h.estado_anterior] ?? h.estado_anterior} → <EstadoTarea valor={h.estado_nuevo} /></>
                  : <EstadoTarea valor={h.estado_nuevo} />),
              },
              { titulo: "Motivo", valor: (h) => h.motivo ?? "—" },
            ]}
          />
          {t.historial.some((h) => h.sintetico) && (
            <p className="field-hint">Esta tarea viene de los datos de prueba: se muestra el estado con el que se cargó.</p>
          )}
        </>
      )}
      <div className="action-row">
        {t && <button type="button" className="button" onClick={recargar}>Actualizar estado</button>}
        <button type="button" className="button primary" onClick={onCerrar}>Volver a la lista</button>
      </div>
    </Modal>
  );
}

/**
 * Paso 2: lista de tareas a las que el perfil tiene acceso, con filtros por estado, fecha y
 * trabajador (el Trabajador solo ve las suyas). Paso 3: "Ver estado" abre el detalle.
 * acciones(t): botones extra por fila para los demás casos de uso (UC4.3, UC4.4).
 */
export function ConsultarTareas({ version = 0, acciones }) {
  const [filtros, setFiltros] = useState(SIN_FILTROS);
  const [seleccionada, setSeleccionada] = useState(null);
  const [aviso, setAviso] = useState("");
  const { datos: tareas, error, recargar } = useCarga(() => repo.consultarTareas(filtros), [filtros, version]);
  const { datos: opciones } = useCarga(() => repo.opcionesConsulta(), [version]);
  const hayFiltros = Object.values(filtros).some((v) => v !== "");
  const cambiar = (campo, valor) => { setFiltros({ ...filtros, [campo]: valor }); setAviso(""); };

  return (
    <div className="friends-consulta">
      <div className="action-row mapache-toolbar">
        <select className="inline-select" aria-label="Filtrar por estado" value={filtros.estado} onChange={(e) => cambiar("estado", e.target.value)}>
          <option value="">Todos los estados</option>
          {Object.entries(ESTADOS_TAREA).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
        </select>
        <input className="inline-select" type="date" aria-label="Filtrar por fecha programada" value={filtros.fecha_programada} onChange={(e) => cambiar("fecha_programada", e.target.value)} />
        {opciones?.trabajadores.length > 0 && (
          <select className="inline-select" aria-label="Filtrar por trabajador" value={filtros.trabajador_id} onChange={(e) => cambiar("trabajador_id", e.target.value)}>
            <option value="">Todos los trabajadores</option>
            {opciones.hay_sin_trabajador && <option value="SIN">Sin trabajador</option>}
            {opciones.trabajadores.map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}
          </select>
        )}
        {hayFiltros && <button type="button" className="button" onClick={() => setFiltros(SIN_FILTROS)}>Quitar filtros</button>}
        <button type="button" className="button" onClick={recargar}>Actualizar</button>
      </div>
      <Mensajes error={aviso || error} />
      {!tareas && !error && <p role="status">Cargando tareas…</p>}
      {tareas && tareas.length === 0 && (
        <div className="notice-box" role="status">
          {hayFiltros
            ? <p><strong>Ninguna tarea coincide con los filtros.</strong> Cambia o quita los filtros (2.a).</p>
            : <p><strong>No existen tareas disponibles para consultar</strong> (2.a).</p>}
        </div>
      )}
      {tareas && tareas.length > 0 && (
        <Tabla
          filas={tareas}
          vacio=""
          columnas={[
            { titulo: "Código", valor: (t) => t.codigo },
            { titulo: "Trabajo", valor: (t) => t.tipo_trabajo },
            { titulo: "Descripción", valor: (t) => t.descripcion },
            { titulo: "Fecha", valor: (t) => fecha(t.fecha_programada) },
            { titulo: "Prioridad", valor: (t) => PRIORIDAD[t.prioridad] },
            { titulo: "Estado", valor: (t) => <EstadoTarea valor={t.estado} /> },
            { titulo: "Trabajador", valor: (t) => t.trabajador ?? "—" },
            {
              titulo: "Acciones",
              valor: (t) => (
                <div className="action-row">
                  <button type="button" className="button" onClick={() => setSeleccionada(t.id)}>Ver estado</button>
                  {acciones?.(t)}
                </div>
              ),
            },
          ]}
        />
      )}
      {seleccionada && (
        <DetalleTarea
          id={seleccionada}
          onCerrar={() => { setSeleccionada(null); recargar(); }}
          onYaNoExiste={() => { setSeleccionada(null); setAviso("La tarea seleccionada ya no está disponible y no puede ser consultada."); recargar(); }}
        />
      )}
    </div>
  );
}

/* ============================ Pantalla ============================ */

/** Sucursales que el usuario gestiona (de los datos de prueba o de vivero-db, según el repositorio). */
function SelectorSucursal({ valor, onCambiar }) {
  const sucursales = useCarga(() => repo.catalogoTarea(valor), []).datos?.sucursales ?? [];
  return (
    <select value={valor} onChange={(e) => onCambiar(Number(e.target.value))}>
      {sucursales.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}
    </select>
  );
}

function PantallaTareas({ perfil }) {
  const puedeRegistrar = perfil.rol === "supervisor" || perfil.rol === "administrador";
  const [version, setVersion] = useState(0); // al registrar una tarea se vuelve a consultar la lista (UC4.2)
  const [modal, setModal] = useState(null);
  const [accionJose, setAccionJose] = useState(null); // UC4.3 (ModificarTarea.jsx)
  const [accionHugo, setAccionHugo] = useState(null);
  const [mensaje, setMensaje] = useState("");
  const [sucursalTrabajadores, setSucursalTrabajadores] = useState(perfil.sucursal_id ?? 1);

  return (
    <>
      <div className="action-row mapache-toolbar">
        {puedeRegistrar && <button className="button primary" onClick={() => { setMensaje(""); setModal("registrar"); }}>Registrar tarea</button>}
        {puedeRegistrar && <button className="button" onClick={() => setModal("trabajadores")}>Ver trabajadores</button>}
      </div>
      {!puedeRegistrar && (
        <p className="notice-box">Tu rol ({perfil.rol}) solo puede ver sus tareas asignadas. Registrar tareas y ver trabajadores es del Supervisor de la sucursal.</p>
      )}
      <Mensajes mensaje={mensaje} />
      <ConsultarTareas
        version={version}
        acciones={(t) => <>
          <BotonesTareaJose tarea={t} perfil={perfil} onAbrir={(accion) => { setMensaje(""); setAccionJose(accion); }} />
          <BotonesTareaHugo tarea={t} onAbrir={(accion) => { setMensaje(""); setAccionHugo(accion); }} />
        </>}
      />
      <AvisosEnviados key={mensaje} />
      {puedeRegistrar && <BitacoraRetiroTareas version={version} />}
      {accionHugo && (
        <ModalTareaHugo accion={accionHugo} onCerrar={() => setAccionHugo(null)} onHecho={(texto) => { setAccionHugo(null); setMensaje(texto); setVersion((v) => v + 1); }} />
      )}
      {accionJose && (
        <ModalTareaJose accion={accionJose} onCerrar={() => setAccionJose(null)} onHecho={(texto) => { setAccionJose(null); setMensaje(texto); setVersion((v) => v + 1); }} />
      )}
      {modal === "registrar" && (
        <RegistrarTarea perfil={perfil} onCerrar={() => setModal(null)} onHecho={(texto) => { setModal(null); setMensaje(texto); setVersion((v) => v + 1); }} />
      )}
      {modal === "trabajadores" && (
        <Modal title="Trabajadores de la sucursal" onClose={() => setModal(null)}>
          {perfil.rol === "administrador" && (
            <Campo etiqueta="Sucursal">
              <SelectorSucursal valor={sucursalTrabajadores} onCambiar={setSucursalTrabajadores} />

            </Campo>
          )}
          <VisualizarTrabajadores key={sucursalTrabajadores} sucursalId={sucursalTrabajadores} fechaProgramada={dia(0)} />
        </Modal>
      )}
    </>
  );
}

/** Notificaciones generadas en modo de prueba (evidencia de HU-4.1c y HU-6.4b). */
export function AvisosEnviados() {
  const { datos: avisos, recargar } = useCarga(() => repo.listarNotificaciones(), []);
  const [mensaje, setMensaje] = useState("");
  if (!avisos?.length) return null;
  const pendientes = avisos.filter((a) => a.estado === "PENDIENTE").length;
  return (
    <details className="friends-avisos">
      <summary>Notificaciones enviadas ({avisos.length}{pendientes ? `, ${pendientes} pendientes` : ""})</summary>
      {pendientes > 0 && (
        <button className="button" onClick={async () => { setMensaje(`Reenviadas: ${await repo.reenviarPendientes()}`); recargar(); }}>Reenviar pendientes</button>
      )}
      <Mensajes mensaje={mensaje} />
      <Tabla
        filas={avisos}
        vacio=""
        columnas={[
          { titulo: "Para", valor: (a) => `${a.destinatario} (${a.destinatario_tipo.toLowerCase()})` },
          { titulo: "Mensaje", valor: (a) => a.mensaje },
          { titulo: "Estado", valor: (a) => <span className={`status-badge ${a.estado === "ENVIADA" ? "ok" : "off"}`}>{a.estado === "ENVIADA" ? "Enviada" : "Pendiente"}</span> },
        ]}
      />
    </details>
  );
}

export default function Tareas() {
  return (
    <MarcoFriends titulo="Asignación de tareas" descripcion="Registrar tarea (UC4.1), consultar estado de tarea (UC4.2) y visualizar trabajadores de la sucursal (UC4.5).">
      {(perfil) => perfil.rol === "cliente"
        ? <p className="notice-box">El Cliente puede consultar el <a href="#tareas/paquete">catálogo de paquetes</a>.</p>
        : <PantallaTareas perfil={perfil} />}
    </MarcoFriends>
  );
}
