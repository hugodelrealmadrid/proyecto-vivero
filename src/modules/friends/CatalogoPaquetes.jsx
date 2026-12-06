import { useEffect, useState } from "react";
import Modal from "../../components/Modal.jsx";
import { Campo, Mensajes, useCarga } from "../mapache/Marco.jsx";
import { bs } from "./reglas.js";
import { filtrarCatalogo } from "./reglasHugo.js";
import { catalogoFriends } from "./repoFriends.js";
import "./catalogoPaquetes.css";

const FILTROS_VACIOS = { texto: "", evento: "", estilo: "", precioMin: "", precioMax: "" };
const TIPOS_ELEMENTO = { PLANTA: "Plantas", MATERIAL: "Materiales", SERVICIO: "Servicios" };

function Foto({ imagen }) {
  const [fallo, setFallo] = useState(false);
  if (!imagen || fallo) return <div className="friends-foto-vacia">Imagen no disponible</div>;
  return <img src={imagen.datos} alt={imagen.nombre} loading="lazy" onError={() => setFallo(true)} />;
}

function DetalleCatalogo({ id, onCerrar, onActualizar }) {
  const [paquete, setPaquete] = useState(null);
  const [problema, setProblema] = useState(null);
  const [intento, setIntento] = useState(0);

  useEffect(() => {
    let vigente = true;
    function cargar() {
      setProblema(null);
      setPaquete(null);
      catalogoFriends.detalleCatalogoPaquete(id).then((datos) => {
        if (vigente) setPaquete(datos);
      }).catch((error) => {
        if (!vigente) return;
        setProblema(error);
        if (error.campo === "no_disponible") onActualizar();
      });
    }
    cargar();
    window.addEventListener("storage", cargar);
    return () => { vigente = false; window.removeEventListener("storage", cargar); };
  }, [id, intento, onActualizar]);

  return (
    <Modal title={paquete?.nombre ?? "Detalle del paquete"} onClose={onCerrar}>
      <Mensajes error={problema?.message} />
      {problema && <div className="action-row">
        {problema.campo !== "no_disponible" && <button type="button" className="button" onClick={() => setIntento((i) => i + 1)}>Reintentar</button>}
        <button type="button" className="button" onClick={onCerrar}>Volver al catálogo</button>
      </div>}
      {!paquete && !problema && <p role="status">Cargando paquete…</p>}
      {paquete && <>
        <div className="friends-catalogo-fotos">
          {paquete.imagenes.map((imagen, i) => <Foto key={`${imagen.datos}-${i}`} imagen={imagen} />)}
        </div>
        <p>{paquete.descripcion}</p>
        <p>{paquete.tipo_evento} · {paquete.estilo}</p>
        <p><strong>Precio de venta {bs(paquete.precio)}</strong></p>
        {Object.entries(TIPOS_ELEMENTO).map(([tipo, titulo]) => {
          const elementos = paquete.elementos.filter((e) => e.tipo === tipo);
          if (!elementos.length) return null;
          return <section key={tipo}><h3>{titulo}</h3><ul>
            {elementos.map((elemento, i) => <li key={`${elemento.nombre}-${i}`}>{elemento.nombre} × {elemento.cantidad}</li>)}
          </ul></section>;
        })}
      </>}
    </Modal>
  );
}

export default function CatalogoPaquetes() {
  const { datos, error, recargar } = useCarga(() => catalogoFriends.consultarCatalogoPaquetes(), []);
  const [filtros, setFiltros] = useState(FILTROS_VACIOS);
  const [detalle, setDetalle] = useState(null);
  useEffect(() => {
    window.addEventListener("storage", recargar);
    return () => window.removeEventListener("storage", recargar);
  }, [recargar]);

  const paquetes = datos ?? [];
  const opciones = (campo, elegida) => [...new Set([...paquetes.map((p) => p[campo]), elegida].filter(Boolean))].sort((a, b) => a.localeCompare(b, "es"));
  const cambiar = (campo) => (e) => setFiltros({ ...filtros, [campo]: e.target.value });
  const rangoInvalido = filtros.precioMin !== "" && filtros.precioMax !== "" && Number(filtros.precioMin) > Number(filtros.precioMax);
  const visibles = rangoInvalido ? [] : filtrarCatalogo(paquetes, filtros);

  return (
    <section aria-label="Catálogo de paquetes">
      <div className="friends-catalogo-filtros">
        <Campo etiqueta="Buscar por nombre o descripción"><input type="search" value={filtros.texto} onChange={cambiar("texto")} /></Campo>
        <Campo etiqueta="Tipo de evento"><select aria-label="Tipo de evento" value={filtros.evento} onChange={cambiar("evento")}>
          <option value="">Todos</option>
          {opciones("tipo_evento", filtros.evento).map((valor) => <option key={valor}>{valor}</option>)}
        </select></Campo>
        <Campo etiqueta="Estilo"><select aria-label="Estilo" value={filtros.estilo} onChange={cambiar("estilo")}>
          <option value="">Todos</option>
          {opciones("estilo", filtros.estilo).map((valor) => <option key={valor}>{valor}</option>)}
        </select></Campo>
        <Campo etiqueta="Precio mínimo (Bs)"><input type="number" min="0" step="0.01" value={filtros.precioMin} onChange={cambiar("precioMin")} /></Campo>
        <Campo etiqueta="Precio máximo (Bs)"><input type="number" min="0" step="0.01" value={filtros.precioMax} onChange={cambiar("precioMax")} /></Campo>
        <button type="button" className="button" onClick={() => setFiltros(FILTROS_VACIOS)}>Limpiar filtros</button>
      </div>
      {error && <>
        <Mensajes error="No se pudo consultar el catálogo." />
        <button type="button" className="button" onClick={recargar}>Reintentar</button>
      </>}
      {!error && !datos && <p role="status">Cargando catálogo…</p>}
      {!error && datos && paquetes.length === 0 && <p role="status">Todavía no hay paquetes disponibles en el catálogo.</p>}
      {!error && paquetes.length > 0 && rangoInvalido && <Mensajes error="El precio mínimo debe ser menor o igual al precio máximo." />}
      {!error && paquetes.length > 0 && !rangoInvalido && visibles.length === 0 && <p role="status">Ningún paquete coincide con los filtros.</p>}
      {!error && <div className="friends-catalogo-grid">
        {visibles.map((paquete) => (
          <article className="module-card friends-catalogo-card" key={paquete.id}>
            <Foto key={paquete.imagenes[0]?.datos} imagen={paquete.imagenes[0]} />
            <div className="friends-catalogo-card-contenido">
              <p>{paquete.tipo_evento} · {paquete.estilo}</p>
              <h3>{paquete.nombre}</h3>
              <p>{paquete.descripcion}</p>
              <div className="friends-catalogo-precio">
                <strong>{bs(paquete.precio)}</strong>
                <button type="button" className="button" aria-label={`Ver detalle de ${paquete.nombre}`} onClick={() => setDetalle(paquete.id)}>Ver detalle</button>
              </div>
            </div>
          </article>
        ))}
      </div>}
      {detalle != null && <DetalleCatalogo id={detalle} onCerrar={() => setDetalle(null)} onActualizar={recargar} />}
    </section>
  );
}
