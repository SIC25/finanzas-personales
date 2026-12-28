import assert from "node:assert/strict";
import {test} from "node:test";
import {generarCronograma,resumenPrestamo,capitalPorCobrar} from "../src/app/mi-cuenta/prestamos-modelo.ts";
import {calcularSaldos,resumenMensual} from "../src/app/mi-cuenta/finanzas.ts";
const base={principal:200000,inicio:"2025-01-01",primera:"2025-01-31",cantidad:4,frecuencia:"monthly",modo:"fixed",cuota:55000,tasa:500};
test("cuota fija: capital, interés y fechas de fin de mes",()=>{
 const f=generarCronograma(base);
 assert.deepEqual(f.map(x=>x.due_on),["2025-01-31","2025-02-28","2025-03-31","2025-04-30"]);
 assert.deepEqual(f.map(x=>[x.principal_cents,x.interest_cents]),Array(4).fill([50000,5000]));
});
test("interés simple, decreciente, sin interés y pago único",()=>{
 for(const [modo,total] of [["simple",40000],["declining",25000],["none",0],["single",20000]]){
  const f=generarCronograma({...base,modo,cuota:220000});
  assert.equal(f.reduce((s,x)=>s+x.principal_cents,0),200000);
  assert.equal(f.reduce((s,x)=>s+x.interest_cents,0),total);
 }
});
test("cronograma personalizado, redondeo exacto y validación",()=>{
 const f=generarCronograma({...base,principal:100001,modo:"none"});
 assert.deepEqual(f.map(x=>x.principal_cents),[25001,25000,25000,25000]);
 assert.throws(()=>generarCronograma({...base,cuota:49999}));
 assert.throws(()=>generarCronograma({...base,modo:"custom",personalizado:[{due_on:"2025-01-02",principal_cents:1,interest_cents:0}]}));
 assert.equal(generarCronograma({...base,modo:"custom",personalizado:[{due_on:"2025-01-02",principal_cents:200000,interest_cents:100}]}).length,1);
});
test("desembolso y cobro alteran saldo; solo interés altera ingresos",()=>{
 const c={id:"a",currency:"PEN",account_type:"salary",opened_on:"2025-01-01",opening_balance_cents:300000,archived_at:null};
 const m=[["disbursement","expense",200000,true],["principal","income",50000,true],["interest","income",5000,true],["interest","income",1000,false]].map(([loan_component,movement_type,amount_cents,affects_balance],i)=>({id:String(i),account_id:"a",category_id:1,loan_component,movement_type,amount_cents,affects_balance,occurred_on:"2025-01-05"}));
 assert.equal(calcularSaldos([c],m,"2025-01-31").a,155000);
 const r=resumenMensual([c],m,[],"2025-01-31")[0];assert.equal(r.ingresos,6000);assert.equal(r.gastos,0);assert.equal(r.tieneHistoricos,true);
});
test("corte histórico y cuotas parciales",()=>{
 const l={id:"l",source_id:"a",principal_cents:200000,started_on:"2025-01-01",cancelled:false};
 const cuotas=generarCronograma(base).map((q,i)=>({...q,id:String(i),loan_id:"l",number:i+1}));
 const pagos=[{id:"p",loan_id:"l",occurred_on:"2025-02-01",principal_cents:25000,interest_cents:5000}];
 const a=[{payment_id:"p",installment_id:"0",principal_cents:25000,interest_cents:5000}];
 assert.equal(capitalPorCobrar(["a"],[l],pagos,"2025-01-31"),200000);
 assert.equal(capitalPorCobrar(["a"],[l],pagos,"2025-02-01"),175000);
 assert.equal(resumenPrestamo(l,cuotas,pagos,a,"2025-02-01").vencido,25000);
 assert.equal(resumenPrestamo(l,cuotas,pagos,a,"2025-01-31").capital,200000);
});
