import test from "node:test";
import assert from "node:assert/strict";
import { createLocalRepo } from "../src/modules/sucursales/localRepo.js";
import { siguienteCodigo, validarSucursal } from "../src/modules/sucursales/rules.js";

const nueva = () => createLocalRepo(null); // sin localStorage: solo memoria
const datos = { nombre: "Sucursal Sacaba", direccion: "Av. Villazón Km 5", telefono: "4701234" };

test("validación: obligatorios y formato de teléfono (UC1 4b, 4c)", () => {
  assert.deepEqual(Object.keys(validarSucursal({ nombre: "", direccion: "", telefono: "" })), ["nombre", "direccion", "telefono"]);
  assert.ok(validarSucursal({ ...datos, telefono: "abc123" }).telefono);
  assert.deepEqual(validarSucursal(datos), {});
});

test("código secuencial SUC-001 (UC1)", () => {
  assert.equal(siguienteCodigo([]), "SUC-001");
  assert.equal(siguienteCodigo([{ codigo: "SUC-009" }, { codigo: "SUC-002" }]), "SUC-010");
});

test("UC1 registra con código, estado Activa y auditoría; rechaza nombre repetido (4a)", async () => {
  const repo = nueva();
  const s = await repo.registrarSucursal(datos, "Keyra");
  assert.equal(s.codigo, "SUC-003");
  assert.equal(s.estado, "Activa");
  assert.equal(s.creada_por, "Keyra");
  await assert.rejects(repo.registrarSucursal({ ...datos, nombre: "  sucursal   SACABA " }), /Ya existe una sucursal/);
  await assert.rejects(repo.registrarSucursal({ ...datos, nombre: "" }), /obligatorio/);
});

test("UC2 edita y no permite chocar con otro nombre (4a) ni editar inactivas", async () => {
  const repo = nueva();
  const e = await repo.editarSucursal(1, { nombre: "Sucursal Central Norte", direccion: "Nueva dirección 1", telefono: "4401011" }, "Keyra");
  assert.equal(e.nombre, "Sucursal Central Norte");
  await assert.rejects(repo.editarSucursal(1, { ...datos, nombre: "Sucursal Quillacollo" }), /Ya existe/);
  await repo.editarSucursal(1, { ...datos, nombre: "Sucursal Central Norte" }); // su propio nombre sí es válido
  const libre = await repo.registrarSucursal(datos);
  await repo.darDeBaja(libre.id);
  await assert.rejects(repo.editarSucursal(libre.id, datos), /activas/);
});

test("UC3 exige confirmar personal y stock; deja historial, personal sin sucursal y stock en cero (1a, 1b)", async () => {
  const repo = nueva();
  await assert.rejects(repo.darDeBaja(1), /personal asignado/);
  await assert.rejects(repo.darDeBaja(1, { confirmaPersonal: true }), /stock de materiales/);
  const s = await repo.darDeBaja(1, { confirmaPersonal: true, confirmaStock: true }, "Keyra");
  assert.equal(s.estado, "Inactiva");
  assert.equal(s.baja_por, "Keyra");
  assert.equal((await repo.listarEmpleados(1)).length, 0);
  const r = await repo.resumenBaja(1);
  assert.equal(r.stock.length, 0);
  await assert.rejects(repo.darDeBaja(1, { confirmaPersonal: true, confirmaStock: true }), /ya está inactiva/);
  await assert.rejects(repo.asignarPersonal(1, 7), /inactiva/);
});

test("UC3 sin personal ni stock se da de baja directo", async () => {
  const repo = nueva();
  const s = await repo.registrarSucursal(datos);
  assert.equal((await repo.darDeBaja(s.id)).estado, "Inactiva");
});

test("UC4 asigna con permisos del rol; reasignar pide confirmación (3a)", async () => {
  const repo = nueva();
  const disp = await repo.personalDisponible();
  assert.deepEqual(disp.map((e) => e.id).sort(), [6, 7]); // Elena (marcada) y Diego (sin sucursal)
  const e = await repo.asignarPersonal(1, 7, {}, "Keyra");
  assert.equal(e.sucursal_id, 1);
  assert.ok(e.permisos.includes("registrar_actividad_cuidado"));
  await assert.rejects(repo.asignarPersonal(1, 6), /ya está asignado a Sucursal Quillacollo/);
  const r = await repo.asignarPersonal(1, 6, { reasignar: true });
  assert.equal(r.sucursal_id, 1);
  assert.equal(r.disponible, false);
  await assert.rejects(repo.asignarPersonal(1, 6), /ya está asignado a esta sucursal/);
});
