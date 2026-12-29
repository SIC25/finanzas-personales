"use client";
import { useMemo, useState, type FormEvent, type ReactNode } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, Plus, Clock, AlertCircle, CheckCircle2 } from "lucide-react";
import Link from "next/link";
import { ModalOperacion, CancelarModal, ConfirmarOperacion } from "../componentes/modal";
import { useNotificaciones } from "../../notificaciones/proveedor";
import { exito, errorAviso, resultadoAviso } from "../../notificaciones/modelo";
import { dinero, monedas, type Cuenta, type Moneda } from "../finanzas";
import { sumarDias } from "../prestamos-modelo";
import { gestionarEvento } from "./actions";
import { diasCalendario, eventosCalendario, moverMes, mesValidoCalendario, tiposCalendario, tiposEvento, type Evento, type Fuentes, type Manual } from "./modelo";

const tarjeta="rounded-2xl border border-emerald-900/10 bg-white p-4 sm:p-5";
const campo="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm";
const colores={tarjeta:"bg-red-100 text-red-900",cierre:"bg-slate-200 text-slate-800",prestamo:"bg-emerald-100 text-emerald-900",deuda:"bg-amber-100 text-amber-900",recurrente:"bg-blue-100 text-blue-900",meta:"bg-violet-100 text-violet-900",manual:"bg-teal-100 text-teal-900"};
const coloresPunto={tarjeta:"bg-red-600",cierre:"bg-slate-500",prestamo:"bg-emerald-600",deuda:"bg-amber-600",recurrente:"bg-blue-600",meta:"bg-violet-600",manual:"bg-teal-600"};
const estados=["Pendiente","Vencido","Completado","Previsto","Registrado"];
const etiquetaFecha=(f:string)=>new Intl.DateTimeFormat("es-PE",{day:"numeric",month:"long",year:"numeric",timeZone:"UTC"}).format(new Date(f+"T00:00:00Z"));
const etiquetaMes=(f:string)=>new Intl.DateTimeFormat("es-PE",{month:"long",year:"numeric",timeZone:"UTC"}).format(new Date(f+"-01T00:00:00Z"));
const etiquetaEstado=(estado:string)=>estado==="Vencido"?"text-red-800 bg-red-50":estado==="Completado"?"text-emerald-800 bg-emerald-50":"text-slate-700 bg-slate-100";
function Campo({nombre,children}:{nombre:string;children:ReactNode}){return <label className="grid min-w-0 gap-1 text-sm font-semibold">{nombre}{children}</label>;}
function Formulario({evento,fecha,cuentas,ocupado,guardar}:{evento?:Manual;fecha:string;cuentas:Cuenta[];ocupado:boolean;guardar:(f:FormData)=>void}){
  const [cuenta,setCuenta]=useState(evento?.account_id??"");
  const [moneda,setMoneda]=useState<Moneda>(evento?.currency??"PEN");
  const vinculada=cuentas.find(c=>c.id===cuenta);
  function enviar(e:FormEvent<HTMLFormElement>){e.preventDefault();const f=new FormData(e.currentTarget);f.set("op",evento?"edit":"create");if(evento)f.set("id",evento.id);f.set("currency",vinculada?.currency??moneda);guardar(f);}
  return <form className="space-y-4" onSubmit={enviar}>
    <Campo nombre="Título"><input name="title" className={campo} defaultValue={evento?.title} required maxLength={100} placeholder="Ej. Pago de internet"/></Campo>
    <div className="grid gap-3 sm:grid-cols-2">
      <Campo nombre="Fecha"><input type="date" name="date" className={campo} required min="1900-01-01" max="2100-12-31" defaultValue={evento?.due_on??fecha}/></Campo>
      <Campo nombre="Tipo"><select name="kind" className={campo} defaultValue={evento?.kind??"reminder"}>{Object.entries(tiposEvento).map(([v,n])=><option key={v} value={v}>{n}</option>)}</select></Campo>
      <Campo nombre="Cuenta (opcional)"><select name="account" className={campo} value={cuenta} onChange={e=>setCuenta(e.target.value)}><option value="">Personal · solo yo</option>{cuentas.map(c=><option key={c.id} value={c.id}>{c.name} · {c.currency}</option>)}</select></Campo>
      <Campo nombre="Moneda"><select className={campo} disabled={!!vinculada} value={vinculada?.currency??moneda} onChange={e=>setMoneda(e.target.value as Moneda)}>{monedas.map(m=><option key={m}>{m}</option>)}</select></Campo>
      <Campo nombre="Importe estimado (opcional)"><input name="amount" inputMode="decimal" pattern="[0-9]{1,9}([.,][0-9]{1,2})?" className={campo} placeholder="0.00" defaultValue={evento?.amount_cents?(evento.amount_cents/100).toFixed(2):""}/></Campo>
      <Campo nombre="Estado"><select name="completed" className={campo} defaultValue={String(evento?.completed??false)}><option value="false">Pendiente</option><option value="true">Completado</option></select></Campo>
    </div>
    {vinculada?.is_shared&&<p className="modal-resumen">Los miembros con acceso a esta cuenta podrán ver el recordatorio. Solo el propietario puede modificarlo.</p>}
    <Campo nombre="Notas"><textarea name="notes" rows={3} maxLength={500} className={campo} defaultValue={evento?.notes}/></Campo>
    <p className="modal-resumen">Este recordatorio no genera movimientos ni modifica saldos. Registra el pago o cobro en su módulo correspondiente.</p>
    <div className="modal-acciones"><CancelarModal/><button className="modal-primario" disabled={ocupado}>{ocupado?"Guardando…":"Guardar recordatorio"}</button></div>
  </form>;
}

export function CalendarioPanel({fuentes,hoy,manualDisponible,faltantes}:{fuentes:Fuentes;hoy:string;manualDisponible:boolean;faltantes:string}){
  const [mes,setMes]=useState(hoy.slice(0,7));
  const [dia,setDia]=useState("");
  const [cuenta,setCuenta]=useState("");
  const [tipo,setTipo]=useState("");
  const [estado,setEstado]=useState("");
  const [vista,setVista]=useState<"calendario"|"agenda">("calendario");
  const [alcance,setAlcance]=useState<"mes"|"vencidos"|"proximos">("mes");
  const [formulario,setFormulario]=useState<Manual|"nuevo"|null>(null);
  const [ocupado,setOcupado]=useState(false);
  const {avisar}=useNotificaciones();
  const propias=fuentes.cuentas.filter(c=>c.access_role==="owner"&&!c.archived_at);
  const mapaCuentas=new Map(fuentes.cuentas.map(c=>[c.id,c]));
  const lista=useMemo(()=>eventosCalendario(fuentes,mes,hoy),[fuentes,mes,hoy]);
  const proximosBase=useMemo(()=>{
    const m=hoy.slice(0,7);
    return [...new Map([...eventosCalendario(fuentes,m,hoy),...eventosCalendario(fuentes,moverMes(m,1),hoy)].map(e=>[e.id,e])).values()].sort((a,b)=>a.fecha.localeCompare(b.fecha)||a.titulo.localeCompare(b.titulo));
  },[fuentes,hoy]);
  const coincide=(e:Evento)=>(!cuenta||(cuenta==="personal"?e.cuenta===null:e.cuenta===cuenta))&&(!tipo||e.tipo===tipo)&&(!estado||e.estado===estado);
  const delMes=lista.filter(e=>e.fecha.startsWith(mes)&&coincide(e));
  const vencidos=lista.filter(e=>e.estado==="Vencido"&&coincide(e));
  const proximos=proximosBase.filter(e=>e.fecha>=hoy&&e.fecha<=sumarDias(hoy,7)&&["Pendiente","Previsto"].includes(e.estado)&&coincide(e));
  const agenda=alcance==="vencidos"?vencidos:alcance==="proximos"?proximos:dia?delMes.filter(e=>e.fecha===dia):delMes;
  const porDia=new Map<string,Evento[]>();
  for(const e of delMes){const lista=porDia.get(e.fecha)??[];lista.push(e);porDia.set(e.fecha,lista);}
  function cambiarMes(nuevo:string){if(!mesValidoCalendario(nuevo))return;setMes(nuevo);setDia("");setAlcance("mes");}
  async function operar(f:FormData,cerrar:()=>void){
    setOcupado(true);
    const op=f.get("op");
    try{
      const error=await gestionarEvento(f);
      avisar(resultadoAviso(error,exito(op==="delete"?"Recordatorio eliminado":op==="edit"?"Recordatorio actualizado":"Recordatorio creado")));
      if(!error){
        cerrar();
        if(op!=="delete"){const fecha=String(f.get("date"));setMes(fecha.slice(0,7));setDia(fecha);setCuenta("");setTipo("");setEstado("");setAlcance("mes");}
      }
    }catch{avisar(errorAviso("No se pudo completar la operación. Revisa tu conexión."));}
    finally{setOcupado(false);}
  }
  const mostrar=(e:Evento)=>{
    const c=e.cuenta?mapaCuentas.get(e.cuenta):null;
    const editable=e.manual&&(!e.cuenta||c?.access_role==="owner");
    return <article key={e.id} className="grid min-w-0 gap-2 border-b border-slate-100 py-3 last:border-0 sm:grid-cols-[5rem_minmax(0,1fr)_auto] sm:items-start">
      <div className="flex items-center gap-2 sm:block"><strong className="text-lg tabular-nums">{e.fecha.slice(8)}</strong><span className="text-xs text-slate-500 sm:block">{etiquetaFecha(e.fecha).replace(/^\d+ de /,"")}</span></div>
      <div className="min-w-0 space-y-1"><div className="flex flex-wrap items-center gap-2"><span className={"rounded-md px-2 py-0.5 text-xs font-medium "+colores[e.tipo]}>{tiposCalendario[e.tipo]}</span><span className={"rounded-md px-2 py-0.5 text-xs font-medium "+etiquetaEstado(e.estado)}>{e.estado}</span></div>
        <h3 className="break-words font-semibold">{e.titulo}</h3>
        <p className="text-xs text-slate-600">{c?.name??"Personal"}{e.manual?" · "+tiposEvento[e.manual.kind]:""}</p>{e.detalle&&<p className="break-words text-sm text-slate-600">{e.detalle}</p>}
        {e.enlace&&<Link href={e.enlace} className="text-sm font-semibold text-emerald-800 underline underline-offset-2">Ir al módulo de origen</Link>}
        {editable&&<div className="flex flex-wrap gap-3 pt-1">{(!c||!c.archived_at)&&<button type="button" disabled={ocupado} className="text-sm font-semibold text-emerald-800 underline" onClick={()=>setFormulario(e.manual!)}>Editar</button>}
          <ConfirmarOperacion titulo="Eliminar recordatorio" etiqueta="Eliminar" detalle={<>Se eliminará «{e.titulo}» del calendario. No se modificará ningún saldo ni movimiento.</>} ocupado={ocupado} clase="text-sm font-semibold text-red-700 underline" confirmar={cerrar=>{const f=new FormData();f.set("op","delete");f.set("id",e.manual!.id);void operar(f,cerrar);}}/>
        </div>}
      </div>
      <div className="text-sm sm:text-right">{e.importe!==null?<strong className={e.direccion==="income"?"text-emerald-800":e.direccion==="expense"?"text-red-800":"text-slate-700"}>{dinero(e.importe,e.moneda)}</strong>:<span className="text-slate-500">Sin importe</span>}</div>
    </article>;
  };
  const seleccionado=dia||hoy;
  return <div className="space-y-5">
    <header className="flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-3xl font-bold">Calendario financiero</h1><p className="mt-1 text-sm text-slate-600">Organiza vencimientos, cobros y recordatorios de tus cuentas.</p></div><button type="button" className="modal-primario" disabled={!manualDisponible||ocupado} onClick={()=>setFormulario("nuevo")}><Plus size={18} aria-hidden="true"/>Nuevo recordatorio</button></header>
    {!manualDisponible&&<p role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Aplica la migración de calendario en Supabase para crear recordatorios. Los eventos automáticos siguen disponibles.</p>}
    {faltantes&&<p role="status" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">Faltan migraciones de: {faltantes}. Sus eventos aún no se pueden mostrar.</p>}
    <div className="grid gap-3 sm:grid-cols-3">
      {([{nombre:"Eventos del mes",valor:delMes.length,Icono:CalendarDays,alcance:"mes",color:"text-emerald-800"},{nombre:"Vencidos pendientes",valor:vencidos.length,Icono:AlertCircle,alcance:"vencidos",color:"text-red-800"},{nombre:"Próximos 7 días",valor:proximos.length,Icono:Clock,alcance:"proximos",color:"text-amber-800"}] as const).map(({nombre,valor,Icono,alcance:a,color})=><button type="button" key={a} onClick={()=>{setAlcance(a);setDia("");if(a!=="mes")setVista("agenda");}} className={tarjeta+" text-left hover:border-emerald-700 "+(alcance===a?"ring-1 ring-emerald-700":"")} aria-pressed={alcance===a}><span className="flex items-center justify-between gap-2 text-sm text-slate-600">{nombre}<Icono className={color} size={20}/></span><strong className={"mt-2 block text-3xl "+color}>{valor}</strong></button>)}
    </div>
    <div className={tarjeta+" space-y-4"}>
      <div className="flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-2"><button type="button" aria-label="Mes anterior" className="modal-secundario !px-2" disabled={mes==="1900-01"} onClick={()=>cambiarMes(moverMes(mes,-1))}><ChevronLeft size={18}/></button><h2 className="min-w-0 text-lg font-bold capitalize">{etiquetaMes(mes)}</h2><button type="button" aria-label="Mes siguiente" className="modal-secundario !px-2" disabled={mes==="2100-12"} onClick={()=>cambiarMes(moverMes(mes,1))}><ChevronRight size={18}/></button><button type="button" className="modal-secundario" onClick={()=>cambiarMes(hoy.slice(0,7))}>Hoy</button></div>
        <div className="flex gap-1 rounded-lg bg-slate-100 p-1">{(["calendario","agenda"] as const).map(v=><button type="button" key={v} aria-pressed={vista===v} className={"rounded-md px-3 py-2 text-sm font-semibold capitalize "+(vista===v?"bg-white text-emerald-800 shadow-sm":"text-slate-600")} onClick={()=>{setVista(v);if(v==="calendario")setAlcance("mes");}}>{v}</button>)}</div>
      </div>
      <div className="grid gap-3 sm:grid-cols-3"><Campo nombre="Cuenta"><select value={cuenta} onChange={e=>setCuenta(e.target.value)} className={campo}><option value="">Todas las cuentas</option><option value="personal">Recordatorios personales</option>{fuentes.cuentas.map(c=><option key={c.id} value={c.id}>{c.name} · {c.currency}</option>)}</select></Campo><Campo nombre="Tipo de evento"><select value={tipo} onChange={e=>setTipo(e.target.value)} className={campo}><option value="">Todos los tipos</option>{Object.entries(tiposCalendario).map(([id,n])=><option key={id} value={id}>{n}</option>)}</select></Campo><Campo nombre="Estado"><select value={estado} onChange={e=>setEstado(e.target.value)} className={campo}><option value="">Todos los estados</option>{estados.map(e=><option key={e}>{e}</option>)}</select></Campo></div>
      {vista==="calendario"&&<>
        <div className="grid grid-cols-7 gap-px overflow-hidden rounded-xl border border-slate-200 bg-slate-200">
          {["Lun","Mar","Mié","Jue","Vie","Sáb","Dom"].map(d=><div key={d} className="bg-slate-50 py-2 text-center text-xs font-semibold text-slate-600">{d}</div>)}
          {diasCalendario(mes).map(f=>{const dentro=f.startsWith(mes),esHoy=f===hoy,seleccionado=f===dia,ev=porDia.get(f)??[];return <button type="button" key={f} disabled={!dentro} aria-label={etiquetaFecha(f)+", "+ev.length+" eventos"} aria-pressed={seleccionado} onClick={()=>{setDia(f===dia?"":f);setAlcance("mes");}} className={"min-h-[4.25rem] min-w-0 p-1 text-left align-top transition-colors sm:min-h-[6.5rem] sm:p-2 "+(!dentro?"bg-slate-50 text-slate-400":seleccionado?"bg-emerald-50 ring-2 ring-inset ring-emerald-600":"bg-white hover:bg-slate-50")}><span className={"inline-flex size-6 items-center justify-center rounded-full text-xs font-semibold "+(esHoy?"bg-emerald-800 text-white":"")}>{Number(f.slice(8))}</span>
            <span className="mt-1 flex flex-wrap gap-1 md:hidden">{ev.slice(0,4).map(e=><span key={e.id} aria-hidden="true" className={"size-2 rounded-full "+coloresPunto[e.tipo]}/>)}{ev.length>4&&<span className="text-[10px]">+{ev.length-4}</span>}</span>
            <span className="mt-1 hidden space-y-1 md:block">{ev.slice(0,2).map(e=><span key={e.id} className={"block truncate rounded px-1 py-1 text-[10px] font-medium "+colores[e.tipo]}>{e.titulo}</span>)}{ev.length>2&&<span className="block text-[10px] text-slate-500">+{ev.length-2} más</span>}</span>
          </button>;})}
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-2">{Object.entries(tiposCalendario).map(([k,n])=><span key={k} className="inline-flex items-center gap-1.5 text-xs text-slate-600"><span aria-hidden="true" className={"size-2 rounded-full "+coloresPunto[k as keyof typeof coloresPunto]}/>{n}</span>)}</div>
      </>}
    </div>
    <section className={tarjeta}><header className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="text-lg font-bold">{alcance==="vencidos"?"Vencimientos pendientes":alcance==="proximos"?"Agenda de los próximos 7 días":dia?etiquetaFecha(dia):"Agenda del mes"}</h2><p className="text-sm text-slate-600">{agenda.length} {agenda.length===1?"evento":"eventos"}</p></div>{(dia||alcance!=="mes")&&<button type="button" className="modal-secundario" onClick={()=>{setDia("");setAlcance("mes");}}>Ver todo el mes</button>}</header>
      {agenda.length?agenda.map(mostrar):<div className="py-8 text-center text-slate-500"><CheckCircle2 size={28} className="mx-auto mb-2 text-emerald-700"/><p className="text-sm">No hay eventos para esta selección.</p></div>}
    </section>
    <p className="text-xs text-slate-600">Los eventos automáticos se actualizan desde los módulos de origen; los recordatorios manuales no alteran tus finanzas. Los vencimientos de tarjetas son estimaciones según los registros disponibles.</p>
    {formulario&&<ModalOperacion titulo={formulario==="nuevo"?"Nuevo recordatorio":"Editar recordatorio"} descripcion="Organiza un compromiso sin registrar un movimiento." ocupado={ocupado} cerrar={()=>setFormulario(null)}><Formulario fecha={dia|| (mes===hoy.slice(0,7)?seleccionado:mes+"-01")} evento={formulario==="nuevo"?undefined:formulario} cuentas={propias} ocupado={ocupado} guardar={f=>void operar(f,()=>setFormulario(null))}/></ModalOperacion>}
  </div>;
}
