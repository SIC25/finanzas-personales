import { archivadaAlCorte, calcularSaldos, esMovimientoDeResultado, importeResultado, estadoCredito, periodoResumen, resumenMensual, type Cuenta, type Categoria, type Moneda, type Movimiento } from "./finanzas.ts";
import { desplazarMes, tendenciaResumen } from "./resumen-graficos-modelo.ts";
import { capitalPorCobrar, type Pago, type Prestamo } from "./prestamos-modelo.ts";
import { totalesDeudas, type Deuda, type AbonoDeuda } from "./deudas-modelo.ts";
import type { Recurrente } from "./gestion-modelo.ts";

export const vistasResumen = ["general", "ingresos", "gastos", "ahorro", "tarjetas", "prestamos", "deudas"] as const;
export type VistaResumen = typeof vistasResumen[number];
export function validarVistaResumen(valor: unknown): VistaResumen {
  return typeof valor === "string" && vistasResumen.some(v => v === valor) ? valor as VistaResumen : "general";
}
export function urlResumen(cuenta: string, mes: string, moneda: string, vista: VistaResumen) {
  return "/mi-cuenta?" + new URLSearchParams({ cuenta, mes, moneda, vista }).toString();
}
export type FilaAnalisis = { id: string; nombre: string; valor: number };

export function movimientosDelPeriodo(cuentas: Cuenta[], movimientos: Movimiento[], moneda: Moneda, corte: string) {
  const ids = new Set(cuentas.filter(c => c.currency === moneda).map(c => c.id));
  return movimientos.filter(m => ids.has(m.account_id) && esMovimientoDeResultado(m) &&
    m.occurred_on.startsWith(corte.slice(0, 7)) && m.occurred_on <= corte).map(m=>({...m,amount_cents:importeResultado(m)}));
}
function agrupar(movimientos: Movimiento[], clave: (m: Movimiento) => string, nombre: (m: Movimiento) => string): FilaAnalisis[] {
  const filas = new Map<string, FilaAnalisis>();
  for (const m of movimientos) {
    const id = clave(m), fila = filas.get(id);
    if (fila) fila.valor += m.amount_cents;
    else filas.set(id, { id, nombre: nombre(m), valor: m.amount_cents });
  }
  return [...filas.values()].sort((a, b) => b.valor - a.valor || a.nombre.localeCompare(b.nombre) || a.id.localeCompare(b.id));
}
function finMes(mes: string) {
  const d = new Date(mes + "-01T00:00:00Z"); d.setUTCMonth(d.getUTCMonth() + 1, 0);
  return d.toISOString().slice(0, 10);
}
export function corteAnteriorComparable(corte: string) {
  const mes = corte.slice(0, 7), anterior = desplazarMes(mes, -1), fin = finMes(anterior);
  // Mes cerrado: mes anterior completo. Corte parcial: mismos días, acotados al fin anterior.
  return corte === finMes(mes) ? fin : anterior + "-" + String(Math.min(Number(corte.slice(8)), Number(fin.slice(8)))).padStart(2, "0");
}
export function analizarFlujos(cuentas: Cuenta[], movimientos: Movimiento[], categorias: Categoria[], moneda: Moneda, corte: string, tipo: "income" | "expense", reglas: Recurrente[] = []) {
  const nombres = new Map(cuentas.map(c => [c.id, c.name]));
  const cats = new Map(categorias.map(c => [c.id, c]));
  const categoria = (m: Movimiento) => {
    const cat = cats.get(m.category_id);
    return cat ? cat.name + (cat.account_id ? " · " + (nombres.get(cat.account_id) ?? "Cuenta") : "") : "Sin categoría";
  };
  const delMes = movimientosDelPeriodo(cuentas, movimientos, moneda, corte).filter(m => m.movement_type === tipo);
  const corteAnterior = corteAnteriorComparable(corte);
  const delAnterior = movimientosDelPeriodo(cuentas, movimientos, moneda, corteAnterior).filter(m => m.movement_type === tipo);
  const porCategoria = agrupar(delMes, m => String(m.category_id), categoria);
  const porCuenta = agrupar(delMes, m => m.account_id, m => nombres.get(m.account_id) ?? "Cuenta");
  const previo = agrupar(delAnterior, m => String(m.category_id), categoria);
  const comparacion = [...new Set([...porCategoria.map(c => c.id), ...previo.map(c => c.id)])].map(id => {
    const actual = porCategoria.find(c => c.id === id), anterior = previo.find(c => c.id === id);
    return { id, nombre: actual?.nombre ?? anterior!.nombre, actual: actual?.valor ?? 0, anterior: anterior?.valor ?? 0 };
  }).sort((a, b) => Math.max(b.actual, b.anterior) - Math.max(a.actual, a.anterior) || a.nombre.localeCompare(b.nombre));
  const dias = Array.from({ length: Number(finMes(corte.slice(0, 7)).slice(8)) }, (_, i) => {
    const fecha = corte.slice(0, 7) + "-" + String(i + 1).padStart(2, "0");
    return { fecha, valor: fecha > corte ? null : delMes.filter(m => m.occurred_on === fecha).reduce((s, m) => s + m.amount_cents, 0) };
  });
  // La base actual no vincula una ocurrencia con su regla. No se presume que todo gasto sin coincidencia sea variable.
  const clave = (m: Pick<Movimiento, "account_id" | "category_id" | "movement_type" | "amount_cents" | "description">) =>
    JSON.stringify([m.account_id, m.category_id, m.movement_type, m.amount_cents, (m.description ?? "").trim()]);
  const coincidencias = new Set(reglas.map(clave));
  const recurrenteEstimado = delMes.filter(m => !m.debt_component && !m.debt_reserved_cents && coincidencias.has(clave(m))).reduce((s,m)=>s+m.amount_cents,0);
  const total = delMes.reduce((s,m)=>s+m.amount_cents,0);
  const totalAnterior = delAnterior.reduce((s,m)=>s+m.amount_cents,0);
  return { total, totalAnterior, corteAnterior, cantidad: delMes.length, porCategoria, porCuenta, comparacion, dias,
    historicos: delMes.filter(m => !m.affects_balance).reduce((s,m)=>s+m.amount_cents,0),
    top: [...delMes].sort((a,b)=>b.amount_cents-a.amount_cents||b.occurred_on.localeCompare(a.occurred_on)||a.id.localeCompare(b.id)).slice(0,5)
      .map(m => ({ ...m, cuenta: nombres.get(m.account_id) ?? "Cuenta", categoria: categoria(m) })),
    recurrenteEstimado, sinCoincidencia: total - recurrenteEstimado,
  };
}

export function tendenciaPatrimonio(cuentas: Cuenta[], movimientos: Movimiento[], categorias: Categoria[], moneda: Moneda, corte: string, incluirArchivada: boolean, prestamos: Prestamo[], pagos: Pago[], cantidad = 6, deudas:Deuda[]=[], abonos:AbonoDeuda[]=[]) {
  const seleccionadas = cuentas.filter(c => c.currency === moneda);
  const ids = seleccionadas.map(c => c.id);
  return tendenciaResumen(seleccionadas, movimientos, categorias, moneda, corte, incluirArchivada, cantidad).map(r => ({
    ...r, balance: r.ingresos - r.gastos, tasa: r.ingresos > 0 ? (r.ingresos - r.gastos) / r.ingresos * 100 : null,
    patrimonio: r.saldo - r.deuda + r.saldoFavor + capitalPorCobrar(ids, prestamos, pagos, r.corte)+totalesDeudas(ids,deudas,abonos,r.corte).neto,
  }));
}
export function tarjetaResumen(cuentas: Cuenta[], movimientos: Movimiento[], categorias: Categoria[], moneda: Moneda, corte: string, incluirArchivada: boolean) {
  const tarjetas = cuentas.filter(c=>c.currency===moneda && c.account_type==="credit_card");
  const vigentes = tarjetas.filter(c=>c.opened_on<=corte && (incluirArchivada||!archivadaAlCorte(c,corte)));
  const saldos = calcularSaldos(vigentes,movimientos,corte);
  return vigentes.map(c=>({
    cuenta:c, saldo:saldos[c.id], ...estadoCredito(c.credit_limit_cents,saldos[c.id]),
    gasto:resumenMensual([c],movimientos,categorias,corte,true)[0]?.gastos??0,
  }));
}
export function interesPrestamosPorMes(cuentas: Cuenta[], prestamos: Prestamo[], pagos: Pago[], moneda: Moneda, corte: string) {
  const ids = new Set(cuentas.filter(c=>c.currency===moneda).map(c=>c.id));
  const loans = prestamos.filter(l=>ids.has(l.source_id)&&!l.cancelled&&l.started_on<=corte);
  const loanIds = new Set(loans.map(l=>l.id));
  const ps = pagos.filter(p=>loanIds.has(p.loan_id)&&p.occurred_on<=corte);
  const capital = loans.reduce((s,l)=>s+l.principal_cents,0);
  const interes = ps.reduce((s,p)=>s+p.interest_cents,0);
  const meses = Array.from({length:6},(_,i)=>{
    const mes=desplazarMes(corte.slice(0,7),i-5), cierre=periodoResumen(mes,corte).corte;
    return {mes,interes:ps.filter(p=>p.occurred_on.startsWith(mes)&&p.occurred_on<=cierre).reduce((s,p)=>s+p.interest_cents,0)};
  });
  return { capital, interes, tasa:capital>0?interes/capital*100:null, meses, interesMes:meses.at(-1)?.interes??0 };
}
