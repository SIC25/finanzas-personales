import { dinero, estadoCredito, type Moneda } from "./finanzas";

export function EstadoCredito({ limite, saldo, moneda, historico = false }: {
  limite: number | null;
  saldo: number;
  moneda: Moneda;
  historico?: boolean;
}) {
  const estado = estadoCredito(limite, saldo);
  const excedido = (estado.exceso ?? 0) > 0;
  return (
    <section aria-label="Estado del crédito" className="space-y-3 rounded-2xl border border-emerald-900/15 bg-emerald-50/50 p-4">
      <div>
        <h4 className="text-sm font-semibold text-emerald-900">Crédito disponible{historico ? " (estimado)" : ""}</h4>
        <p className="mt-1 break-words text-2xl font-bold tabular-nums text-emerald-950">
          {estado.disponible === null ? "Sin límite registrado" : dinero(estado.disponible, moneda)}
        </p>
      </div>
      <dl className="grid grid-cols-2 gap-3 text-sm">
        <div><dt className="text-slate-600">Límite {historico ? "actual" : "de crédito"}</dt><dd className="break-words font-semibold tabular-nums">{limite === null ? "—" : dinero(limite, moneda)}</dd></div>
        <div><dt className="text-slate-600">Crédito utilizado</dt><dd className="break-words font-semibold tabular-nums">{dinero(estado.utilizado, moneda)}</dd></div>
      </dl>
      {estado.porcentaje !== null ? (
        <div>
          <p className="mb-1 text-xs font-medium text-slate-600">{estado.porcentaje.toFixed(1)}% utilizado</p>
          <div aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-emerald-100">
            <div className={`h-full rounded-full ${excedido ? "bg-red-700" : "bg-emerald-700"}`} style={{ width: `${Math.min(100, estado.porcentaje)}%` }}/>
          </div>
        </div>
      ) : <p className="text-xs text-slate-600">El propietario puede configurar el límite desde Cuentas.</p>}
      {excedido && <p className="text-sm font-semibold text-red-800">Exceso del límite: {dinero(estado.exceso!, moneda)}</p>}
      {estado.saldoFavor > 0 && <p className="text-sm font-semibold">Saldo a favor: {dinero(estado.saldoFavor, moneda)}</p>}
      {historico && limite !== null && <p className="text-xs text-slate-600">Calculado con el límite registrado actualmente y la deuda al cierre del periodo.</p>}
    </section>
  );
}
