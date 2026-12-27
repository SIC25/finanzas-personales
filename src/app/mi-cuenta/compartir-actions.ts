"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseClient } from "../../lib/supabase/server";

async function ejecutar(funcion: string, argumentos: Record<string, string | null>) {
  const supabase = await createSupabaseClient();
  const { data, error: sesionError } = await supabase.auth.getClaims();
  if (sesionError || !data?.claims?.sub) return "Inicia sesión nuevamente.";
  const { error } = await supabase.rpc(funcion, argumentos);
  if (error) {
    if (["PGRST202", "42883"].includes(error.code)) return "Falta aplicar la migración de cuentas compartidas.";
    if (["42501", "22023"].includes(error.code)) return error.message;
    return "No se pudo completar la operación.";
  }
  revalidatePath("/mi-cuenta", "layout");
  return "";
}

export async function invitarCuenta(cuenta: string, email: string, rol: string) {
  const correo = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo) || correo.length > 254 ||
      !["co_owner", "reader"].includes(rol)) return "Revisa el correo y el rol.";
  return ejecutar("invite_account", { p_account: cuenta, p_email: correo, p_role: rol });
}

export async function aceptarInvitacion(id: string) {
  return ejecutar("accept_account_invite", { p_invitation: id });
}

export async function cancelarInvitacion(id: string) {
  return ejecutar("cancel_account_invite", { p_invitation: id });
}

export async function gestionarMiembro(cuenta: string, usuario: string, rol: string | null) {
  if (rol !== null && !["co_owner", "reader"].includes(rol)) return "Rol inválido.";
  return ejecutar("manage_account_member", { p_account: cuenta, p_member: usuario, p_role: rol });
}

export async function abandonarCuenta(cuenta: string) {
  return ejecutar("leave_shared_account", { p_account: cuenta });
}
