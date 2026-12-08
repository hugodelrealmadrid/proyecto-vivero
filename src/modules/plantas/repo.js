import { catalogoInicial } from "./catalogo.js";

const KEY = "mapache.plantas.demo.v1";
const clone = (v) => JSON.parse(JSON.stringify(v));
const hoy = () => new Date().toISOString();
const leer = () => {
  try { const value = JSON.parse(localStorage.getItem(KEY)); if (value?.version === 1) return value; } catch { /* almacenamiento vacío o inválido */ }
  const lots = catalogoInicial.map((p, i) => ({
    id: `lote-demo-${i + 1}`, codigo: `LOT-${String(i + 1).padStart(3, "0")}`, plantaId: p.id,
    ubicacion: "Vivero central", inicial: 8 + (i % 9), disponible: 8 + (i % 9), salud: "Saludable",
    ingreso: hoy(), observaciones: "Existencia inicial de demostración", demo: true,
  }));
  const initial = { version: 1, plantas: clone(catalogoInicial), lotes: lots, movimientos: [], actividades: [], bajas: [], ordenes: [] };
  guardar(initial);
  return initial;
};
const guardar = (d) => localStorage.setItem(KEY, JSON.stringify(d));
const transaccion = (fn) => { const d = leer(); const result = fn(d); guardar(d); return clone(result); };
const texto = (v) => String(v ?? "").trim();
const cantidadPositiva = (v, label = "La cantidad") => { const n = Number(v); if (!Number.isInteger(n) || n <= 0) throw Error(`${label} debe ser un número entero mayor que cero.`); return n; };

export const plantasRepo = {
  modo: "demostracion local",
  async listar() { return clone(leer()); },
  async guardarPlanta(datos, id) {
    return transaccion((d) => {
      const nombre = texto(datos.nombre); const cientifico = texto(datos.cientifico);
      if (!nombre || !cientifico || !texto(datos.categoria)) throw Error("Completa el nombre, nombre científico y categoría.");
      const duplicada = d.plantas.find((p) => p.id !== id && (p.nombre.toLocaleLowerCase("es") === nombre.toLocaleLowerCase("es") || p.cientifico.toLocaleLowerCase("es") === cientifico.toLocaleLowerCase("es")));
      if (duplicada) {
        const coincideNombre = duplicada.nombre.toLocaleLowerCase("es") === nombre.toLocaleLowerCase("es");
        const coincideCientifico = duplicada.cientifico.toLocaleLowerCase("es") === cientifico.toLocaleLowerCase("es");
        const coincide = coincideNombre && coincideCientifico ? "el nombre común y el científico" : coincideNombre ? "el nombre común" : "el nombre científico";
        throw Error(`Esta planta ya está en el catálogo: ${duplicada.nombre} (${duplicada.cientifico}). Coincide ${coincide}. Busca esa planta en el catálogo o registra otra especie.`);
      }
      const precio = Number(datos.precio); if (!Number.isFinite(precio) || precio < 0) throw Error("El precio debe ser un número igual o mayor que cero.");
      const prev = d.plantas.find((p) => p.id === id);
      const p = { ...prev, ...datos, id: id ?? crypto.randomUUID(), codigo: prev?.codigo ?? `PL-${Date.now().toString().slice(-6)}`, nombre, cientifico, precio, estado: datos.estado ?? "ACTIVA", demo: false };
      if (prev) d.plantas[d.plantas.indexOf(prev)] = p; else d.plantas.unshift(p);
      return p;
    });
  },
  async crearLote(datos) { return transaccion((d) => {
    const n = cantidadPositiva(datos.cantidad);
    if (!d.plantas.some((p) => p.id === datos.plantaId && p.estado === "ACTIVA")) throw Error("Selecciona una planta activa.");
    const l = { id: crypto.randomUUID(), codigo: texto(datos.codigo) || `LOT-${Date.now().toString().slice(-6)}`, plantaId: datos.plantaId, ubicacion: texto(datos.ubicacion) || "Vivero central", inicial: n, disponible: n, salud: datos.salud || "Saludable", ingreso: datos.ingreso || hoy(), observaciones: texto(datos.observaciones), demo: false };
    if (d.lotes.some((x) => x.codigo.toLocaleLowerCase("es") === l.codigo.toLocaleLowerCase("es"))) throw Error("Ese código de lote ya está registrado.");
    d.lotes.unshift(l); d.movimientos.unshift({ id: crypto.randomUUID(), loteId: l.id, tipo: "ENTRADA", cantidad: n, motivo: "Ingreso de lote", fecha: hoy() }); return l;
  }); },
  async mover(loteId, tipo, cantidad, motivo) { return transaccion((d) => {
    const l = d.lotes.find((x) => x.id === loteId); if (!l) throw Error("No se encontró el lote.");
    const n = cantidadPositiva(cantidad); if (tipo === "SALIDA" && n > l.disponible) throw Error("La cantidad supera las existencias disponibles.");
    l.disponible += tipo === "ENTRADA" ? n : -n; l.actualizado = hoy();
    d.movimientos.unshift({ id: crypto.randomUUID(), loteId, tipo, cantidad: n, motivo: texto(motivo) || (tipo === "ENTRADA" ? "Entrada de inventario" : "Salida de inventario"), fecha: hoy() }); return l;
  }); },
  async actualizarSalud(loteId, salud) { return transaccion((d) => { const l = d.lotes.find((x) => x.id === loteId); if (!l) throw Error("No se encontró el lote."); l.salud = salud; l.actualizado = hoy(); return l; }); },
  async guardarActividad(datos, id) { return transaccion((d) => {
    if (!datos.tipo || !datos.fecha || !datos.descripcion || !datos.plantaId) throw Error("Completa planta, tipo, fecha y descripción.");
    const a = { ...datos, id: id ?? crypto.randomUUID(), estado: datos.estado || "Pendiente", actualizado: hoy() };
    const prev = d.actividades.find((x) => x.id === id); if (prev) d.actividades[d.actividades.indexOf(prev)] = a; else d.actividades.unshift(a); return a;
  }); },
  async darDeBaja({ plantaId, loteId, cantidad, motivo, responsable, observaciones }) { return transaccion((d) => {
    if (!texto(motivo) || !texto(responsable)) throw Error("El motivo y la persona responsable son obligatorios.");
    const p = d.plantas.find((x) => x.id === plantaId); if (!p) throw Error("Selecciona una planta válida.");
    let n = 0;
    if (loteId) { const l = d.lotes.find((x) => x.id === loteId && x.plantaId === plantaId); if (!l) throw Error("El lote no corresponde a esa planta."); n = cantidadPositiva(cantidad); if (n > l.disponible) throw Error("La cantidad de baja supera las existencias del lote."); l.disponible -= n; l.salud = "Dada de baja"; d.movimientos.unshift({ id: crypto.randomUUID(), loteId, tipo: "BAJA", cantidad: n, motivo: texto(motivo), fecha: hoy() }); }
    else { if (p.estado !== "ACTIVA") throw Error("La planta ya está inactiva."); p.estado = "INACTIVA"; for (const l of d.lotes.filter((x) => x.plantaId === plantaId && x.disponible > 0)) { n += l.disponible; d.movimientos.unshift({ id: crypto.randomUUID(), loteId: l.id, tipo: "BAJA", cantidad: l.disponible, motivo: texto(motivo), fecha: hoy() }); l.disponible = 0; l.salud = "Dada de baja"; } }
    const b = { id: crypto.randomUUID(), plantaId, loteId: loteId || null, cantidad: n, motivo: texto(motivo), responsable: texto(responsable), observaciones: texto(observaciones), fecha: hoy() }; d.bajas.unshift(b); return b;
  }); },
  async crearOrden(datos, id) { return transaccion((d) => {
    const items = (datos.items || []).map((i) => { const cantidad = cantidadPositiva(i.cantidad, "Cada cantidad"); const precio = Number(i.precio); if (!i.nombre || !Number.isFinite(precio) || precio < 0) throw Error("Revisa el nombre y el precio de los suministros."); return { ...i, cantidad, precio, subtotal: Math.round(cantidad * precio * 100) / 100 }; });
    if (!items.length) throw Error("Agrega al menos un suministro.");
    if (!texto(datos.sucursal) || !texto(datos.proveedor) || !texto(datos.responsable)) throw Error("Completa sucursal, proveedor y responsable.");
    const previo = d.ordenes.find((x) => x.id === id);
    if (previo && previo.estado !== "Borrador") throw Error("Solo puedes editar una orden en estado Borrador.");
    const o = { ...previo, id: previo?.id ?? crypto.randomUUID(), numero: previo?.numero ?? `OC-${new Date().toISOString().slice(0,10).replaceAll("-", "")}-${String(d.ordenes.length + 1).padStart(3,"0")}`, fecha: previo?.fecha ?? hoy(), sucursal: texto(datos.sucursal), proveedor: texto(datos.proveedor), responsable: texto(datos.responsable), observaciones: texto(datos.observaciones), estado: previo?.estado ?? "Borrador", items, total: Math.round(items.reduce((s,i)=>s+i.subtotal,0)*100)/100 };
    if (previo) d.ordenes[d.ordenes.indexOf(previo)] = o; else d.ordenes.unshift(o); return o;
  }); },
  async actualizarEstadoOrden(id, estado) { return transaccion((d) => {
    const o = d.ordenes.find((x) => x.id === id); if (!o) throw Error("No se encontró la orden.");
    if (!["Borrador", "Pendiente", "Aprobada", "Rechazada", "Enviada", "Recibida", "Cancelada"].includes(estado)) throw Error("Estado de orden no válido.");
    o.estado = estado; o.actualizado = hoy(); return o;
  }); },
};
