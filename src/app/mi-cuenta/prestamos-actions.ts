"use server";
import { revalidatePath } from "next/cache";
import { createSupabaseClient } from "../../lib/supabase/server";
import { centimos, fechaValida, hoyEnLima } from "./finanzas";
import { generarCronograma } from "./prestamos-modelo";
const t=(f:FormData,k:string)=>String(f.get(k)??"").trim();
const uuid=(s:string)=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
export async function gestionarPrestamo(f:FormData):Promise<string>{
 const supabase=await createSupabaseClient();
 const {data,error}=await supabase.auth.getClaims();
 if(error||!data?.claims?.sub)return "Inicia sesión nuevamente.";
 const op=t(f,"op"),id=t(f,"id"),loan=t(f,"loan"),source=t(f,"source"),desc=t(f,"description"),borrower=t(f,"borrower"),fecha=t(f,"date"),afecta=t(f,"affects")==="true";
 if(desc.length>500)return "La descripción es demasiado larga.";
 let r;
 if(op==="save"){
  if(!uuid(id)||!uuid(source)||!borrower||borrower.length>120||!fechaValida(fecha)||fecha>hoyEnLima())return "Revisa los datos del préstamo.";
  const principal=centimos(t(f,"principal"));
  let schedule;
  try{schedule=generarCronograma({principal:principal??0,inicio:fecha,primera:t(f,"first"),cantidad:Number(t(f,"count")),frecuencia:t(f,"frequency"),modo:t(f,"mode"),cuota:centimos(t(f,"quota"))??0,tasa:Math.round(Number(t(f,"rate"))*100),personalizado:t(f,"mode")==="custom"?JSON.parse(t(f,"schedule")):undefined});}catch(e){return e instanceof Error?e.message:"Cronograma inválido.";}
  r=await supabase.rpc("save_granted_loan",{p_id:id,p_edit:t(f,"edit")==="true",p_source:source,p_borrower:borrower,p_description:desc,p_principal:principal,p_started:fecha,p_affects:afecta,p_mode:t(f,"mode"),p_schedule:schedule});
 }else if(op==="pay"){
  const amount=centimos(t(f,"amount"));
  if(!uuid(id)||!uuid(loan)||!uuid(source)||!amount||!fechaValida(fecha)||fecha>hoyEnLima())return "Revisa importe, fecha y cuenta de destino.";
  r=await supabase.rpc("pay_granted_loan",{p_id:id,p_loan:loan,p_destination:source,p_amount:amount,p_date:fecha,p_description:desc,p_affects:afecta});
 }else if(["metadata","cancel","reverse","due"].includes(op)&&uuid(loan)){
  const item=t(f,"item");
  if((["reverse","due"].includes(op)&&!uuid(item))||(op==="due"&&!fechaValida(fecha))||(op==="metadata"&&(!borrower||borrower.length>120)))return "Revisa los datos.";
  r=await supabase.rpc("manage_granted_loan",{p_loan:loan,p_op:op,p_item:item||null,p_due:op==="due"?fecha:null,p_borrower:borrower,p_description:desc});
 }else return "Operación no válida.";
 if(r.error){
  if(["42883","PGRST202","42P01"].includes(r.error.code))return "Aplica la migración de préstamos otorgados.";
  if(r.error.code==="42501")return "Solo el administrador de la cuenta puede realizar esta operación.";
  if(r.error.code==="22023")return r.error.message;
  if(r.error.code==="23505")return "Operación ya registrada. Actualiza la pantalla antes de reintentar.";
  return "No se pudo guardar. Revisa los datos.";
 }
 revalidatePath("/mi-cuenta","layout");return "";
}
