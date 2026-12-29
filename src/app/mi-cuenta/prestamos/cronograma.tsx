"use client";

import { useState } from "react";
import { CalendarDays, CalendarClock, ChevronDown, ChevronUp } from "lucide-react";
import { dinero, type Moneda } from "../finanzas";
import { ModalOperacion, CancelarModal } from "../componentes/modal";
import { estadoCuota, fechaCuotaCorta, limitesVencimiento, resumenVisualCronograma, type CuotaResumen } from "./cronograma-modelo";
import estilos from "./cronograma.module.css";

const colores = {
  Pendiente:"bg-slate-100 text-slate-700",
  Próxima:"bg-amber-100 text-amber-900",
  Vencida:"bg-red-100 text-red-800",
  Pagada:"bg-emerald-100 text-emerald-900",
  Anulada:"bg-slate-100 text-slate-600",
};
const formatoNumero=(n:number)=>String(n).padStart(2,"0");
const filasIniciales=6;

function EstadoCuota({cuota,hoy,anulado}:{cuota:CuotaResumen;hoy:string;anulado:boolean}){
  const estado=estadoCuota(cuota,hoy,anulado);
  return <span className={"inline-flex rounded-full px-2 py-1 text-xs font-semibold "+colores[estado]}>{estado}</span>;
}

export function ProximoCobro({filas,anulado,hoy,moneda}:{filas:CuotaResumen[];anulado:boolean;hoy:string;moneda:Moneda}){
  const {proxima,pagadas,total,avance}=resumenVisualCronograma(filas,anulado);
  return <div className="space-y-3">
    <section className="rounded-xl bg-[#063d2e] p-4 text-white sm:p-5" aria-label="Próximo cobro">
      {proxima?<div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm text-emerald-100">{proxima.due_on<hoy?"Cobro pendiente vencido":"Próximo cobro"}</p>
          <p className="mt-1 break-words text-2xl font-bold tabular-nums sm:text-3xl">{dinero(proxima.pendiente,moneda)}</p>
          <p className="mt-1 text-xs text-emerald-100">Cuota {formatoNumero(proxima.number)} de {total}{proxima.pendiente<proxima.principal_cents+proxima.interest_cents?" · Abonada parcialmente":""}</p>
        </div>
        <div className="flex items-center gap-3 rounded-lg bg-white/10 px-3 py-2">
          <CalendarDays aria-hidden="true" className="size-5 shrink-0 text-emerald-100"/>
          <div><p className="text-xs text-emerald-100">Vencimiento</p><time dateTime={proxima.due_on} className="block font-semibold">{fechaCuotaCorta(proxima.due_on)}</time></div>
        </div>
      </div>:<div><p className="font-semibold">{anulado?"Préstamo anulado":"Sin cuotas pendientes"}</p><p className="mt-1 text-sm text-emerald-100">{anulado?"No hay cobros por realizar en este registro.": "El cronograma no registra importes pendientes de cobro."}</p></div>}
    </section>
    {!anulado&&<div className="space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs"><span className="text-slate-600">Progreso del préstamo</span><strong>{pagadas} de {total} cuotas pagadas</strong></div>
      <div className="h-2 overflow-hidden rounded-full bg-emerald-100" role="progressbar" aria-label="Cuotas pagadas" aria-valuemin={0} aria-valuemax={Math.max(total,1)} aria-valuenow={pagadas}>
        <div className="h-full rounded-full bg-emerald-700" style={{width:`${avance}%`}}/>
      </div>
    </div>}
  </div>;
}

type Guardar = (f:FormData, onSuccess?:()=>void)=>void;
type Props = { filas:CuotaResumen[]; loan:string; inicio:string; moneda:Moneda; hoy:string; anulado:boolean; editable:boolean; ocupado:boolean; guardar:Guardar };

export function CronogramaCobro({filas,loan,inicio,moneda,hoy,anulado,editable,ocupado,guardar}:Props){
  const [todas,setTodas]=useState(false);
  const [edicion,setEdicion]=useState("");
  const cuotaEditando=filas.find(c=>c.id===edicion&&c.pendiente>0);
  const visibles=todas?filas:filas.slice(0,filasIniciales);
  const conAcciones=editable&&filas.some(c=>c.pendiente>0);
  const puedeEditar=(c:CuotaResumen)=>editable&&c.pendiente>0;
  const botonFecha=(c:CuotaResumen)=>puedeEditar(c)&&<button type="button" className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-emerald-800 hover:border-emerald-600 hover:bg-emerald-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 disabled:opacity-50" aria-label={`Cambiar vencimiento de cuota ${c.number}`} title={`Cambiar fecha de cuota ${c.number}`} disabled={ocupado} onClick={()=>setEdicion(c.id)}>
    <CalendarClock className="size-4" aria-hidden="true"/>
  </button>;
  const fecha=(c:CuotaResumen)=><><time dateTime={c.due_on} className="block font-semibold text-slate-800">{fechaCuotaCorta(c.due_on)}</time>{c.due_on!==c.original_due_on&&<span className="mt-1 block text-xs text-slate-500">Original: <time dateTime={c.original_due_on}>{fechaCuotaCorta(c.original_due_on)}</time></span>}</>;
  const pendiente=(c:CuotaResumen)=>anulado?"—":dinero(c.pendiente,moneda);

  return <section className={estilos.contenedor+" min-w-0 space-y-3"} aria-label="Cronograma de cobro">
    <header className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">Cronograma de cobro</h3><span className="text-xs text-slate-600">{filas.length} {filas.length===1?"cuota":"cuotas"}</span></header>
    {!filas.length&&<p className="text-sm text-slate-600">No se registraron cuotas para este préstamo.</p>}
    {!!filas.length&&<>
      <div className={estilos.tabla+" overflow-x-auto rounded-xl border border-slate-200"}>
        <table className="w-full text-left text-sm tabular-nums">
          <thead className="bg-slate-50 text-xs text-slate-600"><tr>
            <th scope="col" className="px-2.5 py-3">Cuota</th><th scope="col" className="px-2.5 py-3">Vencimiento</th>
            <th scope="col" className="px-2.5 py-3 text-right">Capital</th><th scope="col" className="px-2.5 py-3 text-right">Interés</th>
            <th scope="col" className="px-2.5 py-3 text-right">Pendiente</th><th scope="col" className="px-2.5 py-3">Estado</th>
            {conAcciones&&<th scope="col" className="px-2.5 py-3 text-center">Acción</th>}
          </tr></thead>
          <tbody className="divide-y divide-slate-100">{visibles.map(c=><tr key={c.id} className="bg-white hover:bg-slate-50/70">
            <th scope="row" className="px-2.5 py-3 font-semibold">{formatoNumero(c.number)}</th>
            <td className="whitespace-nowrap px-2.5 py-3">{fecha(c)}</td>
            <td className="whitespace-nowrap px-2.5 py-3 text-right">{dinero(c.principal_cents,moneda)}</td>
            <td className="whitespace-nowrap px-2.5 py-3 text-right">{dinero(c.interest_cents,moneda)}</td>
            <td className="whitespace-nowrap px-2.5 py-3 text-right font-semibold">{pendiente(c)}{!anulado&&c.pendiente>0&&c.pendiente<c.principal_cents+c.interest_cents&&<span className="block text-xs font-normal text-slate-600">Abono parcial</span>}</td>
            <td className="px-2.5 py-3"><EstadoCuota cuota={c} hoy={hoy} anulado={anulado}/></td>
            {conAcciones&&<td className="px-2.5 py-3 text-center">{botonFecha(c)||<span className="text-slate-400">—</span>}</td>}
          </tr>)}</tbody>
        </table>
      </div>
      <div className={estilos.tarjetas}>{visibles.map(c=><article key={c.id} className="min-w-0 rounded-xl border border-slate-200 bg-white p-3">
        <div className="flex flex-wrap items-center gap-3">
          <div aria-hidden="true" className="grid size-12 shrink-0 place-content-center rounded-lg bg-emerald-50 text-center text-emerald-800"><strong className="text-xl leading-none">{Number(c.due_on.slice(8))}</strong><span className="text-xs font-semibold uppercase">{fechaCuotaCorta(c.due_on).split(" ")[1]}</span></div>
          <div className="min-w-0 flex-1"><h4 className="text-sm font-semibold">Cuota {formatoNumero(c.number)} de {filas.length}</h4><div className="mt-1 text-sm">{fecha(c)}</div><div className="mt-1"><EstadoCuota cuota={c} hoy={hoy} anulado={anulado}/></div></div>
          {botonFecha(c)}
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3 border-t border-slate-100 pt-3 sm:grid-cols-3">
          <div><p className="text-xs text-slate-600">Capital</p><strong className="break-words text-sm tabular-nums">{dinero(c.principal_cents,moneda)}</strong></div>
          <div><p className="text-xs text-slate-600">Interés</p><strong className="break-words text-sm tabular-nums">{dinero(c.interest_cents,moneda)}</strong></div>
          <div className="col-span-2 sm:col-span-1"><p className="text-xs text-slate-600">Pendiente</p><strong className="break-words text-base text-emerald-800 tabular-nums">{pendiente(c)}</strong>{!anulado&&c.pendiente>0&&c.pendiente<c.principal_cents+c.interest_cents&&<p className="text-xs text-slate-600">Abono parcial</p>}</div>
        </div>
      </article>)}</div>
      {filas.length>filasIniciales&&<button type="button" aria-expanded={todas} className="mx-auto flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-semibold text-emerald-800 hover:bg-emerald-50" onClick={()=>setTodas(v=>!v)}>{todas?"Mostrar menos cuotas":`Ver las ${filas.length} cuotas`}{todas?<ChevronUp className="size-4" aria-hidden="true"/>:<ChevronDown className="size-4" aria-hidden="true"/>}</button>}
    </>}
    {editable&&cuotaEditando&&<ModalOperacion titulo="Editar vencimiento" descripcion={`Cuota ${formatoNumero(cuotaEditando.number)} de ${filas.length}`} ocupado={ocupado} cerrar={()=>setEdicion("")}>
      <form className="space-y-4" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);f.set("op","due");f.set("loan",loan);f.set("item",cuotaEditando.id);guardar(f,()=>setEdicion(""));}}>
        <div className="modal-resumen space-y-2">
          <div className="flex flex-wrap justify-between gap-2"><span>Importe de la cuota</span><strong>{dinero(cuotaEditando.principal_cents+cuotaEditando.interest_cents,moneda)}</strong></div>
          <div className="flex flex-wrap justify-between gap-2"><span>Pendiente de cobro</span><strong>{dinero(cuotaEditando.pendiente,moneda)}</strong></div>
          <div className="flex flex-wrap justify-between gap-2"><span>Fecha original</span><strong>{fechaCuotaCorta(cuotaEditando.original_due_on)}</strong></div>
        </div>
        <label className="grid gap-1 text-sm font-medium">Nueva fecha de vencimiento
          <input type="date" name="date" required defaultValue={cuotaEditando.due_on} {...limitesVencimiento(filas,cuotaEditando,inicio)} className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2"/>
        </label>
        <p className="text-xs text-slate-600">El cambio no modifica el capital, los intereses ni el importe de la cuota. La nueva fecha debe respetar el orden del cronograma.</p>
        <div className="modal-acciones"><CancelarModal/><button type="submit" className="modal-primario" disabled={ocupado}>{ocupado?"Guardando…":"Guardar cambios"}</button></div>
      </form>
    </ModalOperacion>}
  </section>;
}
