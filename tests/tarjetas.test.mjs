import assert from "node:assert/strict";
import { test } from "node:test";
import { generarCuotas, detalleTarjeta } from "../src/app/mi-cuenta/tarjetas-modelo.ts";
import { calcularSaldos,resumenMensual } from "../src/app/mi-cuenta/finanzas.ts";

const tarjeta={id:"tarjeta",account_type:"credit_card",currency:"PEN",credit_limit_cents:500000,opening_balance_cents:0,opened_on:"2026-01-01",archived_at:null};
const compra={id:"compra",account_id:"tarjeta",category_id:1,movement_type:"expense",amount_cents:120000,occurred_on:"2026-12-15",affects_balance:true,description:"Laptop"};
const plan={id:"plan",account_id:"tarjeta",movement_id:"compra",installment_count:6,first_closing_on:"2026-12-31",closing_day:31};
const abono=(importe,fecha,extra={})=>({id:fecha,account_id:"tarjeta",category_id:1,movement_type:"income",amount_cents:importe,occurred_on:fecha,affects_balance:true,...extra});
test("cuotas dividen céntimos de manera exacta conservando el día de cierre",()=>{
 const c=generarCuotas(10001,3,"2028-01-31",31);
 assert.deepEqual(c.map(x=>x.importe),[3334,3334,3333]);
 assert.deepEqual(c.map(x=>x.cierre),["2028-01-31","2028-02-29","2028-03-31"]);
 assert.equal(c.reduce((s,x)=>s+x.importe,0),10001);
 assert.deepEqual(generarCuotas(3,6,"2028-01-01",1),[]);
 assert.deepEqual(generarCuotas(100,2.5,"2028-01-01",1),[]);
 assert.deepEqual(generarCuotas(100,3,"2028-02-30",31),[]);
});
test("compra a 6 cuotas ocupa toda la línea y cuenta el gasto una sola vez",()=>{
 const d=detalleTarjeta(tarjeta,[compra],[plan],[],"2026-12-27");
 assert.equal(d.credito.disponible,380000);
 assert.equal(d.credito.utilizado,120000);
 assert.equal(d.facturado,null);
 assert.equal(d.porFacturar,null);
 assert.equal(d.planes[0].cuotas[0].importe,20000);
 assert.equal(d.importeCuotasFuturas,120000);
 assert.equal(resumenMensual([tarjeta],[compra],[],"2026-12-27")[0].gastos,120000);
 assert.equal(resumenMensual([tarjeta],[compra],[],"2027-01-31")[0].gastos,0);
 assert.equal(calcularSaldos([tarjeta],[compra],"2027-06-30").tarjeta,-120000);
});
test("estado facturado usa solo el último cierre y abonos posteriores sin duplicar deuda",()=>{
 const estados=[{id:"a",account_id:"tarjeta",closed_on:"2026-11-30",due_on:"2026-12-20",total_due_cents:100,minimum_due_cents:50},
 {id:"b",account_id:"tarjeta",closed_on:"2026-12-31",due_on:"2027-01-20",total_due_cents:20000,minimum_due_cents:5000},
 {id:"futuro",account_id:"tarjeta",closed_on:"2027-01-31",due_on:"2027-02-20",total_due_cents:20000,minimum_due_cents:5000}];
 const movs=[compra,abono(5000,"2027-01-05",{transfer_id:"pago"}),abono(2000,"2027-01-06",{affects_balance:false}),abono(1000,"2027-01-07",{adjustment_id:"ajuste"}),abono(30000,"2027-02-01")];
 const d=detalleTarjeta(tarjeta,movs,[plan],estados,"2027-01-10");
 assert.equal(d.estado.id,"b");assert.equal(d.abonos,5000);
 assert.equal(d.facturado,15000);assert.equal(d.minimoPendiente,0);
 assert.equal(d.credito.utilizado,114000);assert.equal(d.porFacturar,99000);
 assert.equal(d.importeCuotasFuturas,100000);
 assert.equal(d.facturado+d.porFacturar,d.credito.utilizado);
});
test("estado de cuenta no cambia saldo, anticipos y compras históricas no duplican crédito",()=>{
 const historico={...compra,affects_balance:false};
 const previa={...tarjeta,opening_balance_cents:80000};
 const estado={id:"a",account_id:"tarjeta",closed_on:"2026-12-20",due_on:"2027-01-05",total_due_cents:120000,minimum_due_cents:10000};
 let d=detalleTarjeta(previa,[historico],[plan],[estado],"2026-12-27");
 assert.equal(d.credito.utilizado,80000);assert.equal(d.facturado,80000);assert.equal(d.porFacturar,0);assert.equal(d.discrepancia,true);
 d=detalleTarjeta(previa,[historico,abono(90000,"2026-12-26")],[plan],[estado],"2026-12-27");
 assert.equal(d.credito.saldoFavor,10000);assert.equal(d.credito.disponible,500000);assert.equal(d.facturado,0);
 assert.equal(d.minimoPendiente,0);assert.equal(d.discrepancia,true);
});
