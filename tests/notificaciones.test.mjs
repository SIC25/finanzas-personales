import { test } from "node:test";
import assert from "node:assert/strict";
import { MAX_AVISOS, DURACION_SALIDA, duracionAviso, duplicado, exito, resultadoAviso, avisoMovimiento, avisoGestion, avisoTarjeta, avisoPrestamo, avisoDeuda, avisoRuta } from "../src/app/notificaciones/modelo.ts";
const f=(o)=>{const form=new FormData();for(const [k,v] of Object.entries(o))form.set(k,v);return form;};
test("duración total máxima de diez segundos y salida incluida",()=>{
 assert.equal(duracionAviso("exito"),8000);assert.equal(duracionAviso("info"),8000);
 assert.equal(duracionAviso("error"),10000);assert.equal(duracionAviso("advertencia"),10000);
 assert.ok(DURACION_SALIDA<8000);assert.equal(MAX_AVISOS,4);
});
test("no duplica el mismo aviso inmediato pero permite repetir una operación posterior",()=>{
 const a={...exito("Guardado"),id:1,inicio:1000,duracion:8000,saliendo:false};
 assert.equal(duplicado([a],exito("Guardado"),1500),true);
 assert.equal(duplicado([a],exito("Guardado"),2000),false);
 assert.equal(duplicado([a],exito("Eliminado"),1500),false);
 assert.equal(duplicado([{...a,saliendo:true}],exito("Guardado"),1500),false);
});
test("errores del servidor tienen prioridad sobre cualquier mensaje de éxito",()=>{
 assert.deepEqual(resultadoAviso("Sin permisos",exito("Creado")),{tipo:"error",titulo:"No se pudo completar la operación",detalle:"Sin permisos"});
 assert.equal(resultadoAviso("",exito("Creado")).tipo,"exito");
});
test("movimientos y operaciones históricas distinguen creación y edición",()=>{
 assert.equal(avisoMovimiento(f({tipo:"income"}),false).titulo,"Ingreso registrado");
 assert.equal(avisoMovimiento(f({tipo:"expense"}),true).titulo,"Gasto actualizado");
 assert.equal(avisoMovimiento(f({tipo:"expense",afectaSaldo:"false"}),false).tipo,"info");
});
test("gestión cubre las operaciones y eliminaciones existentes",()=>{
 for(const op of ["transferencia","ajuste","notificaciones","categoria","categoria-editar","presupuesto","meta","recurrente","confirmar-recurrente","pausar-recurrente","prestamo","ciclo","importar"]){assert.notEqual(avisoGestion(f({op})).titulo,"Operación guardada",op);}
 for(const tabla of ["transfers","balance_adjustments","budgets","savings_goals","recurring_movements","loan_plans","card_cycles"]){assert.notEqual(avisoGestion(f({op:"eliminar",tabla})).titulo,"Registro eliminado",tabla);}
 assert.equal(avisoGestion(f({op:"transferencia"}),{tarjeta:true}).titulo,"Pago de tarjeta registrado");
 assert.equal(avisoGestion(f({op:"categoria-editar",archivada:"false"}),{categoriaArchivada:true}).titulo,"Categoría reactivada");
 assert.equal(avisoGestion(f({op:"meta"}),{metaAlcanzada:true}).titulo,"¡Has alcanzado tu meta de ahorro!");
 assert.equal(avisoGestion(f({op:"pausar-recurrente",activo:"true"})).titulo,"Recurrencia reactivada");
});
test("tarjetas, préstamos y deudas informan de históricos, abonos y liquidaciones",()=>{
 for(const op of ["compra","estado","eliminar-compra","eliminar-estado","cargo"])assert.notEqual(avisoTarjeta(f({op})).titulo,"Operación guardada");
 assert.equal(avisoTarjeta(f({op:"compra",afectaSaldo:"false"})).tipo,"info");
 assert.equal(avisoTarjeta(f({op:"estado"}),true).titulo,"Estado de cuenta actualizado");
 for(const op of ["save","pay","metadata","due","reverse","cancel"])assert.notEqual(avisoPrestamo(f({op})).titulo,"Operación guardada");
 assert.equal(avisoPrestamo(f({op:"pay",affects:"false"}),"liquidado").titulo,"Préstamo liquidado completamente");
 assert.equal(avisoPrestamo(f({op:"pay",affects:"false"}),"cuota").tipo,"info");
 for(const op of ["create","pay","edit","revise","reverse","cancel"])assert.notEqual(avisoDeuda(f({op})).titulo,"Operación guardada");
 assert.equal(avisoDeuda(f({op:"pay",mode:"linked"}),"receivable",true).titulo,"Deuda liquidada completamente");
 assert.match(avisoDeuda(f({op:"pay",mode:"linked"})).detalle,/No se duplicó/);
});
test("estados de acceso y perfil son conocidos y no afectan filtros de otras rutas",()=>{
 assert.equal(avisoRuta("/acceso","salida").tipo,"exito");assert.equal(avisoRuta("/acceso","ingreso-error").tipo,"error");
 assert.equal(avisoRuta("/recuperar","enviado").tipo,"info");assert.equal(avisoRuta("/mi-cuenta/perfil","guardado").tipo,"exito");
 assert.equal(avisoRuta("/mi-cuenta","google").tipo,"exito");
 assert.equal(avisoRuta("/mi-cuenta/deudas","Pendiente"),undefined);assert.equal(avisoRuta("/acceso","__proto__"),undefined);
});
