import test from "node:test";
import assert from "node:assert/strict";
import { createLocalRepo } from "../src/modules/mapache/localRepo.js";
import { validarTraslado } from "../src/modules/mapache/rules.js";

const nuevo = () => createLocalRepo(null);
// Semilla: el material 3 está en la sucursal 2 (stock 3, 25 unidades) y en la 1 (stock 4, sin movimientos).

test("reglas UC13: cantidad positiva con hasta 3 decimales y motivo obligatorio", () => {
  assert.deepEqual(Object.keys(validarTraslado({ cantidad: "", motivo: "" })), ["cantidad", "motivo"]);
  assert.match(validarTraslado({ cantidad: "0", motivo: "x" }).cantidad, /mayor que 0/);
  assert.match(validarTraslado({ cantidad: "-2", motivo: "x" }).cantidad, /mayor que 0/);
  assert.match(validarTraslado({ cantidad: "abc", motivo: "x" }).cantidad, /número/);
  assert.match(validarTraslado({ cantidad: "1,2345", motivo: "x" }).cantidad, /3 decimales/);
  assert.deepEqual(validarTraslado({ cantidad: "2,5", motivo: "reparto" }), {});
});

test("UC13 traslada: salida en el origen, entrada en el destino y saldo total sin cambios", async () => {
  const repo = nuevo();
  const antes = await repo.listarStock();
  const r = await repo.trasladarStock(3, 4, "10", "Reparto entre sucursales", "k1");
  assert.equal(r.repetido, false);
  const despues = await repo.listarStock();
  const cant = (lista, id) => lista.find((s) => s.stock_id === id).cantidad;
  assert.equal(cant(despues, 3), cant(antes, 3) - 10);
  assert.equal(cant(despues, 4), cant(antes, 4) + 10);
  const movs = (await repo.listarMovimientos()).filter((m) => m.origen === "Traslado");
  assert.deepEqual(movs.map((m) => m.tipo).sort(), ["ENTRADA", "SALIDA"]);
  assert.equal((await repo.listarTraslados()).length, 1);
});

test("UC13 4a: rechaza datos inválidos sin registrar nada", async () => {
  const repo = nuevo();
  await assert.rejects(repo.trasladarStock(3, 4, "0", "x", "a"), /mayor que 0/);
  await assert.rejects(repo.trasladarStock(3, 4, "5", "  ", "b"), /motivo/);
  assert.equal((await repo.listarTraslados()).length, 0);
});

test("UC13 4c: misma sucursal, material distinto o saldo insuficiente", async () => {
  const repo = nuevo();
  await assert.rejects(repo.trasladarStock(3, 3, "1", "x", "c"), /sucursales activas distintas/);
  await assert.rejects(repo.trasladarStock(3, 1, "1", "x", "d"), /mismo producto/);
  await assert.rejects(repo.trasladarStock(3, 4, "999", "x", "e"), /supera el stock/);
  assert.equal((await repo.listarTraslados()).length, 0);
});

test("UC13 5a: repetir la misma clave no duplica; la clave con otros datos se rechaza", async () => {
  const repo = nuevo();
  const a = await repo.trasladarStock(3, 4, "5", "Reparto", "clave-1");
  const b = await repo.trasladarStock(3, 4, "5", "Reparto", "clave-1");
  assert.equal(b.id, a.id);
  assert.equal(b.repetido, true);
  assert.equal((await repo.listarTraslados()).length, 1);
  await assert.rejects(repo.trasladarStock(3, 4, "6", "Reparto", "clave-1"), /clave ya pertenece/);
});

test("UC13: no traslada desde o hacia una sucursal inactiva", async () => {
  const repo = nuevo();
  repo._db().sucursales.find((s) => s.id === 1).estado = "INACTIVA";
  await assert.rejects(repo.trasladarStock(3, 4, "1", "x", "f"), /inactiva/);
});
