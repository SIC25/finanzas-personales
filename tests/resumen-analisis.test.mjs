import {test} from "node:test";
import assert from "node:assert/strict";
import {validarVistaResumen,urlResumen,corteAnteriorComparable,analizarFlujos,tendenciaPatrimonio,tarjetaResumen,interesPrestamosPorMes} from "../src/app/mi-cuenta/resumen-analisis-modelo.ts";
import {resumenMensual} from "../src/app/mi-cuenta/finanzas.ts";

const cuenta=(id,currency="PEN",extra={})=>({id,name:id,currency,account_type:"salary",opened_on:"2025-01-01",opening_balance_cents:100000,archived_at:null,...extra});
const mov=(id,account_id,occurred_on,movement_type,amount_cents,extra={})=>({id,account_id,occurred_on,movement_type,amount_cents,category_id:1,description:"",affects_balance:true,...extra});
test("pestañas válidas y URL preservan los tres filtros",()=>{
 assert.equal(validarVistaResumen("gastos"),"gastos");
 assert.equal(validarVistaResumen(["gastos"]),"general");
 assert.equal(validarVistaResumen("otra"),"general");
 const u=new URL(urlResumen("cuenta & ejemplo","2026-01","USD","ahorro"),"https://example.test");
 assert.deepEqual(Object.fromEntries(u.searchParams),{cuenta:"cuenta & ejemplo",mes:"2026-01",moneda:"USD",vista:"ahorro"});
});
test("comparación de meses parciales y completos, fin de mes y cruce de año",()=>{
 assert.equal(corteAnteriorComparable("2026-01-12"),"2025-12-12");
 assert.equal(corteAnteriorComparable("2026-03-30"),"2026-02-28");
 assert.equal(corteAnteriorComparable("2024-03-30"),"2024-02-29");
 assert.equal(corteAnteriorComparable("2026-02-28"),"2026-01-31");
});
test("desgloses de ingreso/gasto concilian con resumen, moneda, cuenta, históricos y corte",()=>{
 const c=[cuenta("a"),cuenta("b","USD"),cuenta("arch","PEN",{archived_at:"2026-01-01"})];
 const m=[mov("1","a","2026-01-01","expense",1500,{affects_balance:false}),
 mov("2","a","2026-01-02","expense",2500,{category_id:2}),
 mov("3","a","2026-01-03","income",10000),
 mov("4","a","2026-01-04","expense",20000,{loan_component:"disbursement"}),
 mov("5","a","2026-01-04","income",1000,{loan_component:"principal"}),
 mov("6","a","2026-01-04","income",500,{loan_component:"interest",category_id:3}),
 mov("7","a","2026-01-04","expense",900,{transfer_id:"t"}),
 mov("8","a","2026-01-04","income",100,{adjustment_id:"j"}),
 mov("9","b","2026-01-01","expense",10000),
 mov("10","arch","2026-01-01","expense",3000,{affects_balance:false}),
 mov("11","a","2026-01-20","expense",8888),mov("12","other","2026-01-01","expense",9999)];
 const categorias=[{id:1,name:"Categoría"},{id:2,name:"Local",account_id:"a"},{id:3,name:"Interés"}];
 const gasto=analizarFlujos(c,m,categorias,"PEN","2026-01-15","expense");
 const ingreso=analizarFlujos(c,m,categorias,"PEN","2026-01-15","income");
 const r=resumenMensual(c,m,categorias,"2026-01-15")[0];
 assert.equal(gasto.total,r.gastos);assert.equal(gasto.total,7000);assert.equal(ingreso.total,r.ingresos);assert.equal(ingreso.total,10500);
 assert.equal(gasto.historicos,4500);assert.equal(gasto.top[0].id,"10");
 assert.equal(gasto.porCuenta.reduce((s,x)=>s+x.valor,0),gasto.total);
 assert.equal(gasto.porCategoria.reduce((s,x)=>s+x.valor,0),gasto.total);
 assert.equal(gasto.porCategoria.find(x=>x.id==="2").nombre,"Local · a");
 assert.equal(gasto.dias[0].valor,4500);assert.equal(gasto.dias[19].valor,null);assert.equal(gasto.dias.length,31);
});
test("comparación conserva categorías desaparecidas y sólo días comparables; coincidencia recurrente no duplica reglas",()=>{
 const c=[cuenta("a")];
 const m=[mov("1","a","2026-01-10","expense",1000,{description:"Luz"}),mov("2","a","2026-01-11","expense",500,{description:"Comida"}),mov("3","a","2025-12-09","expense",1500,{category_id:2}),mov("4","a","2025-12-20","expense",9999)];
 const regla={account_id:"a",movement_type:"expense",category_id:1,amount_cents:1000,description:"Luz"};
 const r=analizarFlujos(c,m,[],"PEN","2026-01-15","expense",[regla,regla]);
 assert.equal(r.totalAnterior,1500);assert.equal(r.comparacion.find(c=>c.id==="2").actual,0);
 assert.equal(r.recurrenteEstimado,1000);assert.equal(r.sinCoincidencia,500);
});
test("ahorro neto negativo, tasa indefinida sin ingresos y patrimonio sin doble contar capital",()=>{
 const c=[cuenta("a"),cuenta("card","PEN",{account_type:"credit_card",opening_balance_cents:20000})];
 const m=[mov("1","a","2026-01-01","expense",20000,{loan_component:"disbursement"}),mov("2","a","2026-01-02","income",5000,{loan_component:"principal"}),mov("3","a","2026-01-03","expense",2000),mov("4","a","2026-01-04","income",1000,{affects_balance:false})];
 const loans=[{id:"l",source_id:"a",started_on:"2026-01-01",principal_cents:20000,cancelled:false}];
 const ps=[{loan_id:"l",occurred_on:"2026-01-02",principal_cents:5000}];
 const r=tendenciaPatrimonio(c,m,[],"PEN","2026-01-15",false,loans,ps,12);
 assert.equal(r.length,12);assert.equal(r.at(-2).tasa,null);
 assert.equal(r.at(-1).balance,-1000);assert.equal(r.at(-1).tasa,-100);
 assert.equal(r.at(-1).patrimonio,78000);
});
test("tarjetas: histórico no aumenta deuda, crédito disponible no se mezcla ni inventa límite",()=>{
 const c=[cuenta("a"),cuenta("visa","PEN",{account_type:"credit_card",opening_balance_cents:1000,credit_limit_cents:10000}),cuenta("amex","PEN",{account_type:"credit_card",opening_balance_cents:2000,credit_limit_cents:null}),cuenta("usd","USD",{account_type:"credit_card",credit_limit_cents:99999})];
 const m=[mov("1","visa","2026-01-01","expense",5000,{affects_balance:false}),mov("2","visa","2026-01-02","expense",2000),mov("3","visa","2026-01-03","income",1000,{transfer_id:"pago"})];
 const rows=tarjetaResumen(c,m,[],"PEN","2026-01-15",false);
 assert.equal(rows.length,2);assert.equal(rows[0].utilizado,2000);assert.equal(rows[0].disponible,8000);assert.equal(rows[0].gasto,7000);assert.equal(rows[1].disponible,null);
});
test("retorno por cuenta de origen, sólo interés registrado al corte, incluye cobro histórico",()=>{
 const c=[cuenta("a")];
 const l=[{id:"l",source_id:"a",started_on:"2025-12-01",principal_cents:100000,cancelled:false},{id:"x",source_id:"b",started_on:"2025-12-01",principal_cents:100000,cancelled:false},{id:"anulado",source_id:"a",started_on:"2025-12-01",principal_cents:100000,cancelled:true}];
 const p=[{loan_id:"l",occurred_on:"2025-12-15",principal_cents:10000,interest_cents:3000},{loan_id:"l",occurred_on:"2026-01-01",principal_cents:10000,interest_cents:2000,affects_balance:false},{loan_id:"l",occurred_on:"2026-01-20",principal_cents:10000,interest_cents:9999},{loan_id:"x",occurred_on:"2026-01-01",interest_cents:9999},{loan_id:"anulado",occurred_on:"2026-01-01",interest_cents:9999}];
 const r=interesPrestamosPorMes(c,l,p,"PEN","2026-01-15");
 assert.equal(r.capital,100000);assert.equal(r.interes,5000);assert.equal(r.tasa,5);assert.equal(r.interesMes,2000);
});
