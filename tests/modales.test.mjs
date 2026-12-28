import {test} from "node:test";
import assert from "node:assert/strict";
import {cambioMovimiento,saldoTrasMovimiento,creditoDisponible} from "../src/app/mi-cuenta/componentes/modal-modelo.ts";

test("vista previa: ingreso, gasto e histórico no duplican el impacto",()=>{
 assert.equal(cambioMovimiento(2000,"income",true),2000);
 assert.equal(cambioMovimiento(2000,"expense",true),-2000);
 assert.equal(cambioMovimiento(2000,"expense",false),0);
 assert.equal(saldoTrasMovimiento(10000,0,2000,"expense",true),8000);
 assert.equal(saldoTrasMovimiento(10000,0,2000,"income",false),10000);
});
test("edición: retira el impacto anterior antes de estimar el nuevo",()=>{
 assert.equal(saldoTrasMovimiento(8000,-2000,3000,"expense",true),7000);
 assert.equal(saldoTrasMovimiento(8000,-2000,3000,"expense",false),10000);
 assert.equal(saldoTrasMovimiento(10000,0,3000,"income",true),13000);
});
test("crédito inicial disponible no excede el límite ni es negativo",()=>{
 assert.equal(creditoDisponible(100000,30000),70000);
 assert.equal(creditoDisponible(100000,120000),0);
 assert.equal(creditoDisponible(100000,-5000),100000);
});
