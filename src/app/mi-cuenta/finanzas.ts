export const tipos = {
  yape: "Yape",
  plin: "Plin",
  salary: "Cuenta sueldo",
  credit_card: "Tarjeta de crédito",
  other: "Otros",
} as const;

export const monedas = ["PEN", "USD", "EUR"] as const;

export type Moneda = typeof monedas[number];

export type RolCuenta = "owner" | "co_owner" | "reader";
export type RolInvitado = Exclude<RolCuenta, "owner">;
export const rolesCuenta: Record<RolCuenta, string> = {
  owner: "Propietario",
  co_owner: "Copropietario",
  reader: "Lector",
};

export type MiembroCuenta = {
  account_id: string;
  member_id: string;
  member_email: string;
  role: RolInvitado;
};

export type InvitacionCuenta = {
  id: string;
  account_id: string;
  account_name: string;
  email: string;
  role: RolInvitado;
  expires_at: string;
};

export type Cuenta = {
  id: string;
  name: string;
  purpose: string | null;
  account_type: keyof typeof tipos;
  custom_type: string | null;
  currency: Moneda;
  opening_balance_cents: number;
  credit_limit_cents: number | null;
  opened_on: string;
  archived_at: string | null;
  access_role: RolCuenta;
  is_shared: boolean;
};

export type Categoria = {
  id: number;
  movement_type: "income" | "expense";
  name: string;
  account_id?: string | null;
  archived_at?: string | null;
};

export type Movimiento = {
  id: string;
  account_id: string;
  category_id: number;
  movement_type: Categoria["movement_type"];
  amount_cents: number;
  occurred_on: string;
  description: string | null;
  affects_balance: boolean;
  debt_id?: string | null;
  debt_component?: "origin" | "recognition" | "settlement";
  debt_reserved_cents?: number;
  metric_amount_cents?: number;
  loan_id?: string | null;
  loan_component?: "disbursement" | "principal" | "interest";
  transfer_id?: string;
  adjustment_id?: string;
  installment_plan_id?: string;
};

export function fechaEnLima(fecha: Date) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Lima",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(fecha);
}

export function hoyEnLima() {
  return fechaEnLima(new Date());
}

export function centimos(valor: string) {
  if (!/^\d{1,9}(?:[.,]\d{1,2})?$/.test(valor)) {
    return null;
  }

  const [entero, decimal = ""] = valor.split(/[.,]/);

  return Number(entero) * 100 + Number(decimal.padEnd(2, "0"));
}

export function fechaValida(valor: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(valor) || valor.startsWith("0000")) {
    return false;
  }

  const fecha = new Date(valor + "T00:00:00Z");

  return (
    Number.isFinite(fecha.getTime()) &&
    fecha.toISOString().slice(0, 10) === valor
  );
}

export function dinero(valor: number, moneda: Moneda) {
  return new Intl.NumberFormat("es-PE", {
    style: "currency",
    currency: moneda,
  }).format(valor / 100);
}

/** Las cuentas de crédito representan deuda de apertura, no efectivo disponible. */
export function calcularSaldos(
  cuentas: Cuenta[],
  movimientos: Movimiento[],
  hoy: string
): Record<string, number> {
  const saldos: Record<string, number> = {};
  const activas = new Set<string>();
  for (const cuenta of cuentas) {
    if (cuenta.opened_on <= hoy) activas.add(cuenta.id);
    saldos[cuenta.id] = cuenta.opened_on > hoy
      ? 0
      : cuenta.opening_balance_cents * (cuenta.account_type === "credit_card" ? -1 : 1);
  }
  for (const movimiento of movimientos) {
    if (movimiento.affects_balance === false || movimiento.occurred_on > hoy || !activas.has(movimiento.account_id)) continue;
    saldos[movimiento.account_id] += movimiento.amount_cents *
      (movimiento.movement_type === "income" ? 1 : -1);
  }
  return saldos;
}

/** El crédito disponible nunca se mezcla con efectivo ni aumenta por un saldo a favor. */
export function estadoCredito(limite: number | null, saldo: number) {
  const utilizado = Math.max(0, -saldo);
  return {
    limite,
    utilizado,
    disponible: limite === null ? null : Math.max(0, limite - utilizado),
    exceso: limite === null ? null : Math.max(0, utilizado - limite),
    saldoFavor: Math.max(0, saldo),
    porcentaje: limite === null ? null : utilizado / limite * 100,
  };
}

export function periodoResumen(mesSolicitado: unknown, hoy: string) {
  const mesActual = hoy.slice(0, 7);
  const mes = typeof mesSolicitado === "string" &&
    /^\d{4}-\d{2}$/.test(mesSolicitado) &&
    fechaValida(mesSolicitado + "-01") &&
    mesSolicitado <= mesActual ? mesSolicitado : mesActual;
  if (mes === mesActual) return { mes, corte: hoy, esActual: true };
  const ultimoDia = new Date(mes + "-01T00:00:00Z");
  ultimoDia.setUTCMonth(ultimoDia.getUTCMonth() + 1, 0);
  return { mes, corte: ultimoDia.toISOString().slice(0, 10), esActual: false };
}

export function seleccionResumen(cuentas: Cuenta[], solicitada: unknown) {
  const personales = cuentas.filter(c => !c.is_shared);
  const compartidas = cuentas.filter(c => c.is_shared);
  const cuenta = typeof solicitada === "string" ? cuentas.find(c => c.id === solicitada) : undefined;
  const seleccion = cuenta?.id ??
    (solicitada === "personales" && personales.length ? "personales" :
      solicitada === "compartidas" && compartidas.length ? "compartidas" : "general");
  const grupos = cuenta ? [{ nombre: cuenta.name, cuentas: [cuenta], compartida: cuenta.is_shared, cuenta }] :
    [
      { nombre: "Cuentas personales", cuentas: personales, compartida: false, cuenta: undefined },
      { nombre: "Cuentas compartidas", cuentas: compartidas, compartida: true, cuenta: undefined },
    ].filter(g => g.cuentas.length > 0 && (seleccion === "general" ||
      (seleccion === "compartidas" ? g.compartida : !g.compartida)));
  return { seleccion, grupos };
}

export function archivadaAlCorte(cuenta: Cuenta, corte: string) {
  if (!cuenta.archived_at) return false;
  const fecha = cuenta.archived_at.length === 10
    ? cuenta.archived_at : fechaEnLima(new Date(cuenta.archived_at));
  return fecha <= corte;
}

/** Movimientos que representan resultado financiero, no traspasos de capital. */
export function importeResultado(m: Movimiento) { return m.metric_amount_cents ?? m.amount_cents; }
export function esMovimientoDeResultado(m: Movimiento) {
  return !m.transfer_id && !m.adjustment_id && (!m.loan_component || m.loan_component === "interest") && (!m.debt_component || m.debt_component === "recognition") && importeResultado(m)>0;
}

export function resumenMensual(
  cuentas: Cuenta[],
  movimientos: Movimiento[],
  categorias: Categoria[],
  hoy: string,
  incluirSaldoArchivado = false
) {
  // Los movimientos históricos de cuentas archivadas siguen formando parte del periodo.
  const saldos = calcularSaldos(cuentas, movimientos, hoy);
  const porCuenta = new Map(cuentas.map(c => [c.id, c]));
  const nombres = new Map(categorias.map(c => [c.id, c.name]));

  return monedas.flatMap(moneda => {
    const cuentasMoneda = cuentas.filter(c => c.currency === moneda);
    if (!cuentasMoneda.length) return [];
    let saldoDisponible = 0;
    let deuda = 0;
    let saldoFavor = 0;
    let ingresos = 0;
    let gastos = 0;
    let tieneHistoricos = false;
    const gastosCategoria = new Map<number, number>();

    for (const cuenta of cuentasMoneda) {
      if ((!incluirSaldoArchivado && archivadaAlCorte(cuenta, hoy)) || cuenta.opened_on > hoy) continue;
      const saldo = saldos[cuenta.id];
      if (cuenta.account_type === "credit_card") {
        deuda += Math.max(0, -saldo);
        saldoFavor += Math.max(0, saldo);
      } else {
        saldoDisponible += saldo;
      }
    }

    for (const movimiento of movimientos) {
      if (!esMovimientoDeResultado(movimiento) || porCuenta.get(movimiento.account_id)?.currency !== moneda ||
        !movimiento.occurred_on.startsWith(hoy.slice(0, 7)) ||
        movimiento.occurred_on > hoy) continue;
      if (movimiento.affects_balance === false) tieneHistoricos = true;
      if (movimiento.movement_type === "income") {
        ingresos += importeResultado(movimiento);
      } else {
        gastos += importeResultado(movimiento);
        gastosCategoria.set(movimiento.category_id,
          (gastosCategoria.get(movimiento.category_id) ?? 0) + importeResultado(movimiento));
      }
    }

    return [{
      moneda, saldoDisponible, deuda, saldoFavor, ingresos, gastos, tieneHistoricos,
      balance: ingresos - gastos,
      categorias: [...gastosCategoria].map(([id, importe]) => ({
        id, nombre: nombres.get(id) ?? "Sin categoría", importe,
      })).sort((a, b) => b.importe - a.importe || a.id - b.id),
    }];
  });
}
