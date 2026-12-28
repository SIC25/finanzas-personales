import { dinero, type Cuenta, type Categoria, type Moneda, type Movimiento } from "./finanzas";
import { distribucionLiquidez, graficosPrestamos } from "./resumen-graficos-modelo";
import { interesPrestamosPorMes, tendenciaPatrimonio, type VistaResumen } from "./resumen-analisis-modelo";
import type { Aplicacion, Cuota, Pago, Prestamo } from "./prestamos-modelo";
import type { Deuda, AbonoDeuda } from "./deudas-modelo";
import type { ReactNode } from "react";

const VERDE = "#087f5b", ROJO = "#bd3944", MENTA = "#92c8b6", AMBAR = "#d49a30";
const paleta = ["#087f5b", "#2877a1", "#d49a30", "#7d559c", "#4aa7a1", "#b85c3d", "#7d913b", "#657286"];
const caja = "min-w-0 rounded-2xl border border-emerald-900/10 bg-white p-4 sm:p-5";
type Serie = { nombre: string; color: string; valores: number[] };
type Segmento = { id: string; nombre: string; valor: number; color: string };

function mesCorto(mes: string) {
  return new Intl.DateTimeFormat("es-PE", { month: "short", year: "2-digit", timeZone: "UTC" }).format(new Date(mes + "-01T00:00:00Z"));
}
function abreviar(valor: number) {
  return new Intl.NumberFormat("es-PE", { notation: "compact", maximumFractionDigits: 2 }).format(valor / 100);
}
function eje(minReal: number, maxReal: number) {
  const objetivo = Math.max(1, (maxReal - minReal) / 4);
  const potencia = 10 ** Math.floor(Math.log10(objetivo));
  const paso = ([1, 2, 2.5, 5, 10].find(n => n * potencia >= objetivo) ?? 10) * potencia;
  const min = Math.floor(minReal / paso) * paso;
  const max = maxReal === 0 && minReal === 0 ? 100 : Math.ceil(maxReal / paso) * paso;
  const ticks = maxReal === 0 && minReal === 0 ? [0, 25, 50, 75, 100] :
    Array.from({ length: Math.round((max - min) / paso) + 1 }, (_, i) => min + i * paso);
  return { min, max, ticks };
}
export function Panel({ titulo, subtitulo, children, ancho = false }: { titulo: string; subtitulo: string; children: ReactNode; ancho?: boolean }) {
  return <section className={caja + (ancho ? " xl:col-span-2" : "")}>
    <h4 className="text-base font-semibold">{titulo}</h4>
    <p className="mb-4 mt-1 text-xs leading-relaxed text-slate-600">{subtitulo}</p>
    {children}
  </section>;
}
export function Vacio({ children }: { children: ReactNode }) {
  return <p className="rounded-xl border border-dashed border-emerald-900/15 bg-emerald-50/40 px-4 py-8 text-center text-sm text-slate-600">{children}</p>;
}
function Leyenda({ series }: { series: Pick<Serie, "nombre" | "color">[] }) {
  return <ul className="flex flex-wrap gap-x-4 gap-y-2 text-xs text-slate-700">
    {series.map(s => <li key={s.nombre} className="flex items-center gap-1.5"><span aria-hidden="true" className="size-3 shrink-0 rounded-sm" style={{ backgroundColor: s.color }}/>{s.nombre}</li>)}
  </ul>;
}
function TablaDatos({ meses, series, moneda }: { meses: string[]; series: Serie[]; moneda: Moneda }) {
  return <details className="mt-3 border-t border-emerald-900/10 pt-2">
    <summary className="cursor-pointer text-xs font-semibold text-emerald-800">Ver valores exactos</summary>
    <div className="mt-2 overflow-x-auto">
      <table className="w-full text-xs tabular-nums">
        <thead><tr className="border-b border-slate-200 text-slate-600"><th scope="col" className="p-2 text-left">Mes</th>{series.map(s => <th scope="col" key={s.nombre} className="p-2 text-right">{s.nombre}</th>)}</tr></thead>
        <tbody>{meses.map((mes, i) => <tr key={mes} className="border-b border-slate-100"><th scope="row" className="p-2 whitespace-nowrap text-left font-medium">{mesCorto(mes)}</th>{series.map(s => <td key={s.nombre} className="p-2 text-right whitespace-nowrap">{dinero(s.valores[i], moneda)}</td>)}</tr>)}</tbody>
      </table>
    </div>
  </details>;
}

/** Gráficos nativos: se renderizan en el servidor, sin librerías de visualización ni peticiones extra. */
export function GraficoTemporal({ titulo, meses, series, moneda, tipo, apilado = false }:
  { titulo: string; meses: string[]; series: Serie[]; moneda: Moneda; tipo: "barras" | "linea"; apilado?: boolean }) {
  const w = Math.max(560, meses.length * 70 + 80), h = 248, izquierda = 67, derecha = 14, arriba = 15, abajo = 40;
  const ancho = w - izquierda - derecha, alto = h - arriba - abajo;
  const valores = series.flatMap(s => s.valores);
  const maxReal = apilado ? Math.max(0, ...meses.map((_, i) => series.reduce((s, serie) => s + serie.valores[i], 0))) : Math.max(0, ...valores);
  const minReal = Math.min(0, ...valores);
  const { min, max, ticks } = eje(minReal, maxReal);
  const y = (valor: number) => arriba + (max - valor) / (max - min) * alto;
  const paso = ancho / meses.length;
  const x = (i: number) => izquierda + paso * (i + 0.5);
  const barra = Math.min(30, paso * 0.72 / (apilado ? 1 : series.length));
  return <>
    <Leyenda series={series}/>
    <div className="mt-3 overflow-x-auto">
      <svg viewBox={`0 0 ${w} ${h}`} className="block w-full" style={{ minWidth: Math.max(380, meses.length * 50) }} role="img" aria-label={titulo + " en " + moneda + ". Valores exactos disponibles debajo."}>
        {ticks.map(v => <g key={v}>
          <line x1={izquierda} x2={w - derecha} y1={y(v)} y2={y(v)} stroke={v === 0 ? "#a4b8b0" : "#e5ede8"} strokeDasharray={v === 0 ? undefined : "4 4"}/>
          <text x={izquierda - 8} y={y(v) + 4} textAnchor="end" fill="#52635d" fontSize="13">{abreviar(v)}</text>
        </g>)}
        {tipo === "barras" ? meses.map((mes, i) => {
          let acumulado = 0;
          return <g key={mes}>{series.map((s, j) => {
            const v = s.valores[i], base = apilado ? acumulado : 0;
            acumulado += v;
            const xx = apilado ? x(i) - barra / 2 : x(i) + (j - series.length / 2) * barra + 1;
            return <rect key={s.nombre} x={xx} y={Math.min(y(base), y(base + v))} width={Math.max(1, barra - 2)} height={Math.abs(y(base) - y(base + v))} rx="2" fill={s.color}>
              <title>{`${mesCorto(mes)} · ${s.nombre}: ${dinero(v, moneda)}`}</title>
            </rect>;
          })}</g>;
        }) : series.map(s => <g key={s.nombre}>
          <polyline points={s.valores.map((v, i) => `${x(i)},${y(v)}`).join(" ")} fill="none" stroke={s.color} strokeWidth="3" strokeLinejoin="round" strokeLinecap="round"/>
          {s.valores.map((v, i) => <circle key={meses[i]} cx={x(i)} cy={y(v)} r="4.5" fill={s.color} stroke="white" strokeWidth="1.5"><title>{`${mesCorto(meses[i])}: ${dinero(v, moneda)}`}</title></circle>)}
        </g>)}
        {meses.map((mes, i) => <text key={mes} x={x(i)} y={h - 15} textAnchor="middle" fontSize="13" fill="#52635d">{mesCorto(mes)}</text>)}
      </svg>
    </div>
    <TablaDatos meses={meses} series={series} moneda={moneda}/>
  </>;
}

export function Anillo({ segmentos, moneda, etiqueta }: { segmentos: Segmento[]; moneda: Moneda; etiqueta: string }) {
  const total = segmentos.reduce((s, p) => s + p.valor, 0);
  if (total <= 0) return <Vacio>No hay importes positivos para representar.</Vacio>;
  const positivos = segmentos.filter(s => s.valor > 0);
  const partes = positivos.map((s, i) => {
    const desde = positivos.slice(0, i).reduce((suma, anterior) => suma + anterior.valor, 0) / total * 100;
    return `${s.color} ${desde}% ${i === positivos.length - 1 ? 100 : desde + s.valor / total * 100}%`;
  });
  return <div className="grid items-center gap-5 sm:grid-cols-[minmax(0,170px)_minmax(0,1fr)]">
    <div className="relative mx-auto aspect-square w-full max-w-[170px] rounded-full" role="img" aria-label={etiqueta + ": " + dinero(total, moneda)} style={{ background: `conic-gradient(${partes.join(",")})` }}>
      <div className="absolute inset-[16%] flex flex-col items-center justify-center rounded-full bg-white px-2 text-center">
        <p className="text-[10px] font-medium text-slate-600">{etiqueta}</p>
        <p className="max-w-full break-all text-sm font-bold tabular-nums">{dinero(total, moneda)}</p>
      </div>
    </div>
    <ul className="min-w-0 space-y-2 text-xs">
      {segmentos.map(s => <li key={s.id} className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2 last:border-0">
        <span className="flex min-w-0 items-start gap-2"><span aria-hidden="true" className="mt-0.5 size-3 shrink-0 rounded-sm" style={{ background: s.color }}/><span className="break-words">{s.nombre}</span></span>
        <span className="shrink-0 text-right font-medium tabular-nums">{dinero(s.valor, moneda)}<span className="block font-normal text-slate-600">{(s.valor / total * 100).toFixed(1)}%</span></span>
      </li>)}
    </ul>
  </div>;
}

type Props = {
  cuentas: Cuenta[]; movimientos: Movimiento[]; categorias: Categoria[];
  moneda: Moneda; corte: string; incluirArchivada: boolean; vista: Extract<VistaResumen, "general" | "prestamos">;
  deudas?: Deuda[]; abonos?: AbonoDeuda[]; deudasDisponibles?: boolean;
  prestamosDisponibles: boolean; prestamos: Prestamo[]; cuotas: Cuota[]; pagos: Pago[]; aplicaciones: Aplicacion[];
};

export function ResumenGraficos({ cuentas, movimientos, categorias, moneda, corte, incluirArchivada, prestamosDisponibles, prestamos, cuotas, pagos, aplicaciones, vista, deudas=[], abonos=[], deudasDisponibles=false }: Props) {
  const tendencia = vista === "general" ? tendenciaPatrimonio(cuentas, movimientos, categorias, moneda, corte, incluirArchivada, prestamos, pagos, 6, deudas, abonos) : [];
  const liquidez = distribucionLiquidez(cuentas, movimientos, moneda, corte, incluirArchivada);
  const prest = vista === "prestamos" && prestamosDisponibles ? graficosPrestamos(cuentas, prestamos, cuotas, pagos, aplicaciones, moneda, corte) : null;
  const meses = tendencia.map(m => m.mes);
  const tieneLiquidas = cuentas.some(c => c.currency === moneda && c.account_type !== "credit_card");
  const proyeccion = prest?.meses ?? [];
  const hayProyeccion = proyeccion.some(m => m.capital + m.interes > 0);
  // Los colores son únicos hasta ocho cuentas; el exceso se agrega para mantener legibilidad.
  const principales = liquidez.positivos.slice(0, 7);
  const otras = liquidez.positivos.slice(7);
  const sectores = principales.map((s, i) => ({ ...s, color: paleta[i] }));
  if (otras.length === 1) sectores.push({ ...otras[0], color: paleta[7] });
  if (otras.length > 1) sectores.push({ id: "otras", nombre: `Otras cuentas (${otras.length})`, valor: otras.reduce((s, c) => s + c.valor, 0), color: paleta[7] });

  const rendimiento = vista === "prestamos" && prestamosDisponibles ? interesPrestamosPorMes(cuentas, prestamos, pagos, moneda, corte) : null;
  return <div className="space-y-3">
    {prest && rendimiento && <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      {[["Capital pendiente",dinero(prest.pendiente+prest.vencido,moneda)],["Intereses cobrados del mes",dinero(rendimiento.interesMes,moneda)],["Intereses cobrados acumulados",dinero(rendimiento.interes,moneda)],["Retorno acumulado sobre capital",rendimiento.tasa===null?"—":rendimiento.tasa.toFixed(1)+"%"]].map(([titulo,valor])=><div key={titulo} className={caja}><p className="text-xs font-medium text-slate-600">{titulo}</p><p className="mt-2 break-words text-xl font-bold">{valor}</p></div>)}
      <p className="col-span-full text-xs text-slate-600">Cobros por cuenta de origen del préstamo. Retorno acumulado = intereses cobrados / capital originalmente prestado; no es una tasa anual ni considera costos.</p>
    </div>}
    <h4 className="text-lg font-bold">{vista==="general"?"Análisis financiero":"Seguimiento de cobros"}</h4>
    <div className="grid gap-4 xl:grid-cols-2">
      {vista==="general"&&<>
      <Panel titulo="Ingresos vs. gastos mensuales" subtitulo="Últimos seis meses hasta el periodo elegido. Incluye registros históricos; excluye transferencias, ajustes y capital de préstamos.">
        {tendencia.some(t => t.ingresos || t.gastos) ? <GraficoTemporal titulo="Ingresos frente a gastos" meses={meses} moneda={moneda} tipo="barras" series={[
          { nombre: "Ingresos", color: VERDE, valores: tendencia.map(t => t.ingresos) }, { nombre: "Gastos", color: ROJO, valores: tendencia.map(t => t.gastos) },
        ]}/> : <Vacio>No hay ingresos ni gastos registrados en estos seis meses.</Vacio>}
      </Panel>
      <Panel titulo="Evolución del saldo disponible" subtitulo="Saldo de efectivo al cierre de cada mes (al día del corte en el último). No incluye crédito ni movimientos sin impacto en saldo.">
        {tieneLiquidas ? <GraficoTemporal titulo="Evolución del saldo disponible" meses={meses} moneda={moneda} tipo="linea" series={[{ nombre: "Saldo", color: VERDE, valores: tendencia.map(t => t.saldo) }]}/> : <Vacio>Las tarjetas de crédito no forman parte del efectivo disponible.</Vacio>}
      </Panel>
      <Panel titulo="Distribución del dinero por cuenta" subtitulo="Saldo positivo de cuentas de dinero al corte; las tarjetas no se incluyen.">
        {liquidez.totalPositivo > 0 ? <Anillo segmentos={sectores} moneda={moneda} etiqueta="Saldo positivo"/> : <Vacio>No hay cuentas con saldo positivo al corte.</Vacio>}
        {otras.length > 1 && <details className="mt-3 text-xs"><summary className="cursor-pointer font-semibold text-emerald-800">Ver otras cuentas</summary><ul className="mt-2 space-y-1">{otras.map(s => <li key={s.id} className="flex justify-between gap-2"><span className="break-all">{s.nombre}</span><span className="tabular-nums">{dinero(s.valor, moneda)}</span></li>)}</ul></details>}
        {liquidez.negativos.length > 0 && <div className="mt-3 rounded-xl bg-red-50 p-3 text-xs text-red-900"><p className="font-semibold">Saldos negativos (fuera del gráfico)</p><ul className="mt-2 space-y-1">{liquidez.negativos.map(s => <li key={s.id} className="flex justify-between gap-2"><span className="break-all">{s.nombre}</span><span>{dinero(s.valor, moneda)}</span></li>)}</ul><p className="mt-2 border-t border-red-200 pt-2 font-semibold">Saldo neto: {dinero(liquidez.saldoNeto, moneda)}</p></div>}
      </Panel>
      <Panel titulo="Evolución del patrimonio registrado" subtitulo="Saldo de dinero menos deuda de tarjetas, más saldo a favor, capital pendiente de préstamos y deudas por cobrar menos deudas por pagar; no incluye intereses futuros ni metas de seguimiento.">
        <GraficoTemporal titulo="Patrimonio" meses={meses} moneda={moneda} tipo="linea" series={[{nombre:"Patrimonio",color:VERDE,valores:tendencia.map(t=>t.patrimonio)}]}/>
        {!deudasDisponibles&&<p className="mt-2 text-xs text-slate-600">Deudas pendientes no disponibles; el patrimonio no incluye ese balance.</p>}
        {!prestamosDisponibles&&<p className="mt-2 text-xs text-slate-600">Préstamos otorgados no disponibles; el patrimonio no incluye ese capital.</p>}
      </Panel>
      </>}
      {prest && <Panel titulo="Capital de préstamos otorgados" subtitulo="Capital recuperado, pendiente no vencido y vencido al corte. No incluye interés ni préstamos anulados.">
        {prest.totalCapital > 0 ? <Anillo moneda={moneda} etiqueta="Capital prestado" segmentos={[
          { id: "recuperado", nombre: "Recuperado", valor: prest.recuperado, color: VERDE },
          { id: "pendiente", nombre: "Pendiente", valor: prest.pendiente, color: AMBAR },
          { id: "vencido", nombre: "Vencido", valor: prest.vencido, color: ROJO },
        ]}/> : <Vacio>No hay préstamos otorgados para esta selección al corte.</Vacio>}
      </Panel>}
      {rendimiento && <Panel titulo="Intereses cobrados por mes" subtitulo="Cobros registrados, incluidos históricos; no incluye recuperación de capital ni intereses aún por cobrar.">
        {rendimiento.meses.some(m=>m.interes>0)?<GraficoTemporal titulo="Intereses cobrados" meses={rendimiento.meses.map(m=>m.mes)} moneda={moneda} tipo="barras" series={[{nombre:"Intereses",color:VERDE,valores:rendimiento.meses.map(m=>m.interes)}]}/>:<Vacio>No hay intereses cobrados en estos seis meses.</Vacio>}
      </Panel>}
      {prest && <Panel titulo="Proyección de cobros de préstamos" subtitulo="Cuotas aún pendientes del mes del corte y de los seis meses siguientes, según el cronograma registrado actualmente. No son ingresos confirmados." ancho>
        {hayProyeccion ? <GraficoTemporal titulo="Cobros proyectados" meses={proyeccion.map(m => m.mes)} moneda={moneda} tipo="barras" apilado series={[
          { nombre: "Capital por cobrar", color: VERDE, valores: proyeccion.map(m => m.capital) },
          { nombre: "Interés por cobrar", color: MENTA, valores: proyeccion.map(m => m.interes) },
        ]}/> : <Vacio>No hay cuotas no vencidas pendientes en el horizonte mostrado.</Vacio>}
        <div className="mt-3 grid gap-2 sm:grid-cols-2 text-xs">
          <div className="rounded-xl bg-amber-50 p-3 text-amber-900"><p className="font-semibold">Vencido al corte · {dinero(prest.vencido + prest.vencidoInteres, moneda)}</p><p className="mt-1">Capital {dinero(prest.vencido, moneda)} · Interés {dinero(prest.vencidoInteres, moneda)}</p></div>
          <div className="rounded-xl bg-slate-50 p-3"><p className="font-semibold">Posterior al horizonte · {dinero(prest.posteriorCapital + prest.posteriorInteres, moneda)}</p><p className="mt-1">Capital {dinero(prest.posteriorCapital, moneda)} · Interés {dinero(prest.posteriorInteres, moneda)}</p></div>
        </div>
      </Panel>}
      {vista==="prestamos"&&!prest && <Panel titulo="Gráficos de préstamos" subtitulo="Capital pendiente y proyección de cobros."><Vacio>Aplica la migración de préstamos otorgados para habilitar estos gráficos.</Vacio></Panel>}
    </div>
  </div>;
}
