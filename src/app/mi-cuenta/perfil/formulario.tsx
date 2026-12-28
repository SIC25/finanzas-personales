"use client";
import { useState, useTransition } from "react";
import { Pencil } from "lucide-react";
import { ModalOperacion, CancelarModal } from "../componentes/modal";
import { useNotificaciones } from "../../notificaciones/proveedor";
import { exito, errorAviso, resultadoAviso } from "../../notificaciones/modelo";
import { guardarPerfil } from "./actions";
const campo =
  "mt-2 min-h-11 w-full rounded-xl border border-emerald-900/25 bg-white px-3 text-base read-only:bg-slate-100";


export function EditarPerfil({nombre,correo,telefono,alternativo,inicialmenteAbierto=false}:{nombre:string;correo:string;telefono:string;alternativo:string;inicialmenteAbierto?:boolean}){
 const [abierto,setAbierto]=useState(inicialmenteAbierto);
 const [ocupado,iniciar]=useTransition();
 const {avisar}=useNotificaciones();
 return <><button className="modal-secundario inline-flex items-center gap-2" type="button" onClick={()=>setAbierto(true)}><Pencil size={16} aria-hidden="true"/>Editar perfil</button>{abierto&&<ModalOperacion titulo="Editar perfil" amplio ocupado={ocupado} cerrar={()=>setAbierto(false)}>
 <form onSubmit={e=>{e.preventDefault();const datos=new FormData(e.currentTarget);iniciar(async()=>{try{const error=await guardarPerfil(datos);avisar(resultadoAviso(error,exito("Perfil actualizado")));if(!error)setAbierto(false);}catch{avisar(errorAviso("No se pudo guardar el perfil."));}});}} className="grid gap-4 sm:grid-cols-2">
            <label className="text-sm font-medium">
              Nombre
              <input
                name="nombre"
                autoComplete="name"
                defaultValue={nombre}
                maxLength={100}
                className={campo}
              />
            </label>

            <label className="text-sm font-medium">
              Correo de acceso
              <input type="email" value={correo} readOnly className={campo} />
            </label>

            <label className="text-sm font-medium">
              Número de teléfono
              <input
                name="telefono"
                type="tel"
                autoComplete="tel"
                defaultValue={telefono}
                maxLength={25}
                className={campo}
              />
            </label>

            <label className="text-sm font-medium">
              Correo de recuperación
              <input
                name="correoAlternativo"
                type="email"
                defaultValue={alternativo}
                maxLength={254}
                aria-describedby="ayuda-recuperacion"
                className={campo}
              />
              <span id="ayuda-recuperacion" className="mt-2 block font-normal text-slate-600">
                Se guarda como contacto alternativo. La recuperación aún no está habilitada.
              </span>
            </label>

            <div className="modal-acciones sm:col-span-2">
              <button
                type="submit"
                className="min-h-11 rounded-xl bg-emerald-800 px-4 font-semibold text-white hover:bg-emerald-900"
              >
                Guardar cambios
              </button>
              <CancelarModal/>
            </div>
          </form></ModalOperacion>}</>;
}
