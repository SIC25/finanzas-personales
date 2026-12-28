import { dinero, type Moneda } from "./finanzas";
import type { detalleTarjeta } from "./tarjetas-modelo";
import Link from "next/link";

export function EstadoFacturacion({detalle,moneda,cuentaId,corte,mostrarEnlace=true}:{detalle:ReturnType<typeof detalleTarjeta>;moneda:Moneda;cuentaId:string;corte:string;mostrarEnlace?:boolean}){
  const {estado,facturado,porFacturar,minimoPendiente,abonos,importeCuotasFuturas,discrepancia}=detalle;
  const fmt=(n:number|null)=>n===null?"Sin estado registrado":dinero(n,moneda);
  const vencido=estado&&facturado!==null&&facturado>0&&estado.due_on<=corte;
  const proximo=estado&&facturado!==null&&facturado>0&&estado.due_on>corte&&Date.parse(estado.due_on)-Date.parse(corte)<=7*86400000;
  return <section className="space-y-3 rounded-2xl border border-emerald-900/10 bg-white p-4 sm:p-5" aria-label="Facturación de tarjeta">
    <header className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-bold">Estado de facturación</h3>{mostrarEnlace&&<Link href={`/mi-cuenta/tarjetas?cuenta=${cuentaId}`} className="text-sm font-semibold text-emerald-800 underline">Gestionar tarjeta</Link>}</header>
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 text-sm">
      <div className="rounded-xl bg-emerald-50 p-3"><dt>Deuda facturada pendiente</dt><dd className="mt-1 text-lg font-bold break-words">{fmt(facturado)}</dd></div>
      <div className="rounded-xl bg-slate-50 p-3"><dt>Consumos por facturar</dt><dd className="mt-1 text-lg font-bold break-words">{fmt(porFacturar)}</dd></div>
      <div className="rounded-xl bg-slate-50 p-3"><dt>Pago mínimo pendiente</dt><dd className="mt-1 text-lg font-bold break-words">{fmt(minimoPendiente)}</dd></div>
    </dl>
    {estado?<div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
      <div><p className="text-slate-600">Último cierre</p><p className="font-semibold">{estado.closed_on}</p></div>
      <div><p className="text-slate-600">Vencimiento</p><p className={vencido?"font-semibold text-red-700":"font-semibold"}>{estado.due_on}{vencido?" · pendiente":""}</p></div>
      <div><p className="text-slate-600">Total facturado por el banco</p><p className="font-semibold">{fmt(estado.total_due_cents)}</p></div>
      <div><p className="text-slate-600">Abonos después del cierre</p><p className="font-semibold">{fmt(abonos)}</p></div>
    </div>:<p className="text-sm text-slate-600">Registra un estado de cuenta del banco para separar la deuda facturada de los consumos pendientes. No se inventa un importe facturado.</p>}
    {importeCuotasFuturas>0&&<p className="text-sm">Cuotas programadas posteriores al {estado?"último cierre registrado":"día consultado"}: <strong>{fmt(importeCuotasFuturas)}</strong> <span className="text-xs text-slate-600">(calendario nominal, no deuda adicional)</span></p>}
    {estado&&<p className="text-xs text-slate-600">Estimación con los abonos posteriores a la fecha de cierre y la deuda registrada. Comprueba la aplicación del pago en tu banco.</p>}
    {proximo&&<p className="rounded-xl bg-amber-50 p-2 text-sm font-medium text-amber-900">Próximo vencimiento: {estado?.due_on}</p>}
    {discrepancia&&<p role="status" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">El pendiente estimado del estado supera la deuda registrada. Verifica el estado y los ajustes de saldo.</p>}
  </section>;
}
