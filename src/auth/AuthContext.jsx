import { createContext, useContext, useEffect, useState } from "react";
import { request } from "./api.js";
import { repo } from "../modules/mapache/repo.js";
const Context = createContext(null);
export const useAuth = () => useContext(Context);
const usaSupabase = repo.modo === "supabase";

function usuarioVivero(perfil) {
  if (!perfil) return null;
  return {
    ...perfil,
    name: perfil.roles.includes("conductor") ? "Conductor" : perfil.nombre,
    email: perfil.correo,
    role: perfil.roles.includes("administrador") ? "admin"
      : perfil.roles.includes("supervisor") ? "supervisor"
      : perfil.roles.includes("conductor") ? "conductor"
      : perfil.roles.includes("disenador") ? "disenador"
      : perfil.roles.includes("jardinero") ? "jardinero"
      : perfil.roles.includes("cliente") ? "user" : "sin-rol",
  };
}

export function rutaCuenta(user) {
  if (user.role === "admin") return "admin";
  if (user.role === "conductor") return "conductor";
  if (user.role === "supervisor") return "compras";
  // Diseñador (Encargado de Paquetes) y Jardinero trabajan en el módulo de Tareas y decoración.
  if (user.role === "disenador") return "tareas/paquete";
  if (user.role === "jardinero") return "tareas/tarea";
  return user.role === "user" ? "usuarios" : "inicio";
}
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState("");
  // En segundo plano (al volver a la pestaña) no se muestra "Comprobando sesión…": eso desmontaba
  // la página y se perdía lo escrito en un formulario, por ejemplo al ir a elegir una imagen.
  async function refresh(enSegundoPlano = false) {
    if (!enSegundoPlano) setLoading(true);
    setError("");
    try {
      setUser(usaSupabase
        ? usuarioVivero(await repo.sesion())
        : (await request("/api/auth/me")).user);
    } catch (err) {
      setUser(null);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    refresh();
    const sync = () => {
      if (document.visibilityState === "visible") refresh(true);
    };
    document.addEventListener("visibilitychange", sync);
    return () => document.removeEventListener("visibilitychange", sync);
  }, []);
  async function authenticate(values, register) {
    if (usaSupabase) {
      if (register) throw new Error("Usa una cuenta de Vivero creada para la demostración.");
      await repo.iniciarSesion(values.email.trim(), values.password);
      const cuenta = usuarioVivero(await repo.sesion());
      if (!cuenta) throw new Error("No se pudo cargar el perfil de Vivero.");
      setUser(cuenta);
      return cuenta;
    }
    const { user } = await request(
      `/api/auth/${register ? "register" : "login"}`,
      { method: "POST", body: JSON.stringify(values) },
    );
    setUser(user);
    return user;
  }
  async function logout() {
    if (usaSupabase) await repo.cerrarSesion();
    else await request("/api/auth/logout", { method: "POST", body: "{}" });
    setUser(null);
    setError("");
    window.location.hash = "inicio";
  }
  return (
    <Context.Provider
      value={{ user, loading, error, refresh, authenticate, logout, usaSupabase }}
    >
      {children}
    </Context.Provider>
  );
}
