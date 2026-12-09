export const tipos = {
  yape: "Yape",
  plin: "Plin",
  salary: "Cuenta sueldo",
  credit_card: "Tarjeta de crédito",
  other: "Otros",
} as const;

export const monedas = ["PEN", "USD", "EUR"] as const;

export type Moneda = typeof monedas[number];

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