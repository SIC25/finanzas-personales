import type { Cuenta, Moneda, Movimiento } from "./finanzas.ts";
export type DireccionDeuda="receivable"|"payable";
export type TipoDeuda="expense"|"advance";
export type ModoDeuda="linked"|"real"|"historical"|"pending";
export type Deuda={id:string;account_id:string;direction:DireccionDeuda;person:string;concept:string;notes:string;kind:TipoDeuda;principal_cents:number;started_on:string;due_on:string|null;origin_mode:ModoDeuda;origin_movement_id:string|null;category_id:number|null;affects_balance:boolean;cancelled:boolean;has_receipt:boolean;created_at:string};
export type AbonoDeuda={id:string;debt_id:string;account_id:string|null;occurred_on:string;amount_cents:number;mode:Exclude<ModoDeuda,"pending">;linked_movement_id:string|null;affects_balance:boolean;notes:string;has_receipt:boolean;created_at:string};
export type AsignacionDeuda={movement_id:string;reserved_cents:number;metric_reduction_cents:number};
export const estadosDeuda=["Pendiente","Parcial","Vencida","Liquidada","Anulada"] as const;
export function resumenDeuda(d:Deuda,pagos:AbonoDeuda[],corte:string){
 const pagado=pagos.filter(p=>p.debt_id===d.id&&p.occurred_on<=corte).reduce((s,p)=>s+p.amount_cents,0);
 const pendiente=d.cancelled||d.started_on>corte?0:Math.max(0,d.principal_cents-pagado);
 const estado=d.cancelled?"Anulada":pendiente===0?"Liquidada":d.due_on&&d.due_on<corte?"Vencida":pagado>0?"Parcial":"Pendiente";
 return {pagado,pendiente,estado,esParcial:pagado>0&&pendiente>0};
}
export function totalesDeudas(ids:string[],deudas:Deuda[],pagos:AbonoDeuda[],corte:string){
 const cuentas=new Set(ids);
 const seleccion=deudas.filter(d=>cuentas.has(d.account_id)&&!d.cancelled&&d.started_on<=corte);
 const porId=new Map(seleccion.map(d=>[d.id,d]));
 const abonado=new Map<string,number>();let cobrosMes=0,pagosMes=0;
 for(const p of pagos){const d=porId.get(p.debt_id);if(!d||p.occurred_on>corte)continue;abonado.set(d.id,(abonado.get(d.id)??0)+p.amount_cents);
 if(p.occurred_on.startsWith(corte.slice(0,7))){if(d.direction==="receivable")cobrosMes+=p.amount_cents;else pagosMes+=p.amount_cents;}}
 let cobrar=0,pagar=0,vencidoCobrar=0,vencidoPagar=0;
 for(const d of seleccion){const resto=Math.max(0,d.principal_cents-(abonado.get(d.id)??0));if(d.direction==="receivable"){cobrar+=resto;if(d.due_on&&d.due_on<corte)vencidoCobrar+=resto;}else{pagar+=resto;if(d.due_on&&d.due_on<corte)vencidoPagar+=resto;}}
 return {cobrar,pagar,neto:cobrar-pagar,cobrosMes,pagosMes,vencidoCobrar,vencidoPagar};
}
export const clavePersona=(nombre:string)=>nombre.trim().replace(/\s+/g," ").toLocaleLowerCase("es-PE");
export function deudasPorPersona(cuentas:Cuenta[],deudas:Deuda[],pagos:AbonoDeuda[],corte:string,moneda:Moneda){
 const ids=new Set(cuentas.filter(c=>c.currency===moneda).map(c=>c.id));
 const personas=new Map<string,{id:string;nombre:string;cobrar:number;pagar:number;cantidad:number}>();
 for(const d of deudas){if(!ids.has(d.account_id)||d.cancelled||d.started_on>corte)continue;
 const id=clavePersona(d.person),item=personas.get(id)??{id,nombre:d.person,cobrar:0,pagar:0,cantidad:0};
 const r=resumenDeuda(d,pagos,corte);if(d.direction==="receivable")item.cobrar+=r.pendiente;else item.pagar+=r.pendiente;
 item.cantidad++;personas.set(id,item);}
 return [...personas.values()].sort((a,b)=>b.cobrar+b.pagar-a.cobrar-a.pagar||a.nombre.localeCompare(b.nombre));
}
export function antiguedadDeudas(ids:string[],deudas:Deuda[],pagos:AbonoDeuda[],corte:string){
 const filtro=new Set(ids),rangos=[{nombre:"0–7 días",cobrar:0,pagar:0},{nombre:"8–30 días",cobrar:0,pagar:0},{nombre:"31–90 días",cobrar:0,pagar:0},{nombre:"Más de 90 días",cobrar:0,pagar:0}];
 for(const d of deudas){if(!filtro.has(d.account_id)||d.cancelled||d.started_on>corte)continue;
 const dias=Math.floor((Date.parse(corte+"T00:00:00Z")-Date.parse(d.started_on+"T00:00:00Z"))/86400000);
 const r=rangos[dias<=7?0:dias<=30?1:dias<=90?2:3];
 r[d.direction==="receivable"?"cobrar":"pagar"]+=resumenDeuda(d,pagos,corte).pendiente;}
 return rangos;
}
export function candidatosDeuda(movimientos:Movimiento[],cuenta:string,tipo:"income"|"expense",soloHistoricos=false){
 return movimientos.filter(m=>m.account_id===cuenta&&m.movement_type===tipo&&!m.transfer_id&&!m.adjustment_id&&!m.loan_component&&!m.debt_component&&
 /^[0-9a-f-]{36}$/i.test(m.id)&&(!soloHistoricos||m.affects_balance===false)&&m.amount_cents>(m.debt_reserved_cents??0));
}
