import { fechaValida } from "./finanzas.ts";
export type Prestamo={id:string;source_id:string;borrower:string;description:string;principal_cents:number;started_on:string;affects_balance:boolean;mode:string;cancelled:boolean};
export type FilaCuota={due_on:string;principal_cents:number;interest_cents:number};
export type Cuota=FilaCuota&{id:string;loan_id:string;number:number;original_due_on:string};
export type Pago={id:string;loan_id:string;destination_id:string|null;occurred_on:string;principal_cents:number;interest_cents:number;affects_balance:boolean;description:string;created_at:string};
export type Aplicacion={loan_id:string;payment_id:string;installment_id:string;principal_cents:number;interest_cents:number};
export const modos={none:"Sin intereses",fixed:"Cuota fija pactada",simple:"Interés simple sobre capital inicial",declining:"Interés sobre saldo pendiente",single:"Pago único",custom:"Cronograma personalizado"};
export type Modo=keyof typeof modos;
const max=99999999999;
const entero=(n:number)=>Number.isSafeInteger(n)&&n>=0&&n<=max;
const parte=(n:number,c:number,i:number)=>Math.floor(n/c)+(i<n%c?1:0);
export function sumarDias(fecha:string,dias:number){const d=new Date(fecha+"T00:00:00Z");d.setUTCDate(d.getUTCDate()+dias);return d.toISOString().slice(0,10);}
function fechaCuota(fecha:string,i:number,frecuencia:string){
 if(frecuencia!=="monthly")return sumarDias(fecha,i*(frecuencia==="weekly"?7:15));
 const [a,m,d]=fecha.split("-").map(Number);
 const ultimo=new Date(Date.UTC(a,m+i,0)).getUTCDate();
 return new Date(Date.UTC(a,m-1+i,Math.min(d,ultimo))).toISOString().slice(0,10);
}
const interes=(capital:number,tasa:number,n=1)=>Number((BigInt(capital)*BigInt(tasa)*BigInt(n)+BigInt(5000))/BigInt(10000));
export function generarCronograma(o:{principal:number;inicio:string;primera:string;cantidad:number;frecuencia:string;modo:string;cuota:number;tasa:number;personalizado?:FilaCuota[]}):FilaCuota[]{
 const {principal,inicio,primera,frecuencia,modo,cuota,tasa}=o;
 const n=modo==="single"?1:o.cantidad;
 if(!entero(principal)||principal===0||!fechaValida(inicio)||!Object.hasOwn(modos,modo))throw Error("Revisa el capital y la fecha de inicio.");
 let filas:FilaCuota[];
 if(modo==="custom"){filas=o.personalizado??[];}
 else{
  if(!Number.isInteger(n)||n<1||n>60||principal<n||!fechaValida(primera)||primera<inicio||!["weekly","fortnightly","monthly"].includes(frecuencia))throw Error("Revisa las fechas, frecuencia y cantidad de cuotas.");
  if((modo==="fixed"||modo==="single")&&(!entero(cuota)||cuota<Math.ceil(principal/n)))throw Error("Las cuotas deben cubrir el capital.");
  if(["simple","declining"].includes(modo)&&(!Number.isInteger(tasa)||tasa<0||tasa>10000))throw Error("La tasa por periodo debe estar entre 0 y 100%.");
  let restante=principal;
  const totalInteres=modo==="simple"?interes(principal,tasa,n):0;
  filas=Array.from({length:n},(_,i)=>{
   const capital=parte(principal,n,i);
   const ganancia=modo==="fixed"||modo==="single"?cuota-capital:modo==="simple"?parte(totalInteres,n,i):modo==="declining"?interes(restante,tasa):0;
   restante-=capital;
   return {due_on:fechaCuota(primera,i,frecuencia),principal_cents:capital,interest_cents:ganancia};
  });
 }
 if(!Array.isArray(filas)||filas.length<1||filas.length>60||filas.some((f,i)=>!fechaValida(f.due_on)||f.due_on<inicio||(i>0&&f.due_on<=filas[i-1].due_on)||!entero(f.principal_cents)||!entero(f.interest_cents)||f.principal_cents+f.interest_cents<=0)||filas.reduce((s,f)=>s+f.principal_cents,0)!==principal||filas.reduce((s,f)=>s+f.principal_cents+f.interest_cents,0)>max)throw Error("El cronograma debe cuadrar con el capital y tener fechas ordenadas e importes válidos.");
 return filas;
}
export function resumenPrestamo(l:Prestamo,cuotas:Cuota[],pagos:Pago[],aplicaciones:Aplicacion[],corte:string){
 const ps=pagos.filter(p=>p.loan_id===l.id&&p.occurred_on<=corte),ids=new Set(ps.map(p=>p.id));
 const filas=cuotas.filter(c=>c.loan_id===l.id).sort((a,b)=>a.number-b.number).map(c=>{
  const a=aplicaciones.filter(x=>x.installment_id===c.id&&ids.has(x.payment_id));
  const capital=c.principal_cents-a.reduce((s,x)=>s+x.principal_cents,0);
  const interes=c.interest_cents-a.reduce((s,x)=>s+x.interest_cents,0);
  return {...c,capital,interes,pendiente:capital+interes};
 });
 const capital=filas.reduce((s,c)=>s+c.capital,0),interes=filas.reduce((s,c)=>s+c.interes,0);
 const vencido=filas.filter(c=>c.due_on<corte).reduce((s,c)=>s+c.pendiente,0);
 return {filas,capital,interes,vencido,recuperado:ps.reduce((s,p)=>s+p.principal_cents,0),ganado:ps.reduce((s,p)=>s+p.interest_cents,0),estado:l.cancelled?"Anulado":capital+interes===0?"Pagado":vencido>0?"Vencido":"Activo",proxima:filas.find(c=>c.pendiente>0)?.due_on};
}
export function capitalPorCobrar(ids:string[],prestamos:Prestamo[],pagos:Pago[],corte:string){
 const filtro=new Set(ids);
 return prestamos.filter(l=>!l.cancelled&&l.started_on<=corte&&filtro.has(l.source_id)).reduce((s,l)=>s+l.principal_cents-pagos.filter(p=>p.loan_id===l.id&&p.occurred_on<=corte).reduce((t,p)=>t+p.principal_cents,0),0);
}
