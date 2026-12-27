"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { rolesCuenta, periodoResumen, type Cuenta } from "./finanzas";

type Opcion = Pick<Cuenta, "id" | "name" | "currency" | "access_role" | "is_shared" | "archived_at">;

export function FiltrosResumen({
  cuentas, seleccion, mes, hoy,
}: {
  cuentas: Opcion[];
  seleccion: string;
  mes: string;
  hoy: string;
}) {
  const router = useRouter();
  const [pendiente, iniciar] = useTransition();
  const [elegida, setElegida] = useState(seleccion);
  const [mesElegido, setMesElegido] = useState(mes);
  const personales = cuentas.filter(c => !c.is_shared);
  const compartidas = cuentas.filter(c => c.is_shared);
  const campo = "min-h-11 w-full rounded-xl border border-emerald-900/25 bg-white px-3 text-base disabled:opacity-60";

  function actualizar(cuenta: string, nuevoMes: string) {
    const validado = periodoResumen(nuevoMes, hoy);
    if (validado.mes !== nuevoMes) return;
    const params = new URLSearchParams({ cuenta, mes: nuevoMes });
    iniciar(() => router.replace(`/mi-cuenta?${params.toString()}`, { scroll: false }));
  }

  function opciones(lista: Opcion[]) {
    return lista.map(c => (
      <option key={c.id} value={c.id}>
        {c.name} · {c.currency}{c.is_shared ? ` · ${rolesCuenta[c.access_role]}` : ""}{c.archived_at ? " · Archivada" : ""}
      </option>
    ));
  }

  return (
    <form action="/mi-cuenta" method="get" className="grid gap-3 rounded-2xl border border-emerald-900/10 bg-white p-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto] sm:items-end"
      onSubmit={e => {
        e.preventDefault();
        actualizar(elegida, mesElegido);
      }}
      aria-busy={pendiente}>
      <label className="grid min-w-0 gap-1.5 text-sm font-semibold">
        Seleccionar cuenta
        <select name="cuenta" className={campo} value={elegida} disabled={pendiente}
          onChange={e => { setElegida(e.target.value); actualizar(e.target.value, mesElegido); }}>
          <option value="general">Resumen general</option>
          {personales.length > 0 && <optgroup label="Cuentas personales">
            <option value="personales">Todas las cuentas personales</option>
            {opciones(personales)}
          </optgroup>}
          {compartidas.length > 0 && <optgroup label="Cuentas compartidas">
            <option value="compartidas">Todas las cuentas compartidas</option>
            {opciones(compartidas)}
          </optgroup>}
        </select>
      </label>
      <label className="grid min-w-0 gap-1.5 text-sm font-semibold">
        Periodo
        <input type="month" name="mes" className={campo} required max={hoy.slice(0, 7)}
          value={mesElegido} disabled={pendiente}
          onChange={e => {
            const valor = e.target.value;
            setMesElegido(valor);
            if (e.target.validity.valid && valor) actualizar(elegida, valor);
          }}/>
      </label>
      <button type="submit" disabled={pendiente} className="min-h-11 rounded-xl bg-emerald-800 px-4 font-semibold text-white hover:bg-emerald-900 disabled:opacity-60">
        {pendiente ? "Actualizando…" : "Aplicar"}
      </button>
    </form>
  );
}
