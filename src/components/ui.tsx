import { useRef, useState } from 'react';

/** Marca do MathBlox: três blocos empilhados com os sinais + e ×. */
export function BrandMark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className="shrink-0">
      <rect x="2" y="17" width="13" height="13" rx="3" fill="#2bd47d" />
      <rect x="2" y="27" width="13" height="3" rx="1.5" fill="#149152" />
      <rect x="17" y="17" width="13" height="13" rx="3" fill="#9b6bff" />
      <rect x="17" y="27" width="13" height="3" rx="1.5" fill="#6a3fd1" />
      <rect x="9.5" y="2" width="13" height="13" rx="3" fill="#ffc23d" />
      <rect x="9.5" y="12" width="13" height="3" rx="1.5" fill="#c98a00" />
      <path d="M16 5.2v5.6M13.2 8h5.6" stroke="#2a1a00" strokeWidth="2.2" strokeLinecap="round" />
      <path
        d="M6.3 20.5l4.4 4.4M10.7 20.5l-4.4 4.4"
        stroke="#04281a"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path d="M21 22.7h5" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

export function BrandWordmark({ size = 'md' }: { size?: 'sm' | 'md' }) {
  return (
    <span className="flex items-center gap-2 shrink-0">
      <BrandMark size={size === 'sm' ? 26 : 30} />
      <span
        className={`font-display font-extrabold leading-none tracking-tight text-white ${
          size === 'sm' ? 'text-lg' : 'text-xl'
        }`}
      >
        Math<span className="text-amber-300">Blox</span>
      </span>
    </span>
  );
}

/** Avatar quadrado com a inicial do aluno. */
export function InitialAvatar({
  name,
  color,
  label,
  size = 'md',
}: {
  name: string;
  color: string;
  label?: string;
  size?: 'sm' | 'md' | 'lg';
}) {
  const dims =
    size === 'lg'
      ? 'h-14 w-14 text-2xl rounded-2xl'
      : size === 'sm'
        ? 'h-9 w-9 text-base rounded-xl'
        : 'h-11 w-11 text-lg rounded-xl';
  return (
    <span
      className={`flex shrink-0 items-center justify-center font-display font-extrabold text-white ${dims}`}
      style={{
        backgroundColor: color,
        boxShadow: 'inset 0 -4px 0 rgba(0,0,0,0.22)',
      }}
      aria-hidden="true"
    >
      {label ?? (name.trim().charAt(0) || '?').toUpperCase()}
    </span>
  );
}

/**
 * Campo de PIN com 4 caixas visuais. Usa um único <input> real por baixo,
 * então o teclado numérico do celular, colar e autocompletar continuam funcionando.
 */
export function PinBoxes({
  id,
  name,
  value,
  onChange,
  disabled,
  autoFocus,
  invalid,
  label,
}: {
  id: string;
  name: string;
  value: string;
  onChange: (next: string) => void;
  disabled?: boolean;
  autoFocus?: boolean;
  invalid?: boolean;
  label: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [focused, setFocused] = useState(false);
  const digits = value.split('');
  return (
    <div
      className={`relative ${disabled ? 'opacity-50' : ''}`}
      onClick={() => inputRef.current?.focus()}
    >
      <input
        ref={inputRef}
        id={id}
        name={name}
        type="password"
        inputMode="numeric"
        pattern="[0-9]*"
        maxLength={4}
        autoComplete="new-password"
        aria-label={label}
        disabled={disabled}
        autoFocus={autoFocus}
        value={value}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 4))}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
      />
      <div className="grid grid-cols-4 gap-2.5" aria-hidden="true">
        {[0, 1, 2, 3].map((i) => {
          const filled = i < digits.length;
          const isCaret = focused && i === Math.min(digits.length, 3) && !disabled;
          return (
            <div
              key={i}
              className={`flex h-14 items-center justify-center rounded-2xl border-2 bg-slate-950 transition-colors ${
                invalid
                  ? 'border-rose-400/80'
                  : isCaret
                    ? 'border-amber-300'
                    : filled
                      ? 'border-slate-600'
                      : 'border-slate-800'
              }`}
            >
              {filled ? (
                <span className="h-3.5 w-3.5 rounded-full bg-white" />
              ) : (
                <span className="h-1.5 w-1.5 rounded-full bg-slate-700" />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
