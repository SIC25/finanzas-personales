"use client";

import { CheckCircle2, Info, AlertTriangle, XCircle, X } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { DURACION_SALIDA, MAX_AVISOS, duplicado, duracionAviso, type Aviso, type AvisoVisible } from "./modelo";

type Servicio = { avisar:(aviso:Aviso)=>void; limpiar:()=>void };
const Contexto = createContext<Servicio|null>(null);
export function useNotificaciones() {
  const servicio=useContext(Contexto);
  if(!servicio)throw new Error("Falta el proveedor de notificaciones.");
  return servicio;
}
const iconos={exito:CheckCircle2,info:Info,advertencia:AlertTriangle,error:XCircle};
function TarjetaAviso({aviso,cerrar}:{aviso:AvisoVisible;cerrar:()=>void}){
  const barra=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    // Si un diálogo modal se abre/cierra, el portal cambia de lugar sin reiniciar el plazo.
    if(barra.current)barra.current.style.animationDelay=`-${Math.min(aviso.duracion,Math.max(0,Date.now()-aviso.inicio))}ms`;
  },[aviso.inicio,aviso.duracion]);
  const Icono=iconos[aviso.tipo];
  return <div className="toast-finanzas" data-tipo={aviso.tipo} data-saliendo={aviso.saliendo}>
    <div className="toast-contenido">
      <span className="toast-icono"><Icono aria-hidden="true" size={22}/></span>
      <div className="toast-texto" role={aviso.tipo==="error"?"alert":"status"} aria-atomic="true">
        <p className="toast-titulo">{aviso.titulo}</p>
        {aviso.detalle&&<p className="toast-detalle">{aviso.detalle}</p>}
      </div>
      <button type="button" className="toast-cerrar" aria-label="Cerrar notificación" onClick={cerrar} disabled={aviso.saliendo}><X aria-hidden="true" size={19}/></button>
    </div>
    <div className="toast-pista" aria-hidden="true"><div ref={barra} className="toast-progreso" style={{animationDuration:`${aviso.duracion}ms`}}/></div>
  </div>;
}
export function ProveedorNotificaciones({children}:{children:ReactNode}){
  const [avisos,setAvisos]=useState<AvisoVisible[]>([]);
  const actual=useRef<AvisoVisible[]>([]);
  const secuencia=useRef(0);
  const timers=useRef(new Map<number,ReturnType<typeof setTimeout>>());
  const [dialogo,setDialogo]=useState<HTMLDialogElement|null>(null);
  const aplicar=useCallback((lista:AvisoVisible[])=>{actual.current=lista;setAvisos(lista);},[]);
  const cancelarTimer=useCallback((id:number)=>{clearTimeout(timers.current.get(id));timers.current.delete(id);},[]);
  const cerrar=useCallback((id:number)=>{
    if(!actual.current.some(a=>a.id===id&&!a.saliendo))return;
    cancelarTimer(id);
    aplicar(actual.current.map(a=>a.id===id?{...a,saliendo:true}:a));
    timers.current.set(id,setTimeout(()=>{timers.current.delete(id);aplicar(actual.current.filter(a=>a.id!==id));},DURACION_SALIDA));
  },[aplicar,cancelarTimer]);
  const avisar=useCallback((aviso:Aviso)=>{
    const inicio=Date.now();
    if(duplicado(actual.current,aviso,inicio))return;
    const item={...aviso,id:++secuencia.current,inicio,duracion:duracionAviso(aviso.tipo),saliendo:false};
    const lista=[...actual.current,item];
    const mantener=lista.slice(-MAX_AVISOS);
    for(const a of lista.slice(0,-MAX_AVISOS))cancelarTimer(a.id);
    aplicar(mantener);
    timers.current.set(item.id,setTimeout(()=>cerrar(item.id),item.duracion-DURACION_SALIDA));
  },[aplicar,cancelarTimer,cerrar]);
  const limpiar=useCallback(()=>{for(const id of timers.current.keys())cancelarTimer(id);aplicar([]);},[aplicar,cancelarTimer]);
  useEffect(()=>{
    const activos=timers.current;
    // En desarrollo React puede repetir la instalación de efectos. Conserva los
    // plazos originales si un aviso de redirección ya se emitió al hidratar.
    for(const a of actual.current){
      if(!activos.has(a.id))activos.set(a.id,setTimeout(()=>{
        if(a.saliendo){activos.delete(a.id);aplicar(actual.current.filter(x=>x.id!==a.id));}
        else cerrar(a.id);
      },a.saliendo?DURACION_SALIDA:Math.max(0,a.inicio+a.duracion-DURACION_SALIDA-Date.now())));
    }
    return ()=>{for(const t of activos.values())clearTimeout(t);activos.clear();};
  },[aplicar,cerrar]);
  useEffect(()=>{
    // El diálogo nativo está en la capa superior del navegador; la notificación debe
    // estar dentro de él mientras esté abierto para ser legible y operable.
    const observer=new MutationObserver(()=>setDialogo(Array.from(document.querySelectorAll<HTMLDialogElement>("dialog[open]")).at(-1)??null));
    observer.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:["open"]});
    return ()=>observer.disconnect();
  },[]);
  const viewport=<section className="toast-viewport" aria-label="Notificaciones">{avisos.map(a=><TarjetaAviso key={a.id} aviso={a} cerrar={()=>cerrar(a.id)}/>)}</section>;
  return <Contexto.Provider value={{avisar,limpiar}}>{children}{dialogo?.isConnected?createPortal(viewport,dialogo):viewport}</Contexto.Provider>;
}
