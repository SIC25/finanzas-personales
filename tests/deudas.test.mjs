import assert from "node:assert/strict";
import {test} from "node:test";
import {calcularSaldos,resumenMensual} from "../src/app/mi-cuenta/finanzas.ts";
import {analizarFlujos,tendenciaPatrimonio} from "../src/app/mi-cuenta/resumen-analisis-modelo.ts";
import {gastoPresupuesto,serieAnual} from "../src/app/mi-cuenta/gestion-modelo.ts";
import {resumenDeuda,totalesDeudas,deudasPorPersona,antiguedadDeudas,candidatosDeuda} from "../src/app/mi-cuenta/deudas-modelo.ts";
const c=(id,currency="PEN")=>({id,name:id,currency,account_type:"salary",opened_on:"2025-01-01",opening_balance_cents:100000,archived_at:null});
const m=(id,account_id,movement_type,amount_cents,extra={})=>({id,account_id,movement_type,amount_cents,category_id:1,occurred_on:"2025-02-01",description:"",affects_balance:true,...extra});
const d=(id,direction,person,amount,extra={})=>({id,account_id:"a",direction,person,principal_cents:amount,started_on:"2025-02-01",due_on:"2025-02-20",cancelled:false,...extra});
const p=(id,debt_id,amount_cents,occurred_on="2025-02-05")=>({id,debt_id,amount_cents,occurred_on});
test("compra compartida de 120, gasto propio 40 y devolución 80 sin ingreso",()=>{
 const cuentas=[c("a")],mov=[m("g","a","expense",12000,{metric_amount_cents:4000,debt_reserved_cents:8000}),m("p","a","income",8000,{debt_component:"settlement"})];
 assert.equal(calcularSaldos(cuentas,mov,"2025-02-28").a,96000);
 const r=resumenMensual(cuentas,mov,[],"2025-02-28")[0];assert.equal(r.gastos,4000);assert.equal(r.ingresos,0);
 assert.equal(analizarFlujos(cuentas,mov,[],"PEN","2025-02-28","expense").total,4000);
 assert.equal(gastoPresupuesto({account_id:"a",category_id:1,month:"2025-02-01"},mov,"2025-02-28"),4000);
});
test("reembolso existente reclasificado y movimientos brutos preservados",()=>{
 const cuentas=[c("a")],mov=[m("a","a","income",8000,{metric_amount_cents:0,debt_reserved_cents:8000}),m("b","a","expense",10000,{metric_amount_cents:2000,debt_reserved_cents:8000})];
 assert.equal(calcularSaldos(cuentas,mov,"2025-02-28").a,98000);
 const r=resumenMensual(cuentas,mov,[],"2025-02-28")[0];assert.equal(r.gastos,2000);assert.equal(r.ingresos,0);
});
test("gasto cubierto por tercero: reconocer gasto y sólo reducir efectivo al pagar realmente",()=>{
 const cuentas=[c("a")],mov=[m("g","a","expense",6000,{debt_component:"recognition",affects_balance:false}),m("p","a","expense",2000,{debt_component:"settlement"}),m("h","a","expense",1000,{debt_component:"settlement",affects_balance:false})];
 assert.equal(calcularSaldos(cuentas,mov,"2025-02-28").a,98000);
 assert.equal(resumenMensual(cuentas,mov,[],"2025-02-28")[0].gastos,6000);
});
test("estados, históricos, corte, pagos, personas y monedas",()=>{
 const ds=[d("1","receivable","Juan",8000),d("2","payable","juan",6000),d("3","receivable","Andrea",12000,{account_id:"usd"}),d("4","receivable","Cancelada",999,{cancelled:true}),d("5","receivable","Futura",1000,{started_on:"2025-03-01"})];
 const ps=[p("p","1",3000),p("q","1",5000,"2025-03-01"),p("r","2",2000)];
 assert.equal(resumenDeuda(ds[0],ps,"2025-02-10").estado,"Parcial");
 assert.equal(resumenDeuda(ds[0],ps,"2025-02-28").estado,"Vencida");
 assert.equal(resumenDeuda(ds[0],ps,"2025-03-01").estado,"Liquidada");
 const r=totalesDeudas(["a"],ds,ps,"2025-02-28");assert.deepEqual(r,{cobrar:5000,pagar:4000,neto:1000,cobrosMes:3000,pagosMes:2000,vencidoCobrar:5000,vencidoPagar:4000});
 const personas=deudasPorPersona([c("a"),c("usd","USD")],ds,ps,"2025-02-28","PEN");assert.equal(personas.length,1);assert.equal(personas[0].cantidad,2);
 assert.equal(antiguedadDeudas(["a"],ds,ps,"2025-02-28")[1].cobrar,5000);
});
test("patrimonio incorpora activo y pasivo sin duplicar dinero, fechas y monedas",()=>{
 const cuentas=[c("a"),c("usd","USD")],ds=[d("1","receivable","Juan",8000),d("2","payable","Carlos",6000),d("3","receivable","Otro",9999,{account_id:"usd"})],ps=[p("1","1",3000)];
 const mov=[m("g","a","expense",12000,{metric_amount_cents:4000,debt_reserved_cents:8000}),m("p","a","income",3000,{debt_component:"settlement",occurred_on:"2025-02-05"}),m("g2","a","expense",6000,{debt_component:"recognition",affects_balance:false})];
 const r=tendenciaPatrimonio(cuentas,mov,[],"PEN","2025-02-28",false,[],[],6,ds,ps).at(-1);
 assert.equal(r.patrimonio,90000);
 assert.equal(serieAnual(cuentas,mov,[],"2025","2025-02-28",[],[],ds,ps).find(x=>x.mes==="2025-02"&&x.moneda==="PEN").patrimonio,90000);
});
test("candidatos no incluyen legs sintéticos ni reservas completas; pueden dividir el remanente",()=>{
 const uuid="70000000-0000-4000-8000-0000000000";
 const mov=[m(uuid+"01","a","expense",12000,{debt_reserved_cents:8000}),m(uuid+"02","a","expense",1000,{debt_reserved_cents:1000}),m(uuid+"03","a","expense",1000,{affects_balance:false}),m(uuid+"04","a","expense",1000,{loan_component:"disbursement"}),m(uuid+"05","b","expense",1000)];
 assert.equal(candidatosDeuda(mov,"a","expense").length,2);
 assert.equal(candidatosDeuda(mov,"a","expense",true).length,1);
});
