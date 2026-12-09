"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseClient } from "../../../lib/supabase/server";

const ruta = "/mi-cuenta/perfil";

function campo(formData: FormData, nombre: string) {
  const valor = formData.get(nombre);
  return typeof valor === "string" ? valor.trim() : "";
}

export async function guardarPerfil(formData: FormData) {
  const supabase = await createSupabaseClient();
  const {
    data: { user },
    error: sesionError,
  } = await supabase.auth.getUser();

  if (sesionError || !user) redirect("/acceso");

  const nombre = campo(formData, "nombre");
  const telefono = campo(formData, "telefono");
  const correoAlternativo = campo(formData, "correoAlternativo").toLowerCase();
  const digitos = telefono.replace(/\D/g, "").length;

  if (nombre.length > 100) {
    redirect(`${ruta}?modo=editar&estado=nombre`);
  }

  if (
    telefono &&
    (telefono.length > 25 ||
      !/^\+?[\d ().-]+$/.test(telefono) ||
      digitos < 7 ||
      digitos > 15)
  ) {
    redirect(`${ruta}?modo=editar&estado=telefono`);
  }

  if (
    correoAlternativo &&
    (correoAlternativo.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correoAlternativo) ||
      correoAlternativo === user.email?.toLowerCase())
  ) {
    redirect(`${ruta}?modo=editar&estado=correo`);
  }

  const { error } = await supabase.auth.updateUser({
    data: {
      profile_name: nombre,
      contact_phone: telefono,
      recovery_email: correoAlternativo,
    },
  });

  if (error) redirect(`${ruta}?modo=editar&estado=error`);

  revalidatePath(ruta);
  redirect(`${ruta}?estado=guardado`);
}