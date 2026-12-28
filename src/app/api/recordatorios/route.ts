import { createClient } from "@supabase/supabase-js";
import { timingSafeEqual } from "node:crypto";

export async function GET(request:Request){
  const secret=process.env.CRON_SECRET;
  const esperado=Buffer.from("Bearer "+(secret??"")),recibido=Buffer.from(request.headers.get("authorization")??"");
  if(!secret||esperado.length!==recibido.length||!timingSafeEqual(esperado,recibido)) return Response.json({error:"No autorizado"},{status:401});
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL,service=process.env.SUPABASE_SERVICE_ROLE_KEY,key=process.env.RESEND_API_KEY,from=process.env.REMINDER_FROM_EMAIL,app=process.env.APP_URL;
  if(!url||!service||!key||!from||!app)return Response.json({error:"Configura el servicio de recordatorios."},{status:503});
  const supabase=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data,error}=await supabase.rpc("claim_finance_notifications");
  if(error||!data)return Response.json({error:"No se pudieron obtener avisos."},{status:500});
  let enviados=0,fallidos=0;
  const enlace=new URL("/mi-cuenta/gestion",app).href;
  for(const fila of data as {user_id:string;email:string}[]){
    try{
      const r=await fetch("https://api.resend.com/emails",{method:"POST",headers:{Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify({from,to:[fila.email],subject:"Tienes avisos en Finanzas Personales",text:"Tienes recordatorios de gestión financiera. Consulta los detalles en tu cuenta: "+enlace}),signal:AbortSignal.timeout(10000)});
      if(r.ok)enviados++;else fallidos++;
    }catch{fallidos++;}
  }
  return Response.json({enviados,fallidos},{status:fallidos?502:200});
}
