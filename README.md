# Finanzas personales

Aplicación web personal en español para llevar cuentas, registrar ingresos, gastos y transferencias, y controlar el presupuesto mensual en soles (PEN). Los periodos se interpretan en la zona horaria `America/Lima`.

## Entregas del MVP

1. Autenticación, recuperación de acceso y cuentas privadas con saldo de apertura.
2. Categorías y movimientos con edición, eliminación, búsqueda y filtros.
3. Transferencias atómicas entre cuentas propias de la misma moneda.
4. Dashboard con datos reales y presupuestos mensuales por categoría.

Metas de ahorro, deudas, recurrencias y exportación quedan para entregas posteriores.

## Reglas de datos

- Guardar importes en céntimos enteros. Calcular los saldos desde el saldo de apertura y el historial.
- Mantener la fecha efectiva del movimiento separada de su fecha de registro.
- Excluir la apertura y las transferencias de los totales de ingresos y gastos.
- Conservar el historial de cuentas y categorías archivadas.
- Validar en el servidor y aplicar políticas de aislamiento por usuario en PostgreSQL.

## Flujo de trabajo previsto

- `feature/*` → PR a `develop` para integrar cambios.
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

Autenticación, cuentas, movimientos y resumen mensual con saldos reales. El saldo se calcula desde la apertura más ingresos menos gastos hasta hoy (America/Lima). En tarjetas, la deuda de apertura se trata como un saldo negativo; los gastos aumentan la deuda y los ingresos la reducen. El resumen separa monedas y no convierte divisas automáticamente. Se excluyen las cuentas archivadas del saldo disponible, pero sus movimientos históricos siguen incluidos en los totales del periodo. Las transferencias atómicas, presupuestos y recuperación de acceso siguen pendientes.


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
