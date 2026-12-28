import type { Metadata } from "next";
import Image from "next/image";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { createSupabaseClient } from "../../lib/supabase/server";
import { NavegacionCuenta } from "./navegacion";

export const metadata: Metadata = {
  title: "Mi cuenta | Finanzas Personales",
};

async function PanelPrivado({ children }: { children: ReactNode }) {
  await connection();

  const supabase = await createSupabaseClient(false);
  const { data, error } = await supabase.auth.getClaims();

  if (error || !data?.claims?.sub) redirect("/acceso");

  return (
    <div className="min-h-dvh bg-[#eef8f3] text-[#112820] lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]">
      <aside className="bg-[#063d2e] text-white lg:sticky lg:top-0 lg:h-dvh">
        <header className="flex items-center gap-3 px-5 py-4 lg:p-6">
          <Image
            src="/branding/logo-finanzas.png"
            alt=""
            width={40}
            height={40}
            className="size-10 rounded-lg"
          />
          <span className="font-semibold leading-tight">Finanzas Personales</span>
        </header>

        <NavegacionCuenta />
      </aside>

      <main className="mx-auto w-full max-w-7xl px-4 pb-44 pt-6 sm:px-8 lg:px-10 lg:py-10">
        {children}
      </main>
    </div>
  );
}

export default function MiCuentaLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<p role="status" className="p-6">Verificando sesión…</p>}>
      <PanelPrivado>{children}</PanelPrivado>
    </Suspense>
  );
}
