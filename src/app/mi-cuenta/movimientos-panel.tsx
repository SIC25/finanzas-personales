"use client";

import {
  ArrowDownLeft,
  ArrowUpRight,
  Plus,
  Pencil,
  Search,
  Trash2,
} from "lucide-react";

import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";

import {
  dinero,
  calcularSaldos,
  hoyEnLima,
  rolesCuenta,
  type Cuenta,
  type Categoria,
  type Movimiento,
} from "./finanzas";

import {
  guardarMovimiento,
  eliminarMovimiento,
} from "./finanzas-actions";

import { EstadoCredito } from "./estado-credito";

const campo =
  "min-h-11 w-full rounded-xl border border-emerald-900/25 bg-white px-3 text-base";

const primario =
  "inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl bg-emerald-800 px-4 font-semibold text-white hover:bg-emerald-900 disabled:cursor-not-allowed disabled:opacity-50";

function fechaVisible(fecha: string, hoy: string) {
  return fecha === hoy
    ? "Hoy"
    : fecha.split("-").reverse().join("/");
}

export function MovimientosPanel({
  cuentas,
  categorias,
  movimientos,
  hoy,
  historicosDisponibles,
}: {
  cuentas: Cuenta[];
  categorias: Categoria[];
  movimientos: Movimiento[];
  hoy: string;
  historicosDisponibles: boolean;
}) {
  const nombreCategoria = (id: number) =>
    categorias.find(c => c.id === id)?.name ?? "";

  const [ocupado, setOcupado] = useState(false);
  const [cuentaId, setCuentaId] = useState("");
  const [periodo, setPeriodo] = useState("");
  const [tipo, setTipo] = useState("");
  const [busqueda, setBusqueda] = useState("");
  const [fechaInicial, setFechaInicial] = useState("");
  const [editando, setEditando] = useState<Movimiento | null>(null);
  const [afectaSaldo, setAfectaSaldo] = useState(true);

  const [tipoRegistro, setTipoRegistro] =
    useState<Movimiento["movement_type"] | "">("");

  const [mensaje, setMensaje] = useState("");

  const [aEliminar, setAEliminar] =
    useState<Movimiento | null>(null);

  const [errorEliminacion, setErrorEliminacion] = useState("");

  const dialogo = useRef<HTMLDialogElement>(null);

  // Únicamente cuentas activas

  const opciones = new Map(
    cuentas
      .filter(c => !c.archived_at)
      .map(c => [c.id, c.access_role === "owner" ? c.name : `${c.name} · ${rolesCuenta[c.access_role]}`])
  );

  const seleccionada = opciones.has(cuentaId)
    ? cuentaId
    : opciones.keys().next().value ?? "";

  const cuentaActiva = cuentas.find(
    c => c.id === seleccionada && !c.archived_at
  );

  const puedeEditar = cuentaActiva !== undefined && cuentaActiva.access_role !== "reader";
  const esAdministrador = cuentaActiva?.access_role === "owner";
  const puedeGestionar = (movimiento: Movimiento) =>
    puedeEditar && !movimiento.transfer_id && !movimiento.adjustment_id && !movimiento.installment_plan_id && !movimiento.loan_component && !movimiento.debt_component && !movimiento.debt_reserved_cents && (movimiento.affects_balance !== false || esAdministrador);

  const moneda =
    cuentas.find(c => c.id === seleccionada)?.currency ?? "PEN";

  const texto = busqueda.trim().toLocaleLowerCase("es-PE");

  const porFecha = new Map<string, Movimiento[]>();

  const filtrados = movimientos.filter(
    movimiento =>
      movimiento.account_id === seleccionada &&
      (!tipo || (tipo === "transfer" ? Boolean(movimiento.transfer_id) : tipo === "adjustment" ? Boolean(movimiento.adjustment_id) : tipo === "loan" ? Boolean(movimiento.loan_component) : tipo === "debt" ? Boolean(movimiento.debt_component || movimiento.debt_reserved_cents) : (!movimiento.debt_component || movimiento.debt_component==="recognition") && (!movimiento.loan_component || movimiento.loan_component === "interest") && !movimiento.transfer_id && !movimiento.adjustment_id && movimiento.movement_type === tipo)) &&
      (
        !periodo ||
        (
          periodo === "hoy"
            ? movimiento.occurred_on === hoy
            : movimiento.occurred_on.startsWith(hoy.slice(0, 7))
        )
      ) &&
      `${movimiento.description ?? ""} ${movimiento.adjustment_id ? "Ajuste" : movimiento.transfer_id ? "Transferencia" : nombreCategoria(movimiento.category_id)}`
        .toLocaleLowerCase("es-PE")
        .includes(texto)
  );

  for (const movimiento of filtrados) {
    const grupo = porFecha.get(movimiento.occurred_on) ?? [];

    grupo.push(movimiento);
    porFecha.set(movimiento.occurred_on, grupo);
  }

  // Confirmar eliminación

  function confirmarEliminacion(movimiento: Movimiento) {
    setAEliminar(movimiento);
    setErrorEliminacion("");
    dialogo.current?.showModal();
  }

  // Eliminar movimiento

  async function borrarMovimiento() {
    if (!aEliminar || ocupado || !puedeGestionar(aEliminar)) return;

    setOcupado(true);

    try {
      const error = await eliminarMovimiento(aEliminar.id);

      if (error) {
        setErrorEliminacion(error);
      } else {
        dialogo.current?.close();
        setMensaje("Movimiento eliminado.");
      }
    } catch {
      setErrorEliminacion("No se pudo eliminar el movimiento.");
    } finally {
      setOcupado(false);
    }
  }

  // Registrar movimiento

  async function registrarMovimiento(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (!cuentaActiva || ocupado || !puedeEditar || (editando && !puedeGestionar(editando))) return;

    const datos = new FormData(event.currentTarget);

    setOcupado(true);

    try {
      const error = await guardarMovimiento(
        cuentaActiva.id,
        datos,
        editando?.id
      );

      setMensaje(error || (editando ? "Movimiento actualizado." : "Movimiento registrado."));

      if (!error) {
        setPeriodo("");
        setTipo("");
        setBusqueda("");
        setFechaInicial("");
        setEditando(null);
      }
    } catch {
      setMensaje("No se pudo guardar el movimiento.");
    } finally {
      setOcupado(false);
    }
  }

  return (
    <section className="space-y-4" aria-labelledby="titulo-movimientos">

      <header className="flex flex-wrap items-center justify-between gap-3">

        <h1
          id="titulo-movimientos"
          className="text-3xl font-bold tracking-tight"
        >
          Movimientos
        </h1>

        {!fechaInicial && puedeEditar && (
          <button
            type="button"
            disabled={!cuentaActiva}
            className={primario}
            onClick={() => {
              setEditando(null);
              setAfectaSaldo(true);
              setTipoRegistro("");
              setFechaInicial(hoyEnLima());
              setMensaje("");
            }}
          >
            <Plus aria-hidden="true" className="size-5" />
            Registrar movimiento
          </button>
        )}

      </header>

      {mensaje && <p role="status" className="text-sm">{mensaje}</p>}

      {cuentaActiva?.access_role === "reader" && <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">Acceso de solo lectura. Puedes consultar los movimientos de esta cuenta.</p>}

      {cuentaActiva?.account_type === "credit_card" && cuentaActiva.opened_on <= hoy && (
        <EstadoCredito limite={cuentaActiva.credit_limit_cents} saldo={calcularSaldos([cuentaActiva], movimientos, hoy)[cuentaActiva.id]} moneda={cuentaActiva.currency}/>
      )}

      {fechaInicial && cuentaActiva && puedeEditar ? (
        <form
          method="post"
          onSubmit={registrarMovimiento}
          className="grid gap-4 rounded-2xl border border-emerald-900/15 bg-white p-5 sm:grid-cols-2"
        >

          <p className="text-sm sm:col-span-2">
            {editando ? "Editar movimiento" : "Registrar movimiento"} · <strong>{cuentaActiva.name}</strong>
          </p>

          <label className="grid gap-1.5 text-sm font-medium">
            Tipo

            <select
              name="tipo"
              value={tipoRegistro}
              onChange={e => {
                const valor = e.target.value;

                setTipoRegistro(
                  valor === "income" || valor === "expense"
                    ? valor
                    : ""
                );
              }}
              className={campo}
              required
            >
              <option value="" disabled>Selecciona un tipo</option>
              <option value="income">Ingreso</option>
              <option value="expense">Gasto</option>
            </select>
          </label>

          <label className="grid gap-1.5 text-sm font-medium">
            Importe ({moneda})

            <input
              name="importe"
              defaultValue={editando ? (editando.amount_cents / 100).toFixed(2) : ""}
              inputMode="decimal"
              pattern="[0-9]{1,9}([.,][0-9]{1,2})?"
              title="Usa un importe con hasta dos decimales."
              required
              className={campo}
            />
          </label>

          <label className="grid gap-1.5 text-sm font-medium">
            Categoría

            <select
              key={tipoRegistro}
              name="categoria"
              disabled={!tipoRegistro}
              defaultValue={editando && editando.movement_type === tipoRegistro ? String(editando.category_id) : ""}
              required
              className={campo}
            >
              <option value="" disabled>
                {tipoRegistro
                  ? "Selecciona una categoría"
                  : "Elige primero el tipo"}
              </option>

              {tipoRegistro &&
                categorias
                  .filter(c => c.movement_type === tipoRegistro && (!c.account_id || c.account_id === cuentaActiva.id) && (!c.archived_at || c.id === editando?.category_id))
                  .map(c => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
            </select>
          </label>

          <label className="grid gap-1.5 text-sm font-medium">
            Fecha

            <input
              name="fecha"
              type="date"
              defaultValue={fechaInicial}
              max={hoyEnLima()}
              required
              className={campo}
            />
          </label>

          <label className="grid gap-1.5 text-sm font-medium sm:col-span-2">
            Descripción (opcional)

            <input
              name="descripcion"
              defaultValue={editando?.description ?? ""}
              maxLength={160}
              className={campo}
            />
          </label>

          {esAdministrador && historicosDisponibles && (
            <div className="rounded-xl border border-emerald-900/15 bg-emerald-50/50 p-4 sm:col-span-2">
              <input type="hidden" name="afectaSaldo" value={afectaSaldo ? "true" : "false"}/>
              <label className="flex cursor-pointer items-start gap-3">
                <input type="checkbox" checked={afectaSaldo} onChange={e => setAfectaSaldo(e.target.checked)}
                  className="mt-0.5 size-5 shrink-0 accent-emerald-800"/>
                <span className="text-sm">
                  <span className="block font-semibold">Afectar saldo de la cuenta</span>
                  {afectaSaldo
                    ? "Actualiza el saldo y las métricas del dashboard."
                    : "Solo registro histórico: aparece en las métricas, sin modificar el saldo ni el crédito disponible."}
                </span>
              </label>
            </div>
          )}
          {esAdministrador && !historicosDisponibles && (
            <p className="text-sm text-amber-900 sm:col-span-2">Aplica la migración de movimientos históricos en Supabase para habilitar esta opción.</p>
          )}
          {!esAdministrador && <p className="text-sm text-slate-600 sm:col-span-2">Este movimiento afecta al saldo. Solo el administrador puede registrar movimientos históricos sin impacto.</p>}

          <div className="flex flex-wrap gap-2 sm:col-span-2">

            <button
              type="submit"
              disabled={ocupado}
              className={primario}
            >
              {editando ? "Guardar cambios" : "Guardar movimiento"}
            </button>

            <button
              type="button"
              className="min-h-11 cursor-pointer rounded-xl border border-emerald-900/25 px-4"
              onClick={() => {
                setFechaInicial("");
                setEditando(null);
                setMensaje("");
              }}
            >
              Cancelar
            </button>

          </div>

        </form>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.5fr)]">

            <select
              aria-label="Cuenta"
              value={seleccionada}
              onChange={e => setCuentaId(e.target.value)}
              className={campo}
            >
              {opciones.size === 0 && (
                <option value="">Seleccionar cuenta</option>
              )}

              {[...opciones].map(([id, nombre]) => (
                <option key={id} value={id}>{nombre}</option>
              ))}
            </select>

            <select
              aria-label="Periodo"
              value={periodo}
              onChange={e => setPeriodo(e.target.value)}
              className={campo}
            >
              <option value="">Todo el periodo</option>
              <option value="hoy">Hoy</option>
              <option value="mes">Este mes</option>
            </select>

            <select
              aria-label="Tipo de movimiento"
              value={tipo}
              onChange={e => setTipo(e.target.value)}
              className={campo}
            >
              <option value="">Todos los tipos</option>
              <option value="income">Ingresos</option>
              <option value="expense">Gastos</option>
              <option value="transfer">Transferencias</option>
              <option value="adjustment">Ajustes de saldo</option>
              <option value="loan">Préstamos otorgados</option>
              <option value="debt">Deudas pendientes</option>
            </select>

            <label className="relative">
              <span className="sr-only">Buscar movimiento</span>

              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-3.5 size-4 text-emerald-800"
              />

              <input
                type="search"
                placeholder="Buscar movimiento"
                value={busqueda}
                onChange={e => setBusqueda(e.target.value)}
                className={`${campo} pl-9`}
              />
            </label>

          </div>

          <div className="overflow-hidden rounded-2xl border border-emerald-900/15 bg-white">

            <table className="w-full table-fixed text-left">

              <caption className="sr-only">
                Historial por fecha
              </caption>

              <thead className="bg-emerald-50 text-sm">
                <tr>

                  <th scope="col" className="w-1/2 px-4 py-3 lg:w-2/5">
                    Descripción
                  </th>

                  <th scope="col" className="hidden px-4 py-3 lg:table-cell">
                    Categoría
                  </th>

                  <th scope="col" className="hidden px-4 py-3 lg:table-cell">
                    Tipo
                  </th>

                  <th scope="col" className="px-3 py-3 text-right">
                    Importe
                  </th>

                  <th scope="col" className={puedeEditar ? "w-20 sm:w-24" : "w-8"}>
                    <span className="sr-only">Acciones</span>
                  </th>

                </tr>
              </thead>

              {porFecha.size === 0 && (
                <tbody>
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-sm text-slate-600">

                      {opciones.size === 0
                        ? "Crea una cuenta para registrar movimientos."
                        : movimientos.some(m => m.account_id === seleccionada)
                          ? "No hay movimientos que coincidan con los filtros."
                          : "Aún no hay movimientos."}

                    </td>
                  </tr>
                </tbody>
              )}

              {[...porFecha].map(([fecha, grupo]) => (
                <tbody
                  key={fecha}
                  className="divide-y divide-emerald-900/10"
                >

                  <tr>
                    <th
                      colSpan={5}
                      scope="rowgroup"
                      className="bg-[#eef8f3] px-4 py-2 text-sm"
                    >
                      <time dateTime={fecha}>
                        {fechaVisible(fecha, hoy)}
                      </time>
                    </th>
                  </tr>

                  {grupo.map(movimiento => {
                    const ingreso =
                      movimiento.movement_type === "income";

                    const Icono = ingreso
                      ? ArrowDownLeft
                      : ArrowUpRight;

                    const etiqueta = movimiento.debt_component || movimiento.debt_reserved_cents ? "Deuda vinculada" : movimiento.loan_component ? "Préstamo otorgado" : movimiento.installment_plan_id ? "Compra en cuotas" : movimiento.adjustment_id ? "Ajuste" : movimiento.transfer_id ? "Transferencia" : ingreso ? "Ingreso" : "Gasto";

                    return (
                      <tr key={movimiento.id}>

                        <td className="p-3 sm:px-4">

                          <div className="flex items-center gap-2">

                            <Icono
                              aria-hidden="true"
                              className={`size-4 shrink-0 ${
                                ingreso
                                  ? "text-emerald-700"
                                  : "text-red-700"
                              }`}
                            />

                            <div className="min-w-0">

                              <p className="break-words text-sm font-medium">
                                {movimiento.description ||
                                  nombreCategoria(movimiento.category_id)}
                              </p>

                              {(movimiento.debt_component || movimiento.debt_reserved_cents) && <Link href="/mi-cuenta/deudas" className="mt-1 block text-xs font-medium text-emerald-800 underline">Ver deudas pendientes{movimiento.metric_amount_cents!==undefined?` · Resultado: ${dinero(movimiento.metric_amount_cents,moneda)}`:null}</Link>}
                              {movimiento.loan_component && <Link href="/mi-cuenta/prestamos" className="mt-1 block text-xs font-medium text-emerald-800 underline">Ver préstamos</Link>}
                              {movimiento.installment_plan_id && <a href={`/mi-cuenta/tarjetas?cuenta=${movimiento.account_id}`} className="mt-1 block text-xs font-medium text-emerald-800 underline">Compra en cuotas · ver calendario</a>}
                              {movimiento.affects_balance === false && (
                                <span className="mt-1 inline-block rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-900">Histórico · sin impacto en saldo</span>
                              )}
                              <p className="break-words text-xs text-slate-600 lg:hidden">
                                {movimiento.adjustment_id ? "Ajuste" : movimiento.transfer_id ? "Transferencia" : nombreCategoria(movimiento.category_id)}
                                {" · "}
                                {etiqueta}
                              </p>

                            </div>

                          </div>

                        </td>

                        <td className="hidden break-words px-4 py-3 text-sm lg:table-cell">
                          {movimiento.adjustment_id ? "Ajuste" : movimiento.transfer_id ? "Transferencia" : nombreCategoria(movimiento.category_id)}
                        </td>

                        <td className="hidden px-4 py-3 text-sm lg:table-cell">
                          {etiqueta}
                        </td>

                        <td
                          className={`p-3 text-right text-sm font-semibold tabular-nums sm:px-4 ${
                            ingreso
                              ? "text-emerald-800"
                              : "text-red-800"
                          }`}
                        >
                          {ingreso ? "+" : "−"}
                          {dinero(movimiento.amount_cents, moneda)}
                        </td>

                        <td className="text-center">
                          {puedeGestionar(movimiento) && <div className="flex flex-wrap justify-center">
                          <button type="button" disabled={ocupado} aria-label="Editar movimiento" title="Editar movimiento"
                            className="inline-flex size-9 cursor-pointer items-center justify-center rounded-lg text-emerald-800 hover:bg-emerald-50"
                            onClick={() => {
                              setEditando(movimiento);
                              setAfectaSaldo(movimiento.affects_balance !== false);
                              setTipoRegistro(movimiento.movement_type);
                              setFechaInicial(movimiento.occurred_on);
                              setMensaje("");
                            }}><Pencil className="size-4" aria-hidden="true"/></button>
                          <button
                            type="button"
                            disabled={ocupado}
                            aria-label="Eliminar movimiento"
                            title="Eliminar movimiento"
                            onClick={() => confirmarEliminacion(movimiento)}
                            className="inline-flex size-10 cursor-pointer items-center justify-center rounded-lg text-red-700 hover:bg-red-50 disabled:opacity-50"
                          >
                            <Trash2
                              aria-hidden="true"
                              className="size-4"
                            />
                          </button>
                          </div>}
                        </td>

                      </tr>
                    );
                  })}

                </tbody>
              ))}

            </table>

          </div>
        </>
      )}

      <dialog
        ref={dialogo}
        onCancel={e => {
          if (ocupado) e.preventDefault();
        }}
        onClose={() => setAEliminar(null)}
        aria-labelledby="titulo-eliminar-movimiento"
        className="fixed inset-x-0 bottom-0 m-0 w-full max-w-none rounded-t-3xl bg-white p-6 text-[#112820] shadow-2xl backdrop:bg-emerald-950/55 sm:inset-0 sm:m-auto sm:max-w-md sm:rounded-3xl"
      >

        <Trash2
          aria-hidden="true"
          className="mb-3 size-6 text-red-700"
        />

        <h2
          id="titulo-eliminar-movimiento"
          className="text-xl font-bold"
        >
          ¿Eliminar movimiento?
        </h2>

        <p className="mt-2 text-sm text-slate-600">
          Se eliminará definitivamente{" "}
          {aEliminar?.description ||
            (aEliminar && nombreCategoria(aEliminar.category_id))}
          .
          {aEliminar?.affects_balance === false ? " Se actualizarán las métricas, sin modificar el saldo." : " El saldo se actualizará automáticamente."}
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
            className="min-h-11 cursor-pointer rounded-xl border border-emerald-900/25 px-3 font-semibold"
          >
            Cancelar
          </button>

          <button
            type="button"
            disabled={ocupado}
            onClick={borrarMovimiento}
            className="min-h-11 cursor-pointer rounded-xl bg-red-700 px-3 font-semibold text-white disabled:opacity-50"
          >
            {ocupado ? "Eliminando…" : "Eliminar"}
          </button>

        </div>

      </dialog>

    </section>
  );
}
