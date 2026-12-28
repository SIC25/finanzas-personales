import Link from "next/link";
import { dinero, type Cuenta, type Categoria, type Moneda, type Movimiento } from "./finanzas";
import { analizarFlujos, tarjetaResumen, tendenciaPatrimonio, type FilaAnalisis } from "./resumen-analisis-modelo";
import { tendenciaResumen } from "./resumen-graficos-modelo";
import { Anillo, GraficoTemporal, Panel, Vacio } from "./resumen-graficos";
import { gastoPresupuesto, siguienteDia, type Planificacion } from "./gestion-modelo";
import { detalleTarjeta, type CompraCuotas, type EstadoCuentaTarjeta } from "./tarjetas-modelo";
import { EstadoCredito } from "./estado-credito";
import { EstadoFacturacion } from "./estado-facturacion";
import type { Deuda, AbonoDeuda } from "./deudas-modelo";
import type { Pago, Prestamo } from "./prestamos-modelo";
const verde="#087f5b", rojo="#bd3944";
const colores=[verde,"#2877a1","#d49a30","#7d559c","#4aa7a1","#b85c3d","#7d913b","#657286"];
type Base={cuentas:Cuenta[];movimientos:Movimiento[];categorias:Categoria[];moneda:Moneda;corte:string;incluirArchivada:boolean;plan:Planificacion|null};
function Indicadores({datos}:{datos:{titulo:string;valor:string;negativo?:boolean}[]}){
 return <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">{datos.map((d,i)=><div key={d.titulo} className={`min-w-0 rounded-2xl border border-emerald-900/10 p-4 ${i===0?"bg-[#063d2e] text-white":"bg-white"}`}><h4 className="text-sm font-semibold">{d.titulo}</h4><p className={`mt-2 break-words text-lg font-bold tabular-nums sm:text-2xl ${i!==0&&d.negativo?"text-red-800":""}`}>{d.valor}</p></div>)}</div>;
}
function Barras({filas,moneda,color=verde}:{filas:FilaAnalisis[];moneda:Moneda;color?:string}){
 const max=Math.max(0,...filas.map(f=>f.valor));
 return max>0?<ul className="space-y-3">{filas.map(f=><li key={f.id}><div className="flex justify-between gap-2 text-sm"><span className="min-w-0 break-words">{f.nombre}</span><strong className="shrink-0 tabular-nums">{dinero(f.valor,moneda)}</strong></div><div aria-hidden="true" className="mt-1.5 h-3 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full" style={{width:`${f.valor/max*100}%`,background:color}}/></div></li>)}</ul>:<Vacio>No hay movimientos registrados para este desglose.</Vacio>;
}
function Categorias({filas,moneda}:{filas:FilaAnalisis[];moneda:Moneda}){
 const primeras=filas.slice(0,7),resto=filas.slice(7);
 const segmentos=primeras.map((f,i)=>({...f,color:colores[i]}));
 if(resto.length===1)segmentos.push({...resto[0],color:colores[7]});
 if(resto.length>1)segmentos.push({id:"otros",nombre:`Otras categorías (${resto.length})`,valor:resto.reduce((s,f)=>s+f.valor,0),color:colores[7]});
 return <><Anillo segmentos={segmentos} moneda={moneda} etiqueta="Total"/>{resto.length>1&&<details className="mt-3 text-xs"><summary className="cursor-pointer font-semibold text-emerald-800">Ver todas las categorías</summary><div className="mt-2"><Barras filas={filas} moneda={moneda}/></div></details>}</>;
}
function Calendario({dias,moneda}:{dias:{fecha:string;valor:number|null}[];moneda:Moneda}){
 const max=Math.max(0,...dias.map(d=>d.valor??0));
 const inicio=(new Date(dias[0].fecha+"T00:00:00Z").getUTCDay()+6)%7;
 return <><div className="grid grid-cols-7 gap-1 sm:gap-2" aria-label="Calendario de gastos diarios">
 {["Lun","Mar","Mié","Jue","Vie","Sáb","Dom"].map(d=><p key={d} className="text-center text-[10px] font-semibold text-slate-600 sm:text-xs">{d}</p>)}
 {Array.from({length:inicio},(_,i)=><div key={i}/>)}
 {dias.map(d=>{const intensidad=max&&d.valor!==null?d.valor/max:0;return <div key={d.fecha} className={`min-w-0 rounded-md border p-1 text-center sm:p-2 ${d.valor===null?"border-slate-100 bg-slate-50 text-slate-400":"border-rose-900/10"}`} style={d.valor===null?{}:{backgroundColor:`rgba(190,58,70,${intensidad*0.7+0.035})`,color:intensidad>.64?"#fff":"#43171b"}} title={d.valor===null?"Fuera del corte":dinero(d.valor,moneda)}><p className="text-xs font-bold">{Number(d.fecha.slice(8))}</p><p className="mt-0.5 break-all text-[9px] sm:text-xs">{d.valor===null?"—":new Intl.NumberFormat("es-PE",{notation:"compact",maximumFractionDigits:1}).format(d.valor/100)}</p></div>;})}</div><p className="mt-2 text-xs text-slate-600">Tono más intenso = mayor gasto · Importes en {moneda} · — fuera del corte.</p><details className="mt-2 text-xs"><summary className="cursor-pointer text-emerald-800 font-semibold">Ver importes por día</summary><ul className="mt-2 space-y-1">{dias.filter(d=>d.valor!==null).map(d=><li key={d.fecha} className="flex justify-between"><span>{d.fecha}</span><span>{dinero(d.valor!,moneda)}</span></li>)}</ul></details></>;
}
export function AnalisisFlujos(p:Base&{tipo:"income"|"expense"}){
 const {cuentas,movimientos,categorias,moneda,corte,incluirArchivada,plan,tipo}=p;
 const gasto=tipo==="expense",nombre=gasto?"Gastos":"Ingresos",color=gasto?rojo:verde;
 const a=analizarFlujos(cuentas,movimientos,categorias,moneda,corte,tipo,plan?.recurring_movements??[]);
 const tendencia=tendenciaResumen(cuentas,movimientos,categorias,moneda,corte,incluirArchivada);
 const cambio=a.totalAnterior>0?(a.total-a.totalAnterior)/a.totalAnterior*100:null;
 const presupuestos=plan?.budgets.filter(b=>b.month.slice(0,7)===corte.slice(0,7)&&cuentas.some(c=>c.id===b.account_id&&c.currency===moneda))??[];
 return <div className="space-y-4">
 <Indicadores datos={[{titulo:nombre+" del mes",valor:dinero(a.total,moneda)},{titulo:"Movimientos registrados",valor:String(a.cantidad)},{titulo:"Periodo anterior comparable",valor:dinero(a.totalAnterior,moneda)},{titulo:"Variación frente al anterior",valor:cambio===null?"—":(cambio>0?"+":"")+cambio.toFixed(1)+"%",negativo:cambio!==null&&(gasto?cambio>0:cambio<0)}]}/>
 {a.historicos>0&&<p className="text-xs text-slate-600">{dinero(a.historicos,moneda)} corresponden a registros sin impacto en saldo.</p>}
 <div className="grid gap-4 xl:grid-cols-2">
 <Panel titulo={gasto?"Distribución de gastos por categoría":"Ingresos por fuente"} subtitulo="Importes del periodo seleccionado, incluidos movimientos históricos."><Categorias filas={a.porCategoria} moneda={moneda}/></Panel>
 <Panel titulo={`Evolución de ${nombre.toLowerCase()} mensuales`} subtitulo="Seis meses hasta el periodo elegido."><GraficoTemporal titulo={nombre+" mensuales"} meses={tendencia.map(t=>t.mes)} moneda={moneda} tipo="linea" series={[{nombre,color,valores:tendencia.map(t=>gasto?t.gastos:t.ingresos)}]}/></Panel>
 <Panel titulo={nombre+" por cuenta"} subtitulo="Solo las cuentas y la moneda seleccionadas."><Barras filas={a.porCuenta} moneda={moneda} color={color}/></Panel>
 <Panel titulo={gasto?"Top 5 gastos del mes":"Principales ingresos del mes"} subtitulo="Los cinco movimientos de mayor importe.">
 {a.top.length===0?<Vacio>No hay movimientos en el periodo.</Vacio>:<ul className="space-y-3">{a.top.map(m=><li key={m.id} className="border-b border-slate-100 pb-2 last:border-0"><div className="flex justify-between gap-2 text-sm"><span className="break-words font-medium">{m.description||m.categoria}</span><strong className="shrink-0">{dinero(m.amount_cents,moneda)}</strong></div><p className="text-xs text-slate-600">{m.occurred_on} · {m.cuenta}{!m.affects_balance?" · Histórico":""}</p></li>)}</ul>}
 </Panel>
 <Panel titulo="Comparación por categoría" subtitulo={`Periodo seleccionado frente al anterior hasta ${a.corteAnterior}. Si el periodo es parcial, se comparan días equivalentes.`} ancho>
 {a.comparacion.length===0?<Vacio>No hay datos para comparar.</Vacio>:<div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b text-xs text-slate-600"><th className="p-2 text-left">Categoría</th><th className="p-2 text-right">Anterior</th><th className="p-2 text-right">Actual</th><th className="p-2 text-right">Variación</th></tr></thead><tbody>{a.comparacion.map(f=>{const delta=f.actual-f.anterior;return <tr key={f.id} className="border-b border-slate-100"><th scope="row" className="p-2 text-left font-medium">{f.nombre}</th><td className="whitespace-nowrap p-2 text-right">{dinero(f.anterior,moneda)}</td><td className="whitespace-nowrap p-2 text-right">{dinero(f.actual,moneda)}</td><td className={`whitespace-nowrap p-2 text-right ${(gasto?delta>0:delta<0)?"text-red-800":"text-emerald-800"}`}>{delta>0?"+":""}{dinero(delta,moneda)}{f.anterior>0&&<span className="block text-xs">{(delta/f.anterior*100).toFixed(1)}%</span>}</td></tr>;})}</tbody></table></div>}
 </Panel>
 {gasto&&<><Panel titulo="Calendario de gastos diarios" subtitulo="Intensidad del gasto registrado por día." ancho><Calendario dias={a.dias} moneda={moneda}/></Panel>
 <Panel titulo="Gastos recurrentes identificados" subtitulo="Estimación por coincidencia exacta de cuenta, categoría, importe y descripción con las reglas guardadas. Los demás gastos no se presumen variables.">{plan?<Anillo moneda={moneda} etiqueta="Gastos" segmentos={[{id:"r",nombre:"Coinciden con regla recurrente",valor:a.recurrenteEstimado,color:verde},{id:"o",nombre:"Sin coincidencia",valor:a.sinCoincidencia,color:"#d49a30"}]}/>:<Vacio>Activa la planificación para consultar reglas recurrentes.</Vacio>}</Panel>
 <Panel titulo="Presupuestos del mes" subtitulo="Gasto registrado frente al límite de cada categoría.">{presupuestos.length===0?<Vacio>No hay presupuestos para este periodo.</Vacio>:<div className="space-y-3">{presupuestos.map(b=>{const valor=gastoPresupuesto(b,movimientos,corte);const pc=valor/b.limit_cents*100;return <div key={b.id}><p className="flex justify-between gap-2 text-xs"><span>{categorias.find(c=>c.id===b.category_id)?.name??"Categoría"} · {cuentas.find(c=>c.id===b.account_id)?.name}</span><strong>{dinero(valor,moneda)} / {dinero(b.limit_cents,moneda)}</strong></p><div className="mt-1 h-2 overflow-hidden rounded-full bg-emerald-100"><div className="h-full rounded-full" style={{width:`${Math.min(100,pc)}%`,background:pc>=100?rojo:verde}}/></div><p className="text-xs text-slate-600 mt-1">{pc.toFixed(1)}% utilizado</p></div>;})}</div>}<Link href="/mi-cuenta/gestion" className="mt-3 inline-block text-xs font-semibold text-emerald-800 underline">Gestionar presupuestos</Link></Panel></>}
 </div></div>;
}

export function AnalisisAhorro(p:Base&{prestamos:Prestamo[];pagos:Pago[];deudas?:Deuda[];abonos?:AbonoDeuda[]}){
 const {cuentas,movimientos,categorias,moneda,corte,incluirArchivada,plan,prestamos,pagos,deudas=[],abonos=[]}=p;
 const datos=tendenciaPatrimonio(cuentas,movimientos,categorias,moneda,corte,incluirArchivada,prestamos,pagos,12,deudas,abonos);
 const actual=datos.at(-1)!;const meses=datos.map(d=>d.mes);
 const maxTasa=Math.max(1,...datos.map(d=>Math.abs(d.tasa??0)));
 const metas=plan?.savings_goals.filter(g=>cuentas.some(c=>c.id===g.account_id&&c.currency===moneda))??[];
 return <div className="space-y-4"><Indicadores datos={[{titulo:"Balance del mes (ahorro neto)",valor:dinero(actual.balance,moneda)},{titulo:"Tasa de ahorro",valor:actual.tasa===null?"No calculable":actual.tasa.toFixed(1)+"%",negativo:(actual.tasa??0)<0},{titulo:"Ingresos del mes",valor:dinero(actual.ingresos,moneda)},{titulo:"Gastos del mes",valor:dinero(actual.gastos,moneda)}]}/>
 <p className="text-xs text-slate-600">Ahorro neto = ingresos menos gastos registrados, incluidos históricos. No equivale necesariamente al dinero separado en una cuenta. Tasa no calculable cuando no hay ingresos.</p>
 <div className="grid gap-4 xl:grid-cols-2">
 <Panel titulo="Ahorro neto mensual" subtitulo="Últimos doce meses hasta el corte; puede ser negativo." ancho><GraficoTemporal titulo="Ahorro neto mensual" meses={meses} moneda={moneda} tipo="barras" series={[{nombre:"Balance",color:verde,valores:datos.map(d=>d.balance)}]}/></Panel>
 <Panel titulo="Tasa de ahorro mensual" subtitulo="Balance / ingresos. El centro representa 0%; los meses sin ingresos no tienen tasa.">
 <ul className="space-y-2">{datos.map(d=><li key={d.mes} className="grid grid-cols-[3.8rem_minmax(0,1fr)_4.5rem] items-center gap-2 text-xs"><span>{d.mes}</span><div className="relative h-3 rounded bg-slate-100" aria-hidden="true"><span className="absolute inset-y-0 left-1/2 border-l border-slate-400"/>{d.tasa!==null&&<span className="absolute inset-y-0 rounded" style={{background:d.tasa<0?rojo:verde,width:`${Math.abs(d.tasa)/maxTasa*50}%`,left:`${d.tasa<0?50-Math.abs(d.tasa)/maxTasa*50:50}%`}}/>}</div><span className="text-right font-medium">{d.tasa===null?"—":d.tasa.toFixed(1)+"%"}</span></li>)}</ul>
 </Panel>
 <Panel titulo="Metas de ahorro" subtitulo="Progreso manual registrado actualmente; no es un saldo histórico ni un movimiento de dinero.">
 {metas.length===0?<Vacio>No hay metas para estas cuentas.</Vacio>:<ul className="space-y-3">{metas.map(g=><li key={g.id}><div className="flex justify-between gap-2 text-sm"><strong>{g.name}</strong><span>{(g.saved_cents/g.target_cents*100).toFixed(1)}%</span></div><p className="text-xs text-slate-600">{cuentas.find(c=>c.id===g.account_id)?.name} · {dinero(g.saved_cents,moneda)} / {dinero(g.target_cents,moneda)}{g.target_date?" · "+g.target_date:""}</p><div className="mt-1 h-2 overflow-hidden rounded-full bg-emerald-100"><div className="h-full rounded-full bg-emerald-700" style={{width:`${Math.min(100,g.saved_cents/g.target_cents*100)}%`}}/></div></li>)}</ul>}<Link href="/mi-cuenta/gestion" className="mt-3 inline-block text-xs font-semibold text-emerald-800 underline">Gestionar metas</Link>
 </Panel>
 <Panel titulo="Evolución del patrimonio" subtitulo="Últimos doce meses; efectivo menos deuda de tarjeta más saldo a favor y capital pendiente de préstamos y deudas por cobrar menos deudas por pagar, sin metas ni intereses futuros." ancho><GraficoTemporal titulo="Patrimonio registrado" meses={meses} moneda={moneda} tipo="linea" series={[{nombre:"Patrimonio",color:verde,valores:datos.map(d=>d.patrimonio)}]}/></Panel>
 </div></div>;
}

export function AnalisisTarjetas(p:Base&{compras:CompraCuotas[];estados:EstadoCuentaTarjeta[];tarjetasAvanzadasDisponibles:boolean;esActual:boolean}){
 const {cuentas,movimientos,categorias,moneda,corte,incluirArchivada,plan,compras,estados,tarjetasAvanzadasDisponibles,esActual}=p;
 const tarjetas=cuentas.filter(c=>c.account_type==="credit_card"&&c.currency===moneda);
 const rows=tarjetaResumen(cuentas,movimientos,categorias,moneda,corte,incluirArchivada);
 const gastos=analizarFlujos(tarjetas,movimientos,categorias,moneda,corte,"expense");
 if(tarjetas.length===0)return <Vacio>No hay tarjetas de crédito en la selección. Cambia el filtro de cuenta para consultar tus tarjetas.</Vacio>;
 const conLimite=rows.filter(r=>r.limite!==null);
 const limite=conLimite.reduce((s,r)=>s+(r.limite??0),0),utilizado=conLimite.reduce((s,r)=>s+r.utilizado,0);
 const deuda=rows.reduce((s,r)=>s+r.utilizado,0);
 const disponible=conLimite.reduce((s,r)=>s+(r.disponible??0),0);
 const vencimientos=rows.flatMap(r=>{
  const d=tarjetasAvanzadasDisponibles?detalleTarjeta(r.cuenta,movimientos,compras,estados,corte):null;
  if(d?.estado&&(d.facturado??0)>0)return [{id:r.cuenta.id,nombre:r.cuenta.name,fecha:d.estado.due_on,monto:d.facturado,estimado:false}];
  if(d?.estado)return [];
  const ciclo=plan?.card_cycles.find(c=>c.account_id===r.cuenta.id);
  return ciclo&&esActual?[{id:r.cuenta.id,nombre:r.cuenta.name,fecha:siguienteDia(corte,ciclo.due_day),monto:null,estimado:true}]:[];
 }).sort((a,b)=>a.fecha.localeCompare(b.fecha));
 return <div className="space-y-4"><Indicadores datos={[{titulo:"Deuda registrada",valor:dinero(deuda,moneda)},{titulo:"Gastos del mes",valor:dinero(gastos.total,moneda)},{titulo:"Utilización (límites conocidos)",valor:limite>0?(utilizado/limite*100).toFixed(1)+"%":"—"},{titulo:"Crédito disponible (con límite)",valor:conLimite.length?dinero(disponible,moneda):"—"}]}/>
 <div className="grid gap-4 xl:grid-cols-2">
 <Panel titulo="Utilización por tarjeta" subtitulo={esActual?"Deuda y disponible calculados con el límite registrado.":"Estimación con la deuda al cierre y el límite registrado actualmente."}>
 {rows.length===0?<Vacio>Ninguna tarjeta abierta y visible al corte.</Vacio>:<div className="space-y-3">{rows.map(r=><div key={r.cuenta.id}><p className="mb-1 text-sm font-semibold">{r.cuenta.name}</p><EstadoCredito limite={r.cuenta.credit_limit_cents} saldo={r.saldo} moneda={moneda} historico={!esActual}/></div>)}</div>}
 </Panel>
 <Panel titulo="Gastos por tarjeta" subtitulo="Incluye consumos históricos, no pagos de tarjeta ni transferencias."><Barras filas={gastos.porCuenta} moneda={moneda} color={rojo}/></Panel>
 <Panel titulo="Próximos vencimientos y vencidos" subtitulo="Estados bancarios registrados; las fechas sin estado se estiman del ciclo actual.">
 {vencimientos.length===0?<Vacio>No hay vencimientos pendientes registrados.</Vacio>:<ul className="space-y-3">{vencimientos.map(v=><li key={v.id} className="border-b border-slate-100 pb-2"><div className="flex justify-between gap-2 text-sm"><strong>{v.nombre}</strong><strong className={v.fecha<corte?"text-red-800":""}>{v.fecha}</strong></div><p className="text-xs text-slate-600">{v.estimado?"Fecha estimada · sin importe facturado":`${dinero(v.monto??0,moneda)} · ${v.fecha<corte?"Vencido":v.fecha===corte?"Vence hoy":"Pendiente"}`}</p></li>)}</ul>}
 <Link href="/mi-cuenta/tarjetas" className="mt-3 inline-block text-xs font-semibold text-emerald-800 underline">Gestionar tarjetas</Link>
 </Panel>
 <Panel titulo="Consumos por categoría" subtitulo="Gastos registrados en tarjetas de la selección."><Categorias filas={gastos.porCategoria} moneda={moneda}/></Panel>
 {tarjetasAvanzadasDisponibles&&rows.length===1&&<div className="xl:col-span-2"><EstadoFacturacion detalle={detalleTarjeta(rows[0].cuenta,movimientos,compras,estados,corte)} moneda={moneda} cuentaId={rows[0].cuenta.id} corte={corte}/></div>}
 </div></div>;
}
