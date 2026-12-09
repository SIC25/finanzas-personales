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