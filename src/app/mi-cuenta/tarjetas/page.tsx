import { Suspense } from "react";
import { connection } from "next/server";
import Link from "next/link";
import { cargarDatosFinanzas } from "../datos-finanzas";
import { cargarPlan } from "../gestion-datos";
import { hoyEnLima } from "../finanzas";
import { TarjetasPanel } from "./panel";

type Params=Promise<{cuenta?:string|string[]}>;
async function Contenido({params}:{params:Params}){
  await connection();
  const solicitud=await params;
  const {cuentas,movimientos,categorias,comprasCuotas,estadosTarjeta,tarjetasAvanzadasDisponibles}=await cargarDatosFinanzas();
  if(!tarjetasAvanzadasDisponibles)return <section className="rounded-2xl bg-white p-5 space-y-3"><h1 className="text-2xl font-bold">Tarjetas de crédito</h1><p>Aplica la migración de tarjetas avanzadas en Supabase para utilizar esta sección.</p><Link href="/mi-cuenta/cuentas" className="font-semibold underline">Ir a cuentas</Link></section>;
  const plan=await cargarPlan();
  const tarjetas=cuentas.filter(c=>c.account_type==="credit_card"&&!c.archived_at);
  return <TarjetasPanel cuentas={tarjetas} movimientos={movimientos.filter(m=>tarjetas.some(c=>c.id===m.account_id))} categorias={categorias} compras={comprasCuotas} estados={estadosTarjeta}
    ciclos={plan.card_cycles} hoy={hoyEnLima()} inicial={typeof solicitud.cuenta==="string"?solicitud.cuenta:""}/>;
}
export default function TarjetasPage({searchParams}:{searchParams:Params}){return <Suspense fallback={<p role="status">Cargando tarjetas…</p>}><Contenido params={searchParams}/></Suspense>;}
