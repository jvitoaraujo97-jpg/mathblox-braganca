import { useEffect, useRef, useState } from 'react';
import { Sparkles, X, Zap, Coins, Flame, Gift } from 'lucide-react';
import type { StudentProfile } from '../types/game';
import {
  WHEEL_PRIZES,
  type DailyWheelPrize,
  consumeWheelSpin,
  getWheelSnapshot,
  pickWeightedPrizeIndex,
  recordWheelPrizeOutcome,
  subscribeDailyWheel,
} from '../data/dailyWheel';
import { soundEngine } from '../audio/soundEngine';

interface DailyWheelModalProps {
  student: StudentProfile;
  onUpdateStudent: (updated: StudentProfile) => Promise<void> | void;
  onClose: () => void;
}

interface ConfettiPiece {
  id: number;
  x: number;
  color: string;
  delay: number;
  duration: number;
  size: number;
  rotate: number;
}

const CONFETTI_COLORS = [
  '#FACC15',
  '#38BDF8',
  '#34D399',
  '#F472B6',
  '#A78BFA',
  '#FB923C',
];

function formatCountdown(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function DailyWheelModal({
  student,
  onUpdateStudent,
  onClose,
}: DailyWheelModalProps) {
  const [snapshot, setSnapshot] = useState(() => getWheelSnapshot(student.id));
  const [rotationDeg, setRotationDeg] = useState(0);
  const [isSpinning, setIsSpinning] = useState(false);
  const [wonPrize, setWonPrize] = useState<DailyWheelPrize | null>(null);
  const [savingReward, setSavingReward] = useState(false);
  const [confetti, setConfetti] = useState<ConfettiPiece[]>([]);
  const [pointerKick, setPointerKick] = useState(false);

  const rotationRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const studentRef = useRef(student);
  studentRef.current = student;

  useEffect(() => {
    const sync = () => setSnapshot(getWheelSnapshot(student.id));
    sync();
    const unsub = subscribeDailyWheel(sync);
    const timer = window.setInterval(sync, 1000);
    return () => {
      unsub();
      window.clearInterval(timer);
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
    };
  }, [student.id]);

  const spawnConfetti = () => {
    const pieces: ConfettiPiece[] = Array.from({ length: 28 }, (_, idx) => ({
      id: Date.now() + idx,
      x: 8 + Math.random() * 84,
      color: CONFETTI_COLORS[idx % CONFETTI_COLORS.length],
      delay: Math.random() * 0.25,
      duration: 1.1 + Math.random() * 0.7,
      size: 7 + Math.random() * 7,
      rotate: Math.random() * 360,
    }));
    setConfetti(pieces);
    window.setTimeout(() => setConfetti([]), 2100);
  };

  const applyPrizeReward = async (prize: DailyWheelPrize) => {
    recordWheelPrizeOutcome(studentRef.current.id, prize);
    setSnapshot(getWheelSnapshot(studentRef.current.id));

    setSavingReward(true);
    try {
      const cur = studentRef.current;
      const updated: StudentProfile = {
        ...cur,
        coins: cur.coins + (prize.coins ?? 0),
        xp: cur.xp + (prize.xp ?? 0),
        weeklyXp: (cur.weeklyXp ?? 0) + (prize.xp ?? 0),
        auraPower: (cur.auraPower ?? 0) + (prize.aura ?? 0),
        updatedAt: new Date().toISOString(),
      };
      await onUpdateStudent(updated);
    } finally {
      setSavingReward(false);
    }
  };

  const handleSpin = () => {
    if (isSpinning || savingReward) return;
    if (snapshot.remainingSpins <= 0) {
      soundEngine.playWrong();
      return;
    }

    const ok = consumeWheelSpin(student.id);
    if (!ok) return;

    setSnapshot(getWheelSnapshot(student.id));
    setWonPrize(null);
    setIsSpinning(true);
    soundEngine.playClick();

    const sliceCount = WHEEL_PRIZES.length;
    const sliceDeg = 360 / sliceCount;
    const targetIdx = pickWeightedPrizeIndex();

    // Pointer sits at 12 o'clock (0 deg). Slice i spans [i*45, (i+1)*45] clockwise from 12 o'clock.
    // To land slice center under pointer at 0 deg: (finalDeg % 360) === (360 - (targetIdx * sliceDeg + sliceDeg / 2)) % 360
    const sliceCenterAngle = targetIdx * sliceDeg + sliceDeg / 2;
    const jitter = (Math.random() - 0.5) * (sliceDeg * 0.55);
    const desiredMod = (360 - ((sliceCenterAngle + jitter + 360) % 360)) % 360;

    const startDeg = rotationRef.current;
    const currentMod = ((startDeg % 360) + 360) % 360;
    const deltaMod = (desiredMod - currentMod + 360) % 360;
    const fullTurns = (6 + Math.floor(Math.random() * 3)) * 360;
    const totalDelta = fullTurns + deltaMod;
    const targetDeg = startDeg + totalDelta;

    const durationMs = 4300;
    const startTime = performance.now();
    let lastSliceIndexCrossed = Math.floor(startDeg / sliceDeg);

    const step = (now: number) => {
      const t = Math.min(1, (now - startTime) / durationMs);
      // Smooth quintic ease-out deceleration
      const eased = 1 - Math.pow(1 - t, 4.2);
      const currentDeg = startDeg + totalDelta * eased;

      rotationRef.current = currentDeg;
      setRotationDeg(currentDeg);

      const crossed = Math.floor(currentDeg / sliceDeg);
      if (crossed !== lastSliceIndexCrossed) {
        lastSliceIndexCrossed = crossed;
        const speedHint = 1.25 - t * 0.4;
        soundEngine.playWheelTick(speedHint);
        setPointerKick(true);
        window.setTimeout(() => setPointerKick(false), 55);
      }

      if (t < 1) {
        rafRef.current = requestAnimationFrame(step);
      } else {
        rafRef.current = null;
        rotationRef.current = targetDeg;
        setRotationDeg(targetDeg);
        setIsSpinning(false);

        const prize = WHEEL_PRIZES[targetIdx];
        setWonPrize(prize);
        soundEngine.playWheelJackpot(Boolean(prize.isJackpot));
        spawnConfetti();
        void applyPrizeReward(prize);
      }
    };

    rafRef.current = requestAnimationFrame(step);
  };

  const sliceAngle = 360 / WHEEL_PRIZES.length;
  const radius = 148;
  const cx = 160;
  const cy = 160;

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/80 p-3 backdrop-blur-md">
      <div className="relative flex max-h-[94dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-amber-400/40 bg-gradient-to-b from-slate-900 via-slate-900 to-slate-950 shadow-2xl">
        {/* Smooth Falling Confetti Overlay */}
        {confetti.length > 0 && (
          <div className="pointer-events-none absolute inset-0 z-30 overflow-hidden">
            <style>{`
              @keyframes wheelConfettiFall {
                0% { transform: translateY(-20px) rotate(0deg); opacity: 1; }
                85% { opacity: 0.95; }
                100% { transform: translateY(520px) rotate(540deg); opacity: 0; }
              }
            `}</style>
            {confetti.map((c) => (
              <span
                key={c.id}
                style={{
                  left: `${c.x}%`,
                  top: '-12px',
                  width: `${c.size}px`,
                  height: `${c.size * 0.55}px`,
                  backgroundColor: c.color,
                  animation: `wheelConfettiFall ${c.duration}s cubic-bezier(0.2, 0.65, 0.35, 1) ${c.delay}s forwards`,
                }}
                className="absolute rounded-sm"
              />
            ))}
          </div>
        )}

        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 bg-gradient-to-r from-indigo-600/30 via-purple-600/25 to-amber-500/25 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-amber-400/20 text-2xl ring-1 ring-amber-300/40">
              🎡
            </span>
            <div>
              <h2 className="font-display text-lg font-black text-white leading-tight">
                Roleta Diária da Praça
              </h2>
              <p className="text-[11px] font-semibold text-amber-200/90">
                1 giro grátis por dia + bônus a cada 5 acertos seguidos!
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              if (!isSpinning) onClose();
            }}
            disabled={isSpinning}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/15 bg-slate-800/80 text-slate-300 hover:bg-slate-700 hover:text-white disabled:opacity-40"
            aria-label="Fechar Roleta Diária"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="overflow-y-auto px-4 py-4 space-y-3.5">
          {/* Status Strip */}
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-2xl border border-white/10 bg-slate-950/70 px-2.5 py-2 text-center">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Giros Disponíveis
              </p>
              <p className="font-display text-lg font-black text-amber-300">
                {snapshot.remainingSpins}
              </p>
            </div>

            <div className="rounded-2xl border border-white/10 bg-slate-950/70 px-2.5 py-2 text-center">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Limite Hoje
              </p>
              <p className="font-display text-lg font-black text-sky-300">
                {snapshot.spinsUsed}/{snapshot.maxDailySpins}
              </p>
            </div>

            <div className="rounded-2xl border border-white/10 bg-slate-950/70 px-2.5 py-2 text-center">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Bônus 2x XP
              </p>
              <p
                className={`font-display text-sm font-black mt-0.5 ${
                  snapshot.xpBoostRemainingSec > 0 ? 'text-pink-400' : 'text-slate-500'
                }`}
              >
                {snapshot.xpBoostRemainingSec > 0
                  ? `🔥 ${formatCountdown(snapshot.xpBoostRemainingSec)}`
                  : 'Inativo'}
              </p>
            </div>
          </div>

          {/* Animated SVG Wheel */}
          <div className="relative mx-auto flex w-full max-w-[316px] items-center justify-center pt-3 pb-1">
            {/* Top Pointer Arrow */}
            <div
              className={`absolute top-0 left-1/2 z-20 -translate-x-1/2 transition-transform duration-75 ${
                pointerKick ? '-rotate-12 scale-110' : 'rotate-0 scale-100'
              }`}
            >
              <div className="h-0 w-0 border-l-[14px] border-r-[14px] border-t-[26px] border-l-transparent border-r-transparent border-t-rose-500 drop-shadow-[0_3px_6px_rgba(0,0,0,0.6)]" />
            </div>

            {/* Outer Glow Ring */}
            <div className="relative rounded-full p-2 bg-gradient-to-tr from-amber-500 via-yellow-300 to-amber-500 shadow-[0_0_40px_rgba(250,204,21,0.3)]">
              <svg
                viewBox="0 0 320 320"
                className="h-[272px] w-[272px] sm:h-[296px] sm:w-[296px] select-none"
              >
                <g
                  style={{
                    transform: `rotate(${rotationDeg}deg)`,
                    transformOrigin: `${cx}px ${cy}px`,
                  }}
                >
                  {WHEEL_PRIZES.map((prize, idx) => {
                    const startDeg = idx * sliceAngle - 90;
                    const endDeg = startDeg + sliceAngle;
                    const startRad = (startDeg * Math.PI) / 180;
                    const endRad = (endDeg * Math.PI) / 180;
                    const x1 = cx + radius * Math.cos(startRad);
                    const y1 = cy + radius * Math.sin(startRad);
                    const x2 = cx + radius * Math.cos(endRad);
                    const y2 = cy + radius * Math.sin(endRad);
                    const d = `M ${cx} ${cy} L ${x1} ${y1} A ${radius} ${radius} 0 0 1 ${x2} ${y2} Z`;
                    const midDeg = startDeg + sliceAngle / 2;

                    return (
                      <g key={prize.id}>
                        <path
                          d={d}
                          fill={prize.color}
                          stroke="#ffffff"
                          strokeWidth="2.5"
                        />
                        <g transform={`rotate(${midDeg}, ${cx}, ${cy})`}>
                          <text
                            x={cx + radius - 22}
                            y={cy - 8}
                            textAnchor="end"
                            dominantBaseline="middle"
                            fontSize="20"
                          >
                            {prize.emoji}
                          </text>
                          <text
                            x={cx + radius - 18}
                            y={cy + 11}
                            textAnchor="end"
                            dominantBaseline="middle"
                            fill={prize.textColor}
                            fontSize="11"
                            fontWeight="900"
                            style={{ fontFamily: 'system-ui, sans-serif' }}
                          >
                            {prize.shortLabel}
                          </text>
                        </g>
                      </g>
                    );
                  })}

                  {/* Perimeter Ratchet Pegs */}
                  {WHEEL_PRIZES.map((prize, idx) => {
                    const rad = ((idx * sliceAngle - 90) * Math.PI) / 180;
                    const px = cx + (radius - 4) * Math.cos(rad);
                    const py = cy + (radius - 4) * Math.sin(rad);
                    return (
                      <circle
                        key={`peg-${prize.id}`}
                        cx={px}
                        cy={py}
                        r="4.5"
                        fill="#FEF08A"
                        stroke="#78350F"
                        strokeWidth="1.5"
                      />
                    );
                  })}
                </g>

                {/* Center Cap Button */}
                <circle
                  cx={cx}
                  cy={cy}
                  r="33"
                  fill="#0F172A"
                  stroke="#FACC15"
                  strokeWidth="5"
                />
                <text
                  x={cx}
                  y={cy}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fill="#FDE047"
                  fontSize="12"
                  fontWeight="900"
                >
                  {isSpinning ? '...' : 'GIRAR'}
                </text>
              </svg>
            </div>
          </div>

          {/* Prize Celebration Banner */}
          {wonPrize && (
            <div className="rounded-2xl border border-emerald-400/50 bg-emerald-500/15 p-3 text-center shadow-lg">
              <div className="flex items-center justify-center gap-2 text-lg font-black text-emerald-300">
                <span className="text-2xl">{wonPrize.emoji}</span>
                <span>Você ganhou: {wonPrize.label}!</span>
              </div>
              <p className="mt-1 text-xs font-semibold text-emerald-100/90">
                {wonPrize.description}
              </p>
              {savingReward && (
                <p className="mt-1 text-[10px] font-bold text-amber-300">
                  Salvando prêmio no Supabase...
                </p>
              )}
            </div>
          )}

          {/* Spin Action Button */}
          <button
            type="button"
            onClick={handleSpin}
            disabled={isSpinning || savingReward || snapshot.remainingSpins <= 0}
            className={`flex w-full min-h-[50px] items-center justify-center gap-2 rounded-2xl px-5 py-3 font-display text-base font-black shadow-xl transition-all active:scale-95 ${
              snapshot.remainingSpins > 0 && !isSpinning
                ? 'bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-400 text-slate-950 hover:brightness-105'
                : 'cursor-not-allowed bg-slate-800 text-slate-400 border border-slate-700'
            }`}
          >
            <Sparkles className="h-5 w-5" />
            <span>
              {isSpinning
                ? 'Girando a Roleta...'
                : snapshot.remainingSpins > 0
                  ? `GIRAR ROLETA (${snapshot.remainingSpins} ${
                      snapshot.remainingSpins === 1 ? 'giro' : 'giros'
                    })`
                  : snapshot.bonusSpinsEarned < snapshot.maxDailySpins - 1
                    ? 'Faça 5 acertos seguidos para +1 giro!'
                    : 'Limite diário atingido (volte amanhã!)'}
            </span>
          </button>

          {/* Compact Wallet & Rules Footer */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-slate-950/60 px-3 py-2 text-[11px] font-bold text-slate-300">
            <span className="inline-flex items-center gap-1 text-amber-300">
              <Coins className="h-3.5 w-3.5" />
              {student.coins} BloxCoins
            </span>
            <span className="inline-flex items-center gap-1 text-sky-300">
              <Zap className="h-3.5 w-3.5" />
              {student.xp} XP
            </span>
            <span className="inline-flex items-center gap-1 text-cyan-300">
              <Flame className="h-3.5 w-3.5" />
              Aura {student.auraPower ?? 0}
            </span>
            <span className="inline-flex items-center gap-1 text-purple-300">
              <Gift className="h-3.5 w-3.5" />
              Bônus: {snapshot.bonusSpinsEarned}/{snapshot.maxDailySpins - 1}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
