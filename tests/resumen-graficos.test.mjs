import assert from "node:assert/strict";
import { test } from "node:test";
import { monedaResumen, desplazarMes, tendenciaResumen, distribucionLiquidez, graficosPrestamos } from "../src/app/mi-cuenta/resumen-graficos-modelo.ts";

const cuenta = (id, currency = "PEN", extra = {}) => ({
  id, name: id, currency, account_type: "salary", opened_on: "2025-01-01",
  opening_balance_cents: 100000, archived_at: null, ...extra,
});
const mov = (account_id, occurred_on, movement_type, amount_cents, extra = {}) =>
  ({ account_id, occurred_on, movement_type, amount_cents, category_id: 1, ...extra });

test("filtro de moneda no acepta una moneda ajena a la selección o parámetros inválidos", () => {
  const cuentas = [cuenta("bcp"), cuenta("usd", "USD")];
  assert.equal(monedaResumen("USD", cuentas), "USD");
  assert.equal(monedaResumen("EUR", cuentas), "todas");
  assert.equal(monedaResumen(["PEN", "USD"], cuentas), "todas");
  assert.equal(monedaResumen("USD", [cuentas[0]]), "todas");
});
test("meses de tendencia cruzan el año y respetan un corte parcial", () => {
  assert.equal(desplazarMes("2026-01", -1), "2025-12");
  assert.equal(desplazarMes("2025-12", 1), "2026-01");
  const cuentas = [cuenta("a"), cuenta("usd", "USD")];
  const m = [mov("a", "2025-12-01", "income", 10000), mov("a", "2026-01-20", "expense", 20000),
    mov("usd", "2026-01-02", "income", 99999)];
  const filas = tendenciaResumen(cuentas, m, [], "PEN", "2026-01-15");
  assert.deepEqual(filas.map(x => x.mes), ["2025-08", "2025-09", "2025-10", "2025-11", "2025-12", "2026-01"]);
  assert.equal(filas[4].corte, "2025-12-31");
  assert.equal(filas[5].corte, "2026-01-15");
  assert.deepEqual([filas[4].ingresos, filas[5].gastos, filas[5].saldo], [10000, 0, 110000]);
});
test("históricos alimentan métricas pero no saldo; transferencias, ajustes y capital no son gasto o ingreso", () => {
  const c = [cuenta("a")];
  const m = [
    mov("a", "2026-01-01", "income", 5000, { affects_balance: false }),
    mov("a", "2026-01-01", "expense", 4000, { affects_balance: false }),
    mov("a", "2026-01-02", "expense", 20000, { loan_component: "disbursement" }),
    mov("a", "2026-01-03", "income", 10000, { loan_component: "principal" }),
    mov("a", "2026-01-03", "income", 1000, { loan_component: "interest" }),
    mov("a", "2026-01-04", "income", 3000, { transfer_id: "t" }),
    mov("a", "2026-01-04", "expense", 1000, { adjustment_id: "a" }),
  ];
  const r = tendenciaResumen(c, m, [], "PEN", "2026-01-15").at(-1);
  assert.deepEqual([r.ingresos, r.gastos, r.saldo], [6000, 4000, 93000]);
});
test("distribución excluye tarjeta, cuentas archivadas al corte, otras monedas y no abiertas; negativos aparte", () => {
  const c = [cuenta("a"), cuenta("b", "PEN", { opening_balance_cents: 1000 }),
    cuenta("card", "PEN", { account_type: "credit_card" }),
    cuenta("arch", "PEN", { archived_at: "2026-01-01" }),
    cuenta("future", "PEN", { opened_on: "2026-02-01" }), cuenta("usd", "USD")];
  const m = [mov("b", "2026-01-01", "expense", 2000), mov("a", "2026-01-01", "income", 1000, { affects_balance: false })];
  const r = distribucionLiquidez(c, m, "PEN", "2026-01-15");
  assert.deepEqual(r.positivos.map(x => x.id), ["a"]);
  assert.deepEqual(r.negativos.map(x => x.id), ["b"]);
  assert.equal(r.totalPositivo, 100000);
  assert.equal(r.totalNegativo, -1000);
  assert.equal(r.saldoNeto, 99000);
  assert.equal(distribucionLiquidez([c[3]], m, "PEN", "2026-01-15", true).totalPositivo, 100000);
  assert.equal(distribucionLiquidez([c[3]], m, "PEN", "2025-12-31").totalPositivo, 100000);
});
const prestamos = [
  { id: "l", source_id: "a", principal_cents: 100000, started_on: "2025-12-01", cancelled: false },
  { id: "anulado", source_id: "a", principal_cents: 30000, started_on: "2025-12-01", cancelled: true },
  { id: "futuro", source_id: "a", principal_cents: 30000, started_on: "2026-02-01", cancelled: false },
  { id: "otra", source_id: "b", principal_cents: 30000, started_on: "2025-12-01", cancelled: false },
];
const cuotas = [
  { id: "1", loan_id: "l", number: 1, due_on: "2026-01-01", principal_cents: 40000, interest_cents: 4000 },
  { id: "2", loan_id: "l", number: 2, due_on: "2026-01-15", principal_cents: 30000, interest_cents: 3000 },
  { id: "3", loan_id: "l", number: 3, due_on: "2026-08-01", principal_cents: 30000, interest_cents: 3000 },
];
const pagos = [
  { id: "p1", loan_id: "l", occurred_on: "2026-01-05", principal_cents: 20000, interest_cents: 2000, affects_balance: false },
  { id: "p2", loan_id: "l", occurred_on: "2026-01-20", principal_cents: 20000, interest_cents: 2000 },
];
const aplicaciones = [
  { loan_id: "l", payment_id: "p1", installment_id: "1", principal_cents: 20000, interest_cents: 2000 },
  { loan_id: "l", payment_id: "p2", installment_id: "1", principal_cents: 20000, interest_cents: 2000 },
];
test("capital de préstamos sin duplicar, ignora anulados, ajenos y futuros, incluye cobros históricos", () => {
  const r = graficosPrestamos([cuenta("a")], prestamos, cuotas, pagos, aplicaciones, "PEN", "2026-01-15");
  assert.equal(r.cantidad, 1);
  assert.deepEqual([r.recuperado, r.pendiente, r.vencido, r.totalCapital], [20000, 60000, 20000, 100000]);
  assert.equal(r.vencidoInteres, 2000);
  assert.equal(graficosPrestamos([cuenta("a")], prestamos, cuotas, pagos, aplicaciones, "USD", "2026-01-15").totalCapital, 0);
});
test("proyección usa sólo saldos pendientes al corte; separa vencidos, hoy y cuotas posteriores al horizonte", () => {
  const r = graficosPrestamos([cuenta("a")], prestamos, cuotas, pagos, aplicaciones, "PEN", "2026-01-15");
  assert.deepEqual(r.meses.map(x => x.mes), ["2026-01", "2026-02", "2026-03", "2026-04", "2026-05", "2026-06", "2026-07"]);
  assert.deepEqual(r.meses[0], { mes: "2026-01", capital: 30000, interes: 3000 });
  assert.equal(r.posteriorCapital, 30000);
  assert.equal(r.posteriorInteres, 3000);
  assert.equal(r.vencido + r.posteriorCapital + r.meses.reduce((s, m) => s + m.capital, 0), r.totalCapital - r.recuperado);
  const posterior = graficosPrestamos([cuenta("a")], prestamos, cuotas, pagos, aplicaciones, "PEN", "2026-01-20");
  assert.equal(posterior.recuperado, 40000);
  assert.equal(posterior.vencido, 30000);
  assert.equal(posterior.meses[0].capital, 0);
});
