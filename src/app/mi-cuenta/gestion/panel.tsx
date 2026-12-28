"use client";

import { AbrirModal, CancelarModal, ConfirmarOperacion } from "../componentes/modal";

import { useNotificaciones } from "../../notificaciones/proveedor";
import { avisoGestion, advertencia, exito, info, errorAviso, resultadoAviso, type Aviso } from "../../notificaciones/modelo";

import { useState, type FormEvent, type ReactNode } from "react";
import { ArrowLeftRight, CalendarDays, Target, ChartColumn, Bell, FileDown } from "lucide-react";
import { calcularSaldos, centimos, dinero, type Cuenta, type Categoria, type Movimiento } from "../finanzas";
import type { Deuda, AbonoDeuda } from "../deudas-modelo";
import type { Prestamo as PrestamoOtorgado, Pago } from "../prestamos-modelo";
import { type Planificacion, type TablaPlan, alertasPlan, gastoPresupuesto, serieAnual, siguienteDia } from "../gestion-modelo";
import { gestionarFinanzas } from "../gestion-actions";
import { columnasCSV, csvSeguro, filasMovimientos } from "../gestion-csv";
import { crearXlsx } from "../gestion-exportar";

const campo="mt-1 min-h-10 w-full rounded-xl border border-emerald-900/20 bg-white px-3 text-sm";
const boton="min-h-10 rounded-xl bg-emerald-800 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-50";
const secundario="min-h-10 rounded-xl border border-emerald-900/20 bg-white px-3 py-2 text-sm font-semibold hover:bg-emerald-50 disabled:opacity-50";
const importe=(n:number)=>(n/100).toFixed(2);
function Caja({titulo,children}:{titulo:string;children:ReactNode}){return <section className="min-w-0 space-y-4 rounded-2xl border border-emerald-900/10 bg-white p-4 sm:p-5"><h2 className="text-lg font-bold">{titulo}</h2>{children}</section>;}
function Campo({label,children}:{label:string;children:ReactNode}){return <label className="block text-sm font-semibold">{label}{children}</label>;}
function Texto({name,valor="",max=80,required=true}:{name:string;valor?:string;max?:number;required?:boolean}){return <input name={name} defaultValue={valor} maxLength={max} required={required} className={campo}/>;}
function Monto({name,valor="",required=true}:{name:string;valor?:string;required?:boolean}){return <input name={name} defaultValue={valor} required={required} inputMode="decimal" pattern="[0-9]{1,9}([.,][0-9]{1,2})?" className={campo}/>;}
function Fecha({name="fecha",valor,required=true,max}:{name?:string;valor:string;required?:boolean;max?:string}){return <input type="date" name={name} defaultValue={valor} required={required} max={max} className={campo}/>;}
function Formulario({op,cuenta,id,children,etiqueta="Guardar",esPagoTarjeta=false,metaPrevia=false,categoriaArchivada=false,presupuestoInfo}:{op:string;cuenta?:string;id?:string;children:ReactNode;etiqueta?:string;esPagoTarjeta?:boolean;metaPrevia?:boolean;categoriaArchivada?:boolean;presupuestoInfo?:(f:FormData)=>{existente:boolean;aviso?:Aviso}}){
  const [ocupado,setOcupado]=useState(false);const {avisar}=useNotificaciones();
  async function enviar(e:FormEvent<HTMLFormElement>,cerrar:()=>void){
    e.preventDefault();if(ocupado)return;setOcupado(true);
    const form=e.currentTarget;
    try {const f=new FormData(form);const r=await gestionarFinanzas(f);const objetivo=centimos(String(f.get("importe")??"")),ahorrado=centimos(String(f.get("ahorrado")??""));const presupuesto=presupuestoInfo?.(f);avisar(resultadoAviso(r,avisoGestion(f,{tarjeta:esPagoTarjeta,categoriaArchivada,presupuestoExistente:presupuesto?.existente,metaAlcanzada:op==="meta"&&!metaPrevia&&objetivo!==null&&ahorrado!==null&&ahorrado>=objetivo})));if(!r&&presupuesto?.aviso)avisar(presupuesto.aviso);if(!r)cerrar();}
    catch{avisar(errorAviso("No se pudo completar la operación."));}finally{setOcupado(false);}
  }
  return <AbrirModal titulo={etiqueta} ocupado={ocupado}>{cerrar=><form onSubmit={e=>enviar(e,cerrar)} className="space-y-3"><input type="hidden" name="op" value={op}/>{cuenta&&<input type="hidden" name="cuenta" value={cuenta}/>} {id&&<input type="hidden" name="id" value={id}/>}
    <fieldset disabled={ocupado} className="space-y-3">{children}<div className="modal-acciones"><CancelarModal/><button type="submit" className={boton}>{ocupado?"Guardando…":etiqueta}</button></div></fieldset>
  </form>}</AbrirModal>;
}
function Eliminar({tabla,id}:{tabla:TablaPlan;id:string}){
  const [ocupado,setOcupado]=useState(false);const {avisar}=useNotificaciones();
  return <div className="mt-2"><ConfirmarOperacion titulo="¿Eliminar registro?" detalle={tabla==="transfers"?"Se eliminará la transferencia y se revertirán ambos saldos.":"Se eliminará este registro. Esta acción no se puede deshacer."} etiqueta="Eliminar" clase="text-sm font-semibold text-red-700" ocupado={ocupado} confirmar={async cerrar=>{
    setOcupado(true);const f=new FormData();f.set("op","eliminar");f.set("tabla",tabla);f.set("id",id);
    try{const r=await gestionarFinanzas(f);avisar(resultadoAviso(r,avisoGestion(f)));if(!r)cerrar();}catch{avisar(errorAviso("No se pudo eliminar."));}finally{setOcupado(false);}
  }}/></div>;
}
function Categorias({categorias,tipo}:{categorias:Categoria[];tipo?:"income"|"expense"}){
  return <select name="categoria" required className={campo} defaultValue=""><option value="" disabled>Selecciona una categoría</option>{categorias.filter(c=>!c.archived_at&&(!tipo||c.movement_type===tipo)).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select>;
}
function iniciarDescarga(nombre:string,blob:Blob){const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download=nombre;a.click();setTimeout(()=>URL.revokeObjectURL(url),500);}
function Barra({valor,max}:{valor:number;max:number}){return <div className="h-2.5 rounded-full bg-emerald-100 overflow-hidden" aria-hidden="true"><div className={`h-full rounded-full ${valor>max?"bg-red-700":"bg-emerald-700"}`} style={{width:`${Math.max(0,Math.min(100,max?valor/max*100:0))}%`}}/></div>;}
const pestanas=[{id:"operaciones",nombre:"Operaciones",Icono:ArrowLeftRight},{id:"plan",nombre:"Planificación",Icono:Target},{id:"agenda",nombre:"Agenda",Icono:CalendarDays},{id:"reportes",nombre:"Reportes",Icono:ChartColumn}] as const;
export function GestionPanel({cuentas,movimientos,categorias,plan,hoy,notificaciones,prestamos,pagosPrestamo,deudas,abonosDeuda}:{cuentas:Cuenta[];movimientos:Movimiento[];categorias:Categoria[];plan:Planificacion;hoy:string;notificaciones:boolean;prestamos:PrestamoOtorgado[];pagosPrestamo:Pago[];deudas:Deuda[];abonosDeuda:AbonoDeuda[]}){
  const {avisar}=useNotificaciones();
  function descargar(nombre:string,crear:()=>Blob){try{iniciarDescarga(nombre,crear());avisar(exito("Descarga iniciada",nombre));}catch{avisar(errorAviso("No se pudo generar el archivo."));}}
  const [pestana,setPestana]=useState<typeof pestanas[number]["id"]>("operaciones");
  const activas=cuentas.filter(c=>!c.archived_at);
  const [id,setId]=useState(activas[0]?.id??"");
  const cuenta=activas.find(c=>c.id===id)??activas[0];
  const propias=activas.filter(c=>c.access_role==="owner");
  const admin=cuenta?.access_role==="owner";
  const [destino,setDestino]=useState("");
  const [tipoRec,setTipoRec]=useState<"income"|"expense">("expense");
  const [anio,setAnio]=useState(hoy.slice(0,4));
  const [alcance,setAlcance]=useState("todas");
  const alertas=alertasPlan(plan,cuentas,movimientos,hoy);
  const cats=categorias.filter(c=>!c.account_id||c.account_id===cuenta?.id);
  const nombre=(id:string)=>cuentas.find(c=>c.id===id)?.name??"Cuenta";
  const catNombre=(id:number)=>categorias.find(c=>c.id===id)?.name??"Categoría";
  const informes=alcance==="todas"?cuentas:cuentas.filter(c=>c.id===alcance);
  const serie=serieAnual(informes,movimientos,categorias,anio,hoy,prestamos,pagosPrestamo,deudas,abonosDeuda);
  const resumenFilas:(string|number)[][]=[["Mes","Moneda","Ingresos","Gastos","Balance","Patrimonio registrado"],...serie.map(r=>[r.mes,r.moneda,r.ingresos/100,r.gastos/100,r.balance/100,r.patrimonio/100])];
  const filas=filasMovimientos(informes,movimientos.filter(m=>m.occurred_on.startsWith(anio+"-")&&m.occurred_on<=hoy),categorias);
  const b=propias.find(a=>a.id===destino&&a.id!==cuenta?.id);
  const simbolo=cuenta?.currency??"PEN";
  const moneda=(n:number)=>dinero(n,simbolo);
  const badge="rounded-full bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-900";
  return <div className="space-y-5">
    <header className="flex flex-wrap justify-between items-center gap-3"><h1 className="text-3xl font-bold tracking-tight">Gestión financiera</h1><span className="text-sm text-slate-600">{hoy}</span></header>
    <nav aria-label="Gestión" className="grid grid-cols-2 gap-2 sm:grid-cols-4 print:hidden">{pestanas.map(({id,nombre,Icono})=><button aria-pressed={pestana===id} key={id} className={pestana===id?boton:secundario} onClick={()=>setPestana(id)}><Icono className="mr-1 inline size-4"/>{nombre}</button>)}</nav>
    {alertas.length>0&&pestana!=="reportes"&&<div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950"><h2 className="font-semibold"><Bell className="mr-2 inline size-4"/>Avisos ({alertas.length})</h2><ul className="mt-2 list-disc pl-5 space-y-1">{alertas.map((a,i)=><li key={i}>{a.texto}{a.fecha?" · "+a.fecha:""}</li>)}</ul></div>}
    {pestana!=="reportes"&&<div className="rounded-2xl bg-white p-4"><Campo label="Cuenta"><select value={cuenta?.id??""} className={campo} onChange={e=>{setId(e.target.value);setDestino("");}}>{!cuenta&&<option value="">Crea una cuenta primero</option>}{activas.map(c=><option key={c.id} value={c.id}>{c.name} · {c.currency}{c.access_role!=="owner"?" · Compartida":""}</option>)}</select></Campo>{cuenta&&!admin&&<p className="mt-2 text-sm text-slate-600">Solo el propietario administra esta planificación.</p>}</div>}
    {pestana==="operaciones"&&cuenta&&<div key={cuenta.id} className="grid gap-4 lg:grid-cols-2">
      <Caja titulo="Transferencia o pago de tarjeta">
        {admin&&cuenta.account_type!=="credit_card"&&propias.length>1?<Formulario op="transferencia" cuenta={cuenta.id} esPagoTarjeta={b?.account_type==="credit_card"} etiqueta="Registrar transferencia">
          <Campo label="Destino"><select name="destino" value={destino} required className={campo} onChange={e=>setDestino(e.target.value)}><option value="">Selecciona una cuenta propia</option>{propias.filter(a=>a.id!==cuenta.id).map(a=><option value={a.id} key={a.id}>{a.name} · {a.currency}{a.account_type==="credit_card"?" · Pagar tarjeta":""}</option>)}</select></Campo>
          <Campo label={`Importe debitado (${simbolo})`}><Monto name="importe"/></Campo>
          {b&&b.currency!==simbolo&&<><Campo label={`Importe recibido (${b.currency})`}><Monto name="recibido"/></Campo><p className="text-xs text-slate-600">Ingresa el importe real acreditado por el banco, incluyendo el cambio aplicado. No se mezclan monedas.</p></>}
          <Campo label="Fecha"><Fecha valor={hoy} max={hoy}/></Campo><Campo label="Descripción (opcional)"><Texto name="descripcion" required={false} max={160}/></Campo>
          <p className="text-xs text-slate-600">Modifica ambas cuentas en una sola operación, sin duplicar ingresos ni gastos.</p>
        </Formulario>:<p className="text-sm text-slate-600">Selecciona una cuenta propia de efectivo y otra cuenta propia como destino.</p>}
        <div className="space-y-3">{plan.transfers.filter(t=>t.source_id===cuenta.id||t.destination_id===cuenta.id).map(t=><div key={t.id} className="border-t border-emerald-900/10 pt-3"><p className="font-semibold">{nombre(t.source_id)} → {nombre(t.destination_id)}</p><p className="text-sm">{dinero(t.source_cents,cuentas.find(c=>c.id===t.source_id)?.currency??simbolo)} → {dinero(t.destination_cents,cuentas.find(c=>c.id===t.destination_id)?.currency??simbolo)} · {t.occurred_on}</p>{t.description&&<p className="text-xs">{t.description}</p>}{admin&&<Eliminar tabla="transfers" id={t.id}/>}</div>)}</div>
      </Caja>
      <Caja titulo="Categorías personalizadas">
        {admin&&<Formulario op="categoria" cuenta={cuenta.id} etiqueta="Crear categoría"><Campo label="Tipo"><select name="tipo" className={campo}><option value="expense">Gasto</option><option value="income">Ingreso</option></select></Campo><Campo label="Nombre"><Texto name="nombre"/></Campo></Formulario>}
        {cats.filter(c=>c.account_id===cuenta.id).map(c=><div key={c.id} className="rounded-xl border border-emerald-900/10 p-3 space-y-2"><p className="font-medium">{c.name} · {c.movement_type==="income"?"Ingreso":"Gasto"} {c.archived_at?"· Archivada":""}</p>{admin&&<Formulario etiqueta="Editar categoría" op="categoria-editar" id={String(c.id)} categoriaArchivada={Boolean(c.archived_at)}><Campo label="Nombre"><Texto name="nombre" valor={c.name}/></Campo><Campo label="Estado"><select className={campo} name="archivada" defaultValue={c.archived_at?"true":"false"}><option value="false">Activa</option><option value="true">Archivada</option></select></Campo></Formulario>}</div>)}
        <p className="text-xs text-slate-600">Las categorías predeterminadas se siguen mostrando. Las personalizadas pertenecen a esta cuenta.</p>
      </Caja>
      <Caja titulo="Conciliación y ajustes de saldo">
        <p className="text-sm">Saldo registrado: <strong>{moneda(calcularSaldos([cuenta],movimientos,hoy)[cuenta.id])}</strong>. En tarjetas, un saldo negativo representa deuda.</p>
        {admin&&<Formulario op="ajuste" cuenta={cuenta.id} etiqueta="Registrar ajuste">
          <Campo label="Dirección"><select className={campo} name="tipo"><option value="income">Aumentar saldo / reducir deuda</option><option value="expense">Reducir saldo / aumentar deuda</option></select></Campo>
          <Campo label="Diferencia"><Monto name="importe"/></Campo><Campo label="Fecha"><Fecha valor={hoy} max={hoy}/></Campo><Campo label="Motivo"><Texto name="descripcion" max={160}/></Campo>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" required/>Confirmo la diferencia conciliada con mi cuenta real.</label>
        </Formulario>}
        <p className="text-xs text-slate-600">Los ajustes corrigen el saldo sin modificar ingresos ni gastos; no son pagos ni transferencias.</p>
        {plan.balance_adjustments.filter(a=>a.account_id===cuenta.id).map(a=><div key={a.id} className="border-t pt-2"><p className="text-sm">{a.description} · {a.movement_type==="expense"?"−":"+"}{moneda(a.amount_cents)} · {a.occurred_on}</p>{admin&&<Eliminar tabla="balance_adjustments" id={a.id}/>}</div>)}
      </Caja>
      <Caja titulo="Importar movimientos CSV">
        {admin?<Formulario op="importar" cuenta={cuenta.id} etiqueta="Importar registros">
          <button type="button" className={secundario} onClick={()=>descargar("plantilla-movimientos.csv",()=>new Blob([csvSeguro([Array.from(columnasCSV),[hoy,"gasto","Alimentación",25,"Ejemplo","no",cuenta.name,simbolo]])],{type:"text/csv;charset=utf-8"}))}>Descargar plantilla</button>
          <Campo label="Archivo CSV"><input type="file" name="archivo" accept=".csv,text/csv" required className={campo}/></Campo>
          <p className="text-xs text-slate-600">Hasta 500 filas. Los históricos usan “no” en afecta_saldo; no importes transferencias ni registros repetidos. Se valida el archivo completo antes de guardar.</p>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" required/>Confirmo que los registros no están duplicados.</label>
        </Formulario>:<p className="text-sm">Solo el administrador puede importar.</p>}
      </Caja>
    </div>}
    {pestana==="plan"&&cuenta&&<div key={cuenta.id} className="grid gap-4 lg:grid-cols-2">
      <Caja titulo="Presupuestos mensuales">
        {admin&&<Formulario op="presupuesto" cuenta={cuenta.id} presupuestoInfo={f=>{const mes=String(f.get("mes"))+"-01",categoria=Number(f.get("categoria")),limite=centimos(String(f.get("importe")));const existente=plan.budgets.find(p=>p.account_id===cuenta.id&&p.category_id===categoria&&p.month===mes);const gasto=gastoPresupuesto({id:"",account_id:cuenta.id,category_id:categoria,month:mes,limit_cents:limite??0},movimientos,hoy);return {existente:!!existente,aviso:limite!==null&&limite>0&&gasto>=limite?advertencia("Límite de presupuesto alcanzado","Los gastos registrados alcanzan o superan el límite configurado."):undefined};}} etiqueta="Crear o actualizar presupuesto"><Campo label="Mes"><input name="mes" type="month" required defaultValue={hoy.slice(0,7)} className={campo}/></Campo><Campo label="Categoría"><Categorias categorias={cats} tipo="expense"/></Campo><Campo label={`Límite (${simbolo})`}><Monto name="importe"/></Campo></Formulario>}
        {plan.budgets.filter(p=>p.account_id===cuenta.id).sort((a,b)=>b.month.localeCompare(a.month)).map(p=>{const gasto=gastoPresupuesto(p,movimientos,hoy);return <div key={p.id} className="space-y-2 border-t border-emerald-900/10 pt-3"><p className="font-semibold">{catNombre(p.category_id)} · {p.month.slice(0,7)}</p><p className="text-sm">{moneda(gasto)} de {moneda(p.limit_cents)} {gasto>=p.limit_cents&&<span className={badge}>Límite alcanzado</span>}</p><Barra valor={gasto} max={p.limit_cents}/>{admin&&<Eliminar tabla="budgets" id={p.id}/>}</div>;})}
      </Caja>
      <Caja titulo="Metas de ahorro">
        {admin&&<Formulario op="meta" cuenta={cuenta.id} etiqueta="Crear meta"><Campo label="Nombre"><Texto name="nombre"/></Campo><Campo label={`Objetivo (${simbolo})`}><Monto name="importe"/></Campo><Campo label="Ahorrado (seguimiento)"><Monto name="ahorrado" valor="0"/></Campo><Campo label="Fecha objetivo (opcional)"><Fecha valor="" required={false}/></Campo></Formulario>}
        {plan.savings_goals.filter(g=>g.account_id===cuenta.id).map(g=><div key={g.id} className="space-y-2 border-t border-emerald-900/10 pt-3"><p className="font-semibold">{g.name}{g.target_date?" · "+g.target_date:""}</p><p className="text-sm">{moneda(g.saved_cents)} / {moneda(g.target_cents)}</p><Barra valor={g.saved_cents} max={g.target_cents}/>{admin&&<><Formulario etiqueta="Actualizar progreso" op="meta" cuenta={cuenta.id} id={g.id} metaPrevia={g.saved_cents>=g.target_cents}><Campo label="Nombre"><Texto name="nombre" valor={g.name}/></Campo><Campo label="Meta"><Monto name="importe" valor={importe(g.target_cents)}/></Campo><Campo label="Ahorrado"><Monto name="ahorrado" valor={importe(g.saved_cents)}/></Campo><Campo label="Fecha objetivo"><Fecha valor={g.target_date??""} required={false}/></Campo></Formulario><Eliminar tabla="savings_goals" id={g.id}/></>}</div>)}
        <p className="text-xs text-slate-600">El seguimiento de la meta no mueve dinero. Usa transferencias para moverlo a otra cuenta.</p>
      </Caja>
      <Caja titulo="Deudas propias y cuotas">
        {admin&&<Formulario op="prestamo" cuenta={cuenta.id} etiqueta="Crear seguimiento"><Campo label="Nombre"><Texto name="nombre"/></Campo><Campo label={`Total a pagar (${simbolo})`}><Monto name="importe"/></Campo><Campo label="Total pagado"><Monto name="pagado" valor="0"/></Campo><Campo label="Cuota"><Monto name="cuota"/></Campo><Campo label="Próximo vencimiento"><Fecha valor={hoy}/></Campo></Formulario>}
        {plan.loan_plans.filter(l=>l.account_id===cuenta.id).map(l=><div key={l.id} className="space-y-2 border-t border-emerald-900/10 pt-3"><p className="font-semibold">{l.name}</p><p className="text-sm">Pendiente: {moneda(l.total_cents-l.paid_cents)} · Cuota {moneda(l.installment_cents)} · {l.next_due}</p><Barra valor={l.paid_cents} max={l.total_cents}/>{admin&&<><Formulario etiqueta="Actualizar pago y vencimiento" op="prestamo" cuenta={cuenta.id} id={l.id}><Campo label="Nombre"><Texto name="nombre" valor={l.name}/></Campo><Campo label="Total"><Monto name="importe" valor={importe(l.total_cents)}/></Campo><Campo label="Pagado acumulado"><Monto name="pagado" valor={importe(l.paid_cents)}/></Campo><Campo label="Cuota"><Monto name="cuota" valor={importe(l.installment_cents)}/></Campo><Campo label="Próximo vencimiento"><Fecha valor={l.next_due}/></Campo></Formulario><Eliminar tabla="loan_plans" id={l.id}/></>}</div>)}
        <p className="text-xs text-slate-600">Control manual de deuda y cuotas. Registra el gasto o pago real por separado para no duplicar saldos.</p>
      </Caja>
    </div>}
    {pestana==="agenda"&&<Caja titulo="Avisos por correo"><Formulario op="notificaciones" etiqueta="Configurar recordatorios"><Campo label="Recordatorios diarios"><select name="activar" className={campo} defaultValue={notificaciones?"true":"false"}><option value="false">Desactivados</option><option value="true">Activados</option></select></Campo><p className="text-xs text-slate-600">Recibe un aviso genérico en tu correo verificado si tienes próximos vencimientos o presupuestos alcanzados. Requiere el servicio de correo configurado.</p></Formulario></Caja>}
    {pestana==="agenda"&&cuenta&&<div key={cuenta.id} className="grid gap-4 lg:grid-cols-2">
      <Caja titulo="Movimientos recurrentes">
        {admin&&<Formulario op="recurrente" cuenta={cuenta.id} etiqueta="Crear recurrencia"><Campo label="Descripción"><Texto name="nombre" max={160}/></Campo><Campo label="Tipo"><select className={campo} name="tipo" value={tipoRec} onChange={e=>setTipoRec(e.target.value as "income"|"expense")}><option value="expense">Gasto</option><option value="income">Ingreso</option></select></Campo><Campo label="Categoría"><Categorias key={tipoRec} categorias={cats} tipo={tipoRec}/></Campo><Campo label="Importe"><Monto name="importe"/></Campo><Campo label="Frecuencia"><select name="frecuencia" className={campo}><option value="monthly">Mensual</option><option value="weekly">Semanal</option></select></Campo><Campo label="Próxima fecha"><Fecha valor={hoy}/></Campo></Formulario>}
        {plan.recurring_movements.filter(r=>r.account_id===cuenta.id).map(r=><div key={r.id} className="space-y-2 border-t border-emerald-900/10 pt-3"><p className="font-semibold">{r.description} · {moneda(r.amount_cents)}</p><p className="text-sm">{r.frequency==="monthly"?"Mensual":"Semanal"} · {r.next_due} · {r.active?"Activa":"Pausada"}</p>{admin&&<>{r.active&&r.next_due<=hoy&&<Formulario op="confirmar-recurrente" id={r.id} etiqueta="Registrar ocurrencia"><input type="hidden" name="fecha" value={r.next_due}/><p className="modal-resumen">Se registrará la ocurrencia del {r.next_due} por {moneda(r.amount_cents)}.</p></Formulario>}<Formulario op="pausar-recurrente" id={r.id} etiqueta={r.active?"Pausar":"Reactivar"}><input type="hidden" name="activo" value={r.active?"false":"true"}/><p className="modal-resumen">{r.active?"Se pausará la recurrencia; no se borrarán sus movimientos.":"Se reactivará la recurrencia."}</p></Formulario><Eliminar tabla="recurring_movements" id={r.id}/></>}</div>)}
        <p className="text-xs text-slate-600">Confirma cada ocurrencia vencida para registrarla una vez y avanzar a la próxima fecha.</p>
      </Caja>
      {cuenta.account_type==="credit_card"&&<Caja titulo="Cierre y vencimiento de tarjeta">
        {admin&&<Formulario op="ciclo" cuenta={cuenta.id} etiqueta="Configurar cierre y vencimiento"><Campo label="Día de cierre (1–31)"><input type="number" min="1" max="31" required name="cierre" className={campo} defaultValue={plan.card_cycles.find(c=>c.account_id===cuenta.id)?.closing_day??1}/></Campo><Campo label="Día de vencimiento (1–31)"><input type="number" min="1" max="31" required name="vencimiento" className={campo} defaultValue={plan.card_cycles.find(c=>c.account_id===cuenta.id)?.due_day??15}/></Campo></Formulario>}
        {plan.card_cycles.filter(c=>c.account_id===cuenta.id).map(c=><div key={c.id} className="text-sm space-y-1"><p>Próximo cierre: {siguienteDia(hoy,c.closing_day)}</p><p>Próximo vencimiento: {siguienteDia(hoy,c.due_day)}</p>{admin&&<Eliminar tabla="card_cycles" id={c.id}/>}</div>)}
        <p className="text-xs text-slate-600">Fechas estimadas según los días configurados; verifica el estado de cuenta del banco.</p>
      </Caja>}
    </div>}
    {pestana==="reportes"&&<div className="space-y-4" id="reporte-financiero">
      <Caja titulo="Reporte anual">
        <div className="grid gap-3 sm:grid-cols-2 print:hidden"><Campo label="Año"><select className={campo} value={anio} onChange={e=>setAnio(e.target.value)}>{Array.from(new Set([hoy.slice(0,4),...cuentas.map(c=>c.opened_on.slice(0,4)),...movimientos.map(m=>m.occurred_on.slice(0,4))])).sort().reverse().map(y=><option key={y}>{y}</option>)}</select></Campo><Campo label="Cuenta"><select className={campo} value={alcance} onChange={e=>setAlcance(e.target.value)}><option value="todas">Todas las cuentas</option>{cuentas.map(c=><option key={c.id} value={c.id}>{c.name} · {c.currency}</option>)}</select></Campo></div>
        <p className="text-sm text-slate-600">Año {anio}{alcance!=="todas"?" · "+nombre(alcance):" · Todas las cuentas"}. El patrimonio mostrado es saldo registrado menos deuda de tarjetas, más saldos a favor y capital pendiente de préstamos otorgados y deudas por cobrar menos deudas por pagar; no incluye intereses futuros, metas o deudas de seguimiento manual.</p>
        <div className="flex flex-wrap gap-2 print:hidden"><button className={secundario} onClick={()=>descargar("movimientos-"+anio+".csv",()=>new Blob([csvSeguro(filas)],{type:"text/csv;charset=utf-8"}))}><FileDown className="inline size-4"/> CSV</button><button className={secundario} onClick={()=>descargar("movimientos-"+anio+".xlsx",()=>new Blob([new Uint8Array(crearXlsx(filas)).buffer],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}))}>Excel</button><button className={secundario} onClick={()=>descargar("resumen-"+anio+".csv",()=>new Blob([csvSeguro(resumenFilas)],{type:"text/csv;charset=utf-8"}))}>Resumen CSV</button><button className={secundario} onClick={()=>descargar("resumen-"+anio+".xlsx",()=>new Blob([new Uint8Array(crearXlsx(resumenFilas)).buffer],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}))}>Resumen Excel</button><button className={secundario} onClick={()=>{try{window.print();avisar(info("Diálogo de impresión cerrado","Si elegiste PDF, verifica el archivo generado por el navegador."));}catch{avisar(errorAviso("No se pudo abrir el diálogo de impresión."));}}}>Imprimir / PDF</button></div>
      </Caja>
      {(["PEN","USD","EUR"] as const).map(monedaReporte=>{const rows=serie.filter(r=>r.moneda===monedaReporte);if(!rows.length)return null;const max=Math.max(1,...rows.flatMap(r=>[r.ingresos,r.gastos]));return <Caja key={monedaReporte} titulo={`Evolución mensual · ${monedaReporte}`}>
        <div className="space-y-3">{rows.map(r=><div className="grid grid-cols-[4.5rem_1fr] items-center gap-2 text-sm" key={r.mes}><span>{r.mes}</span><div className="space-y-1"><div className="relative h-5 rounded bg-slate-100"><div className="h-full rounded bg-emerald-600" style={{width:`${r.ingresos/max*100}%`}}/><span className="absolute inset-0 px-1 text-right text-xs font-semibold">I {dinero(r.ingresos,r.moneda)}</span></div><div className="relative h-5 rounded bg-slate-100"><div className="h-full rounded bg-red-400" style={{width:`${r.gastos/max*100}%`}}/><span className="absolute inset-0 px-1 text-right text-xs font-semibold">G {dinero(r.gastos,r.moneda)}</span></div></div></div>)}</div>
        <div className="space-y-2"><h3 className="font-semibold text-sm">Patrimonio mensual</h3>{rows.map(r=><div key={r.mes} className="grid grid-cols-[4.5rem_1fr] items-center gap-2 text-sm"><span>{r.mes}</span><div className="relative h-6 rounded bg-slate-100"><div className={`h-full rounded ${r.patrimonio<0?"bg-red-400":"bg-emerald-500"}`} style={{width:`${Math.abs(r.patrimonio)/Math.max(1,...rows.map(x=>Math.abs(x.patrimonio)))*100}%`}}/><span className="absolute inset-0 px-1 text-right text-xs font-semibold">{dinero(r.patrimonio,r.moneda)}</span></div></div>)}</div>
        <div className="overflow-x-auto"><table className="min-w-full text-right text-sm"><thead><tr className="border-b"><th className="p-2 text-left">Mes</th><th className="p-2">Ingresos</th><th className="p-2">Gastos</th><th className="p-2">Balance</th><th className="p-2">Patrimonio</th></tr></thead><tbody>{rows.map(r=><tr className="border-b border-emerald-900/10" key={r.mes}><td className="p-2 text-left">{r.mes}</td><td>{dinero(r.ingresos,r.moneda)}</td><td>{dinero(r.gastos,r.moneda)}</td><td>{dinero(r.balance,r.moneda)}</td><td>{dinero(r.patrimonio,r.moneda)}</td></tr>)}</tbody><tfoot><tr className="font-bold"><td className="p-2 text-left">Total año</td><td>{dinero(rows.reduce((s,r)=>s+r.ingresos,0),monedaReporte)}</td><td>{dinero(rows.reduce((s,r)=>s+r.gastos,0),monedaReporte)}</td><td>{dinero(rows.reduce((s,r)=>s+r.balance,0),monedaReporte)}</td><td>{dinero(rows.at(-1)?.patrimonio??0,monedaReporte)}</td></tr></tfoot></table></div>
      </Caja>;})}
    </div>}
  </div>;
}
