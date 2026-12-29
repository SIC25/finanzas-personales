"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseClient } from "../../../lib/supabase/server";
import { centimos, fechaValida, monedas } from "../finanzas";
import { tiposEvento } from "./modelo";
const campo=(f:FormData,n:string)=>{const v=f.get(n);return typeof v==="string"?v.trim():"";};
const uuid=(s:string)=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);

export async function gestionarEvento(f:FormData):Promise<string>{
  const supabase=await createSupabaseClient();
  const sesion=await supabase.auth.getClaims();
  const usuario=sesion.data?.claims?.sub;
  if(sesion.error||!usuario)return "Inicia sesión nuevamente.";
  const op=campo(f,"op"),id=campo(f,"id");
  if(!["create","edit","delete"].includes(op)||(op!=="create"&&!uuid(id)))return "Operación inválida.";
  if(op==="delete"){
    const {data,error}=await supabase.from("calendar_events").delete().eq("id",id).eq("user_id",usuario).select("id").maybeSingle();
    if(error||!data)return "No se pudo eliminar el recordatorio o no tienes permiso.";
  }else{
    const title=campo(f,"title"),notes=campo(f,"notes"),due_on=campo(f,"date"),kind=campo(f,"kind"),cuenta=campo(f,"account"),importe=campo(f,"amount");
    let currency=campo(f,"currency");
    const amount_cents=importe?centimos(importe):null;
    const completed=campo(f,"completed");
    if(!title||title.length>100||notes.length>500||!fechaValida(due_on)||due_on<"1900-01-01"||due_on>"2100-12-31"||
      !Object.hasOwn(tiposEvento,kind)||!["true","false"].includes(completed)||(importe&&(amount_cents===null||amount_cents<=0)))return "Revisa el título, la fecha, el tipo y el importe.";
    if(cuenta){
      if(!uuid(cuenta))return "Cuenta inválida.";
      const {data,error}=await supabase.from("accounts").select("id,currency,archived_at").eq("id",cuenta).eq("user_id",usuario).maybeSingle();
      if(error||!data||data.archived_at)return "Solo el propietario de una cuenta activa puede vincular recordatorios.";
      currency=data.currency;
    }
    if(!monedas.some(m=>m===currency))return "Moneda inválida.";
    const valores={account_id:cuenta||null,title,notes,due_on,kind,amount_cents,currency,completed:completed==="true"};
    const {data,error}=op==="edit"
      ?await supabase.from("calendar_events").update(valores).eq("id",id).eq("user_id",usuario).select("id").maybeSingle()
      :await supabase.from("calendar_events").insert(valores).select("id").single();
    if(error||!data)return "No se pudo guardar el recordatorio. Comprueba los permisos y la migración.";
  }
  revalidatePath("/mi-cuenta/calendario");
  return "";
}
