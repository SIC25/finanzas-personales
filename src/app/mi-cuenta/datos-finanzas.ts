import { redirect } from "next/navigation";
import { createSupabaseClient } from "../../lib/supabase/server";
import type { Cuenta, Categoria, Movimiento, MiembroCuenta, InvitacionCuenta } from "./finanzas";

export async function cargarDatosFinanzas(incluirCategorias = true, incluirGestion = false) {
  const supabase = await createSupabaseClient(false);
  const { data, error } = await supabase.auth.getClaims();
  if (error || !data?.claims?.sub) redirect("/acceso");

  const usuario = data.claims.sub;
  const filas: (Omit<Cuenta, "access_role" | "is_shared"> & { user_id: string })[] = [];
  const miembros: MiembroCuenta[] = [];
  const invitaciones: InvitacionCuenta[] = [];
  let compartirDisponible = true;
  let limitesDisponibles = true;
  let historicosDisponibles = true;

  for (let inicio = 0; ; inicio += 500) {
    const { data, error } = await supabase.from("account_members")
      .select("account_id,member_id,member_email,role")
      .order("account_id").order("member_id").range(inicio, inicio + 499);
    if (error) {
      // Permite usar el MVP anterior hasta aplicar la nueva migración (atómica).
      if (inicio === 0 && ["42P01", "PGRST205"].includes(error.code)) {
        compartirDisponible = false;
        break;
      }
      throw new Error("No se pudieron cargar los accesos de las cuentas.");
    }
    miembros.push(...(data as MiembroCuenta[]));
    if (data.length < 500) break;
  }

  if (incluirGestion && compartirDisponible) {
    for (let inicio = 0; ; inicio += 500) {
      const { data, error } = await supabase.from("account_invitations")
        .select("id,account_id,account_name,email,role,expires_at")
        .order("id").range(inicio, inicio + 499);
      if (error) throw new Error("No se pudieron cargar las invitaciones.");
      invitaciones.push(...(data as InvitacionCuenta[]));
      if (data.length < 500) break;
    }
  }
  const movimientos: Movimiento[] = [];
  for (let inicio = 0; ; inicio += 500) {
    const columnas = "id,user_id,name,purpose,account_type,custom_type,currency,opening_balance_cents,opened_on,archived_at";
    const consultar = (incluirLimite: boolean) => supabase.from("accounts")
      .select(incluirLimite ? columnas + ",credit_limit_cents" : columnas)
      .order("created_at", { ascending: false }).order("id")
      .range(inicio, inicio + 499);
    let { data, error } = await consultar(limitesDisponibles);
    if (error && inicio === 0 && ["42703", "PGRST204"].includes(error.code)) {
      limitesDisponibles = false;
      ({ data, error } = await consultar(false));
    }
    if (error || !data) throw new Error("No se pudieron cargar las cuentas.");
    filas.push(...(data as unknown as typeof filas).map(fila => ({
      ...fila, credit_limit_cents: fila.credit_limit_cents ?? null,
    })));
    if (data.length < 500) break;
  }

  const accesos = new Map(miembros.filter(m => m.member_id === usuario).map(m => [m.account_id, m.role]));
  const compartidas = new Set(miembros.map(m => m.account_id));
  const cuentas: Cuenta[] = filas.flatMap(({ user_id, ...cuenta }) => {
    const access_role = user_id === usuario ? "owner" : accesos.get(cuenta.id);
    return access_role ? [{ ...cuenta, access_role, is_shared: compartidas.has(cuenta.id) || access_role !== "owner" }] : [];
  });

  for (let inicio = 0; ; inicio += 500) {
    const columnas = "id,account_id,category_id,movement_type,amount_cents,occurred_on,description";
    const consultar = (incluirMarca: boolean) => supabase.from("movements")
      .select(incluirMarca ? columnas + ",affects_balance" : columnas)
      .order("occurred_on", { ascending: false })
      .order("created_at", { ascending: false }).order("id")
      .range(inicio, inicio + 499);
    let { data, error } = await consultar(historicosDisponibles);
    if (error && inicio === 0 && ["42703", "PGRST204"].includes(error.code)) {
      historicosDisponibles = false;
      ({ data, error } = await consultar(false));
    }
    if (error || !data) throw new Error("No se pudieron cargar los movimientos.");
    movimientos.push(...(data as unknown as Movimiento[]).map(m => ({
      ...m, affects_balance: m.affects_balance ?? true,
    })));
    if (data.length < 500) break;
  }

  let categorias: Categoria[] = [];
  if (incluirCategorias) {
    const { data, error } = await supabase.from("categories")
      .select("id,movement_type,name").order("id");
    if (error) throw new Error("No se pudieron cargar las categorías.");
    categorias = data as Categoria[];
  }

  const propias = new Set(cuentas.filter(c => c.access_role === "owner").map(c => c.id));
  return {
    cuentas, movimientos, categorias, compartirDisponible, limitesDisponibles, historicosDisponibles,
    miembros: miembros.filter(m => propias.has(m.account_id)),
    invitacionesPropias: invitaciones.filter(i => propias.has(i.account_id)),
    invitacionesRecibidas: invitaciones.filter(i => !propias.has(i.account_id)),
  };
}
