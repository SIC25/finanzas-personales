import { calcularSaldos, estadoCredito, fechaValida, type Cuenta, type Movimiento } from "./finanzas.ts";

export type CompraCuotas = {
  id:string; account_id:string; movement_id:string; installment_count:number; first_closing_on:string; closing_day:number;
};
export type EstadoCuentaTarjeta = {
  id:string; account_id:string; closed_on:string; due_on:string; total_due_cents:number; minimum_due_cents:number;
};
export type Cuota = { numero:number; cierre:string; importe:number };

/** Mantener el día de cierre en meses cortos y distribuir los céntimos exactos. */
export function generarCuotas(total:number,cantidad:number,primerCierre:string,diaCierre:number):Cuota[] {
  if(!Number.isSafeInteger(total)||!Number.isInteger(cantidad)||cantidad<2||cantidad>60||total<cantidad||
    !fechaValida(primerCierre)||!Number.isInteger(diaCierre)||diaCierre<1||diaCierre>31)return [];
  const [y,m]=primerCierre.split("-").map(Number);
  const cuota=Math.floor(total/cantidad),resto=total%cantidad;
  return Array.from({length:cantidad},(_,i)=>{
    const fin=new Date(Date.UTC(y,m+i,0)).getUTCDate();
    const cierre=i===0?primerCierre:new Date(Date.UTC(y,m-1+i,Math.min(diaCierre,fin))).toISOString().slice(0,10);
    return {numero:i+1,cierre,importe:cuota+(i<resto?1:0)};
  });
}

/** El estado de cuenta es registrado por el usuario, nunca se crea deuda adicional.
 * Los abonos posteriores al cierre estiman el importe pendiente, no sustituyen al banco.
 */
export function detalleTarjeta(cuenta:Cuenta,movimientos:Movimiento[],compras:CompraCuotas[],estados:EstadoCuentaTarjeta[],corte:string) {
  const saldo=calcularSaldos([cuenta],movimientos,corte)[cuenta.id];
  const credito=estadoCredito(cuenta.credit_limit_cents,saldo);
  const estado=estados.filter(e=>e.account_id===cuenta.id&&e.closed_on<=corte).sort((a,b)=>b.closed_on.localeCompare(a.closed_on))[0]??null;
  const abonos=estado?movimientos.filter(m=>m.account_id===cuenta.id&&m.affects_balance!==false&&!m.adjustment_id&&m.movement_type==="income"&&m.occurred_on>estado.closed_on&&m.occurred_on<=corte)
    .reduce((s,m)=>s+m.amount_cents,0):0;
  const estimado=estado?Math.max(0,estado.total_due_cents-abonos):null;
  const facturado=estimado===null?null:Math.min(credito.utilizado,estimado);
  const porFacturar=facturado===null?null:credito.utilizado-facturado;
  const minimoPendiente=estado&&facturado!==null?Math.min(facturado,Math.max(0,estado.minimum_due_cents-abonos)):null;
  const porMovimiento=new Map(movimientos.filter(m=>m.account_id===cuenta.id&&m.occurred_on<=corte).map(m=>[m.id,m]));
  const planes=compras.filter(p=>p.account_id===cuenta.id && porMovimiento.has(p.movement_id)).map(p=>{
    const movimiento=porMovimiento.get(p.movement_id)!;
    return { ...p,movimiento,cuotas:generarCuotas(movimiento.amount_cents,p.installment_count,p.first_closing_on,p.closing_day)};
  });
  const cierreReferencia=estado?.closed_on??corte;
  const cuotasFuturas=planes.flatMap(p=>p.cuotas.filter(c=>c.cierre>cierreReferencia).map(c=>({...c,compra:p.id,nombre:p.movimiento.description??"Compra"})))
    .sort((a,b)=>a.cierre.localeCompare(b.cierre));
  return {credito,estado,abonos,facturado,porFacturar,minimoPendiente,discrepancia:estimado!==null&&estimado>credito.utilizado,planes,cuotasFuturas,
    importeCuotasFuturas:cuotasFuturas.reduce((s,c)=>s+c.importe,0)};
}
