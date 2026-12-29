import { sumarDias, type resumenPrestamo } from "../prestamos-modelo.ts";

export type CuotaResumen = ReturnType<typeof resumenPrestamo>["filas"][number];

const meses = ["ene","feb","mar","abr","may","jun","jul","ago","sep","oct","nov","dic"];

export function fechaCuotaCorta(fecha:string) {
  const [anio,mes,dia]=fecha.split("-");
  return `${Number(dia)} ${meses[Number(mes)-1]} ${anio}`;
}

export function estadoCuota(cuota:CuotaResumen,hoy:string,anulado:boolean) {
  if(anulado) return "Anulada";
  if(cuota.pendiente<=0) return "Pagada";
  if(cuota.due_on<hoy) return "Vencida";
  if(cuota.due_on<=sumarDias(hoy,7)) return "Próxima";
  return "Pendiente";
}

export function resumenVisualCronograma(filas:CuotaResumen[],anulado:boolean) {
  const pagadas=filas.filter(c=>c.pendiente<=0).length;
  const pendientes=anulado?[]:filas.filter(c=>c.pendiente>0);
  const proxima=pendientes.reduce<CuotaResumen|null>((primera,c)=>
    !primera||c.due_on<primera.due_on||(c.due_on===primera.due_on&&c.number<primera.number)?c:primera,null);
  return {pagadas,total:filas.length,proxima,avance:filas.length?pagadas/filas.length*100:0};
}

/** Las restricciones reflejan la validación existente del RPC: respetar inicio y orden de cuotas. */
export function limitesVencimiento(filas:CuotaResumen[],cuota:CuotaResumen,inicio:string) {
  const anterior=filas.filter(c=>c.number<cuota.number).sort((a,b)=>b.number-a.number)[0];
  const siguiente=filas.filter(c=>c.number>cuota.number).sort((a,b)=>a.number-b.number)[0];
  const despues=anterior?sumarDias(anterior.due_on,1):inicio;
  return {min:despues>inicio?despues:inicio,max:siguiente?sumarDias(siguiente.due_on,-1):undefined};
}
