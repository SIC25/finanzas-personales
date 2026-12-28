"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { rolesCuenta, periodoResumen, monedas, type Cuenta } from "./finanzas";
import { monedaResumen, type FiltroMoneda } from "./resumen-graficos-modelo";
import { urlResumen, type VistaResumen } from "./resumen-analisis-modelo";

type Opcion = Pick<Cuenta, "id" | "name" | "currency" | "access_role" | "is_shared" | "archived_at">;

export function FiltrosResumen({
  cuentas, seleccion, mes, hoy, moneda, vista,
}: {
  cuentas: Opcion[];
  seleccion: string;
  mes: string;
  hoy: string;
  moneda: FiltroMoneda;
  vista: VistaResumen;
}) {
  const router = useRouter();
  const [pendiente, iniciar] = useTransition();
  const [elegida, setElegida] = useState(seleccion);
  const [mesElegido, setMesElegido] = useState(mes);
  const [monedaElegida, setMonedaElegida] = useState(moneda);
  const personales = cuentas.filter(c => !c.is_shared);
  const compartidas = cuentas.filter(c => c.is_shared);
  const campo = "min-h-11 w-full rounded-xl border border-emerald-900/25 bg-white px-3 text-base disabled:opacity-60";

  function alcance(cuenta: string) {
    return cuenta === "general" ? cuentas : cuenta === "personales" ? personales : cuenta === "compartidas" ? compartidas : cuentas.filter(c => c.id === cuenta);
  }
  const monedasDisponibles = monedas.filter(m => alcance(elegida).some(c => c.currency === m));

  function actualizar(cuenta: string, nuevoMes: string, nuevaMoneda: FiltroMoneda) {
    const validado = periodoResumen(nuevoMes, hoy);
    if (validado.mes !== nuevoMes) return;
    const filtro = monedaResumen(nuevaMoneda, alcance(cuenta));
    setMonedaElegida(filtro);
    iniciar(() => router.replace(urlResumen(cuenta, nuevoMes, filtro, vista), { scroll: false }));
  }

  function opciones(lista: Opcion[]) {
    return lista.map(c => (
      <option key={c.id} value={c.id}>
        {c.name} · {c.currency}{c.is_shared ? ` · ${rolesCuenta[c.access_role]}` : ""}{c.archived_at ? " · Archivada" : ""}
      </option>
    ));
  }

  return (
    <form action="/mi-cuenta" method="get" className="grid gap-3 rounded-2xl border border-emerald-900/10 bg-white p-4 sm:grid-cols-2 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end"
      onSubmit={e => {
        e.preventDefault();
        actualizar(elegida, mesElegido, monedaElegida);
      }}
      aria-busy={pendiente}>
      <input type="hidden" name="vista" value={vista}/>
      <label className="grid min-w-0 gap-1.5 text-sm font-semibold">
        Seleccionar cuenta
        <select name="cuenta" className={campo} value={elegida} disabled={pendiente}
          onChange={e => { setElegida(e.target.value); actualizar(e.target.value, mesElegido, monedaElegida); }}>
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
            if (e.target.validity.valid && valor) actualizar(elegida, valor, monedaElegida);
          }}/>
      </label>
      <label className="grid min-w-0 gap-1.5 text-sm font-semibold">
        Moneda
        <select className={campo} name="moneda" value={monedaElegida} disabled={pendiente}
          onChange={e => {
            const filtro = monedaResumen(e.target.value, alcance(elegida));
            setMonedaElegida(filtro);
            actualizar(elegida, mesElegido, filtro);
          }}>
          <option value="todas">Todas las monedas</option>
          {monedasDisponibles.map(m => <option key={m} value={m}>{m}</option>)}
        </select>
      </label>
      <button type="submit" disabled={pendiente} className="min-h-11 rounded-xl bg-emerald-800 px-4 font-semibold text-white hover:bg-emerald-900 disabled:opacity-60">
        {pendiente ? "Actualizando…" : "Aplicar"}
      </button>
    </form>
  );
}

