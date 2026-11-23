export interface DailyWheelPrize {
  id: string;
  label: string;
  shortLabel: string;
  emoji: string;
  color: string;
  textColor: string;
  weight: number;
  coins?: number;
  xp?: number;
  aura?: number;
  xpBoostMinutes?: number;
  extraSpin?: boolean;
  isJackpot?: boolean;
  description: string;
}

export const WHEEL_PRIZES: DailyWheelPrize[] = [
  {
    id: 'coins_25',
    label: '+25 BloxCoins',
    shortLabel: '+25 Coins',
    emoji: '🪙',
    color: '#0EA5E9',
    textColor: '#FFFFFF',
    weight: 22,
    coins: 25,
    description: '25 BloxCoins adicionados na hora à sua carteira!',
  },
  {
    id: 'coins_50',
    label: '+50 BloxCoins',
    shortLabel: '+50 Coins',
    emoji: '💰',
    color: '#10B981',
    textColor: '#FFFFFF',
    weight: 18,
    coins: 50,
    description: '50 BloxCoins garantidos para gastar no Vestiário!',
  },
  {
    id: 'xp_80',
    label: '+80 XP',
    shortLabel: '+80 XP',
    emoji: '⚡',
    color: '#8B5CF6',
    textColor: '#FFFFFF',
    weight: 17,
    xp: 80,
    description: '80 pontos de XP direto para o Ranking e Batalha de Colégios!',
  },
  {
    id: 'aura_20',
    label: '+20 Aura',
    shortLabel: '+20 Aura',
    emoji: '✨',
    color: '#06B6D4',
    textColor: '#0F172A',
    weight: 14,
    aura: 20,
    description: 'Sua Aura evoluiu +20 pontos na Praça da Bandeira!',
  },
  {
    id: 'coins_100',
    label: '+100 BloxCoins',
    shortLabel: '+100 Coins',
    emoji: '💎',
    color: '#F59E0B',
    textColor: '#0F172A',
    weight: 11,
    coins: 100,
    isJackpot: true,
    description: 'Prêmio Raro! +100 BloxCoins direto para sua conta!',
  },
  {
    id: 'xp_boost_10m',
    label: '2x XP (10 min)',
    shortLabel: '2x XP 10m',
    emoji: '🔥',
    color: '#EC4899',
    textColor: '#FFFFFF',
    weight: 8,
    xpBoostMinutes: 10,
    isJackpot: true,
    description: 'Dobro de XP ativo pelos próximos 10 minutos em TODOS os modos!',
  },
  {
    id: 'extra_spin',
    label: 'Giro Extra',
    shortLabel: 'Giro Extra',
    emoji: '🎡',
    color: '#6366F1',
    textColor: '#FFFFFF',
    weight: 6,
    extraSpin: true,
    description: 'Você ganhou +1 Giro Extra gratuito para rodar agora mesmo!',
  },
  {
    id: 'surprise_chest',
    label: 'Baú Surpresa (+150 Coins)',
    shortLabel: 'Baú +150',
    emoji: '🎁',
    color: '#EAB308',
    textColor: '#0F172A',
    weight: 4,
    coins: 150,
    isJackpot: true,
    description: 'JACKPOT! Baú Surpresa Bragantino com +150 BloxCoins!',
  },
];

export const MAX_DAILY_WHEEL_SPINS = 3;

export interface DailyWheelRecord {
  dateKey: string;
  spinsUsed: number; // regular spins consumed (max 3/day)
  bonusSpinsEarned: number; // from 5-streak milestones (max 2/day so total 1 free + 2 bonus = 3)
  extraFreeSpins: number; // from landing on "Giro Extra" (does not consume daily cap)
  xpBoostUntilMs: number;
  lastRewardLabel: string | null;
}

export interface DailyWheelSnapshot {
  dateKey: string;
  spinsUsed: number;
  totalEarnedToday: number; // 1 free + bonusSpinsEarned (capped at 3)
  remainingSpins: number;
  extraFreeSpins: number;
  bonusSpinsEarned: number;
  maxDailySpins: number;
  xpBoostUntilMs: number;
  xpBoostRemainingSec: number;
  lastRewardLabel: string | null;
}

const wheelListeners = new Set<() => void>();

function notifyWheelChange(): void {
  wheelListeners.forEach((cb) => cb());
}

export function subscribeDailyWheel(listener: () => void): () => void {
  wheelListeners.add(listener);
  return () => {
    wheelListeners.delete(listener);
  };
}

export function getTodayDateKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getStorageKey(studentId: string, dateKey: string): string {
  return `mathblox_daily_wheel_v1_${studentId}_${dateKey}`;
}

function getBoostKey(studentId: string): string {
  return `mathblox_xp_boost_until_${studentId}`;
}

function readRecord(studentId: string): DailyWheelRecord {
  const dateKey = getTodayDateKey();
  const fallback: DailyWheelRecord = {
    dateKey,
    spinsUsed: 0,
    bonusSpinsEarned: 0,
    extraFreeSpins: 0,
    xpBoostUntilMs: readBoostUntil(studentId),
    lastRewardLabel: null,
  };
  if (typeof window === 'undefined' || !studentId) return fallback;
  try {
    const raw = localStorage.getItem(getStorageKey(studentId, dateKey));
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<DailyWheelRecord>;
    return {
      dateKey,
      spinsUsed: Math.max(0, Number(parsed.spinsUsed ?? 0)),
      bonusSpinsEarned: Math.max(0, Math.min(MAX_DAILY_WHEEL_SPINS - 1, Number(parsed.bonusSpinsEarned ?? 0))),
      extraFreeSpins: Math.max(0, Number(parsed.extraFreeSpins ?? 0)),
      xpBoostUntilMs: Math.max(readBoostUntil(studentId), Number(parsed.xpBoostUntilMs ?? 0)),
      lastRewardLabel: typeof parsed.lastRewardLabel === 'string' ? parsed.lastRewardLabel : null,
    };
  } catch {
    return fallback;
  }
}

function writeRecord(studentId: string, record: DailyWheelRecord): void {
  if (typeof window === 'undefined' || !studentId) return;
  try {
    localStorage.setItem(getStorageKey(studentId, record.dateKey), JSON.stringify(record));
    if (record.xpBoostUntilMs > 0) {
      localStorage.setItem(getBoostKey(studentId), String(record.xpBoostUntilMs));
    }
  } catch {
    // Ignore quota errors
  }
  notifyWheelChange();
}

function readBoostUntil(studentId: string): number {
  if (typeof window === 'undefined' || !studentId) return 0;
  try {
    const val = Number(localStorage.getItem(getBoostKey(studentId)) ?? 0);
    return Number.isFinite(val) ? val : 0;
  } catch {
    return 0;
  }
}

export function getWheelSnapshot(studentId: string): DailyWheelSnapshot {
  const rec = readRecord(studentId);
  const totalEarnedToday = Math.min(MAX_DAILY_WHEEL_SPINS, 1 + rec.bonusSpinsEarned);
  const regularRemaining = Math.max(0, totalEarnedToday - rec.spinsUsed);
  const remainingSpins = regularRemaining + rec.extraFreeSpins;
  const nowMs = Date.now();
  const xpBoostRemainingSec = rec.xpBoostUntilMs > nowMs
    ? Math.ceil((rec.xpBoostUntilMs - nowMs) / 1000)
    : 0;

  return {
    dateKey: rec.dateKey,
    spinsUsed: rec.spinsUsed,
    totalEarnedToday,
    remainingSpins,
    extraFreeSpins: rec.extraFreeSpins,
    bonusSpinsEarned: rec.bonusSpinsEarned,
    maxDailySpins: MAX_DAILY_WHEEL_SPINS,
    xpBoostUntilMs: rec.xpBoostUntilMs,
    xpBoostRemainingSec,
    lastRewardLabel: rec.lastRewardLabel,
  };
}

/**
 * Unlocks +1 bonus daily wheel spin whenever a student hits a 5-answer streak
 * in any game mode, up to MAX_DAILY_WHEEL_SPINS (3 total earned spins/day).
 * Returns true if a new bonus spin was actually granted.
 */
export function grantStreakBonusSpin(studentId: string): boolean {
  if (!studentId) return false;
  const rec = readRecord(studentId);
  if (rec.bonusSpinsEarned >= MAX_DAILY_WHEEL_SPINS - 1) {
    return false;
  }
  rec.bonusSpinsEarned += 1;
  writeRecord(studentId, rec);
  return true;
}

/**
 * Consumes 1 available spin right before spinning starts.
 * Uses extraFreeSpins first if available so "Giro Extra" never burns the daily 3-spin limit.
 */
export function consumeWheelSpin(studentId: string): boolean {
  const snap = getWheelSnapshot(studentId);
  if (snap.remainingSpins <= 0) return false;
  const rec = readRecord(studentId);
  if (rec.extraFreeSpins > 0) {
    rec.extraFreeSpins -= 1;
  } else {
    rec.spinsUsed += 1;
  }
  writeRecord(studentId, rec);
  return true;
}

export function recordWheelPrizeOutcome(studentId: string, prize: DailyWheelPrize): void {
  if (!studentId) return;
  const rec = readRecord(studentId);
  rec.lastRewardLabel = prize.label;
  if (prize.extraSpin) {
    rec.extraFreeSpins += 1;
  }
  if (prize.xpBoostMinutes && prize.xpBoostMinutes > 0) {
    const baseMs = Math.max(Date.now(), rec.xpBoostUntilMs);
    rec.xpBoostUntilMs = baseMs + prize.xpBoostMinutes * 60 * 1000;
  }
  writeRecord(studentId, rec);
}

export function isXpBoostActive(studentId: string): boolean {
  if (!studentId) return false;
  return readBoostUntil(studentId) > Date.now();
}

export function pickWeightedPrizeIndex(): number {
  const totalWeight = WHEEL_PRIZES.reduce((sum, p) => sum + p.weight, 0);
  let r = Math.random() * totalWeight;
  for (let i = 0; i < WHEEL_PRIZES.length; i++) {
    r -= WHEEL_PRIZES[i].weight;
    if (r <= 0) return i;
  }
  return 0;
}
