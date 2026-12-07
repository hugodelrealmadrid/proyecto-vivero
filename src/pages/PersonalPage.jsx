import { useState } from "react";
import Icon from "../components/Icon";
import EmptyTable from "../components/EmptyTable";
import { useAuth } from "../context/AuthContext";

// Modelo Puesto - segun diagrama de clases
const PUESTOS = [
  { idPuesto: 1, nombre: "Gerente", descripcion: "Encargado general", estado: "Activo" },
  { idPuesto: 2, nombre: "Ventas", descripcion: "Atencion y ventas", estado: "Activo" },
  { idPuesto: 3, nombre: "Almacen", descripcion: "Control de inventario", estado: "Activo" },
  { idPuesto: 4, nombre: "Soporte", descripcion: "Soporte tecnico", estado: "Activo" },
];

export default function PersonalPage() {
  const { user } = useAuth();

  // Modelo Trabajador
  const [trabajadores, setTrabajadores] = useState([
    { idTrabajador: 1, nombres: "Mayerli", apellidos: "Quispe", documento: "12345678", telefono: "70000000", estado: "Activo", idPuesto: 2 },
    { idTrabajador: 2, nombres: "Juan", apellidos: "Perez", documento: "87654321", telefono: "70111111", estado: "Activo", idPuesto: 3 },
  ]);

  // Modelo BajaPersonal
  const [bajas, setBajas] = useState([]);

  const [busqueda, setBusqueda] = useState("");
  const [mostrarForm, setMostrarForm] = useState(false);
  const [mostrarBaja, setMostrarBaja] = useState(null);
  const [editando, setEditando] = useState(null);
  const [form, setForm] = useState({ nombres: "", apellidos: "", documento: "", telefono: "", idPuesto: 2, estado: "Activo" });
  const [formBaja, setFormBaja] = useState({ motivo: "", observacion: "" });
  const [error, setError] = useState("");

  const nombrePuesto = (id) => PUESTOS.find((p) => p.idPuesto === Number(id))?.nombre || "";

  const filtrados = trabajadores.filter((t) =>
    (t.nombres + t.apellidos + t.documento + nombrePuesto(t.idPuesto)).toLowerCase().includes(busqueda.toLowerCase())
  );

  // ControlGestionPersonal - validarDatos()
  const validarDatos = () => {
    if (!form.nombres.trim() || !form.apellidos.trim() || !form.documento.trim() || !form.telefono.trim()) {
      setError("Todos los campos son obligatorios.");
      return false;
    }
    if (trabajadores.some((t) => t.documento === form.documento && t.idTrabajador !== editando)) {
      setError("Ya existe un trabajador con ese documento.");
      return false;
    }
    return true;
  };

  const abrirNuevo = () => {
    setEditando(null);
    setForm({ nombres: "", apellidos: "", documento: "", telefono: "", idPuesto: 2, estado: "Activo" });
    setError("");
    setMostrarForm(true);
  };

  const abrirEditar = (t) => {
    setEditando(t.idTrabajador);
    setForm({ nombres: t.nombres, apellidos: t.apellidos, documento: t.documento, telefono: t.telefono, idPuesto: t.idPuesto, estado: t.estado });
    setError("");
    setMostrarForm(true);
  };

  // ControlGestionPersonal - registrarTrabajador() y actualizarTrabajador()
  const guardar = (e) => {
    e.preventDefault();
    if (!validarDatos()) return;
    if (editando) {
      setTrabajadores(trabajadores.map((t) => (t.idTrabajador === editando ? { ...t, ...form, idPuesto: Number(form.idPuesto) } : t)));
    } else {
      setTrabajadores([...trabajadores, { ...form, idPuesto: Number(form.idPuesto), idTrabajador: Date.now() }]);
    }
    setMostrarForm(false);
  };

  // ControlGestionPersonal - darBajaTrabajador()
  const darBaja = (e) => {
    e.preventDefault();
    if (!formBaja.motivo.trim()) { setError("El motivo es obligatorio."); return; }
    const trabajador = trabajadores.find((t) => t.idTrabajador === mostrarBaja);
    setBajas([...bajas, {
      idBajaPersonal: Date.now(),
      fechaBaja: new Date().toISOString().split("T")[0],
      motivo: formBaja.motivo,
      observacion: formBaja.observacion,
      trabajador: trabajador.nombres + " " + trabajador.apellidos,
    }]);
    setTrabajadores(trabajadores.map((t) => t.idTrabajador === mostrarBaja ? { ...t, estado: "Inactivo" } : t));
    setMostrarBaja(null);
    setFormBaja({ motivo: "", observacion: "" });
  };

  const reactivar = (id) => {
    setTrabajadores(trabajadores.map((t) => t.idTrabajador === id ? { ...t, estado: "Activo" } : t));
  };

  return (
    <div className="p-4 md:p-6 space-y-4">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Gestion de Personal</h1>
          <p className="text-sm text-gray-500">Trabajador - Puesto - BajaPersonal | Usuario: {user?.email || "admin"}</p>
        </div>
        <button onClick={abrirNuevo} className="bg-blue-600 text-white px-4 py-2 rounded-lg flex items-center gap-2">
          <Icon name="plus" /> Registrar Trabajador
        </button>
      </div>

      <input value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Buscar por nombres, apellidos, documento o puesto..." className="w-full border rounded-lg px-3 py-2" />

      {filtrados.length === 0 ? (
        <EmptyTable mensaje="No se encontro trabajadores" />
      ) : (
        <div className="overflow-x-auto bg-white rounded-lg border">
          <table className="w-full text-sm">
            <thead className="bg-gray-100">
              <tr>
                <th className="text-left p-3">Nombres</th>
                <th className="text-left p-3">Apellidos</th>
                <th className="text-left p-3">Documento</th>
                <th className="text-left p-3">Telefono</th>
                <th className="text-left p-3">Puesto</th>
                <th className="text-left p-3">Estado</th>
                <th className="text-left p-3">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {filtrados.map((t) => (
                <tr key={t.idTrabajador} className="border-t">
                  <td className="p-3 font-medium">{t.nombres}</td>
                  <td className="p-3">{t.apellidos}</td>
                  <td className="p-3">{t.documento}</td>
                  <td className="p-3">{t.telefono}</td>
                  <td className="p-3">{nombrePuesto(t.idPuesto)}</td>
                  <td className="p-3">
                    <span className={t.estado === "Activo" ? "bg-green-100 text-green-700 px-2 py-1 rounded-full text-xs" : "bg-red-100 text-red-700 px-2 py-1 rounded-full text-xs"}>{t.estado}</span>
                  </td>
                  <td className="p-3 flex gap-2 flex-wrap">
                    <button onClick={() => abrirEditar(t)} className="bg-yellow-500 text-white px-2 py-1 rounded text-xs">Editar</button>
                    {t.estado === "Activo" ? (
                      <button onClick={() => { setMostrarBaja(t.idTrabajador); setError(""); }} className="bg-red-600 text-white px-2 py-1 rounded text-xs">Dar de Baja</button>
                    ) : (
                      <button onClick={() => reactivar(t.idTrabajador)} className="bg-green-600 text-white px-2 py-1 rounded text-xs">Reactivar</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {bajas.length > 0 && (
        <div className="bg-white rounded-lg border p-4">
          <h2 className="font-bold mb-2">Historial de Bajas</h2>
          {bajas.map((b) => (
            <p key={b.idBajaPersonal} className="text-sm border-t py-2">{b.fechaBaja} - {b.trabajador} - Motivo: {b.motivo} {b.observacion ? "- Obs: " + b.observacion : ""}</p>
          ))}
        </div>
      )}

      {mostrarForm && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <form onSubmit={guardar} className="bg-white rounded-xl p-5 w-full max-w-md space-y-3">
            <h2 className="text-lg font-bold">{editando ? "Actualizar Trabajador" : "Registrar Trabajador"}</h2>
            {error && <p className="text-red-600 text-sm">{error}</p>}
            <input value={form.nombres} onChange={(e) => setForm({...form, nombres: e.target.value})} placeholder="Nombres" className="w-full border rounded px-3 py-2" />
            <input value={form.apellidos} onChange={(e) => setForm({...form, apellidos: e.target.value})} placeholder="Apellidos" className="w-full border rounded px-3 py-2" />
            <input value={form.documento} onChange={(e) => setForm({...form, documento: e.target.value})} placeholder="Documento / CI" className="w-full border rounded px-3 py-2" />
            <input value={form.telefono} onChange={(e) => setForm({...form, telefono: e.target.value})} placeholder="Telefono" className="w-full border rounded px-3 py-2" />
            <select value={form.idPuesto} onChange={(e) => setForm({...form, idPuesto: e.target.value})} className="w-full border rounded px-3 py-2">
              {PUESTOS.map((p) => <option key={p.idPuesto} value={p.idPuesto}>{p.nombre} - {p.descripcion}</option>)}
            </select>
            <div className="flex gap-2 justify-end">
              <button type="button" onClick={() => setMostrarForm(false)} className="px-4 py-2 border rounded">Cancelar</button>
              <button type="submit" className="px-4 py-2 bg-blue-600 text-white rounded">Guardar</button>
            </div>
          </form>
        </div>
      )}

      {mostrarBaja && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <form onSubmit={darBaja} className="bg-white rounded-xl p-5 w-full max-w-md space-y-3">
            <h2 className="text-lg font-bold">Dar de Baja Trabajador</h2>
            {error && <p className="text-red-600 text-sm">{error}</p>}
            <input value={formBaja.motivo} onChange={(e) => setFormBaja({...formBaja, motivo: e.target.value})} placeholder="Motivo de baja *" className="w-full border rounded px-3 py-2" />
            <textarea value={formBaja.observacion} onChange={(e) => setFormBaja({...formBaja, observacion: e.target.value})} placeholder="Observacion" className="w-full border rounded px-3 py-2" />
            <div className="flex gap-2 justify-end">
              <button type="button" onClick={() => setMostrarBaja(null)} className="px-4 py-2 border rounded">Cancelar</button>
              <button type="submit" className="px-4 py-2 bg-red-600 text-white rounded">Confirmar Baja</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
