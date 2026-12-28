import { Suspense } from "react";
import { connection } from "next/server";
import { cargarDatosFinanzas } from "../datos-finanzas";
import { hoyEnLima } from "../finanzas";
import { PrestamosPanel } from "./panel";
async function Contenido(){
 await connection();
 const {cuentas,prestamos,cuotasPrestamo,pagosPrestamo,aplicacionesPrestamo,prestamosDisponibles}=await cargarDatosFinanzas(false);
 if(!prestamosDisponibles)return <section className="rounded-2xl bg-white p-5"><h1 className="text-2xl font-bold">Préstamos otorgados</h1><p className="mt-3">Aplica la migración de préstamos otorgados en Supabase para habilitar esta sección.</p></section>;
 return <PrestamosPanel cuentas={cuentas} prestamos={prestamos} cuotas={cuotasPrestamo} pagos={pagosPrestamo} aplicaciones={aplicacionesPrestamo} hoy={hoyEnLima()}/>;
}
export default function PrestamosPage(){return <Suspense fallback={<p role="status">Cargando préstamos…</p>}><Contenido/></Suspense>;}
