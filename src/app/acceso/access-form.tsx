"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { useFormStatus } from "react-dom";
import { autenticar } from "./actions";
import { continuarConGoogle } from "./google";

const foco = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700";
const campo = `mt-2 h-12 w-full rounded-xl border border-[#81958b] bg-white px-4 text-base placeholder:text-slate-500 ${foco}`;

function BotonGoogle() {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      disabled={pending}
      className={`flex min-h-12 w-full items-center justify-center gap-3 rounded-xl border border-[#81958b] bg-white px-4 font-semibold hover:bg-emerald-50 disabled:opacity-60 ${foco}`}
    >
      <Image src="/branding/google-g.svg" alt="" width={20} height={20} />
      {pending ? "Conectando con Google…" : "Continuar con Google"}
    </button>
  );
}

function BotonCorreo({ registro }: { registro: boolean }) {
  const { pending } = useFormStatus();
  const texto = registro ? "Crear cuenta" : "Iniciar sesión";
  const textoPendiente = registro ? "Creando cuenta…" : "Iniciando sesión…";

  return (
    <button
      type="submit"
      disabled={pending}
      className={`min-h-12 w-full rounded-xl bg-[#00633d] px-4 font-semibold text-white hover:bg-[#004e30] disabled:opacity-60 ${foco}`}
    >
      {pending ? textoPendiente : texto}
    </button>
  );
}

export function AccessForm({
  registro,
  mensaje,
}: {
  registro: boolean;
  mensaje?: string;
}) {
  const [visible, setVisible] = useState(false);

  return (
    <>
      <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">
        {registro ? "Crea tu cuenta" : "Inicia sesión"}
      </h1>

      {mensaje && (
        <p role="status" className="mt-4 rounded-xl border border-emerald-900/20 bg-white px-4 py-3 text-sm">
          {mensaje}
        </p>
      )}

      <form action={continuarConGoogle} className="mt-6">
        <BotonGoogle />
      </form>

      <div className="my-5 flex items-center gap-3 text-sm text-[#3d554a]">
        <span className="h-px flex-1 bg-[#a5b8ad]" />
        <span>o con tu correo</span>
        <span className="h-px flex-1 bg-[#a5b8ad]" />
      </div>

      <form action={autenticar} className="grid gap-4">
        <input type="hidden" name="accion" value={registro ? "registro" : "ingreso"} />

        <div>
          <label htmlFor="email" className="font-semibold">
            Correo electrónico
          </label>
          <input
            id="email"
            className={campo}
            name="email"
            type="email"
            autoComplete="email"
            placeholder="Tu correo electrónico"
            required
          />
        </div>

        <div>
          <label htmlFor="password" className="font-semibold">
            Contraseña
          </label>
          <div className="relative">
            <input
              id="password"
              className={`${campo} pr-24`}
              name="password"
              type={visible ? "text" : "password"}
              autoComplete={registro ? "new-password" : "current-password"}
              minLength={registro ? 8 : undefined}
              placeholder="Tu contraseña"
              required
            />
            <button
              type="button"
              aria-controls="password"
              onClick={() => setVisible((valor) => !valor)}
              className={`absolute bottom-0 right-1 h-12 rounded-lg px-3 text-sm font-semibold text-emerald-800 ${foco}`}
            >
              {visible ? "Ocultar" : "Mostrar"}
            </button>
          </div>
          {registro && <p className="mt-2 text-sm text-[#3d554a]">Usa al menos 8 caracteres.</p>}
        </div>

        {!registro && <Link href="/recuperar" className="text-sm font-semibold text-emerald-800 underline">¿Olvidaste tu contraseña?</Link>}
        <BotonCorreo registro={registro} />
      </form>

      <p className="mt-6 text-center text-sm">
        {registro ? "¿Ya tienes cuenta?" : "¿No tienes cuenta?"}{" "}
        <Link
          href={registro ? "/acceso" : "/acceso?modo=registro"}
          className={`rounded-sm font-semibold text-[#00633d] underline underline-offset-4 ${foco}`}
        >
          {registro ? "Iniciar sesión" : "Crear cuenta"}
        </Link>
      </p>
    </>
  );
}
