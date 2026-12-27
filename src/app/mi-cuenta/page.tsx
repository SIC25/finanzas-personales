import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { cargarDatosFinanzas } from "./datos-finanzas";
import {
  archivadaAlCorte, calcularSaldos, dinero, hoyEnLima,
  periodoResumen, rolesCuenta, resumenMensual, seleccionResumen,
} from "./finanzas";
import { EstadoCredito } from "./estado-credito";
import { FiltrosResumen } from "./filtros-resumen";

type Parametros = Promise<{ cuenta?: string | string[]; mes?: string | string[] }>;

async function ResumenFinanciero({ searchParams }: { searchParams: Parametros }) {
  await connection();
  const hoy = hoyEnLima();
  const params = await searchParams;
  const { cuentas, movimientos, categorias } = await cargarDatosFinanzas();
  const { mes, corte, esActual } = periodoResumen(params.mes, hoy);
  // Solo se seleccionan cuentas que Supabase ya autorizó para este usuario.
  const { seleccion, grupos } = seleccionResumen(cuentas, params.cuenta);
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
      <FiltrosResumen key={`${seleccion}-${mes}`} cuentas={cuentas.map(c => ({
        id: c.id, name: c.name, currency: c.currency, access_role: c.access_role, is_shared: c.is_shared, archived_at: c.archived_at,
      }))} seleccion={seleccion} mes={mes} hoy={hoy}/>
      <p className="text-sm text-slate-600">Periodo: <span className="capitalize">{periodo}</span> · hasta el {corte.split("-").reverse().join("/")}</p>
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
              const indicadores = [
                { titulo: tituloSaldo, valor: tarjeta ? Math.abs(saldoCuenta) : r.saldoDisponible },
                { titulo: "Ingresos del mes", valor: r.ingresos },
                { titulo: "Gastos del mes", valor: r.gastos },
                { titulo: "Balance del mes", valor: r.balance },
              ];
              return (
                <section key={r.moneda} aria-label={`Resumen en ${r.moneda}`} className="space-y-4">
                  <h3 className="text-lg font-bold">{r.moneda}</h3>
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
                    <EstadoCredito limite={c.credit_limit_cents} saldo={saldoCuenta} moneda={c.currency} historico={!esActual}/>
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
                  <section className="rounded-2xl border border-emerald-900/10 bg-white p-5 sm:p-6">
                    <h4 className="text-lg font-semibold">Gastos por categoría</h4>
                    {r.categorias.length === 0 ? (
                      <p className="mt-4 text-sm text-slate-600">No hay gastos registrados durante este periodo en {r.moneda}.</p>
                    ) : (
                      <ul className="mt-4 space-y-4">
                        {r.categorias.map(categoria => {
                          const porcentaje = categoria.importe / r.gastos * 100;
                          return (
                            <li key={categoria.id}>
                              <div className="flex flex-wrap justify-between gap-2 text-sm">
                                <span className="font-medium">{categoria.nombre}</span>
                                <span className="tabular-nums">{dinero(categoria.importe, r.moneda)} · {porcentaje.toFixed(1)}%</span>
                              </div>
                              <div aria-hidden="true" className="mt-2 h-2 overflow-hidden rounded-full bg-emerald-100">
                                <div className="h-full rounded-full bg-emerald-700" style={{ width: `${porcentaje}%` }}/>
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </section>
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
