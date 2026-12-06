/* Módulo 6 · Paquetes de decoración (Grupo Friends)
 * Parte de Mayerli Quinteros Silva: UC6.4 Modificar Paquete
 *   HU-6.4a: paquete Disponible → recalcula costo y precio, sin reservas ni cotización.
 *   HU-6.4b: paquete asignado → ajusta reservas, nueva cotización, aviso al Cliente y auditoría.
 * Parte de Maya Juana Mercado Ontiveros:
 *   UC6.1 Crear Paquete y definir precio (HU-6.1a, HU-6.1b) → CrearPaquete
 *   UC6.5 Eliminar Paquete (HU-6.5) → EliminarPaquete
 * Personalizado (UC6.2), catálogo (UC6.3) y asignar (UC6.6) los agregan los demás integrantes
 * en esta misma pantalla. */
import { useEffect, useState } from "react";
import Modal from "../../components/Modal.jsx";
import { Campo, Mensajes, Tabla, useCarga } from "../mapache/Marco.jsx";
import { MarcoFriends } from "./MarcoFriends.jsx";
import CatalogoPaquetes from "./CatalogoPaquetes.jsx";
import { AvisosEnviados } from "./Tareas.jsx";
import { BarraPaqueteJose, BotonesPaqueteJose, ModalPaqueteJose, reenviarCotizacionJose, resumenAuditoriaPaquete } from "./PaquetesJose.jsx";
import { repoFriends as repo } from "./repoFriends.js";
import { ESTADOS_ASIGNADOS, ESTADOS_PAQUETE, MAX_BYTES_IMAGEN, MAX_IMAGENES, bs, fecha, hoy, validarCambiosPaquete, validarNuevoPaquete } from "./reglas.js";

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
                  // resumenAuditoriaPaquete (PaquetesJose.jsx) entiende crear, asignar, aprobar, modificar y eliminar
                  { titulo: "Cambio", valor: (a) => resumenAuditoriaPaquete(a) },
                  { titulo: "Motivo", valor: (a) => (a.cambios?.motivo ?? "—") + (a.cambios?.durante_ejecucion ? " (durante la ejecución)" : "") },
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

/* ===================== UC6.1 Crear Paquete y definir precio (Maya) ===================== */

const nuevaClavePaquete = () => `paquete-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const PAQUETE_VACIO = { nombre: "", tipo_evento: "", estilo: "", descripcion: "", imagenes: [], elementos: [{ tipo: "PLANTA", ref_id: "", cantidad: "1" }], precio: "" };
const CAMPOS_PAQUETE = Object.keys(PAQUETE_VACIO);

/** Lee un archivo de imagen como data URL (los datos de prueba se guardan en el navegador). */
const leerImagen = (archivo) =>
  new Promise((resolver, rechazar) => {
    const lector = new FileReader();
    lector.onload = () => resolver({ nombre: archivo.name, datos: lector.result });
    lector.onerror = () => rechazar(new Error(`No se pudo leer «${archivo.name}».`));
    lector.readAsDataURL(archivo);
  });

function CrearPaquete({ onHecho, onCerrar }) {
  const { datos: catalogo, error: errorCatalogo } = useCarga(() => repo.catalogoElementos(), []);
  const [datos, setDatos] = useState(PAQUETE_VACIO);
  const [clave] = useState(nuevaClavePaquete); // mismo formulario = misma clave (un reintento no duplica)
  const [tocado, setTocado] = useState({});
  const [costo, setCosto] = useState(0);
  const [vista, setVista] = useState("formulario"); // formulario | confirmar
  const [mantenerPrecio, setMantenerPrecio] = useState(false);
  const [problema, setProblema] = useState(null); // { campo, mensaje }
  const [ocupado, setOcupado] = useState(false);

  const errores = validarNuevoPaquete(datos);
  const visibles = Object.fromEntries(Object.entries(errores).filter(([c]) => tocado[c]));
  const precio = Number(String(datos.precio).replace(",", "."));
  const precioBajo = Number.isFinite(precio) && precio > 0 && costo > 0 && precio < costo;

  // Paso 7: cada cambio en los elementos recalcula el costo referencial (sin guardar nada).
  useEffect(() => {
    let vigente = true;
    repo.costoNuevoPaquete(datos.elementos).then((c) => vigente && setCosto(c)).catch(() => vigente && setCosto(0));
    return () => { vigente = false; };
  }, [datos.elementos]);

  const cambiar = (campo, valor) => {
    setDatos({ ...datos, [campo]: valor });
    setTocado({ ...tocado, [campo]: true });
    setProblema(null);
    if (campo === "precio" || campo === "elementos") setMantenerPrecio(false);
  };
  const cambiarElemento = (i, campo, valor) =>
    cambiar("elementos", datos.elementos.map((el, j) => (j === i ? { ...el, [campo]: valor, ...(campo === "tipo" ? { ref_id: "" } : {}) } : el)));

  async function agregarImagenes(e) {
    const archivos = [...e.target.files];
    e.target.value = "";
    const noImagen = archivos.find((a) => !a.type.startsWith("image/"));
    if (noImagen) return setProblema({ campo: "imagenes", mensaje: `«${noImagen.name}» no es una imagen.` });
    const pesada = archivos.find((a) => a.size > MAX_BYTES_IMAGEN);
    if (pesada) return setProblema({ campo: "imagenes", mensaje: `«${pesada.name}» pesa más de ${Math.round(MAX_BYTES_IMAGEN / 1024)} KB. Usa una imagen más liviana.` });
    if (datos.imagenes.length + archivos.length > MAX_IMAGENES) return setProblema({ campo: "imagenes", mensaje: `Puedes agregar como máximo ${MAX_IMAGENES} imágenes.` });
    try {
      cambiar("imagenes", [...datos.imagenes, ...(await Promise.all(archivos.map(leerImagen)))]);
    } catch (err) {
      setProblema({ campo: "imagenes", mensaje: err.message });
    }
  }

  /* Paso 9: validar antes de pedir la confirmación (9.a, 9.b y aviso 9.c). */
  function revisar(e) {
    e.preventDefault();
    setTocado(Object.fromEntries(CAMPOS_PAQUETE.map((c) => [c, true])));
    if (Object.keys(errores).length) return;
    if (precioBajo && !mantenerPrecio) {
      setProblema({ campo: "precio_bajo", mensaje: `El precio (${bs(precio)}) es menor que el costo referencial (${bs(costo)}). Modifica el precio o marca que deseas mantenerlo.` });
      return;
    }
    setVista("confirmar");
  }

  /* Pasos 10 a 12: confirmar y registrar. */
  async function confirmar() {
    setOcupado(true);
    setProblema(null);
    try {
      const r = await repo.crearPaquete(datos, { confirmaPrecioBajo: mantenerPrecio, clave });
      onHecho(`Paquete «${r.paquete.nombre}» creado como «Disponible» con precio ${bs(r.paquete.precio)} (costo referencial ${bs(r.paquete.costo_referencial)}). Ya aparece en el catálogo.`);
    } catch (err) {
      setProblema({ campo: err.campo, mensaje: err.message, datos: err.datos });
      setVista("formulario");
    } finally {
      setOcupado(false);
    }
  }

  if (errorCatalogo) return <Modal title="Crear paquete" onClose={onCerrar}><Mensajes error={errorCatalogo} /></Modal>;
  if (!catalogo) return <Modal title="Crear paquete" onClose={onCerrar}><p role="status">Cargando plantas, materiales y servicios…</p></Modal>;
  const nombreDe = (el) => catalogo[LISTA_DE[el.tipo]]?.find((x) => String(x.id) === String(el.ref_id));

  if (vista === "confirmar")
    return (
      <Modal title="Confirmar creación del paquete" onClose={onCerrar}>
        <dl className="friends-resumen">
          <div><dt>Nombre</dt><dd>{datos.nombre}</dd></div>
          <div><dt>Tipo de evento</dt><dd>{datos.tipo_evento}</dd></div>
          <div><dt>Estilo</dt><dd>{datos.estilo}</dd></div>
          <div><dt>Descripción</dt><dd>{datos.descripcion}</dd></div>
          <div><dt>Imágenes</dt><dd>{datos.imagenes.length}</dd></div>
          <div><dt>Elementos</dt><dd>{datos.elementos.map((el) => `${nombreDe(el)?.nombre} ×${el.cantidad}`).join(" · ")}</dd></div>
          <div><dt>Costo referencial</dt><dd>{bs(costo)}</dd></div>
          <div><dt>Precio</dt><dd><strong>{bs(precio)}</strong>{precioBajo && " (menor que el costo: se mantiene por decisión del Diseñador)"}</dd></div>
        </dl>
        <p className="field-hint">El paquete se registrará como «Disponible» en el catálogo. No se reserva inventario hasta asignarlo a un cliente.</p>
        <div className="action-row">
          <button type="button" className="button" onClick={() => setVista("formulario")}>Volver a editar</button>
          <button type="button" className="button" onClick={onCerrar}>Cancelar creación</button>
          <button type="button" className="button primary" disabled={ocupado} onClick={confirmar}>{ocupado ? "Guardando…" : "Confirmar creación"}</button>
        </div>
      </Modal>
    );

  return (
    <Modal title="Crear paquete" onClose={onCerrar}>
      <form onSubmit={revisar} noValidate>
        <Campo etiqueta="Nombre" error={visibles.nombre}>
          <input value={datos.nombre} maxLength={120} onChange={(e) => cambiar("nombre", e.target.value)} autoFocus />
        </Campo>
        <div className="friends-dos-columnas">
          <Campo etiqueta="Tipo de evento" error={visibles.tipo_evento}>
            <input value={datos.tipo_evento} maxLength={60} placeholder="Boda, cumpleaños…" onChange={(e) => cambiar("tipo_evento", e.target.value)} />
          </Campo>
          <Campo etiqueta="Estilo" error={visibles.estilo}>
            <input value={datos.estilo} maxLength={60} placeholder="Clásico, rústico…" onChange={(e) => cambiar("estilo", e.target.value)} />
          </Campo>
        </div>
        <Campo etiqueta="Descripción" error={visibles.descripcion}>
          <textarea value={datos.descripcion} maxLength={1000} onChange={(e) => cambiar("descripcion", e.target.value)} />
        </Campo>

        <fieldset className="mapache-checks">
          <legend>Imágenes (hasta {MAX_IMAGENES}, máximo {Math.round(MAX_BYTES_IMAGEN / 1024)} KB cada una)</legend>
          {datos.imagenes.length > 0 && (
            <div className="friends-imagenes">
              {datos.imagenes.map((img, i) => (
                <figure key={i}>
                  <img src={img.datos} alt={`Imagen ${i + 1} del paquete`} />
                  <button type="button" className="text-button" onClick={() => cambiar("imagenes", datos.imagenes.filter((_, j) => j !== i))}>Quitar</button>
                </figure>
              ))}
            </div>
          )}
          {datos.imagenes.length < MAX_IMAGENES && (
            <input type="file" accept="image/*" multiple aria-label="Agregar imágenes" onChange={agregarImagenes} onClick={() => setTocado({ ...tocado, imagenes: true })} />
          )}
          {(problema?.campo === "imagenes" ? problema.mensaje : visibles.imagenes) && (
            <span className="field-error" role="alert">{problema?.campo === "imagenes" ? problema.mensaje : visibles.imagenes}</span>
          )}
        </fieldset>

        <fieldset className="mapache-checks">
          <legend>Plantas, materiales y servicios</legend>
          {datos.elementos.map((el, i) => (
            <div className="mapache-linea friends-elemento" key={i}>
              <select aria-label={`Tipo ${i + 1}`} value={el.tipo} onChange={(e) => cambiarElemento(i, "tipo", e.target.value)}>
                {Object.entries(TIPOS_ELEMENTO).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
              </select>
              <select aria-label={`Elemento ${i + 1}`} value={el.ref_id} onChange={(e) => cambiarElemento(i, "ref_id", e.target.value)}>
                <option value="">Selecciona…</option>
                {(catalogo[LISTA_DE[el.tipo]] ?? []).map((x) => <option key={x.id} value={x.id}>{x.nombre} ({bs(x.costo)})</option>)}
              </select>
              <input aria-label={`Cantidad ${i + 1}`} inputMode="decimal" value={el.cantidad} onChange={(e) => cambiarElemento(i, "cantidad", e.target.value)} />
              <button type="button" className="button" onClick={() => cambiar("elementos", datos.elementos.filter((_, j) => j !== i))}>Quitar</button>
            </div>
          ))}
          <button type="button" className="button" onClick={() => cambiar("elementos", [...datos.elementos, { tipo: "PLANTA", ref_id: "", cantidad: "1" }])}>Agregar elemento</button>
          {visibles.elementos && <span className="field-error" role="alert">{visibles.elementos}</span>}
        </fieldset>

        <p className="notice-box" aria-live="polite">Costo referencial según los elementos: <strong>{bs(costo)}</strong></p>

        <Campo etiqueta="Precio del paquete (Bs)" error={visibles.precio} ayuda="Mayor que 0 y con dos decimales como máximo.">
          <input inputMode="decimal" value={datos.precio} onChange={(e) => cambiar("precio", e.target.value)} />
        </Campo>
        {precioBajo && (
          <label className="check-row friends-alerta">
            <input type="checkbox" checked={mantenerPrecio} onChange={(e) => { setMantenerPrecio(e.target.checked); setProblema(null); }} />
            El precio es menor que el costo referencial ({bs(costo)}). Deseo mantenerlo (9.c; D-08: falta decidir si requiere autorización).
          </label>
        )}

        {problema?.campo === "duplicado" ? (
          <div className="notice-box" role="alert">
            <p>{problema.mensaje}</p>
            <div className="action-row">
              <button type="button" className="button" onClick={() => setProblema(null)}>Modificar la información</button>
              <button type="button" className="button" onClick={onCerrar}>Cancelar la creación</button>
            </div>
          </div>
        ) : (
          problema && problema.campo !== "imagenes" && <p className="form-message error" role="alert">{problema.mensaje}</p>
        )}
        <div className="action-row">
          {/* 10.a: cancelar descarta todo sin registrar el paquete */}
          <button type="button" className="button" onClick={onCerrar}>Cancelar</button>
          <button className="button primary">Revisar y confirmar</button>
        </div>
      </form>
    </Modal>
  );
}

/* ===================== UC6.5 Eliminar Paquete (Maya) ===================== */

/**
 * Pasos 4 a 10: muestra nombre, estado, precio y elementos; verifica que esté Disponible y sin
 * cliente ni proyecto (6.a); pide confirmar indicando que no se puede deshacer (8.a cancela).
 */
function EliminarPaquete({ id, onHecho, onCerrar, onNoExiste }) {
  const [p, setP] = useState(null);
  const [verificacion, setVerificacion] = useState(null);
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    let vigente = true;
    Promise.all([repo.detallePaquete(id), repo.verificarEliminacion(id)])
      .then(([paq, v]) => { if (vigente) { setP(paq); setVerificacion(v); } })
      .catch((e) => vigente && (e.campo === "no_existe" || /no se encuentra disponible/.test(e.message) ? onNoExiste() : setError(e.message)));
    return () => { vigente = false; };
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function eliminar() {
    setOcupado(true);
    setError("");
    try {
      const r = await repo.eliminarPaquete(id, { version: verificacion.version });
      onHecho(`El paquete «${r.nombre}» fue eliminado del catálogo. Quedó registrado en la bitácora quién lo eliminó y cuándo.`);
    } catch (e) {
      if (e.campo === "no_existe") return onNoExiste();
      // 9.a: no se pudo eliminar; el paquete sigue registrado y se puede reintentar.
      setError(e.campo === "asociado" || e.campo === "version" ? e.message : `No fue posible eliminar el paquete; sigue registrado. ${e.message}`);
    } finally {
      setOcupado(false);
    }
  }

  return (
    <Modal title="Eliminar paquete" onClose={onCerrar}>
      {!p && !error && <p role="status">Cargando…</p>}
      {p && (
        <>
          <dl className="friends-resumen">
            <div><dt>Nombre</dt><dd>{p.nombre}</dd></div>
            <div><dt>Estado</dt><dd><EstadoPaquete valor={p.estado} />{p.cliente && <> · Cliente: {p.cliente}</>}</dd></div>
            <div><dt>Precio</dt><dd>{bs(p.precio)}</dd></div>
            <div><dt>Elementos</dt><dd>{p.elementos.map((el) => `${el.nombre} ×${el.cantidad}`).join(" · ")}</dd></div>
          </dl>
          {verificacion && !verificacion.puede ? (
            <div className="notice-box" role="alert">
              <p><strong>No se puede eliminar.</strong> {verificacion.motivo} El paquete permanece registrado.</p>
            </div>
          ) : (
            <div className="notice-box friends-alerta" role="alert">
              <p>¿Seguro que deseas eliminar «{p.nombre}»? <strong>Esta acción no podrá deshacerse.</strong></p>
            </div>
          )}
        </>
      )}
      <Mensajes error={error} />
      <div className="action-row">
        <button type="button" className="button" onClick={onCerrar}>{verificacion && !verificacion.puede ? "Volver" : "Cancelar"}</button>
        {verificacion?.puede && (
          <button type="button" className="button danger" disabled={ocupado} onClick={eliminar}>{ocupado ? "Eliminando…" : "Eliminar definitivamente"}</button>
        )}
      </div>
    </Modal>
  );
}

/* ============================ Pantalla ============================ */

function PantallaPaquetes({ perfil }) {
  const { datos: paquetes, error, recargar } = useCarga(() => repo.listarPaquetes(), []);
  const [modal, setModal] = useState(null);
  const [mensaje, setMensaje] = useState("");
  const [avisoError, setAvisoError] = useState(""); // UC6.5 3.a: el paquete ya no existe
  const [accionJose, setAccionJose] = useState(null); // UC6.2 personalizado · UC6.6 asignar y aprobar (PaquetesJose.jsx)
  const [filtro, setFiltro] = useState("todos");
  const abrirJose = (accion) => { setMensaje(""); setAvisoError(""); setAccionJose(accion); };
  const reenviar = (id) =>
    reenviarCotizacionJose(id).then(setMensaje).then(recargar).catch((e) => { setMensaje(""); setAvisoError(e.message); });
  const visibles = (paquetes ?? []).filter((p) => filtro === "todos" || (filtro === "asignados" ? ESTADOS_ASIGNADOS.includes(p.estado) : p.estado === "DISPONIBLE"));

  if (error)
    return <p className="notice-box" role="alert">{error} Elige «Andrea Salazar Ríos — Diseñador» en «Probar como». (Rol actual: {perfil.rol})</p>;
  return (
    <>
      <div className="action-row mapache-toolbar">
        <button className="button primary" onClick={() => { setMensaje(""); setModal({ tipo: "crear" }); }}>Crear paquete</button>
        <BarraPaqueteJose onAbrir={abrirJose} />
        <select className="inline-select" aria-label="Filtrar paquetes" value={filtro} onChange={(e) => setFiltro(e.target.value)}>
          <option value="todos">Todos los paquetes</option>
          <option value="disponibles">Disponibles (catálogo)</option>
          <option value="asignados">Asignados a clientes</option>
        </select>
      </div>
      <Mensajes mensaje={mensaje} error={mensaje ? "" : avisoError} />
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
                  <button className="button" onClick={() => { setMensaje(""); setModal({ tipo: "eliminar", id: p.id }); }}>Eliminar</button>
                  <BotonesPaqueteJose paquete={p} onAbrir={abrirJose} onReenviar={reenviar} />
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
      {modal?.tipo === "crear" && (
        <CrearPaquete onCerrar={() => setModal(null)} onHecho={(texto) => { setModal(null); setMensaje(texto); recargar(); }} />
      )}
      {modal?.tipo === "eliminar" && (
        <EliminarPaquete
          id={modal.id}
          onCerrar={() => setModal(null)}
          onHecho={(texto) => { setModal(null); setMensaje(texto); recargar(); }}
          onNoExiste={() => { setModal(null); setMensaje(""); setAvisoError("El paquete no se encuentra disponible (pudo ser eliminado por otro usuario)."); recargar(); }}
        />
      )}
      {modal?.tipo === "modificar" && (
        <ModificarPaquete
          paquete={modal.paquete}
          onCerrar={() => setModal(null)}
          onHecho={(texto) => { setModal(null); setMensaje(texto); recargar(); }}
        />
      )}
      {accionJose && (
        <ModalPaqueteJose accion={accionJose} onCerrar={() => setAccionJose(null)} onHecho={(texto) => { setAccionJose(null); setMensaje(texto); recargar(); }} />
      )}
    </>
  );
}

function VistasPaquetes({ perfil }) {
  const [gestion, setGestion] = useState(false);
  const puedeGestionar = ["administrador", "disenador"].includes(perfil.rol);
  return <>
    {puedeGestionar && <div className="action-row mapache-toolbar">
      <button type="button" className={`button${gestion ? "" : " primary"}`} aria-pressed={!gestion} onClick={() => setGestion(false)}>Catálogo de paquetes</button>
      <button type="button" className={`button${gestion ? " primary" : ""}`} aria-pressed={gestion} onClick={() => setGestion(true)}>Gestionar paquetes</button>
    </div>}
    {puedeGestionar && gestion ? <PantallaPaquetes perfil={perfil} /> : <CatalogoPaquetes />}
  </>;
}

export default function Paquetes() {
  return (
    <MarcoFriends titulo="Paquetes de decoración" descripcion="Consulta los paquetes disponibles para tu evento.">
      {(perfil) => <VistasPaquetes perfil={perfil} />}
    </MarcoFriends>
  );
}
