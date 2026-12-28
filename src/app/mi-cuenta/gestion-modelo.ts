import { esMovimientoDeResultado, importeResultado, fechaValida, monedas, resumenMensual, periodoResumen, type Cuenta, type Categoria, type Movimiento, type Moneda } from "./finanzas.ts";

import { totalesDeudas, type Deuda, type AbonoDeuda } from "./deudas-modelo.ts";
import { capitalPorCobrar, type Prestamo as PrestamoOtorgado, type Pago } from "./prestamos-modelo.ts";

export type Transferencia = { id:string; source_id:string; destination_id:string; source_cents:number; destination_cents:number; occurred_on:string; description:string|null };
export type Presupuesto = { id:string; account_id:string; category_id:number; month:string; limit_cents:number };
export type Meta = { id:string; account_id:string; name:string; target_cents:number; saved_cents:number; target_date:string|null };
export type Recurrente = { id:string; account_id:string; category_id:number; movement_type:"income"|"expense"; amount_cents:number; description:string; frequency:"weekly"|"monthly"; next_due:string; anchor_day:number; active:boolean };
export type Prestamo = { id:string; account_id:string; name:string; total_cents:number; paid_cents:number; installment_cents:number; next_due:string };
export type Ciclo = { id:string; account_id:string; closing_day:number; due_day:number };
export type Ajuste = { id:string; account_id:string; movement_type:"income"|"expense"; amount_cents:number; occurred_on:string; description:string };
export type Planificacion = { balance_adjustments:Ajuste[]; transfers:Transferencia[]; budgets:Presupuesto[]; savings_goals:Meta[]; recurring_movements:Recurrente[]; loan_plans:Prestamo[]; card_cycles:Ciclo[] };
export const tablasPlan = ["transfers","balance_adjustments","budgets","savings_goals","recurring_movements","loan_plans","card_cycles"] as const;
export type TablaPlan = typeof tablasPlan[number];
export function gastoPresupuesto(p:Presupuesto,movimientos:Movimiento[],hoy:string) {
  return movimientos.filter(m=>esMovimientoDeResultado(m) && m.account_id===p.account_id && m.category_id===p.category_id && m.movement_type==="expense" && m.occurred_on.startsWith(p.month.slice(0,7)) && m.occurred_on<=hoy).reduce((s,m)=>s+importeResultado(m),0);
}
export function siguienteDia(hoy:string,dia:number) {
  const [y,m]=hoy.split("-").map(Number);
  const fecha=(year:number,month:number)=>{
    const fin=new Date(Date.UTC(year,month,0)).getUTCDate();
    return new Date(Date.UTC(year,month-1,Math.min(dia,fin))).toISOString().slice(0,10);
  };
  const actual=fecha(y,m);
  return actual>=hoy ? actual : fecha(y,m+1);
}
export function diasRestantes(hoy:string,fecha:string) {
  return Math.round((Date.parse(fecha+"T00:00:00Z")-Date.parse(hoy+"T00:00:00Z"))/86400000);
}
export function serieAnual(cuentas:Cuenta[],movimientos:Movimiento[],categorias:Categoria[],anio:string,hoy:string,prestamos:PrestamoOtorgado[]=[],pagos:Pago[]=[],deudas:Deuda[]=[],abonos:AbonoDeuda[]=[]) {
  return Array.from({length:12},(_,i)=>anio+"-"+String(i+1).padStart(2,"0"))
    .filter(m=>m<=hoy.slice(0,7)).flatMap(m=>{
      const corte=periodoResumen(m,hoy).corte;
      return resumenMensual(cuentas,movimientos,categorias,corte).map(r=>({ mes:m,...r, patrimonio:r.saldoDisponible-r.deuda+r.saldoFavor+capitalPorCobrar(cuentas.filter(c=>c.currency===r.moneda).map(c=>c.id),prestamos,pagos,corte)+totalesDeudas(cuentas.filter(c=>c.currency===r.moneda).map(c=>c.id),deudas,abonos,corte).neto }));
    });
}
export function alertasPlan(plan:Planificacion,cuentas:Cuenta[],movimientos:Movimiento[],hoy:string) {
  const ids=new Set(cuentas.filter(c=>!c.archived_at).map(c=>c.id));
  const cuenta=(id:string)=>cuentas.find(c=>c.id===id)?.name??"Cuenta";
  const alertas:{texto:string; fecha?:string}[]=[];
  for(const p of plan.budgets) {
    if(!ids.has(p.account_id)||p.month.slice(0,7)!==hoy.slice(0,7)) continue;
    const gasto=gastoPresupuesto(p,movimientos,hoy);
    if(gasto>=p.limit_cents) alertas.push({texto:`Presupuesto alcanzado o excedido · ${cuenta(p.account_id)}`});
  }
  for(const c of plan.card_cycles) {
    if(!ids.has(c.account_id)) continue;
    const fecha=siguienteDia(hoy,c.due_day);
    if(diasRestantes(hoy,fecha)<=7) alertas.push({texto:`Vencimiento de tarjeta · ${cuenta(c.account_id)}`,fecha});
    const cierre=siguienteDia(hoy,c.closing_day);
    if(diasRestantes(hoy,cierre)<=7) alertas.push({texto:`Cierre de tarjeta · ${cuenta(c.account_id)}`,fecha:cierre});
  }
  for(const r of plan.recurring_movements) if(ids.has(r.account_id)&&r.active && diasRestantes(hoy,r.next_due)<=7) alertas.push({texto:`Movimiento recurrente · ${r.description}`,fecha:r.next_due});
  for(const l of plan.loan_plans) if(ids.has(l.account_id)&&l.paid_cents<l.total_cents && diasRestantes(hoy,l.next_due)<=7) alertas.push({texto:`Cuota pendiente · ${l.name}`,fecha:l.next_due});
  for(const g of plan.savings_goals) if(ids.has(g.account_id)&&g.target_date && g.saved_cents<g.target_cents && diasRestantes(hoy,g.target_date)<=7) alertas.push({texto:`Meta de ahorro · ${g.name}`,fecha:g.target_date});
  return alertas;
}
export function monedaValida(valor:string): valor is Moneda { return monedas.some(m=>m===valor); }
export function mesValido(valor:string) { return fechaValida(valor+"-01") && /^\d{4}-\d{2}$/.test(valor); }
