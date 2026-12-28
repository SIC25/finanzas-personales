"use client";

import { AbrirModal, CancelarModal, ConfirmarOperacion } from "../componentes/modal";

import { useNotificaciones } from "../../notificaciones/proveedor";
import { avisoTarjeta, errorAviso, resultadoAviso } from "../../notificaciones/modelo";

import Link from "next/link";
import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { centimos, dinero, type Categoria, type Cuenta, type Movimiento } from "../finanzas";
import { siguienteDia, type Ciclo } from "../gestion-modelo";
import { detalleTarjeta, generarCuotas, type CompraCuotas, type EstadoCuentaTarjeta } from "../tarjetas-modelo";
import { gestionarTarjeta } from "../tarjetas-actions";
import { EstadoFacturacion } from "../estado-facturacion";
import { EstadoCredito } from "../estado-credito";

const campo="mt-1 min-h-10 w-full rounded-xl border border-emerald-900/20 bg-white px-3 text-sm";
const boton="min-h-10 rounded-xl bg-emerald-800 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-50";
const importe=(n:number)=>(n/100).toFixed(2);
function Caja({titulo,children}:{titulo:string;children:ReactNode}){return <section className="min-w-0 space-y-4 rounded-2xl border border-emerald-900/10 bg-white p-4 sm:p-5"><h2 className="text-lg font-bold">{titulo}</h2>{children}</section>;}
function Campo({label,children}:{label:string;children:ReactNode}){return <label className="block text-sm font-semibold">{label}{children}</label>;}
function Monto({name,valor=""}:{name:string;valor?:string}){return <input name={name} defaultValue={valor} required inputMode="decimal" pattern="[0-9]{1,9}([.,][0-9]{1,2})?" className={campo}/>;}
function Fecha({name,valor,max}:{name:string;valor:string;max?:string}){return <input type="date" className={campo} name={name} defaultValue={valor} max={max} required/>;}
function Texto({valor="",required=true}:{valor?:string;required?:boolean}){return <input name="descripcion" className={campo} required={required} defaultValue={valor} maxLength={160}/>;}
function MarcaSaldo({inicial=true}:{inicial?:boolean}){
  const [afecta,setAfecta]=useState(inicial);
  return <div><input type="hidden" name="afectaSaldo" value={afecta?"true":"false"}/><label className="flex items-start gap-2 text-sm"><input className="mt-0.5 size-5 accent-emerald-800" type="checkbox" checked={afecta} onChange={e=>setAfecta(e.target.checked)}/><span><strong>Afectar saldo y crédito disponible</strong><span className="block text-xs text-slate-600">{afecta?"Registra un nuevo cargo real.":"Solo registro histórico; el cargo ya está contabilizado en el saldo."}</span></span></label></div>;
}
function Formulario({op,cuenta,id,children,etiqueta="Guardar",alGuardar,editarEstado=false,alAbrir}:{op:string;cuenta:string;id?:string;children:ReactNode;etiqueta?:string;alGuardar?:()=>void;editarEstado?:boolean;alAbrir?:()=>void}){
  const [ocupado,setOcupado]=useState(false);const {avisar}=useNotificaciones();
  const solicitud=useRef<string|null>(null);
  const [revision,setRevision]=useState(0);
  async function enviar(e:FormEvent<HTMLFormElement>,cerrar:()=>void){
    e.preventDefault();if(ocupado)return;setOcupado(true);
    const form=e.currentTarget;const f=new FormData(form);
    if(op==="compra"){if(!id){solicitud.current??=crypto.randomUUID();f.set("id",solicitud.current);}f.set("editar",id?"true":"false");}
    try{const r=await gestionarTarjeta(f);avisar(resultadoAviso(r,avisoTarjeta(f,editarEstado)));if(!r){solicitud.current=null;setRevision(v=>v+1);alGuardar?.();cerrar();}}
    catch{avisar(errorAviso("No se pudo completar la operación."));}finally{setOcupado(false);}
  }
  return <AbrirModal titulo={etiqueta} ocupado={ocupado} alAbrir={alAbrir}>{cerrar=><form onSubmit={e=>enviar(e,cerrar)} className="space-y-3"><input type="hidden" name="op" value={op}/><input type="hidden" name="cuenta" value={cuenta}/>{id&&<input type="hidden" name="id" value={id}/>}
    <fieldset key={revision} disabled={ocupado} className="space-y-3">{children}<div className="modal-acciones"><CancelarModal/><button className={boton}>{ocupado?"Guardando…":etiqueta}</button></div></fieldset>
  </form>}</AbrirModal>;
}
function Eliminar({op,cuenta,id}:{op:"eliminar-compra"|"eliminar-estado";cuenta:string;id:string}){
  const [ocupado,setOcupado]=useState(false);const {avisar}=useNotificaciones();
  return <ConfirmarOperacion titulo={op==="eliminar-compra"?"¿Eliminar compra?":"¿Eliminar estado de cuenta?"} detalle={op==="eliminar-compra"?"Se eliminará la compra, el calendario y su impacto en saldo y métricas.":"Se eliminará el estado de cuenta. No modifica el saldo."} etiqueta="Eliminar" clase="text-sm font-semibold text-red-700" ocupado={ocupado} confirmar={async cerrar=>{
    setOcupado(true);const f=new FormData();f.set("op",op);f.set("cuenta",cuenta);f.set("id",id);
    try{const r=await gestionarTarjeta(f);avisar(resultadoAviso(r,avisoTarjeta(f)));if(!r)cerrar();}catch{avisar(errorAviso("No se pudo eliminar."));}finally{setOcupado(false);}
  }}/>;
}
function CompraForm({cuenta,cats,hoy,ciclo,plan,movimiento}:{cuenta:Cuenta;cats:Categoria[];hoy:string;ciclo?:Ciclo;plan?:CompraCuotas;movimiento?:Movimiento}){
  const diaDefault=ciclo?.closing_day??Number(hoy.slice(8));
  const [total,setTotal]=useState(movimiento?importe(movimiento.amount_cents):"");
  const [cantidad,setCantidad]=useState(String(plan?.installment_count??3));
  const [dia,setDia]=useState(String(plan?.closing_day??diaDefault));
  const [fecha,setFecha]=useState(movimiento?.occurred_on??hoy);
  const [cierre,setCierre]=useState(plan?.first_closing_on??siguienteDia(hoy,diaDefault));
  const cuotas=generarCuotas(centimos(total)??0,Number(cantidad),cierre,Number(dia));
  return <div className="space-y-3">
    <Formulario op="compra" cuenta={cuenta.id} id={plan?.id} etiqueta={plan?"Actualizar compra":"Registrar compra en cuotas"} alAbrir={()=>{setTotal(movimiento?importe(movimiento.amount_cents):"");setCantidad(String(plan?.installment_count??3));setFecha(movimiento?.occurred_on??hoy);setDia(String(plan?.closing_day??diaDefault));setCierre(plan?.first_closing_on??siguienteDia(hoy,diaDefault));}}>
      <Campo label="Descripción"><Texto valor={movimiento?.description??""}/></Campo>
      <Campo label="Categoría"><select name="categoria" required className={campo} defaultValue={movimiento?.category_id??""}><option value="" disabled>Selecciona</option>{cats.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></Campo>
      <div className="grid gap-3 sm:grid-cols-2">
        <Campo label={`Importe completo (${cuenta.currency})`}><input name="importe" required inputMode="decimal" pattern="[0-9]{1,9}([.,][0-9]{1,2})?" className={campo} value={total} onChange={e=>setTotal(e.target.value)}/></Campo>
        <Campo label="Número de cuotas"><input type="number" min="2" max="60" required className={campo} name="cuotas" value={cantidad} onChange={e=>setCantidad(e.target.value)}/></Campo>
        <Campo label="Fecha de compra"><input name="fecha" type="date" max={hoy} required className={campo} value={fecha} onChange={e=>{setFecha(e.target.value);if(!plan&&e.target.value)setCierre(siguienteDia(e.target.value,Number(dia)||diaDefault));}}/></Campo>
        <Campo label="Primer cierre de facturación"><input name="primerCierre" type="date" required min={fecha} className={campo} value={cierre} onChange={e=>setCierre(e.target.value)}/></Campo>
        <Campo label="Día de cierre de las siguientes cuotas"><input type="number" min="1" max="31" required name="diaCierre" className={campo} value={dia} onChange={e=>setDia(e.target.value)}/></Campo>
      </div>
      <MarcaSaldo inicial={movimiento?.affects_balance!==false}/>
      {cuotas.length>0&&<div className="modal-resumen space-y-1"><p className="font-semibold">Calendario previsto · {cuotas.length} cuotas</p><p>Primera: {dinero(cuotas[0].importe,cuenta.currency)} · {cuotas[0].cierre}</p><p>Última: {dinero(cuotas.at(-1)!.importe,cuenta.currency)} · {cuotas.at(-1)!.cierre}</p><p className="text-xs text-slate-600">El importe completo se contabiliza una vez; las cuotas posteriores no crean gastos adicionales.</p></div>}
      <p className="text-xs text-slate-600">Usa el importe total de la compra. Los intereses o comisiones cobrados aparte se registran como cargos independientes.</p>
    </Formulario>
  </div>;
}

export function TarjetasPanel({cuentas,movimientos,categorias,compras,estados,ciclos,hoy,inicial}:{cuentas:Cuenta[];movimientos:Movimiento[];categorias:Categoria[];compras:CompraCuotas[];estados:EstadoCuentaTarjeta[];ciclos:Ciclo[];hoy:string;inicial:string}){
  const [seleccion,setSeleccion]=useState(inicial);
  const cuenta=cuentas.find(c=>c.id===seleccion)??cuentas[0];
  if(!cuenta)return <Caja titulo="Tarjetas de crédito"><p>Aún no tienes tarjetas activas.</p><Link href="/mi-cuenta/cuentas" className="font-semibold underline">Crear tarjeta</Link></Caja>;
  const admin=cuenta.access_role==="owner",ciclo=ciclos.find(c=>c.account_id===cuenta.id);
  const detalle=detalleTarjeta(cuenta,movimientos,compras,estados,hoy);
  const cats=categorias.filter(c=>c.movement_type==="expense"&&(!c.account_id||c.account_id===cuenta.id)&&!c.archived_at);
  const fmt=(n:number)=>dinero(n,cuenta.currency);
  const historiales=estados.filter(e=>e.account_id===cuenta.id).sort((a,b)=>b.closed_on.localeCompare(a.closed_on));
  return <div className="space-y-5">
    <header className="flex flex-wrap gap-3 justify-between items-center"><h1 className="text-3xl font-bold tracking-tight">Tarjetas de crédito</h1><Link href="/mi-cuenta/gestion" className="text-sm font-semibold underline">Ir a pagos y transferencias</Link></header>
    <Campo label="Tarjeta"><select className={campo} value={cuenta.id} onChange={e=>setSeleccion(e.target.value)}>{cuentas.map(c=><option key={c.id} value={c.id}>{c.name} · {c.currency}</option>)}</select></Campo>
    {!admin&&<p className="rounded-xl bg-emerald-50 p-3 text-sm">Solo el propietario puede administrar las compras en cuotas y estados de cuenta.</p>}
    <div key={cuenta.id} className="space-y-4">
      <EstadoCredito limite={cuenta.credit_limit_cents} saldo={detalle.credito.saldoFavor-detalle.credito.utilizado} moneda={cuenta.currency}/>
      <EstadoFacturacion detalle={detalle} moneda={cuenta.currency} cuentaId={cuenta.id} corte={hoy} mostrarEnlace={false}/>
      <div className="grid gap-4 lg:grid-cols-2">
        <Caja titulo="Compras en cuotas">
          {admin&&<CompraForm cuenta={cuenta} cats={cats} hoy={hoy} ciclo={ciclo}/>}
          {detalle.planes.length===0&&<p className="text-sm text-slate-600">No hay compras en cuotas.</p>}
          {detalle.planes.map(p=><details key={p.id} className="space-y-3 rounded-xl border border-emerald-900/15 p-3">
            <summary className="cursor-pointer font-semibold">{p.movimiento.description} · {fmt(p.movimiento.amount_cents)} · {p.installment_count} cuotas</summary>
            {p.movimiento.affects_balance===false&&<p className="text-xs text-amber-900">Compra histórica sin impacto en el saldo.</p>}
            <p className="text-xs text-slate-600">Compra del {p.movimiento.occurred_on}. El calendario no implica que cada cuota ya haya sido pagada.</p>
            <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b"><th className="text-left">Cuota</th><th className="text-left">Cierre previsto</th><th className="text-right">Importe</th></tr></thead><tbody>{p.cuotas.map(c=><tr className="border-b border-emerald-900/10" key={c.numero}><td className="py-2">{c.numero}/{p.installment_count}</td><td>{c.cierre}</td><td className="text-right">{fmt(c.importe)}</td></tr>)}</tbody></table></div>
            {admin&&<><CompraForm key={p.id+"-"+p.movimiento.amount_cents+"-"+p.installment_count} cuenta={cuenta} cats={cats} hoy={hoy} ciclo={ciclo} plan={p} movimiento={p.movimiento}/><Eliminar cuenta={cuenta.id} id={p.id} op="eliminar-compra"/></>}
          </details>)}
        </Caja>
        <Caja titulo="Estados de cuenta">
          {admin&&<Formulario op="estado" cuenta={cuenta.id} etiqueta="Guardar estado del banco">
            <Campo label="Fecha de cierre"><Fecha name="fecha" valor={hoy} max={hoy}/></Campo><Campo label="Fecha de vencimiento"><Fecha name="vencimiento" valor={siguienteDia(hoy,ciclo?.due_day??Number(hoy.slice(8)))}/></Campo>
            <Campo label={`Pago total facturado (${cuenta.currency})`}><Monto name="importe"/></Campo>
            <Campo label={`Pago mínimo del banco (${cuenta.currency})`}><Monto name="minimo" valor="0"/></Campo>
            <p className="text-xs text-slate-600">Transcribe el estado emitido por el banco. Si guardas nuevamente el mismo cierre, se actualiza ese estado; no crea una deuda adicional.</p>
          </Formulario>}
          {historiales.length===0&&<p className="text-sm text-slate-600">Sin estados de cuenta registrados.</p>}
          {historiales.map(e=><div key={e.id} className="space-y-2 border-t border-emerald-900/10 pt-3"><p className="font-semibold">Cierre {e.closed_on}</p><p className="text-sm">Total: {fmt(e.total_due_cents)} · Mínimo: {fmt(e.minimum_due_cents)} · Vence: {e.due_on}</p>
            {admin&&<><Formulario etiqueta="Actualizar importes" op="estado" cuenta={cuenta.id} editarEstado><input type="hidden" name="fecha" value={e.closed_on}/><Campo label="Vencimiento"><Fecha name="vencimiento" valor={e.due_on}/></Campo><Campo label="Pago total"><Monto name="importe" valor={importe(e.total_due_cents)}/></Campo><Campo label="Pago mínimo"><Monto name="minimo" valor={importe(e.minimum_due_cents)}/></Campo></Formulario><Eliminar op="eliminar-estado" cuenta={cuenta.id} id={e.id}/></>}
          </div>)}
        </Caja>
        <Caja titulo="Próximas cuotas">
          {detalle.cuotasFuturas.length? <div className="max-h-96 overflow-auto"><table className="w-full text-sm"><thead className="sticky top-0 bg-white"><tr className="border-b"><th className="text-left">Cierre</th><th className="text-left">Compra</th><th className="text-right">Importe</th></tr></thead><tbody>{detalle.cuotasFuturas.map(c=><tr key={c.compra+"-"+c.numero} className="border-b border-emerald-900/10"><td className="py-2">{c.cierre}</td><td>{c.nombre} · {c.numero}</td><td className="text-right">{fmt(c.importe)}</td></tr>)}</tbody></table></div>:<p className="text-sm text-slate-600">No hay cuotas posteriores al cierre de referencia.</p>}
          <p className="text-xs text-slate-600">Importes programados nominales. Pueden diferir de la facturación real por anticipos, cancelaciones o ajustes del banco.</p>
        </Caja>
        <Caja titulo="Intereses y comisiones">
          {admin&&<Formulario op="cargo" cuenta={cuenta.id} etiqueta="Registrar cargo">
            <Campo label="Tipo de cargo"><select name="tipo" className={campo}><option>Intereses</option><option>Comisiones</option></select></Campo>
            <Campo label={`Importe (${cuenta.currency})`}><Monto name="importe"/></Campo><Campo label="Fecha"><Fecha name="fecha" valor={hoy} max={hoy}/></Campo><Campo label="Descripción (opcional)"><Texto required={false}/></Campo><MarcaSaldo/>
          </Formulario>}
          <p className="text-xs text-slate-600">Se registran los importes efectivamente cobrados; el sistema no aplica tasas de interés automáticamente.</p>
          {movimientos.filter(m=>m.account_id===cuenta.id&&["Intereses","Comisiones"].includes(categorias.find(c=>c.id===m.category_id)?.name??"")&&m.movement_type==="expense").slice(0,10).map(m=><div className="border-t border-emerald-900/10 pt-2 text-sm" key={m.id}>{m.description} · {m.occurred_on} · {fmt(m.amount_cents)}{m.affects_balance===false?" · Histórico":""}</div>)}
        </Caja>
      </div>
    </div>
  </div>;
}
