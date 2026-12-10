import test from "node:test";
import assert from "node:assert/strict";
import { personalRepo } from "../src/modules/personal/repo.js";

class Memoria {
  data = new Map();
  getItem(k) { return this.data.get(k) ?? null; }
  setItem(k, v) { this.data.set(k, String(v)); }
}

test("CU01 registra un trabajador y le asigna un puesto", async () => {
  globalThis.localStorage = new Memoria();
  const t = await personalRepo.registrarTrabajador({ nombres: "Ana", apellidos: "Quispe", documento: "1234567", telefono: "70000000", idPuesto: 2 });
  const data = await personalRepo.listar();
  assert.equal(t.estado, "Activo");
  assert.equal(t.idPuesto, 2);
  assert.equal(data.trabajadores.length, 1);
  assert.equal(data.puestos.find((p) => p.idPuesto === 2).nombre, "Jardinero");
  await assert.rejects(
    personalRepo.registrarTrabajador({ nombres: "Luis", apellidos: "Perez", documento: "1234567", telefono: "70111111", idPuesto: 1 }),
    /documento/,
  );
});

test("CU02 actualiza datos y puesto, y rechaza campos vacíos", async () => {
  globalThis.localStorage = new Memoria();
  const t = await personalRepo.registrarTrabajador({ nombres: "Ana", apellidos: "Quispe", documento: "1234567", telefono: "70000000", idPuesto: 2 });
  const actualizado = await personalRepo.actualizarTrabajador(t.idTrabajador, { ...t, telefono: "71234567", idPuesto: 4 });
  assert.equal(actualizado.telefono, "71234567");
  assert.equal(actualizado.idPuesto, 4);
  await assert.rejects(personalRepo.actualizarTrabajador(t.idTrabajador, { ...t, nombres: "  " }), /obligatorios/);
});

test("CU03 da de baja, conserva el historial y no permite una segunda baja", async () => {
  globalThis.localStorage = new Memoria();
  const t = await personalRepo.registrarTrabajador({ nombres: "Ana", apellidos: "Quispe", documento: "1234567", telefono: "70000000", idPuesto: 3 });
  const baja = await personalRepo.darBajaTrabajador({ idTrabajador: t.idTrabajador, motivo: "Renuncia", observacion: "Último día viernes" });
  const data = await personalRepo.listar();
  assert.equal(data.trabajadores[0].estado, "Inactivo");
  assert.equal(data.bajas.length, 1);
  assert.equal(baja.motivo, "Renuncia");
  assert.equal(baja.idTrabajador, t.idTrabajador);
  await assert.rejects(personalRepo.darBajaTrabajador({ idTrabajador: t.idTrabajador, motivo: "Otra" }), /ya está de baja|ya tiene una baja/);
  await assert.rejects(personalRepo.actualizarTrabajador(t.idTrabajador, { ...t, telefono: "70000001" }), /dado de baja/);
});
