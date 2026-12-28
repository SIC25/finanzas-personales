"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseClient } from "../../lib/supabase/server";
import { centimos, fechaValida, hoyEnLima } from "./finanzas";

const texto=(f:FormData,n:string)=>{const v=f.get(n);return typeof v==="string"?v.trim():"";};
const uuid=(v:string)=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const numero=(v:string)=>/^\d+$/.test(v)&&Number.isSafeInteger(Number(v))?Number(v):0;
export async function gestionarTarjeta(form:FormData):Promise<string>{
  const supabase=await createSupabaseClient();
  const {data,error}=await supabase.auth.getClaims();
  if(error||!data?.claims?.sub)return "Inicia sesión nuevamente.";
  const op=texto(form,"op"),id=texto(form,"id"),account=texto(form,"cuenta");
  if(!uuid(account))return "Selecciona una tarjeta.";
  const {data:a,error:err}=await supabase.from("accounts").select("id,account_type,archived_at,opened_on")
    .eq("id",account).eq("user_id",data.claims.sub).maybeSingle();
  if(err||!a||a.account_type!=="credit_card"||a.archived_at)return "Esta operación requiere ser el propietario de una tarjeta activa.";
  let resultado:{data?:unknown;error:{code?:string}|null};
  if(op==="compra"){
    const total=centimos(texto(form,"importe")),cantidad=numero(texto(form,"cuotas")),dia=numero(texto(form,"diaCierre"));
    const fecha=texto(form,"fecha"),cierre=texto(form,"primerCierre"),descripcion=texto(form,"descripcion"),categoria=numero(texto(form,"categoria"));
    const marca=texto(form,"afectaSaldo"),editar=texto(form,"editar")==="true";
    if(!uuid(id)||total===null||total<cantidad||cantidad<2||cantidad>60||dia<1||dia>31||categoria<=0||
      !fechaValida(fecha)||fecha>hoyEnLima()||!fechaValida(cierre)||cierre<fecha||
      !descripcion||descripcion.length>160||!["true","false"].includes(marca)||(marca==="true"&&fecha<a.opened_on))return "Revisa el importe, el calendario, la categoría y las fechas.";
    resultado=await supabase.rpc("save_card_installment",{p_id:id,p_edit:editar,p_account:account,p_category:categoria,p_amount:total,p_occurred:fecha,p_description:descripcion,
      p_affects_balance:marca==="true",p_count:cantidad,p_first_close:cierre,p_closing_day:dia});
  }else if(op==="eliminar-compra"){
    if(!uuid(id))return "Compra no válida.";
    // La función SQL vuelve a verificar que el propietario sea quien elimina.
    resultado=await supabase.rpc("delete_card_installment",{p_id:id});
  }else if(op==="estado"){
    const cierre=texto(form,"fecha"),vencimiento=texto(form,"vencimiento"),total=centimos(texto(form,"importe")),minimo=centimos(texto(form,"minimo"));
    if(!fechaValida(cierre)||cierre>hoyEnLima()||!fechaValida(vencimiento)||vencimiento<cierre||total===null||minimo===null||minimo>total)return "Revisa el cierre, vencimiento y los importes del estado.";
    resultado=await supabase.from("card_statements").upsert({account_id:account,closed_on:cierre,due_on:vencimiento,total_due_cents:total,minimum_due_cents:minimo},{onConflict:"account_id,closed_on"});
  }else if(op==="eliminar-estado"){
    if(!uuid(id))return "Estado de cuenta no válido.";
    resultado=await supabase.from("card_statements").delete().eq("id",id).eq("account_id",account).select("id").maybeSingle();
    if(!resultado.error&&!resultado.data)return "No se encontró el estado de cuenta.";
  }else if(op==="cargo"){
    const tipo=texto(form,"tipo"),importe=centimos(texto(form,"importe")),fecha=texto(form,"fecha"),desc=texto(form,"descripcion");
    const marca=texto(form,"afectaSaldo");
    if(!["Intereses","Comisiones"].includes(tipo)||importe===null||importe<=0||!fechaValida(fecha)||fecha>hoyEnLima()||desc.length>160||
      !["true","false"].includes(marca)||(marca==="true"&&fecha<a.opened_on))return "Revisa el cargo, importe y fecha.";
    const {data:c,error}=await supabase.from("categories").select("id").eq("movement_type","expense").eq("name",tipo).is("account_id",null).maybeSingle();
    if(error||!c)return "Aplica la migración de tarjetas avanzadas.";
    resultado=await supabase.from("movements").insert({account_id:account,category_id:c.id,movement_type:"expense",amount_cents:importe,occurred_on:fecha,description:desc||tipo,affects_balance:marca==="true"});
  }else return "Operación no reconocida.";
  if(resultado.error){
    if(["42P01","PGRST205","PGRST202","42883"].includes(resultado.error.code??""))return "Aplica la migración de tarjetas avanzadas.";
    if(resultado.error.code==="23505")return "La compra ya está registrada. Actualiza la pantalla para comprobarlo.";
    if(resultado.error.code==="42501")return "No tienes permisos para esta operación.";
    return "No se pudo realizar la operación. Revisa los datos.";
  }
  revalidatePath("/mi-cuenta","layout");
  return "";
}
