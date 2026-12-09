import Link from "next/link";

const indicadores = ["Saldo actual", "Ingresos", "Gastos", "Balance del periodo"];

export default function ResumenPage() {
  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-3xl font-bold tracking-tight">Resumen</h1>

        <Link
          href="/mi-cuenta/cuentas"
          className="mt-3 inline-flex min-h-11 items-center rounded-xl border border-emerald-900/20 bg-white px-4 font-medium text-emerald-900 hover:bg-emerald-50"
        >
          Ir a cuentas
        </Link>
      </header>

      <section
        aria-label="Indicadores financieros"
        className="grid grid-cols-2 gap-3 xl:grid-cols-4"
      >
        {indicadores.map((indicador, index) => (
          <div
            key={indicador}
            className={`min-h-24 rounded-2xl border border-emerald-900/10 p-4 ${
              index === 0 ? "bg-[#063d2e] text-white" : "bg-white"
            }`}
          >
            <h2 className="text-sm font-semibold">{indicador}</h2>
            <span aria-hidden="true" className="mt-2 block text-2xl">—</span>
          </div>
        ))}
      </section>

      <section className="min-h-48 rounded-2xl border border-emerald-900/10 bg-white p-5 sm:p-6">
        <h2 className="text-lg font-semibold">Gastos por categoría</h2>
        <p className="mt-4 text-sm text-slate-600">
          Aquí verás los gastos de la cuenta seleccionada.
        </p>
      </section>
    </div>
  );
}