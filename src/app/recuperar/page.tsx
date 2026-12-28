import { Suspense } from "react";
import Link from "next/link";
import { solicitarRecuperacion,cambiarContrasena } from "./actions";

type Params=Promise<{modo?:string;estado?:string}>;
async function Form({params}:{params:Params}){
  const {modo}=await params;
  const nuevo=modo==="nueva";
  const campo="mt-1 min-h-12 w-full rounded-xl border border-emerald-900/20 px-4";
  return <section className="w-full max-w-md space-y-5 rounded-2xl bg-white p-6 shadow-sm"><h1 className="text-2xl font-bold">{nuevo?"Nueva contraseña":"Recuperar acceso"}</h1>
    <form action={nuevo?cambiarContrasena:solicitarRecuperacion} className="space-y-4">
      {nuevo?<><label className="block text-sm font-medium">Contraseña nueva<input type="password" name="password" autoComplete="new-password" minLength={8} maxLength={128} required className={campo}/></label><label className="block text-sm font-medium">Confirma contraseña<input type="password" name="confirmacion" autoComplete="new-password" minLength={8} maxLength={128} required className={campo}/></label></>:<label className="block text-sm font-medium">Correo de inicio de sesión<input type="email" name="email" autoComplete="email" maxLength={254} required className={campo}/></label>}
      <button className="min-h-12 w-full rounded-xl bg-emerald-800 font-semibold text-white">{nuevo?"Guardar contraseña":"Enviar enlace"}</button>
    </form>
    <Link className="text-sm font-semibold text-emerald-800 underline" href="/acceso">Volver a iniciar sesión</Link>
  </section>;
}
export default function RecuperarPage({searchParams}:{searchParams:Params}){return <main className="grid min-h-dvh place-items-center bg-[#eef8f3] p-4"><Suspense fallback={<p> Cargando… </p>}><Form params={searchParams}/></Suspense></main>;}
