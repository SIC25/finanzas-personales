/** Estimación visual: no guarda ni sustituye las validaciones del servidor. */
export function cambioMovimiento(importe:number,tipo:string,afecta:boolean){
  return afecta?(tipo==="income"?importe:tipo==="expense"?-importe:0):0;
}
export function saldoTrasMovimiento(saldo:number,anterior:number,nuevo:number,tipo:string,afecta:boolean){
  return saldo-anterior+cambioMovimiento(nuevo,tipo,afecta);
}
export function creditoDisponible(limite:number,deuda:number){
  return Math.max(0,limite-Math.max(0,deuda));
}
