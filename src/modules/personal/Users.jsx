import { useEffect, useState } from "react";
import { request } from "../../auth/api.js";
import { repo } from "../mapache/repo.js";

/* Con Supabase las cuentas viven en Supabase Auth y la API local /api/admin/users ya no
 * tiene sesión (respondía 401). En ese modo se lista el personal activo de vivero-db con
 * su rol, sucursal y puesto; las cuentas se crean y administran desde Supabase. */
const usaSupabase = repo.modo === "supabase";
const ROLES = {
  supervisor: "Supervisor",
  jardinero: "Jardinero",
  disenador: "Diseñador",
  conductor: "Conductor",
};

function cargarCuentas() {
  if (usaSupabase)
    return repo.listarPersonal().then((personal) =>
      personal.map((p) => ({
        id: p.id,
        nombre: p.nombre,
        rol: ROLES[p.rol] ?? "Sin rol",
        sucursal: p.sucursal ?? "Sin asignar",
        puesto: p.puesto ?? "—",
      })),
    );
  return request("/api/admin/users").then((data) =>
    data.users.map((u) => ({
      id: u.id,
      nombre: u.name,
      correo: u.email,
      rol: u.role === "admin" ? "Administrador" : "Usuario",
      registro: new Date(u.createdAt).toLocaleDateString("es-BO"),
    })),
  );
}

const COLUMNAS = usaSupabase
  ? [["nombre", "Nombre"], ["rol", "Rol"], ["sucursal", "Sucursal"], ["puesto", "Puesto"]]
  : [["nombre", "Nombre"], ["correo", "Correo"], ["rol", "Rol"], ["registro", "Fecha de registro"]];

export default function Users() {
  const [users, setUsers] = useState([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    cargarCuentas()
      .then((lista) => {
        if (active) setUsers(lista);
      })
      .catch((err) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);
  return (
    <section className="section-panel">
      <div className="panel-heading">
        <h2>{usaSupabase ? "Personal con cuenta en Vivero" : "Cuentas registradas"}</h2>
        <span className="record-count">
          {users.length} {usaSupabase ? "personas" : "cuentas"}
        </span>
      </div>
      {usaSupabase && (
        <p className="notice">
          Las cuentas y contraseñas se administran en Supabase. Aquí se muestra el personal activo
          con su rol y su asignación vigente.
        </p>
      )}
      {loading ? (
        <p role="status">Cargando cuentas…</p>
      ) : error ? (
        <p role="alert">{error}</p>
      ) : (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                {COLUMNAS.map(([, h]) => (
                  <th key={h} scope="col">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {users.map((user) => (
                <tr key={user.id}>
                  {COLUMNAS.map(([k]) => (
                    <td key={k}>{user[k]}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
