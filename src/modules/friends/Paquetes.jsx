/* Módulo 6 · Paquetes de decoración (Grupo Friends)
 * Parte de Mayerli Quinteros Silva: UC6.4 Modificar Paquete
 *   HU-6.4a: paquete Disponible → recalcula costo y precio, sin reservas ni cotización.
 *   HU-6.4b: paquete asignado → ajusta reservas, nueva cotización, aviso al Cliente y auditoría.
 * Crear (UC6.1), personalizado (UC6.2), catálogo (UC6.3), eliminar (UC6.5) y asignar (UC6.6)
 * los agregan los demás integrantes en esta misma pantalla. */
import { useEffect, useState } from "react";
import Modal from "../../components/Modal.jsx";
import { Campo, Mensajes, Tabla, useCarga } from "../mapache/Marco.jsx";
import { MarcoFriends } from "./MarcoFriends.jsx";
import { AvisosEnviados } from "./Tareas.jsx";
import { repoFriends as repo } from "./repoFriends.js";
import { ESTADOS_ASIGNADOS, ESTADOS_PAQUETE, bs, fecha, hoy, validarCambiosPaquete } from "./reglas.js";

const TIPOS_ELEMENTO = { PLANTA: "Planta", MATERIAL: "Material", SERVICIO: "Servicio" };
const LISTA_DE = { PLANTA: "plantas", MATERIAL: "materiales", SERVICIO: "servicios" };

export function EstadoPaquete({ valor }) {
  return <span className={`status-badge ${valor === "DISPONIBLE" ? "ok" : "off"}`}>{ESTADOS_PAQUETE[valor] ?? valor}</span>;
}
const porcentaje = (v) => `${v > 0 ? "+" : ""}${Math.round(v * 1000) / 10} %`;

/* ============================ Detalle (paso 3) ============================ */

function DetallePaquete({ id, onModificar, onCerrar }) {
  const { datos: p, error } = useCarga(() => repo.detallePaquete(id), [id]);
  return (
    <Modal title={p ? p.nombre : "Paquete"} onClose={onCerrar}>
      <Mensajes error={error} />
      {!p && !error && <p role="status">Cargando…</p>}
      {p && (
        <>
          <p>
            <EstadoPaquete valor={p.estado} /> · {p.tipo_evento} · {p.estilo}
            {p.cliente && <> · Cliente: <strong>{p.cliente}</strong> · {p.sucursal} · Entrega {fecha(p.fecha_entrega)}</>}
          </p>
          <p>{p.especificaciones}</p>
          <p>Costo referencial <strong>{bs(p.costo_referencial)}</strong> · Precio <strong>{bs(p.precio)}</strong> · Versión {p.version}</p>
          <h3>Elementos</h3>
          <Tabla
            filas={p.elementos.map((e, i) => ({ ...e, id: i }))}
            vacio="Sin elementos."
            columnas={[
              { titulo: "Tipo", valor: (e) => TIPOS_ELEMENTO[e.tipo] },
              { titulo: "Elemento", valor: (e) => e.nombre },
              { titulo: "Cantidad", valor: (e) => e.cantidad },
              { titulo: "Costo unitario", valor: (e) => bs(e.costo) },
              { titulo: "Subtotal", valor: (e) => bs(e.costo * e.cantidad) },
            ]}
          />
          {p.reservas.length > 0 && (
            <>
              <h3>Reservas de material</h3>
              <Tabla
                filas={p.reservas}
                vacio=""
                columnas={[
                  { titulo: "Material", valor: (r) => r.material },
                  { titulo: "Reservado", valor: (r) => r.cantidad },
                  { titulo: "Consumido", valor: (r) => r.consumida },
                  { titulo: "Liberado", valor: (r) => r.liberada ?? 0 },
                  { titulo: "Estado", valor: (r) => r.estado.toLowerCase() },
                ]}
              />
            </>
          )}
          {p.cotizaciones.length > 0 && (
            <>
              <h3>Cotizaciones</h3>
              <Tabla
                filas={p.cotizaciones}
                vacio=""
                columnas={[
                  { titulo: "Código", valor: (c) => c.codigo },
                  { titulo: "Precio", valor: (c) => bs(c.precio) },
                  { titulo: "Estado", valor: (c) => c.estado.replaceAll("_", " ").toLowerCase() },
                  { titulo: "Fecha", valor: (c) => fecha(c.fecha) },
                ]}
              />
            </>
          )}
          {p.auditoria.length > 0 && (
            <>
              <h3>Auditoría de modificaciones</h3>
              <Tabla
                filas={p.auditoria}
                vacio=""
                columnas={[
                  { titulo: "Fecha", valor: (a) => new Date(a.fecha).toLocaleString("es-BO") },
                  { titulo: "Usuario", valor: (a) => a.usuario },
                  { titulo: "Cambio", valor: (a) => `Precio ${bs(a.cambios.antes.precio)} → ${bs(a.cambios.despues.precio)}; costo ${bs(a.cambios.antes.costo)} → ${bs(a.cambios.despues.costo)}` },
                  { titulo: "Motivo", valor: (a) => (a.cambios.motivo ?? "—") + (a.cambios.durante_ejecucion ? " (durante la ejecución)" : "") },
                ]}
              />
            </>
          )}
        </>
      )}
      <div className="action-row">
        <button className="button" onClick={onCerrar}>Cerrar</button>
        {p && <button className="button primary" onClick={() => onModificar(p)}>Modificar</button>}
      </div>
    </Modal>
  );
}

/* ============================ UC6.4 Modificar Paquete ============================ */

function ModificarPaquete({ paquete, onHecho, onCerrar }) {
  const asignado = ESTADOS_ASIGNADOS.includes(paquete.estado);
  const enEjecucion = paquete.estado === "EN_EJECUCION";
  const { datos: catalogo } = useCarga(() => repo.catalogoElementos(), []);
  const [datos, setDatos] = useState({
    nombre: paquete.nombre,
    especificaciones: paquete.especificaciones ?? "",
    precio: String(paquete.precio),
    fecha_entrega: paquete.fecha_entrega ?? "",
    motivo: "",
    elementos: paquete.elementos.map(({ tipo, ref_id, cantidad }) => ({ tipo, ref_id: String(ref_id), cantidad: String(cantidad) })),
  });
  const [vista, setVista] = useState(null); // resultado de previsualizarCambios
  const [confirmaAumento, setConfirmaAumento] = useState(false);
  const [problema, setProblema] = useState(null);
  const [ocupado, setOcupado] = useState(false);

  const errores = validarCambiosPaquete(datos, { enEjecucion, asignado });
  if (asignado && datos.fecha_entrega && datos.fecha_entrega < hoy()) errores.fecha_entrega = "La fecha de entrega no puede ser anterior a hoy.";

  // Pasos 6 y 7: cada cambio recalcula costo, precio sugerido y reservas (sin guardar nada).
  useEffect(() => {
    let vigente = true;
    repo.previsualizarCambios(paquete.id, datos).then((v) => vigente && setVista(v)).catch((e) => vigente && setProblema({ mensaje: e.message }));
    return () => { vigente = false; };
  }, [paquete.id, datos.elementos]); // eslint-disable-line react-hooks/exhaustive-deps

  const cambiar = (campo, valor) => { setDatos({ ...datos, [campo]: valor }); setProblema(null); };
  const cambiarElemento = (i, campo, valor) =>
    cambiar("elementos", datos.elementos.map((el, j) => (j === i ? { ...el, [campo]: valor, ...(campo === "tipo" ? { ref_id: "" } : {}) } : el)));

  async function guardar(e) {
    e.preventDefault();
    if (Object.keys(errores).length) { setProblema({ mensaje: Object.values(errores)[0] }); return; }
    setOcupado(true);
    setProblema(null);
    try {
      const r = await repo.modificarPaquete(paquete.id, datos, { version: paquete.version, confirmaAumento });
      const partes = [`Paquete «${r.paquete.nombre}» actualizado (costo ${bs(r.costo_anterior)} → ${bs(r.costo_nuevo)}, precio ${bs(r.paquete.precio)})`];
      const liberado = r.reservas.filter((x) => x.liberar > 0).map((x) => `${x.material} −${x.liberar}`);
      const reservado = r.reservas.filter((x) => x.reservar > 0).map((x) => `${x.material} +${x.reservar}`);
      if (liberado.length) partes.push(`reservas liberadas: ${liberado.join(", ")}`);
      if (reservado.length) partes.push(`nuevas reservas: ${reservado.join(", ")}`);
      if (r.cotizacion) partes.push(`nueva cotización ${r.cotizacion.codigo} enviada al cliente`);
      else partes.push("el catálogo ya muestra el nuevo precio");
      onHecho(`${partes.join("; ")}.`);
    } catch (err) {
      setProblema({ campo: err.campo, mensaje: err.message });
    } finally {
      setOcupado(false);
    }
  }

  const precio = Number(String(datos.precio).replace(",", "."));
  return (
    <Modal title={`Modificar «${paquete.nombre}»`} onClose={onCerrar}>
      <form onSubmit={guardar} noValidate>
        <p>
          <EstadoPaquete valor={paquete.estado} />{" "}
          {asignado
            ? <>Asignado a <strong>{paquete.cliente}</strong>: al guardar se ajustan las reservas y se envía una nueva cotización.</>
            : "Paquete del catálogo: se actualiza el catálogo, sin reservas ni cotizaciones (extensión 2.a)."}
        </p>
        <Campo etiqueta="Nombre" error={errores.nombre}>
          <input value={datos.nombre} maxLength={120} onChange={(e) => cambiar("nombre", e.target.value)} />
        </Campo>
        <Campo etiqueta="Especificaciones" error={errores.especificaciones}>
          <textarea value={datos.especificaciones} maxLength={1000} onChange={(e) => cambiar("especificaciones", e.target.value)} />
        </Campo>
        {asignado && (
          <Campo etiqueta="Fecha de entrega" error={errores.fecha_entrega}>
            <input type="date" min={hoy()} value={datos.fecha_entrega} onChange={(e) => cambiar("fecha_entrega", e.target.value)} />
          </Campo>
        )}

        <fieldset className="mapache-checks">
          <legend>Plantas, materiales y servicios</legend>
          {datos.elementos.map((el, i) => (
            <div className="mapache-linea friends-elemento" key={i}>
              <select aria-label={`Tipo ${i + 1}`} value={el.tipo} onChange={(e) => cambiarElemento(i, "tipo", e.target.value)}>
                {Object.entries(TIPOS_ELEMENTO).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
              </select>
              <select aria-label={`Elemento ${i + 1}`} value={el.ref_id} onChange={(e) => cambiarElemento(i, "ref_id", e.target.value)}>
                <option value="">Selecciona…</option>
                {(catalogo?.[LISTA_DE[el.tipo]] ?? []).map((x) => <option key={x.id} value={x.id}>{x.nombre} ({bs(x.costo)})</option>)}
              </select>
              <input aria-label={`Cantidad ${i + 1}`} inputMode="decimal" value={el.cantidad} onChange={(e) => cambiarElemento(i, "cantidad", e.target.value)} />
              <button type="button" className="button" onClick={() => cambiar("elementos", datos.elementos.filter((_, j) => j !== i))}>Quitar</button>
            </div>
          ))}
          <button type="button" className="button" onClick={() => cambiar("elementos", [...datos.elementos, { tipo: "PLANTA", ref_id: "", cantidad: "1" }])}>Agregar elemento</button>
          {errores.elementos && <span className="field-error" role="alert">{errores.elementos}</span>}
        </fieldset>

        {vista && (
          <div className="notice-box" aria-live="polite">
            <p>
              Costo referencial: {bs(vista.costo_anterior)} → <strong>{bs(vista.costo_nuevo)}</strong> ({porcentaje(vista.variacion)}) ·
              Precio sugerido manteniendo el margen: <strong>{bs(vista.precio_sugerido)}</strong>{" "}
              <button type="button" className="text-button" onClick={() => cambiar("precio", vista.precio_sugerido.toFixed(2))}>Usar precio sugerido</button>
            </p>
            {vista.alerta_aumento && (
              <label className="check-row friends-alerta">
                <input type="checkbox" checked={confirmaAumento} onChange={(e) => setConfirmaAumento(e.target.checked)} />
                El costo aumenta más del 10 %. Revisé el cambio y deseo continuar{asignado ? " (el Cliente recibirá la nueva cotización para aprobarla)" : ""}.
              </label>
            )}
            {vista.reservas.length > 0 && (
              <Tabla
                clave="material_id"
                filas={vista.reservas.map((r) => ({ ...r, _clase: r.falta > 0 || r.bajo_minimo ? "mapache-bajo" : "" }))}
                vacio=""
                columnas={[
                  { titulo: "Material", valor: (r) => r.material },
                  { titulo: "Reservado", valor: (r) => `${r.antes} → ${r.despues} ${r.unidad}` },
                  { titulo: "Ya consumido / en tareas", valor: (r) => `${r.consumido} / ${r.usado_por_tareas}` },
                  { titulo: "Liberar", valor: (r) => r.liberar || "—" },
                  { titulo: "Reservar", valor: (r) => r.reservar || "—" },
                  { titulo: "Disponible", valor: (r) => (r.falta > 0 ? `${r.disponible} (faltan ${r.falta})` : r.bajo_minimo ? `mínimo ${r.minimo}` : r.disponible) },
                ]}
              />
            )}
          </div>
        )}

        <Campo etiqueta="Precio del paquete (Bs)" error={errores.precio}>
          <input inputMode="decimal" value={datos.precio} onChange={(e) => cambiar("precio", e.target.value)} />
        </Campo>
        {vista && Number.isFinite(precio) && precio > 0 && precio < vista.costo_nuevo && (
          <p className="field-hint">Aviso: el precio es menor que el costo referencial (D-08: falta decidir si requiere autorización).</p>
        )}
        {enEjecucion && (
          <Campo etiqueta="Motivo o solicitud del Cliente (obligatorio en ejecución)" error={datos.motivo ? "" : errores.motivo}>
            <textarea value={datos.motivo} maxLength={500} onChange={(e) => cambiar("motivo", e.target.value)} />
          </Campo>
        )}

        <Mensajes error={problema?.mensaje} />
        <div className="action-row">
          {/* 8.a: cancelar deja el paquete como estaba */}
          <button type="button" className="button" onClick={onCerrar}>Cancelar cambios</button>
          <button className="button primary" disabled={ocupado || (vista?.alerta_aumento && !confirmaAumento)}>{ocupado ? "Guardando…" : "Confirmar cambios"}</button>
        </div>
      </form>
    </Modal>
  );
}

/* ============================ Pantalla ============================ */

function PantallaPaquetes({ perfil }) {
  const { datos: paquetes, error, recargar } = useCarga(() => repo.listarPaquetes(), []);
  const [modal, setModal] = useState(null);
  const [mensaje, setMensaje] = useState("");
  const [filtro, setFiltro] = useState("todos");
  const visibles = (paquetes ?? []).filter((p) => filtro === "todos" || (filtro === "asignados" ? ESTADOS_ASIGNADOS.includes(p.estado) : p.estado === "DISPONIBLE"));

  if (error)
    return <p className="notice-box" role="alert">{error} Elige «Andrea Salazar Ríos — Diseñador» en «Probar como». (Rol actual: {perfil.rol})</p>;
  return (
    <>
      <div className="action-row mapache-toolbar">
        <select className="inline-select" aria-label="Filtrar paquetes" value={filtro} onChange={(e) => setFiltro(e.target.value)}>
          <option value="todos">Todos los paquetes</option>
          <option value="disponibles">Disponibles (catálogo)</option>
          <option value="asignados">Asignados a clientes</option>
        </select>
      </div>
      <Mensajes mensaje={mensaje} />
      {!paquetes && <p role="status">Cargando paquetes…</p>}
      {paquetes && (
        <Tabla
          filas={visibles}
          vacio="No hay paquetes con ese filtro."
          columnas={[
            { titulo: "Paquete", valor: (p) => p.nombre },
            { titulo: "Evento", valor: (p) => p.tipo_evento },
            { titulo: "Estado", valor: (p) => <EstadoPaquete valor={p.estado} /> },
            { titulo: "Cliente", valor: (p) => p.cliente ?? "—" },
            { titulo: "Costo ref.", valor: (p) => bs(p.costo_referencial) },
            { titulo: "Precio", valor: (p) => bs(p.precio) },
            { titulo: "Entrega", valor: (p) => fecha(p.fecha_entrega) },
            {
              titulo: "Acciones",
              valor: (p) => (
                <div className="action-row">
                  <button className="button" onClick={() => setModal({ tipo: "detalle", id: p.id })}>Ver detalle</button>
                  <button className="button primary" onClick={() => { setMensaje(""); setModal({ tipo: "modificar", paquete: p }); }}>Modificar</button>
                </div>
              ),
            },
          ]}
        />
      )}
      <AvisosEnviados key={mensaje} />
      {modal?.tipo === "detalle" && (
        <DetallePaquete id={modal.id} onCerrar={() => setModal(null)} onModificar={(p) => setModal({ tipo: "modificar", paquete: p })} />
      )}
      {modal?.tipo === "modificar" && (
        <ModificarPaquete
          paquete={modal.paquete}
          onCerrar={() => setModal(null)}
          onHecho={(texto) => { setModal(null); setMensaje(texto); recargar(); }}
        />
      )}
    </>
  );
}

export default function Paquetes() {
  return (
    <MarcoFriends titulo="Paquetes de decoración" descripcion="Modificar paquete (UC6.4): recálculo de costo y precio, reservas, nueva cotización y auditoría.">
      {(perfil) => <PantallaPaquetes perfil={perfil} />}
    </MarcoFriends>
  );
}
