"use server";

import { redirect } from "next/navigation";
import { createSupabaseClient } from "../../lib/supabase/server";

export async function solicitarRecuperacion(form:FormData){
  const email=form.get("email");
  if(typeof email!=="string"||email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))redirect("/recuperar?estado=datos");
  const appUrl=process.env.APP_URL;
  if(!appUrl)redirect("/recuperar?estado=config");
  const supabase=await createSupabaseClient();
  await supabase.auth.resetPasswordForEmail(email.trim(),{redirectTo:new URL("/auth/recuperacion",appUrl).href});
  // Respuesta neutral: no revela si la cuenta existe.
  redirect("/recuperar?estado=enviado");
}
export async function cambiarContrasena(form:FormData){
  const password=form.get("password"),confirmacion=form.get("confirmacion");
  if(typeof password!=="string"||password.length<8||password.length>128||password!==confirmacion)redirect("/recuperar?modo=nueva&estado=datos");
  const supabase=await createSupabaseClient();
  const {data,error}=await supabase.auth.getUser();
  if(error||!data.user)redirect("/recuperar?estado=invalido");
  const r=await supabase.auth.updateUser({password});
  if(r.error)redirect("/recuperar?modo=nueva&estado=error");
  await supabase.auth.signOut({scope:"local"});
  redirect("/acceso?estado=recuperado");
}
