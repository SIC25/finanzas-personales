import { centimos, fechaValida, type Categoria, type Cuenta, type Movimiento } from "./finanzas.ts";

// CSV RFC 4180: comillas dobles, separadores, CRLF y descripción multilínea.
export function leerCSV(texto:string):string[][] {
  if(texto.length>250000) throw Error("Archivo demasiado grande (máximo 250 KB).");
  const filas:string[][]=[]; let fila:string[]=[]; let valor=""; let comillas=false; let cerrado=false;
  for(let i=0;i<texto.length;i++){
    const c=texto[i];
    if(comillas){
      if(c==='"'){if(texto[i+1]==='"'){valor+='"';i++;}else{comillas=false;cerrado=true;}}
      else valor+=c;
    }else if(c===',' || c==='\n' || c==='\r'){
      fila.push(valor);valor="";cerrado=false;
      if(c!==','){if(c==='\r'&&texto[i+1]==='\n')i++;if(fila.some(v=>v.trim()))filas.push(fila);fila=[];}
    }else if(c==='"'&&!valor&&!cerrado)comillas=true;
    else {if(cerrado||c==='"')throw Error("CSV con comillas inválidas.");valor+=c;}
  }
  if(comillas) throw Error("CSV con comillas incompletas.");
  fila.push(valor);if(fila.some(v=>v.trim()))filas.push(fila);
  return filas;
}
export function csvSeguro(filas:(string|number)[][]) {
  return "\uFEFF"+filas.map(f=>f.map(v=>{
    let s=String(v);if(typeof v==="string"&&/^[\s]*[=+\-@\t\r\n]/.test(s))s="'"+s;
    return '"'+s.replaceAll('"','""')+'"';
  }).join(",")).join("\r\n");
}
export const columnasCSV=["fecha","tipo","categoria","importe","descripcion","afecta_saldo","cuenta","moneda"] as const;
export function filasMovimientos(cuentas:Cuenta[],movimientos:Movimiento[],categorias:Categoria[]) {
  const c=new Map(cuentas.map(a=>[a.id,a]));const n=new Map(categorias.map(a=>[a.id,a.name]));
  return [Array.from(columnasCSV),...movimientos.filter(m=>c.has(m.account_id)).map(m=>[
    m.occurred_on,m.debt_component||m.debt_reserved_cents?"deuda":m.loan_component?"préstamo":m.transfer_id?"transferencia":m.adjustment_id?"ajuste":m.movement_type==="income"?"ingreso":"gasto",m.transfer_id?"Transferencia":m.adjustment_id?"Ajuste":n.get(m.category_id)??"Sin categoría",
    m.amount_cents/100,m.description??"",m.affects_balance!==false?"sí":"no",c.get(m.account_id)!.name,c.get(m.account_id)!.currency
  ])];
}
export function validarImportacion(texto:string,cuenta:Pick<Cuenta,'id'|'currency'>,categorias:Categoria[],hoy:string) {
  const [cabecera,...filas]=leerCSV(texto.replace(/^\uFEFF/,""));
  if(!cabecera||filas.length<1||filas.length>500)throw Error("Incluye entre 1 y 500 movimientos.");
  const encabezados=cabecera.map(s=>s.trim().toLowerCase());
  if(new Set(encabezados).size!==encabezados.length||!["fecha","tipo","categoria","importe"].every(c=>encabezados.includes(c)))throw Error("Usa la plantilla CSV: fecha,tipo,categoria,importe.");
  return filas.map((f,i)=>{
    const v=(campo:string)=>f[encabezados.indexOf(campo)]?.trim()??"";
    const fecha=v("fecha"),tipo=v("tipo").toLowerCase(),importe=centimos(v("importe")),descripcion=v("descripcion");
    const movement_type=tipo==="ingreso"?"income":tipo==="gasto"?"expense":null;
    const marca=v("afecta_saldo").toLowerCase();
    const categoria=categorias.find(c=>(!c.account_id||c.account_id===cuenta.id)&&!c.archived_at&&c.movement_type===movement_type&&c.name.toLowerCase()===v("categoria").toLowerCase());
    if(f.length!==cabecera.length||!fechaValida(fecha)||fecha>hoy||!movement_type||!importe||!categoria||descripcion.length>160||!["","sí","si","no"].includes(marca)||(v("moneda")&&v("moneda")!==cuenta.currency))throw Error(`Fila ${i+2}: datos inválidos, categoría no disponible o moneda distinta.`);
    return {account_id:cuenta.id,category_id:categoria.id,movement_type,amount_cents:importe,occurred_on:fecha,description:descripcion||null,affects_balance:marca!=="no"};
  });
}
