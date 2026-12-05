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

## Estado

Repositorio inicial. Next.js, Supabase, GitHub Actions y Vercel están pendientes de configuración.
