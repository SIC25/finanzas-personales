import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { CuentasPanel } from "../cuentas-panel";
import { MovimientosPanel } from "../movimientos-panel";
import { cargarDatosFinanzas } from "../datos-finanzas";
import { calcularSaldos, hoyEnLima } from "../finanzas";

export function generateStaticParams() {
  return [{ seccion: "movimientos" }, { seccion: "cuentas" }];
}

type Parametros = Promise<{ seccion: string }>;

async function Datos({ params }: { params: Parametros }) {
  // El acceso a los parámetros dinámicos debe ocurrir dentro de Suspense
  // para permitir la navegación instantánea entre secciones.
  const { seccion } = await params;
  if (seccion !== "cuentas" && seccion !== "movimientos") notFound();
  await connection();
  const hoy = hoyEnLima();
  const { cuentas, movimientos, categorias, compartirDisponible, limitesDisponibles, historicosDisponibles, miembros, invitacionesPropias, invitacionesRecibidas } = await cargarDatosFinanzas(seccion !== "cuentas", seccion === "cuentas");

  if (seccion === "cuentas") {
    return (
      <CuentasPanel
        cuentas={cuentas.filter(c => !c.archived_at)}
        saldos={calcularSaldos(cuentas, movimientos, hoy)}
        compartirDisponible={compartirDisponible}
        limitesDisponibles={limitesDisponibles}
        miembros={miembros}
        invitacionesPropias={invitacionesPropias}
        invitacionesRecibidas={invitacionesRecibidas}
      />
    );
  }

  return (
    <MovimientosPanel
      hoy={hoy}
      cuentas={cuentas}
      categorias={categorias}
      movimientos={movimientos}
      historicosDisponibles={historicosDisponibles}
    />
  );
}

export default function SeccionPage({ params }: { params: Parametros }) {
  return (
    <Suspense fallback={<p role="status">Cargando información…</p>}>
      <Datos params={params} />
    </Suspense>
  );
}
