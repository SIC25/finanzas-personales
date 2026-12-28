"use client";

import { Plus, Search, Trash2, Wallet } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";

import {
  dinero,
  hoyEnLima,
  monedas,
  tipos,
  centimos,
  type Cuenta,
  type MiembroCuenta,
  type InvitacionCuenta,
} from "./finanzas";

import {
  guardarCuenta,
  eliminarCuenta as eliminarCuentaBD,
} from "./finanzas-actions";

import { EstadoCredito } from "./estado-credito";
import { GestionCuenta, InvitacionesRecibidas } from "./compartir-panel";

const campo =
  "mt-1.5 min-h-11 w-full rounded-xl border border-emerald-900/25 bg-white px-3 text-base";

const primario =
  "inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl bg-emerald-800 px-4 py-2 font-semibold text-white hover:bg-emerald-900 disabled:opacity-50";

const opciones = Object.entries(tipos);

function ListadoCuentas({
  cuentas,
  saldos,
  avisar,
  miembros, invitacionesPropias, compartirDisponible, limitesDisponibles,
}: {
  cuentas: Cuenta[];
  saldos: Record<string, number>;
  avisar: (mensaje: string) => void;
  miembros: MiembroCuenta[];
  invitacionesPropias: InvitacionCuenta[];
  compartirDisponible: boolean;
  limitesDisponibles: boolean;
}) {
  const [ocupado, setOcupado] = useState(false);
  const [errorEliminacion, setErrorEliminacion] = useState("");
  const [busqueda, setBusqueda] = useState("");
  const [filtroTipo, setFiltroTipo] = useState("");
  const [cuentaAEliminar, setCuentaAEliminar] =
    useState<Cuenta | null>(null);

  const dialogo = useRef<HTMLDialogElement>(null);

  const texto = busqueda.trim().toLocaleLowerCase("es-PE");

  const visibles = cuentas.filter(cuenta =>
    (!filtroTipo || cuenta.account_type === filtroTipo) &&
    [
      cuenta.name,
      tipos[cuenta.account_type],
      cuenta.custom_type,
      cuenta.purpose,
    ]
      .join(" ")
      .toLocaleLowerCase("es-PE")
      .includes(texto)
  );

  function abrirConfirmacion(cuenta: Cuenta) {
    setCuentaAEliminar(cuenta);
    setErrorEliminacion("");
    dialogo.current?.showModal();
  }

  async function eliminarCuenta() {
    if (!cuentaAEliminar || ocupado) return;

    setOcupado(true);

    try {
      const error = await eliminarCuentaBD(cuentaAEliminar.id);

      if (error) {
        setErrorEliminacion(error);
      } else {
        dialogo.current?.close();
        avisar("Cuenta eliminada.");
      }
    } catch {
      setErrorEliminacion("No se pudo eliminar la cuenta.");
    } finally {
      setOcupado(false);
    }
  }

  if (cuentas.length === 0) {
    return (
      <p className="rounded-2xl border border-emerald-900/10 bg-white p-5 text-sm text-slate-600">
        Aún no hay cuentas.
      </p>
    );
  }

  return (
    <>
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(10rem,14rem)]">

        <label className="relative">
          <span className="sr-only">Buscar cuentas</span>

          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-3.5 size-4 text-emerald-800"
          />

          <input
            type="search"
            placeholder="Buscar cuentas"
            value={busqueda}
            onChange={e => setBusqueda(e.target.value)}
            className="min-h-11 w-full rounded-xl border border-emerald-900/25 bg-white pl-9 pr-3"
          />
        </label>

        <label>
          <span className="sr-only">Filtrar por tipo</span>

          <select
            value={filtroTipo}
            onChange={e => setFiltroTipo(e.target.value)}
            className="min-h-11 w-full rounded-xl border border-emerald-900/25 bg-white px-3"
          >
            <option value="">Todos los tipos</option>

            {opciones.map(([id, nombre]) => (
              <option key={id} value={id}>{nombre}</option>
            ))}
          </select>
        </label>

      </div>

      {visibles.length === 0 ? (
        <p
          role="status"
          className="rounded-2xl border border-emerald-900/10 bg-white p-5 text-sm text-slate-600"
        >
          No hay cuentas que coincidan con la búsqueda.
        </p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">

          {visibles.map(cuenta => (
            <li
              key={cuenta.id}
              className="min-w-0 rounded-2xl border border-emerald-900/15 bg-white p-5"
            >

              <div className="mb-3 flex items-start justify-between gap-2">

                <div className="flex min-w-0 items-center gap-3">

                  <Wallet
                    aria-hidden="true"
                    className="size-6 shrink-0 text-emerald-800"
                  />

                  <h3 className="min-w-0 break-words font-semibold">
                    {cuenta.name}
                  </h3>

                </div>

                {cuenta.access_role === "owner" && <button
                  type="button"
                  aria-label={`Eliminar ${cuenta.name}`}
                  onClick={() => abrirConfirmacion(cuenta)}
                  className="inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-1 rounded-lg px-2 text-sm font-medium text-red-700 hover:bg-red-50"
                >
                  <Trash2 aria-hidden="true" className="size-4" />
                  Eliminar
                </button>}

              </div>

              <p className="break-words text-sm text-slate-600">
                {cuenta.custom_type || tipos[cuenta.account_type]}
              </p>

              {cuenta.purpose && (
                <p className="mt-1 break-words text-sm text-slate-600">
                  {cuenta.purpose}
                </p>
              )}

              {cuenta.account_type === "credit_card" ? (
                <div className="mt-4 space-y-2"><EstadoCredito limite={cuenta.credit_limit_cents} saldo={saldos[cuenta.id]} moneda={cuenta.currency}/><a className="text-sm font-semibold text-emerald-800 underline" href={`/mi-cuenta/tarjetas?cuenta=${cuenta.id}`}>Gestionar cuotas y estados</a></div>
              ) : <>
              <p className="mt-4 text-sm text-slate-600">
                Saldo actual
              </p>
              <p className="text-2xl font-bold tabular-nums">
                {dinero(saldos[cuenta.id], cuenta.currency)}
              </p>
              </>}
              <p className="mt-3 text-sm text-slate-600">
                {cuenta.account_type === "credit_card"
                  ? "Deuda de apertura"
                  : "Saldo de apertura"}
              </p>

              <p className="text-base font-semibold tabular-nums">
                {dinero(
                  cuenta.opening_balance_cents,
                  cuenta.currency
                )}
              </p>

              <p className="mt-3 text-sm text-slate-600">
                Apertura:{" "}
                <time dateTime={cuenta.opened_on}>
                  {cuenta.opened_on.split("-").reverse().join("/")}
                </time>
              </p>

              <GestionCuenta cuenta={cuenta} miembros={miembros.filter(m => m.account_id === cuenta.id)}
                invitaciones={invitacionesPropias.filter(i => i.account_id === cuenta.id)} compartirDisponible={compartirDisponible} limitesDisponibles={limitesDisponibles}/>
            </li>
          ))}

        </ul>
      )}

      <dialog
        ref={dialogo}
        onCancel={e => {
          if (ocupado) e.preventDefault();
        }}
        onClose={() => setCuentaAEliminar(null)}
        aria-labelledby="titulo-eliminar-cuenta"
        aria-describedby="detalle-eliminar-cuenta"
        className="fixed inset-x-0 bottom-0 top-auto m-0 max-h-dvh w-full max-w-none overflow-y-auto rounded-t-3xl border border-emerald-900/10 bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] text-[#112820] shadow-2xl backdrop:bg-emerald-950/55 sm:inset-0 sm:m-auto sm:max-w-md sm:rounded-3xl sm:p-6"
      >

        <div className="mb-4 grid size-11 place-items-center rounded-xl bg-red-50 text-red-700">
          <Trash2 aria-hidden="true" className="size-5" />
        </div>

        <h2 id="titulo-eliminar-cuenta" className="text-xl font-bold">
          ¿Eliminar cuenta?
        </h2>

        <p
          id="detalle-eliminar-cuenta"
          className="mt-2 break-words text-sm text-slate-600"
        >
          Se eliminará <strong>{cuentaAEliminar?.name}</strong> y
          todos sus movimientos definitivamente.
          Esta acción no se puede deshacer.
        </p>

        {errorEliminacion && (
          <p role="alert" className="mt-3 text-sm text-red-700">
            {errorEliminacion}
          </p>
        )}

        <div className="mt-6 grid grid-cols-2 gap-3">

          <button
            type="button"
            disabled={ocupado}
            onClick={() => dialogo.current?.close()}
            className="min-h-11 cursor-pointer rounded-xl border border-emerald-900/25 px-3 font-semibold hover:bg-emerald-50"
          >
            Cancelar
          </button>

          <button
            type="button"
            onClick={eliminarCuenta}
            disabled={ocupado}
            className="min-h-11 cursor-pointer rounded-xl bg-red-700 px-3 font-semibold text-white hover:bg-red-800 disabled:opacity-50"
          >
            {ocupado ? "Eliminando…" : "Eliminar cuenta"}
          </button>

        </div>

      </dialog>
    </>
  );
}

export function CuentasPanel({ cuentas, saldos, miembros, invitacionesPropias, invitacionesRecibidas, compartirDisponible, limitesDisponibles }: {
  cuentas: Cuenta[];
  saldos: Record<string, number>;
  miembros: MiembroCuenta[];
  invitacionesPropias: InvitacionCuenta[];
  invitacionesRecibidas: InvitacionCuenta[];
  compartirDisponible: boolean;
  limitesDisponibles: boolean;
}) {
  const [formularioAbierto, setFormularioAbierto] = useState(false);
  const [tipoSeleccionado, setTipoSeleccionado] = useState("");
  const [importe, setImporte] = useState("");
  const [limite, setLimite] = useState("");
  const [fechaInicial, setFechaInicial] = useState("");
  const [moneda, setMoneda] = useState("PEN");
  const [mensaje, setMensaje] = useState("");
  const [ocupado, setOcupado] = useState(false);

  const importeInvalido =
    importe !== "" && centimos(importe) === null;
  const limiteValido = (centimos(limite) ?? 0) > 0;

  function abrirFormulario() {
    setTipoSeleccionado("");
    setImporte("");
    setLimite("");
    setMoneda("PEN");
    setFechaInicial(hoyEnLima());
    setMensaje("");
    setFormularioAbierto(true);
  }

  async function enviar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (ocupado) return;

    const datos = new FormData(event.currentTarget);
    setOcupado(true);

    try {
      const error = await guardarCuenta(datos);

      setMensaje(error || "Cuenta guardada.");

      if (!error) setFormularioAbierto(false);
    } catch {
      setMensaje("No se pudo guardar la cuenta.");
    } finally {
      setOcupado(false);
    }
  }

  return (
    <section className="space-y-4" aria-labelledby="titulo-cuentas">

      <header className="flex flex-wrap items-center justify-between gap-3">

        <h1
          id="titulo-cuentas"
          className="text-3xl font-bold tracking-tight"
        >
          Cuentas
        </h1>

        {!formularioAbierto && (
          <button
            type="button"
            className={primario}
            onClick={abrirFormulario}
          >
            <Plus aria-hidden="true" className="size-5" />
            Nueva cuenta
          </button>
        )}

      </header>

      {mensaje && <p role="status" className="text-sm">{mensaje}</p>}
      {!compartirDisponible && <p role="status" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">Cuentas compartidas aún no disponibles. Aplica la migración de Supabase para habilitarlas.</p>}
      {compartirDisponible && <InvitacionesRecibidas invitaciones={invitacionesRecibidas}/> }

      {formularioAbierto ? (
        <form
          method="post"
          onSubmit={enviar}
          className="grid gap-4 rounded-xl border border-emerald-900/15 bg-[#f4faf6] p-4 sm:grid-cols-2"
        >

          <label className="text-sm font-medium">
            Nombre de la cuenta
            <input name="nombre" maxLength={80} required className={campo} />
          </label>

          <label className="text-sm font-medium">
            Propósito{" "}
            <span className="font-normal text-slate-600">
              (opcional)
            </span>
            <input name="proposito" maxLength={120} className={campo} />
          </label>

          <label className="text-sm font-medium">
            Tipo de cuenta

            <select
              name="tipo"
              required
              value={tipoSeleccionado}
              onChange={e => setTipoSeleccionado(e.target.value)}
              className={campo}
            >
              <option value="" disabled>Selecciona un tipo</option>

              {opciones.map(([id, nombre]) => (
                <option key={id} value={id}>{nombre}</option>
              ))}
            </select>
          </label>

          {tipoSeleccionado === "other" && (
            <label className="text-sm font-medium">
              Especifica el tipo de cuenta

              <input
                name="tipoPersonalizado"
                maxLength={60}
                required
                className={campo}
              />
            </label>
          )}

          <label className="text-sm font-medium">
            Moneda

            <select
              name="moneda"
              value={moneda}
              onChange={e => setMoneda(e.target.value)}
              className={campo}
            >
              {monedas.map(m => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </label>

          {tipoSeleccionado === "credit_card" && (
            <label className="text-sm font-medium">
              Límite de crédito ({moneda})
              <input name="limiteCredito" inputMode="decimal" required value={limite}
                onChange={e => setLimite(e.target.value)} placeholder="5000.00"
                aria-invalid={limite !== "" && !limiteValido} className={campo}/>
              <span className="mt-1 block font-normal text-slate-600">Monto aprobado por el banco, distinto de la deuda de apertura.</span>
              {limite !== "" && !limiteValido && <span className="block text-red-700">Ingresa un importe positivo con hasta dos decimales.</span>}
              {!limitesDisponibles && <span className="block text-amber-900">Aplica la migración de límite de crédito en Supabase para registrar tarjetas nuevas.</span>}
            </label>
          )}
          <label className="text-sm font-medium">
            {tipoSeleccionado === "credit_card" ? "Deuda" : "Saldo"}
            {" "}de apertura ({moneda})

            <input
              name="saldo"
              type="text"
              inputMode="decimal"
              value={importe}
              onChange={e => setImporte(e.target.value)}
              aria-invalid={importeInvalido}
              aria-describedby={importeInvalido ? "error-importe" : undefined}
              required
              className={`${campo} ${importeInvalido ? "border-red-600" : ""}`}
            />

            {importeInvalido && (
              <span
                id="error-importe"
                className="mt-1 block font-normal text-red-700"
              >
                Ingresa hasta nueve dígitos enteros y dos decimales.
              </span>
            )}
          </label>

          <label className="text-sm font-medium">
            Fecha de apertura

            <input
              name="fecha"
              type="date"
              defaultValue={fechaInicial}
              required
              className={campo}
            />
          </label>

          <div className="flex flex-wrap gap-2 sm:col-span-2">

            <button
              type="submit"
              disabled={ocupado || importeInvalido || (tipoSeleccionado === "credit_card" && (!limiteValido || !limitesDisponibles))}
              className={primario}
            >
              Guardar cuenta
            </button>

            <button
              type="button"
              onClick={() => {
                setFormularioAbierto(false);
                setMensaje("");
              }}
              className="min-h-11 cursor-pointer rounded-xl border border-emerald-900/25 px-4 font-medium"
            >
              Cancelar
            </button>

          </div>

        </form>
      ) : (
        <ListadoCuentas cuentas={cuentas} saldos={saldos} avisar={setMensaje} miembros={miembros} invitacionesPropias={invitacionesPropias} compartirDisponible={compartirDisponible} limitesDisponibles={limitesDisponibles} />
      )}

    </section>
  );
}


