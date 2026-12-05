export default function Home() {
  return (
    <main className="mx-auto flex min-h-screen max-w-3xl items-center px-5 py-12 sm:px-8">
      <section className="w-full rounded-3xl border border-emerald-950/10 bg-white p-7 shadow-sm sm:p-14">
        <h1 className="text-4xl font-bold tracking-tight sm:text-6xl">
          Finanzas personales
        </h1>
        <p className="mt-5 max-w-lg text-lg leading-relaxed text-slate-700">
          La aplicación está en desarrollo. La primera entrega permitirá crear
          una cuenta financiera y consultar su saldo de apertura.
        </p>
      </section>
    </main>
  );
}
