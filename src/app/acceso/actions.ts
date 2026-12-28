"use server";

import { redirect } from "next/navigation";
import { createSupabaseClient } from "../../lib/supabase/server";

export async function autenticar(formData: FormData) {
  const accion = formData.get("accion");
  const email = formData.get("email");
  const password = formData.get("password");

  if (
    (accion !== "registro" && accion !== "ingreso") ||
    typeof email !== "string" ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
    typeof password !== "string" ||
    (accion === "registro" ? password.length < 8 : password.length === 0)
  ) {
    redirect(accion==="registro"?"/acceso?modo=registro&estado=datos":"/acceso?estado=datos");
  }

  const supabase = await createSupabaseClient();
  const credenciales = { email: email.trim(), password };

  if (accion === "registro") {
    const { data, error } = await supabase.auth.signUp(credenciales);

    if (error) redirect("/acceso?modo=registro&estado=registro-error");
    redirect(data.session ? "/mi-cuenta?estado=registro" : "/acceso?estado=correo");
  }

  const { error } = await supabase.auth.signInWithPassword(credenciales);

  if (error) redirect("/acceso?estado=ingreso-error");
  redirect("/mi-cuenta?estado=sesion");
}

export async function cerrarSesion() {
  const supabase = await createSupabaseClient();
  const { error } = await supabase.auth.signOut({ scope: "local" });

  redirect(`/acceso?estado=${error ? "salida-error" : "salida"}`);
}

