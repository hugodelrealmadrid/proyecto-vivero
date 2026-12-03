/* Piezas comunes de los módulos de Mapache: marco con sesión de Supabase, carga de datos,
 * mensajes y campos de formulario. */
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "../../auth/AuthContext.jsx";
import { repo } from "./repo.js";

/** Carga asíncrona con recarga manual. */
export function useCarga(fn, deps = []) {
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState("");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const recargar = useCallback(() => {
    setError("");
    return Promise.resolve(fn())
      .then(setDatos)
      .catch((e) => setError(e.message));
  }, deps);
  useEffect(() => {
    recargar();
  }, [recargar]);
  return { datos, error, recargar };
}

export function Mensajes({ mensaje, error }) {
  return (
    <>
      {mensaje && <p className="form-message success" role="status">{mensaje}</p>}
      {error && <p className="form-message error" role="alert">{error}</p>}
    </>
  );
}

export function Campo({ etiqueta, error, children, ayuda }) {
  return (
    <label className="form-field">
      {etiqueta}
      {children}
      {ayuda && <span className="field-hint">{ayuda}</span>}
      {error && <span className="field-error" role="alert">{error}</span>}
    </label>
  );
}

/** Marco de cada pantalla: encabezado, aviso de modo y sesión de Supabase. */
export function Marco({ titulo, descripcion, acciones, children }) {
  const { user, logout } = useAuth();
  const [errorSesion, setErrorSesion] = useState("");
  useEffect(() => repo.usarActor(user?.name || user?.email), [user]);
  const sesion = user;
  return (
    <section className="section-panel">
      <div className="panel-heading">
        <div>
          <h2>{titulo}</h2>
          <p>{descripcion}</p>
        </div>
        {sesion && <div className="action-row">{acciones}</div>}
      </div>
      {repo.modo === "local" && (
        <p className="form-message mapache-modo">
          Modo de prueba: los datos se guardan solo en este navegador. Para conectar con vivero-db define
          VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY (ver README).{" "}
          <button
            type="button"
            className="text-button"
            onClick={() => {
              repo.reiniciar();
              window.location.reload();
            }}
          >
            Reiniciar datos de prueba
          </button>
        </p>
      )}
      {repo.modo === "supabase" && sesion && (
        <p className="field-hint mapache-modo">
          Conectado a vivero-db como <strong>{sesion.name}</strong>
          {sesion.roles?.length ? ` (${sesion.roles.join(", ")})` : ""}.{" "}
          <button type="button" className="text-button" onClick={() => logout().catch((error) => setErrorSesion(error.message))}>
            Cerrar sesión
          </button>
        </p>
      )}
      {errorSesion && <p role="alert" className="form-message error">{errorSesion}</p>}
      {!sesion && <a href="#iniciar-sesion">Iniciar sesión</a>}
      {sesion && children}
    </section>
  );
}

export function Estado({ valor }) {
  const ok = ["ACTIVA", "ACTIVO", "REGISTRADA", "CERRADA"].includes(valor);
  const estado = String(valor ?? "").replaceAll("_", " ");
  const texto = estado.charAt(0) + estado.slice(1).toLowerCase();
  return <span className={`status-badge ${ok ? "ok" : "off"}`}>{texto}</span>;
}

/** Tabla simple: columnas [{ titulo, valor: (fila) => nodo }]. */
export function Tabla({ columnas, filas, clave = "id", vacio }) {
  if (!filas.length) return <p className="field-hint mapache-vacio">{vacio}</p>;
  return (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            {columnas.map((c) => (
              <th key={c.titulo} scope="col">{c.titulo}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {filas.map((f) => (
            <tr key={f[clave]} className={f._clase}>
              {columnas.map((c) => (
                <td key={c.titulo}>{c.valor(f)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
