/* Marco común de las pantallas del Grupo Friends (Módulos 4 y 6).
 * Muestra el aviso de datos de prueba y el selector "Probar como" para recorrer los casos de uso
 * con cada rol (Supervisor de cada sucursal, Diseñador, Jardinero y Administrador). */
import { useState } from "react";
import { useAuth } from "../../auth/AuthContext.jsx";
import { useCarga } from "../mapache/Marco.jsx";
import { repoFriends } from "./repoFriends.js";

const CLAVE_PERFIL = "friends.vivero.perfil";

// Recupera el último perfil elegido en este navegador (si existe).
try {
  const guardado = globalThis.localStorage?.getItem(CLAVE_PERFIL);
  if (guardado) repoFriends.usarPerfil(guardado);
} catch {
  /* sin almacenamiento: se usa el perfil por defecto */
}

export const ROL_NOMBRE = {
  administrador: "Administrador",
  supervisor: "Supervisor",
  disenador: "Diseñador (Encargado de Paquetes)",
  jardinero: "Trabajador / Jardinero",
  cliente: "Cliente",
};

/* Con la base de datos real el perfil es el de la sesión: no hay «Probar como» ni datos que reiniciar. */
function MarcoFriendsSupabase({ titulo, descripcion, children }) {
  const { user } = useAuth();
  const { datos: perfil, error } = useCarga(() => (user ? repoFriends.cargarPerfil() : null), [user?.email]);
  return (
    <section className="section-panel">
      <div className="panel-heading">
        <div>
          <h2>{titulo}</h2>
          <p>{descripcion}</p>
        </div>
      </div>
      {!user && <a href="#iniciar-sesion">Iniciar sesión</a>}
      {error && <p className="notice-box" role="alert">{error}</p>}
      {user && !perfil && !error && <p role="status">Cargando…</p>}
      {user && perfil && <div key={perfil.id}>{children(perfil)}</div>}
    </section>
  );
}

export function MarcoFriends(props) {
  if (repoFriends.modo === "supabase") return <MarcoFriendsSupabase {...props} />;
  return <MarcoFriendsPrueba {...props} />;
}

function MarcoFriendsPrueba({ titulo, descripcion, children }) {
  const { user } = useAuth();
  const [perfil, setPerfil] = useState(() => repoFriends.perfilActual());
  const perfiles = useCarga(() => repoFriends.listarPerfiles(), []).datos ?? [];

  function cambiarPerfil(id) {
    repoFriends.usarPerfil(id);
    try {
      globalThis.localStorage?.setItem(CLAVE_PERFIL, String(id));
    } catch {
      /* sin almacenamiento */
    }
    setPerfil(repoFriends.perfilActual());
  }

  return (
    <section className="section-panel">
      <div className="panel-heading">
        <div>
          <h2>{titulo}</h2>
          <p>{descripcion}</p>
        </div>
      </div>
      {!user && <a href="#iniciar-sesion">Iniciar sesión</a>}
      {user && (
        <>
          <div className="notice-box friends-prueba">
            <p>
              <strong>Datos de prueba del Grupo Friends.</strong> Se guardan solo en este navegador.{" "}
              {perfil.rol !== "cliente" && <button
                type="button"
                className="text-button"
                onClick={() => {
                  repoFriends.reiniciar();
                  window.location.reload();
                }}
              >
                Reiniciar datos de prueba
              </button>}
            </p>
            <label className="form-field friends-perfil">
              Probar como
              <select value={perfil.id} onChange={(e) => cambiarPerfil(e.target.value)}>
                {perfiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nombre} — {ROL_NOMBRE[p.rol]} ({p.sucursal})
                  </option>
                ))}
              </select>
            </label>
          </div>
          {/* key: al cambiar de perfil se vuelve a montar la pantalla y recarga sus datos con los permisos nuevos */}
          <div key={perfil.id}>{children(perfil)}</div>
        </>
      )}
    </section>
  );
}
