import { createSupabaseClient } from "../../lib/supabase/server";
import { tablasPlan, type Planificacion } from "./gestion-modelo";

export async function cargarPlan(): Promise<Planificacion> {
  const supabase=await createSupabaseClient(false);
  const {data,error}=await supabase.auth.getClaims();
  if(error || !data?.claims?.sub) throw new Error("Sesión no válida.");
  const entradas=await Promise.all(tablasPlan.map(async tabla=>{
    const filas:unknown[]=[];
    for(let inicio=0;;inicio+=500) {
      const {data,error}=await supabase.from(tabla).select("*").order("id").range(inicio,inicio+499);
      if(error || !data) throw new Error("No se pudo cargar "+tabla+".");
      filas.push(...data);
      if(data.length<500) break;
    }
    return [tabla,filas] as const;
  }));
  return Object.fromEntries(entradas) as Planificacion;
}

export async function cargarPreferenciaNotificaciones():Promise<boolean>{
  const supabase=await createSupabaseClient(false);
  const {data,error}=await supabase.from("notification_preferences").select("enabled").maybeSingle();
  if(error)throw new Error("No se pudieron cargar las preferencias de correo.");
  return data?.enabled??false;
}
