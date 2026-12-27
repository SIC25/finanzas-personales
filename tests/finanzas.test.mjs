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
