import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { createSupabaseClient } from "../../../lib/supabase/server";
import { CuentasPanel } from "../cuentas-panel";
import { MovimientosPanel } from "../movimientos-panel";
import {
  hoyEnLima,
  type Cuenta,
  type Categoria,
  type Movimiento,
} from "../finanzas";

export function generateStaticParams() {
  return [{ seccion: "movimientos" }, { seccion: "cuentas" }];
}

async function Datos({ seccion }: { seccion: string }) {
  await connection();

  const supabase = await createSupabaseClient(false);
  const { data, error } = await supabase.auth.getClaims();

  if (error || !data?.claims?.sub) redirect("/acceso");

  const lista: Cuenta[] = [];

  for (let inicio = 0; ; inicio += 500) {
    const { data, error } = await supabase
      .from("accounts")
      .select(
        "id,name,purpose,account_type,custom_type,currency,opening_balance_cents,opened_on,archived_at"
      )
      .order("created_at", { ascending: false })
      .order("id")
      .range(inicio, inicio + 499);

    if (error) {
      throw new Error("No se pudieron cargar las cuentas.");
    }

    lista.push(...(data as Cuenta[]));

    if (data.length < 500) break;
  }

  if (seccion === "cuentas") {
    return (
      <CuentasPanel cuentas={lista.filter(c => !c.archived_at)} />
    );
  }

  const categorias = await supabase
    .from("categories")
    .select("id,movement_type,name")
    .order("id");

  if (categorias.error) {
    throw new Error("No se pudieron cargar las categorías.");
  }

  const movimientos: Movimiento[] = [];

  for (let inicio = 0; ; inicio += 500) {
    const { data, error } = await supabase
      .from("movements")
      .select(
        "id,account_id,category_id,movement_type,amount_cents,occurred_on,description"
      )
      .order("occurred_on", { ascending: false })
      .order("created_at", { ascending: false })
      .order("id")
      .range(inicio, inicio + 499);

    if (error) {
      throw new Error("No se pudieron cargar los movimientos.");
    }

    movimientos.push(...(data as Movimiento[]));

    if (data.length < 500) break;
  }

  return (
    <MovimientosPanel
      hoy={hoyEnLima()}
      cuentas={lista}
      categorias={categorias.data as Categoria[]}
      movimientos={movimientos}
    />
  );
}

export default async function SeccionPage({
  params,
}: {
  params: Promise<{ seccion: string }>;
}) {
  const { seccion } = await params;

  if (seccion !== "cuentas" && seccion !== "movimientos") {
    notFound();
  }

  return (
    <Suspense fallback={<p role="status">Cargando información…</p>}>
      <Datos seccion={seccion} />
    </Suspense>
  );
}