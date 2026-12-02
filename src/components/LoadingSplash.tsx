import { BrandMark } from './ui';

interface ModeLoadingSplashProps {
  label?: string;
  subtitle?: string;
}

export function ModeLoadingSplash({
  label = 'Carregando Praça da Bandeira...',
  subtitle = 'Preparando o cenário 3D',
}: ModeLoadingSplashProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="mb-sky fixed inset-0 z-[120] flex select-none flex-col items-center justify-center px-6 text-center"
    >
      <div className="animate-bounce [animation-duration:1.1s]">
        <BrandMark size={64} />
      </div>
      <h2 className="mt-6 font-display text-2xl font-bold leading-tight text-white">{label}</h2>
      <p className="mt-1 text-sm text-slate-300">{subtitle}</p>
      <div className="mt-5 h-2 w-56 max-w-[78vw] overflow-hidden rounded-full bg-slate-800">
        <div className="mb-loading-bar h-full w-1/3 rounded-full bg-amber-300" />
      </div>
    </div>
  );
}
