"use client";
import { usePathname,useSearchParams } from "next/navigation";
import { useEffect,useRef } from "react";
import { avisoRuta } from "./modelo";
import { useNotificaciones } from "./proveedor";

export function AvisosRuta(){
  const ruta=usePathname(),params=useSearchParams(),estado=params.get("estado");
  const {avisar,limpiar}=useNotificaciones();
  const anterior=useRef<string|null>(null);
  useEffect(()=>{
    if(anterior.current?.startsWith("/mi-cuenta")&&!ruta.startsWith("/mi-cuenta"))limpiar();
    anterior.current=ruta;
    if(!estado)return;
    const aviso=avisoRuta(ruta,estado);
    if(!aviso)return;
    // Comprueba la URL viva: Strict Mode, revalidación y atrás/adelante no repiten el aviso.
    const url=new URL(window.location.href);
    if(url.pathname!==ruta||url.searchParams.get("estado")!==estado)return;
    url.searchParams.delete("estado");
    if(ruta==="/acceso"&&estado==="registro-error")url.searchParams.set("modo","registro");
    window.history.replaceState(null,"",url.pathname+url.search+url.hash);
    avisar(aviso);
  },[ruta,estado,avisar,limpiar]);
  return null;
}
