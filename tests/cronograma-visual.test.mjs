import assert from "node:assert/strict";
import {test} from "node:test";
import {fechaCuotaCorta,estadoCuota,resumenVisualCronograma,limitesVencimiento} from "../src/app/mi-cuenta/prestamos/cronograma-modelo.ts";

const cuota=(number,due_on,pendiente=50000)=>({
  id:String(number),number,due_on,original_due_on:due_on,loan_id:"l",
  principal_cents:41667,interest_cents:8333,capital:Math.max(0,pendiente-8333),interes:Math.min(pendiente,8333),pendiente
});
test("fechas legibles sin desplazamiento por zona horaria",()=>{
  assert.equal(fechaCuotaCorta("2027-01-26"),"26 ene 2027");
  assert.equal(fechaCuotaCorta("2028-02-29"),"29 feb 2028");
  assert.equal(fechaCuotaCorta("2026-12-01"),"1 dic 2026");
});
test("estados visuales mantienen el criterio contable y el límite de siete días",()=>{
  const hoy="2027-01-10";
  assert.equal(estadoCuota(cuota(1,"2027-01-09"),hoy,false),"Vencida");
  assert.equal(estadoCuota(cuota(1,"2027-01-10"),hoy,false),"Próxima");
  assert.equal(estadoCuota(cuota(1,"2027-01-17"),hoy,false),"Próxima");
  assert.equal(estadoCuota(cuota(1,"2027-01-18"),hoy,false),"Pendiente");
  assert.equal(estadoCuota(cuota(1,"2027-01-09",0),hoy,false),"Pagada");
  assert.equal(estadoCuota(cuota(1,"2027-01-09",0),hoy,true),"Anulada");
});
test("próximo cobro muestra el pendiente parcial, no el importe original",()=>{
  const cuotas=[cuota(1,"2027-01-05",0),cuota(2,"2027-02-05",25000),cuota(3,"2027-03-05")];
  const r=resumenVisualCronograma(cuotas,false);
  assert.equal(r.proxima.id,"2");
  assert.equal(r.proxima.pendiente,25000);
  assert.equal(r.pagadas,1);
  assert.equal(r.total,3);
  assert.ok(Math.abs(r.avance-100/3)<0.000001);
});
test("el próximo cobro se elige por fecha sin mutar el orden del cronograma",()=>{
  const cuotas=[cuota(1,"2027-03-05"),cuota(2,"2027-02-05")];
  assert.equal(resumenVisualCronograma(cuotas,false).proxima.id,"2");
  assert.deepEqual(cuotas.map(c=>c.id),["1","2"]);
});
test("préstamos anulados, liquidados o sin cuotas no anuncian cobros",()=>{
  assert.equal(resumenVisualCronograma([cuota(1,"2027-01-05")],true).proxima,null);
  const r=resumenVisualCronograma([cuota(1,"2027-01-05",0)],false);
  assert.equal(r.proxima,null);assert.equal(r.avance,100);
  assert.deepEqual(resumenVisualCronograma([],false),{pagadas:0,total:0,proxima:null,avance:0});
});
test("las fechas de edición respetan inicio y cuotas vecinas incluso en meses cortos",()=>{
  const filas=[cuota(1,"2028-01-31"),cuota(2,"2028-02-29"),cuota(3,"2028-03-31")];
  assert.deepEqual(limitesVencimiento(filas,filas[0],"2028-01-01"),{min:"2028-01-01",max:"2028-02-28"});
  assert.deepEqual(limitesVencimiento(filas,filas[1],"2028-01-01"),{min:"2028-02-01",max:"2028-03-30"});
  assert.deepEqual(limitesVencimiento(filas,filas[2],"2028-01-01"),{min:"2028-03-01",max:undefined});
});
