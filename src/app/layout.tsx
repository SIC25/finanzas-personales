import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import { ProveedorNotificaciones } from "./notificaciones/proveedor";
import { AvisosRuta } from "./notificaciones/avisos-ruta";
import "./globals.css";

export const metadata: Metadata = {
  title: "Finanzas personales",
  description: "Control de cuentas, movimientos y presupuesto personal.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="es-PE">
      <body><ProveedorNotificaciones>{children}<Suspense fallback={null}><AvisosRuta/></Suspense></ProveedorNotificaciones></body>
    </html>
  );
}

