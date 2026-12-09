import { LogOut, Pencil, UserRound } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { createSupabaseClient } from "../../../lib/supabase/server";
import { cerrarSesion } from "../../acceso/actions";
import { guardarPerfil } from "./actions";

const ruta = "/mi-cuenta/perfil";

const secundario =
  "inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-emerald-800 px-4 font-semibold text-emerald-900 hover:bg-emerald-50 sm:w-auto";

const campo =
  "mt-2 min-h-11 w-full rounded-xl border border-emerald-900/25 bg-white px-3 text-base read-only:bg-slate-100";

const mensajes = new Map([
  ["guardado", "Cambios guardados."],
  ["nombre", "El nombre admite hasta 100 caracteres."],
  ["telefono", "Revisa el formato del número de teléfono."],
  ["correo", "Ingresa un correo válido y distinto al de acceso."],
  ["error", "No se pudo guardar el perfil. Inténtalo de nuevo."],
]);

type Params = Promise<{
  modo?: string | string[];
  estado?: string | string[];
}>;

function fotoGoogle(valor: unknown) {
  if (typeof valor !== "string") return null;

  try {
    const url = new URL(valor);
    return url.origin === "https://lh3.googleusercontent.com" ? url.href : null;
  } catch {
    return null;
  }
}

async function Perfil({ searchParams }: { searchParams: Params }) {
  await connection();

  const supabase = await createSupabaseClient(false);
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) redirect("/acceso");

  const { modo, estado } = await searchParams;
  const editando = modo === "editar";
  const mensaje = typeof estado === "string" ? mensajes.get(estado) : undefined;
  const datos = user.user_metadata;

  const nombre =
    typeof datos.profile_name === "string"
      ? datos.profile_name
      : typeof datos.full_name === "string"
        ? datos.full_name
        : typeof datos.name === "string"
          ? datos.name
          : "";

  const correo = user.email ?? "";
  const telefono = typeof datos.contact_phone === "string" ? datos.contact_phone : "";
  const alternativo = typeof datos.recovery_email === "string" ? datos.recovery_email : "";
  const foto = fotoGoogle(datos.avatar_url ?? datos.picture);

  return (
    <div className="max-w-4xl space-y-5">
      <h1 className="text-3xl font-bold tracking-tight">
        {editando ? "Editar perfil" : "Perfil"}
      </h1>

      {mensaje && (
        <p role="status" className="text-sm font-medium text-emerald-950">
          {mensaje}
        </p>
      )}

      <section
        aria-label="Perfil personal"
        className="space-y-5 rounded-2xl border border-emerald-900/10 bg-white p-5 sm:p-6"
      >
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-4">
            <div className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-full bg-emerald-100 text-emerald-800">
              {foto ? (
                <Image
                  src={foto}
                  alt=""
                  width={64}
                  height={64}
                  unoptimized
                  referrerPolicy="no-referrer"
                  className="size-full object-cover"
                />
              ) : (
                <UserRound aria-hidden="true" className="size-8" />
              )}
            </div>

            {nombre && (
              <h2 className="break-words text-xl font-bold sm:text-2xl">
                {nombre}
              </h2>
            )}
          </div>

          {!editando && (
            <Link href={`${ruta}?modo=editar`} className={secundario}>
              <Pencil aria-hidden="true" className="size-4" />
              Editar perfil
            </Link>
          )}
        </header>

        {editando ? (
          <form action={guardarPerfil} className="grid gap-4 sm:grid-cols-2">
            <label className="text-sm font-medium">
              Nombre
              <input
                name="nombre"
                autoComplete="name"
                defaultValue={nombre}
                maxLength={100}
                className={campo}
              />
            </label>

            <label className="text-sm font-medium">
              Correo de acceso
              <input type="email" value={correo} readOnly className={campo} />
            </label>

            <label className="text-sm font-medium">
              Número de teléfono
              <input
                name="telefono"
                type="tel"
                autoComplete="tel"
                defaultValue={telefono}
                maxLength={25}
                className={campo}
              />
            </label>

            <label className="text-sm font-medium">
              Correo de recuperación
              <input
                name="correoAlternativo"
                type="email"
                defaultValue={alternativo}
                maxLength={254}
                aria-describedby="ayuda-recuperacion"
                className={campo}
              />
              <span id="ayuda-recuperacion" className="mt-2 block font-normal text-slate-600">
                Se guarda como contacto alternativo. La recuperación aún no está habilitada.
              </span>
            </label>

            <div className="flex flex-col gap-2 sm:col-span-2 sm:flex-row">
              <button
                type="submit"
                className="min-h-11 rounded-xl bg-emerald-800 px-4 font-semibold text-white hover:bg-emerald-900"
              >
                Guardar cambios
              </button>
              <Link href={ruta} className={secundario}>Cancelar</Link>
            </div>
          </form>
        ) : (
          <dl className="divide-y divide-emerald-900/10 rounded-xl border border-emerald-900/10">
            {[
              ["Correo de acceso", correo],
              ["Número de teléfono", telefono],
              ["Correo de recuperación", alternativo],
            ].map(([etiqueta, valor]) => (
              <div
                key={etiqueta}
                className="grid gap-1 px-4 py-3 sm:grid-cols-[13rem_minmax(0,1fr)]"
              >
                <dt className="text-sm font-semibold">{etiqueta}</dt>
                <dd className="min-h-5 break-words text-sm text-slate-700">{valor}</dd>
              </div>
            ))}
          </dl>
        )}
      </section>

      {!editando && (
        <form action={cerrarSesion}>
          <button type="submit" className={secundario}>
            <LogOut aria-hidden="true" className="size-4" />
            Cerrar sesión
          </button>
        </form>
      )}
    </div>
  );
}

export default function PerfilPage({ searchParams }: { searchParams: Params }) {
  return (
    <Suspense fallback={<p role="status">Cargando perfil…</p>}>
      <Perfil searchParams={searchParams} />
    </Suspense>
  );
}