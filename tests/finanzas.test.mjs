import assert from "node:assert/strict";
import { test } from "node:test";

import {
  centimos,
  fechaValida,
  monedas,
  hoyEnLima,
} from "../src/app/mi-cuenta/finanzas.ts";

test("importes monetarios exactos", () => {
  for (const [valor, esperado] of [
    ["0", 0],
    ["1,05", 105],
    ["99.9", 9990],
    ["999999999.99", 99999999999],
  ]) {
    assert.equal(centimos(valor), esperado);
  }

  for (const valor of [
    "",
    "-1",
    "abc",
    "1.234",
    "1e3",
    "1000000000",
  ]) {
    assert.equal(centimos(valor), null);
  }
});

test("fechas reales y monedas permitidas", () => {
  assert.equal(fechaValida("2024-02-29"), true);
  assert.equal(fechaValida("2026-02-29"), false);
  assert.equal(fechaValida("2026-13-01"), false);
  assert.equal(fechaValida(hoyEnLima()), true);
  assert.deepEqual(monedas, ["PEN", "USD", "EUR"]);
});

test("saldos actuales: apertura, ingresos, gastos, crédito y fechas futuras", async () => {
  const { calcularSaldos } = await import("../src/app/mi-cuenta/finanzas.ts");
  const cuenta = (id, account_type, opening_balance_cents, opened_on = "2026-11-01") =>
    ({ id, account_type, opening_balance_cents, opened_on, currency: "PEN", archived_at: null });
  const movimiento = (account_id, movement_type, amount_cents, occurred_on = "2026-12-09") =>
    ({ account_id, movement_type, amount_cents, occurred_on });
  const cuentas = [
    cuenta("efectivo", "other", 10000),
    cuenta("credito", "credit_card", 3000),
    cuenta("futura", "other", 1000, "2027-01-01"),
  ];
  const movimientos = [
    movimiento("efectivo", "income", 5000),
    movimiento("efectivo", "expense", 2500),
    movimiento("credito", "expense", 2000),
    movimiento("credito", "income", 1000),
    movimiento("efectivo", "income", 999, "2027-01-01"),
    movimiento("futura", "income", 999),
    movimiento("otra", "income", 999),
  ];
  assert.deepEqual(calcularSaldos(cuentas, movimientos, "2026-12-27"), {
    efectivo: 12500,
    credito: -4000,
    futura: 0,
  });
});

test("resumen mensual separa monedas, apertura, crédito y cuentas archivadas", async () => {
  const { resumenMensual } = await import("../src/app/mi-cuenta/finanzas.ts");
  const cuenta = (id, currency, account_type, opening_balance_cents, archived_at = null) =>
    ({ id, currency, account_type, opening_balance_cents, archived_at, opened_on: "2026-11-01" });
  const movimiento = (account_id, movement_type, amount_cents, occurred_on, category_id = 1) =>
    ({ account_id, movement_type, amount_cents, occurred_on, category_id });
  const cuentas = [
    cuenta("pen", "PEN", "other", 10000),
    cuenta("usd", "USD", "other", 2000),
    cuenta("tarjeta", "PEN", "credit_card", 500),
    cuenta("archivada", "PEN", "other", 999, "2026-12-20"),
  ];
  const movimientos = [
    movimiento("pen", "income", 2000, "2026-11-30"),
    movimiento("pen", "income", 3000, "2026-12-01"),
    movimiento("pen", "expense", 1000, "2026-12-10"),
    movimiento("tarjeta", "expense", 250, "2026-12-10", 2),
    movimiento("usd", "expense", 100, "2026-12-10"),
    movimiento("pen", "income", 900, "2026-12-28"),
    movimiento("archivada", "expense", 100, "2026-12-12"),
  ];
  const [pen, usd] = resumenMensual(cuentas, movimientos, [
    { id: 1, name: "Alimentación" }, { id: 2, name: "Compras" },
  ], "2026-12-27");
  assert.equal(pen.moneda, "PEN");
  assert.equal(pen.saldoDisponible, 14000);
  assert.equal(pen.deuda, 750);
  assert.equal(pen.ingresos, 3000);
  assert.equal(pen.gastos, 1350);
  assert.equal(pen.balance, 1650);
  assert.deepEqual(pen.categorias.map(c => [c.nombre, c.importe]), [["Alimentación", 1100], ["Compras", 250]]);
  assert.equal(usd.moneda, "USD");
  assert.equal(usd.saldoDisponible, 1900);
  assert.equal(usd.gastos, 100);
  assert.deepEqual(resumenMensual([], [], [], "2026-12-27"), []);
});

test("saldo a favor de tarjeta no se cuenta como efectivo", async () => {
  const { resumenMensual } = await import("../src/app/mi-cuenta/finanzas.ts");
  const [r] = resumenMensual(
    [{ id: "t", currency: "PEN", account_type: "credit_card", opening_balance_cents: 100, opened_on: "2026-12-01", archived_at: null }],
    [{ account_id: "t", movement_type: "income", amount_cents: 500, occurred_on: "2026-12-02" }],
    [], "2026-12-27");
  assert.equal(r.saldoDisponible, 0);
  assert.equal(r.deuda, 0);
  assert.equal(r.saldoFavor, 400);
});


test("selector distingue cuentas individuales, personales y compartidas y valida el ID", async () => {
  const { seleccionResumen } = await import("../src/app/mi-cuenta/finanzas.ts");
  const cuentas = [
    { id: "bcp", name: "BCP", is_shared: false },
    { id: "yape", name: "Yape", is_shared: false },
    { id: "hogar", name: "Hogar", is_shared: true },
  ];
  const general = seleccionResumen(cuentas, "general");
  assert.deepEqual(general.grupos.map(g => g.cuentas.map(c => c.id)), [["bcp", "yape"], ["hogar"]]);
  assert.deepEqual(seleccionResumen(cuentas, "personales").grupos[0].cuentas.map(c => c.id), ["bcp", "yape"]);
  assert.deepEqual(seleccionResumen(cuentas, "compartidas").grupos[0].cuentas.map(c => c.id), ["hogar"]);
  const individual = seleccionResumen(cuentas, "yape");
  assert.equal(individual.seleccion, "yape");
  assert.equal(individual.grupos[0].nombre, "Yape");
  assert.deepEqual(individual.grupos[0].cuentas.map(c => c.id), ["yape"]);
  assert.equal(seleccionResumen(cuentas, "hogar").grupos[0].compartida, true);
  // ID no autorizado o parámetro duplicado: nunca se incorpora una cuenta ajena.
  assert.equal(seleccionResumen(cuentas, "ajena").seleccion, "general");
  assert.equal(seleccionResumen(cuentas, ["bcp", "yape"]).seleccion, "general");
  assert.deepEqual(seleccionResumen([], "ajena").grupos, []);
});

test("filtro mensual usa el día actual o último día del mes y rechaza valores inválidos", async () => {
  const { periodoResumen } = await import("../src/app/mi-cuenta/finanzas.ts");
  const hoy = "2026-12-27";
  assert.deepEqual(periodoResumen("2026-12", hoy), { mes: "2026-12", corte: hoy, esActual: true });
  assert.deepEqual(periodoResumen("2026-11", hoy), { mes: "2026-11", corte: "2026-11-30", esActual: false });
  assert.equal(periodoResumen("2024-02", hoy).corte, "2024-02-29");
  assert.equal(periodoResumen("2026-02", hoy).corte, "2026-02-28");
  for (const valor of [undefined, "2027-01", "2026-13", "0000-01", "2026-1", "2026-11-01", ["2026-11"]]) {
    assert.equal(periodoResumen(valor, hoy).corte, hoy);
  }
});

test("los indicadores históricos y categorías solo incluyen movimientos de la cuenta seleccionada", async () => {
  const { periodoResumen, seleccionResumen, resumenMensual } = await import("../src/app/mi-cuenta/finanzas.ts");
  const cuenta = (id, currency, is_shared, opening_balance_cents, archived_at = null) => ({
    id, name: id, currency, is_shared, opening_balance_cents, archived_at,
    account_type: "other", opened_on: "2026-10-01",
  });
  const cuentas = [
    cuenta("bcp", "PEN", false, 10000),
    cuenta("yape", "PEN", false, 1000),
    cuenta("usd", "USD", false, 1000),
    cuenta("hogar", "PEN", true, 2000),
    cuenta("archivada", "PEN", false, 5000, "2026-12-02T04:00:00Z"),
  ];
  const m = (account_id, movement_type, amount_cents, occurred_on, category_id = 1) =>
    ({ account_id, movement_type, amount_cents, occurred_on, category_id });
  const movimientos = [
    m("bcp", "income", 1500, "2026-10-31"), m("bcp", "expense", 300, "2026-11-01"),
    m("bcp", "income", 900, "2026-12-01"), m("yape", "expense", 700, "2026-11-01"),
    m("hogar", "expense", 200, "2026-11-02", 2), m("usd", "income", 100, "2026-11-30"),
    m("ajena", "expense", 100000, "2026-11-30"),
  ];
  const categorias = [{id: 1, name: "Compras"}, {id: 2, name: "Hogar"}];
  const corte = periodoResumen("2026-11", "2026-12-27").corte;
  const solo = seleccionResumen(cuentas, "bcp").grupos[0].cuentas;
  const [bcp] = resumenMensual(solo, movimientos, categorias, corte);
  assert.equal(bcp.saldoDisponible, 11200);
  assert.equal(bcp.ingresos, 0);
  assert.equal(bcp.gastos, 300);
  assert.deepEqual(bcp.categorias, [{id: 1, nombre: "Compras", importe: 300}]);
  const [hogar] = resumenMensual(seleccionResumen(cuentas, "compartidas").grupos[0].cuentas, movimientos, categorias, corte);
  assert.equal(hogar.gastos, 200);
  const [pen, usd] = resumenMensual(seleccionResumen(cuentas, "personales").grupos[0].cuentas, movimientos, categorias, corte);
  assert.equal(pen.saldoDisponible, 16500); // incluida la cuenta aún activa al cierre
  assert.equal(pen.gastos, 1000);
  assert.equal(usd.saldoDisponible, 1100);
  const [archivada] = resumenMensual([cuentas[4]], [], [], "2026-12-27");
  assert.equal(archivada.saldoDisponible, 0);
  assert.equal(resumenMensual([cuentas[4]], [], [], "2026-12-27", true)[0].saldoDisponible, 5000);
});

test("límite de crédito: apertura, compras, pagos y movimientos futuros", async () => {
  const { calcularSaldos, estadoCredito } = await import("../src/app/mi-cuenta/finanzas.ts");
  const tarjeta = { id: "tarjeta", account_type: "credit_card", opening_balance_cents: 100000, credit_limit_cents: 500000, opened_on: "2026-12-01", currency: "PEN" };
  const compra = { account_id: tarjeta.id, movement_type: "expense", amount_cents: 30000, occurred_on: "2026-12-05" };
  const pago = { ...compra, movement_type: "income", amount_cents: 20000, occurred_on: "2026-12-06" };
  const futura = { ...compra, amount_cents: 900000, occurred_on: "2027-01-01" };
  const estado = (movimientos, corte) => estadoCredito(tarjeta.credit_limit_cents, calcularSaldos([tarjeta], movimientos, corte)[tarjeta.id]);
  assert.deepEqual(estado([], "2026-12-01"), { limite: 500000, utilizado: 100000, disponible: 400000, exceso: 0, saldoFavor: 0, porcentaje: 20 });
  assert.equal(estado([compra, pago, futura], "2026-12-05").disponible, 370000);
  assert.equal(estado([compra, pago, futura], "2026-12-27").disponible, 390000);
  assert.equal(estado([pago, futura], "2026-12-27").disponible, 420000);
});

test("crédito excedido, saldo a favor y tarjetas sin límite previo", async () => {
  const { estadoCredito } = await import("../src/app/mi-cuenta/finanzas.ts");
  assert.deepEqual(estadoCredito(500000, -600000), { limite: 500000, utilizado: 600000, disponible: 0, exceso: 100000, saldoFavor: 0, porcentaje: 120 });
  assert.deepEqual(estadoCredito(500000, 20000), { limite: 500000, utilizado: 0, disponible: 500000, exceso: 0, saldoFavor: 20000, porcentaje: 0 });
  assert.deepEqual(estadoCredito(null, -12000), { limite: null, utilizado: 12000, disponible: null, exceso: null, saldoFavor: 0, porcentaje: null });
});


test("movimientos históricos alimentan métricas pero no alteran el saldo o crédito disponible", async () => {
  const { calcularSaldos, resumenMensual, estadoCredito } = await import("../src/app/mi-cuenta/finanzas.ts");
  const cuenta = (id, account_type, saldo) => ({ id, account_type, currency: "PEN", opening_balance_cents: saldo, opened_on: "2026-12-10", archived_at: null });
  const cuentas = [cuenta("ahorro", "salary", 300000), cuenta("tarjeta", "credit_card", 100000)];
  const mov = (account_id, movement_type, amount_cents, affects_balance, occurred_on = "2026-12-15") => ({
    account_id, movement_type, amount_cents, affects_balance, occurred_on, category_id: movement_type === "expense" ? 1 : 2,
  });
  const historicos = [mov("ahorro", "expense", 15000, false, "2026-12-01"),
    mov("ahorro", "income", 50000, false), mov("tarjeta", "expense", 30000, false),
    mov("tarjeta", "income", 20000, false)];
  const normales = [mov("ahorro", "expense", 10000, true), mov("tarjeta", "expense", 10000, true)];
  const movimientos = [...historicos, ...normales];
  const saldos = calcularSaldos(cuentas, movimientos, "2026-12-27");
  assert.deepEqual(saldos, calcularSaldos(cuentas, normales, "2026-12-27"));
  assert.deepEqual(saldos, { ahorro: 290000, tarjeta: -110000 });
  assert.equal(estadoCredito(500000, saldos.tarjeta).disponible, 390000);
  const [r] = resumenMensual(cuentas, movimientos, [{ id: 1, name: "Compras" }], "2026-12-27");
  assert.equal(r.ingresos, 70000);
  assert.equal(r.gastos, 65000);
  assert.equal(r.balance, 5000);
  assert.equal(r.categorias[0].importe, 65000);
  assert.equal(r.tieneHistoricos, true);
  assert.equal(r.saldoDisponible, 290000);
  assert.equal(r.deuda, 110000);
  assert.equal(resumenMensual(cuentas, normales, [], "2026-12-27")[0].tieneHistoricos, false);
  assert.deepEqual(calcularSaldos(cuentas, movimientos, "2026-12-05"), { ahorro: 0, tarjeta: 0 });
  assert.equal(resumenMensual(cuentas, movimientos, [], "2026-12-05")[0].gastos, 15000);
});

test("cambiar la modalidad de un movimiento recalcula saldo, no métricas", async () => {
  const { calcularSaldos, resumenMensual } = await import("../src/app/mi-cuenta/finanzas.ts");
  const cuentas = [{ id: "cuenta", currency: "PEN", account_type: "yape", opening_balance_cents: 100000, opened_on: "2026-12-01" }];
  const base = { account_id: "cuenta", category_id: 1, movement_type: "expense", amount_cents: 20000, occurred_on: "2026-12-05" };
  const normal = { ...base, affects_balance: true };
  const historico = { ...base, affects_balance: false };
  const corte = "2026-12-27";
  assert.equal(calcularSaldos(cuentas, [normal], corte).cuenta, 80000);
  assert.equal(calcularSaldos(cuentas, [historico], corte).cuenta, 100000);
  assert.equal(calcularSaldos(cuentas, [], corte).cuenta, 100000);
  assert.equal(resumenMensual(cuentas, [normal], [], corte)[0].gastos, resumenMensual(cuentas, [historico], [], corte)[0].gastos);
  // Clientes antiguos que aún no envían el campo conservan la semántica anterior.
  assert.equal(calcularSaldos(cuentas, [base], corte).cuenta, 80000);
});
