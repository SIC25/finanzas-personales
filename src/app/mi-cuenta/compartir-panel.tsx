"use client";

import { useNotificaciones } from "../notificaciones/proveedor";
import { exito, errorAviso, resultadoAviso } from "../notificaciones/modelo";
import { centimos } from "./finanzas";

import { useState, type FormEvent } from "react";
import { Users, UserPlus } from "lucide-react";
import { rolesCuenta, type Cuenta, type InvitacionCuenta, type MiembroCuenta } from "./finanzas";
import { invitarCuenta, aceptarInvitacion, cancelarInvitacion, gestionarMiembro, abandonarCuenta } from "./compartir-actions";
import { editarDatosCuenta } from "./finanzas-actions";

import { AbrirModal, CancelarModal, ConfirmarOperacion } from "./componentes/modal";
const campo = "min-h-10 w-full rounded-lg border border-emerald-900/25 bg-white px-3 py-2 text-sm";
const boton = "inline-flex min-h-10 items-center justify-center gap-1 rounded-lg bg-emerald-800 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-900 disabled:opacity-50";
const secundario = "min-h-10 rounded-lg border border-emerald-900/25 px-3 text-sm font-medium disabled:opacity-50";

export function InvitacionesRecibidas({ invitaciones }: { invitaciones: InvitacionCuenta[] }) {
  const [ocupado, setOcupado] = useState(false);
  const { avisar } = useNotificaciones();
  async function resolver(id: string, aceptar: boolean, cerrar?:()=>void) {
    setOcupado(true);
    try {
      const error = await (aceptar ? aceptarInvitacion(id) : cancelarInvitacion(id));
      avisar(resultadoAviso(error, exito(aceptar ? "Cuenta compartida aceptada" : "Invitación rechazada")));if(!error)cerrar?.();
    } catch { avisar(errorAviso("No se pudo completar la operación.")); }
    finally { setOcupado(false); }
  }
  if (!invitaciones.length) return null;
  return (
    <section className="space-y-3 rounded-2xl border border-emerald-900/15 bg-white p-4">
      <h2 className="font-bold">Invitaciones recibidas</h2>
      {invitaciones.map(i => (
        <div key={i.id} className="flex flex-wrap items-center gap-2 border-t border-emerald-900/10 pt-3">
          <div className="min-w-0 flex-1">
            <p className="break-words font-medium">{i.account_name}</p>
            <p className="text-sm text-slate-600">{rolesCuenta[i.role]} · Vence {new Date(i.expires_at).toLocaleDateString("es-PE", { timeZone: "America/Lima" })}</p>
          </div>
          <button disabled={ocupado} className={boton} onClick={() => resolver(i.id, true)}>Aceptar</button>
          <ConfirmarOperacion titulo="Rechazar invitación" etiqueta="Rechazar" detalle={`No tendrás acceso a ${i.account_name}.`} ocupado={ocupado} confirmar={cerrar=>void resolver(i.id,false,cerrar)}/>
        </div>
      ))}
    </section>
  );
}

export function GestionCuenta({ cuenta, miembros, invitaciones, compartirDisponible, limitesDisponibles }: {
  cuenta: Cuenta;
  miembros: MiembroCuenta[];
  invitaciones: InvitacionCuenta[];
  compartirDisponible: boolean;
  limitesDisponibles: boolean;
}) {
  const [ocupado, setOcupado] = useState(false);
  const { avisar } = useNotificaciones();
  const [correo, setCorreo] = useState("");
  const [rol, setRol] = useState("co_owner");
  async function ejecutar(accion: () => Promise<string>, exito: string) {
    setOcupado(true);
    try {
      const error = await accion();
      avisar(resultadoAviso(error, {tipo:"exito",titulo:exito}));
      return !error;
    } catch { avisar(errorAviso("No se pudo completar la operación.")); return false; }
    finally { setOcupado(false); }
  }
  async function invitar(evento: FormEvent<HTMLFormElement>, cerrar:()=>void) {
    evento.preventDefault();
    if (await ejecutar(() => invitarCuenta(cuenta.id, correo, rol), "Invitación creada. La otra persona debe aceptarla en su aplicación.")) {setCorreo("");cerrar();}
  }
  async function editar(evento: FormEvent<HTMLFormElement>, cerrar:()=>void) {
    evento.preventDefault();
    const form = new FormData(evento.currentTarget);
    const cambioLimite=form.has("limiteCredito")&&centimos(String(form.get("limiteCredito")))!==cuenta.credit_limit_cents;
    if(await ejecutar(() => editarDatosCuenta(cuenta.id, form), cambioLimite?"Datos y límite de crédito actualizados.":"Datos de la cuenta actualizados."))cerrar();
  }

  return (
    <div className="mt-4 space-y-3 border-t border-emerald-900/10 pt-3">
      <p className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-900">
        {cuenta.is_shared ? <Users className="size-4" aria-hidden="true"/> : null}
        {cuenta.is_shared ? "Compartida · " : ""}{rolesCuenta[cuenta.access_role]}
      </p>
      {cuenta.access_role !== "reader" && (
        <AbrirModal titulo="Editar cuenta" clase={secundario} ocupado={ocupado}>{cerrar=><form onSubmit={e=>void editar(e,cerrar)} className="space-y-3">
            <label className="block text-sm">Nombre<input name="nombre" defaultValue={cuenta.name} required maxLength={80} className={campo}/></label>
            <label className="block text-sm">Propósito<input name="proposito" defaultValue={cuenta.purpose ?? ""} maxLength={120} className={campo}/></label>
            {cuenta.access_role === "owner" && cuenta.account_type === "credit_card" && limitesDisponibles && (
              <label className="block text-sm">Límite de crédito ({cuenta.currency})
                <input name="limiteCredito" inputMode="decimal" required
                  defaultValue={cuenta.credit_limit_cents === null ? "" : (cuenta.credit_limit_cents / 100).toFixed(2)}
                  className={campo}/>
                <span className="text-xs text-slate-600">Solo el propietario puede modificar el límite.</span>
              </label>
            )}
            <div className="modal-acciones"><CancelarModal/><button disabled={ocupado} className={boton}>Guardar cambios</button></div>
          </form>}</AbrirModal>
      )}
      {cuenta.access_role === "owner" && compartirDisponible && (
        <details className="rounded-xl border border-emerald-900/15 p-3">
          <summary className="cursor-pointer font-semibold text-sm"><Users className="mr-1 inline size-4" aria-hidden="true"/>Administrar acceso</summary>
          <div className="mt-3 space-y-4">
            <p className="text-xs text-slate-600">Los invitados verán todos los movimientos de esta cuenta, incluido su historial. No tendrán acceso a tus demás cuentas.</p>
            <AbrirModal titulo="Invitar persona" ocupado={ocupado} alAbrir={()=>{setCorreo("");setRol("co_owner");}}>{cerrar=><form className="space-y-2" onSubmit={e=>void invitar(e,cerrar)}>
              <label className="block text-sm">Correo de la persona<input type="email" required maxLength={254} value={correo} onChange={e => setCorreo(e.target.value)} className={campo}/></label>
              <label className="block text-sm">Permiso<select value={rol} onChange={e => setRol(e.target.value)} className={campo}><option value="co_owner">Copropietario</option><option value="reader">Lector</option></select></label>
              <div className="modal-acciones"><CancelarModal/><button disabled={ocupado} className={boton}><UserPlus className="size-4" aria-hidden="true"/>Invitar</button></div>
              <p className="text-xs text-slate-600">La invitación aparece en Cuentas del usuario con ese correo verificado. Vence en 14 días; no se envían correos automáticos.</p>
            </form>}</AbrirModal>
            <div className="space-y-2">
              <h4 className="text-sm font-semibold">Miembros</h4>
              {miembros.length === 0 && <p className="text-xs text-slate-600">Aún no hay miembros invitados.</p>}
              {miembros.map(m => (
                <div key={m.member_id} className="space-y-2 border-t border-emerald-900/10 pt-2">
                  <p className="break-all text-sm">{m.member_email}</p>
                  <p className="text-xs text-slate-600">{rolesCuenta[m.role]}</p>
                  <AbrirModal titulo="Cambiar permiso" clase={secundario} ocupado={ocupado}>{cerrar=><form className="space-y-3" onSubmit={async e=>{e.preventDefault();const nuevo=String(new FormData(e.currentTarget).get("rol"));if(await ejecutar(()=>gestionarMiembro(cuenta.id,m.member_id,nuevo),"Permiso actualizado."))cerrar();}}><p>{m.member_email}</p><label className="block text-sm">Permiso<select name="rol" defaultValue={m.role} className={campo}><option value="co_owner">Copropietario</option><option value="reader">Lector</option></select></label><div className="modal-acciones"><CancelarModal/><button className={boton}>Guardar permiso</button></div></form>}</AbrirModal>
                  <ConfirmarOperacion titulo="Revocar acceso" etiqueta="Revocar acceso" detalle={`Se quitará el acceso de ${m.member_email}.`} ocupado={ocupado} confirmar={async cerrar=>{if(await ejecutar(()=>gestionarMiembro(cuenta.id,m.member_id,null),"Acceso revocado."))cerrar();}} clase="text-sm font-medium text-red-700 hover:underline"/>

                </div>
              ))}
            </div>
            <div className="space-y-2">
              <h4 className="text-sm font-semibold">Invitaciones</h4>
              {invitaciones.length === 0 && <p className="text-xs text-slate-600">No hay invitaciones pendientes.</p>}
              {invitaciones.map(i => (
                <div key={i.id} className="border-t border-emerald-900/10 pt-2">
                  <p className="break-all text-sm">{i.email}</p>
                  <p className="text-xs text-slate-600">{rolesCuenta[i.role]}</p>
                  <ConfirmarOperacion titulo="Cancelar invitación" etiqueta="Cancelar invitación" detalle={`Se cancelará la invitación de ${i.email}.`} ocupado={ocupado} confirmar={async cerrar=>{if(await ejecutar(()=>cancelarInvitacion(i.id),"Invitación cancelada."))cerrar();}} clase="text-sm font-medium text-red-700 hover:underline"/>
                </div>
              ))}
            </div>
          </div>
        </details>
      )}
      {cuenta.access_role !== "owner" && (
        <ConfirmarOperacion titulo="Abandonar cuenta" etiqueta="Abandonar cuenta" detalle="Se quitará tu acceso, pero no se borrarán los movimientos de la cuenta." ocupado={ocupado} confirmar={async cerrar=>{if(await ejecutar(()=>abandonarCuenta(cuenta.id),"Has abandonado la cuenta."))cerrar();}}/>
      )}
    </div>
  );
}


