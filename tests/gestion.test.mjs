import assert from "node:assert/strict";
import { test } from "node:test";
import { calcularSaldos, estadoCredito, resumenMensual } from "../src/app/mi-cuenta/finanzas.ts";
import { gastoPresupuesto, siguienteDia, serieAnual, diasRestantes, alertasPlan } from "../src/app/mi-cuenta/gestion-modelo.ts";
import { leerCSV, csvSeguro, validarImportacion } from "../src/app/mi-cuenta/gestion-csv.ts";
import { crearXlsx } from "../src/app/mi-cuenta/gestion-exportar.ts";
import { unzipSync, strFromU8 } from "fflate";

const cuenta=(id,account_type,opening_balance_cents,currency="PEN")=>({id,account_type,opening_balance_cents,currency,opened_on:"2026-12-01",archived_at:null,name:id});
const mov=(account_id,movement_type,amount_cents,extra={})=>({account_id,movement_type,amount_cents,category_id:1,occurred_on:"2026-12-05",affects_balance:true,...extra});
const hoy="2026-12-27";
test("transferencias y pagos de tarjeta cuadran ambos lados sin duplicar métricas",()=>{
 const cuentas=[cuenta("banco","salary",200000),cuenta("tarjeta","credit_card",50000),cuenta("usd","other",0,"USD")];
 const movimientos=[mov("banco","expense",30000,{transfer_id:"pago"}),mov("tarjeta","income",30000,{transfer_id:"pago"}),
   mov("banco","expense",37000,{transfer_id:"fx"}),mov("usd","income",10000,{transfer_id:"fx"}),mov("tarjeta","expense",5000)];
 assert.deepEqual(calcularSaldos(cuentas,movimientos,hoy),{banco:133000,tarjeta:-25000,usd:10000});
 assert.equal(estadoCredito(100000,-25000).disponible,75000);
 const [pen,usd]=resumenMensual(cuentas,movimientos,[],hoy);
 assert.equal(pen.gastos,5000);assert.equal(pen.ingresos,0);assert.equal(usd.ingresos,0);
});
test("ajustes concilian saldo y no alteran presupuesto ni ingresos",()=>{
 const cuentas=[cuenta("banco","yape",20000)];
 const movimientos=[mov("banco","income",2000,{adjustment_id:"a"}),mov("banco","expense",5000,{affects_balance:false}),mov("banco","expense",1000,{transfer_id:"t"})];
 assert.equal(calcularSaldos(cuentas,movimientos,hoy).banco,21000);
 const p={account_id:"banco",category_id:1,month:"2026-12-01",limit_cents:5000};
 assert.equal(gastoPresupuesto(p,movimientos,hoy),5000);
 const [r]=resumenMensual(cuentas,movimientos,[],hoy);assert.equal(r.ingresos,0);assert.equal(r.gastos,5000);
 const plan={budgets:[p],recurring_movements:[],savings_goals:[],loan_plans:[],card_cycles:[],transfers:[],balance_adjustments:[]};
 assert.equal(alertasPlan(plan,cuentas,movimientos,hoy).length,1);
 assert.equal(serieAnual(cuentas,movimientos,[],"2026",hoy).at(-1).patrimonio,21000);
});
test("vencimientos respetan fin de mes, incluido año bisiesto",()=>{
 assert.equal(siguienteDia("2026-02-01",31),"2026-02-28");
 assert.equal(siguienteDia("2024-02-01",31),"2024-02-29");
 assert.equal(siguienteDia("2026-12-30",5),"2027-01-05");
 assert.equal(diasRestantes("2026-12-27","2027-01-01"),5);
});
test("CSV valida fila completa, moneda, categorías y modo histórico",()=>{
 const cats=[{id:1,name:"Compras",movement_type:"expense",account_id:"banco"}];
 const cab="fecha,tipo,categoria,importe,descripcion,afecta_saldo,moneda\n";
 const csv=cab+'2026-12-05,gasto,Compras,"15,50","hola, mundo",no,PEN';
 const [m]=validarImportacion(csv,cuenta("banco","yape",0),cats,hoy);
 assert.equal(m.amount_cents,1550);assert.equal(m.description,"hola, mundo");assert.equal(m.affects_balance,false);
 assert.throws(()=>validarImportacion(csv.replace("PEN","USD"),cuenta("banco","yape",0),cats,hoy));
 assert.throws(()=>validarImportacion(csv.replace("gasto","transferencia"),cuenta("banco","yape",0),cats,hoy));
 assert.throws(()=>validarImportacion(csv,cuenta("otra","yape",0),cats,hoy));
 assert.deepEqual(leerCSV('a,b\n"hola\nqué tal","a""b"'),[["a","b"],["hola\nqué tal",'a"b']]);
 assert.match(csvSeguro([["=1+1"]]),/'=1\+1/);
});
test("Excel genera un contenedor XLSX con importes numéricos y texto literal",()=>{
 const zip=unzipSync(crearXlsx([["Fecha","Importe","Descripción"],["2026-12-01",23.5,"<x>&=1"]]));
 assert.ok(zip["[Content_Types].xml"]);
 const xml=strFromU8(zip["xl/worksheets/sheet1.xml"]);
 assert.match(xml,/<c r="B2"><v>23\.5<\/v><\/c>/);
 assert.match(xml,/&lt;x&gt;&amp;=1/);assert.doesNotMatch(xml,/<f>/);
});
