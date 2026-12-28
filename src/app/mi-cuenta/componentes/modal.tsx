"use client";
import { X, Pencil, Trash2, Plus } from "lucide-react";
import { createContext, useContext, useEffect, useId, useRef, useState, type ReactNode } from "react";

const Cancelacion = createContext<(()=>void)|null>(null);
export function CancelarModal({className="modal-secundario",children="Cancelar"}:{className?:string;children?:ReactNode}){
  const cancelar=useContext(Cancelacion);
  return <button type="button" className={className} onClick={cancelar??undefined}>{children}</button>;
}

type Props={titulo:string;descripcion?:string;children:ReactNode;cerrar:()=>void;ocupado?:boolean;amplio?:boolean;peligro?:boolean;vigilarCambios?:boolean};
export function ModalOperacion({titulo,descripcion,children,cerrar,ocupado=false,amplio=false,peligro=false,vigilarCambios=true}:Props){
  const ref=useRef<HTMLDialogElement>(null);
  const id=useId();
  const [cambios,setCambios]=useState(false);
  const [confirmar,setConfirmar]=useState(false);
  const conservar=useRef<HTMLButtonElement>(null);
  useEffect(()=>{
    const dialogo=ref.current;
    if(!dialogo)return;
    const origen=document.activeElement instanceof HTMLElement?document.activeElement:null;
    if(!dialogo.open)dialogo.showModal();
    return ()=>{
      if(dialogo.open)dialogo.close();
      if(origen?.isConnected)origen.focus({preventScroll:true});
    };
  },[]);
  useEffect(()=>{if(confirmar)conservar.current?.focus();},[confirmar]);
  const solicitarCerrar=()=>{
    if(ocupado)return;
    if(vigilarCambios&&cambios)setConfirmar(true);
    else cerrar();
  };
  const Icono=peligro?Trash2:titulo.toLowerCase().startsWith("editar")||titulo.toLowerCase().startsWith("modificar")||titulo.toLowerCase().startsWith("actualizar")?Pencil:Plus;
  return <dialog ref={ref} className="modal-finanzas" data-amplio={amplio} data-peligro={peligro} aria-labelledby={id} aria-describedby={descripcion?id+"-descripcion":undefined} onCancel={e=>{e.preventDefault();solicitarCerrar();}}>
    <div className="modal-contenedor">
      <header className="modal-encabezado">
        <span className="modal-icono"><Icono size={21} aria-hidden="true"/></span>
        <div className="modal-titulos"><h2 id={id}>{titulo}</h2>{descripcion&&<p id={id+"-descripcion"}>{descripcion}</p>}</div>
        <button type="button" className="modal-cerrar" aria-label="Cerrar formulario" disabled={ocupado} onClick={solicitarCerrar}><X size={20} aria-hidden="true"/></button>
      </header>
      {confirmar&&<div className="modal-descartar" role="alert"><p>Tienes cambios sin guardar. ¿Deseas descartarlos?</p><div className="modal-acciones"><button ref={conservar} disabled={ocupado} type="button" className="modal-secundario" onClick={()=>setConfirmar(false)}>Seguir editando</button><button type="button" className="modal-peligro" disabled={ocupado} onClick={cerrar}>Descartar cambios</button></div></div>}
      <Cancelacion.Provider value={solicitarCerrar}><fieldset disabled={ocupado} className="modal-cuerpo" aria-busy={ocupado} onInputCapture={()=>{if(vigilarCambios)setCambios(true);}} onChangeCapture={()=>{if(vigilarCambios)setCambios(true);}} onClickCapture={e=>{if(vigilarCambios&&e.target instanceof Element&&e.target.closest("[data-cambio-modal]"))setCambios(true);}}>{children}</fieldset></Cancelacion.Provider>
    </div>
  </dialog>;
}

export function AbrirModal({titulo,etiqueta=titulo,descripcion,clase="modal-primario",ocupado=false,amplio=false,alAbrir,children}:{titulo:string;etiqueta?:ReactNode;descripcion?:string;clase?:string;ocupado?:boolean;amplio?:boolean;alAbrir?:()=>void;children:(cerrar:()=>void)=>ReactNode}){
  const [abierto,setAbierto]=useState(false);
  const cerrar=()=>setAbierto(false);
  return <><button type="button" className={clase} disabled={ocupado} onClick={()=>{alAbrir?.();setAbierto(true);}}>{etiqueta}</button>{abierto&&<ModalOperacion titulo={titulo} descripcion={descripcion} cerrar={cerrar} ocupado={ocupado} amplio={amplio}>{children(cerrar)}</ModalOperacion>}</>;
}

export function ConfirmarOperacion({titulo,detalle,etiqueta,confirmar,ocupado=false,clase="modal-peligro",textoConfirmar=etiqueta,peligro=true}:{titulo:string;detalle:ReactNode;etiqueta:string;confirmar:(cerrar:()=>void)=>void;ocupado?:boolean;clase?:string;textoConfirmar?:string;peligro?:boolean}){
  const [abierto,setAbierto]=useState(false);
  const cerrar=()=>setAbierto(false);
  return <><button type="button" className={clase} disabled={ocupado} onClick={()=>setAbierto(true)}>{etiqueta}</button>{abierto&&<ModalOperacion titulo={titulo} cerrar={cerrar} ocupado={ocupado} peligro={peligro} vigilarCambios={false}><div className={peligro?"modal-alerta":"modal-resumen"}>{detalle}</div><div className="modal-acciones"><CancelarModal/><button type="button" className={peligro?"modal-peligro":"modal-primario"} disabled={ocupado} onClick={()=>confirmar(cerrar)}>{ocupado?"Procesando…":textoConfirmar}</button></div></ModalOperacion>}</>;
}
