# Finanzas personales

Aplicación web personal en español para llevar cuentas, registrar ingresos, gastos y transferencias, y controlar el presupuesto mensual en soles (PEN). Los periodos se interpretan en la zona horaria `America/Lima`.

## Entregas del MVP

1. Autenticación, recuperación de acceso y cuentas privadas con saldo de apertura.
2. Categorías y movimientos con edición, eliminación, búsqueda y filtros.
3. Transferencias atómicas entre cuentas propias de la misma moneda.
4. Dashboard con datos reales y presupuestos mensuales por categoría.

Metas de ahorro, préstamos, recurrencias y exportación están disponibles en Gestión financiera.

## Reglas de datos

- Guardar importes en céntimos enteros. Calcular los saldos desde el saldo de apertura y el historial.
- Mantener la fecha efectiva del movimiento separada de su fecha de registro.
- Excluir la apertura y las transferencias de los totales de ingresos y gastos.
- Conservar el historial de cuentas y categorías archivadas.
- Validar en el servidor y aplicar políticas de aislamiento por usuario en PostgreSQL.

## Flujo de trabajo previsto

- Trabajar directamente en `develop`, sin ramas de funcionalidades.
- `develop` → Preview en Vercel después del pipeline.
- `develop` → PR a `main` para publicar en producción.
- Los despliegues requieren que pasen lint, tipos, pruebas, compilación y verificaciones de seguridad. Preview y producción usarán credenciales y datos separados.

## Instalación local

Con Node.js 24 y npm, ejecuta desde la raíz:

```bash
npm ci
npm run dev
```

Copia `.env.example` a `.env.local` y configura la URL y la clave publicable de Supabase. Aplica las migraciones del directorio `supabase/migrations` al proyecto de Supabase. Abre http://localhost:3000.

## Verificaciones

```bash
npm run lint
npm run typecheck
npm run build
npm test
npm audit --audit-level=high
```

La prueba HTTP inicia la compilación local del servidor y comprueba que la página responda en español. GitHub Actions también escanea secretos con Gitleaks.

## Configurar Vercel

El workflow verifica cada PR hacia `develop` o `main` y cada push a esas ramas. Solo un push aprobado puede activar el job de despliegue.

1. Prepara el proyecto en Vercel sin habilitar despliegues paralelos desde la integración Git.
2. En GitHub crea los entornos `preview` y `production`. En cada uno define las variables `VERCEL_ORG_ID` y `VERCEL_PROJECT_ID`, y el secreto `VERCEL_TOKEN`.
3. Después de comprobar esa configuración, define la variable del repositorio `VERCEL_DEPLOY_ENABLED` con el valor `true`. El siguiente push aprobado a `develop` publica un Preview. El siguiente push aprobado a `main` publica en Production.

## Estado

Autenticación, cuentas, movimientos y resumen mensual con saldos reales. El saldo se calcula desde la apertura más ingresos menos gastos hasta hoy (America/Lima). En tarjetas, la deuda de apertura se trata como un saldo negativo; los gastos aumentan la deuda y los ingresos la reducen. El resumen separa monedas y no convierte divisas automáticamente. Se excluyen las cuentas archivadas del saldo disponible, pero sus movimientos históricos siguen incluidos en los totales del periodo. Las transferencias atómicas, presupuestos y recuperación de acceso están disponibles según la configuración y migraciones indicadas abajo.


## Cuentas compartidas

El propietario administra los accesos desde **Cuentas → Administrar acceso**. Puede invitar por correo a un copropietario (registra, edita y elimina movimientos y edita nombre/propósito de la cuenta) o a un lector (solo consulta). Los invitados aceptan o rechazan desde **Cuentas → Invitaciones recibidas** con su propio correo verificado. No se envían correos automáticos; las invitaciones caducan en 14 días. El propietario puede cambiar el rol, revocar acceso o cancelar invitaciones; el miembro puede abandonar sin borrar el historial. El propietario sigue siendo el único que puede eliminar la cuenta, modificar la apertura, cambiar el tipo de cuenta o archivarla.

Aplica la migración `supabase/migrations/20261227000100_cuentas_compartidas.sql` antes de habilitar esta funcionalidad. La aplicación conserva el funcionamiento anterior cuando las tablas nuevas todavía no existen. No se necesita una clave de servicio ni se cambian las cuentas existentes. Los permisos se comprueban con RLS y funciones de base de datos; las invitaciones no conceden acceso hasta que el destinatario verificado las acepte. Las cuentas compartidas aparecen separadas de las personales en el resumen.

La prueba `supabase/tests/cuentas_compartidas.sql` verifica aislamiento, aceptación por correo verificado, permisos de escritura, revocación, abandono y borrado en cascada. Ejecútala únicamente contra una base de datos **de pruebas** con las migraciones aplicadas, mediante psql; las filas de prueba se revierten al terminar.


### Resumen por cuenta y periodo

Desde **Resumen**, selecciona el resumen general, todas las cuentas personales, todas las compartidas o una cuenta específica. El filtro de mes permite consultar indicadores y gastos por categoría de meses anteriores; el saldo se calcula a la fecha de corte (hoy si es el mes actual, o el último día del mes histórico). Una cuenta de crédito muestra deuda o saldo a favor en vez de efectivo. Los saldos compartidos y personales, así como las diferentes monedas, se mantienen separados. No se requiere una migración adicional para estos filtros.

### Límite de tarjetas de crédito

Aplica `supabase/migrations/20261227000200_limite_credito.sql` después de la migración de cuentas compartidas. Al crear una tarjeta, registra la línea aprobada y la deuda de apertura por separado, en la moneda de la cuenta. Las tarjetas anteriores siguen funcionando sin límite hasta que su propietario lo configure en **Cuentas → Editar cuenta**. Los miembros autorizados pueden consultar la línea; solo el propietario puede modificarla.

El crédito utilizado es la deuda actual (apertura + gastos − ingresos registrados en la tarjeta), con mínimo cero. El disponible es el límite menos el utilizado, con mínimo cero. Los gastos que superan el límite se conservan y muestran un exceso; un saldo a favor se presenta por separado y no incrementa el límite. En un periodo histórico se estima el disponible con la deuda al cierre y el límite registrado hoy, no con una línea histórica. El resumen individual, las cuentas y los movimientos muestran el estado de crédito; no se suma como efectivo.


### Movimientos históricos sin impacto en el saldo

Aplica `supabase/migrations/20261227000300_movimientos_historicos.sql` tras las migraciones anteriores. Todos los movimientos existentes conservan su impacto en el saldo. Al registrar o editar un movimiento, el propietario (administrador) puede desmarcar **Afectar saldo de la cuenta** para registrar ingresos o gastos que ya están contabilizados, incluso de fechas anteriores. Los movimientos históricos se identifican en el listado y cuentan en ingresos, gastos, balance del mes y categorías del dashboard, pero no alteran el saldo actual, los saldos al cierre ni el crédito disponible. Las cifras de saldo histórico, por tanto, no reconstruyen esos movimientos ya contabilizados.

Los copropietarios pueden gestionar movimientos normales y consultar históricos, pero no crear, editar, reclasificar ni eliminar los históricos; los lectores mantienen su acceso de solo lectura. Las políticas RLS de Supabase aplican esta restricción también a peticiones directas a la API.

## Gestión financiera y reportes

Aplica `supabase/migrations/20261227000400_operaciones_planificacion.sql` después de todas las migraciones anteriores. No repitas migraciones ya aplicadas. El menú **Gestión** ofrece:

- **Operaciones:** transferencia entre dos cuentas propias activas, pago de tarjeta desde una cuenta no crediticia e intercambio de moneda con los dos importes reales. Una fila de transferencia registra ambos lados atómicamente. Las transferencias y ajustes no cuentan como ingresos o gastos; el historial muestra el lado autorizado, no los datos de la otra cuenta. La eliminación de una transferencia revierte ambos saldos. Para borrar una cuenta que tenga transferencias vinculadas primero revisa y elimina esas transferencias (afectará a la otra cuenta).
- **Categorías:** crear, cambiar nombre y archivar categorías propias de una cuenta. Los miembros pueden usarlas en sus movimientos normales y consultar las históricas; solo administra el propietario. Los movimientos con categorías archivadas se conservan.
- **Conciliación:** registro de una diferencia positiva o negativa con motivo, sin distorsionar ingresos y gastos. El propietario es responsable de verificar la diferencia con el saldo real.
- **Importación:** CSV UTF-8 de máximo 250 KB y 500 filas, con validación de todas las filas y una escritura atómica. Descarga la plantilla desde Gestión; usa fecha AAAA-MM-DD, tipo ingreso/gasto, nombre de categoría, importe positivo y afecta_saldo sí/no. Las transferencias y ajustes requieren su operación específica. Revisa duplicados antes de confirmar.
- **Planificación:** presupuestos por mes/cuenta/categoría, progreso de metas y préstamos/cuotas. Los presupuestos usan todos los gastos del mes, incluidos históricos, y muestran alertas en el dashboard. Las metas y préstamos son seguimiento manual, no crean movimientos ni forman parte del patrimonio; registra los pagos reales por separado para evitar duplicados.
- **Agenda:** recurrencias semanales y mensuales. El propietario confirma cada vencimiento; la base protege contra una confirmación duplicada y avanza la próxima fecha, respetando el día original y el fin de mes. No se crean cargos futuros/automáticos sin confirmación. Configura días de cierre y vencimiento de tarjetas; las fechas son estimaciones del calendario mensual. Avisos actuales hasta siete días antes o vencidos.
- **Reportes:** comparación mensual, patrimonio registrado, reportes anuales separados por moneda y descarga de movimientos y resumen en CSV y Excel real (.xlsx). **Imprimir / PDF** usa el diálogo de impresión de tu navegador (elige Guardar como PDF).
- **Recuperación de acceso:** enlace desde el login mediante Supabase Auth y PKCE. Configura `APP_URL`, el envío de correo de Supabase y agrega `http://localhost:3000/auth/recuperacion` y el equivalente de producción a Auth → URL Configuration → Redirect URLs. Abre el correo en el mismo navegador que solicitó el enlace. El correo alternativo del perfil no sustituye el correo verificado de acceso.

### Opcional: avisos por correo

En Gestión → Agenda se puede activar o desactivar el envío por usuario. El proceso solo envía un aviso genérico al correo verificado cuando alguna cuenta propia tenga alertas pendientes. No incluye importes ni detalles de movimientos. El cron de Vercel se programa diariamente a las 14:00 UTC (09:00 Lima). No activa el envío de correos sin configuración y consentimiento. Configura únicamente en el servidor (nunca en variables NEXT_PUBLIC_):

- `SUPABASE_SERVICE_ROLE_KEY`: clave de servicio del entorno de pruebas o producción correspondiente.
- `CRON_SECRET`: secreto aleatorio largo; Vercel autentica el cron con esta variable.
- `RESEND_API_KEY`: clave de un proyecto de Resend autorizado.
- `REMINDER_FROM_EMAIL`: remitente con dominio verificado en Resend.
- `APP_URL`: URL de ese entorno.

La función SQL reclama como máximo 100 destinatarios diarios y no duplica avisos en el mismo día. Un intento fallido se informa en la respuesta y vuelve a ser elegible el día siguiente. Si no se configura Resend, los avisos internos funcionan igualmente. En local, prueba el endpoint sin credenciales (debe devolver 401), nunca incluyas secretos reales en el repositorio.

### Pruebas locales (PowerShell)

```powershell
git switch develop
git pull origin develop
npm.cmd ci
npm.cmd run lint
npm.cmd run typecheck
npm.cmd run build
npm.cmd test
npm.cmd audit --audit-level=high
npm.cmd run dev
```

Prueba manual con una base de **prueba**:
1. Crea una cuenta PEN con S/ 1,000 y una tarjeta con límite S/ 5,000 y deuda S/ 500. Transfiere S/ 200 a la tarjeta; deben quedar S/ 800 y deuda S/ 300, sin sumar un gasto o ingreso. Crea otra cuenta USD con 0; registra una transferencia de S/ 37 a USD 10; los saldos se modifican por separado.
2. Crea categoría y presupuesto de S/ 100, registra gasto S/ 110 y comprueba la alerta. Registra ajuste de +S/ 5: solo cambia saldo. Registra un gasto histórico: afecta métricas, no saldo.
3. Crea una recurrencia vencida y confírmala; verifica que avance la fecha y no se duplique. Crea meta, préstamo y fechas de tarjeta y comprueba Agenda.
4. Descarga CSV, Excel y PDF desde Reportes. Importa la plantilla modificando los datos, confirma que no son duplicados y prueba una fila inválida.
5. Comparte una cuenta con un copropietario; comprueba que ve el lado de una transferencia, no la cuenta privada contraria, y que no puede gestionar el plan ni los ajustes.
6. Prueba recuperación de contraseña con un correo de prueba. Activa los recordatorios únicamente si configuraste un servicio de correo de pruebas.

El archivo `supabase/tests/operaciones_planificacion.sql` prueba la migración y sus permisos. Ejecútalo solo en una base aislada.

## Tarjetas de crédito avanzadas

Aplica `supabase/migrations/20261227000500_tarjetas_avanzadas.sql` una vez, después de las migraciones anteriores. La sección **Tarjetas** está disponible en el menú, en Cuentas y en el resumen individual de la tarjeta.

- **Compras en cuotas:** el propietario registra el monto completo de la compra, categoría, fecha, número de cuotas (2 a 60), primer cierre y día de cierre para las siguientes. La compra crea un único gasto y consume la línea completa inmediatamente; los vencimientos del calendario no son nuevos movimientos. Se distribuyen céntimos exactamente y se conserva el día de cierre en meses cortos. Si la operación ya está incluida en la deuda inicial, desmarca Afectar saldo para registrar solo las métricas y el calendario. Editar/eliminar una compra actualiza tanto el movimiento como el plan atómicamente; no puede modificarse la fila original por separado.
- **Estados de cuenta:** registra la fecha de cierre real, fecha de vencimiento, total facturado y pago mínimo indicado por el banco. Guardar otra vez el mismo cierre actualiza ese estado. Estos datos son una fotografía del banco y no crean movimientos ni deuda. El dashboard muestra el pendiente facturado **estimado**, descontando abonos registrados después de la fecha de cierre (no los del mismo día), hasta el corte seleccionado, limitado a la deuda registrada. Los ajustes de saldo y los movimientos históricos no se interpretan como pagos. La diferencia se muestra como consumos por facturar. Sin estado registrado no se inventa una deuda facturada. La aplicación del abono y los pagos mínimos reales pueden diferir según el banco.
- **Próximas cuotas:** calendario nominal posterior al último cierre registrado (o fecha consultada si no hay estado), no representa cuotas pagadas o una nueva deuda; anticipos y ajustes pueden modificar el importe efectivamente facturado.
- **Cargos:** registra el monto de intereses o comisiones efectivamente cobrado, sin cálculo automático de tasas. Si ya fue contabilizado, puede registrarse como histórico.
- Solo el propietario administra planes de cuotas y estados. Los miembros autorizados consultan el calendario; los copropietarios mantienen los permisos para movimientos normales.

### Prueba manual

1. Crea una tarjeta con línea S/ 5,000 y deuda inicial S/ 0. En Tarjetas registra una compra de S/ 1,200 en seis cuotas con primer cierre posterior a la compra. El disponible debe quedar S/ 3,800, el gasto del mes S/ 1,200 y el calendario debe contener seis importes de S/ 200.
2. Después del primer cierre, registra el estado de cuenta emitido por el banco de S/ 200 y mínimo S/ 50. Deuda facturada estimada S/ 200 y por facturar S/ 1,000 (si no hay otros gastos o abonos).
3. Registra el pago de S/ 200 desde una cuenta propia mediante Gestión → Transferencia o pago de tarjeta, con fecha posterior al cierre. Debe disminuir la deuda total a S/ 1,000 y el pendiente facturado a cero, sin crear otro gasto.
4. Registra una comisión de S/ 10; la deuda debe aumentar S/ 10. Revisa el historial y dashboard; editar/eliminar el plan desde Tarjetas debe ajustar el gasto y la línea una sola vez.
5. Revisa con un copropietario que la compra y el estado son consultables pero no editables. Ejecuta `supabase/tests/tarjetas_avanzadas.sql` solo en una base de pruebas aislada.

### Préstamos otorgados

Aplica `supabase/migrations/20261227000600_prestamos_otorgados.sql` después de las migraciones anteriores. En **Préstamos** registra el prestatario, la cuenta de desembolso, el capital, las fechas y el cronograma. Hay seis modalidades: sin interés, cuota fija pactada, interés simple por periodo sobre capital inicial, interés por periodo sobre saldo decreciente, pago único y cronograma personalizado. La tasa es por periodo de cuota, no anual; todos los importes se calculan en céntimos. Un desembolso real reduce la liquidez y el cobro real la aumenta en la cuenta de destino propia de la misma moneda. El capital no se considera ingreso ni gasto; solo el interés cobrado es ingreso. El capital pendiente se muestra por cuenta y se incluye en el patrimonio del informe anual.

El administrador puede registrar pagos parciales y adelantados (interés primero y capital después, por orden de cuota), elegir si afectan al saldo, modificar condiciones antes de recibir pagos, actualizar notas, reprogramar fechas, revertir el último pago y anular registros erróneos sin pagos. El interés pactado no se recalcula automáticamente al adelantar cuotas. No se genera mora ni se crean cobros automáticos. Los miembros de cuentas compartidas pueden consultar, sin modificar el préstamo ni conocer la cuenta de destino si no tienen acceso a ella. Las cuentas con préstamos vinculados no se pueden eliminar; pueden archivarse.

Prueba sugerida: registra S/ 2,000 en 4 cuotas de S/ 550, el capital por cobrar será S/ 2,000 y los intereses pactados S/ 200. Cobra S/ 550: deben quedar S/ 1,500 de capital, S/ 150 de interés pendiente y S/ 50 de ingreso. Verifica el saldo de la cuenta de origen y de destino, el modo histórico y los permisos de un copropietario. Ejecuta `supabase/tests/prestamos_otorgados.sql` en una base aislada de pruebas.

### Gráficos del resumen financiero

El dashboard incluye filtros por cuenta, moneda (PEN, USD o EUR) y periodo. Por cada grupo de cuentas y moneda muestra:

- Ingresos frente a gastos de los seis meses terminados en el periodo elegido: los registros históricos cuentan para métricas; transferencias, ajustes y capital de préstamos no son ingresos/gastos.
- Evolución del saldo disponible en los mismos seis meses, calculado al cierre (o hasta la fecha de corte). Excluye las tarjetas de crédito y los movimientos sin efecto en saldo.
- Distribución de saldos positivos por cuenta al corte. Los saldos negativos aparecen aparte y no distorsionan el gráfico circular. Se agrupan las cuentas restantes cuando hay más de ocho, con detalle desplegable.
- Capital de préstamos otorgados: recuperado, pendiente no vencido y vencido, sin contar el interés como capital.
- Proyección de cobros: capital e interés pendiente del mes del corte y los seis meses siguientes; vencidos y cuotas posteriores se muestran por separado. Los cortes históricos aplican los cobros registrados hasta esa fecha al cronograma vigente, no a una versión histórica de las fechas renegociadas.

Los gráficos usan los datos ya autorizados por Supabase y presentan valores exactos desplegables. No requieren instalar paquetes ni aplicar otra migración; los dos gráficos de préstamos utilizan la migración de préstamos otorgados existente.

### Pestañas de análisis del dashboard

El resumen conserva los filtros de cuenta, moneda y periodo al cambiar de pestaña (parámetro `vista` en la URL). General muestra indicadores, comparativo mensual, saldos, distribución de efectivo y patrimonio. Ingresos y Gastos muestran categorías/fuentes, cuentas, evolución de seis meses, cinco movimientos principales y comparación frente al periodo anterior (días equivalentes si el corte es parcial). Gastos añade calendario diario, presupuestos y coincidencias estimadas con las reglas de recurrencia. No existe vínculo histórico entre regla y movimiento: «sin coincidencia» no significa gasto variable.

Ahorro muestra balance ingresos menos gastos, tasa sobre ingresos (sin tasa cuando no hay ingresos), evolución de doce meses, metas actuales y patrimonio. Las metas son seguimiento manual, no dinero adicional. Tarjetas muestra deuda, utilización por tarjeta, gastos, categorías y vencimientos bancarios o fechas estimadas de ciclo cuando no hay estado de cuenta. Los límites son los registrados actualmente, incluso al consultar un periodo pasado. Préstamos muestra capital por cobrar, intereses cobrados por mes y acumulados, retorno simple acumulado sobre el capital original (no anualizado ni neto de costos), desglose y proyección de cobros.

Todo usa los datos ya autorizados y las migraciones existentes; los registros históricos alimentan métricas sin alterar saldos. No se agregan dependencias ni migraciones.

### Deudas pendientes (compras compartidas y devoluciones)

Aplica `supabase/migrations/20261227000700_deudas_pendientes.sql` después de la migración de préstamos otorgados. La sección **Deudas** registra obligaciones entre el titular de una cuenta y una persona identificada por nombre: por cobrar o por pagar, con fecha de origen, fecha límite opcional, motivo, notas y comprobante privado PDF/JPG/PNG de hasta 500 KB.

- Ejemplo: registra una compra compartida de S/ 120, de la cual S/ 80 corresponden a otra persona. Se descuenta S/ 120 una sola vez y sólo S/ 40 se consideran gasto personal. Puedes vincular varias deudas a esa compra hasta cubrir el importe bruto. Los abonos recibidos sólo recuperan capital; no crean un ingreso.
- Si otra persona cubre S/ 60 de tu gasto, se reconoce el gasto de S/ 60 sin salida de efectivo. El pago posterior disminuye la cuenta y el pasivo sin duplicar el gasto. Si la deuda es un adelanto de dinero, no constituye ingreso/gasto.
- Selecciona registro real, histórico (sin cambiar saldos), reconocimiento sin movimiento de dinero o vínculo a un movimiento existente compatible. Un abono también puede vincularse a una devolución/pago ya registrados; se reclasifica esa parte, sin crear otra entrada o salida.
- El administrador de la cuenta puede gestionar abonos parciales/completos en cuentas propias de la misma moneda, editar información, corregir monto y fecha antes de recibir abonos, revertir abonos o anular un registro erróneo sin abonos. La anulación conserva la compra o el movimiento original vinculado, libera su reserva y restablece su clasificación bruta; para cambiar cuenta/dirección/origen, anula y registra de nuevo. Los miembros sólo consultan deudas de cuentas autorizadas, sin ver cuentas de destino privadas ni descargar comprobantes. Las cuentas con registros vinculados no se eliminan.
- El panel agrupa por nombre de contraparte (sin distinguir mayúsculas ni espacios repetidos); si dos personas tienen el mismo nombre, utiliza una identificación distinta. Los filtros son por cuenta, moneda, persona, dirección y estado. No se compensan automáticamente las obligaciones entre personas, cuentas o monedas. Exportación CSV disponible.
- El dashboard añade la pestaña **Deudas** con saldos pendientes por persona, evolución, cobros/pagos, antigüedad y vencimientos. El patrimonio suma derechos por cobrar y resta obligaciones por pagar, sin tratarlos como efectivo. Los movimientos vinculados muestran su importe bruto y el importe que cuenta para métricas; no se reimportan como movimientos ordinarios. La corrección de un vínculo también rectifica las métricas del periodo original.

Prueba la migración en una base aislada con `supabase/tests/deudas_pendientes.sql`. Para el ejemplo de la cena con saldo inicial S/ 1,000: compra S/ 120, gasto propio S/ 40, cobranza S/ 30 deja S/ 910 de efectivo y S/ 50 por cobrar. Al recibir S/ 50 adicionales, saldo S/ 960, deuda liquidada e ingreso de devolución S/ 0.

### Notificaciones de operaciones

Todos los módulos comparten un proveedor de avisos transitorios en el layout raíz. Las operaciones exitosas e informativas duran 8 segundos y los errores/advertencias 10 segundos como máximo (incluida la animación de salida). La barra inferior indica el tiempo restante; el botón de cierre permite descartarlos antes. Se apilan hasta cuatro avisos, se descartan duplicados inmediatos y se conservan al navegar por las secciones. Dentro de un diálogo de confirmación nativo se muestran en su capa superior; en móvil se sitúan encima de la navegación inferior. Los avisos de acceso, recuperación y perfil consumen el estado de redirección una sola vez, sin reaparecer al refrescar. Los avisos financieros persistentes (vencimientos, presupuestos y migraciones pendientes) y las validaciones de campos siguen visibles donde corresponden. El mensaje de una descarga indica que se inició, no que el navegador haya terminado de guardarla. No se requieren migraciones ni dependencias adicionales.

### Formularios flotantes
Las operaciones de cuentas, movimientos, gestión, tarjetas, préstamos, deudas, acceso compartido y perfil utilizan diálogos blancos con fondo gris oscurecido, acciones verdes y confirmaciones destructivas en rojo. En móvil se abren desde la parte inferior. Los cambios no guardados requieren confirmación al cerrar; los errores mantienen abierto el formulario y los avisos conservan su duración. Los préstamos permiten revisar el cronograma en tres pasos. Las vistas previas son estimaciones; las validaciones y los permisos siguen aplicándose en el servidor. No se requiere una migración adicional.

### Calendario financiero
Aplica una vez `supabase/migrations/20261229000100_calendario_financiero.sql` en Supabase después de las migraciones anteriores. La nueva sección **Calendario** combina vista mensual, agenda, filtros de cuenta, tipo y estado, vencimientos pendientes y próximos siete días. Las cuotas de préstamos, deudas, estados/ciclos de tarjeta, recurrencias y fechas objetivo de ahorro se calculan a partir de sus registros de origen; se modifican o eliminan allí, no desde una copia. El estado de cuenta registrado tiene prioridad sobre el ciclo previsto. Los importes de tarjeta son estimaciones basadas en los registros actuales. Las recurrencias futuras son previsiones y no movimientos registrados.

Los recordatorios manuales con título, fecha, tipo, importe opcional, estado y notas se crean, editan y eliminan con formularios flotantes y avisos animados. Sin cuenta son privados; vinculados a una cuenta, los miembros autorizados pueden leerlos, pero solo el propietario puede gestionarlos. RLS aplica estos límites en Supabase y los recordatorios jamás afectan saldo ni métricas. Marcar un evento como completado no registra un pago; para ello usa su módulo de origen. No se añaden envíos automáticos de correo para recordatorios manuales. Sin la nueva migración se puede consultar la agenda automática, pero no registrar recordatorios.

### Cronograma de préstamos adaptable
El detalle de préstamos destaca el próximo importe pendiente y el vencimiento, con el progreso por número de cuotas completamente pagadas. El cronograma separa cuota, vencimiento, capital, interés, pendiente, estado y acción de edición en escritorio; en paneles estrechos se convierte en tarjetas. Se muestran inicialmente seis cuotas y se puede desplegar el resto. Las fechas se presentan en formato corto (por ejemplo, 26 ene 2027) y conservan la fecha original si se reprogramaron. La edición usa el diálogo compartido, respeta los permisos y el orden del cronograma; conserva las notificaciones y la validación de Supabase existentes. La exportación mantiene fechas ISO y todas las cuotas. Sin cambios de reglas contables ni migraciones.
