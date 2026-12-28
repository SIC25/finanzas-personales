import {
  archivadaAlCorte, calcularSaldos, monedas, periodoResumen, resumenMensual,
  type Cuenta, type Categoria, type Moneda, type Movimiento,
} from "./finanzas.ts";
import { resumenPrestamo, type Aplicacion, type Cuota, type Pago, type Prestamo } from "./prestamos-modelo.ts";

export type FiltroMoneda = Moneda | "todas";
export function monedaResumen(solicitada: unknown, cuentas: Pick<Cuenta, "currency">[]): FiltroMoneda {
  return typeof solicitada === "string" && monedas.some(m => m === solicitada) &&
    cuentas.some(c => c.currency === solicitada) ? solicitada as Moneda : "todas";
}

/** Offset calendario, sin utilizar la hora local de la máquina. */
export function desplazarMes(mes: string, offset: number): string {
  const [a, m] = mes.split("-").map(Number);
  const fecha = new Date(mes + "-01T00:00:00Z");
  fecha.setUTCFullYear(a, m - 1 + offset, 1);
  return fecha.toISOString().slice(0, 7);
}

export function tendenciaResumen(
  cuentas: Cuenta[], movimientos: Movimiento[], categorias: Categoria[],
  moneda: Moneda, corte: string, incluirArchivada = false, cantidad = 6,
) {
  const seleccionadas = cuentas.filter(c => c.currency === moneda);
  const mes = corte.slice(0, 7);
  return Array.from({ length: cantidad }, (_, i) => {
    const periodo = desplazarMes(mes, i - cantidad + 1);
    const cierre = periodoResumen(periodo, corte).corte;
    const r = resumenMensual(seleccionadas, movimientos, categorias, cierre, incluirArchivada)[0];
    return { mes: periodo, corte: cierre, ingresos: r?.ingresos ?? 0, gastos: r?.gastos ?? 0, saldo: r?.saldoDisponible ?? 0, deuda: r?.deuda ?? 0, saldoFavor: r?.saldoFavor ?? 0 };
  });
}

/** Un gráfico circular representa solo magnitudes positivas; los saldos negativos se muestran por separado. */
export function distribucionLiquidez(
  cuentas: Cuenta[], movimientos: Movimiento[], moneda: Moneda, corte: string, incluirArchivada = false,
) {
  const liquidas = cuentas.filter(c => c.currency === moneda && c.account_type !== "credit_card" &&
    c.opened_on <= corte && (incluirArchivada || !archivadaAlCorte(c, corte)));
  const saldos = calcularSaldos(liquidas, movimientos, corte);
  const filas = liquidas.map(c => ({ id: c.id, nombre: c.name, valor: saldos[c.id] }));
  const positivos = filas.filter(c => c.valor > 0).sort((a, b) => b.valor - a.valor || a.nombre.localeCompare(b.nombre));
  const negativos = filas.filter(c => c.valor < 0).sort((a, b) => a.valor - b.valor);
  return {
    positivos, negativos, totalPositivo: positivos.reduce((s, c) => s + c.valor, 0),
    totalNegativo: negativos.reduce((s, c) => s + c.valor, 0),
    saldoNeto: filas.reduce((s, c) => s + c.valor, 0),
  };
}

function porPrestamo<T extends { loan_id: string }>(filas: T[]) {
  const mapa = new Map<string, T[]>();
  for (const fila of filas) {
    const grupo = mapa.get(fila.loan_id);
    if (grupo) grupo.push(fila); else mapa.set(fila.loan_id, [fila]);
  }
  return mapa;
}

/** Saldos de capital mutuamente excluyentes y cobros pendientes, con fecha de corte común. */
export function graficosPrestamos(
  cuentas: Cuenta[], prestamos: Prestamo[], cuotas: Cuota[], pagos: Pago[], aplicaciones: Aplicacion[],
  moneda: Moneda, corte: string,
) {
  const ids = new Set(cuentas.filter(c => c.currency === moneda).map(c => c.id));
  const mapaCuotas = porPrestamo(cuotas), mapaPagos = porPrestamo(pagos), mapaAplicaciones = porPrestamo(aplicaciones);
  const seleccionados = prestamos.filter(l => !l.cancelled && l.started_on <= corte && ids.has(l.source_id));
  // Mes del corte (solo cuotas todavía no vencidas), más los seis siguientes.
  const meses = Array.from({ length: 7 }, (_, i) => ({
    mes: desplazarMes(corte.slice(0, 7), i), capital: 0, interes: 0,
  }));
  const porMes = new Map(meses.map(m => [m.mes, m]));
  let recuperado = 0, pendiente = 0, vencido = 0, vencidoInteres = 0, posteriorCapital = 0, posteriorInteres = 0;
  for (const l of seleccionados) {
    const r = resumenPrestamo(l, mapaCuotas.get(l.id) ?? [], mapaPagos.get(l.id) ?? [], mapaAplicaciones.get(l.id) ?? [], corte);
    recuperado += r.recuperado;
    for (const cuota of r.filas) {
      if (cuota.due_on < corte) {
        vencido += cuota.capital;
        vencidoInteres += cuota.interes;
      } else {
        pendiente += cuota.capital;
        const mes = porMes.get(cuota.due_on.slice(0, 7));
        if (mes) {
          mes.capital += cuota.capital;
          mes.interes += cuota.interes;
        } else {
          posteriorCapital += cuota.capital;
          posteriorInteres += cuota.interes;
        }
      }
    }
  }
  return {
    cantidad: seleccionados.length, recuperado, pendiente, vencido, vencidoInteres, posteriorCapital, posteriorInteres,
    totalCapital: recuperado + pendiente + vencido, meses,
  };
}
