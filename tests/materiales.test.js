import test from "node:test";
import assert from "node:assert/strict";
import { createLocalRepo } from "../src/modules/mapache/localRepo.js";
import { codigoComprobante, totalCompra, validarItemsCompra, validarProveedor, validarUmbral } from "../src/modules/mapache/rules.js";

const nuevo = () => createLocalRepo(null);
const prov = { nombre: "Viveros del Sur", contacto: "70011122", materiales: [1] };

test("reglas: proveedor, umbral, líneas de compra, total y comprobante", () => {
  assert.deepEqual(Object.keys(validarProveedor({ nombre: "", contacto: "", materiales: [] })), ["nombre", "contacto", "materiales"]);
  assert.equal(validarUmbral("-3"), "El umbral debe ser un número positivo.");
  assert.equal(validarUmbral("abc"), "El umbral debe ser un número.");
  assert.equal(validarUmbral("2,5"), "");
  assert.match(validarItemsCompra([{ material_id: 1, cantidad: "0", precio_unitario: "5" }]), /cantidad/);
  assert.equal(totalCompra([{ cantidad: "3", precio_unitario: "12.5" }, { cantidad: "2", precio_unitario: "0,25" }]), 38);
  assert.equal(codigoComprobante(42), "CMP-000042");
});

test("UC6 registra proveedor compartido; evita duplicado nombre/contacto y exige datos (4a)", async () => {
  const repo = nuevo();
  const p = await repo.registrarProveedor(prov);
  assert.equal(p.estado, "ACTIVO");
  await assert.rejects(repo.registrarProveedor({ ...prov, nombre: " viveros DEL sur " }), /Ya existe un proveedor/);
  await assert.rejects(repo.registrarProveedor({ ...prov, contacto: "" }), /contacto/);
  const r = (await repo.listarProveedores()).find((x) => x.id === p.id);
  assert.deepEqual(r.materiales.map((m) => m.tipo), ["Sustrato"]);
});

test("UC7 edita proveedor activo y rechaza datos inválidos (4a)", async () => {
  const repo = nuevo();
  const e = await repo.editarProveedor(1, { nombre: "Agroinsumos Valle", contacto: "4412345", materiales: [1, 2] });
  assert.equal(e.nombre, "Agroinsumos Valle");
  await assert.rejects(repo.editarProveedor(1, { nombre: "X", contacto: " ", materiales: [1] }), /contacto/);
});

test("UC10 baja de proveedor: conserva historial y bloquea si hay compra pendiente (2a)", async () => {
  const repo = nuevo();
  repo._db().compras.push({ id: 99, proveedor_id: 2, sucursal_id: 2, usuario: "x", fecha: new Date().toISOString(), estado: "PENDIENTE", items: [] });
  await assert.rejects(repo.darDeBajaProveedor(2), /pendiente de recepción/);
  const p = await repo.darDeBajaProveedor(1);
  assert.equal(p.estado, "INACTIVO");
  assert.equal((await repo.listarCompras()).filter((c) => c.proveedor_id === 1).length, 1);
  await assert.rejects(repo.editarProveedor(1, prov), /activos/);
  await assert.rejects(repo.registrarCompra(1, 1, [{ material_id: 1, cantidad: 1, precio_unitario: 1 }]), /inactivo/);
});

test("UC8 registra compra, actualiza stock (también material nuevo en la sucursal) y genera comprobante", async () => {
  const repo = nuevo();
  const antes = (await repo.listarStock(2)).find((s) => s.material_id === 3).disponible;
  const r = await repo.registrarCompra(2, 1, [
    { material_id: 3, cantidad: "5", precio_unitario: "12" },
    { material_id: 4, cantidad: "10", precio_unitario: "28,5" },
  ]);
  assert.match(r.comprobante, /^CMP-\d{6}$/);
  const stock = await repo.listarStock(2);
  assert.equal(stock.find((s) => s.material_id === 3).disponible, antes + 5);
  assert.equal(stock.find((s) => s.material_id === 4).disponible, 10);
  const c = (await repo.listarCompras()).find((x) => x.id === r.id);
  assert.equal(c.total, 345);
  assert.equal(c.sucursal, "Sucursal Quillacollo");
});

test("UC8 todo o nada: una línea inválida no modifica el stock (6a)", async () => {
  const repo = nuevo();
  const antes = JSON.stringify(await repo.listarStock());
  await assert.rejects(repo.registrarCompra(1, 1, [{ material_id: 1, cantidad: 5, precio_unitario: 1 }, { material_id: 2, cantidad: -1, precio_unitario: 1 }]), /cantidad/);
  await assert.rejects(repo.registrarCompra(1, 777, [{ material_id: 1, cantidad: 5, precio_unitario: 1 }]), /proveedor/);
  assert.equal(JSON.stringify(await repo.listarStock()), antes);
});

test("UC9 consulta stock por sucursal y de todas", async () => {
  const repo = nuevo();
  assert.equal((await repo.listarStock()).length, 4);
  const central = await repo.listarStock(1);
  assert.ok(central.every((s) => s.sucursal === "Sucursal Central"));
  assert.deepEqual(central.filter((s) => s.bajo).map((s) => s.material).sort(), ["Insecticida orgánico", "Maceta de barro N.° 5"]);
});

test("UC11 genera alertas de bajo stock sin repetirlas y permite atenderlas", async () => {
  const repo = nuevo();
  const alertas = await repo.listarAlertas();
  assert.equal(alertas.filter((a) => !a.atendida).length, 2);
  assert.equal(await repo.verificarStock(), 0); // no repite mientras siga pendiente
  await repo.atenderAlerta(alertas[0].id);
  assert.equal(await repo.verificarStock(), 1); // sigue bajo: la siguiente verificación vuelve a avisar
  const final = await repo.listarAlertas();
  assert.equal(final.filter((a) => a.atendida).length, 1);
  assert.equal(final.filter((a) => !a.atendida).length, 2);
});

test("UC12 define umbral positivo por material y sucursal sin tocar alertas previas (4a)", async () => {
  const repo = nuevo();
  const previas = await repo.listarAlertas();
  await assert.rejects(repo.configurarUmbral(1, 1, "-2"), /positivo/);
  await assert.rejects(repo.configurarUmbral(1, 1, "diez"), /número/);
  await repo.configurarUmbral(1, 1, "50");
  assert.equal((await repo.listarStock(1)).find((s) => s.material_id === 1).umbral, 50);
  await repo.configurarUmbral(2, 2, 4); // material sin stock en la sucursal: se habilita
  assert.equal((await repo.listarStock(2)).find((s) => s.material_id === 2).umbral, 4);
  const despues = await repo.listarAlertas();
  for (const a of previas) assert.equal(despues.find((x) => x.id === a.id).mensaje, a.mensaje);
});

test("catálogo de materiales: registra y evita duplicados", async () => {
  const repo = nuevo();
  await repo.registrarMaterial({ nombre: "Perlita (bolsa 5 L)", tipo: "Sustrato", unidad: "bolsa", costo: "22" });
  await assert.rejects(repo.registrarMaterial({ nombre: "perlita (bolsa 5 l)", tipo: "Sustrato", unidad: "bolsa", costo: 1 }), /Ya existe/);
  await assert.rejects(repo.registrarMaterial({ nombre: "Malla", tipo: "", unidad: "m", costo: 1 }), /tipo/);
});
