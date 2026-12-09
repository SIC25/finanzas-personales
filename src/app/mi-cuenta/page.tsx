import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { createSupabaseClient } from "../../lib/supabase/server";
import { cerrarSesion } from "../acceso/actions";

export const metadata: Metadata = {
  title: "Mi cuenta | Finanzas Personales",
};

async function SesionPrivada() {
  await connection();

  const supabase = await createSupabaseClient(false);
  const { data, error } = await supabase.auth.getClaims();

  if (error || !data?.claims?.sub) {
    redirect("/acceso");
  }

  return (
    <div className="mt-5">
      <p className="font-medium text-emerald-900">Sesión activa</p>

      {data.claims.email && (
        <p className="mt-1 break-all text-slate-700">
          {data.claims.email}
        </p>
      )}

      <form action={cerrarSesion} className="mt-6">
        <button
          type="submit"
          className="min-h-12 rounded-xl bg-[#00633d] px-5 font-semibold text-white hover:bg-[#004e30] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700"
        >
          Cerrar sesión
        </button>
      </form>
    </div>
  );
}

export default function MiCuentaPage() {
  return (
    <main className="min-h-dvh bg-[#eef8f3] px-6 py-10 text-[#112820]">
      <section className="mx-auto max-w-xl rounded-2xl border border-emerald-900/10 bg-white p-6 sm:p-8">
        <h1 className="text-3xl font-bold tracking-tight">Mi cuenta</h1>

        <Suspense
          fallback={<p role="status" className="mt-4">Verificando sesión…</p>}
        >
          <SesionPrivada />
        </Suspense>
      </section>
    </main>
  );
}