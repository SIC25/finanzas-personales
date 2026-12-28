"use server";
import { revalidatePath } from "next/cache";
import { createSupabaseClient } from "../../lib/supabase/server";
import { centimos, fechaValida, hoyEnLima } from "./finanzas";
const t=(f:FormData,k:string)=>String(f.get(k)??"").trim();
const uuid=(s:string)=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
async function comprobante(f:FormData){
 const archivo=f.get("receipt");
 if(!(archivo instanceof File)||archivo.size===0)return {p_receipt_name:null,p_receipt_mime:null,p_receipt_data:null};
 if(archivo.size>512000||!["application/pdf","image/jpeg","image/png"].includes(archivo.type)||archivo.name.length>180)throw Error("Comprobante: PDF, JPG o PNG de hasta 500 KB.");
 const bytes=Buffer.from(await archivo.arrayBuffer());
 const prefijo=bytes.subarray(0,8).toString("hex");
 if((archivo.type==="application/pdf"&&!prefijo.startsWith("255044462d"))||(archivo.type==="image/jpeg"&&!prefijo.startsWith("ffd8ff"))||(archivo.type==="image/png"&&prefijo!=="89504e470d0a1a0a"))throw Error("El contenido del comprobante no coincide con el formato.");
 return {p_receipt_name:archivo.name,p_receipt_mime:archivo.type,p_receipt_data:bytes.toString("base64")};
}
export async function gestionarDeuda(f:FormData):Promise<string>{
 const supabase=await createSupabaseClient();
 const {data,error}=await supabase.auth.getClaims();
 if(error||!data?.claims?.sub)return "Inicia sesión nuevamente.";
 const op=t(f,"op"),id=t(f,"id"),debt=t(f,"debt"),account=t(f,"account"),person=t(f,"person"),concept=t(f,"concept"),notes=t(f,"notes"),date=t(f,"date"),due=t(f,"due"),mode=t(f,"mode"),movement=t(f,"movement"),kind=t(f,"kind"),direction=t(f,"direction");
 if(notes.length>500||person.length>120||concept.length>160)return "Revisa la longitud de los datos.";
 let r;
 if(op==="create"||op==="pay"){
  const amount=centimos(t(f,"amount"));
  if(!uuid(id)||!uuid(account)||!amount||!fechaValida(date)||date>hoyEnLima()||(mode==="linked"&&!uuid(movement)))return "Revisa cuenta, monto, fecha y movimiento.";
  let receipt;try{receipt=await comprobante(f);}catch(e){return e instanceof Error?e.message:"Comprobante inválido.";}
  if(op==="create"){
   if(!person||!concept||!["receivable","payable"].includes(direction)||!["expense","advance"].includes(kind)||!["linked","real","historical","pending"].includes(mode)||(due&&(!fechaValida(due)||due<date)))return "Revisa los datos de la deuda.";
   r=await supabase.rpc("create_personal_debt",{p_id:id,p_account:account,p_direction:direction,p_person:person,p_concept:concept,p_notes:notes,p_kind:kind,p_amount:amount,p_date:date,p_due:due||null,p_mode:mode,p_movement:mode==="linked"?movement:null,p_gross:centimos(t(f,"gross")),p_category:Number(t(f,"category"))||null,...receipt});
  }else{
   if(!uuid(debt)||!["linked","real","historical"].includes(mode))return "Revisa el abono.";
   r=await supabase.rpc("settle_personal_debt",{p_id:id,p_debt:debt,p_account:account,p_amount:amount,p_date:date,p_mode:mode,p_movement:mode==="linked"?movement:null,p_notes:notes,...receipt});
  }
 }else if(op==="revise"&&uuid(debt)){
  const amount=centimos(t(f,"amount"));
  if(!amount||!fechaValida(date)||date>hoyEnLima())return "Revisa monto y fecha.";
  r=await supabase.rpc("revise_personal_debt",{p_debt:debt,p_amount:amount,p_date:date});
 }else if(["edit","reverse","cancel"].includes(op)&&uuid(debt)){
  const payment=t(f,"payment");
  if((op==="edit"&&(!person||!concept||(due&&!fechaValida(due))))||(op==="reverse"&&!uuid(payment)))return "Revisa los datos.";
  r=await supabase.rpc("manage_personal_debt",{p_debt:debt,p_op:op,p_payment:op==="reverse"?payment:null,p_person:person,p_concept:concept,p_notes:notes,p_due:due||null});
 }else return "Operación inválida.";
 if(r.error){
  if(["42P01","42883","PGRST202"].includes(r.error.code))return "Aplica la migración de deudas pendientes.";
  if(r.error.code==="42501")return "Solo el administrador de la cuenta puede realizar esta operación.";
  if(r.error.code==="22023")return r.error.message;
  if(r.error.code==="23505")return "Registro ya guardado. Actualiza antes de reintentar.";
  return "No se pudo guardar. Revisa los datos, fechas y comprobante.";
 }
 revalidatePath("/mi-cuenta","layout");return "";
}
export async function descargarComprobanteDeuda(id:string):Promise<{name:string;mime:string;data:string}|null>{
 if(!uuid(id))return null;
 const supabase=await createSupabaseClient();
 const {data,error}=await supabase.auth.getClaims();
 if(error||!data?.claims?.sub)return null;
 const r=await supabase.rpc("debt_receipt",{p_id:id}).maybeSingle();
 return r.error||!r.data?null:r.data as {name:string;mime:string;data:string};
}
