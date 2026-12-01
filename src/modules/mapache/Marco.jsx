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

function InicioSesionSupabase({ onListo }) {
  const [correo, setCorreo] = useState("");
  const [clave, setClave] = useState("");
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  async function enviar(e) {
    e.preventDefault();
    setError("");
    setOcupado(true);
    try {
      await repo.iniciarSesion(correo, clave);
      onListo();
    } catch (err) {
      setError(err.message);
    } finally {
      setOcupado(false);
    }
  }
  return (
    <form className="notice-box mapache-login" onSubmit={enviar}>
      <p><strong>Conexión con la base del vivero (Supabase)</strong></p>
      <p className="field-hint">Inicia sesión con tu cuenta del vivero. Los permisos (Administrador o Supervisor) los da la base de datos.</p>
      <Campo etiqueta="Correo">
        <input type="email" value={correo} onChange={(e) => setCorreo(e.target.value)} autoComplete="username" required />
      </Campo>
      <Campo etiqueta="Contraseña">
        <input type="password" value={clave} onChange={(e) => setClave(e.target.value)} autoComplete="current-password" required />
      </Campo>
      {error && <p className="form-message error" role="alert">{error}</p>}
      <div className="action-row">
        <button className="button primary" disabled={ocupado}>{ocupado ? "Conectando…" : "Conectar"}</button>
      </div>
    </form>
  );
}

/** Marco de cada pantalla: encabezado, aviso de modo y sesión de Supabase. */
export function Marco({ titulo, descripcion, acciones, children }) {
  const { user } = useAuth();
  const [sesion, setSesion] = useState(undefined);
  const leerSesion = useCallback(() => {
    repo.usarActor(user?.name || user?.email);
    repo.sesion().then(setSesion).catch(() => setSesion(null));
  }, [user]);
  useEffect(leerSesion, [leerSesion]);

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
          Conectado a vivero-db como <strong>{sesion.nombre}</strong>
          {sesion.roles?.length ? ` (${sesion.roles.join(", ")})` : ""}.{" "}
          <button type="button" className="text-button" onClick={() => repo.cerrarSesion().then(leerSesion)}>
            Cerrar sesión
          </button>
        </p>
      )}
      {sesion === undefined && <p role="status">Cargando…</p>}
      {sesion === null && <InicioSesionSupabase onListo={leerSesion} />}
      {sesion && children}
    </section>
  );
}

export function Estado({ valor }) {
  const ok = ["ACTIVA", "ACTIVO", "REGISTRADA", "CERRADA"].includes(valor);
  const texto = String(valor ?? "").charAt(0) + String(valor ?? "").slice(1).toLowerCase();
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
