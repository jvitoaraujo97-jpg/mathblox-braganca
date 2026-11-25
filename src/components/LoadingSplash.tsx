interface ModeLoadingSplashProps {
  label?: string;
  subtitle?: string;
}

export function ModeLoadingSplash({
  label = 'Carregando Praça da Bandeira...',
  subtitle = 'Preparando gráficos 3D otimizados',
}: ModeLoadingSplashProps) {
  return (
    <div className="fixed inset-0 z-[120] flex flex-col items-center justify-center bg-gradient-to-b from-slate-950 via-sky-950 to-slate-950 px-6 text-center select-none">
      <div className="relative flex h-16 w-16 items-center justify-center">
        <div className="absolute inset-0 rounded-full border-4 border-sky-400/20" />
        <div className="h-16 w-16 animate-spin rounded-full border-4 border-transparent border-t-cyan-400 border-r-emerald-400" />
        <span className="absolute text-2xl">🏛️</span>
      </div>

      <h2 className="mt-5 font-display text-lg sm:text-xl font-black text-white tracking-tight">
        {label}
      </h2>
      <p className="mt-1 text-xs font-semibold text-sky-200/80">{subtitle}</p>

      <div className="mt-5 h-2 w-56 max-w-[78vw] overflow-hidden rounded-full bg-slate-800/90 ring-1 ring-white/10">
        <div className="h-full w-2/3 animate-pulse rounded-full bg-gradient-to-r from-cyan-400 via-emerald-400 to-amber-300" />
      </div>
    </div>
  );
}
