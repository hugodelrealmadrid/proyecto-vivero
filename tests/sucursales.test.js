import test from "node:test";
import assert from "node:assert/strict";
import { createLocalRepo } from "../src/modules/mapache/localRepo.js";
import { siguienteCodigo, validarSucursal } from "../src/modules/mapache/rules.js";

const nuevo = () => createLocalRepo(null); // sin localStorage: solo memoria
const datos = { nombre: "Sucursal Sacaba", direccion: "Av. Villazón Km 5", telefono: "4701234" };

test("validación: obligatorios y formato de teléfono (UC1 4b, 4c)", () => {
  assert.deepEqual(Object.keys(validarSucursal({ nombre: "", direccion: "", telefono: "" })), ["nombre", "direccion", "telefono"]);
  assert.ok(validarSucursal({ ...datos, telefono: "abc123" }).telefono);
  assert.deepEqual(validarSucursal({ ...datos, telefono: "+591 70000000" }), {});
});

test("código secuencial SUC-001 (UC1 5a)", () => {
  assert.equal(siguienteCodigo([]), "SUC-001");
  assert.equal(siguienteCodigo([{ codigo: "SUC-009" }, { codigo: "SUC-002" }]), "SUC-010");
});

test("UC1 registra con código, estado ACTIVA y bitácora; rechaza nombre repetido (4a)", async () => {
  const repo = nuevo();
  const s = await repo.registrarSucursal(datos);
  assert.equal(s.codigo, "SUC-003");
  assert.equal(s.estado, "ACTIVA");
  assert.equal((await repo.bitacora()).at(-1).accion, "INSERT");
  await assert.rejects(repo.registrarSucursal({ ...datos, nombre: "  sucursal   SACABA " }), /Ya existe una sucursal/);
  await assert.rejects(repo.registrarSucursal({ ...datos, nombre: "" }), /obligatorio/);
});

test("UC2 edita, no choca con otro nombre (4a) y no edita inactivas", async () => {
  const repo = nuevo();
  const e = await repo.editarSucursal(1, { nombre: "Sucursal Central Norte", direccion: "Nueva dirección 1", telefono: "4401011" });
  assert.equal(e.nombre, "Sucursal Central Norte");
  await assert.rejects(repo.editarSucursal(1, { ...datos, nombre: "Sucursal Quillacollo" }), /Ya existe/);
  await repo.editarSucursal(1, { ...datos, nombre: "Sucursal Central Norte" }); // su propio nombre es válido
  const libre = await repo.registrarSucursal(datos);
  await repo.darDeBajaSucursal(libre.id);
  await assert.rejects(repo.editarSucursal(libre.id, datos), /activas/);
});

test("UC3 exige confirmar personal y stock; libera personal y da de baja el stock como AJUSTE (1a, 1b)", async () => {
  const repo = nuevo();
  await assert.rejects(repo.darDeBajaSucursal(1), /personal asignado/);
  await assert.rejects(repo.darDeBajaSucursal(1, { confirmaPersonal: true }), /stock de materiales/);
  const s = await repo.darDeBajaSucursal(1, { confirmaPersonal: true, confirmaStock: true });
  assert.equal(s.estado, "INACTIVA");
  assert.ok(s.fecha_baja);
  assert.equal((await repo.listarPersonal()).filter((e) => e.sucursal_id === 1).length, 0);
  assert.ok((await repo.listarStock(1)).every((x) => x.disponible === 0));
  const baja = (await repo.listarMovimientos()).filter((m) => m.referencia === "Baja por cierre de sucursal");
  assert.equal(baja.length, 2);
  assert.ok(baja.every((m) => m.tipo === "AJUSTE" && m.cantidad < 0));
  assert.equal((await repo.listarSucursales()).find((x) => x.id === 1).personal, 0);
  await assert.rejects(repo.darDeBajaSucursal(1, { confirmaPersonal: true, confirmaStock: true }), /ya está inactiva/);
  await assert.rejects(repo.asignarPersonal(1, 7, 2), /inactiva/);
});

test("UC3 sin personal ni stock se da de baja directo (3a cancelar = no llamar)", async () => {
  const repo = nuevo();
  const s = await repo.registrarSucursal(datos);
  assert.equal((await repo.darDeBajaSucursal(s.id)).estado, "INACTIVA");
});

test("UC4 asigna con puesto; reasignar pide confirmación (3a) y conserva el historial", async () => {
  const repo = nuevo();
  const libres = (await repo.listarPersonal()).filter((e) => !e.sucursal_id);
  assert.deepEqual(libres.map((e) => e.id), [7]);
  await assert.rejects(repo.asignarPersonal(1, 7, 999), /puesto/);
  await repo.asignarPersonal(1, 7, 2);
  assert.equal((await repo.listarPersonal()).find((e) => e.id === 7).sucursal_id, 1);
  await assert.rejects(repo.asignarPersonal(1, 6, 2), /ya está asignado a Sucursal Quillacollo\. ¿Reasignarlo\?/);
  await repo.asignarPersonal(1, 6, 2, { reasignar: true });
  const elena = (await repo.listarPersonal()).find((e) => e.id === 6);
  assert.equal(elena.sucursal_id, 1);
  assert.equal(repo._db().asignaciones.filter((a) => a.empleado_id === 6).length, 2); // historial
  await assert.rejects(repo.asignarPersonal(1, 6, 2), /ya está asignado a esta sucursal/);
});

test("UC5 lista sucursales con personal vigente", async () => {
  const repo = nuevo();
  const lista = await repo.listarSucursales();
  assert.deepEqual(lista.map((s) => [s.codigo, s.personal]), [["SUC-001", 4], ["SUC-002", 2]]);
});
