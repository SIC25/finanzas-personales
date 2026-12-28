import type { Metadata } from "next";
import Image from "next/image";
import { Suspense } from "react";
import { AccessForm } from "./access-form";

export const metadata: Metadata = {
  title: "Acceso | Finanzas Personales",
};

type SearchParams = Promise<{
  modo?: string | string[];
  estado?: string | string[];
}>;

const mensajes = new Map([
  ["recuperado", "Contraseña actualizada. Inicia sesión con tu nueva contraseña."],
  ["datos", "Revisa el correo y la contraseña."],
  ["registro-error", "No se pudo crear la cuenta. Inténtalo de nuevo."],
  ["ingreso-error", "Revisa tus datos y confirma tu correo antes de ingresar."],
  ["correo", "Revisa tu correo para confirmar el registro."],
  ["confirmacion-error", "El enlace de confirmación no es válido o ya venció."],
  ["sesion", "Inicio de sesión correcto."],
  ["salida", "Sesión cerrada."],
  ["salida-error", "No se pudo cerrar la sesión. Inténtalo de nuevo."],
  ["google-error", "No se pudo continuar con Google. Inténtalo de nuevo."],
]);

async function ContenidoAcceso({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const { modo, estado } = await searchParams;
  const registro = modo === "registro" || estado === "registro-error";
  const mensaje = typeof estado === "string" ? mensajes.get(estado) : undefined;

  return (
    <AccessForm
      key={registro ? "registro" : "ingreso"}
      registro={registro}
      mensaje={mensaje}
    />
  );
}

export default function AccesoPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  return (
    <main className="min-h-dvh bg-[#eef8f3] text-[#112820] lg:grid lg:grid-cols-[52%_48%]">
      <header className="relative isolate flex min-h-48 flex-col justify-start overflow-hidden bg-[radial-gradient(ellipse_at_bottom_right,#079764,#033f2e_65%,#022c20)] px-6 pb-9 pt-6 text-white lg:min-h-dvh lg:px-[clamp(2.5rem,5vw,6rem)] lg:pb-10 lg:pt-12">
        <div className="relative z-10 flex w-fit items-center gap-3 font-bold leading-tight lg:gap-4 lg:text-xl">
          <Image
            src="/branding/logo-finanzas.png"
            alt=""
            width={64}
            height={64}
            className="size-12 rounded-xl lg:size-16"
          />
          <span>
            Finanzas
            <br />
            Personales
          </span>
        </div>

        <div className="relative z-10 mt-[clamp(2.5rem,7vh,5rem)] hidden lg:block">
          <p className="max-w-2xl text-5xl font-bold leading-[1.05] tracking-tight xl:text-6xl">
            Tus finanzas, en un solo lugar
          </p>
          <p className="mt-5 max-w-md text-lg leading-relaxed text-emerald-50">
            Organiza tus cuentas, movimientos y presupuesto.
          </p>
        </div>

        <div className="pointer-events-none absolute bottom-8 right-3 aspect-[3/2] w-[43%] max-w-48 lg:static lg:mx-auto lg:mt-auto lg:w-full lg:max-w-2xl">
          <div className="relative h-full w-full">
            <Image
              src="/branding/billetera-esmeralda.png"
              alt=""
              fill
              sizes="(min-width: 1024px) 45vw, 43vw"
              className="object-contain"
            />
          </div>
        </div>
      </header>

      <section className="relative -mt-5 rounded-t-[2rem] bg-[#eef8f3] px-6 pb-10 pt-8 sm:px-10 lg:mt-0 lg:grid lg:place-items-center lg:rounded-none lg:py-12">
        <div className="mx-auto w-full max-w-md">
          <Suspense fallback={<p role="status">Cargando acceso…</p>}>
            <ContenidoAcceso searchParams={searchParams} />
          </Suspense>
        </div>
      </section>
    </main>
  );
}
