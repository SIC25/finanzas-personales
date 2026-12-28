import { Suspense } from "react";
import { connection } from "next/server";
import Link from "next/link";
import { cargarDatosFinanzas } from "../datos-finanzas";
import { cargarPlan, cargarPreferenciaNotificaciones } from "../gestion-datos";
import { hoyEnLima } from "../finanzas";
import { GestionPanel } from "./panel";

async function Contenido(){
  await connection();
  const {cuentas,movimientos,categorias,planificacionDisponible,prestamos,pagosPrestamo,deudas,abonosDeuda}=await cargarDatosFinanzas();
  if(!planificacionDisponible)return <section className="space-y-3 rounded-2xl bg-white p-6"><h1 className="text-2xl font-bold">Gestión financiera</h1><p>Aplica la migración de operaciones y planificación en Supabase para habilitar las funciones.</p><Link href="/mi-cuenta">Volver al resumen</Link></section>;
  const [plan,notificaciones]=await Promise.all([cargarPlan(),cargarPreferenciaNotificaciones()]);
  return <GestionPanel cuentas={cuentas} movimientos={movimientos} categorias={categorias} plan={plan} prestamos={prestamos} pagosPrestamo={pagosPrestamo} deudas={deudas} abonosDeuda={abonosDeuda} hoy={hoyEnLima()} notificaciones={notificaciones}/>;
}
export default function GestionPage(){return <Suspense fallback={<p role="status">Cargando gestión…</p>}><Contenido/></Suspense>;}
