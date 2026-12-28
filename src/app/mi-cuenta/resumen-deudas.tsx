import Link from "next/link";
import { dinero, periodoResumen, type Cuenta, type Moneda } from "./finanzas";
import { antiguedadDeudas,deudasPorPersona,resumenDeuda,totalesDeudas,type Deuda,type AbonoDeuda } from "./deudas-modelo";
import { desplazarMes } from "./resumen-graficos-modelo";
import { GraficoTemporal,Panel,Vacio } from "./resumen-graficos";
import { sumarDias } from "./prestamos-modelo";
const verde="#087f5b",rojo="#bd3944";
export function AnalisisDeudas({cuentas,moneda,corte,deudas,pagos,disponible}:{cuentas:Cuenta[];moneda:Moneda;corte:string;deudas:Deuda[];pagos:AbonoDeuda[];disponible:boolean}){
 if(!disponible)return <Panel titulo="Deudas pendientes" subtitulo="Cuentas por cobrar y por pagar."><Vacio>Aplica la migración de deudas pendientes para habilitar el análisis.</Vacio></Panel>;
 const ids=cuentas.filter(c=>c.currency===moneda).map(c=>c.id),filtro=new Set(ids);
 const t=totalesDeudas(ids,deudas,pagos,corte),personas=deudasPorPersona(cuentas,deudas,pagos,corte,moneda).filter(p=>p.cobrar+p.pagar>0);
 const meses=Array.from({length:6},(_,i)=>{const mes=desplazarMes(corte.slice(0,7),i-5);return {mes,...totalesDeudas(ids,deudas,pagos,periodoResumen(mes,corte).corte)};});
 const edad=antiguedadDeudas(ids,deudas,pagos,corte);
 const vencimientos=deudas.filter(d=>filtro.has(d.account_id)&&!d.cancelled&&d.started_on<=corte&&d.due_on&&d.due_on<=sumarDias(corte,7)).map(d=>({d,r:resumenDeuda(d,pagos,corte)})).filter(x=>x.r.pendiente>0).sort((a,b)=>a.d.due_on!.localeCompare(b.d.due_on!));
 const max=Math.max(1,...personas.flatMap(p=>[p.cobrar,p.pagar]),...edad.flatMap(p=>[p.cobrar,p.pagar]));
 function barras(filas:{nombre:string;cobrar:number;pagar:number}[]){return <ul className="space-y-3">{filas.map((p,i)=><li key={i} className="space-y-1"><p className="font-semibold text-sm break-words">{p.nombre}</p>{([["Por cobrar",p.cobrar,verde],["Por pagar",p.pagar,rojo]] as const).map(([n,v,color])=><div key={n}><p className="flex justify-between gap-2 text-xs"><span>{n}</span><strong>{dinero(v,moneda)}</strong></p><div className="h-2 rounded-full bg-slate-100"><div className="h-full rounded-full" style={{width:`${v/max*100}%`,background:color}}/></div></div>)}</li>)}</ul>;}
 return <div className="space-y-4">
 <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">{[["Por cobrar",t.cobrar],["Por pagar",t.pagar],["Cobrado este mes",t.cobrosMes],["Pagado este mes",t.pagosMes]].map(([n,v],i)=><div className={`rounded-2xl p-4 border border-emerald-900/10 ${i===0?"bg-[#063d2e] text-white":"bg-white"}`} key={n}><p className="text-sm">{n}</p><strong className="mt-2 block text-xl">{dinero(Number(v),moneda)}</strong></div>)}</div>
 <div className="flex flex-wrap justify-between gap-2 text-sm"><p>Balance neto pendiente: <strong>{dinero(t.neto,moneda)}</strong> · No incluye préstamos ni efectivo.</p><Link href="/mi-cuenta/deudas" className="font-semibold text-emerald-800 underline">Gestionar deudas</Link></div>
 <div className="grid xl:grid-cols-2 gap-4">
 <Panel titulo="Deudas pendientes por persona" subtitulo="Obligaciones pendientes al corte, sin mezclar monedas ni compensar deudas automáticamente.">{personas.length?barras(personas):<Vacio>No hay importes pendientes.</Vacio>}</Panel>
 <Panel titulo="Evolución de deudas pendientes" subtitulo="Saldo por cobrar y por pagar al cierre de los últimos seis meses."><GraficoTemporal titulo="Deudas pendientes por mes" meses={meses.map(m=>m.mes)} moneda={moneda} tipo="linea" series={[{nombre:"Por cobrar",color:verde,valores:meses.map(m=>m.cobrar)},{nombre:"Por pagar",color:rojo,valores:meses.map(m=>m.pagar)}]}/></Panel>
 <Panel titulo="Cobros y pagos del mes" subtitulo="Abonos registrados en cada mes, incluidos los históricos; no son nuevos ingresos o gastos."><GraficoTemporal titulo="Liquidaciones mensuales" meses={meses.map(m=>m.mes)} moneda={moneda} tipo="barras" series={[{nombre:"Cobros",color:verde,valores:meses.map(m=>m.cobrosMes)},{nombre:"Pagos",color:rojo,valores:meses.map(m=>m.pagosMes)}]}/></Panel>
 <Panel titulo="Antigüedad de las deudas" subtitulo="Días transcurridos desde la fecha de origen, no desde el vencimiento.">{barras(edad)}</Panel>
 <Panel titulo="Deudas próximas a vencer y vencidas" subtitulo="Vencidas al corte o con fecha límite en los próximos siete días." ancho>
 <div className="grid gap-2 sm:grid-cols-2 mb-3"><p className="rounded-xl bg-amber-50 p-3 text-sm">Vencido por cobrar <strong>{dinero(t.vencidoCobrar,moneda)}</strong></p><p className="rounded-xl bg-red-50 p-3 text-sm">Vencido por pagar <strong>{dinero(t.vencidoPagar,moneda)}</strong></p></div>
 {vencimientos.length?<ul className="space-y-2">{vencimientos.map(({d,r})=><li key={d.id} className="border-b border-slate-100 py-2 text-sm flex flex-wrap justify-between gap-2"><span><strong>{d.person}</strong> · {d.concept}<span className="block text-xs text-slate-600">{d.due_on} · {d.direction==="receivable"?"Por cobrar":"Por pagar"}</span></span><strong className={r.estado==="Vencida"?"text-red-800":""}>{dinero(r.pendiente,moneda)} · {r.estado==="Vencida"?"Vencida":"Próxima"}</strong></li>)}</ul>:<Vacio>No hay vencimientos próximos ni vencidos.</Vacio>}
 </Panel>
 </div></div>;
}
