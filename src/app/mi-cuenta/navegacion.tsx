"use client";

import { ArrowLeftRight, LayoutDashboard, UserRound, Wallet, CalendarRange, CreditCard, HandCoins, ReceiptText, CalendarDays } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

const enlaces = [
  { href: "/mi-cuenta", label: "Resumen", Icono: LayoutDashboard },
  { href: "/mi-cuenta/movimientos", label: "Movimientos", Icono: ArrowLeftRight },
  { href: "/mi-cuenta/cuentas", label: "Cuentas", Icono: Wallet },
  { href: "/mi-cuenta/gestion", label: "Gestión", Icono: CalendarRange },
  { href: "/mi-cuenta/tarjetas", label: "Tarjetas", Icono: CreditCard },
  { href: "/mi-cuenta/prestamos", label: "Préstamos", Icono: HandCoins },
  { href: "/mi-cuenta/deudas", label: "Deudas", Icono: ReceiptText, CalendarDays },
  { href: "/mi-cuenta/calendario", label: "Calendario", Icono: CalendarDays },
  { href: "/mi-cuenta/perfil", label: "Perfil", Icono: UserRound },
];

export function NavegacionCuenta() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Mi cuenta"
      className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-5 gap-1 border-t border-emerald-900/15 bg-white px-2 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] text-[#112820] lg:static lg:mx-3 lg:grid-cols-1 lg:border-0 lg:bg-transparent lg:p-0 lg:text-white"
    >
      {enlaces.map(({ href, label, Icono }) => {
        const actual = pathname === href;

        return (
          <Link
            key={href}
            href={href}
            aria-current={actual ? "page" : undefined}
            className={`flex min-h-12 flex-col items-center justify-center gap-1 rounded-xl px-1 py-1 text-[0.6875rem] font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-500 lg:flex-row lg:justify-start lg:gap-3 lg:px-4 lg:text-sm ${
              actual
                ? "bg-emerald-100 text-emerald-950 lg:bg-emerald-700 lg:text-white"
                : "hover:bg-emerald-50 lg:hover:bg-white/10"
            }`}
          >
            <Icono aria-hidden="true" className="size-5 shrink-0" />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
