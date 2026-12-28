import { redirect } from "next/navigation";
import { createSupabaseClient } from "../../lib/supabase/server";
import type { Cuenta, Categoria, Movimiento, MiembroCuenta, InvitacionCuenta } from "./finanzas";
import type { Prestamo, Cuota, Pago, Aplicacion } from "./prestamos-modelo";
import type { Deuda, AbonoDeuda, AsignacionDeuda } from "./deudas-modelo";
import type { CompraCuotas, EstadoCuentaTarjeta } from "./tarjetas-modelo";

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

  let planificacionDisponible = true;
  for (let inicio = 0; ; inicio += 500) {
    const { data, error } = await supabase.rpc("transfer_legs").order("occurred_on", { ascending: false }).order("id").range(inicio, inicio + 499);
    if (error && inicio === 0 && ["42883", "PGRST202"].includes(error.code)) {
      planificacionDisponible = false;
      break;
    }
    if (error || !data) throw new Error("No se pudieron cargar las transferencias.");
    movimientos.push(...(data as Movimiento[]));
    if (data.length < 500) break;
  }
  const comprasCuotas: CompraCuotas[] = [];
  const estadosTarjeta: EstadoCuentaTarjeta[] = [];
  let tarjetasAvanzadasDisponibles = planificacionDisponible;
  if (tarjetasAvanzadasDisponibles) {
    for (let inicio=0;;inicio+=500) {
      const {data,error}=await supabase.from("card_installment_plans")
        .select("id,account_id,movement_id,installment_count,first_closing_on,closing_day")
        .order("id").range(inicio,inicio+499);
      if(error&&inicio===0&&["42P01","PGRST205"].includes(error.code)){tarjetasAvanzadasDisponibles=false;break;}
      if(error||!data)throw new Error("No se pudieron cargar las compras en cuotas.");
      comprasCuotas.push(...(data as CompraCuotas[]));
      if(data.length<500)break;
    }
  }
  if (tarjetasAvanzadasDisponibles) {
    for (let inicio=0;;inicio+=500) {
      const {data,error}=await supabase.from("card_statements")
        .select("id,account_id,closed_on,due_on,total_due_cents,minimum_due_cents")
        .order("closed_on",{ascending:false}).order("id").range(inicio,inicio+499);
      if(error||!data)throw new Error("No se pudieron cargar los estados de cuenta.");
      estadosTarjeta.push(...(data as EstadoCuentaTarjeta[]));
      if(data.length<500)break;
    }
    const vinculados=new Map(comprasCuotas.map(p=>[p.movement_id,p.id]));
    for(const m of movimientos){const id=vinculados.get(m.id);if(id)m.installment_plan_id=id;}
  }
  const prestamos:Prestamo[]=[],cuotasPrestamo:Cuota[]=[],pagosPrestamo:Pago[]=[],aplicacionesPrestamo:Aplicacion[]=[];
  let prestamosDisponibles=true;
  for(let inicio=0;;inicio+=500){
    const {data,error}=await supabase.rpc("granted_loan_legs").order("id").range(inicio,inicio+499);
    if(error&&inicio===0&&["42883","PGRST202"].includes(error.code)){prestamosDisponibles=false;break;}
    if(error||!data)throw new Error("No se pudieron cargar los movimientos de préstamos.");
    movimientos.push(...(data as Movimiento[]));if(data.length<500)break;
  }
  if(prestamosDisponibles){
    for(const [tabla,destino] of [["granted_loans",prestamos],["granted_installments",cuotasPrestamo],["granted_allocations",aplicacionesPrestamo],["loan_payment_history",pagosPrestamo]] as const){
      for(let inicio=0;;inicio+=500){
        const consulta=tabla==="loan_payment_history"?supabase.rpc(tabla):supabase.from(tabla).select("*");
        const {data,error}=await (tabla==="granted_allocations"?consulta.order("payment_id").order("installment_id"):consulta.order("id")).range(inicio,inicio+499);
        if(error||!data)throw new Error("No se pudieron cargar los préstamos.");
        (destino as unknown[]).push(...data);if(data.length<500)break;
      }
    }
  }
  const deudas:Deuda[]=[],abonosDeuda:AbonoDeuda[]=[];
  let deudasDisponibles=true;
  for(let inicio=0;;inicio+=500){
    const {data,error}=await supabase.rpc("personal_debt_legs").order("id").range(inicio,inicio+499);
    if(error&&inicio===0&&["42883","PGRST202"].includes(error.code)){deudasDisponibles=false;break;}
    if(error||!data)throw new Error("No se pudieron cargar los movimientos de deudas.");
    movimientos.push(...(data as Movimiento[]));if(data.length<500)break;
  }
  if(deudasDisponibles){
    const porId=new Map(movimientos.map(m=>[m.id,m]));
    for(let inicio=0;;inicio+=500){
      const {data,error}=await supabase.rpc("debt_movement_allocations").order("movement_id").range(inicio,inicio+499);
      if(error||!data)throw new Error("No se pudieron cargar los vínculos de deudas.");
      for(const a of data as AsignacionDeuda[]){const m=porId.get(a.movement_id);if(m){m.debt_reserved_cents=a.reserved_cents;m.metric_amount_cents=Math.max(0,m.amount_cents-a.metric_reduction_cents);}}
      if(data.length<500)break;
    }
    for(const [tabla,destino] of [["personal_debts",deudas],["debt_payment_history",abonosDeuda]] as const){
      for(let inicio=0;;inicio+=500){
        const consulta=tabla==="debt_payment_history"?supabase.rpc(tabla):supabase.from(tabla).select("id,account_id,direction,person,concept,notes,kind,principal_cents,started_on,due_on,origin_mode,origin_movement_id,category_id,affects_balance,cancelled,has_receipt,created_at");
        const {data,error}=await consulta.order("id").range(inicio,inicio+499);
        if(error||!data)throw new Error("No se pudieron cargar las deudas.");
        (destino as unknown[]).push(...data);if(data.length<500)break;
      }
    }
  }
  movimientos.sort((a,b) => b.occurred_on.localeCompare(a.occurred_on) || a.id.localeCompare(b.id));

  const categorias: Categoria[] = [];
  if (incluirCategorias) {
    for (let inicio = 0; ; inicio += 500) {
      const { data, error } = await supabase.from("categories")
        .select(planificacionDisponible ? "id,movement_type,name,account_id,archived_at" : "id,movement_type,name")
        .order("id").range(inicio, inicio + 499);
      if (error || !data) throw new Error("No se pudieron cargar las categorías.");
      categorias.push(...(data as unknown as Categoria[]));
      if (data.length < 500) break;
    }
  }

  const propias = new Set(cuentas.filter(c => c.access_role === "owner").map(c => c.id));
  return {
    cuentas, movimientos, categorias, deudas, abonosDeuda, deudasDisponibles, prestamos, cuotasPrestamo, pagosPrestamo, aplicacionesPrestamo, prestamosDisponibles, compartirDisponible, limitesDisponibles, historicosDisponibles, planificacionDisponible, tarjetasAvanzadasDisponibles, comprasCuotas, estadosTarjeta,
    miembros: miembros.filter(m => propias.has(m.account_id)),
    invitacionesPropias: invitaciones.filter(i => propias.has(i.account_id)),
    invitacionesRecibidas: invitaciones.filter(i => !propias.has(i.account_id)),
  };
}
