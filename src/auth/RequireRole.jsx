import { useEffect } from "react";
import { rutaCuenta, useAuth } from "./AuthContext.jsx";
import { rolesTrabajador } from "../modules.js";
export default function RequireRole({ role, permitirSupervisor, permitirTrabajador, children }) {
  const { user, loading, error, refresh } = useAuth();
  useEffect(() => {
    if (!loading && !user && !error) window.location.replace("#iniciar-sesion");
  }, [loading, user, error]);
  if (loading)
    return (
      <p className="notice" role="status">
        Comprobando sesión…
      </p>
    );
  if (error)
    return (
      <section className="section-panel">
        <h1>No se pudo comprobar la sesión.</h1>
        <p className="notice">{error}</p>
        <button className="button" onClick={() => refresh()}>
          Reintentar
        </button>
      </section>
    );
  if (!user)
    return (
      <p className="notice" role="status">
        Abriendo inicio de sesión…
      </p>
    );
  const permitido = user.role === role
    || (permitirSupervisor && user.role === "supervisor")
    || (permitirTrabajador && rolesTrabajador.includes(user.role));
  if (!permitido)
    return (
      <section className="section-panel">
        <h1>Acceso restringido</h1>
        <p className="notice">
          {role === "admin"
            ? "Esta página es exclusiva del administrador."
            : role === "conductor"
              ? "Esta página es exclusiva de los conductores."
              : "Esta página es exclusiva de los clientes."}
        </p>
        <a
          className="button primary"
          href={`#${rutaCuenta(user)}`}
        >
          Volver a mi espacio
        </a>
      </section>
    );
  return children;
}
