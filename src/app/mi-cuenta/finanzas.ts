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
  opened_on: string;
  archived_at: string | null;
  access_role: RolCuenta;
  is_shared: boolean;
};

export type Categoria = {
  id: number;
  movement_type: "income" | "expense";
  name: string;
};

export type Movimiento = {
  id: string;
  account_id: string;
  category_id: number;
  movement_type: Categoria["movement_type"];
  amount_cents: number;
  occurred_on: string;
  description: string | null;
};

export function hoyEnLima() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Lima",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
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
    if (movimiento.occurred_on > hoy || !activas.has(movimiento.account_id)) continue;
    saldos[movimiento.account_id] += movimiento.amount_cents *
      (movimiento.movement_type === "income" ? 1 : -1);
  }
  return saldos;
}

export function resumenMensual(
  cuentas: Cuenta[],
  movimientos: Movimiento[],
  categorias: Categoria[],
  hoy: string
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
    const gastosCategoria = new Map<number, number>();

    for (const cuenta of cuentasMoneda) {
      if (cuenta.archived_at || cuenta.opened_on > hoy) continue;
      const saldo = saldos[cuenta.id];
      if (cuenta.account_type === "credit_card") {
        deuda += Math.max(0, -saldo);
        saldoFavor += Math.max(0, saldo);
      } else {
        saldoDisponible += saldo;
      }
    }

    for (const movimiento of movimientos) {
      if (porCuenta.get(movimiento.account_id)?.currency !== moneda ||
        !movimiento.occurred_on.startsWith(hoy.slice(0, 7)) ||
        movimiento.occurred_on > hoy) continue;
      if (movimiento.movement_type === "income") {
        ingresos += movimiento.amount_cents;
      } else {
        gastos += movimiento.amount_cents;
        gastosCategoria.set(movimiento.category_id,
          (gastosCategoria.get(movimiento.category_id) ?? 0) + movimiento.amount_cents);
      }
    }

    return [{
      moneda, saldoDisponible, deuda, saldoFavor, ingresos, gastos,
      balance: ingresos - gastos,
      categorias: [...gastosCategoria].map(([id, importe]) => ({
        id, nombre: nombres.get(id) ?? "Sin categoría", importe,
      })).sort((a, b) => b.importe - a.importe || a.id - b.id),
    }];
  });
}
