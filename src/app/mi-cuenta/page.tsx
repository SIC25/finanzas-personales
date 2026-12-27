import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { cargarDatosFinanzas } from "./datos-finanzas";
import { dinero, hoyEnLima, resumenMensual } from "./finanzas";

async function ResumenFinanciero() {
  await connection();
  const hoy = hoyEnLima();
  const periodo = new Intl.DateTimeFormat("es-PE", {
    month: "long", year: "numeric", timeZone: "UTC",
  }).format(new Date(hoy + "T00:00:00Z"));
  const { cuentas, movimientos, categorias } = await cargarDatosFinanzas();
  const grupos = [
    { nombre: "Cuentas personales", cuentas: cuentas.filter(c => !c.is_shared) },
    { nombre: "Cuentas compartidas", cuentas: cuentas.filter(c => c.is_shared) },
  ].filter(g => g.cuentas.length > 0);

  if (grupos.length === 0) {
    return (
      <section className="rounded-2xl border border-emerald-900/10 bg-white p-6">
        <h2 className="text-lg font-semibold">Aún no tienes cuentas</h2>
        <p className="mt-2 text-sm text-slate-600">Crea una cuenta y registra movimientos para ver tu resumen financiero.</p>
        <Link href="/mi-cuenta/cuentas" className="mt-4 inline-flex rounded-xl bg-emerald-800 px-4 py-3 font-semibold text-white">Crear cuenta</Link>
      </section>
    );
  }

  return (
    <div className="space-y-8">
      <p className="text-sm capitalize text-slate-600">Periodo: {periodo} · hasta el {hoy.split("-").reverse().join("/")}</p>
      {grupos.map(g => (
        <section key={g.nombre} className="space-y-5">
          <h2 className="text-xl font-bold">{g.nombre}</h2>
          {g.nombre === "Cuentas compartidas" && <p className="text-sm text-slate-600">El saldo corresponde a las cuentas completas, no exclusivamente a tu participación personal.</p>}
          {resumenMensual(g.cuentas, movimientos, categorias, hoy).map(r => {
        const indicadores = [
          { titulo: "Saldo disponible", valor: r.saldoDisponible },
          { titulo: "Ingresos del mes", valor: r.ingresos },
          { titulo: "Gastos del mes", valor: r.gastos },
          { titulo: "Balance del mes", valor: r.balance },
        ];
        return (
          <section key={r.moneda} aria-label={`Resumen en ${r.moneda}`} className="space-y-4">
            <h2 className="text-xl font-bold">{r.moneda}</h2>
            <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
              {indicadores.map(({ titulo, valor }, index) => (
                <div key={titulo} className={`min-w-0 rounded-2xl border border-emerald-900/10 p-4 ${index === 0 ? "bg-[#063d2e] text-white" : "bg-white"}`}>
                  <h3 className="text-sm font-semibold">{titulo}</h3>
                  <p className="mt-2 break-words text-lg font-bold tabular-nums sm:text-2xl">{dinero(valor, r.moneda)}</p>
                </div>
              ))}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl border border-emerald-900/10 bg-white p-4">
                <h3 className="text-sm font-semibold">Deuda de tarjetas de crédito</h3>
                <p className="mt-2 text-xl font-bold tabular-nums text-red-800">{dinero(r.deuda, r.moneda)}</p>
              </div>
              <div className="rounded-2xl border border-emerald-900/10 bg-white p-4">
                <h3 className="text-sm font-semibold">Saldo a favor en tarjetas</h3>
                <p className="mt-2 text-xl font-bold tabular-nums">{dinero(r.saldoFavor, r.moneda)}</p>
              </div>
            </div>
            <section className="rounded-2xl border border-emerald-900/10 bg-white p-5 sm:p-6">
              <h3 className="text-lg font-semibold">Gastos por categoría</h3>
              {r.categorias.length === 0 ? (
                <p className="mt-4 text-sm text-slate-600">No hay gastos registrados este mes en {r.moneda}.</p>
              ) : (
                <ul className="mt-4 space-y-4">
                  {r.categorias.map(c => {
                    const porcentaje = c.importe / r.gastos * 100;
                    return (
                      <li key={c.id}>
                        <div className="flex flex-wrap justify-between gap-2 text-sm">
                          <span className="font-medium">{c.nombre}</span>
                          <span className="tabular-nums">{dinero(c.importe, r.moneda)} · {porcentaje.toFixed(1)}%</span>
                        </div>
                        <div aria-hidden="true" className="mt-2 h-2 overflow-hidden rounded-full bg-emerald-100">
                          <div className="h-full rounded-full bg-emerald-700" style={{ width: `${porcentaje}%` }} />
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
      ))}
    </div>
  );
}

export default function ResumenPage() {
  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold tracking-tight">Resumen</h1>
        <Link href="/mi-cuenta/cuentas" className="inline-flex min-h-11 items-center rounded-xl border border-emerald-900/20 bg-white px-4 font-medium text-emerald-900 hover:bg-emerald-50">
          Ir a cuentas
        </Link>
      </header>
      <Suspense fallback={<p role="status">Cargando resumen…</p>}>
        <ResumenFinanciero />
      </Suspense>
    </div>
  );
}
