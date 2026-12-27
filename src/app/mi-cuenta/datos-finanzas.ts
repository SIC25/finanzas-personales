import { redirect } from "next/navigation";
import { createSupabaseClient } from "../../lib/supabase/server";
import type { Cuenta, Categoria, Movimiento } from "./finanzas";

export async function cargarDatosFinanzas(incluirCategorias = true) {
  const supabase = await createSupabaseClient(false);
  const { data, error } = await supabase.auth.getClaims();
  if (error || !data?.claims?.sub) redirect("/acceso");

  const cuentas: Cuenta[] = [];
  const movimientos: Movimiento[] = [];
  for (let inicio = 0; ; inicio += 500) {
    const { data, error } = await supabase.from("accounts")
      .select("id,name,purpose,account_type,custom_type,currency,opening_balance_cents,opened_on,archived_at")
      .order("created_at", { ascending: false }).order("id")
      .range(inicio, inicio + 499);
    if (error) throw new Error("No se pudieron cargar las cuentas.");
    cuentas.push(...(data as Cuenta[]));
    if (data.length < 500) break;
  }

  for (let inicio = 0; ; inicio += 500) {
    const { data, error } = await supabase.from("movements")
      .select("id,account_id,category_id,movement_type,amount_cents,occurred_on,description")
      .order("occurred_on", { ascending: false })
      .order("created_at", { ascending: false }).order("id")
      .range(inicio, inicio + 499);
    if (error) throw new Error("No se pudieron cargar los movimientos.");
    movimientos.push(...(data as Movimiento[]));
    if (data.length < 500) break;
  }

  let categorias: Categoria[] = [];
  if (incluirCategorias) {
    const { data, error } = await supabase.from("categories")
      .select("id,movement_type,name").order("id");
    if (error) throw new Error("No se pudieron cargar las categorías.");
    categorias = data as Categoria[];
  }

  return { cuentas, movimientos, categorias };
}
