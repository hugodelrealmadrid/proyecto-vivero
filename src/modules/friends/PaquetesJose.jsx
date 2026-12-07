/* Módulo 6 · Paquetes de decoración (Grupo Friends)
 * Parte de José Manuel Yanarico Quispe:
 *   UC6.2 Crear Paquete Personalizado  → PaquetePersonalizado   (HU-6.2a datos y cliente, HU-6.2b reserva y cotización)
 *   UC6.6 Asignar Paquete a Cliente/Proyecto → AsignarPaquete   (HU-6.6a)
 *                                            → AprobarCotizacion (HU-6.6b)
 * La pantalla «Paquetes de decoración» (Paquetes.jsx) usa BarraPaqueteJose, BotonesPaqueteJose y
 * ModalPaqueteJose. Lógica: operacionesJose.js · Reglas: reglasJose.js · Pruebas: tests/friends-jose.test.js */
import { useEffect, useState } from "react";
import Modal from "../../components/Modal.jsx";
import { Campo, Mensajes, Tabla, useCarga } from "../mapache/Marco.jsx";
import { repoFriends as repo } from "./repoFriends.js";
import { bs, fecha, hoy } from "./reglas.js";
import { validarAprobacion, validarAsignacion, validarPaquetePersonalizado } from "./reglasJose.js";

const TIPOS_ELEMENTO = { PLANTA: "Planta", MATERIAL: "Material", SERVICIO: "Servicio" };
const LISTA_DE = { PLANTA: "plantas", MATERIAL: "materiales", SERVICIO: "servicios" };
const nuevaClave = () => crypto.randomUUID(); // la base exige un uuid como clave de reintento

/** Texto de una fila de auditoría de paquete (sirve para crear, asignar, aprobar, modificar o eliminar). */
export function resumenAuditoriaPaquete(a) {
  const c = a.cambios ?? {};
  if (c.accion === "APROBAR_COTIZACION") return `Cotización ${c.cotizacion} aprobada (Cotizado → Aceptado). Evidencia: ${c.evidencia}`;
  if (c.accion === "ASIGNAR") return `Asignado a ${c.despues?.cliente}${c.despues?.proyecto ? ` (proyecto ${c.despues.proyecto})` : ""}, entrega ${fecha(c.despues?.fecha_entrega)}`;
  if (c.accion === "ACTUALIZAR_VINCULO") return `Vínculo actualizado: entrega ${fecha(c.despues?.fecha_entrega)}, ${c.despues?.ubicacion}`;
  if (a.accion === "INSERT") return c.personalizado ? `Paquete personalizado ${c.despues?.codigo ?? ""} creado para ${c.despues?.cliente ?? "un cliente"}` : "Paquete creado";
  if (a.accion === "DELETE") return "Paquete eliminado";
  if (c.antes?.precio != null && c.despues?.precio != null)
    return `Precio ${bs(c.antes.precio)} → ${bs(c.despues.precio)}; costo ${bs(c.antes.costo)} → ${bs(c.despues.costo)}`;
  return "Cambio registrado";
}

/* ============================ Botones en la pantalla de paquetes ============================ */

export function BarraPaqueteJose({ onAbrir }) {
  return <button type="button" className="button" onClick={() => onAbrir({ tipo: "personalizado" })}>Paquete personalizado</button>;
}

/** Botones de la fila: asignar (catálogo o paquete ya asignado), aprobar la cotización o reenviarla. */
export function BotonesPaqueteJose({ paquete, onAbrir, onReenviar }) {
  const ultima = paquete.cotizaciones?.at(-1);
  return (
    <>
      {["DISPONIBLE", "COTIZADO"].includes(paquete.estado) && (
        <button type="button" className="button" onClick={() => onAbrir({ tipo: "asignar", id: paquete.id })}>
          {paquete.estado === "DISPONIBLE" ? "Asignar a cliente" : "Editar vínculo"}
        </button>
      )}
      {paquete.estado === "COTIZADO" && (
        <button type="button" className="button primary" onClick={() => onAbrir({ tipo: "aprobar", id: paquete.id })}>Aprobar cotización</button>
      )}
      {ultima?.estado === "PENDIENTE_REENVIO" && (
        <button type="button" className="button" onClick={() => onReenviar(paquete.id)}>Reenviar cotización</button>
      )}
    </>
  );
}

export function ModalPaqueteJose({ accion, onCerrar, onHecho }) {
  if (accion.tipo === "personalizado") return <PaquetePersonalizado onCerrar={onCerrar} onHecho={onHecho} />;
  if (accion.tipo === "asignar") return <AsignarPaquete id={accion.id} onCerrar={onCerrar} onHecho={onHecho} />;
  return <AprobarCotizacion id={accion.id} onCerrar={onCerrar} onHecho={onHecho} />;
}

/** HU-6.2b: reenvía la cotización pendiente sin repetir reservas. Devuelve el mensaje para la pantalla. */
export async function reenviarCotizacionJose(id) {
  const r = await repo.reenviarCotizacion(id);
  return r.reenviada ? `Cotización ${r.codigo} reenviada al cliente. No se repitieron las reservas.` : `No se pudo reenviar la cotización ${r.codigo}: sigue pendiente de reenvío.`;
}

/* ============================ Piezas comunes ============================ */

function TablaReservas({ reservas }) {
  if (!reservas.length) return <p className="field-hint">Este paquete no reserva materiales.</p>;
  return (
    <Tabla
      clave="material_id"
      filas={reservas.map((r) => ({ ...r, _clase: r.falta > 0 ? "mapache-bajo" : "" }))}
      vacio=""
      columnas={[
        { titulo: "Material", valor: (r) => r.material },
        { titulo: "A reservar", valor: (r) => `${r.cantidad} ${r.unidad}` },
        { titulo: "Disponible", valor: (r) => (r.falta > 0 ? `${r.disponible} (faltan ${r.falta})` : r.disponible) },
      ]}
    />
  );
}

/* ============================ UC6.2 Paquete personalizado ============================ */

const VACIO = {
  nombre: "", tipo_evento: "", cliente_id: "", sucursal_id: "", ubicacion: "", fecha_entrega: "", descripcion: "", precio: "",
  elementos: [{ tipo: "PLANTA", ref_id: "", cantidad: "1" }],
};

function PaquetePersonalizado({ onHecho, onCerrar }) {
  const [datos, setDatos] = useState(VACIO);
  const [busqueda, setBusqueda] = useState("");
  const [tocado, setTocado] = useState({});
  const [vista, setVista] = useState("formulario"); // formulario | confirmar
  const [previa, setPrevia] = useState(null); // costo y reservas (sin guardar)
  const [problema, setProblema] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const [clave] = useState(() => nuevaClave()); // un reintento no duplica el paquete ni las reservas
  const { datos: catalogo } = useCarga(() => repo.catalogoElementos(), []);
  const { datos: clientes } = useCarga(() => repo.buscarClientes(busqueda), [busqueda]);
  const { datos: sucursales } = useCarga(() => repo.sucursalesParaPaquetes(), []);

  useEffect(() => {
    if (sucursales && !datos.sucursal_id) setDatos((d) => ({ ...d, sucursal_id: String(sucursales.sucursal_id ?? "") }));
  }, [sucursales]); // eslint-disable-line react-hooks/exhaustive-deps

  // Costo referencial y disponibilidad de materiales a medida que se arma el paquete (HU-6.2a / HU-6.2b).
  useEffect(() => {
    let vigente = true;
    repo.previsualizarPersonalizado({ elementos: datos.elementos, sucursal_id: datos.sucursal_id }).then((v) => vigente && setPrevia(v)).catch(() => {});
    return () => { vigente = false; };
  }, [datos.elementos, datos.sucursal_id]);

  const errores = validarPaquetePersonalizado(datos, hoy());
  const visibles = Object.fromEntries(Object.entries(errores).filter(([campo]) => tocado[campo]));
  if (problema?.campo && problema.campo in VACIO && !visibles[problema.campo]) visibles[problema.campo] = problema.mensaje;
  const cliente = clientes?.find((c) => String(c.id) === String(datos.cliente_id));
  const sucursal = sucursales?.sucursales.find((s) => String(s.id) === String(datos.sucursal_id));

  const cambiar = (campo, valor) => {
    setDatos({ ...datos, [campo]: valor });
    setTocado({ ...tocado, [campo]: true });
    setProblema(null);
  };
  const cambiarElemento = (i, campo, valor) =>
    cambiar("elementos", datos.elementos.map((el, j) => (j === i ? { ...el, [campo]: valor, ...(campo === "tipo" ? { ref_id: "" } : {}) } : el)));
  const nombreElemento = (el) => catalogo?.[LISTA_DE[el.tipo]]?.find((x) => String(x.id) === String(el.ref_id))?.nombre ?? "—";

  function revisar(e) {
    e.preventDefault();
    setTocado(Object.fromEntries(Object.keys(VACIO).map((c) => [c, true])));
    if (Object.keys(errores).length) return; // no continúa hasta corregir
    setVista("confirmar");
  }

  async function confirmar(confirmaPrecioBajo = false) {
    setOcupado(true);
    setProblema(null);
    try {
      const r = await repo.crearPaquetePersonalizado(datos, { clave, confirmaPrecioBajo });
      const partes = [`Paquete personalizado ${r.paquete.codigo} «${r.paquete.nombre}» creado para ${r.paquete.cliente} (estado Cotizado, no se publica en el catálogo)`];
      if (r.reservas.length) partes.push(`materiales reservados: ${r.reservas.map((x) => `${x.material} ${x.cantidad}`).join(", ")}`);
      partes.push(r.notificacion === "ENVIADA" ? `cotización ${r.cotizacion.codigo} enviada al cliente` : `la cotización ${r.cotizacion.codigo} quedó pendiente de reenvío (las reservas no se repiten)`);
      onHecho(`${partes.join("; ")}.`);
    } catch (err) {
      setProblema({ campo: err.campo, mensaje: err.message, datos: err.datos });
      if (err.campo !== "precio_bajo") setVista("formulario");
    } finally {
      setOcupado(false);
    }
  }

  if (vista === "confirmar")
    return (
      <Modal title="Confirmar paquete personalizado" onClose={onCerrar}>
        <dl className="friends-resumen">
          <div><dt>Paquete</dt><dd>{datos.nombre}{datos.tipo_evento && <> · {datos.tipo_evento}</>}</dd></div>
          <div><dt>Cliente</dt><dd>{cliente?.nombre}</dd></div>
          <div><dt>Ubicación</dt><dd>{datos.ubicacion}</dd></div>
          <div><dt>Fecha del evento</dt><dd>{fecha(datos.fecha_entrega)}</dd></div>
          <div><dt>Sucursal de materiales</dt><dd>{sucursal?.nombre}</dd></div>
          <div><dt>Componentes</dt><dd>{datos.elementos.map((el) => `${nombreElemento(el)} ×${el.cantidad}`).join(" · ")}</dd></div>
          <div><dt>Costo referencial</dt><dd>{bs(previa?.costo)}</dd></div>
          <div><dt>Precio al cliente</dt><dd><strong>{bs(Number(String(datos.precio).replace(",", ".")))}</strong></dd></div>
        </dl>
        <h3>Reserva de materiales</h3>
        <TablaReservas reservas={previa?.reservas ?? []} />
        <p className="field-hint">Al confirmar se guardan juntos el paquete (estado Cotizado), la reserva de materiales y el envío de la cotización al cliente (todo o nada). No implica aceptación, cobro ni ejecución.</p>
        {problema?.campo === "precio_bajo" ? (
          <div className="notice-box" role="alert">
            <p>{problema.mensaje}</p>
            <div className="action-row">
              <button type="button" className="button" onClick={() => { setProblema(null); setVista("formulario"); }}>Modificar el precio</button>
              <button type="button" className="button primary" disabled={ocupado} onClick={() => confirmar(true)}>Mantener el precio y continuar</button>
            </div>
          </div>
        ) : (
          <>
            <Mensajes error={problema?.mensaje} />
            <div className="action-row">
              <button type="button" className="button" onClick={() => setVista("formulario")}>Volver a editar</button>
              <button type="button" className="button" onClick={onCerrar}>Cancelar</button>
              <button type="button" className="button primary" disabled={ocupado} onClick={() => confirmar()}>{ocupado ? "Guardando…" : "Confirmar y enviar cotización"}</button>
            </div>
          </>
        )}
      </Modal>
    );

  return (
    <Modal title="Crear paquete personalizado" onClose={onCerrar}>
      <form onSubmit={revisar} noValidate>
        <p className="field-hint">Paquete a medida para un cliente: queda «Cotizado», con código único, y no se publica en el catálogo general.</p>
        <Campo etiqueta="Nombre del paquete" error={visibles.nombre}>
          <input value={datos.nombre} maxLength={120} onChange={(e) => cambiar("nombre", e.target.value)} autoFocus />
        </Campo>

        <fieldset className="mapache-checks">
          <legend>Cliente</legend>
          <label className="form-field">
            Buscar cliente
            <input type="search" placeholder="Escribe parte del nombre…" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
          </label>
          <Campo etiqueta="Cliente" error={visibles.cliente_id} ayuda={clientes && clientes.length === 0 ? "No hay clientes con ese nombre: el cliente debe existir." : ""}>
            <select value={datos.cliente_id} onChange={(e) => cambiar("cliente_id", e.target.value)}>
              <option value="">Selecciona…</option>
              {(clientes ?? []).map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
            </select>
          </Campo>
        </fieldset>

        <Campo etiqueta="Ubicación del evento" error={visibles.ubicacion}>
          <input value={datos.ubicacion} maxLength={200} onChange={(e) => cambiar("ubicacion", e.target.value)} />
        </Campo>
        <div className="friends-dos-columnas">
          <Campo etiqueta="Fecha del evento" error={visibles.fecha_entrega}>
            <input type="date" min={hoy()} value={datos.fecha_entrega} onChange={(e) => cambiar("fecha_entrega", e.target.value)} />
          </Campo>
          <Campo etiqueta="Tipo de evento (opcional)" error={visibles.tipo_evento}>
            <input value={datos.tipo_evento} maxLength={60} placeholder="Boda, graduación…" onChange={(e) => cambiar("tipo_evento", e.target.value)} />
          </Campo>
        </div>
        {sucursales?.sucursales.length > 1 && (
          <Campo etiqueta="Sucursal que provee los materiales" error={visibles.sucursal_id}>
            <select value={datos.sucursal_id} onChange={(e) => cambiar("sucursal_id", e.target.value)}>
              {sucursales.sucursales.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}
            </select>
          </Campo>
        )}
        <Campo etiqueta="Especificaciones (opcional)" error={visibles.descripcion}>
          <textarea value={datos.descripcion} maxLength={1000} onChange={(e) => cambiar("descripcion", e.target.value)} />
        </Campo>

        <fieldset className="mapache-checks">
          <legend>Componentes y servicios</legend>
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
          <button type="button" className="button" onClick={() => cambiar("elementos", [...datos.elementos, { tipo: "PLANTA", ref_id: "", cantidad: "1" }])}>Agregar componente</button>
          {visibles.elementos && <span className="field-error" role="alert">{visibles.elementos}</span>}
        </fieldset>

        {previa && (
          <div className="notice-box" aria-live="polite">
            <p>Costo referencial (sin cargos duplicados): <strong>{bs(previa.costo)}</strong></p>
            {previa.reservas.length > 0 && <TablaReservas reservas={previa.reservas} />}
          </div>
        )}
        <Campo etiqueta="Precio al cliente (Bs)" error={visibles.precio}>
          <input inputMode="decimal" value={datos.precio} onChange={(e) => cambiar("precio", e.target.value)} />
        </Campo>
        {previa && Number(String(datos.precio).replace(",", ".")) > 0 && Number(String(datos.precio).replace(",", ".")) < previa.costo && (
          <p className="field-hint">Aviso: el precio es menor que el costo referencial (D-08: falta decidir si requiere autorización).</p>
        )}
        {problema && !(problema.campo in VACIO) && problema.campo !== "precio_bajo" && <p className="form-message error" role="alert">{problema.mensaje}</p>}
        <div className="action-row">
          <button type="button" className="button" onClick={onCerrar}>Cancelar</button>
          <button className="button primary">Revisar y confirmar</button>
        </div>
      </form>
    </Modal>
  );
}

/* ============================ UC6.6 Asignar paquete ============================ */

function AsignarPaquete({ id, onHecho, onCerrar }) {
  const { datos: base, error } = useCarga(() => repo.datosAsignacion(id), [id]);
  if (error)
    return (
      <Modal title="Asignar paquete" onClose={onCerrar}>
        <p className="form-message error" role="alert">{error}</p>
        <div className="action-row"><button type="button" className="button primary" onClick={onCerrar}>Volver</button></div>
      </Modal>
    );
  if (!base) return <Modal title="Asignar paquete" onClose={onCerrar}><p role="status">Cargando…</p></Modal>;
  return <FormularioAsignacion base={base} onHecho={onHecho} onCerrar={onCerrar} />;
}

function FormularioAsignacion({ base, onHecho, onCerrar }) {
  const paq = base.paquete;
  const yaAsignado = paq.estado !== "DISPONIBLE";
  const perfil = repo.perfilActual();
  const [datos, setDatos] = useState({
    cliente_id: paq.cliente_id ? String(paq.cliente_id) : "",
    proyecto_id: paq.proyecto_id ? String(paq.proyecto_id) : "",
    sucursal_id: String(paq.sucursal_id ?? perfil.sucursal_id ?? base.sucursales[0]?.id ?? ""),
    ubicacion: paq.ubicacion ?? "",
    fecha_entrega: paq.fecha_entrega ?? "",
  });
  const [tocado, setTocado] = useState({});
  const [problema, setProblema] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const [clave] = useState(() => nuevaClave());
  const { datos: previa } = useCarga(() => repo.previsualizarAsignacion(paq.id, { sucursal_id: datos.sucursal_id }), [paq.id, datos.sucursal_id]);

  const errores = validarAsignacion(datos, hoy());
  const visibles = Object.fromEntries(Object.entries(errores).filter(([campo]) => tocado[campo]));
  if (problema?.campo && problema.campo in datos && !visibles[problema.campo]) visibles[problema.campo] = problema.mensaje;
  const proyectos = base.proyectos.filter((p) => String(p.cliente_id) === String(datos.cliente_id));

  const cambiar = (campo, valor) => {
    // al cambiar de cliente se limpia el proyecto: solo se vincula un proyecto del mismo cliente
    setDatos({ ...datos, [campo]: valor, ...(campo === "cliente_id" ? { proyecto_id: "" } : {}) });
    setTocado({ ...tocado, [campo]: true });
    setProblema(null);
  };

  async function guardar(e) {
    e.preventDefault();
    setTocado(Object.fromEntries(Object.keys(datos).map((c) => [c, true])));
    if (Object.keys(errores).length) return;
    setOcupado(true);
    setProblema(null);
    try {
      const r = await repo.asignarPaquete(paq.id, datos, { clave });
      const cliente = r.paquete.cliente;
      if (r.reutilizado)
        onHecho(r.actualizado
          ? `El vínculo de «${r.paquete.nombre}» con ${cliente} ya existía: se actualizaron la fecha, la ubicación y el proyecto sin duplicar reservas.`
          : `«${r.paquete.nombre}» ya estaba vinculado con ${cliente} para el ${fecha(r.paquete.fecha_entrega)}: se reutilizó sin duplicar vínculos ni reservas.`);
      else {
        // Sin proyecto elegido, la base crea uno que esta lista todavía no tiene: no se nombra.
        const proyecto = base.proyectos.find((p) => p.id === r.paquete.proyecto_id)?.nombre;
        const partes = [`«${r.paquete.nombre}» asignado a ${cliente}${proyecto ? ` (proyecto ${proyecto})` : ""} para el ${fecha(r.paquete.fecha_entrega)}`];
        partes.push(`paquete del cliente creado como Cotizado; el catálogo sigue Disponible`);
        if (r.reservas.length) partes.push(`materiales reservados: ${r.reservas.map((x) => `${x.material} ${x.cantidad}`).join(", ")}`);
        partes.push(r.notificacion === "ENVIADA" ? `cotización ${r.cotizacion.codigo} enviada` : `cotización ${r.cotizacion.codigo} pendiente de reenvío`);
        onHecho(`${partes.join("; ")}.`);
      }
    } catch (err) {
      setProblema({ campo: err.campo, mensaje: err.message });
    } finally {
      setOcupado(false);
    }
  }

  return (
    <Modal title={yaAsignado ? `Editar vínculo de «${paq.nombre}»` : `Asignar «${paq.nombre}» a un cliente`} onClose={onCerrar}>
      <form onSubmit={guardar} noValidate>
        <p className="field-hint">
          {yaAsignado
            ? `Este paquete ya está asignado a ${paq.cliente}: se reutiliza el vínculo y las reservas; solo se actualizan fecha, ubicación y proyecto.`
            : "El paquete del catálogo no se consume: se crea el paquete del cliente (Cotizado), con sus reservas y su cotización. Si el cliente ya tiene este paquete para esa fecha, se reutiliza."}
        </p>
        <Campo etiqueta="Cliente" error={visibles.cliente_id}>
          <select value={datos.cliente_id} disabled={yaAsignado} onChange={(e) => cambiar("cliente_id", e.target.value)} autoFocus>
            <option value="">Selecciona…</option>
            {base.clientes.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
          </select>
        </Campo>
        <Campo etiqueta="Proyecto del cliente (opcional)" error={visibles.proyecto_id} ayuda={datos.cliente_id ? (proyectos.length ? "Solo se listan proyectos de este cliente." : "Este cliente no tiene proyectos registrados.") : "Elige primero el cliente."}>
          <select value={datos.proyecto_id} disabled={!datos.cliente_id} onChange={(e) => cambiar("proyecto_id", e.target.value)}>
            <option value="">Sin proyecto</option>
            {proyectos.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
          </select>
        </Campo>
        <div className="friends-dos-columnas">
          <Campo etiqueta="Fecha del evento" error={visibles.fecha_entrega}>
            <input type="date" min={hoy()} value={datos.fecha_entrega} onChange={(e) => cambiar("fecha_entrega", e.target.value)} />
          </Campo>
          <Campo etiqueta="Sucursal que provee los materiales" error={visibles.sucursal_id}>
            <select value={datos.sucursal_id} disabled={yaAsignado} onChange={(e) => cambiar("sucursal_id", e.target.value)}>
              {base.sucursales.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}
            </select>
          </Campo>
        </div>
        <Campo etiqueta="Ubicación del evento" error={visibles.ubicacion}>
          <input value={datos.ubicacion} maxLength={200} onChange={(e) => cambiar("ubicacion", e.target.value)} />
        </Campo>
        {previa && !previa.reutiliza && (
          <div className="notice-box" aria-live="polite">
            <h3>Reserva de materiales en la sucursal</h3>
            <TablaReservas reservas={previa.reservas} />
          </div>
        )}
        {problema && !(problema.campo in datos) && <p className="form-message error" role="alert">{problema.mensaje}</p>}
        <div className="action-row">
          <button type="button" className="button" onClick={onCerrar}>Cancelar</button>
          <button className="button primary" disabled={ocupado}>{ocupado ? "Guardando…" : yaAsignado ? "Guardar vínculo" : "Asignar paquete"}</button>
        </div>
      </form>
    </Modal>
  );
}

/* ============================ UC6.6 Aprobar la cotización ============================ */

function AprobarCotizacion({ id, onHecho, onCerrar }) {
  const { datos, error } = useCarga(async () => ({ paquete: await repo.detallePaquete(id), cotizacion: await repo.cotizacionVigente(id) }), [id]);
  const [evidencia, setEvidencia] = useState("");
  const [tocado, setTocado] = useState(false);
  const [problema, setProblema] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const errores = validarAprobacion({ evidencia });

  async function guardar(e) {
    e.preventDefault();
    setTocado(true);
    if (errores.evidencia) return;
    setOcupado(true);
    setProblema("");
    try {
      const r = await repo.registrarAprobacion(id, { evidencia, cotizacion_id: datos.cotizacion?.id }, { version: datos.paquete.version });
      onHecho(`Cotización ${r.cotizacion.codigo} aprobada: «${r.paquete.nombre}» pasó de Cotizado a Aceptado. No se reservó material otra vez ni se inició ningún trabajo.`);
    } catch (err) {
      setProblema(err.message);
    } finally {
      setOcupado(false);
    }
  }

  if (error)
    return (
      <Modal title="Aprobar cotización" onClose={onCerrar}>
        <p className="form-message error" role="alert">{error}</p>
        <div className="action-row"><button type="button" className="button primary" onClick={onCerrar}>Volver</button></div>
      </Modal>
    );
  if (!datos) return <Modal title="Aprobar cotización" onClose={onCerrar}><p role="status">Cargando…</p></Modal>;
  const { paquete, cotizacion } = datos;

  return (
    <Modal title={`Aprobar cotización de «${paquete.nombre}»`} onClose={onCerrar}>
      <form onSubmit={guardar} noValidate>
        <dl className="friends-resumen">
          <div><dt>Cliente</dt><dd>{paquete.cliente ?? "—"}</dd></div>
          <div><dt>Fecha del evento</dt><dd>{fecha(paquete.fecha_entrega)}</dd></div>
          <div><dt>Cotización vigente</dt><dd>{cotizacion ? `${cotizacion.codigo} · ${bs(cotizacion.precio)} · ${cotizacion.estado.replaceAll("_", " ").toLowerCase()}` : "No hay cotización"}</dd></div>
        </dl>
        <Campo etiqueta="Evidencia de la aprobación del cliente (obligatoria)" error={tocado ? errores.evidencia : ""} ayuda="Por ejemplo: mensaje de WhatsApp del 04/12, correo o firma en la cotización impresa.">
          <textarea value={evidencia} maxLength={300} onChange={(e) => { setEvidencia(e.target.value); setTocado(true); setProblema(""); }} autoFocus />
        </Campo>
        <p className="field-hint">Aprobar solo cambia el paquete a «Aceptado»: no vuelve a reservar materiales, ni cobra, ni inicia trabajos.</p>
        <Mensajes error={problema} />
        <div className="action-row">
          <button type="button" className="button" onClick={onCerrar}>Cancelar</button>
          <button className="button primary" disabled={ocupado || !cotizacion}>{ocupado ? "Guardando…" : "Registrar aprobación"}</button>
        </div>
      </form>
    </Modal>
  );
}
