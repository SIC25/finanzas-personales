import assert from "node:assert/strict";
import {test} from "node:test";
import {diasCalendario,fechaDelMes,moverMes,mesValidoCalendario,eventosCalendario} from "../src/app/mi-cuenta/calendario/modelo.ts";
import {calcularSaldos} from "../src/app/mi-cuenta/finanzas.ts";

const cuenta={id:"a",name:"Dinero",currency:"PEN",account_type:"salary",opened_on:"2026-01-01",opening_balance_cents:100000,archived_at:null,access_role:"owner"};
const tarjeta={...cuenta,id:"t",name:"Tarjeta",account_type:"credit_card",credit_limit_cents:500000,opening_balance_cents:0};
const plan={transfers:[],balance_adjustments:[],budgets:[],savings_goals:[],recurring_movements:[],loan_plans:[],card_cycles:[]};
const fuentes=(extra={})=>({cuentas:[cuenta,tarjeta],movimientos:[],plan,prestamos:[],cuotas:[],pagos:[],aplicaciones:[],deudas:[],abonos:[],estados:[],manuales:[],...extra});
const hoy="2027-01-10";
test("calendario inicia en lunes, respeta años bisiestos y navegación",()=>{
 assert.equal(diasCalendario("2027-02")[0],"2027-02-01");
 assert.equal(diasCalendario("2027-01").length,42);
 assert.equal(diasCalendario("2027-01")[0],"2026-12-28");
 assert.equal(fechaDelMes("2028-02",31),"2028-02-29");
 assert.equal(fechaDelMes("2027-02",31),"2027-02-28");
 assert.equal(moverMes("2026-12",1),"2027-01");
 assert.equal(moverMes("2100-12",1),"2100-12");
 assert.equal(mesValidoCalendario("2027-13"),false);
});
test("cuotas reflejan abonos históricos o reales, canceladas no aparecen",()=>{
 const l={id:"l",source_id:"a",started_on:"2026-12-01",borrower:"Ana",cancelled:false};
 const q={id:"q",loan_id:"l",number:1,due_on:"2027-01-05",principal_cents:20000,interest_cents:2000};
 const f=fuentes({prestamos:[l,{...l,id:"x",cancelled:true}],cuotas:[q,{...q,id:"xq",loan_id:"x"}],pagos:[{id:"p",loan_id:"l",occurred_on:hoy,principal_cents:8000,interest_cents:2000,affects_balance:false}],aplicaciones:[{payment_id:"p",installment_id:"q",principal_cents:8000,interest_cents:2000}]});
 const [e]=eventosCalendario(f,"2027-01",hoy);
 assert.equal(e.importe,12000);assert.equal(e.estado,"Vencido");assert.equal(e.direccion,"income");
 f.aplicaciones[0].principal_cents=20000;
 assert.equal(eventosCalendario(f,"2027-01",hoy)[0].estado,"Completado");
 assert.equal(eventosCalendario(f,"2027-01",hoy).length,1);
});
test("deudas usan pendiente real, dirección y vencimiento; omite sin fecha o canceladas",()=>{
 const d={id:"d",account_id:"a",started_on:"2026-12-01",due_on:"2027-01-15",person:"Rosa",concept:"Compra",direction:"payable",principal_cents:50000,cancelled:false};
 const f=fuentes({deudas:[d,{...d,id:"x",due_on:null},{...d,id:"y",cancelled:true}],abonos:[{debt_id:"d",occurred_on:hoy,amount_cents:10000,affects_balance:false}]});
 const [e]=eventosCalendario(f,"2027-01",hoy);
 assert.equal(e.importe,40000);assert.equal(e.direccion,"expense");assert.equal(e.estado,"Pendiente");
 assert.equal(eventosCalendario(f,"2027-01",hoy).length,1);
});
test("estado de tarjeta sustituye el vencimiento previsto del mismo mes y excluye históricos",()=>{
 const estado={id:"e",account_id:"t",closed_on:"2026-12-31",due_on:"2027-01-20",total_due_cents:20000,minimum_due_cents:1000};
 const compra={id:"c",account_id:"t",amount_cents:20000,movement_type:"expense",occurred_on:"2026-12-20",affects_balance:true};
 const abono={id:"p",account_id:"t",amount_cents:5000,movement_type:"income",occurred_on:"2027-01-05",affects_balance:true};
 const f=fuentes({estados:[estado],movimientos:[compra,abono,{...abono,id:"historico",affects_balance:false}],plan:{...plan,card_cycles:[{id:"ciclo",account_id:"t",closing_day:31,due_day:20}]}});
 const e=eventosCalendario(f,"2027-01",hoy).filter(e=>e.tipo==="tarjeta");
 assert.equal(e.length,1);assert.equal(e[0].importe,15000);assert.equal(e[0].estado,"Pendiente");
 const futuro=eventosCalendario(f,"2027-02",hoy).filter(e=>e.tipo==="cierre"&&e.fecha.startsWith("2027-02"));
 assert.equal(futuro[0].fecha,"2027-02-28");assert.equal(futuro[0].importe,null);
});
test("estado de tarjeta anterior no se considera deuda vigente",()=>{
 const anterior={id:"anterior",account_id:"t",closed_on:"2026-10-31",due_on:"2026-11-20",total_due_cents:10000,minimum_due_cents:1000};
 const vigente={...anterior,id:"vigente",closed_on:"2026-12-31",due_on:"2027-01-08"};
 const f=fuentes({estados:[anterior,vigente],movimientos:[{account_id:"t",amount_cents:20000,movement_type:"expense",occurred_on:"2026-12-20",affects_balance:true}]});
 const events=eventosCalendario(f,"2027-01",hoy);
 assert.equal(events.find(e=>e.id==="estado-pago:anterior").estado,"Registrado");
 assert.equal(events.find(e=>e.id==="estado-pago:vigente").estado,"Vencido");
});
test("recurrencias semanales preservan fecha pendiente anterior, futuras solo previstas",()=>{
 const r={id:"r",account_id:"a",active:true,frequency:"weekly",next_due:"2026-12-28",description:"Internet",movement_type:"expense",amount_cents:1000,anchor_day:28};
 const f=fuentes({plan:{...plan,recurring_movements:[r,{...r,id:"pausada",active:false}]}});
 const e=eventosCalendario(f,"2027-01",hoy);
 assert.deepEqual(e.map(x=>[x.fecha,x.estado]),[["2026-12-28","Vencido"],["2027-01-11","Previsto"],["2027-01-18","Previsto"],["2027-01-25","Previsto"]]);
});
test("recurrencia mensual conserva ancla y no duplica fecha pendiente",()=>{
 const r={id:"r",account_id:"a",active:true,frequency:"monthly",next_due:"2027-01-31",description:"Alquiler",movement_type:"expense",amount_cents:90000,anchor_day:31};
 const f=fuentes({plan:{...plan,recurring_movements:[r]}});
 assert.equal(eventosCalendario(f,"2027-01",hoy).length,1);
 assert.equal(eventosCalendario(f,"2027-02",hoy).at(-1).fecha,"2027-02-28");
});
test("recordatorios manuales privados o vinculados no mutan movimientos ni saldos",()=>{
 const m={id:"m",account_id:null,title:"Cobro personal",notes:"",due_on:"2027-01-01",kind:"income",amount_cents:99900,currency:"USD",completed:true};
 const f=fuentes({manuales:[m,{...m,id:"sin-acceso",account_id:"otra"},{...m,id:"vinculado",account_id:"a",currency:"PEN",completed:false}]});
 const antes=calcularSaldos(f.cuentas,f.movimientos,hoy);
 const eventos=eventosCalendario(f,"2027-01",hoy);
 assert.equal(eventos.length,2);
 assert.equal(eventos.find(e=>e.id==="manual:m").estado,"Completado");
 assert.equal(eventos.find(e=>e.id==="manual:vinculado").estado,"Vencido");
 assert.deepEqual(calcularSaldos(f.cuentas,f.movimientos,hoy),antes);
 assert.deepEqual(f.movimientos,[]);
});
test("cuentas fuera de acceso o archivadas no aportan eventos automáticos",()=>{
 const f=fuentes({cuentas:[{...cuenta,archived_at:"2027-01-01"}],plan:{...plan,savings_goals:[{id:"g",account_id:"a",target_date:"2027-01-31",saved_cents:0,target_cents:100,name:"Meta"},{id:"x",account_id:"otro",target_date:"2027-01-31",saved_cents:0,target_cents:100,name:"Otra"}]}});
 assert.deepEqual(eventosCalendario(f,"2027-01",hoy),[]);
});
test("no marca como pagado un estado de tarjeta con discrepancia de saldo",()=>{
 const e={id:"e",account_id:"t",closed_on:"2026-12-31",due_on:"2027-01-08",total_due_cents:20000,minimum_due_cents:1000};
 const f=fuentes({estados:[e]}); // Sin compras ni abonos, pero estado bancario registrado.
 const evento=eventosCalendario(f,"2027-01",hoy).find(x=>x.id==="estado-pago:e");
 assert.equal(evento.importe,20000);assert.equal(evento.estado,"Vencido");assert.match(evento.detalle,/revisar diferencia/);
});
