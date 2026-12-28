"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseClient } from "../../lib/supabase/server";
import { centimos, fechaValida, hoyEnLima, type Categoria } from "./finanzas";
import { mesValido, tablasPlan } from "./gestion-modelo";
import { validarImportacion } from "./gestion-csv";

const campo=(f:FormData,n:string)=>{const v=f.get(n);return typeof v==="string"?v.trim():"";};
const uuid=(s:string)=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
function necesario(ok:unknown,mensaje="Revisa los datos del formulario."): asserts ok {if(!ok)throw Error(mensaje);}
const texto=(s:string,max=80)=>s.length>0&&s.length<=max;
const entero=(s:string)=>/^\d+$/.test(s)&&Number.isSafeInteger(Number(s))?Number(s):0;
const monto=(v:string,cero=false)=>{const n=centimos(v);necesario(n!==null&&(cero||n>0),"Importe inválido.");return n;};
const fecha=(s:string)=>{necesario(fechaValida(s),"Fecha inválida.");return s;};

export async function gestionarFinanzas(form:FormData):Promise<string> {
  const supabase=await createSupabaseClient();
  const {data,error}=await supabase.auth.getClaims();
  if(error||!data?.claims?.sub)return "Inicia sesión nuevamente.";
  const usuario=data.claims.sub;
  const op=campo(form,"op"),id=campo(form,"id"),account_id=campo(form,"cuenta");
  try{
    if(id)necesario(uuid(id)||op==="categoria-editar");
    // Todos los permisos también son evaluados por RLS, no por campos del cliente.
    const cuentaPropia=async(idCuenta:string)=>{
      necesario(uuid(idCuenta));
      const {data,error}=await supabase.from("accounts").select("id,name,currency,account_type,opened_on,archived_at,user_id").eq("id",idCuenta).eq("user_id",usuario).maybeSingle();
      necesario(!error&&data&&!data.archived_at,"Solo el propietario de una cuenta activa puede gestionar esta operación.");
      return data;
    };
    let resultado:{error:{code?:string;message?:string}|null;data?:unknown};
    if(op==="transferencia"){
      const a=await cuentaPropia(account_id),b=await cuentaPropia(campo(form,"destino"));
      const importe=monto(campo(form,"importe")),recibido=a.currency===b.currency?importe:monto(campo(form,"recibido"));
      const f=fecha(campo(form,"fecha")),desc=campo(form,"descripcion");
      necesario(a.id!==b.id&&a.account_type!=="credit_card"&&f>=a.opened_on&&f>=b.opened_on&&f<=hoyEnLima()&&desc.length<=160,"Origen, destino o fecha no válidos.");
      resultado=await supabase.from("transfers").insert({source_id:a.id,destination_id:b.id,source_cents:importe,destination_cents:recibido,occurred_on:f,description:desc||null});
    }else if(op==="ajuste"){
      const a=await cuentaPropia(account_id);
      const movement_type=campo(form,"tipo"),occurred_on=fecha(campo(form,"fecha")),description=campo(form,"descripcion");
      necesario(["income","expense"].includes(movement_type)&&occurred_on>=a.opened_on&&occurred_on<=hoyEnLima()&&texto(description,160));
      resultado=await supabase.from("balance_adjustments").insert({account_id,movement_type,occurred_on,description,amount_cents:monto(campo(form,"importe"))});
    }else if(op==="notificaciones"){
      resultado=await supabase.from("notification_preferences").upsert({user_id:usuario,enabled:campo(form,"activar")==="true"},{onConflict:"user_id"});
    }else if(op==="eliminar"){
      const tabla=campo(form,"tabla");
      necesario(tablasPlan.some(t=>t===tabla)&&uuid(id));
      resultado=await supabase.from(tabla).delete().eq("id",id).select("id").maybeSingle();
      necesario(resultado.error||resultado.data,"No tienes permiso para eliminar este registro.");
    }else if(op==="categoria"){
      await cuentaPropia(account_id);
      const tipo=campo(form,"tipo"),nombre=campo(form,"nombre");
      necesario(["income","expense"].includes(tipo)&&texto(nombre));
      resultado=await supabase.from("categories").insert({account_id,movement_type:tipo,name:nombre});
    }else if(op==="categoria-editar"){
      const categoria=entero(id),nombre=campo(form,"nombre");
      necesario(categoria>0&&texto(nombre));
      resultado=await supabase.from("categories").update({name:nombre,archived_at:campo(form,"archivada")==="true"?new Date().toISOString():null}).eq("id",categoria).select("id").maybeSingle();
      necesario(resultado.error||resultado.data,"Solo el propietario puede gestionar categorías personalizadas.");
    }else if(op==="presupuesto"){
      await cuentaPropia(account_id);
      const mes=campo(form,"mes"),category_id=entero(campo(form,"categoria"));
      necesario(mesValido(mes)&&category_id>0);
      resultado=await supabase.from("budgets").upsert({account_id,category_id,month:mes+"-01",limit_cents:monto(campo(form,"importe"))},{onConflict:"account_id,category_id,month"});
    }else if(op==="meta"){
      await cuentaPropia(account_id);
      const name=campo(form,"nombre"),target=campo(form,"fecha"),target_cents=monto(campo(form,"importe")),saved_cents=monto(campo(form,"ahorrado")||"0",true);
      necesario(texto(name)&&(!target||fechaValida(target)));
      const valores={account_id,name,target_date:target||null,target_cents,saved_cents};
      resultado=id?await supabase.from("savings_goals").update(valores).eq("id",id).eq("account_id",account_id).select("id").maybeSingle():await supabase.from("savings_goals").insert(valores);
      if(id)necesario(resultado.error||resultado.data,"No se pudo actualizar la meta.");
    }else if(op==="recurrente"){
      await cuentaPropia(account_id);
      const movement_type=campo(form,"tipo"),frequency=campo(form,"frecuencia"),description=campo(form,"nombre"),next_due=fecha(campo(form,"fecha")),category_id=entero(campo(form,"categoria"));
      necesario(["income","expense"].includes(movement_type)&&["weekly","monthly"].includes(frequency)&&texto(description,160)&&category_id>0);
      resultado=await supabase.from("recurring_movements").insert({account_id,movement_type,frequency,description,next_due,category_id,amount_cents:monto(campo(form,"importe")),anchor_day:Number(next_due.slice(8))});
    }else if(op==="confirmar-recurrente"){
      necesario(uuid(id));
      resultado=await supabase.rpc("post_recurring",{p_id:id,p_due:fecha(campo(form,"fecha"))});
    }else if(op==="pausar-recurrente"){
      necesario(uuid(id));
      resultado=await supabase.from("recurring_movements").update({active:campo(form,"activo")==="true"}).eq("id",id).select("id").maybeSingle();
      necesario(resultado.error||resultado.data,"No tienes permiso para modificar esta recurrencia.");
    }else if(op==="prestamo"){
      await cuentaPropia(account_id);
      const name=campo(form,"nombre"),total_cents=monto(campo(form,"importe")),paid_cents=monto(campo(form,"pagado")||"0",true),installment_cents=monto(campo(form,"cuota")),next_due=fecha(campo(form,"fecha"));
      necesario(texto(name)&&paid_cents<=total_cents);
      const valores={account_id,name,total_cents,paid_cents,installment_cents,next_due};
      resultado=id?await supabase.from("loan_plans").update(valores).eq("id",id).eq("account_id",account_id).select("id").maybeSingle():await supabase.from("loan_plans").insert(valores);
      if(id)necesario(resultado.error||resultado.data,"No se pudo actualizar el préstamo.");
    }else if(op==="ciclo"){
      const a=await cuentaPropia(account_id);
      const closing_day=entero(campo(form,"cierre")),due_day=entero(campo(form,"vencimiento"));
      necesario(a.account_type==="credit_card"&&closing_day>=1&&closing_day<=31&&due_day>=1&&due_day<=31);
      resultado=await supabase.from("card_cycles").upsert({account_id,closing_day,due_day},{onConflict:"account_id"});
    }else if(op==="importar"){
      const a=await cuentaPropia(account_id);
      const archivo=form.get("archivo");
      necesario(archivo instanceof File&&archivo.size>0&&archivo.size<=250000,"Selecciona un CSV de hasta 250 KB.");
      const {data:cats,error:err}=await supabase.from("categories").select("id,movement_type,name,account_id,archived_at").or(`account_id.is.null,account_id.eq.${account_id}`).limit(1000);
      necesario(!err&&cats,"No se pudieron cargar las categorías.");
      const filas=validarImportacion(await archivo.text(),a,cats as Categoria[],hoyEnLima());
      resultado=await supabase.from("movements").insert(filas);
    }else return "Operación desconocida.";
    if(resultado.error){
      if(resultado.error.code==="23505")return "Ya existe un registro con esos datos.";
      if(resultado.error.code==="23503")return "El registro está vinculado a otros datos.";
      if(resultado.error.code==="42501")return "No tienes permisos o los datos no cumplen las reglas.";
      return "No se pudo realizar la operación. Revisa los datos y las migraciones.";
    }
    revalidatePath("/mi-cuenta","layout");
    return "";
  }catch(e){return e instanceof Error?e.message:"No se pudo realizar la operación.";}
}
