import { fechaValida, type Cuenta, type Moneda, type Movimiento } from "../finanzas.ts";
import { type Planificacion, type Recurrente } from "../gestion-modelo.ts";
import { resumenPrestamo, sumarDias, type Prestamo, type Cuota, type Pago, type Aplicacion } from "../prestamos-modelo.ts";
import { resumenDeuda, type Deuda, type AbonoDeuda } from "../deudas-modelo.ts";
import { detalleTarjeta, type EstadoCuentaTarjeta } from "../tarjetas-modelo.ts";

export const tiposEvento = { reminder:"Recordatorio", income:"Cobro previsto", expense:"Pago previsto" } as const;
export type Manual = { id:string; account_id:string|null; title:string; notes:string; due_on:string; kind:keyof typeof tiposEvento; amount_cents:number|null; currency:Moneda; completed:boolean };
export const tiposCalendario = { tarjeta:"Tarjetas", cierre:"Cierres", prestamo:"Préstamos", deuda:"Deudas", recurrente:"Recurrencias", meta:"Metas", manual:"Recordatorios" } as const;
export type TipoCalendario = keyof typeof tiposCalendario;
export type EstadoEvento = "Pendiente"|"Vencido"|"Completado"|"Previsto"|"Registrado";
export type Evento = { id:string; titulo:string; detalle:string; fecha:string; cuenta:string|null; moneda:Moneda; importe:number|null; direccion:"income"|"expense"|"reminder"; tipo:TipoCalendario; estado:EstadoEvento; enlace?:string; manual?:Manual };
export type Fuentes = { cuentas:Cuenta[]; movimientos:Movimiento[]; plan:Planificacion|null; prestamos:Prestamo[]; cuotas:Cuota[]; pagos:Pago[]; aplicaciones:Aplicacion[]; deudas:Deuda[]; abonos:AbonoDeuda[]; estados:EstadoCuentaTarjeta[]; manuales:Manual[] };

export function mesValidoCalendario(mes:string){return /^\d{4}-\d{2}$/.test(mes)&&fechaValida(mes+"-01")&&mes>="1900-01"&&mes<="2100-12";}
export function moverMes(mes:string,delta:number){
  const [anio,numero]=mes.split("-").map(Number);
  const nuevo=new Date(Date.UTC(anio,numero-1+delta,1)).toISOString().slice(0,7);
  return mesValidoCalendario(nuevo)?nuevo:mes;
}
export function fechaDelMes(mes:string,dia:number){
  const [anio,numero]=mes.split("-").map(Number);
  const ultimo=new Date(Date.UTC(anio,numero,0)).getUTCDate();
  return mes+"-"+String(Math.min(dia,ultimo)).padStart(2,"0");
}
export function diasCalendario(mes:string){
  const inicio=mes+"-01",desplazamiento=(new Date(inicio+"T00:00:00Z").getUTCDay()+6)%7;
  return Array.from({length:42},(_,i)=>sumarDias(inicio,i-desplazamiento));
}
function estado(fecha:string,hoy:string,completado=false):EstadoEvento{return completado?"Completado":fecha<hoy?"Vencido":"Pendiente";}
function recurrenciasMes(r:Recurrente,mes:string){
  if(!r.active||!fechaValida(r.next_due))return [];
  const inicio=mes+"-01",fin=fechaDelMes(mes,31);
  if(r.next_due>fin)return [];
  if(r.frequency==="monthly"){
    const fecha=r.next_due.startsWith(mes)?r.next_due:fechaDelMes(mes,r.anchor_day);
    return fecha>=r.next_due?[fecha]:[];
  }
  const delta=Math.round((Date.parse(inicio+"T00:00:00Z")-Date.parse(r.next_due+"T00:00:00Z"))/86400000);
  const primera=sumarDias(r.next_due,Math.max(0,Math.ceil(delta/7))*7);
  const fechas:string[]=[];
  for(let f=primera;f<=fin;f=sumarDias(f,7))fechas.push(f);
  return fechas;
}

/** Eventos derivados se recalculan con las fuentes; nunca se persisten ni se contabilizan. */
export function eventosCalendario(f:Fuentes,mes:string,hoy:string):Evento[]{
  const cuentas=new Map(f.cuentas.map(c=>[c.id,c]));
  const eventos:Evento[]=[];
  const agregar=(id:string,cuenta:string,datos:Omit<Evento,"id"|"cuenta"|"moneda">)=>{
    const c=cuentas.get(cuenta);
    if(c&&!c.archived_at)eventos.push({id,cuenta,moneda:c.currency,...datos});
  };
  for(const m of f.manuales){
    if(m.account_id&&!cuentas.has(m.account_id))continue;
    eventos.push({id:"manual:"+m.id,titulo:m.title,detalle:m.notes,fecha:m.due_on,cuenta:m.account_id,moneda:m.currency,importe:m.amount_cents,direccion:m.kind,tipo:"manual",estado:estado(m.due_on,hoy,m.completed),manual:m});
  }
  for(const l of f.prestamos){
    if(l.cancelled||l.started_on>hoy)continue;
    const r=resumenPrestamo(l,f.cuotas,f.pagos,f.aplicaciones,hoy);
    for(const q of r.filas)agregar("cuota:"+q.id,l.source_id,{titulo:"Cuota de "+l.borrower,detalle:"Cuota "+q.number,fecha:q.due_on,importe:q.pendiente,direccion:"income",tipo:"prestamo",estado:estado(q.due_on,hoy,q.pendiente===0),enlace:"/mi-cuenta/prestamos"});
  }
  for(const d of f.deudas){
    if(d.cancelled||!d.due_on||d.started_on>hoy)continue;
    const r=resumenDeuda(d,f.abonos,hoy);
    agregar("deuda:"+d.id,d.account_id,{titulo:d.person+" · "+d.concept,detalle:d.direction==="receivable"?"Deuda por cobrar":"Deuda por pagar",fecha:d.due_on,importe:r.pendiente,direccion:d.direction==="receivable"?"income":"expense",tipo:"deuda",estado:estado(d.due_on,hoy,r.pendiente===0),enlace:"/mi-cuenta/deudas"});
  }
  for(const c of f.cuentas.filter(c=>c.account_type==="credit_card"&&!c.archived_at)){
    const estados=f.estados.filter(e=>e.account_id===c.id&&e.closed_on<=hoy);
    const detalle=detalleTarjeta(c,f.movimientos,[],estados,hoy);
    const vigente=detalle.estado;
    const enlace="/mi-cuenta/tarjetas?cuenta="+encodeURIComponent(c.id);
    for(const e of estados){
      agregar("estado-cierre:"+e.id,c.id,{titulo:"Cierre · "+c.name,detalle:"Estado de cuenta registrado",fecha:e.closed_on,importe:e.total_due_cents,direccion:"reminder",tipo:"cierre",estado:"Registrado",enlace});
      const actual=e.id===vigente?.id;
      // Si los registros de saldo no concuerdan con el estado, no darlo por
      // pagado únicamente por el menor saldo de tarjeta dentro de la app.
      const pendiente=detalle.discrepancia?Math.max(0,e.total_due_cents-detalle.abonos):detalle.facturado;
      agregar("estado-pago:"+e.id,c.id,{titulo:"Pago · "+c.name,detalle:actual?(detalle.discrepancia?"Pendiente según estado y abonos; revisar diferencia con el saldo":"Pendiente estimado según estado y abonos"):"Estado de cuenta anterior",fecha:e.due_on,importe:actual?pendiente:e.total_due_cents,direccion:"expense",tipo:"tarjeta",estado:actual?estado(e.due_on,hoy,pendiente===0):"Registrado",enlace});
    }
    const ciclo=f.plan?.card_cycles.find(x=>x.account_id===c.id);
    if(ciclo){
      // Proyecciones de fechas, no de importes. El estado registrado prevalece.
      for(const [tipo,dia,columna] of [["cierre",ciclo.closing_day,"closed_on"],["tarjeta",ciclo.due_day,"due_on"]] as const){
        const fecha=fechaDelMes(mes,dia);
        if(fecha>=hoy&&fecha>=c.opened_on&&!estados.some(e=>e[columna].startsWith(mes)))
          agregar("ciclo:"+tipo+":"+ciclo.id+":"+mes,c.id,{titulo:(tipo==="cierre"?"Cierre · ":"Vencimiento · ")+c.name,detalle:"Fecha prevista según ciclo configurado; sin importe confirmado",fecha,importe:null,direccion:tipo==="cierre"?"reminder":"expense",tipo,estado:"Previsto",enlace: "/mi-cuenta/gestion"});
      }
    }
  }
  for(const r of f.plan?.recurring_movements??[]){
    if(!r.active)continue;
    const fechas=new Set([r.next_due,...recurrenciasMes(r,mes)]);
    for(const fecha of fechas){
      // Solo el próximo registro pendiente es exigible; futuros son previsiones.
      if(fecha!==r.next_due&&fecha<hoy)continue;
      agregar("recurrente:"+r.id+":"+fecha,r.account_id,{titulo:r.description,detalle:fecha===r.next_due?"Próxima recurrencia por registrar":"Recurrencia futura prevista",fecha,importe:r.amount_cents,direccion:r.movement_type,tipo:"recurrente",estado:fecha===r.next_due?estado(fecha,hoy):"Previsto",enlace:"/mi-cuenta/gestion"});
    }
  }
  for(const l of f.plan?.loan_plans??[]){
    const pendiente=Math.max(0,l.total_cents-l.paid_cents);
    if(pendiente>0)agregar("seguimiento:"+l.id,l.account_id,{titulo:l.name,detalle:"Cuota de seguimiento manual (importe no confirmado como movimiento)",fecha:l.next_due,importe:Math.min(l.installment_cents,pendiente),direccion:"reminder",tipo:"prestamo",estado:estado(l.next_due,hoy),enlace:"/mi-cuenta/gestion"});
  }
  for(const g of f.plan?.savings_goals??[]){
    if(g.target_date)agregar("meta:"+g.id,g.account_id,{titulo:g.name,detalle:"Fecha objetivo de ahorro",fecha:g.target_date,importe:Math.max(0,g.target_cents-g.saved_cents),direccion:"reminder",tipo:"meta",estado:estado(g.target_date,hoy,g.saved_cents>=g.target_cents),enlace:"/mi-cuenta/gestion"});
  }
  return eventos.sort((a,b)=>a.fecha.localeCompare(b.fecha)||a.titulo.localeCompare(b.titulo)||a.id.localeCompare(b.id));
}
