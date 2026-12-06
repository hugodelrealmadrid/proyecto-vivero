import { useState } from "react";
import Icon from "../components/Icon";
import EmptyTable from "../components/EmptyTable";
import { useAuth } from "../context/AuthContext";

const ROLES = ["Administrador", "Gerente", "Ventas", "Almacén", "Soporte"];

export default function PersonalPage() {
  const { user } = useAuth();
  const [personal, setPersonal] = useState([
    { id: 1, nombre: "Mayerli Quispe", ci: "12345678", rol: "Gerente", telefono: "70000000", correo: "mayerli@empresa.com", estado: "Activo" },
    { id: 2, nombre: "Juan Perez", ci: "87654321", rol: "Ventas", telefono: "70111111", correo: "juan@empresa.com", estado: "Activo" },
  ]);

  const [busqueda, setBusqueda] = useState("");
  const [mostrarForm, setMostrarForm] = useState(false);
  const [editando, setEditando] = useState(null);
  const [form, setForm] = useState({ nombre: "", ci: "", rol: "Ventas", telefono: "", correo: "", estado: "Activo" });
  const [error, setError] = useState("");

  const filtrados = personal.filter((p) =>
    (p.nombre + p.ci + p.rol + p.correo).toLowerCase().includes(busqueda.toLowerCase())
  );

  const abrirNuevo = () => {
    setEditando(null);
    setForm({ nombre: "", ci: "", rol: "Ventas", telefono: "", correo: "", estado: "Activo" });
    setError("");
    setMostrarForm(true);
  };

  const abrirEditar = (p) => {
    setEditando(p.id);
    setForm({ nombre: p.nombre, ci: p.ci, rol: p.rol, telefono: p.telefono, correo: p.correo, estado: p.estado });
    setError("");
    setMostrarForm(true);
  };

  const guardar = (e) => {
    e.preventDefault();
    if (!form.nombre.trim() || !form.ci.trim() || !form.telefono.trim() || !form.correo.trim()) {
      setError("Todos los campos son obligatorios.");
      return;
    }
    if (personal.some((p) => p.ci === form.ci && p.id !== editando)) {
      setError("Ya existe un personal con ese CI.");
      return;
    }
    if (editando) {
      setPersonal(personal.map((p) => (p.id === editando ? { ...p, ...form } : p)));
    } else {
      setPersonal([...personal, { ...form, id: Date.now() }]);
    }
    setMostrarForm(false);
  };

  const cambiarEstado = (id) => {
    setPersonal(personal.map((p) => p.id === id ? { ...p, estado: p.estado === "Activo" ? "Inactivo" : "Activo" } : p));
  };

  const eliminar = (id) => {
    if (window.confirm("¿Seguro que quieres eliminar este personal?")) {
      setPersonal(personal.filter((p) => p.id !== id));
    }
  };

  return (
    <div className="p-4 md:p-6 space-y-4">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Gestión de Personal</h1>
          <p className="text-sm text-gray-500">CU01 - CU02 - CU03 | Usuario: {user?.email || "admin"}</p>
        </div>
        <button onClick={abrirNuevo} className="bg-blue-600 text-white px-4 py-2 rounded-lg flex items-center gap-2">
          <Icon name="plus" /> Nuevo Personal
        </button>
      </div>

      <input
        value={busqueda}
        onChange={(e) => setBusqueda(e.target.value)}
        placeholder="Buscar por nombre, CI, rol o correo..."
        className="w-full border rounded-lg px-3 py-2"
      />

      {error && !mostrarForm && <p className="text-red-600 text-sm">{error}</p>}

      {filtrados.length === 0 ? (
        <EmptyTable mensaje="No se encontró personal" />
      ) : (
        <div className="overflow-x-auto bg-white rounded-lg border">
          <table className="w-full text-sm">
            <thead className="bg-gray-100">
              <tr>
                <th className="text-left p-3">Nombre</th>
                <th className="text-left p-3">CI</th>
                <th className="text-left p-3">Rol</th>
                <th className="text-left p-3">Teléfono</th>
                <th className="text-left p-3">Correo</th>
                <th className="text-left p-3">Estado</th>
                <th className="text-left p-3">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {filtrados.map((p) => (
                <tr key={p.id} className="border-t">
                  <td className="p-3 font-medium">{p.nombre}</td>
                  <td className="p-3">{p.ci}</td>
                  <td className="p-3">{p.rol}</td>
                  <td className="p-3">{p.telefono}</td>
                  <td className="p-3">{p.correo}</td>
                  <td className="p-3">
                    <span className={p.estado === "Activo" ? "bg-green-100 text-green-700 px-2 py-1 rounded-full text-xs" : "bg-red-100 text-red-700 px-2 py-1 rounded-full text-xs"}>
                      {p.estado}
                    </span>
                  </td>
                  <td className="p-3 flex gap-2">
                    <button onClick={() => abrirEditar(p)} className="bg-yellow-500 text-white px-2 py-1 rounded text-xs">Editar</button>
                    <button onClick={() => cambiarEstado(p.id)} className="bg-gray-600 text-white px-2 py-1 rounded text-xs">
                      {p.estado === "Activo" ? "Inactivar" : "Activar"}
                    </button>
                    <button onClick={() => eliminar(p.id)} className="bg-red-600 text-white px-2 py-1 rounded text-xs">Eliminar</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {mostrarForm && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <form onSubmit={guardar} className="bg-white rounded-xl p-5 w-full max-w-md space-y-3">
            <h2 className="text-lg font-bold">{editando ? "Editar Personal" : "Nuevo Personal"}</h2>
            {error && <p className="text-red-600 text-sm">{error}</p>}
            <input value={form.nombre} onChange={(e) => setForm({...form, nombre: e.target.value})} placeholder="Nombre completo" className="w-full border rounded px-3 py-2" />
            <input value={form.ci} onChange={(e) => setForm({...form, ci: e.target.value})} placeholder="CI" className="w-full border rounded px-3 py-2" />
            <select value={form.rol} onChange={(e) => setForm({...form, rol: e.target.value})} className="w-full border rounded px-3 py-2">
              {ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
            <input value={form.telefono} onChange={(e) => setForm({...form, telefono: e.target.value})} placeholder="Teléfono" className="w-full border rounded px-3 py-2" />
            <input value={form.correo} onChange={(e) => setForm({...form, correo: e.target.value})} placeholder="Correo" className="w-full border rounded px-3 py-2" />
            <select value={form.estado} onChange={(e) => setForm({...form, estado: e.target.value})} className="w-full border rounded px-3 py-2">
              <option value="Activo">Activo</option>
              <option value="Inactivo">Inactivo</option>
            </select>
            <div className="flex gap-2 justify-end">
              <button type="button" onClick={() => setMostrarForm(false)} className="px-4 py-2 border rounded">Cancelar</button>
              <button type="submit" className="px-4 py-2 bg-blue-600 text-white rounded">Guardar</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
