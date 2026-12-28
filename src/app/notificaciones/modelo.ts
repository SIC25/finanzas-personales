export type TipoAviso = "exito" | "info" | "advertencia" | "error";
export type Aviso = { tipo: TipoAviso; titulo: string; detalle?: string };
export type AvisoVisible = Aviso & { id: number; inicio: number; duracion: number; saliendo: boolean };
export const DURACION_SALIDA = 240;
export const MAX_AVISOS = 4;
export const duracionAviso = (tipo:TipoAviso) => tipo === "error" || tipo === "advertencia" ? 10000 : 8000;
export const exito = (titulo:string, detalle?:string):Aviso => ({tipo:"exito", titulo, detalle});
export const advertencia = (titulo:string,detalle?:string):Aviso => ({tipo:"advertencia",titulo,detalle});
export const info = (titulo:string, detalle?:string):Aviso => ({tipo:"info", titulo, detalle});
export const errorAviso = (detalle:string):Aviso => ({tipo:"error", titulo:"No se pudo completar la operación", detalle});
export const resultadoAviso = (error:string, aviso:Aviso):Aviso => error ? errorAviso(error) : aviso;
export function duplicado(avisos:AvisoVisible[], nuevo:Aviso, ahora:number) {
  return avisos.some(a=>!a.saliendo && ahora-a.inicio < 750 && a.tipo===nuevo.tipo && a.titulo===nuevo.titulo && a.detalle===nuevo.detalle);
}
const campo = (f:FormData,k:string) => String(f.get(k)??"");
const historico = "El saldo de la cuenta no se modificó.";
const historicoEditado = "El registro queda en modalidad histórica; el saldo se ajusta según el cambio realizado.";
const vinculado = "No se duplicó el movimiento ni su impacto en el saldo.";
export function avisoMovimiento(f:FormData, editar:boolean):Aviso {
  const nombre=campo(f,"tipo")==="income"?"Ingreso":"Gasto";
  return campo(f,"afectaSaldo")==="false" ? info(editar?"Movimiento histórico actualizado":"Movimiento histórico registrado",editar?historicoEditado:historico) : exito(editar?`${nombre} actualizado`:`${nombre} registrado`);
}
const eliminaciones:Record<string,string>={
 transfers:"Transferencia eliminada y saldos revertidos",balance_adjustments:"Ajuste de saldo eliminado",
 budgets:"Presupuesto eliminado",savings_goals:"Meta de ahorro eliminada",recurring_movements:"Recurrencia eliminada",
 loan_plans:"Seguimiento manual eliminado",card_cycles:"Ciclo de tarjeta eliminado",
};
export function avisoGestion(f:FormData, opciones:{tarjeta?:boolean;metaAlcanzada?:boolean;categoriaArchivada?:boolean;presupuestoExistente?:boolean}={}):Aviso {
  const op=campo(f,"op"),id=campo(f,"id");
  switch(op){
    case "transferencia":return exito(opciones.tarjeta?"Pago de tarjeta registrado":"Transferencia registrada");
    case "ajuste":return exito("Ajuste de saldo registrado");
    case "notificaciones":return exito(campo(f,"activar")==="true"?"Recordatorios activados":"Recordatorios desactivados");
    case "eliminar":return exito(eliminaciones[campo(f,"tabla")]??"Registro eliminado");
    case "categoria":return exito("Categoría creada");
    case "categoria-editar":return exito(campo(f,"archivada")==="true"&&!opciones.categoriaArchivada?"Categoría archivada":campo(f,"archivada")==="false"&&opciones.categoriaArchivada?"Categoría reactivada":"Categoría actualizada");
    case "presupuesto":return exito(opciones.presupuestoExistente?"Presupuesto actualizado":"Presupuesto creado");
    case "meta":return opciones.metaAlcanzada?exito("¡Has alcanzado tu meta de ahorro!"):exito(id?"Meta de ahorro actualizada":"Meta de ahorro creada");
    case "recurrente":return exito("Recurrencia creada");
    case "confirmar-recurrente":return exito("Movimiento recurrente registrado");
    case "pausar-recurrente":return exito(campo(f,"activo")==="true"?"Recurrencia reactivada":"Recurrencia pausada");
    case "prestamo":return exito(id?"Seguimiento manual actualizado":"Seguimiento manual registrado");
    case "ciclo":return exito("Fechas de cierre y vencimiento guardadas");
    case "importar":return exito("Movimientos importados correctamente");
    default:return exito("Operación guardada");
  }
}
export function avisoTarjeta(f:FormData, editarEstado=false):Aviso {
  const op=campo(f,"op"),h=campo(f,"afectaSaldo")==="false";
  if(op==="compra")return h?info(campo(f,"editar")==="true"?"Compra histórica actualizada":"Compra histórica registrada",campo(f,"editar")==="true"?historicoEditado:historico):exito(campo(f,"editar")==="true"?"Compra y cronograma actualizados":"Compra en cuotas registrada");
  if(op==="cargo")return h?info("Cargo histórico registrado",historico):exito(campo(f,"tipo")==="Intereses"?"Intereses registrados":"Comisión registrada");
  if(op==="estado")return exito(editarEstado?"Estado de cuenta actualizado":"Estado de cuenta guardado");
  if(op==="eliminar-compra")return exito("Compra eliminada");
  if(op==="eliminar-estado")return exito("Estado de cuenta eliminado");
  return exito("Operación guardada");
}
export function avisoPrestamo(f:FormData, cobro?:"liquidado"|"cuota"|"parcial"):Aviso {
  const op=campo(f,"op"),h=campo(f,"affects")==="false";
  if(op==="save")return h?info(campo(f,"edit")==="true"?"Préstamo histórico actualizado":"Préstamo histórico registrado",campo(f,"edit")==="true"?historicoEditado:historico):exito(campo(f,"edit")==="true"?"Condiciones del préstamo actualizadas":"Préstamo registrado");
  if(op==="pay"){
    const titulo=cobro==="liquidado"?"Préstamo liquidado completamente":cobro==="cuota"?"Cuota cobrada correctamente":cobro==="parcial"?"Abono registrado":"Cobro registrado";
    return h?info(titulo,"Pago histórico. "+historico):exito(titulo);
  }
  const titulos:Record<string,string>={metadata:"Datos del préstamo actualizados",due:"Fecha de vencimiento actualizada",reverse:"Cobro revertido",cancel:"Préstamo anulado"};
  return exito(titulos[op]??"Operación guardada");
}
export function avisoDeuda(f:FormData, direccion?:string, liquidada=false):Aviso {
 const op=campo(f,"op"),modo=campo(f,"mode");
 if(op==="create"){
   const titulo=campo(f,"kind")==="expense"&&campo(f,"direction")==="receivable"?"Gasto compartido registrado":campo(f,"direction")==="receivable"?"Deuda por cobrar registrada":"Deuda por pagar registrada";
   return modo==="linked"?info(titulo,vinculado):modo==="historical"||modo==="pending"?info(titulo,historico):exito(titulo);
 }
 if(op==="pay"){
   const titulo=liquidada?"Deuda liquidada completamente":direccion==="receivable"?"Devolución registrada":direccion==="payable"?"Pago de deuda registrado":"Abono registrado";
   return modo==="linked"?info(titulo,vinculado):modo==="historical"?info(titulo,"Abono histórico. "+historico):exito(titulo);
 }
 const titulos:Record<string,string>={edit:"Deuda actualizada",revise:"Monto y fecha corregidos",reverse:"Abono revertido",cancel:"Deuda anulada"};
 return exito(titulos[op]??"Operación guardada");
}
const estadosAcceso:Record<string,Aviso>={
 recuperado:exito("Contraseña actualizada","Inicia sesión con tu nueva contraseña."),
 datos:errorAviso("Revisa el correo y la contraseña."),
 "registro-error":errorAviso("No se pudo crear la cuenta. Inténtalo de nuevo."),
 "ingreso-error":errorAviso("Revisa tus datos y confirma tu correo antes de ingresar."),
 correo:info("Confirma tu registro","Revisa tu correo para confirmar el registro."),
 "confirmacion-error":errorAviso("El enlace de confirmación no es válido o ya venció."),
 sesion:exito("Inicio de sesión correcto"),
 salida:exito("Sesión cerrada"),
 "salida-error":errorAviso("No se pudo cerrar la sesión. Inténtalo de nuevo."),
 "google-error":errorAviso("No se pudo continuar con Google. Inténtalo de nuevo."),
};
const estadosPerfil:Record<string,Aviso>={
 guardado:exito("Perfil actualizado"),
 nombre:errorAviso("El nombre admite hasta 100 caracteres."),
 telefono:errorAviso("Revisa el formato del número de teléfono."),
 correo:errorAviso("Ingresa un correo válido y distinto al de acceso."),
 error:errorAviso("No se pudo guardar el perfil. Inténtalo de nuevo."),
};
const estadosRecuperar:Record<string,Aviso>={
 datos:errorAviso("Revisa los datos ingresados."),
 enviado:info("Solicitud de recuperación","Si el correo está registrado, recibirás un enlace de recuperación. Ábrelo en el mismo navegador."),
 invalido:errorAviso("El enlace no es válido o ha vencido. Solicita otro."),
 error:errorAviso("No se pudo actualizar la contraseña. Intenta de nuevo."),
 config:errorAviso("El servicio de recuperación requiere la configuración de APP_URL."),
};
export function avisoRuta(ruta:string, estado:string):Aviso|undefined {
  const mapa=ruta==="/acceso"?estadosAcceso:ruta==="/recuperar"?estadosRecuperar:ruta==="/mi-cuenta/perfil"?estadosPerfil:ruta==="/mi-cuenta"?{sesion:exito("Inicio de sesión correcto"),registro:exito("Usuario registrado correctamente"),google:exito("Inicio de sesión con Google correcto")}:undefined;
  return mapa&&Object.hasOwn(mapa,estado)?mapa[estado]:undefined;
}
