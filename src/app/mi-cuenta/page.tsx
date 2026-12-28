import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { cargarDatosFinanzas } from "./datos-finanzas";
import {
  archivadaAlCorte, calcularSaldos, dinero, hoyEnLima,
  periodoResumen, rolesCuenta, resumenMensual, seleccionResumen,
} from "./finanzas";
import { cargarPlan } from "./gestion-datos";
import { alertasPlan } from "./gestion-modelo";
import { detalleTarjeta } from "./tarjetas-modelo";
import { EstadoFacturacion } from "./estado-facturacion";
import { EstadoCredito } from "./estado-credito";
import { capitalPorCobrar, resumenPrestamo, sumarDias } from "./prestamos-modelo";
import { FiltrosResumen } from "./filtros-resumen";
import { ResumenGraficos } from "./resumen-graficos";
import { monedaResumen } from "./resumen-graficos-modelo";
import { validarVistaResumen, urlResumen, vistasResumen } from "./resumen-analisis-modelo";
import { AnalisisDeudas } from "./resumen-deudas";
import { totalesDeudas } from "./deudas-modelo";
import { AnalisisFlujos, AnalisisAhorro, AnalisisTarjetas } from "./resumen-especializado";
import { LayoutDashboard, ArrowDownLeft, ArrowUpRight, PiggyBank, CreditCard, HandCoins, ReceiptText } from "lucide-react";

const pestanas = [
  { nombre: "General", icono: LayoutDashboard }, { nombre: "Ingresos", icono: ArrowDownLeft },
  { nombre: "Gastos", icono: ArrowUpRight }, { nombre: "Ahorro", icono: PiggyBank },
  { nombre: "Tarjetas", icono: CreditCard }, { nombre: "Préstamos", icono: HandCoins }, { nombre: "Deudas", icono: ReceiptText },
];

type Parametros = Promise<{ cuenta?: string | string[]; mes?: string | string[]; moneda?: string | string[]; vista?: string | string[] }>;

async function ResumenFinanciero({ searchParams }: { searchParams: Parametros }) {
  await connection();
  const hoy = hoyEnLima();
  const params = await searchParams;
  const { cuentas, movimientos, categorias, planificacionDisponible, tarjetasAvanzadasDisponibles, comprasCuotas, estadosTarjeta, deudas, abonosDeuda, deudasDisponibles, prestamos, pagosPrestamo, cuotasPrestamo, aplicacionesPrestamo, prestamosDisponibles } = await cargarDatosFinanzas();
  const plan = planificacionDisponible ? await cargarPlan() : null;
  const vista = validarVistaResumen(params.vista);
  const { mes, corte, esActual } = periodoResumen(params.mes, hoy);
  // Solo se seleccionan cuentas que Supabase ya autorizó para este usuario.
  const { seleccion, grupos: gruposCuenta } = seleccionResumen(cuentas, params.cuenta);
  const moneda = monedaResumen(params.moneda, gruposCuenta.flatMap(g => g.cuentas));
  const grupos = gruposCuenta.map(g => ({
    ...g, cuentas: g.cuentas.filter(c => moneda === "todas" || c.currency === moneda),
  })).filter(g => g.cuentas.length > 0);
  const avisos = plan ? alertasPlan(plan, grupos.flatMap(g=>g.cuentas).filter(c=>!c.archived_at), movimientos, hoy) : [];
  const periodo = new Intl.DateTimeFormat("es-PE", {
    month: "long", year: "numeric", timeZone: "UTC",
  }).format(new Date(corte + "T00:00:00Z"));

  if (cuentas.length === 0) {
    return (
      <section className="rounded-2xl border border-emerald-900/10 bg-white p-6">
        <h2 className="text-lg font-semibold">Aún no tienes cuentas</h2>
        <p className="mt-2 text-sm text-slate-600">Crea una cuenta y registra movimientos para ver tu resumen financiero.</p>
        <Link href="/mi-cuenta/cuentas" className="mt-4 inline-flex rounded-xl bg-emerald-800 px-4 py-3 font-semibold text-white">Crear cuenta</Link>
      </section>
    );
  }

  return (
    <div className="space-y-6">
      <FiltrosResumen key={`${seleccion}-${mes}-${moneda}-${vista}`} cuentas={cuentas.map(c => ({
        id: c.id, name: c.name, currency: c.currency, access_role: c.access_role, is_shared: c.is_shared, archived_at: c.archived_at,
      }))} seleccion={seleccion} mes={mes} hoy={hoy} moneda={moneda} vista={vista}/>
      <p className="text-sm text-slate-600">Periodo: <span className="capitalize">{periodo}</span> · hasta el {corte.split("-").reverse().join("/")}</p>
      <nav aria-label="Análisis del resumen" className="grid grid-cols-3 gap-1.5 rounded-2xl border border-emerald-900/10 bg-white p-2 sm:grid-cols-4 xl:grid-cols-7">
        {vistasResumen.map((v,i)=>{const {nombre,icono:Icono}=pestanas[i];return <Link key={v} href={urlResumen(seleccion,mes,moneda,v)} prefetch={false} scroll={false} aria-current={vista===v?"page":undefined}
          className={`flex min-h-11 items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-xs font-semibold sm:text-sm ${vista===v?"bg-emerald-800 text-white":"text-slate-700 hover:bg-emerald-50"}`}><Icono aria-hidden="true" className="size-4 shrink-0"/>{nombre}</Link>;})}
      </nav>
      {vista==="general"&&avisos.length>0&&<section className="rounded-2xl border border-amber-200 bg-amber-50 p-4"><h2 className="font-semibold">Avisos actuales ({avisos.length})</h2><ul className="mt-2 list-disc pl-5 text-sm">{avisos.slice(0,5).map((a,i)=><li key={i}>{a.texto}{a.fecha?" · "+a.fecha:""}</li>)}</ul><Link href="/mi-cuenta/gestion" className="mt-2 inline-block text-sm font-semibold underline">Ver gestión</Link></section>}
      {(vista==="general"||vista==="prestamos")&&prestamosDisponibles&&prestamos.some(l=>!l.cancelled&&grupos.some(g=>g.cuentas.some(c=>c.id===l.source_id))&&(()=>{const r=resumenPrestamo(l,cuotasPrestamo,pagosPrestamo,aplicacionesPrestamo,hoy);return r.proxima&&r.proxima<=sumarDias(hoy,7);})())&&<section className="rounded-2xl border border-amber-200 bg-amber-50 p-4"><h2 className="font-semibold">Préstamos: cobros próximos o vencidos</h2><Link href="/mi-cuenta/prestamos" className="text-sm font-semibold underline">Revisar cronogramas</Link></section>}
      {grupos.map(g => {
        const c = g.cuenta;
        const archivada = c ? archivadaAlCorte(c, corte) : false;
        const tarjeta = c?.account_type === "credit_card";
        const saldoCuenta = c ? calcularSaldos([c], movimientos, corte)[c.id] : 0;
        return (
          <section key={c?.id ?? g.nombre} className="space-y-5">
            <header className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-bold">{g.nombre}</h2>
              {c && <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-semibold text-emerald-900">{rolesCuenta[c.access_role]}</span>}
              {archivada && <span className="rounded-full bg-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-800">Archivada</span>}
              {c && c.opened_on > corte && <span className="rounded-full bg-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-800">Aún no abierta en este periodo</span>}
            </header>
            {g.compartida && <p className="text-sm text-slate-600">El saldo corresponde a {c ? "la cuenta completa" : "las cuentas completas"}, no exclusivamente a tu participación personal.</p>}
            {resumenMensual(g.cuentas, movimientos, categorias, corte, Boolean(c)).map(r => {
              const tituloSaldo = tarjeta
                ? (saldoCuenta > 0 ? "Saldo a favor" : "Deuda") + (esActual ? " actual" : " al cierre")
                : archivada ? "Saldo registrado" : esActual ? "Saldo disponible" : "Saldo al cierre";
              const saldoDeudas=totalesDeudas(g.cuentas.filter(a=>a.currency===r.moneda).map(a=>a.id),deudas,abonosDeuda,corte);
              const comunes = {cuentas:g.cuentas,movimientos,categorias,moneda:r.moneda,corte,incluirArchivada:Boolean(c),plan};
              const indicadores = [
                { titulo: tituloSaldo, valor: tarjeta ? Math.abs(saldoCuenta) : r.saldoDisponible },
                { titulo: "Ingresos del mes", valor: r.ingresos },
                { titulo: "Gastos del mes", valor: r.gastos },
                { titulo: "Balance del mes", valor: r.balance },
              ];
              return (
                <section key={r.moneda} aria-label={`Resumen en ${r.moneda}`} className="space-y-4">
                  <h3 className="text-lg font-bold">{r.moneda}</h3>
                  {vista==="general"&&<>
                  <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
                    {indicadores.map(({ titulo, valor }, index) => (
                      <div key={titulo} className={`min-w-0 rounded-2xl border border-emerald-900/10 p-4 ${index === 0 ? "bg-[#063d2e] text-white" : "bg-white"}`}>
                        <h4 className="text-sm font-semibold">{titulo}</h4>
                        <p className={`mt-2 break-words text-lg font-bold tabular-nums sm:text-2xl ${index !== 0 && (index === 2 || valor < 0) ? "text-red-800" : ""}`}>{dinero(valor, r.moneda)}</p>
                      </div>
                    ))}
                  </div>
                  {r.tieneHistoricos && (
                    <p className="text-xs text-slate-600">Los ingresos, gastos y el balance del mes incluyen registros históricos sin impacto en el saldo de la cuenta.</p>
                  )}
                  {c && tarjeta && c.opened_on <= corte && (
                    <>
                      <EstadoCredito limite={c.credit_limit_cents} saldo={saldoCuenta} moneda={c.currency} historico={!esActual}/>
                      {tarjetasAvanzadasDisponibles && <EstadoFacturacion detalle={detalleTarjeta(c,movimientos,comprasCuotas,estadosTarjeta,corte)} moneda={c.currency} cuentaId={c.id} corte={corte}/>}
                    </>
                  )}
                  {!c && (
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="rounded-2xl border border-emerald-900/10 bg-white p-4">
                        <h4 className="text-sm font-semibold">Deuda de tarjetas de crédito</h4>
                        <p className="mt-2 text-xl font-bold tabular-nums text-red-800">{dinero(r.deuda, r.moneda)}</p>
                      </div>
                      <div className="rounded-2xl border border-emerald-900/10 bg-white p-4">
                        <h4 className="text-sm font-semibold">Saldo a favor en tarjetas</h4>
                        <p className="mt-2 text-xl font-bold tabular-nums">{dinero(r.saldoFavor, r.moneda)}</p>
                      </div>
                    </div>
                  )}
                  {prestamosDisponibles && !tarjeta && <Link href="/mi-cuenta/prestamos" className="block rounded-2xl border border-emerald-900/10 bg-white p-4"><h4 className="text-sm font-semibold">Capital de préstamos por cobrar</h4><p className="mt-2 text-xl font-bold tabular-nums">{dinero(capitalPorCobrar(g.cuentas.filter(a=>a.currency===r.moneda).map(a=>a.id),prestamos,pagosPrestamo,corte),r.moneda)}</p><p className="mt-1 text-xs text-emerald-800 underline">Ver préstamos otorgados</p></Link>}
                  {deudasDisponibles&&<Link href={urlResumen(seleccion,mes,moneda,"deudas")} className="block rounded-2xl border border-emerald-900/10 bg-white p-4"><h4 className="text-sm font-semibold">Deudas pendientes</h4><div className="grid grid-cols-2 gap-4 mt-2"><div><p className="text-xs">Por cobrar</p><p className="text-xl font-bold text-emerald-800">{dinero(saldoDeudas.cobrar,r.moneda)}</p></div><div><p className="text-xs">Por pagar</p><p className="text-xl font-bold text-red-800">{dinero(saldoDeudas.pagar,r.moneda)}</p></div></div><p className="mt-2 text-xs text-emerald-800 underline">Ver análisis de deudas</p></Link>}
                  </>}
                  {(vista==="general"||vista==="prestamos")&&<ResumenGraficos cuentas={g.cuentas} movimientos={movimientos} categorias={categorias} moneda={r.moneda}
                    corte={corte} incluirArchivada={Boolean(c)} prestamosDisponibles={prestamosDisponibles}
                    prestamos={prestamos} cuotas={cuotasPrestamo} pagos={pagosPrestamo} aplicaciones={aplicacionesPrestamo} vista={vista} deudas={deudas} abonos={abonosDeuda} deudasDisponibles={deudasDisponibles}/>}
                  {(vista==="ingresos"||vista==="gastos")&&<AnalisisFlujos {...comunes} tipo={vista==="ingresos"?"income":"expense"}/>}
                  {vista==="ahorro"&&<AnalisisAhorro {...comunes} prestamos={prestamos} pagos={pagosPrestamo} deudas={deudas} abonos={abonosDeuda}/>}
                  {vista==="deudas"&&<AnalisisDeudas cuentas={g.cuentas} moneda={r.moneda} corte={corte} deudas={deudas} pagos={abonosDeuda} disponible={deudasDisponibles}/>}
                  {vista==="tarjetas"&&<AnalisisTarjetas {...comunes} compras={comprasCuotas} estados={estadosTarjeta} tarjetasAvanzadasDisponibles={tarjetasAvanzadasDisponibles} esActual={esActual}/>}
                </section>
              );
            })}
          </section>
        );
      })}
    </div>
  );
}

export default function ResumenPage({ searchParams }: { searchParams: Parametros }) {
  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold tracking-tight">Resumen</h1>
        <Link href="/mi-cuenta/cuentas" className="inline-flex min-h-11 items-center rounded-xl border border-emerald-900/20 bg-white px-4 font-medium text-emerald-900 hover:bg-emerald-50">
          Ir a cuentas
        </Link>
      </header>
      <Suspense fallback={<p role="status">Cargando resumen…</p>}>
        <ResumenFinanciero searchParams={searchParams}/>
      </Suspense>
    </div>
  );
}
