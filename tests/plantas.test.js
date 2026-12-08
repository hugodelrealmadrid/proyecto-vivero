import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { catalogoInicial } from "../src/modules/plantas/catalogo.js";
import { plantasRepo } from "../src/modules/plantas/repo.js";

class Memoria {
  data = new Map();
  getItem(k) { return this.data.get(k) ?? null; }
  setItem(k, v) { this.data.set(k, String(v)); }
}

test("catálogo de demostración contiene 50 especies con cuidados individuales", () => {
  assert.equal(catalogoInicial.length, 50);
  assert.equal(new Set(catalogoInicial.map((p) => p.cientifico)).size, 50);
  assert.ok(catalogoInicial.every((p) => p.descripcion && p.cuidados && p.riego && p.suelo));
  assert.ok(catalogoInicial.every((p) => p.demo && p.precio > 0));
  assert.ok(catalogoInicial.every((p) => p.imagen && p.fotoFuente && p.fotoAtribucion));
  assert.ok(catalogoInicial.every((p) => existsSync(new URL(`../public${p.imagen}`, import.meta.url))));
});

test("modo local persiste los registros y movimientos sin permitir stock negativo", async () => {
  globalThis.localStorage = new Memoria();
  let data = await plantasRepo.listar();
  assert.equal(data.plantas.length, 50);
  const plant = data.plantas[0];
  const lote = await plantasRepo.crearLote({ plantaId: plant.id, cantidad: 4, ubicacion: "Sucursal norte" });
  await plantasRepo.mover(lote.id, "ENTRADA", 2, "Reposición");
  await assert.rejects(plantasRepo.mover(lote.id, "SALIDA", 7), /supera las existencias/);
  await assert.rejects(plantasRepo.mover(lote.id, "SALIDA", -1), /mayor que cero/);
  data = await plantasRepo.listar();
  assert.equal(data.lotes.find((l) => l.id === lote.id).disponible, 6);
  assert.equal(data.movimientos.length, 2);
  assert.equal(JSON.parse(globalThis.localStorage.getItem("mapache.plantas.demo.v1")).lotes.find((l) => l.id === lote.id).disponible, 6);
});

test("actividad y baja conservan historial y rechazan bajas mayores que el lote", async () => {
  globalThis.localStorage = new Memoria();
  const { plantas } = await plantasRepo.listar();
  const lote = await plantasRepo.crearLote({ plantaId: plantas[1].id, cantidad: 3 });
  await plantasRepo.guardarActividad({ plantaId: plantas[1].id, loteId: lote.id, tipo: "Riego", fecha: "2026-12-07", descripcion: "Riego de control", estado: "Programada" });
  await assert.rejects(plantasRepo.darDeBaja({ plantaId: plantas[1].id, loteId: lote.id, cantidad: 4, motivo: "Daño", responsable: "Equipo" }), /supera las existencias/);
  await plantasRepo.darDeBaja({ plantaId: plantas[1].id, loteId: lote.id, cantidad: 2, motivo: "Daño físico", responsable: "Equipo" });
  const data = await plantasRepo.listar();
  assert.equal(data.actividades.length, 1);
  assert.equal(data.bajas.length, 1);
  assert.equal(data.lotes.find((l) => l.id === lote.id).disponible, 1);
  assert.equal(data.movimientos.at(-1).tipo, "ENTRADA");
  assert.equal(data.movimientos[0].tipo, "BAJA");
});

test("orden de compra suma varios suministros y no altera inventario de plantas", async () => {
  globalThis.localStorage = new Memoria();
  const before = (await plantasRepo.listar()).lotes.reduce((s,l) => s + l.disponible, 0);
  const order = await plantasRepo.crearOrden({ sucursal: "Central", proveedor: "Vivero proveedor", responsable: "Ana", items: [
    { nombre: "Compost", unidad: "bolsa", cantidad: 2, precio: 12.5 }, { nombre: "Maceta", unidad: "unidad", cantidad: 3, precio: 8 },
  ] });
  const after = await plantasRepo.listar();
  assert.equal(order.items[0].subtotal, 25);
  assert.equal(order.total, 49);
  assert.equal(after.ordenes.length, 1);
  assert.equal(after.ordenes[0].estado, "Borrador");
  assert.equal(after.lotes.reduce((s,l) => s + l.disponible, 0), before);
});
