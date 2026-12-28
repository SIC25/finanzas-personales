import { Suspense } from "react";
import { connection } from "next/server";
import { cargarDatosFinanzas } from "../datos-finanzas";
import { hoyEnLima } from "../finanzas";
import { DeudasPanel } from "./panel";
async function Contenido(){
 await connection();
 const {cuentas,movimientos,categorias,deudas,abonosDeuda,deudasDisponibles}=await cargarDatosFinanzas();
 if(!deudasDisponibles)return <section className="rounded-2xl bg-white p-5"><h1 className="text-2xl font-bold">Deudas pendientes</h1><p className="mt-3">Aplica la migración de deudas pendientes en Supabase para habilitar esta sección.</p></section>;
 return <DeudasPanel cuentas={cuentas} movimientos={movimientos} categorias={categorias} deudas={deudas} pagos={abonosDeuda} hoy={hoyEnLima()}/>;
}
export default function DeudasPage(){return <Suspense fallback={<p role="status">Cargando deudas…</p>}><Contenido/></Suspense>;}
