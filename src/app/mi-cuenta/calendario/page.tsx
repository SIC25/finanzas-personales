import { Suspense } from "react";
import { connection } from "next/server";
import { createSupabaseClient } from "../../../lib/supabase/server";
import { cargarDatosFinanzas } from "../datos-finanzas";
import { cargarPlan } from "../gestion-datos";
import { hoyEnLima } from "../finanzas";
import { CalendarioPanel } from "./panel";
import type { Manual } from "./modelo";

async function Contenido(){
  await connection();
  const datos=await cargarDatosFinanzas(false);
  const plan=datos.planificacionDisponible?await cargarPlan():null;
  const supabase=await createSupabaseClient(false);
  const manuales:Manual[]=[];
  let manualDisponible=true;
  for(let inicio=0;;inicio+=500){
    const {data,error}=await supabase.from("calendar_events").select("id,account_id,title,notes,due_on,kind,amount_cents,currency,completed").order("id").range(inicio,inicio+499);
    if(error&&inicio===0&&["42P01","PGRST205"].includes(error.code)){manualDisponible=false;break;}
    if(error||!data)throw new Error("No se pudieron cargar los recordatorios.");
    manuales.push(...data as Manual[]);
    if(data.length<500)break;
  }
  const {cuentas,movimientos,prestamos,cuotasPrestamo,pagosPrestamo,aplicacionesPrestamo,deudas,abonosDeuda,estadosTarjeta}=datos;
  const tarjetas=new Set(cuentas.filter(c=>c.account_type==="credit_card").map(c=>c.id));
  const faltantes=[!datos.planificacionDisponible&&"Gestión",!datos.prestamosDisponibles&&"Préstamos",!datos.deudasDisponibles&&"Deudas",!datos.tarjetasAvanzadasDisponibles&&"Tarjetas"].filter(Boolean).join(", ");
  return <CalendarioPanel hoy={hoyEnLima()} manualDisponible={manualDisponible} faltantes={faltantes}
    fuentes={{cuentas,movimientos:movimientos.filter(m=>tarjetas.has(m.account_id)),plan,prestamos,cuotas:cuotasPrestamo,pagos:pagosPrestamo,aplicaciones:aplicacionesPrestamo,deudas,abonos:abonosDeuda,estados:estadosTarjeta,manuales}}/>;
}
export default function CalendarioPage(){return <Suspense fallback={<p role="status">Cargando calendario…</p>}><Contenido/></Suspense>;}
