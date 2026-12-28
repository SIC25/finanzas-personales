"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseClient } from "../../lib/supabase/server";

import {
  centimos,
  fechaValida,
  hoyEnLima,
  monedas,
  tipos,
} from "./finanzas";

async function cliente() {
  const supabase = await createSupabaseClient();
  const { data, error } = await supabase.auth.getClaims();

  return !error && data?.claims?.sub ? supabase : null;
}

function texto(form: FormData, campo: string) {
  const valor = form.get(campo);
  return typeof valor === "string" ? valor.trim() : "";
}

function actualizar() {
  revalidatePath("/mi-cuenta", "layout");
  return "";
}

// REGISTRAR CUENTA

export async function guardarCuenta(form: FormData) {
  const supabase = await cliente();

  if (!supabase) return "Inicia sesión nuevamente.";

  const name = texto(form, "nombre");
  const purpose = texto(form, "proposito");
  const account_type = texto(form, "tipo");

  const custom_type =
    account_type === "other"
      ? texto(form, "tipoPersonalizado")
      : null;

  const currency = texto(form, "moneda");
  const opening_balance_cents = centimos(texto(form, "saldo"));
  const opened_on = texto(form, "fecha");
  const limite = account_type === "credit_card" ? centimos(texto(form, "limiteCredito")) : null;
  if (account_type === "credit_card" && (limite === null || limite <= 0)) {
    return "Ingresa un límite de crédito mayor que cero.";
  }

  if (
    !name ||
    name.length > 80 ||
    purpose.length > 120 ||
    !Object.hasOwn(tipos, account_type) ||
    (account_type === "other" &&
      (!custom_type || custom_type.length > 60)) ||
    !monedas.some(m => m === currency) ||
    opening_balance_cents === null ||
    !fechaValida(opened_on)
  ) {
    return "Revisa los datos de la cuenta.";
  }

  const { error } = await supabase.from("accounts").insert({
    name,
    purpose: purpose || null,
    account_type,
    custom_type,
    currency,
    opening_balance_cents,
    ...(limite !== null ? { credit_limit_cents: limite } : {}),
    opened_on,
  });

  if (error && ["42703", "PGRST204"].includes(error.code)) return "Aplica la migración de límite de crédito en Supabase.";
  return error ? "No se pudo guardar la cuenta." : actualizar();
}

export async function editarDatosCuenta(id: string, form: FormData) {
  const supabase = await cliente();
  if (!supabase) return "Inicia sesión nuevamente.";
  const name = texto(form, "nombre");
  const purpose = texto(form, "proposito");
  if (!name || name.length > 80 || purpose.length > 120) return "Revisa el nombre y propósito.";
  const limite = form.has("limiteCredito") ? centimos(texto(form, "limiteCredito")) : null;
  if (form.has("limiteCredito") && (limite === null || limite <= 0)) return "Ingresa un límite de crédito mayor que cero.";
  const { data, error } = await supabase.from("accounts").update({
    name, purpose: purpose || null,
    ...(limite !== null ? { credit_limit_cents: limite } : {}),
  })
    .eq("id", id).select("id").maybeSingle();
  return error || !data ? "No se pudo editar la cuenta." : actualizar();
}

// ELIMINAR CUENTA DEFINITIVAMENTE

export async function eliminarCuenta(id: string) {
  const supabase = await cliente();

  if (!supabase) return "Inicia sesión nuevamente.";

  const { data, error } = await supabase
    .from("accounts")
    .delete()
    .eq("id", id)
    .select("id")
    .maybeSingle();

  if (error?.code === "23503") return "La cuenta tiene transferencias, préstamos o deudas vinculadas. Revisa esas operaciones antes de eliminarla.";
  return error || !data
    ? "No se pudo eliminar la cuenta."
    : actualizar();
}

// REGISTRAR MOVIMIENTO

export async function guardarMovimiento(
  cuentaId: string,
  form: FormData,
  movimientoId?: string
) {
  const supabase = await cliente();

  if (!supabase) return "Inicia sesión nuevamente.";

  const movement_type = texto(form, "tipo");
  const amount_cents = centimos(texto(form, "importe"));
  const occurred_on = texto(form, "fecha");
  const description = texto(form, "descripcion");
  const category_id = Number(texto(form, "categoria"));

  if (
    !["income", "expense"].includes(movement_type) ||
    amount_cents === null ||
    amount_cents <= 0 ||
    !fechaValida(occurred_on) ||
    occurred_on > hoyEnLima() ||
    !Number.isSafeInteger(category_id) ||
    category_id <= 0 ||
    description.length > 160
  ) {
    return "Revisa los datos del movimiento.";
  }

  // Si el formulario no incluye la modalidad, la BD mantiene el valor existente
  // o utiliza TRUE en nuevas filas. Las políticas RLS autorizan ambas operaciones.
  const modalidad = form.has("afectaSaldo") ? texto(form, "afectaSaldo") : null;
  if (modalidad !== null && modalidad !== "true" && modalidad !== "false") {
    return "Revisa si el movimiento afecta al saldo.";
  }
  const valores = {
    category_id, movement_type, amount_cents, occurred_on, description: description || null,
    ...(modalidad === null ? {} : { affects_balance: modalidad === "true" }),
  };
  if (movimientoId) {
    const { data, error } = await supabase.from("movements").update(valores)
      .eq("id", movimientoId).eq("account_id", cuentaId).select("id").maybeSingle();
    if (error && ["42703", "PGRST204"].includes(error.code)) return "Aplica la migración de movimientos históricos en Supabase.";
    return error || !data ? "No se pudo editar el movimiento. Revisa tus permisos." : actualizar();
  }
  const { error } = await supabase.from("movements").insert({ account_id: cuentaId, ...valores });

  if (error && ["42703", "PGRST204"].includes(error.code)) return "Aplica la migración de movimientos históricos en Supabase.";
  if (error?.code === "42501") return "No tienes permiso para registrar este movimiento.";
  return error
    ? "No se pudo guardar el movimiento."
    : actualizar();
}

// ELIMINAR MOVIMIENTO DEFINITIVAMENTE

export async function eliminarMovimiento(id: string) {
  const supabase = await cliente();

  if (!supabase) return "Inicia sesión nuevamente.";

  const { data, error } = await supabase
    .from("movements")
    .delete()
    .eq("id", id)
    .select("id")
    .maybeSingle();

  return error || !data
    ? "No se pudo eliminar el movimiento."
    : actualizar();
}
