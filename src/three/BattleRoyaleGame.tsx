import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  ArrowLeft,
  Bot,
  Check,
  CheckCircle2,
  Coins,
  Copy,
  Crosshair,
  Crown,
  Globe,
  KeyRound,
  PackageOpen,
  Play,
  RotateCcw,
  Sparkles,
  Timer,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { soundEngine } from '../audio/soundEngine';
import { MobileControls, type MobileInputState } from '../components/MobileControls';
import { isXpBoostActive } from '../data/dailyWheel';
import { recordAnsweredQuestion } from '../data/questionEngine';
import { animateAvatarRig, createAvatarRig, type AvatarRig } from '../game/avatarBuilder';
import {
  fillPlayersWithBots,
  generateBragancaBots,
  isBotPlayer,
} from '../services/botSimulator';
import { generatePrivateRoomCode, resolveMatchHostId } from '../services/multiplayerService';
import { logQuestionAttempt } from '../services/researchTelemetry';
import { getSupabaseClient } from '../services/storageService';
import type {
  MathQuestion,
  MultiplayerPlayerInfo,
  StudentProfile,
  TowerDifficulty,
} from '../types/game';
import {
  createPbrRenderer,
  disposeSceneResources,
  getGraphicsQuality,
  ParticlePool,
  setupTropicalEnvironment,
} from './graphicsEngine';
import { getJerseyConfig } from './jerseyBuilder';

interface BattleRoyaleGameProps {
  student: StudentProfile;
  worldId: number;
  difficulty: TowerDifficulty;
  muted: boolean;
  onToggleMute: () => void;
  onProgressEvent: (delta: {
    xpGain: number;
    coinsGain: number;
    answeredDelta: number;
    correctDelta: number;
    streak: number;
  }) => void;
  onExit: () => void;
}

const MAX_PLAYERS = 10;
const ARENA_RADIUS = 46;
const SAFE_ZONE_INITIAL_RADIUS = 44;
const SAFE_ZONE_MIN_RADIUS = 7.5;
const SAFE_ZONE_SHRINK_INTERVAL_SEC = 25;
const SUPER_SHOT_DURATION_SEC = 12;
const RECHARGE_COOLDOWN_SEC = 10;

type WeaponId = 'blaster' | 'dispersor' | 'laser' | 'plasma';

interface WeaponSpec {
  id: WeaponId;
  keyNum: number;
  shortName: string;
  fullName: string;
  accentHex: number;
  cssBadge: string;
  cooldown: number;
  baseDamage: number;
  speed: number;
}

const WEAPON_CATALOG: WeaponSpec[] = [
  {
    id: 'blaster',
    keyNum: 1,
    shortName: 'Blaster',
    fullName: 'Blaster Rápido',
    accentHex: 0x38bdf8,
    cssBadge: 'border-sky-400 bg-sky-500/25 text-sky-200',
    cooldown: 0.27,
    baseDamage: 18,
    speed: 42,
  },
  {
    id: 'dispersor',
    keyNum: 2,
    shortName: 'Dispersor',
    fullName: 'Dispersor Caeté',
    accentHex: 0xf97316,
    cssBadge: 'border-orange-400 bg-orange-500/25 text-orange-200',
    cooldown: 0.48,
    baseDamage: 14,
    speed: 36,
  },
  {
    id: 'laser',
    keyNum: 3,
    shortName: 'Laser',
    fullName: 'Sniper Laser',
    accentHex: 0xec4899,
    cssBadge: 'border-pink-400 bg-pink-500/25 text-pink-200',
    cooldown: 0.72,
    baseDamage: 42,
    speed: 120,
  },
  {
    id: 'plasma',
    keyNum: 4,
    shortName: 'Plasma',
    fullName: 'Canhão de Plasma',
    accentHex: 0xa855f7,
    cssBadge: 'border-violet-400 bg-violet-500/25 text-violet-200',
    cooldown: 0.82,
    baseDamage: 30,
    speed: 28,
  },
];

const COMBAT_LEVEL_THRESHOLDS = [0, 60, 140, 240, 360]; // Lv 1..5
const COMBAT_LEVEL_MAX_HP = [100, 125, 150, 175, 200];

function getCombatLevelForXp(xp: number): number {
  let lv = 1;
  for (let i = 1; i < COMBAT_LEVEL_THRESHOLDS.length; i++) {
    if (xp >= COMBAT_LEVEL_THRESHOLDS[i]) lv = i + 1;
  }
  return Math.min(5, lv);
}

/** Ultra-fast 2–4s mental logic & math challenges calibrated by grade for active Battle Royale combat */
function generateFastCombatQuestion(worldId: number): MathQuestion {
  const grade = Math.max(1, Math.min(9, worldId === 10 ? 3 : worldId));
  const pickRand = <T,>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];
  const makeId = (tag: string) => `br-fast-${grade}-${tag}-${Date.now()}-${Math.floor(Math.random() * 9999)}`;
  const makeOptions = (
    correct: number,
    deltas: number[]
  ): { options: [string, string, string]; correctIndex: 0 | 1 | 2 } => {
    const vals = new Set<number>([correct]);
    for (const d of deltas) {
      if (vals.size >= 3) break;
      const cand = correct + d;
      if (cand > 0 && !vals.has(cand)) vals.add(cand);
    }
    let fallback = 1;
    while (vals.size < 3) {
      if (!vals.has(correct + fallback)) vals.add(correct + fallback);
      fallback += 1;
    }
    const list = Array.from(vals).sort(() => Math.random() - 0.5);
    const idx = list.indexOf(correct);
    return {
      options: [String(list[0]), String(list[1]), String(list[2])],
      correctIndex: (idx === 1 ? 1 : idx === 2 ? 2 : 0) as 0 | 1 | 2,
    };
  };

  // 1º–3º Ano: Dobro/Metade, soma/subtração direta, tabuada básica (2–4s!)
  if (grade <= 3) {
    const kind = Math.floor(Math.random() * 4);
    if (kind === 0) {
      const n = pickRand([4, 5, 6, 7, 8, 9, 10]);
      const ans = n * 2;
      const { options, correctIndex } = makeOptions(ans, [2, -2, 3]);
      return {
        id: makeId('dobro'),
        worldId,
        stageIndex: 1,
        prompt: `⚡ Dobro de ${n}?`,
        options,
        correctIndex,
        explanation: `O dobro de ${n} é ${n} + ${n} = ${ans}.`,
        topic: 'Dobro e Metade',
      };
    }
    if (kind === 1) {
      const n = pickRand([8, 10, 12, 14, 16, 18, 20]);
      const ans = n / 2;
      const { options, correctIndex } = makeOptions(ans, [2, -1, 3]);
      return {
        id: makeId('metade'),
        worldId,
        stageIndex: 1,
        prompt: `⚡ Metade de ${n}?`,
        options,
        correctIndex,
        explanation: `A metade de ${n} é ${ans}.`,
        topic: 'Dobro e Metade',
      };
    }
    if (kind === 2) {
      const a = pickRand([6, 7, 8, 9, 11, 12]);
      const b = pickRand([4, 5, 6, 7, 8]);
      const ans = a + b;
      const { options, correctIndex } = makeOptions(ans, [1, -2, 3]);
      return {
        id: makeId('soma'),
        worldId,
        stageIndex: 1,
        prompt: `⚡ Quanto é ${a} + ${b}?`,
        options,
        correctIndex,
        explanation: `${a} + ${b} = ${ans}.`,
        topic: 'Adição Rápida',
      };
    }
    const a = pickRand([2, 3, 4, 5]);
    const b = pickRand([3, 4, 5, 6]);
    const ans = a * b;
    const { options, correctIndex } = makeOptions(ans, [a, -b, 2]);
    return {
      id: makeId('tab'),
      worldId,
      stageIndex: 1,
      prompt: `⚡ Tabuada relâmpago: ${a} × ${b}?`,
      options,
      correctIndex,
      explanation: `${a} × ${b} = ${ans}.`,
      topic: 'Tabuada',
    };
  }

  // 4º–9º Ano: Tabuada direta, sequência lógica curta, comparação mental rápida, porcentagem direta
  const kind = Math.floor(Math.random() * 4);
  if (kind === 0) {
    const a = pickRand([6, 7, 8, 9]);
    const b = pickRand([6, 7, 8, 9]);
    const ans = a * b;
    const { options, correctIndex } = makeOptions(ans, [a, -b, 4]);
    return {
      id: makeId('mult'),
      worldId,
      stageIndex: 1,
      prompt: `⚡ Tabuada rápida: ${a} × ${b}?`,
      options,
      correctIndex,
      explanation: `${a} × ${b} = ${ans}.`,
      topic: 'Multiplicação',
    };
  }
  if (kind === 1) {
    const seqs: [string, number, number[]][] = [
      ['5, 10, 15, ?', 20, [25, 18]],
      ['4, 8, 12, ?', 16, [18, 14]],
      ['6, 12, 18, ?', 24, [22, 26]],
      ['3, 6, 12, ?', 24, [18, 21]],
      ['9, 18, 27, ?', 36, [34, 45]],
      ['7, 14, 21, ?', 28, [26, 35]],
    ];
    const [promptSeq, ans, wrong] = pickRand(seqs);
    const list = [ans, ...wrong].sort(() => Math.random() - 0.5);
    const seqIdx = list.indexOf(ans);
    return {
      id: makeId('seq'),
      worldId,
      stageIndex: 1,
      prompt: `⚡ Complete a sequência: ${promptSeq}`,
      options: [String(list[0]), String(list[1]), String(list[2])],
      correctIndex: (seqIdx === 1 ? 1 : seqIdx === 2 ? 2 : 0) as 0 | 1 | 2,
      explanation: `O próximo termo da sequência é ${ans}.`,
      topic: 'Raciocínio Lógico',
    };
  }
  if (kind === 2) {
    const pairs: [string, string, string, 0 | 1 | 2][] = [
      ['6 × 7', '5 × 8', 'São iguais', 0],
      ['7 × 6', '8 × 5', 'São iguais', 0],
      ['9 × 4', '6 × 7', 'São iguais', 1],
      ['8 × 6', '7 × 7', 'São iguais', 1],
      ['9 × 6', '7 × 8', 'São iguais', 1],
      ['8 × 8', '9 × 7', 'São iguais', 0],
    ];
    const [leftExpr, rightExpr, eqOpt, correctIdx] = pickRand(pairs);
    return {
      id: makeId('cmp'),
      worldId,
      stageIndex: 1,
      prompt: `⚡ Qual é maior: ${leftExpr} ou ${rightExpr}?`,
      options: [leftExpr, rightExpr, eqOpt],
      correctIndex: correctIdx,
      explanation: `Comparando os produtos, a maior expressão é ${correctIdx === 0 ? leftExpr : rightExpr}.`,
      topic: 'Comparação Rápida',
    };
  }
  const pctList: [string, number, number[]][] = [
    ['50% de 60?', 30, [20, 40]],
    ['50% de 80?', 40, [30, 50]],
    ['25% de 40?', 10, [15, 20]],
    ['25% de 80?', 20, [25, 16]],
    ['10% de 90?', 9, [10, 18]],
    ['10% de 120?', 12, [10, 24]],
  ];
  const [pctPrompt, ans, wrong] = pickRand(pctList);
  const list = [ans, ...wrong].sort(() => Math.random() - 0.5);
  const pctIdx = list.indexOf(ans);
  return {
    id: makeId('pct'),
    worldId,
    stageIndex: 1,
    prompt: `⚡ Porcentagem relâmpago: ${pctPrompt}`,
    options: [String(list[0]), String(list[1]), String(list[2])],
    correctIndex: (pctIdx === 1 ? 1 : pctIdx === 2 ? 2 : 0) as 0 | 1 | 2,
    explanation: `O resultado direto é ${ans}.`,
    topic: 'Porcentagem',
  };
}

interface CoverCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  height: number;
}

interface LootCrate {
  id: string;
  x: number;
  z: number;
  opened: boolean;
  respawnTimer: number;
  group: THREE.Group;
  beacon: THREE.Mesh;
}

interface PaintballBolt {
  mesh: THREE.Mesh;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  ownerId: string;
  damage: number;
  life: number;
  colorHex: number;
  splashRadius?: number;
}

interface LaserBeamFx {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
}

interface RivalAgent {
  id: string;
  name: string;
  school: string;
  isBot: boolean;
  rig: AvatarRig;
  hpBarFill: THREE.Mesh;
  shieldBarFill: THREE.Mesh;
  hpBarGroup: THREE.Group;
  x: number;
  y: number;
  z: number;
  vy: number;
  rotY: number;
  hp: number;
  maxHp: number;
  shield: number;
  level: number;
  alive: boolean;
  targetX: number;
  targetZ: number;
  decisionTimer: number;
  fireCooldown: number;
  hitFlashTimer: number;
  colorHex: number;
}

interface BrBroadcastState {
  id: string;
  name: string;
  x: number;
  y: number;
  z: number;
  rotY: number;
  hp: number;
  shield: number;
  alive: boolean;
  updatedAt: number;
}

function createEnergyBlasterMesh(accentHex = 0x38bdf8): { group: THREE.Group; coreMat: THREE.MeshStandardMaterial } {
  const gun = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(0.18, 0.22, 0.72),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.3, metalness: 0.65 })
  );
  body.position.set(0, 0, -0.18);
  const coreMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    emissive: accentHex,
    emissiveIntensity: 0.85,
    roughness: 0.2,
  });
  const core = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.1, 0.44), coreMat);
  core.position.set(0, 0.04, -0.2);
  const nozzle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.1, 0.22, 10),
    new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.5,
      roughness: 0.25,
    })
  );
  nozzle.rotation.x = Math.PI / 2;
  nozzle.position.set(0, 0.02, -0.56);
  gun.add(body, core, nozzle);
  gun.position.set(0.46, 0.96, -0.16);
  return { group: gun, coreMat };
}

function createFloatingNameAndHpBar(name: string, level: number, accentHex: string): {
  group: THREE.Group;
  hpFill: THREE.Mesh;
  shieldFill: THREE.Mesh;
} {
  const group = new THREE.Group();
  group.position.set(0, 2.48, 0);

  // Name + Level canvas sprite (e.g. "Lucas · Nv.2")
  const canvas = document.createElement('canvas');
  canvas.width = 288;
  canvas.height = 60;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    ctx.beginPath();
    ctx.roundRect(6, 6, 276, 48, 14);
    ctx.fill();
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = '#facc15';
    ctx.font = '900 20px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(`Nv.${level}`, 18, 30);

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 21px system-ui, sans-serif';
    ctx.fillText(name.slice(0, 14), 76, 30);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false })
  );
  sprite.scale.set(2.45, 0.52, 1);
  sprite.position.set(0, 0.42, 0);
  group.add(sprite);

  // Shield Bar (cyan, right above HP bar)
  const shieldBg = new THREE.Mesh(
    new THREE.PlaneGeometry(1.36, 0.11),
    new THREE.MeshBasicMaterial({ color: 0x0f172a, side: THREE.DoubleSide })
  );
  shieldBg.position.set(0, 0.11, 0);
  const shieldFill = new THREE.Mesh(
    new THREE.PlaneGeometry(1.3, 0.075),
    new THREE.MeshBasicMaterial({ color: 0x22d3ee, side: THREE.DoubleSide })
  );
  shieldFill.position.set(0, 0.11, 0.01);

  // HP Bar (green / amber / red)
  const bg = new THREE.Mesh(
    new THREE.PlaneGeometry(1.36, 0.16),
    new THREE.MeshBasicMaterial({ color: 0x0f172a, side: THREE.DoubleSide })
  );
  bg.position.set(0, -0.04, 0);
  const hpFill = new THREE.Mesh(
    new THREE.PlaneGeometry(1.3, 0.11),
    new THREE.MeshBasicMaterial({ color: 0x22c55e, side: THREE.DoubleSide })
  );
  hpFill.position.set(0, -0.04, 0.01);
  group.add(shieldBg, shieldFill, bg, hpFill);

  return { group, hpFill, shieldFill };
}

function clampAngleDiff(target: number, current: number): number {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

export function BattleRoyaleGame({
  student,
  worldId,
  difficulty,
  muted,
  onToggleMute,
  onProgressEvent,
  onExit,
}: BattleRoyaleGameProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const mobileInputRef = useRef<MobileInputState>({
    moveX: 0,
    moveY: 0,
    jumpPressed: false,
    cameraYawDelta: 0,
  });

  // Pre-match Lobby State (Manual Host Start + Guest Ready + Synchronized 3-2-1-VAI!)
  const [screen, setScreen] = useState<'setup' | 'lobby' | 'playing' | 'finished'>('setup');
  const [roomCodeInput, setRoomCodeInput] = useState('');
  const [activeRoom, setActiveRoom] = useState<{
    code: string;
    isPublic: boolean;
    isCreator: boolean;
    seed: number;
  } | null>(null);
  const [lobbyHumans, setLobbyHumans] = useState<MultiplayerPlayerInfo[]>([]);
  const [fillWithBots, setFillWithBots] = useState(true);
  const [myReady, setMyReady] = useState(false);
  const [syncTargetMs, setSyncTargetMs] = useState<number | null>(null);
  const [syncDisplay, setSyncDisplay] = useState<'3' | '2' | '1' | 'VAI!' | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [matchRoster, setMatchRoster] = useState<MultiplayerPlayerInfo[]>([]);
  const [restartTick, setRestartTick] = useState(0);
  const lobbyBridgeRef = useRef<{
    setReady: (ready: boolean) => void;
    triggerSyncStart: (roster: MultiplayerPlayerInfo[]) => void;
  } | null>(null);
  const lastSyncBeepRef = useRef<string | null>(null);

  // Live Match HUD State (HP, MaxHP, Shield, Combat Level 1-5, Weapons 1-4)
  const [hud, setHud] = useState({
    hp: 100,
    maxHp: 100,
    shield: 0,
    level: 1,
    combatXp: 0,
    nextLevelXp: COMBAT_LEVEL_THRESHOLDS[1],
    activeWeapon: 'blaster' as WeaponId,
    unlockedWeapons: ['blaster'] as WeaponId[],
    aliveCount: MAX_PLAYERS,
    eliminations: 0,
    safeZoneSec: SAFE_ZONE_SHRINK_INTERVAL_SEC,
    safeZoneRadius: SAFE_ZONE_INITIAL_RADIUS,
    outsideStorm: false,
    superShotSec: 0,
    rechargeCooldownSec: 0,
    lockedTargetName: null as string | null,
    nearbyCrateId: null as string | null,
    ammo: 16,
  });
  const [levelUpBanner, setLevelUpBanner] = useState<number | null>(null);
  const [toast, setToast] = useState<{ text: string; tone: 'good' | 'bad' | 'info' } | null>(null);
  const [activeQuestion, setActiveQuestion] = useState<{
    question: MathQuestion;
    source: 'crate' | 'recharge';
    crateId?: string;
  } | null>(null);
  const [summary, setSummary] = useState({
    placement: MAX_PLAYERS,
    eliminations: 0,
    questionsRight: 0,
    xp: 0,
    coins: 0,
  });

  const lobbyHumansRef = useRef<MultiplayerPlayerInfo[]>([]);
  lobbyHumansRef.current = lobbyHumans;
  const studentRef = useRef(student);
  studentRef.current = student;
  const progressCbRef = useRef(onProgressEvent);
  progressCbRef.current = onProgressEvent;

  // Refs bridging React HUD actions -> Three.js tick loop
  const shootActionRef = useRef(false);
  const weaponSelectRequestRef = useRef<WeaponId | null>(null);
  const questionOpenRef = useRef(false);
  questionOpenRef.current = Boolean(activeQuestion);
  const grantPowerRewardRef = useRef<{
    type: 'super' | 'reload';
    source: 'crate' | 'recharge';
    crateId?: string;
  } | null>(null);
  const questionStartMsRef = useRef(0);
  const questionsRightCountRef = useRef(0);

  const rewardMult =
    difficulty === 'gold' ? 1.5 : difficulty === 'silver' ? 1.25 : 1.0;

  const localPlayerInfo = useMemo<MultiplayerPlayerInfo>(
    () => ({
      id: student.id,
      name: student.name,
      grade: student.grade,
      worldId: student.worldId,
      school: student.school,
      avatarColor: student.avatarColor,
      equippedHat: student.equippedHat || null,
      equippedJersey: student.equippedJersey || null,
      equippedBack: student.equippedBack || null,
      equippedAura: student.equippedAura || null,
      ready: true,
      joinedAt: Date.now(),
    }),
    [student]
  );

  const showToast = (text: string, tone: 'good' | 'bad' | 'info' = 'info') => {
    setToast({ text, tone });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 2600);
  };

  // ===========================================================================
  // PRE-MATCH REALTIME LOBBY (NO AUTO-START! HOST MANUAL START + SYNC 3-2-1-VAI)
  // ===========================================================================
  useEffect(() => {
    if (screen !== 'lobby' || !activeRoom) return;

    const initialLocal: MultiplayerPlayerInfo = {
      ...localPlayerInfo,
      isHost: activeRoom.isCreator,
      ready: activeRoom.isCreator,
      joinedAt: Date.now(),
    };
    let currentLocal = initialLocal;
    setFillWithBots(true);
    setMyReady(activeRoom.isCreator);
    setSyncTargetMs(null);
    setSyncDisplay(null);
    lastSyncBeepRef.current = null;

    const humansMap = new Map<string, MultiplayerPlayerInfo>([[currentLocal.id, currentLocal]]);
    const emitHumans = () => {
      const sorted = Array.from(humansMap.values())
        .sort((a, b) => a.joinedAt - b.joinedAt)
        .slice(0, MAX_PLAYERS);
      setLobbyHumans(sorted);
    };
    emitHumans();

    const channelName = `mathblox_br_lobby_${activeRoom.code}`;
    const supabase = getSupabaseClient();
    const ch = supabase
      ? supabase.channel(channelName, {
          config: { presence: { key: currentLocal.id }, broadcast: { self: false } },
        })
      : null;

    let bc: BroadcastChannel | null = null;
    let started = false;
    let countdownTimer: number | null = null;

    const launchMatch = (roster: MultiplayerPlayerInfo[]) => {
      if (started) return;
      started = true;
      setSyncTargetMs(null);
      setSyncDisplay(null);
      soundEngine.playTurboBoost();
      setMatchRoster(roster);
      questionsRightCountRef.current = 0;
      setScreen('playing');
    };

    const scheduleSynchronizedLaunch = (startAtMs: number, roster: MultiplayerPlayerInfo[]) => {
      if (started || countdownTimer !== null) return;
      setSyncTargetMs(startAtMs);
      const waitMs = Math.max(0, Math.min(3500, startAtMs - Date.now()));
      countdownTimer = window.setTimeout(() => {
        countdownTimer = null;
        launchMatch(roster);
      }, waitMs);
    };

    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      bc = new BroadcastChannel(channelName);
      bc.onmessage = (ev) => {
        const msg = ev.data as {
          type?: string;
          player?: MultiplayerPlayerInfo;
          id?: string;
          startAtMs?: number;
          roster?: MultiplayerPlayerInfo[];
        };
        if (!msg) return;
        if ((msg.type === 'br:join' || msg.type === 'br:ready') && msg.player) {
          humansMap.set(msg.player.id, msg.player);
          emitHumans();
          if (msg.type === 'br:join' && msg.player.id !== currentLocal.id) {
            bc?.postMessage({ type: 'br:ack', player: currentLocal });
          }
        } else if (msg.type === 'br:ack' && msg.player) {
          humansMap.set(msg.player.id, msg.player);
          emitHumans();
        } else if (msg.type === 'br:leave' && msg.id) {
          humansMap.delete(msg.id);
          emitHumans();
        } else if (msg.type === 'br:countdown' && msg.startAtMs && msg.roster) {
          scheduleSynchronizedLaunch(msg.startAtMs, msg.roster);
        }
      };
      bc.postMessage({ type: 'br:join', player: currentLocal });
    }

    if (ch) {
      ch.on('presence', { event: 'sync' }, () => {
        const state = ch.presenceState<MultiplayerPlayerInfo>();
        humansMap.clear();
        humansMap.set(currentLocal.id, currentLocal);
        Object.values(state).forEach((entries) => {
          entries.forEach((p) => {
            if (p && p.id && p.id !== currentLocal.id) {
              humansMap.set(p.id, p);
            }
          });
        });
        emitHumans();
      })
        .on('broadcast', { event: 'br_countdown' }, ({ payload }) => {
          const p = payload as { startAtMs?: number; roster?: MultiplayerPlayerInfo[] };
          if (p?.startAtMs && p?.roster && p.roster.length >= 1) {
            scheduleSynchronizedLaunch(p.startAtMs, p.roster);
          }
        })
        .on('broadcast', { event: 'br_start' }, ({ payload }) => {
          const p = payload as { roster?: MultiplayerPlayerInfo[] };
          if (p?.roster && p.roster.length >= 1) {
            launchMatch(p.roster);
          }
        })
        .subscribe(async (status) => {
          if (status === 'SUBSCRIBED') {
            await ch.track(currentLocal);
          }
        });
    }

    lobbyBridgeRef.current = {
      setReady: (ready: boolean) => {
        currentLocal = { ...currentLocal, ready };
        humansMap.set(currentLocal.id, currentLocal);
        emitHumans();
        try {
          bc?.postMessage({ type: 'br:ready', player: currentLocal });
        } catch {
          // Ignore
        }
        if (ch) {
          void ch.track(currentLocal).catch(() => {});
        }
      },
      triggerSyncStart: (roster: MultiplayerPlayerInfo[]) => {
        const startAtMs = Date.now() + 3000;
        try {
          bc?.postMessage({ type: 'br:countdown', startAtMs, roster });
        } catch {
          // Ignore
        }
        if (ch) {
          void ch
            .send({
              type: 'broadcast',
              event: 'br_countdown',
              payload: { startAtMs, roster },
            })
            .catch(() => {});
        }
        scheduleSynchronizedLaunch(startAtMs, roster);
      },
    };

    return () => {
      lobbyBridgeRef.current = null;
      if (countdownTimer !== null) {
        window.clearTimeout(countdownTimer);
      }
      if (bc) {
        try {
          bc.postMessage({ type: 'br:leave', id: currentLocal.id });
        } catch {
          // Ignore
        }
        bc.close();
      }
      if (ch && supabase) {
        void ch.untrack().catch(() => {});
        void supabase.removeChannel(ch);
      }
    };
  }, [screen, activeRoom, localPlayerInfo]);

  // Synchronized 3-2-1-VAI countdown visual tick for Battle Royale lobby
  useEffect(() => {
    if (!syncTargetMs) {
      setSyncDisplay(null);
      lastSyncBeepRef.current = null;
      return;
    }
    const tickLabel = () => {
      const rem = syncTargetMs - Date.now();
      let label: '3' | '2' | '1' | 'VAI!';
      if (rem > 2000) label = '3';
      else if (rem > 1000) label = '2';
      else if (rem > 220) label = '1';
      else label = 'VAI!';
      setSyncDisplay(label);
      if (lastSyncBeepRef.current !== label) {
        lastSyncBeepRef.current = label;
        if (label === 'VAI!') soundEngine.playTurboBoost();
        else soundEngine.playGateProximity();
      }
    };
    tickLabel();
    const iv = window.setInterval(tickLabel, 90);
    return () => window.clearInterval(iv);
  }, [syncTargetMs]);

  const handleHostStartLobby = () => {
    if (!activeRoom || syncTargetMs !== null) return;
    const baseHumans = lobbyHumans.length > 0 ? lobbyHumans : [localPlayerInfo];
    const roster = fillWithBots
      ? fillPlayersWithBots(baseHumans, MAX_PLAYERS, worldId, activeRoom.seed)
      : baseHumans;
    if (roster.length < 2) return;
    lobbyBridgeRef.current?.triggerSyncStart(roster);
  };

  // ===========================================================================
  // ULTRA-FAST 2-4s LOGIC QUESTION FOR LOOT CRATE OR TURBO SHIELD RECHARGE
  // ===========================================================================
  const openMathBoostQuestion = (source: 'crate' | 'recharge', crateId?: string) => {
    if (activeQuestion) return;
    if (source === 'recharge' && hud.rechargeCooldownSec > 0) return;

    const q = generateFastCombatQuestion(worldId);
    questionStartMsRef.current = performance.now();
    setActiveQuestion({ question: q, source, crateId });
    soundEngine.playClick();
  };

  const handleAnswerMathBoost = (optionIdx: number) => {
    if (!activeQuestion) return;
    const { question, source, crateId } = activeQuestion;
    const isCorrect = optionIdx === question.correctIndex;
    const responseMs = Math.max(250, Math.round(performance.now() - questionStartMsRef.current));

    recordAnsweredQuestion(studentRef.current.id, question.prompt);
    void logQuestionAttempt({
      studentId: studentRef.current.id,
      school: studentRef.current.school,
      grade: studentRef.current.grade,
      worldId,
      gameMode: 'battle_royale',
      bnccTopic: question.topic,
      isCorrect,
      responseTimeMs: responseMs,
    });

    setActiveQuestion(null);

    if (isCorrect) {
      questionsRightCountRef.current += 1;
      const xpMult = isXpBoostActive(studentRef.current.id) ? 2 : 1;
      const xpGain = Math.round(28 * rewardMult * xpMult);
      const coinsGain = Math.round(14 * rewardMult);
      progressCbRef.current({
        xpGain,
        coinsGain,
        answeredDelta: 1,
        correctDelta: 1,
        streak: questionsRightCountRef.current,
      });
      grantPowerRewardRef.current = { type: 'super', source, crateId };
      soundEngine.playTurboBoost();
      showToast(
        source === 'crate'
          ? `📦 Caixa Aberta! +50 Escudo + Arma/XP de Combate! (+${xpGain} XP)`
          : `🛡️ +50 Escudo + Munição Cheia + XP de Combate! (+${xpGain} XP)`,
        'good'
      );
    } else {
      progressCbRef.current({
        xpGain: 4,
        coinsGain: 2,
        answeredDelta: 1,
        correctDelta: 0,
        streak: 0,
      });
      grantPowerRewardRef.current = { type: 'reload', source, crateId };
      soundEngine.playWrong();
      showToast(
        `🔄 Munição padrão recarregada. Resposta: ${question.options[question.correctIndex]}`,
        'bad'
      );
    }
  };

  // ===========================================================================
  // THREE.JS 3D BATTLE ROYALE ARENA ("ILHA & VILA DE BRAGANÇA")
  // ===========================================================================
  useEffect(() => {
    if (screen !== 'playing') return;
    const container = mountRef.current;
    if (!container) return;

    const quality = getGraphicsQuality();
    const { renderer } = createPbrRenderer(container, quality);
    const scene = new THREE.Scene();

    const envRig = setupTropicalEnvironment(scene, renderer, {
      quality,
      fogDensity: 0.0055,
      shadowFrustum: 56,
    });

    const camera = new THREE.PerspectiveCamera(
      62,
      (container.clientWidth || window.innerWidth) /
        (container.clientHeight || window.innerHeight),
      0.15,
      260
    );

    const particles = new ParticlePool(260);
    scene.add(particles.mesh);

    // =========================================================================
    // 1. ISLAND TERRAIN, BEACH RIM & TROPICAL OCEAN
    // =========================================================================
    const oceanMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(360, 360),
      new THREE.MeshStandardMaterial({
        color: 0x0284c7,
        roughness: 0.22,
        metalness: 0.25,
      })
    );
    oceanMesh.rotation.x = -Math.PI / 2;
    oceanMesh.position.y = -0.85;
    scene.add(oceanMesh);

    const sandDisk = new THREE.Mesh(
      new THREE.CylinderGeometry(ARENA_RADIUS + 4.5, ARENA_RADIUS + 8.5, 1.2, 48),
      new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.9 })
    );
    sandDisk.position.y = -0.62;
    sandDisk.receiveShadow = true;
    scene.add(sandDisk);

    const grassDisk = new THREE.Mesh(
      new THREE.CylinderGeometry(ARENA_RADIUS - 3.5, ARENA_RADIUS - 1.5, 0.25, 48),
      new THREE.MeshStandardMaterial({ color: 0x4ade80, roughness: 0.85 })
    );
    grassDisk.position.y = -0.1;
    grassDisk.receiveShadow = true;
    scene.add(grassDisk);

    // Central Stone Plaza Crosswalk
    const plazaMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.78 });
    const plazaCenter = new THREE.Mesh(new THREE.CylinderGeometry(9.5, 9.8, 0.08, 32), plazaMat);
    plazaCenter.position.y = 0.02;
    plazaCenter.receiveShadow = true;
    scene.add(plazaCenter);

    // =========================================================================
    // 2. BRAGANTINE COLORFUL HOUSES, COVER WALLS, JUMP RAMPS & MANGROVE TREES
    // =========================================================================
    const colliders: CoverCollider[] = [];
    const cameraBlockers: THREE.Object3D[] = [];

    const houseColors = [0xf43f5e, 0x38bdf8, 0xf59e0b, 0x10b981, 0xa855f7, 0xfb923c];
    const roofMat = new THREE.MeshStandardMaterial({ color: 0xc2410c, roughness: 0.72 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.55 });
    const winMat = new THREE.MeshStandardMaterial({
      color: 0x0ea5e9,
      emissive: 0x0369a1,
      emissiveIntensity: 0.3,
      roughness: 0.2,
    });

    const houseSpecs: [number, number, number, number, number][] = [
      [-18, -16, 7.2, 4.8, 5.6],
      [19, -15, 7.0, 4.6, 5.4],
      [-20, 17, 7.4, 5.0, 5.8],
      [18, 18, 6.8, 4.7, 5.4],
      [0, -28, 8.2, 5.2, 5.5],
      [0, 29, 8.0, 5.0, 5.4],
    ];

    houseSpecs.forEach(([hx, hz, w, h, d], idx) => {
      const hg = new THREE.Group();
      hg.position.set(hx, 0, hz);
      const wall = new THREE.Mesh(
        new THREE.BoxGeometry(w, h, d),
        new THREE.MeshStandardMaterial({
          color: houseColors[idx % houseColors.length],
          roughness: 0.65,
        })
      );
      wall.position.y = h / 2;
      wall.castShadow = true;
      wall.receiveShadow = true;
      const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.75, 2.3, 4), roofMat);
      roof.position.y = h + 1.15;
      roof.rotation.y = Math.PI / 4;
      roof.castShadow = true;
      const cornice = new THREE.Mesh(new THREE.BoxGeometry(w + 0.3, 0.28, d + 0.3), trimMat);
      cornice.position.y = h;
      const win1 = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.3, d + 0.12), winMat);
      win1.position.set(-w * 0.24, h * 0.55, 0);
      const win2 = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.3, d + 0.12), winMat);
      win2.position.set(w * 0.24, h * 0.55, 0);
      hg.add(wall, roof, cornice, win1, win2);
      scene.add(hg);
      cameraBlockers.push(wall);
      colliders.push({
        minX: hx - w / 2 - 0.55,
        maxX: hx + w / 2 + 0.55,
        minZ: hz - d / 2 - 0.55,
        maxZ: hz + d / 2 + 0.55,
        height: h,
      });
    });

    // Tactical Low Cover Walls (colorful paintball arena bunkers!)
    const coverSpecs: [number, number, number, number, number][] = [
      [-9, 0, 1.4, 2.1, 6.2],
      [9, 0, 1.4, 2.1, 6.2],
      [0, -10, 6.2, 2.1, 1.4],
      [0, 10, 6.2, 2.1, 1.4],
      [-28, 0, 2.2, 2.3, 5.5],
      [28, 0, 2.2, 2.3, 5.5],
      [-12, -26, 5.0, 2.0, 1.4],
      [12, 26, 5.0, 2.0, 1.4],
    ];
    const coverColors = [0x06b6d4, 0xf97316, 0x8b5cf6, 0x14b8a6];
    coverSpecs.forEach(([cx, cz, w, h, d], idx) => {
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(w, h, d),
        new THREE.MeshStandardMaterial({
          color: coverColors[idx % coverColors.length],
          roughness: 0.45,
          metalness: 0.15,
        })
      );
      mesh.position.set(cx, h / 2, cz);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      scene.add(mesh);
      cameraBlockers.push(mesh);
      colliders.push({
        minX: cx - w / 2 - 0.5,
        maxX: cx + w / 2 + 0.5,
        minZ: cz - d / 2 - 0.5,
        maxZ: cz + d / 2 + 0.5,
        height: h,
      });
    });

    // Jump Pads around the arena (high bounce for vertical mobility!)
    const jumpPads: { x: number; z: number; ring: THREE.Mesh }[] = [];
    const padCoords: [number, number][] = [
      [-14, -8],
      [14, 8],
      [-14, 8],
      [14, -8],
    ];
    padCoords.forEach(([px, pz]) => {
      const base = new THREE.Mesh(
        new THREE.CylinderGeometry(1.45, 1.65, 0.25, 18),
        new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.4 })
      );
      base.position.set(px, 0.12, pz);
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(1.15, 0.14, 8, 20),
        new THREE.MeshStandardMaterial({
          color: 0x22d3ee,
          emissive: 0x06b6d4,
          emissiveIntensity: 0.9,
        })
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.set(px, 0.3, pz);
      scene.add(base, ring);
      jumpPads.push({ x: px, z: pz, ring });
    });

    // Coastal Coconut Palms & Mangrove Trees along island perimeter
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.85 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.65 });
    for (let i = 0; i < 20; i++) {
      const ang = (i / 20) * Math.PI * 2;
      const dist = ARENA_RADIUS - 3.2 - (i % 3) * 3.8;
      const tx = Math.cos(ang) * dist;
      const tz = Math.sin(ang) * dist;
      const tree = new THREE.Group();
      tree.position.set(tx, 0, tz);
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.38, 5.4, 7), trunkMat);
      trunk.position.y = 2.7;
      trunk.castShadow = true;
      const crown = new THREE.Mesh(new THREE.DodecahedronGeometry(2.0, 0), leafMat);
      crown.position.y = 5.6;
      crown.castShadow = true;
      tree.add(trunk, crown);
      scene.add(tree);
      colliders.push({
        minX: tx - 0.85,
        maxX: tx + 0.85,
        minZ: tz - 0.85,
        maxZ: tz + 0.85,
        height: 5.5,
      });
    }

    // =========================================================================
    // 3. GLOWING LOOT CRATES (CAIXAS DE SUPRIMENTO) — OPEN VIA BNCC QUESTION
    // =========================================================================
    const crateCoords: [number, number][] = [
      [0, 0],
      [-14, -22],
      [14, -22],
      [-24, 2],
      [24, -2],
      [-14, 24],
      [14, 24],
      [0, -18],
    ];
    const crates: LootCrate[] = crateCoords.map(([cx, cz], idx) => {
      const g = new THREE.Group();
      g.position.set(cx, 0, cz);
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(1.35, 1.15, 1.35),
        new THREE.MeshStandardMaterial({
          color: 0xf59e0b,
          emissive: 0xd97706,
          emissiveIntensity: 0.35,
          roughness: 0.35,
          metalness: 0.3,
        })
      );
      box.position.y = 0.58;
      box.castShadow = true;
      const lid = new THREE.Mesh(
        new THREE.BoxGeometry(1.45, 0.2, 1.45),
        new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.3, metalness: 0.4 })
      );
      lid.position.y = 1.2;
      const beacon = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.36, 5.2, 12, 1, true),
        new THREE.MeshBasicMaterial({
          color: 0x38bdf8,
          transparent: true,
          opacity: 0.26,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      beacon.position.y = 3.2;
      g.add(box, lid, beacon);
      scene.add(g);
      return {
        id: `crate_${idx}`,
        x: cx,
        z: cz,
        opened: false,
        respawnTimer: 0,
        group: g,
        beacon,
      };
    });

    // =========================================================================
    // 4. HOLOGRAPHIC SHRINKING SAFE ZONE STORM (BLUE/PURPLE ENERGY WALL)
    // =========================================================================
    const stormWall = new THREE.Mesh(
      new THREE.CylinderGeometry(1, 1, 24, 48, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0x8b5cf6,
        transparent: true,
        opacity: 0.24,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    stormWall.position.y = 12;
    stormWall.scale.set(SAFE_ZONE_INITIAL_RADIUS, 1, SAFE_ZONE_INITIAL_RADIUS);
    scene.add(stormWall);

    const stormRing = new THREE.Mesh(
      new THREE.RingGeometry(0.97, 1.0, 64),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
      })
    );
    stormRing.rotation.x = -Math.PI / 2;
    stormRing.position.y = 0.09;
    stormRing.scale.set(SAFE_ZONE_INITIAL_RADIUS, SAFE_ZONE_INITIAL_RADIUS, 1);
    scene.add(stormRing);

    // Target Soft Auto-Aim Reticle Ring (placed under locked enemy!)
    const lockReticle = new THREE.Mesh(
      new THREE.RingGeometry(0.82, 1.08, 24),
      new THREE.MeshBasicMaterial({
        color: 0xf43f5e,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
      })
    );
    lockReticle.rotation.x = -Math.PI / 2;
    lockReticle.position.y = 0.12;
    lockReticle.visible = false;
    scene.add(lockReticle);

    // =========================================================================
    // 5. LOCAL PLAYER RIG + HOLOGRAPHIC SHIELD BUBBLE + ENERGY BLASTER
    // =========================================================================
    const playerRig = createAvatarRig(
      studentRef.current.avatarColor,
      studentRef.current.equippedHat,
      studentRef.current.equippedJersey ?? null,
      studentRef.current.equippedBack ?? null,
      studentRef.current.equippedAura ?? null
    );
    const playerBlaster = createEnergyBlasterMesh(0x38bdf8);
    playerRig.root.add(playerBlaster.group);

    const shieldBubble = new THREE.Mesh(
      new THREE.SphereGeometry(1.18, 18, 14),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.22,
        wireframe: true,
      })
    );
    shieldBubble.position.y = 1.05;
    shieldBubble.visible = false;
    playerRig.root.add(shieldBubble);
    scene.add(playerRig.root);

    // =========================================================================
    // 6. SPAWN 9 RIVALS (LIVE ONLINE HUMANS + BRAGANTINE BOTS) AROUND ISLAND
    // =========================================================================
    const activeRoster =
      matchRoster.length >= 2
        ? matchRoster
        : fillPlayersWithBots([localPlayerInfo], MAX_PLAYERS, worldId, Date.now());

    const rivals: RivalAgent[] = [];
    const rivalOthers = activeRoster.filter((p) => p.id !== studentRef.current.id).slice(0, MAX_PLAYERS - 1);
    const rivalColors = [0xf43f5e, 0xf97316, 0x22c55e, 0xa855f7, 0x06b6d4, 0xec4899, 0xeab308];

    rivalOthers.forEach((p, idx) => {
      const ang = ((idx + 1) / MAX_PLAYERS) * Math.PI * 2;
      const dist = 28 + (idx % 3) * 4.5;
      const rx = Math.cos(ang) * dist;
      const rz = Math.sin(ang) * dist;
      const rig = createAvatarRig(
        p.avatarColor || '#f43f5e',
        p.equippedHat ?? null,
        p.equippedJersey ?? null,
        p.equippedBack ?? null,
        p.equippedAura ?? null
      );
      const colorHex = rivalColors[idx % rivalColors.length];
      const botLevel = 1 + (idx % 3); // Nv.1 a Nv.3 na arena para leitura tática!
      const botMaxHp = COMBAT_LEVEL_MAX_HP[botLevel - 1];
      rig.root.add(createEnergyBlasterMesh(colorHex).group);
      const { group: hpBarGroup, hpFill: hpBarFill, shieldFill: shieldBarFill } = createFloatingNameAndHpBar(
        p.name,
        botLevel,
        p.avatarColor || '#f43f5e'
      );
      rig.root.add(hpBarGroup);
      rig.root.position.set(rx, 0, rz);
      scene.add(rig.root);

      rivals.push({
        id: p.id,
        name: p.name,
        school: p.school,
        isBot: isBotPlayer(p),
        rig,
        hpBarFill,
        shieldBarFill,
        hpBarGroup,
        x: rx,
        y: 0,
        z: rz,
        vy: 0,
        rotY: ang + Math.PI,
        hp: botMaxHp,
        maxHp: botMaxHp,
        shield: idx % 2 === 0 ? 35 : 0,
        level: botLevel,
        alive: true,
        targetX: rx * 0.55,
        targetZ: rz * 0.55,
        decisionTimer: 0.6 + Math.random() * 1.6,
        fireCooldown: 1.5 + Math.random() * 1.8,
        hitFlashTimer: 0,
        colorHex,
      });
    });

    // Optional Realtime Match Channel for Human Friends in Same Room
    const supabase = getSupabaseClient();
    const matchChannelName = `mathblox_br_live_${activeRoom?.code || 'PUBLIC'}`;
    const liveChannel = supabase
      ? supabase.channel(matchChannelName, {
          config: { broadcast: { self: false } },
        })
      : null;

    if (liveChannel) {
      liveChannel
        .on('broadcast', { event: 'br_state' }, ({ payload }) => {
          const st = payload as BrBroadcastState;
          if (!st || st.id === studentRef.current.id) return;
          const r = rivals.find((x) => x.id === st.id && !x.isBot);
          if (r) {
            r.x = st.x;
            r.y = st.y;
            r.z = st.z;
            r.rotY = st.rotY;
            r.hp = st.hp;
            r.shield = st.shield;
            if (!st.alive && r.alive) {
              r.alive = false;
              r.rig.root.visible = false;
            }
          }
        })
        .subscribe();
    }

    // =========================================================================
    // 7. RUNTIME STATE, 4 WEAPONS, COMBAT LEVELING (1..5) & AUTO-FOLLOW CAMERA
    // =========================================================================
    const player = {
      x: 0,
      y: 0,
      z: 34,
      vy: 0,
      rotY: Math.PI,
      hp: 100,
      maxHp: 100,
      shield: 25,
      level: 1,
      combatXp: 0,
      activeWeapon: 'blaster' as WeaponId,
      unlockedWeapons: ['blaster'] as WeaponId[],
      alive: true,
      ammo: 16,
      fireCooldown: 0,
      superShotTimer: 0,
      rechargeCooldown: 0,
      eliminations: 0,
    };

    const bolts: PaintballBolt[] = [];
    const laserBeams: LaserBeamFx[] = [];
    const boltGeo = new THREE.SphereGeometry(0.24, 8, 8);
    const plasmaGeo = new THREE.SphereGeometry(0.46, 12, 10);

    const equipWeapon = (wId: WeaponId) => {
      if (!player.unlockedWeapons.includes(wId)) return;
      player.activeWeapon = wId;
      const spec = WEAPON_CATALOG.find((w) => w.id === wId)!;
      playerBlaster.coreMat.color.setHex(spec.accentHex);
      playerBlaster.coreMat.emissive.setHex(spec.accentHex);
      soundEngine.playClick();
    };

    const awardCombatXp = (amount: number) => {
      player.combatXp += amount;
      const nextLv = getCombatLevelForXp(player.combatXp);
      if (nextLv > player.level) {
        player.level = nextLv;
        const newMaxHp = COMBAT_LEVEL_MAX_HP[nextLv - 1];
        player.maxHp = newMaxHp;
        player.hp = Math.min(newMaxHp, player.hp + 30);
        soundEngine.playLevelUp();
        particles.emitBurst(player.x, player.y + 1.2, player.z, 36, 0xfacc15, 8.2, 0.34, 0.85);
        particles.emitBurst(player.x, player.y + 1.6, player.z, 24, 0x38bdf8, 6.5, 0.28, 0.7);
        setLevelUpBanner(nextLv);
        window.setTimeout(() => {
          setLevelUpBanner((prev) => (prev === nextLv ? null : prev));
        }, 2800);

        // Bonus weapon unlock progression on Level Up
        const lvUnlock: WeaponId | null =
          nextLv === 2 ? 'dispersor' : nextLv === 3 ? 'laser' : nextLv === 4 ? 'plasma' : null;
        if (lvUnlock && !player.unlockedWeapons.includes(lvUnlock)) {
          player.unlockedWeapons = [...player.unlockedWeapons, lvUnlock];
        }
      }
    };

    let safeZoneRadius = SAFE_ZONE_INITIAL_RADIUS;
    let safeZoneTargetRadius = SAFE_ZONE_INITIAL_RADIUS;
    let safeZoneTimer = SAFE_ZONE_SHRINK_INTERVAL_SEC;
    let stormDamageTick = 0;

    let camYaw = 0; // behind player facing -Z initially
    let matchEnded = false;
    let elapsed = 0;
    let hudTick = 0;
    let broadcastTick = 0;

    const raycaster = new THREE.Raycaster();
    const _camOrigin = new THREE.Vector3();
    const _camDir = new THREE.Vector3();
    const _camDesired = new THREE.Vector3();

    const keys: Record<string, boolean> = {};
    const onKeyDown = (e: KeyboardEvent) => {
      keys[e.code] = true;
      if (e.code === 'KeyF' || e.code === 'Enter') {
        shootActionRef.current = true;
      }
      if (!questionOpenRef.current) {
        if (e.code === 'Digit1') weaponSelectRequestRef.current = 'blaster';
        else if (e.code === 'Digit2') weaponSelectRequestRef.current = 'dispersor';
        else if (e.code === 'Digit3') weaponSelectRequestRef.current = 'laser';
        else if (e.code === 'Digit4') weaponSelectRequestRef.current = 'plasma';
      }
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keys[e.code] = false;
    };
    const onPointerDown = (e: PointerEvent) => {
      // Desktop left-click shoots when clicking canvas directly
      if (e.pointerType === 'mouse' && e.button === 0 && !questionOpenRef.current) {
        shootActionRef.current = true;
      }
    };
    window.addEventListener('keydown', onKeyDown, { passive: false });
    window.addEventListener('keyup', onKeyUp);
    renderer.domElement.addEventListener('pointerdown', onPointerDown);

    const resolveCollisions = (x: number, z: number): { x: number; z: number } => {
      let nx = x;
      let nz = z;
      for (const c of colliders) {
        if (nx > c.minX && nx < c.maxX && nz > c.minZ && nz < c.maxZ) {
          const dL = Math.abs(nx - c.minX);
          const dR = Math.abs(c.maxX - nx);
          const dT = Math.abs(nz - c.minZ);
          const dB = Math.abs(c.maxZ - nz);
          const m = Math.min(dL, dR, dT, dB);
          if (m === dL) nx = c.minX;
          else if (m === dR) nx = c.maxX;
          else if (m === dT) nz = c.minZ;
          else nz = c.maxZ;
        }
      }
      // Keep inside tropical island shore
      const rad = Math.hypot(nx, nz);
      if (rad > ARENA_RADIUS - 0.8) {
        const sc = (ARENA_RADIUS - 0.8) / rad;
        nx *= sc;
        nz *= sc;
      }
      return { x: nx, z: nz };
    };

    const spawnBolt = (
      ownerId: string,
      ox: number,
      oy: number,
      oz: number,
      dirX: number,
      dirY: number,
      dirZ: number,
      damage: number,
      colorHex: number,
      speed = 36,
      splashRadius = 0
    ) => {
      const len = Math.hypot(dirX, dirY, dirZ) || 1;
      const mat = new THREE.MeshBasicMaterial({ color: colorHex });
      const mesh = new THREE.Mesh(splashRadius > 0 ? plasmaGeo : boltGeo, mat);
      mesh.position.set(ox, oy, oz);
      scene.add(mesh);
      bolts.push({
        mesh,
        x: ox,
        y: oy,
        z: oz,
        vx: (dirX / len) * speed,
        vy: (dirY / len) * speed,
        vz: (dirZ / len) * speed,
        ownerId,
        damage,
        life: splashRadius > 0 ? 1.85 : 1.45,
        colorHex,
        splashRadius,
      });
    };

    const applyDamageToRival = (r: RivalAgent, rawDmg: number, attackerId: string, hitColor: number) => {
      if (!r.alive) return;
      let rem = rawDmg;
      if (r.shield > 0) {
        const absorbed = Math.min(r.shield, rem);
        r.shield -= absorbed;
        rem -= absorbed;
        particles.emitBurst(r.x, r.y + 1.1, r.z, 7, 0x22d3ee, 4.5, 0.22, 0.35);
      }
      if (rem > 0) {
        r.hp -= rem;
        particles.emitBurst(r.x, r.y + 1.1, r.z, 8, hitColor, 4.8, 0.22, 0.4);
      }
      if (attackerId === studentRef.current.id) {
        soundEngine.playCheckpoint();
      }
      if (r.hp <= 0) {
        r.alive = false;
        r.rig.root.visible = false;
        celebrateTeleportOut(r.x, r.y, r.z, r.colorHex);
        if (attackerId === studentRef.current.id) {
          player.eliminations += 1;
          awardCombatXp(65);
          soundEngine.playCorrect();
          showToast(`🎯 ${r.name} eliminado! +65 XP de Combate!`, 'good');
        }
      }
    };

    const celebrateTeleportOut = (x: number, y: number, z: number, colorHex: number) => {
      particles.emitBurst(x, y + 1.1, z, 22, colorHex, 7.5, 0.34, 0.72);
      particles.emitBurst(x, y + 1.3, z, 16, 0xfacc15, 6.2, 0.28, 0.65);
    };

    const finalizeMatch = (placement: number) => {
      if (matchEnded) return;
      matchEnded = true;
      const xpMult = isXpBoostActive(studentRef.current.id) ? 2 : 1;
      const rankXp = placement === 1 ? 190 : placement <= 3 ? 130 : placement <= 5 ? 90 : 55;
      const rankCoins = placement === 1 ? 110 : placement <= 3 ? 75 : placement <= 5 ? 45 : 25;
      const elimXp = player.eliminations * 24;
      const elimCoins = player.eliminations * 12;
      const totalXp = Math.round((rankXp + elimXp) * rewardMult * xpMult);
      const totalCoins = Math.round((rankCoins + elimCoins) * rewardMult);

      if (placement === 1) {
        soundEngine.playVictory();
      } else {
        soundEngine.playCheckpoint();
      }

      progressCbRef.current({
        xpGain: totalXp,
        coinsGain: totalCoins,
        answeredDelta: 0,
        correctDelta: 0,
        streak: player.eliminations,
      });

      setSummary({
        placement,
        eliminations: player.eliminations,
        questionsRight: questionsRightCountRef.current,
        xp: totalXp,
        coins: totalCoins,
      });
      setScreen('finished');
    };

    const handleResize = () => {
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    soundEngine.startBgm('race');

    let rafId = 0;
    let prevTime = performance.now();

    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      const dt = Math.min(0.05, Math.max(0.001, (now - prevTime) / 1000));
      prevTime = now;
      if (matchEnded) return;

      elapsed += dt;

      // Apply weapon switch request (keys 1-4 or HUD buttons)
      if (weaponSelectRequestRef.current) {
        const req = weaponSelectRequestRef.current;
        weaponSelectRequestRef.current = null;
        if (player.unlockedWeapons.includes(req)) {
          equipWeapon(req);
        } else {
          const wSpec = WEAPON_CATALOG.find((w) => w.id === req);
          showToast(`🔒 Abra Caixas de Suprimento ou suba de nível para liberar ${wSpec?.fullName}!`, 'info');
        }
      }

      // Apply pending Fast-Logic boost reward (Shield + Ammo + Weapon Unlock + Combat Level XP!)
      if (grantPowerRewardRef.current) {
        const reward = grantPowerRewardRef.current;
        grantPowerRewardRef.current = null;
        if (reward.crateId) {
          const crate = crates.find((c) => c.id === reward.crateId);
          if (crate) {
            crate.opened = true;
            crate.respawnTimer = 26;
            crate.group.visible = false;
          }
        }
        if (reward.type === 'super') {
          player.shield = Math.min(50, player.shield + 50);
          player.superShotTimer = SUPER_SHOT_DURATION_SEC;
          player.ammo = 24;
          player.rechargeCooldown = RECHARGE_COOLDOWN_SEC;
          awardCombatXp(45);
          // Opening a Supply Crate unlocks the next locked weapon & equips it!
          if (reward.source === 'crate') {
            const nextLocked = WEAPON_CATALOG.find((w) => !player.unlockedWeapons.includes(w.id));
            if (nextLocked) {
              player.unlockedWeapons = [...player.unlockedWeapons, nextLocked.id];
              equipWeapon(nextLocked.id);
              showToast(`🔫 Nova Arma Liberada: [${nextLocked.keyNum}] ${nextLocked.fullName}!`, 'good');
            }
          }
          particles.emitBurst(player.x, player.y + 1.2, player.z, 22, 0x38bdf8, 6.2, 0.3, 0.6);
        } else {
          player.ammo = 16;
          player.rechargeCooldown = 5;
        }
      }

      // Tick cooldowns & crate respawns
      if (player.fireCooldown > 0) player.fireCooldown = Math.max(0, player.fireCooldown - dt);
      if (player.superShotTimer > 0) player.superShotTimer = Math.max(0, player.superShotTimer - dt);
      if (player.rechargeCooldown > 0) {
        player.rechargeCooldown = Math.max(0, player.rechargeCooldown - dt);
      }

      crates.forEach((c, idx) => {
        if (c.opened) {
          c.respawnTimer -= dt;
          if (c.respawnTimer <= 0) {
            c.opened = false;
            c.group.visible = true;
          }
        } else {
          c.group.rotation.y = elapsed * 0.9 + idx;
          c.beacon.scale.set(
            1 + Math.sin(elapsed * 4 + idx) * 0.14,
            1,
            1 + Math.sin(elapsed * 4 + idx) * 0.14
          );
        }
      });

      // Safe Zone Storm shrinking every 25 seconds
      safeZoneTimer -= dt;
      if (safeZoneTimer <= 0) {
        safeZoneTimer = SAFE_ZONE_SHRINK_INTERVAL_SEC;
        safeZoneTargetRadius = Math.max(SAFE_ZONE_MIN_RADIUS, safeZoneTargetRadius - 10.5);
        showToast('🌀 A Zona Segura está diminuindo! Vá para o centro da ilha!', 'info');
      }
      safeZoneRadius = THREE.MathUtils.lerp(safeZoneRadius, safeZoneTargetRadius, Math.min(1, dt * 0.8));
      stormWall.scale.set(safeZoneRadius, 1, safeZoneRadius);
      stormWall.rotation.y = elapsed * 0.12;
      stormRing.scale.set(safeZoneRadius, safeZoneRadius, 1);

      // Pause player movement while answering BNCC boost question
      const isAnswering = questionOpenRef.current;

      // Player Movement & Auto-Follow Camera behind the back
      let moveRight = mobileInputRef.current.moveX;
      let moveFwd = -mobileInputRef.current.moveY;
      if (keys['KeyA'] || keys['ArrowLeft']) moveRight -= 1;
      if (keys['KeyD'] || keys['ArrowRight']) moveRight += 1;
      if (keys['KeyW'] || keys['ArrowUp']) moveFwd += 1;
      if (keys['KeyS'] || keys['ArrowDown']) moveFwd -= 1;

      if (Math.abs(mobileInputRef.current.cameraYawDelta) > 0.0001) {
        camYaw -= mobileInputRef.current.cameraYawDelta;
        mobileInputRef.current.cameraYawDelta = 0;
      }

      const inputMag = Math.hypot(moveRight, moveFwd);
      const isMoving = !isAnswering && inputMag > 0.08;
      if (isMoving) {
        const normR = moveRight / Math.max(1, inputMag);
        const normF = moveFwd / Math.max(1, inputMag);
        const moveSpeed = player.superShotTimer > 0 ? 11.4 : 9.4;

        // Forward vector in world space from camYaw
        const fx = -Math.sin(camYaw);
        const fz = -Math.cos(camYaw);
        const rx = Math.cos(camYaw);
        const rz = -Math.sin(camYaw);

        const vx = (fx * normF + rx * normR) * moveSpeed;
        const vz = (fz * normF + rz * normR) * moveSpeed;

        const nextPos = resolveCollisions(player.x + vx * dt, player.z + vz * dt);
        player.x = nextPos.x;
        player.z = nextPos.z;

        const desiredYaw = Math.atan2(vx, vz);
        player.rotY += clampAngleDiff(desiredYaw, player.rotY) * Math.min(1, dt * 12);

        // Smooth Auto-Follow Behind Camera when turning
        if (Math.abs(normR) > 0.15) {
          const behindCamYaw = player.rotY + Math.PI;
          camYaw += clampAngleDiff(behindCamYaw, camYaw) * Math.min(1, dt * 2.1);
        }
      }

      // Jump & Jump Pads
      const wantJump = !isAnswering && (keys['Space'] || mobileInputRef.current.jumpPressed);
      if (wantJump && player.y <= 0.05) {
        player.vy = 11.8;
        mobileInputRef.current.jumpPressed = false;
        soundEngine.playJump();
      }
      for (const pad of jumpPads) {
        pad.ring.scale.setScalar(1 + Math.sin(elapsed * 5) * 0.08);
        if (Math.hypot(player.x - pad.x, player.z - pad.z) < 1.55 && player.y < 0.5) {
          player.vy = 18.2;
          soundEngine.playJumpPad();
          particles.emitBurst(pad.x, 0.4, pad.z, 12, 0x22d3ee, 5.5, 0.25, 0.5);
        }
      }

      player.vy -= 28 * dt;
      player.y = Math.max(0, player.y + player.vy * dt);
      if (player.y === 0 && player.vy < 0) player.vy = 0;

      playerRig.root.position.set(player.x, player.y, player.z);
      playerRig.root.rotation.y = player.rotY;
      shieldBubble.visible = player.shield > 0;
      if (shieldBubble.visible) {
        shieldBubble.rotation.y = elapsed * 1.4;
      }
      animateAvatarRig(playerRig, isMoving ? 1 : 0, player.y > 0.1, elapsed, dt, null);

      // Find Nearest Living Rival inside Forward Auto-Aim Cone (smart soft lock!)
      const forwardX = Math.sin(player.rotY);
      const forwardZ = Math.cos(player.rotY);
      let lockedRival: RivalAgent | null = null;
      let bestScore = Infinity;

      for (const r of rivals) {
        if (!r.alive) continue;
        const dx = r.x - player.x;
        const dz = r.z - player.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 28) continue;
        const dot = (dx * forwardX + dz * forwardZ) / (dist || 1);
        if (dot > 0.25) {
          const score = dist * (1.35 - dot * 0.5);
          if (score < bestScore) {
            bestScore = score;
            lockedRival = r;
          }
        }
      }

      if (lockedRival) {
        lockReticle.visible = true;
        lockReticle.position.set(lockedRival.x, 0.14, lockedRival.z);
        lockReticle.rotation.z = elapsed * 3.5;
      } else {
        lockReticle.visible = false;
      }

      // Player Shooting — 4 Distinct Weapons + Level Damage Multiplier (+15% per level!)
      if (shootActionRef.current && !isAnswering && player.fireCooldown <= 0) {
        shootActionRef.current = false;
        const isSuper = player.superShotTimer > 0;
        const wSpec = WEAPON_CATALOG.find((w) => w.id === player.activeWeapon) || WEAPON_CATALOG[0];
        const dmgMult = (1 + (player.level - 1) * 0.15) * (isSuper ? 1.2 : 1.0);

        if (player.ammo <= 0 && !isSuper) {
          player.ammo = 16;
          player.fireCooldown = 0.65;
          showToast('🔋 Recarregando energia básica...', 'info');
        } else {
          if (!isSuper) player.ammo = Math.max(0, player.ammo - 1);
          player.fireCooldown = isSuper ? wSpec.cooldown * 0.8 : wSpec.cooldown;

          let aimX = forwardX;
          let aimY = 0;
          let aimZ = forwardZ;
          if (lockedRival) {
            aimX = lockedRival.x - player.x;
            aimY = lockedRival.y + 1.0 - (player.y + 1.1);
            aimZ = lockedRival.z - player.z;
            player.rotY = Math.atan2(aimX, aimZ);
          }

          const originX = player.x + forwardX * 0.7;
          const originY = player.y + 1.15;
          const originZ = player.z + forwardZ * 0.7;
          const scaledDmg = Math.round(wSpec.baseDamage * dmgMult);

          if (wSpec.id === 'blaster') {
            soundEngine.playLaserBeam();
            spawnBolt(
              studentRef.current.id,
              originX,
              originY,
              originZ,
              aimX,
              aimY,
              aimZ,
              scaledDmg,
              isSuper ? 0x38bdf8 : 0xfacc15,
              wSpec.speed
            );
          } else if (wSpec.id === 'dispersor') {
            soundEngine.playScatterShot();
            for (const spread of [-0.15, 0, 0.15]) {
              const cosS = Math.cos(spread);
              const sinS = Math.sin(spread);
              spawnBolt(
                studentRef.current.id,
                originX,
                originY,
                originZ,
                aimX * cosS - aimZ * sinS,
                aimY,
                aimX * sinS + aimZ * cosS,
                scaledDmg,
                0xf97316,
                wSpec.speed
              );
            }
          } else if (wSpec.id === 'laser') {
            soundEngine.playSniperLaser();
            const aLen = Math.hypot(aimX, aimY, aimZ) || 1;
            const nx = aimX / aLen;
            const ny = aimY / aLen;
            const nz = aimZ / aLen;
            let beamDist = 42;
            let hitTarget: RivalAgent | null = null;
            for (const r of rivals) {
              if (!r.alive) continue;
              const rx = r.x - originX;
              const ry = r.y + 1.0 - originY;
              const rz = r.z - originZ;
              const proj = rx * nx + ry * ny + rz * nz;
              if (proj > 0 && proj < beamDist) {
                const perpDist = Math.hypot(rx - nx * proj, ry - ny * proj, rz - nz * proj);
                if (perpDist < 1.35) {
                  beamDist = proj;
                  hitTarget = r;
                }
              }
            }
            const beamGeo = new THREE.CylinderGeometry(0.085, 0.085, beamDist, 8);
            const beamMat = new THREE.MeshBasicMaterial({
              color: 0xec4899,
              transparent: true,
              opacity: 0.95,
            });
            const beamMesh = new THREE.Mesh(beamGeo, beamMat);
            const endX = originX + nx * beamDist;
            const endY = originY + ny * beamDist;
            const endZ = originZ + nz * beamDist;
            beamMesh.position.set((originX + endX) / 2, (originY + endY) / 2, (originZ + endZ) / 2);
            beamMesh.quaternion.setFromUnitVectors(
              new THREE.Vector3(0, 1, 0),
              new THREE.Vector3(nx, ny, nz)
            );
            scene.add(beamMesh);
            laserBeams.push({ mesh: beamMesh, life: 0.2, maxLife: 0.2 });

            if (hitTarget) {
              applyDamageToRival(hitTarget, scaledDmg, studentRef.current.id, 0xec4899);
            } else {
              particles.emitBurst(endX, Math.max(0.2, endY), endZ, 8, 0xec4899, 4.0, 0.18, 0.35);
            }
          } else {
            // Canhão de Plasma: orb energético com explosão em área (AoE 5.2m)
            soundEngine.playPlasmaCannon();
            spawnBolt(
              studentRef.current.id,
              originX,
              originY,
              originZ,
              aimX,
              aimY,
              aimZ,
              scaledDmg,
              0xa855f7,
              wSpec.speed,
              5.2
            );
          }
        }
      } else if (isAnswering) {
        shootActionRef.current = false;
      }

      // Fade active Sniper Laser beams
      for (let i = laserBeams.length - 1; i >= 0; i--) {
        const lb = laserBeams[i];
        lb.life -= dt;
        const m = lb.mesh.material as THREE.MeshBasicMaterial;
        m.opacity = Math.max(0, lb.life / lb.maxLife);
        if (lb.life <= 0) {
          scene.remove(lb.mesh);
          lb.mesh.geometry.dispose();
          m.dispose();
          laserBeams.splice(i, 1);
        }
      }

      // Check Nearby Loot Crate
      let nearbyCrateId: string | null = null;
      for (const c of crates) {
        if (c.opened) continue;
        if (Math.hypot(c.x - player.x, c.z - player.z) < 2.8) {
          nearbyCrateId = c.id;
          break;
        }
      }

      // Update Bot & Human Rivals + Overhead HP/Shield Bars
      for (const r of rivals) {
        if (!r.alive) continue;
        r.hpBarGroup.lookAt(camera.position);
        const hpRatio = Math.max(0.01, r.hp / Math.max(1, r.maxHp));
        r.hpBarFill.scale.x = hpRatio;
        r.hpBarFill.position.x = -(1 - hpRatio) * 0.65;
        (r.hpBarFill.material as THREE.MeshBasicMaterial).color.setHex(
          hpRatio > 0.5 ? 0x22c55e : hpRatio > 0.25 ? 0xf59e0b : 0xef4444
        );
        const shRatio = Math.max(0, Math.min(1, r.shield / 50));
        r.shieldBarFill.visible = shRatio > 0.01;
        if (shRatio > 0.01) {
          r.shieldBarFill.scale.x = shRatio;
          r.shieldBarFill.position.x = -(1 - shRatio) * 0.65;
        }

        if (r.isBot) {
          r.decisionTimer -= dt;
          r.fireCooldown = Math.max(0, r.fireCooldown - dt);

          const distFromCenter = Math.hypot(r.x, r.z);
          if (r.decisionTimer <= 0 || distFromCenter > safeZoneRadius - 2.5) {
            r.decisionTimer = 1.6 + Math.random() * 2.2;
            const safePickR = Math.max(3, safeZoneRadius - 5);
            const ang = Math.random() * Math.PI * 2;
            const rr = Math.sqrt(Math.random()) * safePickR;
            r.targetX = Math.cos(ang) * rr;
            r.targetZ = Math.sin(ang) * rr;
          }

          const tdx = r.targetX - r.x;
          const tdz = r.targetZ - r.z;
          const tdist = Math.hypot(tdx, tdz);
          let botMoving = false;
          if (tdist > 1.2) {
            const botSpeed = distFromCenter > safeZoneRadius - 1 ? 8.0 : 6.1;
            const nextP = resolveCollisions(
              r.x + (tdx / tdist) * botSpeed * dt,
              r.z + (tdz / tdist) * botSpeed * dt
            );
            r.x = nextP.x;
            r.z = nextP.z;
            r.rotY += clampAngleDiff(Math.atan2(tdx, tdz), r.rotY) * Math.min(1, dt * 8);
            botMoving = true;
          }

          // Bot combat AI: shoot closest target (either another living bot or player!)
          if (r.fireCooldown <= 0) {
            let bestTarget: { x: number; y: number; z: number; dist: number; isPlayer: boolean } | null = null;
            const distToPlayer = Math.hypot(player.x - r.x, player.z - r.z);
            if (distToPlayer < 22 && !isAnswering) {
              bestTarget = { x: player.x, y: player.y, z: player.z, dist: distToPlayer, isPlayer: true };
            }
            for (const other of rivals) {
              if (!other.alive || other.id === r.id) continue;
              const d = Math.hypot(other.x - r.x, other.z - r.z);
              if (d < 22 && (!bestTarget || d < bestTarget.dist)) {
                bestTarget = { x: other.x, y: other.y, z: other.z, dist: d, isPlayer: false };
              }
            }
            if (bestTarget) {
              r.fireCooldown = 1.35 + Math.random() * 1.1;
              const inaccuracy = (Math.random() - 0.5) * 2.2;
              const bx = bestTarget.x - r.x + inaccuracy;
              const bz = bestTarget.z - r.z + inaccuracy;
              r.rotY = Math.atan2(bx, bz);
              spawnBolt(
                r.id,
                r.x,
                r.y + 1.1,
                r.z,
                bx,
                bestTarget.y - r.y,
                bz,
                bestTarget.isPlayer ? 9 : 17, // fair damage vs player, brisk bot-vs-bot duels
                r.colorHex,
                30
              );
            } else {
              r.fireCooldown = 0.7;
            }
          }

          // Bot storm tick
          if (Math.hypot(r.x, r.z) > safeZoneRadius) {
            r.hp -= 5.5 * dt;
            if (r.hp <= 0) {
              r.alive = false;
              r.rig.root.visible = false;
              celebrateTeleportOut(r.x, r.y, r.z, r.colorHex);
            }
          }

          r.rig.root.position.set(r.x, r.y, r.z);
          r.rig.root.rotation.y = r.rotY;
          animateAvatarRig(r.rig, botMoving ? 0.9 : 0, false, elapsed, dt, null);
        } else {
          // Remote human player interpolation
          r.rig.root.position.lerp(new THREE.Vector3(r.x, r.y, r.z), Math.min(1, dt * 10));
          r.rig.root.rotation.y = r.rotY;
          animateAvatarRig(r.rig, 0.5, r.y > 0.1, elapsed, dt, null);
        }
      }

      // Update Paintball / Energy Bolts & Hit Detection
      for (let i = bolts.length - 1; i >= 0; i--) {
        const b = bolts[i];
        b.life -= dt;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.z += b.vz * dt;
        b.mesh.position.set(b.x, b.y, b.z);

        let hitSomething = b.life <= 0 || b.y < 0.05;

        // Check house/cover wall collision
        if (!hitSomething) {
          for (const c of colliders) {
            if (b.x > c.minX && b.x < c.maxX && b.z > c.minZ && b.z < c.maxZ && b.y < c.height) {
              hitSomething = true;
              particles.emitBurst(b.x, b.y, b.z, 5, b.colorHex, 3.8, 0.18, 0.3);
              break;
            }
          }
        }

        // Check hit on Rivals (direct hit OR Plasma Cannon AoE splash!)
        if (!hitSomething) {
          for (const r of rivals) {
            if (!r.alive || r.id === b.ownerId) continue;
            if (Math.hypot(b.x - r.x, b.z - r.z) < 1.08 && Math.abs(b.y - (r.y + 1.05)) < 1.25) {
              hitSomething = true;
              applyDamageToRival(r, b.damage, b.ownerId, b.colorHex);
              break;
            }
          }
        }

        // Check hit on Local Player
        if (!hitSomething && b.ownerId !== studentRef.current.id && !isAnswering) {
          if (Math.hypot(b.x - player.x, b.z - player.z) < 0.95 && Math.abs(b.y - (player.y + 1.0)) < 1.2) {
            hitSomething = true;
            let remainingDmg = b.damage;
            if (player.shield > 0) {
              const absorbed = Math.min(player.shield, remainingDmg);
              player.shield -= absorbed;
              remainingDmg -= absorbed;
              particles.emitBurst(player.x, player.y + 1.1, player.z, 8, 0x38bdf8, 4.5, 0.22, 0.35);
            }
            if (remainingDmg > 0) {
              player.hp = Math.max(0, player.hp - remainingDmg);
              particles.emitBurst(player.x, player.y + 1.1, player.z, 7, 0xf43f5e, 4.2, 0.22, 0.35);
            }
            soundEngine.playPropBump();
          }
        }

        if (hitSomething) {
          // Plasma Cannon Area-of-Effect Explosion!
          if (b.splashRadius && b.splashRadius > 0) {
            soundEngine.playMeteorExplosion();
            particles.emitBurst(b.x, Math.max(0.4, b.y), b.z, 28, 0xa855f7, 8.2, 0.36, 0.72);
            particles.emitBurst(b.x, Math.max(0.4, b.y), b.z, 16, 0x38bdf8, 6.2, 0.28, 0.55);
            for (const r of rivals) {
              if (!r.alive || r.id === b.ownerId) continue;
              const d = Math.hypot(r.x - b.x, r.z - b.z);
              if (d <= b.splashRadius) {
                applyDamageToRival(r, Math.round(b.damage * 0.75), b.ownerId, 0xa855f7);
              }
            }
          }
          scene.remove(b.mesh);
          (b.mesh.material as THREE.Material).dispose();
          bolts.splice(i, 1);
        }
      }

      // Local Player Safe Zone Storm Damage
      const playerDistFromCenter = Math.hypot(player.x, player.z);
      const outsideStorm = playerDistFromCenter > safeZoneRadius;
      if (outsideStorm && !isAnswering) {
        stormDamageTick += dt;
        if (stormDamageTick >= 1.0) {
          stormDamageTick = 0;
          if (player.shield > 0) {
            player.shield = Math.max(0, player.shield - 4);
          } else {
            player.hp = Math.max(0, player.hp - 5);
          }
        }
      }

      // Check Victory (#1) or Elimination
      const livingRivalsCount = rivals.filter((r) => r.alive).length;
      const aliveTotal = (player.hp > 0 ? 1 : 0) + livingRivalsCount;

      if (player.hp <= 0) {
        player.alive = false;
        celebrateTeleportOut(player.x, player.y, player.z, 0x38bdf8);
        finalizeMatch(livingRivalsCount + 1);
        return;
      }
      if (livingRivalsCount === 0) {
        finalizeMatch(1);
        return;
      }

      // Realtime Broadcast at 10Hz for human friends
      if (liveChannel) {
        broadcastTick += dt;
        if (broadcastTick >= 0.1) {
          broadcastTick = 0;
          void liveChannel.send({
            type: 'broadcast',
            event: 'br_state',
            payload: {
              id: studentRef.current.id,
              name: studentRef.current.name,
              x: player.x,
              y: player.y,
              z: player.z,
              rotY: player.rotY,
              hp: player.hp,
              shield: player.shield,
              alive: player.alive,
              updatedAt: Date.now(),
            } satisfies BrBroadcastState,
          });
        }
      }

      // Anti-Clipping Third-Person Camera behind player
      const desiredDist = 7.4;
      const desiredHeight = 3.85;
      _camOrigin.set(player.x, player.y + 1.75, player.z);
      _camDesired.set(
        player.x + Math.sin(camYaw) * desiredDist,
        player.y + desiredHeight,
        player.z + Math.cos(camYaw) * desiredDist
      );
      _camDir.subVectors(_camDesired, _camOrigin);
      const maxCamDist = _camDir.length();
      if (maxCamDist > 0.01) {
        _camDir.divideScalar(maxCamDist);
        raycaster.set(_camOrigin, _camDir);
        raycaster.far = maxCamDist;
        const hits = raycaster.intersectObjects(cameraBlockers, false);
        if (hits.length > 0 && hits[0].distance < maxCamDist) {
          const safeDist = Math.max(1.8, hits[0].distance - 0.55);
          _camDesired.copy(_camOrigin).addScaledVector(_camDir, safeDist);
        }
      }
      camera.position.lerp(_camDesired, Math.min(1, dt * 10));
      camera.lookAt(player.x, player.y + 1.45, player.z);

      particles.update(dt);
      envRig.updateShadowTarget(player.x, player.y, player.z);
      renderer.render(scene, camera);

      // Sync React HUD at ~8Hz
      hudTick += dt;
      if (hudTick >= 0.12) {
        hudTick = 0;
        const nextThreshold =
          player.level < 5 ? COMBAT_LEVEL_THRESHOLDS[player.level] : COMBAT_LEVEL_THRESHOLDS[4];
        setHud({
          hp: Math.ceil(player.hp),
          maxHp: player.maxHp,
          shield: Math.ceil(player.shield),
          level: player.level,
          combatXp: player.combatXp,
          nextLevelXp: nextThreshold,
          activeWeapon: player.activeWeapon,
          unlockedWeapons: player.unlockedWeapons,
          aliveCount: aliveTotal,
          eliminations: player.eliminations,
          safeZoneSec: Math.ceil(safeZoneTimer),
          safeZoneRadius: Math.round(safeZoneRadius),
          outsideStorm,
          superShotSec: Math.ceil(player.superShotTimer),
          rechargeCooldownSec: Math.ceil(player.rechargeCooldown),
          lockedTargetName: lockedRival ? lockedRival.name : null,
          nearbyCrateId,
          ammo: player.ammo,
        });
      }
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('resize', handleResize);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      boltGeo.dispose();
      plasmaGeo.dispose();
      if (liveChannel && supabase) {
        void supabase.removeChannel(liveChannel);
      }
      soundEngine.stopBgm();
      disposeSceneResources(scene, renderer, envRig.envTexture);
    };
  }, [screen, matchRoster, activeRoom?.code, worldId, difficulty, restartTick, localPlayerInfo]);

  // ===========================================================================
  // SCREEN 1: SETUP (PUBLIC QUEUE OR PRIVATE 4-DIGIT ROOM OR INSTANT PLAY)
  // ===========================================================================
  if (screen === 'setup') {
    return (
      <div className="fixed inset-0 flex items-center justify-center overflow-y-auto bg-gradient-to-b from-slate-950 via-rose-950/35 to-slate-950 p-4">
        <div className="w-full max-w-xl rounded-3xl border border-rose-400/40 bg-slate-900/95 p-5 sm:p-6 shadow-2xl space-y-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-500/20 text-3xl ring-1 ring-rose-400/40">
                🎯
              </span>
              <div>
                <h1 className="font-display text-xl sm:text-2xl font-black text-white">
                  Batalha Royale Edu · Arena Laser
                </h1>
                <p className="text-xs font-semibold text-rose-200/85">
                  Ilha &amp; Vila de Bragança · 10 Jogadores · Paintball de Energia &amp; Escudos BNCC
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onExit}
              className="flex min-h-[38px] items-center gap-1 rounded-xl border border-white/15 bg-slate-800 px-3 py-1.5 text-xs font-bold text-slate-200 hover:bg-slate-700"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Sair
            </button>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-950/70 p-3.5 text-xs text-slate-300 space-y-1.5">
            <p className="font-extrabold text-cyan-300">⚡ Como vencer a Arena Laser:</p>
            <p>• Dispute contra 9 colegas ou Bots de Bragança na Ilha enquanto a Zona Segura diminui a cada 25s.</p>
            <p>• Troque entre <strong>4 armas especiais</strong> (teclas <code>1–4</code> ou HUD): Blaster, Dispersor, Sniper Laser e Canhão de Plasma!</p>
            <p>• Abra <strong>📦 Caixas de Suprimento</strong> ou use <strong>⚡ Recarga Turbo</strong> com desafios de <strong>lógica relâmpago (2–4s)</strong> para liberar novas armas, ganhar <strong>+50 Escudo</strong> e subir até o <strong>Nível 5</strong>!</p>
          </div>

          {/* Instant Solo+Bots Play (outside rooms) */}
          <button
            type="button"
            onClick={() => {
              const seed = Date.now();
              setActiveRoom({ code: 'PUBLIC', isPublic: true, isCreator: true, seed });
              const filled = fillPlayersWithBots([localPlayerInfo], MAX_PLAYERS, worldId, seed);
              soundEngine.playTurboBoost();
              setMatchRoster(filled);
              questionsRightCountRef.current = 0;
              setScreen('playing');
            }}
            className="flex w-full min-h-[52px] items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-400 via-cyan-400 to-sky-400 px-5 py-3 font-display text-sm sm:text-base font-black text-slate-950 shadow-xl hover:brightness-105 active:scale-[0.98]"
          >
            <Bot className="h-5 w-5" />
            <span>🤖 Jogar Agora (Contra Bots)</span>
          </button>

          {/* Public vs Private 4-Digit Lobby */}
          <div className="grid gap-3 sm:grid-cols-2 border-t border-slate-800 pt-4">
            <div className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-slate-950/80 p-3.5">
              <div>
                <div className="flex items-center gap-1.5 text-emerald-300">
                  <Globe className="h-4 w-4" />
                  <span className="font-display text-sm font-extrabold">Sala Pública Online</span>
                </div>
                <p className="mt-1 text-[11px] text-slate-400">
                  Sala aberta sem tempo limite: o anfitrião escolhe quando iniciar a partida!
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setActiveRoom({ code: 'PUBLIC', isPublic: true, isCreator: false, seed: Date.now() });
                  setScreen('lobby');
                }}
                className="mt-3 min-h-[40px] w-full rounded-xl bg-emerald-500 px-3 py-2 text-xs font-black text-slate-950 hover:bg-emerald-400"
              >
                Entrar na Sala Pública
              </button>
            </div>

            <div className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-slate-950/80 p-3.5 space-y-2.5">
              <div>
                <div className="flex items-center gap-1.5 text-sky-300">
                  <KeyRound className="h-4 w-4" />
                  <span className="font-display text-sm font-extrabold">Sala Privada (4 Dígitos)</span>
                </div>
                <div className="mt-2 flex gap-1.5">
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={4}
                    value={roomCodeInput}
                    onChange={(e) => setRoomCodeInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    placeholder="Ex: 5291"
                    className="min-h-[38px] w-full rounded-xl border border-slate-700 bg-slate-900 px-2.5 font-mono text-xs font-bold tracking-widest text-white outline-none focus:border-sky-400"
                  />
                  <button
                    type="button"
                    disabled={roomCodeInput.length !== 4}
                    onClick={() => {
                      setActiveRoom({ code: roomCodeInput, isPublic: false, isCreator: false, seed: Date.now() });
                      setScreen('lobby');
                    }}
                    className="min-h-[38px] shrink-0 rounded-xl bg-sky-500 px-3 text-xs font-black text-slate-950 disabled:opacity-45"
                  >
                    Entrar
                  </button>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  const code = generatePrivateRoomCode();
                  setActiveRoom({ code, isPublic: false, isCreator: true, seed: Date.now() });
                  setScreen('lobby');
                }}
                className="min-h-[38px] w-full rounded-xl border border-cyan-400/50 bg-cyan-500/15 px-3 py-1.5 text-xs font-extrabold text-cyan-200 hover:bg-cyan-400 hover:text-slate-950"
              >
                Criar Sala Privada
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ===========================================================================
  // SCREEN 2: MANUAL HOST WAITING LOBBY + SYNCED 3-2-1-VAI COUNTDOWN
  // ===========================================================================
  if (screen === 'lobby' && activeRoom) {
    const hostId = resolveMatchHostId(lobbyHumans, activeRoom.isCreator ? student.id : undefined);
    const isHost = hostId === student.id;
    const missing = Math.max(0, MAX_PLAYERS - lobbyHumans.length);
    const previewBots =
      isHost && fillWithBots
        ? generateBragancaBots(
            missing,
            worldId,
            lobbyHumans.map((h) => h.name),
            activeRoom.seed
          )
        : [];
    const needsMorePlayers = !fillWithBots && lobbyHumans.length < 2;

    return (
      <div className="fixed inset-0 flex items-center justify-center overflow-y-auto bg-gradient-to-b from-slate-950 via-rose-950/35 to-slate-950 p-4">
        <div className="relative w-full max-w-2xl overflow-hidden rounded-3xl border border-rose-400/40 bg-slate-900/95 p-5 sm:p-6 shadow-2xl space-y-4">
          {/* Synchronized 3-2-1-VAI Overlay */}
          {syncDisplay && (
            <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-slate-950/90 backdrop-blur-md">
              <p className="text-xs font-extrabold uppercase tracking-widest text-rose-300">
                Arena Laser Sincronizada · Preparar!
              </p>
              <div
                key={syncDisplay}
                className={`mt-3 font-display text-7xl sm:text-8xl font-black ${
                  syncDisplay === 'VAI!' ? 'text-emerald-400 scale-110' : 'text-amber-300'
                }`}
              >
                {syncDisplay}
              </div>
              <p className="mt-3 text-xs font-semibold text-slate-300">
                Iniciando a Batalha Royale em todos os dispositivos...
              </p>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold text-rose-300">
                🎯 Sala de Espera · Batalha Royale Edu (até 10 Participantes)
              </p>
              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                {activeRoom.isPublic ? (
                  <h2 className="font-display text-lg sm:text-xl font-black text-white">
                    Sala Pública Aberta
                  </h2>
                ) : (
                  <>
                    <span className="rounded-xl border border-sky-400/50 bg-sky-500/15 px-3 py-1 font-mono text-2xl font-black tracking-[0.22em] text-white">
                      {activeRoom.code}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(activeRoom.code).catch(() => {});
                        setCopiedCode(true);
                        window.setTimeout(() => setCopiedCode(false), 1600);
                      }}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-sky-400/40 bg-slate-800 px-3 py-1.5 text-xs font-bold text-sky-300 hover:bg-slate-700"
                    >
                      {copiedCode ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                      <span>{copiedCode ? 'Copiado!' : 'Copiar Código'}</span>
                    </button>
                  </>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <div className="rounded-xl border border-slate-800 bg-slate-950 px-3 py-1.5 text-center">
                <p className="text-[10px] font-semibold text-slate-400">Conectados</p>
                <p className="font-mono text-sm font-black text-emerald-400 tabular-nums">
                  {lobbyHumans.length}/{MAX_PLAYERS}
                </p>
              </div>
              <div className="rounded-xl border border-rose-400/40 bg-rose-500/15 px-3 py-1.5 text-center">
                <p className="text-[10px] font-semibold text-rose-200">Início</p>
                <p className="text-xs font-black text-white">Manual</p>
              </div>
            </div>
          </div>

          {isHost && (
            <label className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-950/75 px-4 py-3 hover:border-rose-400/40">
              <div className="flex items-center gap-2.5">
                <Bot className="h-4 w-4 shrink-0 text-amber-300" />
                <div>
                  <p className="text-xs font-extrabold text-white">
                    🤖 Completar vagas vazias com Bots
                  </p>
                  <p className="text-[11px] text-slate-400">
                    {fillWithBots
                      ? missing > 0
                        ? `+${missing} Bots de Bragança preencherão a ilha ao iniciar.`
                        : 'Sala cheia de jogadores reais!'
                      : 'Disputa apenas entre os jogadores humanos conectados.'}
                  </p>
                </div>
              </div>
              <input
                type="checkbox"
                checked={fillWithBots}
                onChange={(e) => setFillWithBots(e.target.checked)}
                className="h-5 w-5 rounded border-slate-600 accent-emerald-400"
              />
            </label>
          )}

          <div className="grid max-h-[44dvh] grid-cols-1 gap-2 overflow-y-auto sm:grid-cols-2">
            {lobbyHumans.map((p) => {
              const club = getJerseyConfig(p.equippedJersey);
              const isPlayerHost = p.id === hostId;
              return (
                <div
                  key={p.id}
                  className="flex items-center gap-2.5 rounded-xl border border-cyan-400/50 bg-cyan-950/30 p-2.5"
                >
                  <div
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg font-display text-xs font-black text-white"
                    style={{ backgroundColor: club ? club.primary : p.avatarColor }}
                  >
                    {club ? club.shortTag : p.name.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-extrabold text-white">
                      {p.name} {p.id === student.id ? '(Você)' : ''}
                    </p>
                    <p className="truncate text-[10px] text-slate-400">
                      {p.grade} · {p.school}
                    </p>
                  </div>
                  {isPlayerHost ? (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-amber-400/40 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-black text-amber-300">
                      <Crown className="h-3 w-3" />
                      Anfitrião
                    </span>
                  ) : p.ready ? (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-emerald-400/40 bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-black text-emerald-300">
                      <CheckCircle2 className="h-3 w-3" />
                      Pronto
                    </span>
                  ) : (
                    <span className="text-[10px] font-bold text-slate-400">Na sala</span>
                  )}
                </div>
              );
            })}
            {previewBots.map((b) => {
              const club = getJerseyConfig(b.equippedJersey);
              return (
                <div
                  key={b.id}
                  className="flex items-center gap-2.5 rounded-xl border border-dashed border-slate-700 bg-slate-950/50 p-2.5 opacity-80"
                >
                  <div
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg font-display text-xs font-black text-white"
                    style={{ backgroundColor: club ? club.primary : b.avatarColor }}
                  >
                    {club ? club.shortTag : b.name.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1 truncate text-xs font-bold text-slate-200">
                      <span className="truncate">{b.name}</span>
                      <span className="shrink-0 rounded bg-slate-800 px-1 py-0.5 font-mono text-[9px] font-bold text-amber-300">
                        [BOT]
                      </span>
                    </p>
                    <p className="truncate text-[10px] text-slate-400">
                      {b.grade} · {b.school}
                    </p>
                  </div>
                  <span className="text-[10px] font-bold text-slate-400">Vaga livre</span>
                </div>
              );
            })}
          </div>

          {!isHost && (
            <div className="rounded-xl border border-sky-400/30 bg-sky-500/10 px-4 py-2.5 text-center text-xs font-bold text-sky-200">
              ⏳ Aguardando o anfitrião iniciar a partida...
            </div>
          )}

          {isHost && needsMorePlayers && (
            <p className="text-center text-xs font-semibold text-amber-300">
              Aguarde ao menos 1 amigo entrar ou ative &ldquo;Completar vagas vazias com Bots&rdquo;.
            </p>
          )}

          <div className="flex flex-col-reverse gap-2.5 border-t border-slate-800 pt-3 sm:flex-row sm:justify-between">
            <button
              type="button"
              onClick={() => setScreen('setup')}
              className="min-h-[42px] rounded-xl border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-bold text-slate-200 hover:bg-slate-700"
            >
              Voltar
            </button>

            {isHost ? (
              <button
                type="button"
                disabled={needsMorePlayers || syncTargetMs !== null}
                onClick={handleHostStartLobby}
                className="flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-400 to-cyan-400 px-6 py-2.5 font-display text-xs sm:text-sm font-black text-slate-950 shadow-lg hover:brightness-110 active:scale-[0.98] disabled:opacity-45"
              >
                <Play className="h-4 w-4 fill-current" />
                <span>▶️ Iniciar Partida Agora</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  const next = !myReady;
                  setMyReady(next);
                  soundEngine.playClick();
                  lobbyBridgeRef.current?.setReady(next);
                }}
                className={`flex min-h-[46px] items-center justify-center gap-2 rounded-xl px-5 py-2.5 font-display text-xs sm:text-sm font-black shadow-lg active:scale-[0.98] ${
                  myReady
                    ? 'border border-emerald-400 bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30'
                    : 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                }`}
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>{myReady ? '✅ Pronto! (Cancelar)' : '✅ Estou Pronto'}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ===========================================================================
  // SCREEN 3 & 4: LIVE 3D ARENA + MATCH END MODAL
  // ===========================================================================
  return (
    <div className="fixed inset-0 h-[100dvh] w-screen overflow-hidden bg-slate-950 select-none">
      {/* 3D WebGL Canvas */}
      <div ref={mountRef} className="h-full w-full" />

      {/* Storm Warning Vignette */}
      {hud.outsideStorm && screen === 'playing' && (
        <div className="pointer-events-none fixed inset-0 z-20 border-[6px] border-violet-500/70 bg-violet-600/15 animate-pulse" />
      )}

      {/* TOP HUD */}
      {screen === 'playing' && (
        <div className="pointer-events-none fixed inset-x-0 top-0 z-40 flex flex-col gap-2 p-2.5 sm:p-3.5">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={onExit}
              className="pointer-events-auto flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/20 bg-slate-950/80 px-3 py-1.5 text-xs font-extrabold text-white shadow-lg backdrop-blur-md hover:bg-slate-800"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Praça</span>
            </button>

            {/* Center Match Counters */}
            <div className="flex flex-wrap items-center justify-center gap-2 rounded-2xl border border-white/15 bg-slate-950/85 px-3 py-1.5 text-xs font-black text-white shadow-xl backdrop-blur-md">
              <span className="inline-flex items-center gap-1 text-emerald-300">
                <Users className="h-3.5 w-3.5" />
                Vivos: {hud.aliveCount}/{MAX_PLAYERS}
              </span>
              <span className="text-slate-600">|</span>
              <span className="inline-flex items-center gap-1 text-rose-300">
                <Crosshair className="h-3.5 w-3.5" />
                Eliminações: {hud.eliminations}
              </span>
              <span className="text-slate-600">|</span>
              <span
                className={`inline-flex items-center gap-1 font-mono tabular-nums ${
                  hud.outsideStorm ? 'text-violet-300 animate-pulse' : 'text-sky-300'
                }`}
              >
                <Timer className="h-3.5 w-3.5" />
                Zona: {hud.safeZoneSec}s
              </span>
            </div>

            <button
              type="button"
              onClick={onToggleMute}
              className="pointer-events-auto flex h-9 w-9 items-center justify-center rounded-xl border border-white/20 bg-slate-950/80 text-white backdrop-blur-md hover:bg-slate-800"
              aria-label="Alternar som"
            >
              {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>
          </div>

          {/* PROMINENT TOP-LEFT PLAYER HP / SHIELD / LEVEL / ACTIVE WEAPON PANEL */}
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="pointer-events-auto w-full max-w-[270px] rounded-2xl border border-white/20 bg-slate-950/88 p-2.5 shadow-2xl backdrop-blur-md space-y-1.5">
              {/* ❤️ VIDA: X / MAX (dynamic green / amber / red bar) */}
              <div>
                <div className="flex items-center justify-between text-[11px] font-black">
                  <span className="text-rose-300">❤️ VIDA: {hud.hp} / {hud.maxHp}</span>
                  <span className="font-mono text-amber-300">⭐ NÍVEL {hud.level}</span>
                </div>
                <div className="mt-0.5 h-3 w-full overflow-hidden rounded-full bg-slate-800 ring-1 ring-white/10">
                  <div
                    className={`h-full rounded-full transition-all duration-150 ${
                      hud.hp / Math.max(1, hud.maxHp) > 0.55
                        ? 'bg-gradient-to-r from-emerald-500 to-green-400'
                        : hud.hp / Math.max(1, hud.maxHp) > 0.25
                          ? 'bg-gradient-to-r from-amber-500 to-yellow-400'
                          : 'bg-gradient-to-r from-rose-600 to-red-400 animate-pulse'
                    }`}
                    style={{ width: `${Math.max(0, Math.min(100, (hud.hp / Math.max(1, hud.maxHp)) * 100))}%` }}
                  />
                </div>
              </div>

              {/* 🛡️ ESCUDO: X / 50 */}
              <div>
                <div className="flex items-center justify-between text-[11px] font-black">
                  <span className="text-cyan-300">🛡️ ESCUDO: {hud.shield} / 50</span>
                  <span className="text-[10px] font-extrabold text-sky-200">
                    🔫 {WEAPON_CATALOG.find((w) => w.id === hud.activeWeapon)?.fullName}
                  </span>
                </div>
                <div className="mt-0.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-800 ring-1 ring-white/10">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-cyan-500 to-sky-300 transition-all duration-150"
                    style={{ width: `${Math.max(0, Math.min(100, (hud.shield / 50) * 100))}%` }}
                  />
                </div>
              </div>

              {/* Combat Level Progress Bar (NV.1 -> NV.5) */}
              <div className="flex items-center gap-2 pt-0.5">
                <span className="text-[10px] font-black text-amber-300 shrink-0">
                  NV.{hud.level}{hud.level < 5 ? `→${hud.level + 1}` : ' MAX'}
                </span>
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-800">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-amber-400 to-yellow-300 transition-all"
                    style={{
                      width:
                        hud.level >= 5
                          ? '100%'
                          : `${Math.min(
                              100,
                              Math.max(
                                4,
                                ((hud.combatXp - COMBAT_LEVEL_THRESHOLDS[hud.level - 1]) /
                                  Math.max(
                                    1,
                                    hud.nextLevelXp - COMBAT_LEVEL_THRESHOLDS[hud.level - 1]
                                  )) *
                                  100
                              )
                            )}%`,
                    }}
                  />
                </div>
                <span className="font-mono text-[10px] font-bold text-emerald-300">
                  +{Math.round((hud.level - 1) * 15)}% DMG
                </span>
              </div>
            </div>

            {/* Compact Switchable Weapon Hotbar [1] Blaster [2] Dispersor [3] Laser [4] Plasma */}
            <div className="pointer-events-auto flex flex-wrap items-center justify-end gap-1.5">
              {WEAPON_CATALOG.map((w) => {
                const unlocked = hud.unlockedWeapons.includes(w.id);
                const equipped = hud.activeWeapon === w.id;
                return (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => {
                      weaponSelectRequestRef.current = w.id;
                    }}
                    className={`flex min-h-[36px] items-center gap-1 rounded-xl border px-2.5 py-1 text-[11px] font-black shadow-lg backdrop-blur-md transition active:scale-95 ${
                      equipped
                        ? `${w.cssBadge} ring-2 ring-white/80`
                        : unlocked
                          ? 'border-white/20 bg-slate-950/80 text-slate-200 hover:bg-slate-800'
                          : 'border-slate-800 bg-slate-950/60 text-slate-500 opacity-70'
                    }`}
                  >
                    <span className="font-mono text-[10px] opacity-80">[{w.keyNum}]</span>
                    <span>{w.shortName}</span>
                    {!unlocked && <span className="text-[9px]">🔒</span>}
                  </button>
                );
              })}

              {hud.superShotSec > 0 && (
                <span className="inline-flex items-center gap-1 rounded-xl bg-gradient-to-r from-cyan-500/30 to-fuchsia-500/30 px-2.5 py-1.5 text-[11px] font-black text-cyan-200 ring-1 ring-cyan-400/50">
                  <Zap className="h-3.5 w-3.5 text-yellow-300" />
                  TURBO {hud.superShotSec}s
                </span>
              )}

              {hud.lockedTargetName && (
                <span className="inline-flex items-center gap-1 rounded-xl bg-rose-500/30 px-2.5 py-1.5 text-[11px] font-black text-rose-100 ring-1 ring-rose-400/50">
                  🎯 {hud.lockedTargetName}
                </span>
              )}
            </div>
          </div>

          {/* ⬆️ LEVEL UP! NÍVEL X Banner */}
          {levelUpBanner && (
            <div className="mx-auto rounded-2xl border-2 border-amber-300 bg-gradient-to-r from-amber-500/95 via-yellow-400/95 to-orange-500/95 px-5 py-2 text-center shadow-2xl animate-bounce">
              <p className="font-display text-base sm:text-lg font-black text-slate-950">
                ⬆️ LEVEL UP! NÍVEL {levelUpBanner}
              </p>
              <p className="text-[11px] font-extrabold text-slate-900">
                +25 Vida Máx · +30 HP · +{Math.round((levelUpBanner - 1) * 15)}% Dano das Armas!
              </p>
            </div>
          )}

          {toast && (
            <div
              className={`mx-auto rounded-2xl border px-4 py-2 text-xs font-black shadow-xl backdrop-blur-md ${
                toast.tone === 'good'
                  ? 'border-emerald-400/60 bg-emerald-950/90 text-emerald-200'
                  : toast.tone === 'bad'
                    ? 'border-rose-400/60 bg-rose-950/90 text-rose-200'
                    : 'border-sky-400/60 bg-slate-900/90 text-sky-200'
              }`}
            >
              {toast.text}
            </div>
          )}
        </div>
      )}

      {/* SECONDARY SKILLS IN COMPACT MID-RIGHT VERTICAL COLUMN (ZERO OVERLAP WITH SHOOT) */}
      {screen === 'playing' && !activeQuestion && (
        <>
          <div
            className="pointer-events-auto fixed z-40 flex flex-col items-end gap-2"
            style={{
              bottom: 'calc(195px + env(safe-area-inset-bottom))',
              right: '14px',
            }}
          >
            {/* Open Nearby Loot Crate Prompt */}
            {hud.nearbyCrateId && (
              <button
                type="button"
                onClick={() => openMathBoostQuestion('crate', hud.nearbyCrateId || undefined)}
                className="flex min-h-[40px] items-center gap-1.5 rounded-2xl border-2 border-amber-300 bg-gradient-to-r from-amber-400 to-yellow-300 px-3.5 py-1.5 font-display text-[11px] font-black text-slate-950 shadow-2xl animate-bounce"
              >
                <PackageOpen className="h-4 w-4" />
                <span>📦 Abrir Caixa</span>
              </button>
            )}

            {/* Turbo Shield & Super-Shot Recharge Button (10s Cooldown) */}
            <button
              type="button"
              disabled={hud.rechargeCooldownSec > 0}
              onClick={() => openMathBoostQuestion('recharge')}
              className="flex min-h-[40px] items-center gap-1.5 rounded-2xl border border-cyan-300/60 bg-gradient-to-r from-cyan-500 to-violet-500 px-3 py-1.5 font-display text-[11px] font-black text-white shadow-xl transition hover:brightness-110 active:scale-95 disabled:opacity-50"
            >
              <Zap className="h-3.5 w-3.5 text-yellow-300" />
              <span>
                {hud.rechargeCooldownSec > 0
                  ? `⚡ Escudo (${hud.rechargeCooldownSec}s)`
                  : '⚡ Escudo / Recarga'}
              </span>
            </button>
          </div>

          {/* PRIMARY SHOOT BUTTON ISOLATED AT BOTTOM-RIGHT SAFE ZONE */}
          <button
            type="button"
            style={{
              bottom: 'calc(108px + env(safe-area-inset-bottom))',
              right: '16px',
            }}
            onPointerDown={(e) => {
              e.preventDefault();
              shootActionRef.current = true;
            }}
            onClick={() => {
              shootActionRef.current = true;
            }}
            className={`pointer-events-auto fixed z-40 flex h-16 w-28 items-center justify-center gap-1.5 rounded-2xl border-2 font-display text-sm font-black shadow-2xl transition active:scale-90 touch-none ${
              hud.superShotSec > 0
                ? 'border-cyan-200 bg-gradient-to-r from-cyan-400 via-sky-400 to-fuchsia-400 text-slate-950'
                : 'border-rose-300 bg-gradient-to-r from-rose-500 to-orange-500 text-white'
            }`}
          >
            <Crosshair className="h-5 w-5" />
            <span>ATIRAR</span>
          </button>
        </>
      )}

      {/* Mobile Joystick (Jump hidden because Shoot button is on right; Space still jumps on desktop!) */}
      {screen === 'playing' && !activeQuestion && (
        <MobileControls
          inputRef={mobileInputRef}
          hideJumpButton
          hideCameraButton
        />
      )}

      {/* BNCC MATH QUESTION MODAL (LOOT CRATE / TURBO SHIELD RECHARGE) */}
      {activeQuestion && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-3xl border-2 border-cyan-400/60 bg-slate-900 p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500/20 px-2.5 py-1 text-xs font-black text-cyan-200">
                <Sparkles className="h-3.5 w-3.5 text-yellow-300" />
                {activeQuestion.source === 'crate'
                  ? '📦 Caixa de Suprimento BNCC'
                  : '⚡ Recarga Turbo + Escudo Holográfico'}
              </span>
              <span className="text-[11px] font-bold text-slate-400">
                {activeQuestion.question.topic}
              </span>
            </div>

            <p className="font-display text-lg font-black text-white leading-snug">
              {activeQuestion.question.prompt}
            </p>

            <div className="grid gap-2.5">
              {activeQuestion.question.options.map((opt, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => handleAnswerMathBoost(idx)}
                  className="flex min-h-[48px] items-center gap-3 rounded-2xl border border-slate-700 bg-slate-950 px-4 py-3 text-left text-sm font-extrabold text-white transition hover:border-cyan-400 hover:bg-cyan-500/15 active:scale-[0.98]"
                >
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-cyan-500/20 font-mono text-xs font-black text-cyan-300">
                    {['A', 'B', 'C'][idx]}
                  </span>
                  <span>{opt}</span>
                </button>
              ))}
            </div>

            <p className="text-center text-[11px] font-semibold text-emerald-300">
              Acerte o desafio relâmpago para ganhar +50 Escudo, +45 XP de Nível, nova Arma e Super-Disparo por 12s!
            </p>
          </div>
        </div>
      )}

      {/* MATCH END SUMMARY MODAL */}
      {screen === 'finished' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-md">
          <div className="w-full max-w-md rounded-3xl border-2 border-amber-400/50 bg-slate-900 p-6 text-center shadow-2xl space-y-5">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-400/20 text-4xl ring-2 ring-amber-400/40">
              {summary.placement === 1 ? '🏆' : summary.placement <= 3 ? '🥈' : '🎯'}
            </div>

            <div>
              <p className="text-xs font-black uppercase tracking-wider text-amber-300">
                Colocação Final: #{summary.placement} de {MAX_PLAYERS}
              </p>
              <h2 className="mt-1 font-display text-2xl font-black text-white">
                {summary.placement === 1
                  ? 'Vitória Royale em Bragança!'
                  : summary.placement <= 3
                    ? 'Pódio na Arena Laser!'
                    : 'Teleportado para a Arquibancada!'}
              </h2>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div className="rounded-2xl border border-slate-800 bg-slate-950 p-3">
                <p className="text-[10px] font-bold text-slate-400">Eliminações</p>
                <p className="mt-1 font-mono text-lg font-black text-rose-300">
                  {summary.eliminations}
                </p>
              </div>
              <div className="rounded-2xl border border-slate-800 bg-slate-950 p-3">
                <p className="text-[10px] font-bold text-slate-400">XP Ganho</p>
                <p className="mt-1 font-mono text-lg font-black text-emerald-400">
                  +{summary.xp}
                </p>
              </div>
              <div className="rounded-2xl border border-slate-800 bg-slate-950 p-3">
                <p className="text-[10px] font-bold text-slate-400">BloxCoins</p>
                <p className="mt-1 flex items-center justify-center gap-1 font-mono text-lg font-black text-amber-300">
                  <Coins className="h-4 w-4" />+{summary.coins}
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-2.5 sm:flex-row">
              <button
                type="button"
                onClick={onExit}
                className="flex-1 min-h-[46px] rounded-xl border border-slate-700 bg-slate-800 px-4 py-2.5 text-xs font-black text-slate-200 hover:bg-slate-700"
              >
                Voltar à Praça
              </button>
              <button
                type="button"
                onClick={() => {
                  const seed = Date.now();
                  const filled = fillPlayersWithBots(
                    [localPlayerInfo],
                    MAX_PLAYERS,
                    worldId,
                    seed
                  );
                  setMatchRoster(filled);
                  questionsRightCountRef.current = 0;
                  setRestartTick((t) => t + 1);
                  setScreen('playing');
                }}
                className="flex flex-1 min-h-[46px] items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-400 to-cyan-400 px-4 py-2.5 font-display text-xs font-black text-slate-950 shadow-lg hover:brightness-110"
              >
                <RotateCcw className="h-4 w-4" />
                <span>Jogar Novamente</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
