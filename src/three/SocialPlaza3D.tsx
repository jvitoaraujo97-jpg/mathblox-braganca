import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  Camera,
  Car,
  CheckCircle2,
  Coins,
  DoorOpen,
  Flame,
  Footprints,
  Gamepad2,
  LogOut,
  Maximize2,
  Menu,
  MessageSquare,
  Minimize2,
  Navigation,
  Package,
  ShoppingBag,
  Sliders,
  Smile,
  Swords,
  Target,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  X,
  XCircle,
} from 'lucide-react';
import { soundEngine } from '../audio/soundEngine';
import { AudioSettingsModal } from '../components/AudioSettingsModal';
import { ModeLoadingSplash } from '../components/LoadingSplash';
import { MobileControls, MobileInputState } from '../components/MobileControls';
import {
  getWheelSnapshot,
  subscribeDailyWheel,
} from '../data/dailyWheel';
import {
  countClaimableDailyMissions,
  subscribeDailyMissions,
} from '../data/missionsAndTitles';
import { getQuestionsForMode } from '../data/questionEngine';
import {
  animateAvatarRig,
  applyCosmeticsToAvatar,
  AvatarRig,
  createAvatarRig,
} from '../game/avatarBuilder';
import {
  computeAppearanceHash,
  computeAuraLevel,
  PlazaPresenceManager,
  updatePresenceAppearance,
} from '../services/presenceService';
import { buildPlazaWheelTotem } from './plazaWheelTotem';
import { logQuestionAttempt } from '../services/researchTelemetry';
import {
  AvatarEmote,
  GameModeType,
  MathQuestion,
  MovementStyle,
  OnlinePlayerPresence,
  StudentProfile,
} from '../types/game';
import { buildCosmeticRig } from './cosmeticBuilder';
import { buildFlagpoleMonument } from './flagBuilder';
import {
  createPbrRenderer,
  disposeSceneResources,
  getGraphicsQuality,
  GraphicsQuality,
  isSoftwareGl,
  ParticlePool,
  setupTropicalEnvironment,
  subscribeGraphicsQuality,
} from './graphicsEngine';
import { getJerseyConfig } from './jerseyBuilder';
import {
  buildPlazaExpansion,
  DELIVERY_DESTINATIONS,
  DeliveryDestination,
  EXPANDED_MAP_BOUNDS,
  EXPANSION_VEHICLES,
} from './plazaExpansion';
import { KnockablePropSystem } from './knockableProps';
import { buildPlazaPlayground } from './plazaPlayground';
import { buildPlazaVendors } from './plazaVendors';
import { createFlora, FloraPlacement } from './regionalFlora';
import { createTiledPbrTextures } from './textureFactory';
import {
  animateKartRig,
  createKartRig,
  isMotorcycleStyle,
  KartRig,
  VehicleModelStyle,
} from './vehicleBuilder';

type PlazaCameraMode = 'angular' | 'aerial' | 'action';

const CAMERA_MODE_LABELS: Record<PlazaCameraMode, string> = {
  angular: 'Angular',
  aerial: 'Aérea',
  action: 'Ação',
};

interface NearbyPortalInfo {
  id:
    | 'obby'
    | 'survival'
    | 'turbo_race'
    | 'vehicle_rally'
    | 'multiplayer'
    | 'penalty'
    | 'caete_boat'
    | 'rising_tide'
    | 'math_runner'
    | 'prop_hunt'
    | 'treasure_hunt'
    | 'battle_royale'
    | 'wheel'
    | 'shop';
  title: string;
  subtitle: string;
  colorHex: string;
}

interface SocialPlaza3DProps {
  student: StudentProfile;
  allStudents: StudentProfile[];
  onEnterGameMode: (mode: GameModeType) => void;
  onOpenModes: () => void;
  onOpenShop: () => void;
  onOpenRanking: () => void;
  onOpenMultiplayer: () => void;
  onOpenMissions: () => void;
  onOpenWheel: () => void;
  onLogout: () => void;
  onUpdateStudent: (updated: StudentProfile) => void;
}

interface PlazaCollider {
  x: number;
  y: number; // center Y
  z: number;
  w: number;
  h: number;
  d: number;
  blockPlayer: boolean;
}

interface PlacedPropRecord {
  x: number;
  z: number;
  radius: number;
}

interface PlazaVehicleDef {
  id: string;
  name: string;
  style: VehicleModelStyle;
  primaryHex: string;
  secondaryHex: string;
  spawnX: number;
  spawnZ: number;
  spawnRotY: number;
}

const PLAZA_VEHICLES: PlazaVehicleDef[] = [
  {
    id: 'moto_street_red',
    name: 'Moto Street Vermelha/Preta',
    style: 'moto_street',
    primaryHex: '#dc2626',
    secondaryHex: '#0f172a',
    spawnX: 6.0,
    spawnZ: -34.5,
    spawnRotY: 0,
  },
  {
    id: 'moto_emerald_street',
    name: 'Moto Street Verde Esmeralda',
    style: 'moto_street',
    primaryHex: '#10b981',
    secondaryHex: '#064e3b',
    spawnX: 34.5,
    spawnZ: 6.5,
    spawnRotY: -Math.PI / 2,
  },
  {
    id: 'veh_sport_blue',
    name: 'Kart Esportivo Azul',
    style: 'sport_kart',
    primaryHex: '#0284c7',
    secondaryHex: '#38bdf8',
    spawnX: -12.0,
    spawnZ: 34.5,
    spawnRotY: Math.PI / 2,
  },
  {
    id: 'veh_buggy_orange',
    name: 'Buggy Praiano Laranja',
    style: 'beach_buggy',
    primaryHex: '#f97316',
    secondaryHex: '#facc15',
    spawnX: 12.0,
    spawnZ: 34.5,
    spawnRotY: -Math.PI / 2,
  },
  {
    id: 'veh_jeep_green',
    name: 'Mini-Jeep Urbano Verde',
    style: 'urban_jeep',
    primaryHex: '#16a34a',
    secondaryHex: '#4ade80',
    spawnX: 34.5,
    spawnZ: 12.0,
    spawnRotY: 0,
  },
  {
    id: 'veh_turbo_red',
    name: 'Kart Turbo Vermelho',
    style: 'turbo_kart',
    primaryHex: '#dc2626',
    secondaryHex: '#facc15',
    spawnX: -34.5,
    spawnZ: 12.0,
    spawnRotY: 0,
  },
  ...EXPANSION_VEHICLES,
];

const DAILY_AURA_COINS_KEY = 'mathblox_daily_aura_coins_v6';
const DAILY_AURA_MAX_COINS = 100;

function getDailyFarmedCoins(studentId: string): number {
  try {
    const today = new Date().toISOString().slice(0, 10);
    const raw = localStorage.getItem(`${DAILY_AURA_COINS_KEY}_${studentId}_${today}`);
    return raw ? Math.min(DAILY_AURA_MAX_COINS, parseInt(raw, 10) || 0) : 0;
  } catch {
    return 0;
  }
}

function addDailyFarmedCoins(studentId: string, delta: number): number {
  try {
    const today = new Date().toISOString().slice(0, 10);
    const current = getDailyFarmedCoins(studentId);
    const next = Math.min(DAILY_AURA_MAX_COINS, current + delta);
    localStorage.setItem(`${DAILY_AURA_COINS_KEY}_${studentId}_${today}`, String(next));
    return next - current;
  } catch {
    return delta;
  }
}

const EMOTE_BUTTONS: { id: NonNullable<AvatarEmote>; label: string }[] = [
  { id: 'wave', label: '👋 Acenar' },
  { id: 'salute', label: '🫡 Continência' },
  { id: 'goal', label: '⚽ Comemorar Gol' },
  { id: 'dance', label: '🕺 Dançar' },
  { id: 'trophy', label: '🏆 Troféu' },
];

const MOVEMENT_STYLE_OPTIONS: { id: MovementStyle; label: string }[] = [
  { id: 'classic', label: '🚶 Clássico' },
  { id: 'ninja', label: '🥷 Ninja' },
  { id: 'levitate', label: '🛸 Flutuar' },
  { id: 'champion', label: '👑 Campeão' },
];

// 5.1. Lista atualizada de Frases Rápidas na Praça Online (v10.0)
const QUICK_CHAT_PHRASES = [
  'Obrigado, meu prefeito! 🫡🏛️',
  'Fá! 🎺💥',
  'Feijão com farinha! 🍽️🔥',
  'Six seven! 🤷♂️6️⃣7️⃣',
  'Aura +1000! ⚡😎',
  'Tô farmando aura! 🌀',
  'Absolute Cinema! 🙌🎬',
  'Bora pra Praia de Ajuruteua! 🏖️',
  'GG! Mandou bem demais! 👏',
];

const CLASSMATE_JERSEYS = [
  'bragantino_pa',
  'remo',
  'paysandu',
  'flamengo',
  'corinthians',
  'palmeiras',
  'sao_paulo',
  'vasco',
];

function getAuraLevel(auraPower = 0): number {
  return Math.max(1, Math.floor(auraPower / 10) + 1);
}

function createBillboardTexture(
  name: string,
  grade: string,
  _school: string,
  _auraPower = 0,
  isFarming = false,
  equippedTitle?: string | null
): THREE.CanvasTexture {
  const hasTitle = Boolean(equippedTitle && equippedTitle.trim());
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 72;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = isFarming ? 'rgba(8, 47, 73, 0.88)' : 'rgba(15, 23, 42, 0.82)';
  ctx.beginPath();
  ctx.roundRect(6, 8, 372, 56, 20);
  ctx.fill();
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = isFarming ? '#00f5d4' : hasTitle ? '#facc15' : '#38bdf8';
  ctx.stroke();

  let badgePrefix = '';
  if (isFarming) {
    badgePrefix = '⚡ ';
  } else if (hasTitle) {
    const firstToken = equippedTitle!.trim().split(' ')[0];
    badgePrefix = firstToken.length <= 4 ? `${firstToken} ` : '⭐ ';
  }

  const shortName = name.trim().slice(0, 14);
  const shortGrade = grade.replace(' Ano', '').trim();
  const compactLine = `${badgePrefix}${shortName} · ${shortGrade}`;

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 24px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(compactLine.slice(0, 26), 192, 37);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSpeechBubbleTexture(message: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 140;
  const ctx = canvas.getContext('2d')!;

  const isFaMeme = message.includes('Fá!');
  ctx.fillStyle = isFaMeme ? '#fef08a' : '#ffffff';
  ctx.beginPath();
  ctx.roundRect(12, 10, 488, 96, 26);
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = isFaMeme ? '#dc2626' : '#0f172a';
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(238, 106);
  ctx.lineTo(256, 134);
  ctx.lineTo(274, 106);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = isFaMeme ? '#991b1b' : '#0f172a';
  ctx.font = isFaMeme ? '900 32px sans-serif' : '800 24px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(message.slice(0, 36), 256, 66);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createPortalSignTexture(
  title: string,
  subtitle: string,
  hexColor: string
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;

  // Fundo sólido escuro #0F172A de alto contraste
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(0, 0, 512, 192);

  // Brilho suave de fundo no topo com a cor do portal
  const glowGrad = ctx.createLinearGradient(0, 0, 0, 192);
  glowGrad.addColorStop(0, `${hexColor}26`);
  glowGrad.addColorStop(0.55, 'rgba(15, 23, 42, 0)');
  glowGrad.addColorStop(1, `${hexColor}1f`);
  ctx.fillStyle = glowGrad;
  ctx.fillRect(10, 10, 492, 172);

  // Borda externa luminosa na cor do portal + filete interno branco
  ctx.save();
  ctx.shadowColor = hexColor;
  ctx.shadowBlur = 14;
  ctx.lineWidth = 10;
  ctx.strokeStyle = hexColor;
  ctx.strokeRect(8, 8, 496, 176);
  ctx.restore();

  ctx.lineWidth = 2.5;
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.strokeRect(18, 18, 476, 156);

  // Título grande em negrito branco de altíssimo contraste (ícone + nome do modo)
  let fontSize = 40;
  ctx.font = `900 ${fontSize}px sans-serif`;
  while (ctx.measureText(title).width > 452 && fontSize > 22) {
    fontSize -= 2;
    ctx.font = `900 ${fontSize}px sans-serif`;
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.85)';
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 2;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(title, 256, 78);
  ctx.restore();

  // Subtítulo nítido na cor luminosa do portal / branco suave
  let subSize = 25;
  ctx.font = `800 ${subSize}px sans-serif`;
  while (ctx.measureText(subtitle).width > 452 && subSize > 16) {
    subSize -= 1;
    ctx.font = `800 ${subSize}px sans-serif`;
  }
  ctx.fillStyle = hexColor;
  ctx.fillText(subtitle, 256, 138);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createWideEntranceSignTexture(
  title: string,
  subtitle: string,
  borderColor: string
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const padding = 64;
  const maxTextWidth = canvas.width - padding * 2;

  const grad = ctx.createLinearGradient(0, 0, 1024, 256);
  grad.addColorStop(0, '#0f172a');
  grad.addColorStop(0.5, '#1e3a8a');
  grad.addColorStop(1, '#0f172a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 256);

  ctx.lineWidth = 12;
  ctx.strokeStyle = borderColor;
  ctx.strokeRect(10, 10, 1004, 236);

  ctx.lineWidth = 4;
  ctx.strokeStyle = '#ffffff';
  ctx.strokeRect(24, 24, 976, 208);

  let titleSize = 58;
  ctx.font = `900 ${titleSize}px sans-serif`;
  while (ctx.measureText(title).width > maxTextWidth && titleSize > 28) {
    titleSize -= 2;
    ctx.font = `900 ${titleSize}px sans-serif`;
  }
  ctx.fillStyle = '#fde047';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 512, 104);

  let subSize = 32;
  ctx.font = `700 ${subSize}px sans-serif`;
  while (ctx.measureText(subtitle).width > maxTextWidth && subSize > 18) {
    subSize -= 2;
    ctx.font = `700 ${subSize}px sans-serif`;
  }
  ctx.fillStyle = '#f8fafc';
  ctx.fillText(subtitle, 512, 178);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Bandeiras oficiais (Brasil, Pará e Bragança-PA) extraídas para src/three/flagBuilder.ts

function createStripedAwningTexture(colorA: string, colorB: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const stripes = 8;
  const w = canvas.width / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? colorA : colorB;
    ctx.fillRect(i * w, 0, w, canvas.height);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createHologramGridTexture(hexColor: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, 256, 256);
  ctx.fillStyle = hexColor;
  ctx.globalAlpha = 0.25;
  ctx.fillRect(0, 0, 256, 256);

  ctx.globalAlpha = 0.85;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 3;
  for (let y = 0; y < 256; y += 32) {
    ctx.beginPath();
    for (let x = 0; x <= 256; x += 16) {
      const wy = y + Math.sin((x / 256) * Math.PI * 2) * 6;
      if (x === 0) ctx.moveTo(x, wy);
      else ctx.lineTo(x, wy);
    }
    ctx.stroke();
  }

  ctx.globalAlpha = 0.45;
  ctx.strokeStyle = hexColor;
  ctx.lineWidth = 2;
  for (let x = 0; x < 256; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 256);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createTop3TotemTexture(top3: StudentProfile[]): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 512, 512);
  ctx.lineWidth = 12;
  ctx.strokeStyle = '#facc15';
  ctx.strokeRect(10, 10, 492, 492);

  ctx.fillStyle = '#facc15';
  ctx.font = '900 36px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('🏆 TOP 3 DA TURMA', 256, 72);

  const medals = ['🥇 1º', '🥈 2º', '🥉 3º'];
  top3.slice(0, 3).forEach((s, idx) => {
    const y = 165 + idx * 115;
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(34, y - 48, 444, 88);

    ctx.fillStyle = idx === 0 ? '#facc15' : idx === 1 ? '#e2e8f0' : '#f97316';
    ctx.font = '900 28px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`${medals[idx]} ${s.name.slice(0, 14)}`, 52, y - 6);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 20px sans-serif';
    ctx.fillText(`${s.grade} • ${s.school.slice(0, 16)}`, 52, y + 24);

    ctx.fillStyle = '#34d399';
    ctx.font = '900 26px monospace';
    ctx.textAlign = 'right';
    ctx.fillText(`${s.xp} XP`, 460, y + 8);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function SocialPlaza3D({
  student,
  allStudents,
  onEnterGameMode,
  onOpenModes,
  onOpenShop,
  onOpenRanking,
  onOpenMultiplayer,
  onOpenMissions,
  onOpenWheel,
  onLogout,
  onUpdateStudent,
}: SocialPlaza3DProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const [graphicsQuality, setGraphicsQualityState] = useState<GraphicsQuality>(() =>
    getGraphicsQuality()
  );
  const [onlinePeers, setOnlinePeers] = useState<OnlinePlayerPresence[]>([]);
  const [rotateCameraSignal, setRotateCameraSignal] = useState(0);
  const [cameraMode, setCameraMode] = useState<PlazaCameraMode>('angular');
  const cameraModeRef = useRef<PlazaCameraMode>('angular');
  cameraModeRef.current = cameraMode;
  const cameraResetRequestRef = useRef(false);
  const [sceneReady, setSceneReady] = useState(false);

  const [isPortrait, setIsPortrait] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerHeight > window.innerWidth : false
  );
  const isPortraitRef = useRef<boolean>(isPortrait);
  isPortraitRef.current = isPortrait;

  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [muted, setMuted] = useState<boolean>(() => soundEngine.muted);
  const [nearbyPortal, setNearbyPortal] = useState<NearbyPortalInfo | null>(null);

  const [showChatMenu, setShowChatMenu] = useState(false);
  const [socialDrawerOpen, setSocialDrawerOpen] = useState(false);
  const [plazaMenuOpen, setPlazaMenuOpen] = useState(false);
  const [audioModalOpen, setAudioModalOpen] = useState(false);
  const [activeEmote, setActiveEmote] = useState<AvatarEmote>(null);
  const [activeChatMsg, setActiveChatMsg] = useState<string | null>(null);
  const [isFarmingAura, setIsFarmingAura] = useState(false);
  const [auraToast, setAuraToast] = useState<string | null>(null);
  const [dailyAuraCoins, setDailyAuraCoins] = useState(() => getDailyFarmedCoins(student.id));
  const [claimableMissions, setClaimableMissions] = useState(() =>
    countClaimableDailyMissions(student.id)
  );
  const [wheelSpinsLeft, setWheelSpinsLeft] = useState(
    () => getWheelSnapshot(student.id).remainingSpins
  );

  useEffect(() => {
    setWheelSpinsLeft(getWheelSnapshot(student.id).remainingSpins);
    return subscribeDailyWheel(() => {
      setWheelSpinsLeft(getWheelSnapshot(student.id).remainingSpins);
    });
  }, [student.id]);

  useEffect(() => subscribeGraphicsQuality(setGraphicsQualityState), []);
  useEffect(
    () =>
      soundEngine.subscribe((s) => {
        setMuted(s.muted);
      }),
    []
  );
  useEffect(
    () =>
      subscribeDailyMissions(() => {
        setClaimableMissions(countClaimableDailyMissions(student.id));
      }),
    [student.id]
  );

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    const onOrientOrResize = () => {
      const portrait = window.innerHeight > window.innerWidth;
      isPortraitRef.current = portrait;
      setIsPortrait(portrait);
    };
    document.addEventListener('fullscreenchange', onFsChange);
    window.addEventListener('resize', onOrientOrResize);
    window.addEventListener('orientationchange', onOrientOrResize);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      window.removeEventListener('resize', onOrientOrResize);
      window.removeEventListener('orientationchange', onOrientOrResize);
    };
  }, []);

  const handleCycleCameraMode = () => {
    setCameraMode((prev) => {
      const next: PlazaCameraMode =
        prev === 'angular' ? 'aerial' : prev === 'aerial' ? 'action' : 'angular';
      cameraModeRef.current = next;
      return next;
    });
    cameraResetRequestRef.current = true;
  };

  const handleToggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      } else {
        setAuraToast('⛶ Modo tela cheia imersiva ativo!');
        window.setTimeout(() => setAuraToast(null), 2200);
      }
    } catch {
      setAuraToast('⛶ Tela cheia não suportada neste navegador.');
      window.setTimeout(() => setAuraToast(null), 2200);
    }
  };

  const handleToggleMute = () => {
    const nextMuted = soundEngine.toggleMuteAll();
    setMuted(nextMuted);
  };

  const equippedClub = useMemo(
    () => getJerseyConfig(student.equippedJersey),
    [student.equippedJersey]
  );

  // Vehicle Driving & Bragança Express Delivery State
  const [nearbyVehicle, setNearbyVehicle] = useState<PlazaVehicleDef | null>(null);
  const [drivingVehicleId, setDrivingVehicleId] = useState<string | null>(null);
  const drivingVehicleIdRef = useRef<string | null>(null);
  drivingVehicleIdRef.current = drivingVehicleId;

  const [activeDelivery, setActiveDelivery] = useState<DeliveryDestination | null>(null);
  const activeDeliveryRef = useRef<DeliveryDestination | null>(null);
  activeDeliveryRef.current = activeDelivery;

  const [deliveryDistMeters, setDeliveryDistMeters] = useState<number | null>(null);
  const [deliveryQuiz, setDeliveryQuiz] = useState<{
    dest: DeliveryDestination;
    question: MathQuestion;
    shownAtMs: number;
    answeredIdx: number | null;
  } | null>(null);
  const deliveryQuizOpenRef = useRef(false);
  deliveryQuizOpenRef.current = Boolean(deliveryQuiz);

  const pendingCoinsRef = useRef<number>(0);

  const driveControlsRef = useRef<{ throttle: boolean; brakeReverse: boolean }>({
    throttle: false,
    brakeReverse: false,
  });

  // Motorcycle "Dar Grau" (Wheelie) state & ref
  const [wheelieTimerSec, setWheelieTimerSec] = useState<number>(0);
  const [wheelieHoldingUi, setWheelieHoldingUi] = useState<boolean>(false);
  const wheeliePressedRef = useRef<boolean>(false);

  // Meme "Fá!" 3D visual pulse trigger
  const faBurstUntilRef = useRef<number>(0);

  // Quick 1-click micro math spark while farming aura
  const [microSpark, setMicroSpark] = useState<{
    prompt: string;
    options: [number, number];
    correctIdx: 0 | 1;
  } | null>(null);

  const mobileInputRef = useRef<MobileInputState>({
    moveX: 0,
    moveY: 0,
    jumpPressed: false,
    cameraYawDelta: 0,
  });

  const cameraYawTargetRef = useRef(0);
  useEffect(() => {
    if (rotateCameraSignal > 0) {
      cameraYawTargetRef.current += Math.PI / 2;
    }
  }, [rotateCameraSignal]);

  const top3Students = useMemo(
    () => [...allStudents].sort((a, b) => b.xp - a.xp).slice(0, 3),
    [allStudents]
  );

  const simulatedClassmates = useMemo(
    () => allStudents.filter((s) => s.id !== student.id).slice(0, 5),
    [allStudents, student.id]
  );

  const top3StudentsRef = useRef(top3Students);
  top3StudentsRef.current = top3Students;
  const simulatedClassmatesRef = useRef(simulatedClassmates);
  simulatedClassmatesRef.current = simulatedClassmates;

  // In-place live updaters so coin/mission/ranking/cosmetic changes NEVER reset the 3D scene
  const rebuildLocalCosmeticsRef = useRef<
    ((
      color: string,
      hat: string | null,
      jersey: string | null,
      back: string | null,
      aura: string | null
    ) => void) | null
  >(null);
  const updateTop3TotemRef = useRef<((list: StudentProfile[]) => void) | null>(null);

  useEffect(() => {
    rebuildLocalCosmeticsRef.current?.(
      student.avatarColor,
      student.equippedHat,
      student.equippedJersey ?? null,
      student.equippedBack ?? null,
      student.equippedAura ?? null
    );
    // Immediately push updated 4-slot cosmetics to Supabase Presence + 'avatar_appearance' broadcast
    presenceManagerRef.current?.updateAppearance(student);
    updatePresenceAppearance(student);
  }, [
    student.avatarColor,
    student.equippedHat,
    student.equippedJersey,
    student.equippedBack,
    student.equippedAura,
    student.equippedTitle,
    student.auraPower,
  ]);

  useEffect(() => {
    updateTop3TotemRef.current?.(top3Students);
  }, [top3Students]);

  const presenceManagerRef = useRef<PlazaPresenceManager | null>(null);
  const emoteRef = useRef<{ emote: AvatarEmote; until: number }>({ emote: null, until: 0 });
  const chatRef = useRef<{ msg: string | null; until: number }>({ msg: null, until: 0 });
  const onlinePeersRef = useRef<OnlinePlayerPresence[]>([]);
  onlinePeersRef.current = onlinePeers;

  const studentRef = useRef(student);
  studentRef.current = student;

  const isFarmingRef = useRef(isFarmingAura);
  isFarmingRef.current = isFarmingAura;

  const teleportToAuraZoneRef = useRef(false);
  const enterVehicleRequestRef = useRef<string | null>(null);
  const exitVehicleRequestRef = useRef(false);

  const callbacksRef = useRef({
    onEnterGameMode,
    onOpenShop,
    onOpenMultiplayer,
    onOpenMissions,
    onOpenWheel,
    onUpdateStudent,
  });
  callbacksRef.current = {
    onEnterGameMode,
    onOpenShop,
    onOpenMultiplayer,
    onOpenMissions,
    onOpenWheel,
    onUpdateStudent,
  };

  const generateMicroSpark = () => {
    const a = Math.floor(Math.random() * 8) + 2;
    const b = Math.floor(Math.random() * 8) + 2;
    const ans = a * b;
    const wrong = ans + (Math.random() < 0.5 ? a : -b || 3);
    const correctIdx: 0 | 1 = Math.random() < 0.5 ? 0 : 1;
    setMicroSpark({
      prompt: `⚡ Pulso de Energia: ${a} × ${b} = ?`,
      options: correctIdx === 0 ? [ans, wrong] : [wrong, ans],
      correctIdx,
    });
  };

  useEffect(() => {
    if (!isFarmingAura) {
      setMicroSpark(null);
      return;
    }
    generateMicroSpark();

    const interval = window.setInterval(() => {
      const cur = studentRef.current;
      const nextAuraPower = (cur.auraPower || 0) + 5;
      const allowedCoins = addDailyFarmedCoins(cur.id, 2);
      setDailyAuraCoins(getDailyFarmedCoins(cur.id));

      const updated: StudentProfile = {
        ...cur,
        auraPower: nextAuraPower,
        coins: cur.coins + allowedCoins,
        xp: cur.xp + 5,
      };
      callbacksRef.current.onUpdateStudent(updated);
      soundEngine.playCoin();

      if (allowedCoins > 0) {
        setAuraToast(`⚡ +5 Poder de Aura • +${allowedCoins} BloxCoins!`);
      } else {
        setAuraToast(`⚡ +5 Poder de Aura (Limite diário 100 Coins atingido)`);
      }
      setTimeout(() => setAuraToast(null), 3200);
    }, 10000);

    return () => clearInterval(interval);
  }, [isFarmingAura]);

  const handleAnswerMicroSpark = (idx: 0 | 1) => {
    if (!microSpark) return;
    const cur = studentRef.current;
    if (idx === microSpark.correctIdx) {
      const nextAuraPower = (cur.auraPower || 0) + 8;
      const allowedCoins = addDailyFarmedCoins(cur.id, 2);
      setDailyAuraCoins(getDailyFarmedCoins(cur.id));
      callbacksRef.current.onUpdateStudent({
        ...cur,
        auraPower: nextAuraPower,
        coins: cur.coins + allowedCoins,
        xp: cur.xp + 10,
      });
      soundEngine.playCorrect();
      setAuraToast(
        allowedCoins > 0
          ? `⚡ Pulso Perfeito! +8 Aura • +${allowedCoins} BloxCoins!`
          : `⚡ Pulso Perfeito! +8 Poder de Aura!`
      );
      setTimeout(() => setAuraToast(null), 2800);
    } else {
      soundEngine.playTrapFall();
    }
    generateMicroSpark();
  };

  const triggerEmote = (emote: NonNullable<AvatarEmote>) => {
    const until = Date.now() + 4000;
    emoteRef.current = { emote, until };
    setActiveEmote(emote);
    soundEngine.playJump();
  };

  const triggerQuickChat = (phrase: string) => {
    const until = Date.now() + 4200;
    chatRef.current = { msg: phrase, until };
    setActiveChatMsg(phrase);
    setShowChatMenu(false);

    // 5.2. Efeitos sonoros e visuais especiais para "Fá! 🎺💥" e "Obrigado, meu prefeito! 🫡🏛️"
    if (phrase.includes('Fá!')) {
      soundEngine.playMemeFaSound();
      faBurstUntilRef.current = Date.now() + 1250;
      emoteRef.current = { emote: 'goal', until };
      setActiveEmote('goal');
    } else if (phrase.includes('Obrigado, meu prefeito')) {
      soundEngine.playMayorChime();
      emoteRef.current = { emote: 'salute', until };
      setActiveEmote('salute');
    } else {
      soundEngine.playCoin();
    }
  };

  const handleToggleFarmAuraButton = () => {
    if (drivingVehicleIdRef.current) {
      exitVehicleRequestRef.current = true;
    }
    const next = !isFarmingAura;
    setIsFarmingAura(next);
    if (next) {
      teleportToAuraZoneRef.current = true;
      soundEngine.playJumpPad();
    }
  };

  const handleSelectMovementStyle = (style: MovementStyle) => {
    onUpdateStudent({
      ...student,
      movementStyle: style,
    });
    soundEngine.playCheckpoint();
  };

  const handleEnterNearbyVehicle = () => {
    if (!nearbyVehicle) return;
    setIsFarmingAura(false);
    isFarmingRef.current = false;
    enterVehicleRequestRef.current = nearbyVehicle.id;
    soundEngine.playTurboBoost();
  };

  const flushPendingCoins = () => {
    const deltaCoins = pendingCoinsRef.current;
    if (deltaCoins <= 0) return;
    pendingCoinsRef.current = 0;
    const cur = studentRef.current;
    callbacksRef.current.onUpdateStudent({
      ...cur,
      coins: cur.coins + deltaCoins,
    });
  };

  const handleStartDelivery = (excludeId?: string) => {
    const candidates = DELIVERY_DESTINATIONS.filter((d) => d.id !== excludeId);
    const chosen = candidates[Math.floor(Math.random() * candidates.length)] || DELIVERY_DESTINATIONS[0];
    setDeliveryQuiz(null);
    setActiveDelivery(chosen);
    activeDeliveryRef.current = chosen;
    setDeliveryDistMeters(null);
    soundEngine.playCheckpoint();
    setAuraToast(`📦 Entrega iniciada: siga a seta até ${chosen.name}!`);
    window.setTimeout(() => setAuraToast(null), 3200);
  };

  const handleCancelDelivery = () => {
    setActiveDelivery(null);
    activeDeliveryRef.current = null;
    setDeliveryDistMeters(null);
    setDeliveryQuiz(null);
  };

  const handleAnswerDeliveryQuestion = (optionIdx: number) => {
    if (!deliveryQuiz || deliveryQuiz.answeredIdx !== null) return;
    const { question, dest, shownAtMs } = deliveryQuiz;
    const isCorrect = optionIdx === question.correctIndex;
    const responseTimeMs = Math.max(250, Date.now() - shownAtMs);

    setDeliveryQuiz({ ...deliveryQuiz, answeredIdx: optionIdx });
    setActiveDelivery(null);
    activeDeliveryRef.current = null;
    setDeliveryDistMeters(null);

    const cur = studentRef.current;
    const pendingBefore = pendingCoinsRef.current;
    pendingCoinsRef.current = 0;

    void logQuestionAttempt({
      studentId: cur.id,
      school: cur.school,
      grade: cur.grade,
      worldId: cur.worldId,
      gameMode: 'plaza_delivery',
      bnccTopic: question.topic || question.bnccCode || 'Matemática Geral',
      isCorrect,
      responseTimeMs,
    });

    if (isCorrect) {
      soundEngine.playCorrect();
      callbacksRef.current.onUpdateStudent({
        ...cur,
        coins: cur.coins + pendingBefore + 25,
        xp: cur.xp + 40,
        questionsAnswered: (cur.questionsAnswered || 0) + 1,
        questionsCorrect: (cur.questionsCorrect || 0) + 1,
      });
      setAuraToast(`📦 Entrega concluída em ${dest.name}! +25 BloxCoins e +40 XP!`);
    } else {
      soundEngine.playSlowdownHit();
      callbacksRef.current.onUpdateStudent({
        ...cur,
        coins: cur.coins + pendingBefore + 5,
        questionsAnswered: (cur.questionsAnswered || 0) + 1,
      });
      setAuraToast(`📦 Entrega registrada em ${dest.name}! +5 BloxCoins de participação.`);
    }
    window.setTimeout(() => setAuraToast(null), 3200);
  };

  const handleExitVehicle = () => {
    exitVehicleRequestRef.current = true;
    driveControlsRef.current.throttle = false;
    driveControlsRef.current.brakeReverse = false;
    flushPendingCoins();
    soundEngine.playJump();
  };

  useEffect(() => {
    soundEngine.startBgm('plaza');
    soundEngine.startPlazaAmbience();
    return () => {
      soundEngine.stopPlazaAmbience();
      soundEngine.stopEngineLoop();
    };
  }, []);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    const scene = new THREE.Scene();

    const initialPortrait = height > width;
    const camera = new THREE.PerspectiveCamera(
      initialPortrait ? 82 : 72,
      width / height,
      0.2,
      360
    );
    const { renderer, maxAnisotropy: maxAniso } = createPbrRenderer(container, graphicsQuality);
    const envRig = setupTropicalEnvironment(scene, renderer, {
      fogColor: 0xd8f1fe,
      fogDensity: 0.0024,
      skyRadius: 340,
      shadowFrustum: 38,
      sunOffset: [28, 45, 24],
      hemiIntensity: 0.88,
      sunIntensity: 1.48,
      quality: graphicsQuality,
    });

    const sunDisc = new THREE.Mesh(
      new THREE.SphereGeometry(5.5, 20, 20),
      new THREE.MeshBasicMaterial({ color: 0xfef08a, fog: false })
    );
    sunDisc.position.set(48, 52, -75);
    scene.add(sunDisc);

    // Lista de Colisores Sólidos AABB da Praça (plazaColliders[])
    const plazaColliders: PlazaCollider[] = [];
    const addCollider = (
      x: number,
      y: number,
      z: number,
      w: number,
      h: number,
      d: number,
      blockPlayer = true
    ) => {
      plazaColliders.push({ x, y, z, w, h, d, blockPlayer });
    };

    // =========================================================================
    // 2. SISTEMA DE REGISTRO DE OCUPAÇÃO (placedProps) — ZERO SOBREPOSIÇÃO
    // =========================================================================
    const placedProps: PlacedPropRecord[] = [];
    const canPlaceProp = (x: number, z: number, radius: number): boolean => {
      for (const other of placedProps) {
        const dist = Math.hypot(x - other.x, z - other.z);
        if (dist < radius + other.radius + 0.8) {
          return false;
        }
      }
      return true;
    };
    const registerProp = (x: number, z: number, radius: number): void => {
      placedProps.push({ x, z, radius });
    };

    // Reserva o centro (Monumento dos 3 Mastros), a Zona de Aura, o Totem e a Escadaria
    registerProp(0, 0, 6.0);
    registerProp(18, -15, 4.2);
    registerProp(-18, -15, 3.4);
    registerProp(-24.5, 11.5, 4.2);

    // =========================================================================
    // 1. PISO DA PRAÇA PBR (#475569 / #334155 / #526071) + GRAMA PROCEDURAL PBR
    // =========================================================================
    const outerGrassPbr = createTiledPbrTextures('grass', 42, 28, maxAniso);
    const outerTerrain = new THREE.Mesh(
      new THREE.PlaneGeometry(420, 280),
      new THREE.MeshStandardMaterial({
        map: outerGrassPbr.map,
        bumpMap: outerGrassPbr.bumpMap,
        bumpScale: outerGrassPbr.bumpScale,
        roughness: outerGrassPbr.roughness,
      })
    );
    outerTerrain.rotation.x = -Math.PI / 2;
    // Borda norte em z = 14 - 140 = -126 para encontrar o Rio Caeté sem cobrir a água
    outerTerrain.position.set(36, -0.18, 14);
    outerTerrain.receiveShadow = true;
    scene.add(outerTerrain);

    const pavementPbr = createTiledPbrTextures('pavement', 8, 8, maxAniso); // placas grandes de concreto
    const floorMesh = new THREE.Mesh(
      new THREE.BoxGeometry(63, 1.0, 63),
      new THREE.MeshStandardMaterial({
        map: pavementPbr.map,
        bumpMap: pavementPbr.bumpMap,
        bumpScale: pavementPbr.bumpScale,
        roughness: pavementPbr.roughness,
        metalness: 0.05,
        color: 0xfff0dc, // concreto cinza-claro da Praça das Bandeiras
      })
    );
    floorMesh.position.set(0, -0.5, 0);
    floorMesh.receiveShadow = true;
    scene.add(floorMesh);

    // Corredores Radiais e Diagonais em pedra cinza-ardósia (#334155) com filetes brancos de contraste
    const walkwayMat = new THREE.MeshStandardMaterial({
      color: 0x9a968e,
      roughness: 0.8,
      metalness: 0.08,
    });
    const curbWhiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35 });
    for (let r = 0; r < 4; r++) {
      const stripGroup = new THREE.Group();
      stripGroup.rotation.y = (r * Math.PI) / 4;
      const strip = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.03, 59), walkwayMat);
      strip.position.set(0, 0.015, 0);
      const borderL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.04, 59), curbWhiteMat);
      borderL.position.set(-1.98, 0.02, 0);
      const borderR = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.04, 59), curbWhiteMat);
      borderR.position.set(1.98, 0.02, 0);
      stripGroup.add(strip, borderL, borderR);
      scene.add(stripGroup);
    }

    // Calçada de Contorno com Meio-Fio Branco Elevado (#FFFFFF) e passagens abertas nos 4 lados para a rua
    const perimeterCurbSegments = [
      // Borda Sul (z = 31.2) com abertura central [-6, 6]
      { x: -18.5, z: 31.2, w: 25, h: 0.32, d: 0.9 },
      { x: 18.5, z: 31.2, w: 25, h: 0.32, d: 0.9 },
      // Borda Norte (z = -31.2) com abertura central [-6, 6]
      { x: -18.5, z: -31.2, w: 25, h: 0.32, d: 0.9 },
      { x: 18.5, z: -31.2, w: 25, h: 0.32, d: 0.9 },
      // Borda Oeste (x = -31.2) com abertura central [-6, 6]
      { x: -31.2, z: -18.5, w: 0.9, h: 0.32, d: 25 },
      { x: -31.2, z: 18.5, w: 0.9, h: 0.32, d: 25 },
      // Borda Leste (x = 31.2) com abertura central [-6, 6]
      { x: 31.2, z: -18.5, w: 0.9, h: 0.32, d: 25 },
      { x: 31.2, z: 18.5, w: 0.9, h: 0.32, d: 25 },
    ];
    for (const seg of perimeterCurbSegments) {
      const cm = new THREE.Mesh(new THREE.BoxGeometry(seg.w, seg.h, seg.d), curbWhiteMat);
      cm.position.set(seg.x, seg.h / 2, seg.z);
      cm.receiveShadow = true;
      scene.add(cm);
      // Altura baixa (0.32 <= STEP_HEIGHT 0.50) permite subir/descer o meio-fio
      addCollider(seg.x, seg.h / 2, seg.z, seg.w, seg.h, seg.d, true);
    }

    // =========================================================================
    // 3.1. ANEL DE RUAS ASFALTADAS (4 LADOS DA PRAÇA, LARGURA 10u, #1E293B)
    // =========================================================================
    const roadAsphaltMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.88,
      metalness: 0.05,
    });
    const yellowLineMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
    const whiteStripeMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

    // Anel de asfalto de 84x84 cobrindo de 31.5 a 41.5 em todos os 4 lados
    const roadSegments = [
      { x: 0, z: 36.5, w: 84, d: 10 }, // Rua Sul
      { x: 0, z: -36.5, w: 84, d: 10 }, // Rua Norte
      { x: -36.5, z: 0, w: 10, d: 64 }, // Rua Oeste
      { x: 36.5, z: 0, w: 10, d: 64 }, // Rua Leste
    ];
    for (const rs of roadSegments) {
      const rm = new THREE.Mesh(new THREE.BoxGeometry(rs.w, 0.2, rs.d), roadAsphaltMat);
      rm.position.set(rs.x, -0.1, rs.z);
      rm.receiveShadow = true;
      scene.add(rm);
    }

    // Faixas centrais tracejadas amarelas nas 4 ruas
    for (let d = -34; d <= 34; d += 4.5) {
      const dashS = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.03, 0.22), yellowLineMat);
      dashS.position.set(d, 0.015, 36.5);
      const dashN = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.03, 0.22), yellowLineMat);
      dashN.position.set(d, 0.015, -36.5);
      const dashW = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.03, 2.2), yellowLineMat);
      dashW.position.set(-36.5, 0.015, d);
      const dashE = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.03, 2.2), yellowLineMat);
      dashE.position.set(36.5, 0.015, d);
      scene.add(dashS, dashN, dashW, dashE);
    }

    // Faixas de pedestres brancas nos 4 acessos cardeais da praça
    const crosswalkCenters = [
      { x: 0, z: 32.8, horiz: true },
      { x: 0, z: -32.8, horiz: true },
      { x: -32.8, z: 0, horiz: false },
      { x: 32.8, z: 0, horiz: false },
    ];
    for (const cw of crosswalkCenters) {
      for (let s = -3; s <= 3; s++) {
        const stripe = new THREE.Mesh(
          new THREE.BoxGeometry(cw.horiz ? 0.55 : 2.2, 0.035, cw.horiz ? 2.2 : 0.55),
          whiteStripeMat
        );
        stripe.position.set(
          cw.x + (cw.horiz ? s * 0.95 : 0),
          0.02,
          cw.z + (cw.horiz ? 0 : s * 0.95)
        );
        scene.add(stripe);
      }
    }

    // Guarda-corpos da praça com 2 grandes aberturas de 15u (Norte -> Orla do Rio Caeté, Leste -> Mirante & Rampas)
    const outerGuardMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.4,
      metalness: 0.2,
    });
    const outerGuardWalls = [
      { x: 0, z: 42.0, w: 85, h: 1.35, d: 1.0 }, // Sul fechado
      { x: -24.75, z: -42.0, w: 34.5, h: 1.35, d: 1.0 }, // Norte esquerdo (abertura central x: -7.5..+7.5)
      { x: 24.75, z: -42.0, w: 34.5, h: 1.35, d: 1.0 }, // Norte direito
      { x: -42.0, z: 0, w: 1.0, h: 1.35, d: 85 }, // Oeste fechado
      { x: 42.0, z: -24.75, w: 1.0, h: 1.35, d: 34.5 }, // Leste norte (abertura central z: -7.5..+7.5)
      { x: 42.0, z: 24.75, w: 1.0, h: 1.35, d: 34.5 }, // Leste sul
    ];
    // Coleção de malhas sólidas (casas, trailers, muros) para Anti-Clipping da câmera via Raycaster
    const cameraOccluders: THREE.Object3D[] = [];
    // Sistema modular de objetos leves empurráveis (cones, barreiras, mesas, bancos, lixeiras)
    const knockables = new KnockablePropSystem();

    for (const gw of outerGuardWalls) {
      const gm = new THREE.Mesh(new THREE.BoxGeometry(gw.w, gw.h, gw.d), outerGuardMat);
      gm.position.set(gw.x, gw.h / 2, gw.z);
      scene.add(gm);
      cameraOccluders.push(gm);
      addCollider(gw.x, gw.h / 2, gw.z, gw.w, gw.h, gw.d, true);
    }

    // Expansão Urbana Explorável (Orla do Rio Caeté, Pista de Manobras, Moedas & Entrega) e Vendedores
    // são carregados assincronamente logo após o 1º frame renderizado para eliminar tela preta no celular!
    let expansion: ReturnType<typeof buildPlazaExpansion> | null = null;
    let vendors: ReturnType<typeof buildPlazaVendors> | null = null;

    // Playground Interativo da Praça (Trampolins, Escorregador, Gira-Gira, Mini-Quadra) + Pista de Manobras & Mini-Halfpipe
    const playground = buildPlazaPlayground(scene, graphicsQuality, addCollider);

    // =========================================================================
    // 3.2. OBSTÁCULOS URBANOS NAS RUAS: LOMBADAS, CONES, SLALOM E 2 RAMPAS DE SALTO
    // =========================================================================
    const speedBumpTex = createStripedAwningTexture('#facc15', '#0f172a');
    const speedBumpMat = new THREE.MeshStandardMaterial({ map: speedBumpTex, roughness: 0.55 });
    const speedBumpCoords = [
      { x: -22, z: 36.5, horiz: false },
      { x: 22, z: 36.5, horiz: false },
      { x: -22, z: -36.5, horiz: false },
      { x: 22, z: -36.5, horiz: false },
    ];
    for (const sb of speedBumpCoords) {
      const bump = new THREE.Mesh(
        new THREE.CylinderGeometry(0.32, 0.32, 8.6, 12, 1, false, 0, Math.PI),
        speedBumpMat
      );
      bump.rotation.z = Math.PI / 2;
      if (!sb.horiz) bump.rotation.y = Math.PI / 2;
      bump.position.set(sb.x, 0.02, sb.z);
      scene.add(bump);
    }

    // 2 Pequenas Rampas de Salto nas retas laterais Oeste (x = -36.5) e Leste (x = 36.5)
    const rampMat = new THREE.MeshStandardMaterial({
      color: 0x0ea5e9,
      emissive: 0x0284c7,
      emissiveIntensity: 0.35,
      roughness: 0.35,
    });
    const jumpRampCoords = [
      { x: -36.5, z: -8.0 },
      { x: 36.5, z: -8.0 },
    ];
    for (const jr of jumpRampCoords) {
      const rampGroup = new THREE.Group();
      rampGroup.position.set(jr.x, 0, jr.z);
      const wedge = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.55, 3.8), rampMat);
      wedge.rotation.x = 0.22;
      wedge.position.y = 0.25;
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.58, 3.82), yellowLineMat);
      stripe.rotation.x = 0.22;
      stripe.position.y = 0.26;
      rampGroup.add(wedge, stripe);
      scene.add(rampGroup);
    }

    // Cones laranja de trânsito e Barreiras de Slalom
    const coneOrangeMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.4 });
    const slalomBarrierTex = createStripedAwningTexture('#ef4444', '#ffffff');
    const slalomBarrierMat = new THREE.MeshStandardMaterial({
      map: slalomBarrierTex,
      roughness: 0.4,
    });

    const trafficConeCoords = [
      { x: -6, z: -35.0 },
      { x: 0, z: -38.0 },
      { x: 6, z: -35.0 },
      { x: -35.0, z: -20 },
      { x: -38.0, z: -15 },
      { x: 35.0, z: -20 },
      { x: 38.0, z: -15 },
    ];
    for (const tc of trafficConeCoords) {
      const cGroup = new THREE.Group();
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.08, 0.65), coneOrangeMat);
      base.position.y = 0.04;
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.78, 12), coneOrangeMat);
      cone.position.y = 0.42;
      const collar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.14, 0.19, 0.18, 12),
        whiteStripeMat
      );
      collar.position.y = 0.46;
      cGroup.add(base, cone, collar);
      scene.add(cGroup);
      knockables.register(cGroup, tc.x, 0, tc.z, 0, 0.55, 0);
    }

    const slalomCoords = [
      { x: -13, z: -34.2 },
      { x: 13, z: -38.8 },
    ];
    for (const sc of slalomCoords) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.75, 0.45), slalomBarrierMat);
      scene.add(bar);
      knockables.register(bar, sc.x, 0.45, sc.z, 0, 1.05, 0.38);
    }

    // Coordenadas definitivas da Galeria Periférica de 13 Portais (arco limpo >= 7.8m entre si, centro 100% aberto)
    const portalDefs: {
      id:
        | 'obby'
        | 'survival'
        | 'turbo_race'
        | 'vehicle_rally'
        | 'multiplayer'
        | 'penalty'
        | 'caete_boat'
        | 'rising_tide'
        | 'math_runner'
        | 'prop_hunt'
        | 'treasure_hunt'
        | 'battle_royale'
        | 'shop';
      title: string;
      subtitle: string;
      colorHex: string;
      colorNum: number;
      x: number;
      z: number;
    }[] = [
      // Ala Oeste (x = -27.5, espaçamento 8.0u entre cada portal)
      {
        id: 'shop',
        title: '👕 VESTIÁRIO',
        subtitle: '19 Times & Acessórios',
        colorHex: '#a855f7',
        colorNum: 0xa855f7,
        x: -27.5,
        z: 21.5,
      },
      {
        id: 'prop_hunt',
        title: '🎭 ESCONDE-ESCONDE',
        subtitle: 'Prop Hunt na Praça',
        colorHex: '#c084fc',
        colorNum: 0xc084fc,
        x: -27.5,
        z: 13.5,
      },
      {
        id: 'treasure_hunt',
        title: '🧭 CAÇA AO TESOURO',
        subtitle: 'Detector & 5 Baús',
        colorHex: '#f59e0b',
        colorNum: 0xf59e0b,
        x: -27.5,
        z: 5.5,
      },
      {
        id: 'rising_tide',
        title: '🌊 A MARÉ SUBIU!',
        subtitle: 'Sobrevivência em Ajuruteua',
        colorHex: '#0284c7',
        colorNum: 0x0284c7,
        x: -27.5,
        z: -2.5,
      },
      {
        id: 'math_runner',
        title: '⚡ CORREDOR MULTIPLICADOR',
        subtitle: 'Multiplique sua Tropa!',
        colorHex: '#eab308',
        colorNum: 0xeab308,
        x: -27.5,
        z: -10.5,
      },
      {
        id: 'battle_royale',
        title: '🎯 BATALHA ROYALE',
        subtitle: 'Arena Laser · 10 Jogadores',
        colorHex: '#ef4444',
        colorNum: 0xef4444,
        x: -27.5,
        z: -18.5,
      },
      // Ala Noroeste -> Norte Esquerda (avenida central x = 0 mantida 100% aberta para a Orla)
      {
        id: 'obby',
        title: '🏔️ TORRE OBBY',
        subtitle: 'Parkour 3D & Geometria',
        colorHex: '#10b981',
        colorNum: 0x10b981,
        x: -23.0,
        z: -26.5,
      },
      {
        id: 'survival',
        title: '🔥 SOBREVIVÊNCIA',
        subtitle: 'Arena do Piso que Cai',
        colorHex: '#f59e0b',
        colorNum: 0xf59e0b,
        x: -15.0,
        z: -27.5,
      },
      {
        id: 'turbo_race',
        title: '⚡ CORRIDA TURBO',
        subtitle: 'Tabuada na Orla',
        colorHex: '#0ea5e9',
        colorNum: 0x0ea5e9,
        x: -7.2,
        z: -27.5,
      },
      // Ala Norte Direita -> Nordeste
      {
        id: 'vehicle_rally',
        title: '🏎️ RALI DE KART',
        subtitle: 'Drift & Praia de Ajuruteua',
        colorHex: '#facc15',
        colorNum: 0xfacc15,
        x: 7.2,
        z: -27.5,
      },
      {
        id: 'multiplayer',
        title: '⚔️ MULTIPLAYER',
        subtitle: 'Kart 6P & Duelo 1v1',
        colorHex: '#06b6d4',
        colorNum: 0x06b6d4,
        x: 15.0,
        z: -27.5,
      },
      {
        id: 'penalty',
        title: '⚽ PÊNALTIS CAETÉ',
        subtitle: 'Estádio do Caeté',
        colorHex: '#22c55e',
        colorNum: 0x22c55e,
        x: 23.0,
        z: -26.5,
      },
      {
        id: 'caete_boat',
        title: '🚤 REGATA CAETÉ',
        subtitle: 'Voadeira · Tabuada Lógica',
        colorHex: '#14b8a6',
        colorNum: 0x14b8a6,
        x: 27.5,
        z: -19.5,
      },
    ];

    // Garantia arquitetônica: nenhum poste, árvore, banco, lixeira ou carrinho a menos de 5.0u de qualquer portal
    const isClearOfPortals = (x: number, z: number, minDist = 5.2): boolean => {
      for (const p of portalDefs) {
        if (Math.hypot(x - p.x, z - p.z) < minDist) return false;
      }
      return true;
    };

    // Lixeiras urbanas leves na Praça da Bandeira (empurráveis com som e retorno em 18s)
    const trashBodyMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.42 });
    const trashLidMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.38 });
    const trashBinCoords = [
      { x: -7.2, z: -16.2 },
      { x: 7.2, z: -16.2 },
      { x: -7.2, z: 16.5 },
      { x: 6.8, z: 17.5 },
      { x: 23.8, z: 10.5 },
      { x: -14.5, z: 24.5 },
    ];
    for (const tb of trashBinCoords) {
      if (!isClearOfPortals(tb.x, tb.z, 5.2)) continue;
      const binGroup = new THREE.Group();
      const can = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.28, 0.78, 12), trashBodyMat);
      can.position.y = 0.39;
      const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.12, 12), trashLidMat);
      lid.position.y = 0.82;
      binGroup.add(can, lid);
      scene.add(binGroup);
      knockables.register(binGroup, tb.x, 0, tb.z, 0, 0.48, 0);
    }

    // =========================================================================
    // 2. CANTEIROS TRIANGULARES + ÁRVORES NO INTERIOR + BANCOS TANGENCIAIS EXTERNOS
    // =========================================================================
    const planterGrassMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.75 });
    const orangeBenchMat = new THREE.MeshStandardMaterial({ color: 0x2f8f4e, roughness: 0.45 }); // bancos verdes da praça
    const occludableProps: {
      x: number;
      z: number;
      radius: number;
      materials: THREE.MeshStandardMaterial[];
      currentOpacity: number;
    }[] = [];

    // Canteiros de grama em losango (pipa), cada um com um poste, como na vista aérea da
    // Praça das Bandeiras. Bancos verdes do lado de fora. Posições adaptadas aos portais.
    const kiteBedPositions = [
      { x: -4.8, z: -17.5, rotY: Math.PI * 0.25, radius: 3.3, benchAngle: Math.PI * 0.8 },
      { x: 4.8, z: -17.5, rotY: -Math.PI * 0.25, radius: 3.3, benchAngle: Math.PI * 0.2 },
      { x: 22.2, z: -13.5, rotY: -Math.PI * 0.1, radius: 3.2, benchAngle: Math.PI },
      { x: -19.2, z: 18.2, rotY: Math.PI * 0.15, radius: 3.3, benchAngle: -Math.PI * 0.2 },
      { x: -14.5, z: -6.5, rotY: Math.PI * 0.35, radius: 2.6, benchAngle: Math.PI * 0.5 },
      { x: 14.5, z: 4.5, rotY: -Math.PI * 0.3, radius: 2.6, benchAngle: -Math.PI * 0.5 },
    ];
    const bedLampPoleMat = new THREE.MeshStandardMaterial({ color: 0x2f5d43, roughness: 0.45, metalness: 0.3 });
    const bedLampGlobeMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xfef08a,
      emissiveIntensity: 1.0,
    });

    kiteBedPositions.forEach((tb) => {
      if (!isClearOfPortals(tb.x, tb.z, 6.5) || !canPlaceProp(tb.x, tb.z, tb.radius)) return;
      registerProp(tb.x, tb.z, tb.radius);
      const bedGroup = new THREE.Group();
      bedGroup.position.set(tb.x, 0, tb.z);
      bedGroup.rotation.y = tb.rotY;
      bedGroup.scale.set(0.72, 1, 1.15); // losango alongado

      const curbMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(tb.radius, tb.radius + 0.22, 0.38, 4),
        curbWhiteMat
      );
      curbMesh.position.y = 0.19;
      curbMesh.receiveShadow = true;
      const grassMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(tb.radius * 0.88, tb.radius * 0.88, 0.42, 4),
        planterGrassMat
      );
      grassMesh.position.y = 0.21;
      bedGroup.add(curbMesh, grassMesh);
      scene.add(bedGroup);
      // Colisor baixo do canteiro (0.38 <= STEP_HEIGHT 0.50)
      addCollider(tb.x, 0.19, tb.z, tb.radius * 1.05, 0.38, tb.radius * 1.05, true);

      // Poste no meio do canteiro
      const lamp = new THREE.Group();
      lamp.position.set(tb.x, 0.4, tb.z);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.15, 4.2, 10), bedLampPoleMat);
      pole.position.y = 2.1;
      const globe = new THREE.Mesh(new THREE.SphereGeometry(0.36, 14, 12), bedLampGlobeMat);
      globe.position.y = 4.45;
      lamp.add(pole, globe);
      scene.add(lamp);
      addCollider(tb.x, 2.3, tb.z, 0.4, 4.6, 0.4, true);

      // Banco verde tangencial do lado de fora do canteiro
      const benchDist = tb.radius + 1.45;
      const bx = tb.x + Math.cos(tb.benchAngle) * benchDist;
      const bz = tb.z + Math.sin(tb.benchAngle) * benchDist;
      if (canPlaceProp(bx, bz, 1.6) && isClearOfPortals(bx, bz, 4.5)) {
        registerProp(bx, bz, 1.6);
        const benchGroup = new THREE.Group();
        benchGroup.position.set(bx, 0, bz);
        benchGroup.rotation.y = -tb.benchAngle + Math.PI / 2;
        const benchBase = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.34, 0.85), curbWhiteMat);
        benchBase.position.y = 0.17;
        const benchSeat = new THREE.Mesh(new THREE.BoxGeometry(2.95, 0.16, 0.92), orangeBenchMat);
        benchSeat.position.y = 0.42;
        benchGroup.add(benchBase, benchSeat);
        scene.add(benchGroup);
        addCollider(bx, 0.25, bz, 2.6, 0.5, 0.9, true);
      }
    });

    // Árvores grandes de sombra no contorno da praça (mangueiras e oitizeiros na vida real;
    // aqui mangueiras e cajueiros da flora regional).
    const perimeterTreeSpots = [
      { x: -28.5, z: 28.5, sp: 'mangueira' as const },
      { x: 28.5, z: 28.5, sp: 'mangueira' as const },
      { x: 28.5, z: 9.5, sp: 'cajueiro' as const },
      { x: -10, z: 28.5, sp: 'cajueiro' as const },
      { x: 10.5, z: 28.5, sp: 'mangueira' as const },
      { x: 28.5, z: -28.5, sp: 'mangueira' as const },
      { x: -28.5, z: -28.5, sp: 'mangueira' as const },
    ];
    const perimeterFloraPlacements: Partial<Record<'mangueira' | 'cajueiro', FloraPlacement[]>> = {
      mangueira: [],
      cajueiro: [],
    };
    for (const t of perimeterTreeSpots) {
      if (!isClearOfPortals(t.x, t.z, 5.5) || !canPlaceProp(t.x, t.z, 1.4)) continue;
      registerProp(t.x, t.z, 1.4);
      perimeterFloraPlacements[t.sp]!.push({ x: t.x, z: t.z, scale: t.sp === 'mangueira' ? 0.62 : 0.85 });
      addCollider(t.x, 2.0, t.z, 1.0, 4.0, 1.0, true);
    }
    const plazaFlora = createFlora(perimeterFloraPlacements, {
      castShadow: graphicsQuality !== 'low',
      sway: 0.7,
    });
    scene.add(plazaFlora.group);

    // =========================================================================
    // MONUMENTO CENTRAL MODULAR: TRÊS MASTROS + BANDEIRA REAL DE BRAGANÇA-PA
    // =========================================================================
    const flagRig = buildFlagpoleMonument(curbWhiteMat);
    scene.add(flagRig.group);
    const wheelTotem = buildPlazaWheelTotem(scene, addCollider);
    const whitePoleMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.25,
      metalness: 0.35,
    });

    // Degraus redondos do pedestal (raios 5.6 / 4.6 / 3.6) subíveis com Auto-Step + mastros centrais.
    // Cada degrau circular vira 3 caixas (cruz + quadrado) para acompanhar o contorno.
    const addRoundStep = (r: number, y: number, h: number) => {
      addCollider(0, y, 0, r * 2, h, r * 1.1, true);
      addCollider(0, y, 0, r * 1.1, h, r * 2, true);
      addCollider(0, y, 0, r * 1.6, h, r * 1.6, true);
    };
    addRoundStep(5.6, 0.19, 0.38);
    addRoundStep(4.6, 0.57, 0.38);
    addRoundStep(3.6, 0.97, 0.42);
    addCollider(0, 2.8, 0, 6.8, 3.2, 1.1, true);

    // =========================================================================
    // PLACA INICIAL LARGA SEM TEXTO CORTADO (width: 14, height: 2.6, 1024x256 px)
    // =========================================================================
    const bragancaSignGroup = new THREE.Group();
    bragancaSignGroup.position.set(0, 0, 21.5);
    const regionalSignTex = createWideEntranceSignTexture(
      'PRAÇA DA BANDEIRA • BRAGANÇA-PA',
      'Monumento dos Três Mastros & Circuito de Passeio',
      '#2563eb'
    );
    const signBoard = new THREE.Mesh(
      new THREE.BoxGeometry(14.0, 2.6, 0.36),
      new THREE.MeshStandardMaterial({ map: regionalSignTex, roughness: 0.22 })
    );
    signBoard.position.y = 5.2;

    const bluePoleMat = new THREE.MeshStandardMaterial({
      color: 0x1d4ed8,
      roughness: 0.35,
      metalness: 0.3,
    });
    for (const sx of [-6.2, 6.2]) {
      const post = new THREE.Mesh(
        new THREE.CylinderGeometry(0.24, 0.28, 5.2, 12),
        bluePoleMat
      );
      post.position.set(sx, 2.6, 0);
      bragancaSignGroup.add(post);
      addCollider(sx, 2.6, 21.5, 0.7, 5.2, 0.7, true);
      registerProp(sx, 21.5, 0.8);
    }
    bragancaSignGroup.add(signBoard);
    scene.add(bragancaSignGroup);

    // Postes verdes afastados do corredor central de visão (spawn x=0, z=9 -> portais z=-26.5)
    const globeGlowMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xfef08a,
      emissiveIntensity: 1.1,
    });
    const lampCoords = [
      { x: -8.5, z: -15.5 },
      { x: 8.5, z: -15.5 },
      { x: -6.2, z: -5.5 },
      { x: 6.2, z: -5.5 },
      { x: -8.5, z: 13.5 },
      { x: 6.5, z: 13.5 },
      { x: -15.5, z: 22.0 },
      { x: 12.5, z: 22.5 },
    ];
    for (const lc of lampCoords) {
      if (!canPlaceProp(lc.x, lc.z, 0.7) || !isClearOfPortals(lc.x, lc.z, 5.2)) continue;
      registerProp(lc.x, lc.z, 0.7);
      const lamp = new THREE.Group();
      lamp.position.set(lc.x, 0, lc.z);
      const poleMat = bedLampPoleMat.clone(); // postes verdes, como os da praça
      const lampGlobeMat = globeGlowMat.clone();
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, 4.6, 10), poleMat);
      pole.position.y = 2.3;
      const crossArm = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.12, 0.12), poleMat);
      crossArm.position.y = 4.55;
      const globeL = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 12), lampGlobeMat);
      globeL.position.set(-0.55, 4.75, 0);
      const globeR = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 12), lampGlobeMat);
      globeR.position.set(0.55, 4.75, 0);
      lamp.add(pole, crossArm, globeL, globeR);
      occludableProps.push({
        x: lc.x,
        z: lc.z,
        radius: 1.8,
        materials: [poleMat, lampGlobeMat],
        currentOpacity: 1,
      });
      scene.add(lamp);
      addCollider(lc.x, 2.3, lc.z, 0.55, 4.6, 0.55, true);
    }

    // =========================================================================
    // TRAILERS DE LANCHE (4) E CARRINHOS DE LANCHE COM MESAS (6) NA BORDA PAVIMENTADA
    // (Validação estrita via placedProps para distância >= 4.0u de qualquer árvore)
    // =========================================================================
    const wheelBlackMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.7 });
    const hitchSteelMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      roughness: 0.3,
      metalness: 0.8,
    });
    const warmWindowMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.85,
      roughness: 0.2,
    });
    const counterStainlessMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.25,
      metalness: 0.5,
    });

    const trailerDefs: {
      x: number;
      z: number;
      rotY: number;
      title: string;
      subtitle: string;
      bodyTopHex: number;
      bodyBotHex: number;
      stripeA: string;
      stripeB: string;
      signColor: string;
    }[] = [
      {
        x: 28.2,
        z: -6.5,
        rotY: -Math.PI / 2,
        title: 'AÇAÍ & LANCHES',
        subtitle: 'Sabor Bragantino Na Hora',
        bodyTopHex: 0xffffff,
        bodyBotHex: 0x2563eb,
        stripeA: '#2563eb',
        stripeB: '#ffffff',
        signColor: '#38bdf8',
      },
      {
        x: -18.5,
        z: 28.2,
        rotY: Math.PI,
        title: 'BURGER DA PRAÇA',
        subtitle: 'X-Bragança & Batata Crocante',
        bodyTopHex: 0xffffff,
        bodyBotHex: 0x16a34a,
        stripeA: '#16a34a',
        stripeB: '#ffffff',
        signColor: '#4ade80',
      },
      {
        x: 14.5,
        z: 28.2,
        rotY: Math.PI,
        title: 'LANCHES BRAGANÇA',
        subtitle: 'Tacacá, Sucos & Salgados',
        bodyTopHex: 0xffffff,
        bodyBotHex: 0xf97316,
        stripeA: '#f97316',
        stripeB: '#ffffff',
        signColor: '#fb923c',
      },
    ];

    for (const td of trailerDefs) {
      registerProp(td.x, td.z, 3.2);
      const trGroup = new THREE.Group();
      trGroup.position.set(td.x, 0, td.z);
      trGroup.rotation.y = td.rotY;

      const lowerBody = new THREE.Mesh(
        new THREE.BoxGeometry(5.6, 1.35, 2.9),
        new THREE.MeshStandardMaterial({ color: td.bodyBotHex, roughness: 0.4 })
      );
      lowerBody.position.y = 0.95;

      const upperBody = new THREE.Mesh(
        new THREE.BoxGeometry(5.6, 1.55, 2.9),
        new THREE.MeshStandardMaterial({ color: td.bodyTopHex, roughness: 0.35 })
      );
      upperBody.position.y = 2.4;

      const roofCap = new THREE.Mesh(
        new THREE.BoxGeometry(5.8, 0.22, 3.1),
        new THREE.MeshStandardMaterial({ color: td.bodyBotHex, roughness: 0.4 })
      );
      roofCap.position.y = 3.28;

      for (const wx of [-1.65, 1.65]) {
        for (const wz of [-1.48, 1.48]) {
          const wheel = new THREE.Mesh(
            new THREE.CylinderGeometry(0.42, 0.42, 0.28, 14),
            wheelBlackMat
          );
          wheel.rotation.x = Math.PI / 2;
          wheel.position.set(wx, 0.42, wz);
          trGroup.add(wheel);
        }
      }
      const hitchBar = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.16, 0.5), hitchSteelMat);
      hitchBar.position.set(3.25, 0.55, 0);
      const hitchJack = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08, 0.1, 0.55, 8),
        hitchSteelMat
      );
      hitchJack.position.set(3.6, 0.28, 0);

      const serviceWindow = new THREE.Mesh(
        new THREE.BoxGeometry(3.5, 1.15, 0.12),
        warmWindowMat
      );
      serviceWindow.position.set(0, 2.35, 1.45);

      const serviceCounter = new THREE.Mesh(
        new THREE.BoxGeometry(3.8, 0.16, 0.65),
        counterStainlessMat
      );
      serviceCounter.position.set(0, 1.68, 1.72);

      const awningTex = createStripedAwningTexture(td.stripeA, td.stripeB);
      const awningMesh = new THREE.Mesh(
        new THREE.BoxGeometry(4.1, 0.12, 1.45),
        new THREE.MeshStandardMaterial({ map: awningTex, roughness: 0.45 })
      );
      awningMesh.position.set(0, 3.05, 2.02);
      awningMesh.rotation.x = 0.22;

      const trSignTex = createPortalSignTexture(td.title, td.subtitle, td.signColor);
      const trSignMesh = new THREE.Mesh(
        new THREE.BoxGeometry(4.5, 1.15, 0.24),
        new THREE.MeshStandardMaterial({ map: trSignTex, roughness: 0.25 })
      );
      trSignMesh.position.set(0, 4.02, 0.35);

      trGroup.add(
        lowerBody,
        upperBody,
        roofCap,
        hitchBar,
        hitchJack,
        serviceWindow,
        serviceCounter,
        awningMesh,
        trSignMesh
      );
      scene.add(trGroup);
      cameraOccluders.push(lowerBody, upperBody, roofCap);

      const isRotated90 = Math.abs(Math.sin(td.rotY)) > 0.7;
      addCollider(
        td.x,
        1.8,
        td.z,
        isRotated90 ? 3.5 : 6.4,
        3.6,
        isRotated90 ? 6.4 : 3.5,
        true
      );
    }

    // 6 Carrinhos de Lanche + Conjuntos de Mesa e Cadeiras (radius: 2.2) posicionados na borda externa pavimentada
    const glassCaseMat = new THREE.MeshStandardMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.55,
      roughness: 0.15,
      metalness: 0.2,
    });
    const cartRedYellowUmbrellaTex = createStripedAwningTexture('#dc2626', '#facc15');
    const cartBlueWhiteUmbrellaTex = createStripedAwningTexture('#2563eb', '#ffffff');
    const tablePlasticMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4 });
    const stoolRedMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.45 });
    const stoolBlueMat = new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.45 });

    // Carrinhos de Lanche na Praça de Alimentação Sul/Leste (alinhados com os Bots Vendedores e >= 15u de qualquer portal)
    const snackCartCoords: {
      x: number;
      z: number;
      useRedYellow: boolean;
      tableDx: number;
      tableDz: number;
    }[] = [
      { x: 26.8, z: 13.5, useRedYellow: true, tableDx: -3.2, tableDz: 0 },
      { x: -10.5, z: 27.5, useRedYellow: true, tableDx: 0, tableDz: -3.0 },
      { x: -3.5, z: 27.5, useRedYellow: false, tableDx: 0, tableDz: -3.0 },
      { x: 3.5, z: 27.5, useRedYellow: true, tableDx: 0, tableDz: -3.0 },
    ];

    snackCartCoords.forEach((sc) => {
      if (!canPlaceProp(sc.x, sc.z, 1.4) || !isClearOfPortals(sc.x, sc.z, 5.2)) return;
      registerProp(sc.x, sc.z, 1.4);

      const cartGroup = new THREE.Group();
      cartGroup.position.set(sc.x, 0, sc.z);

      const cartBase = new THREE.Mesh(
        new THREE.BoxGeometry(1.75, 0.95, 1.15),
        new THREE.MeshStandardMaterial({
          color: sc.useRedYellow ? 0xdc2626 : 0x2563eb,
          roughness: 0.4,
        })
      );
      cartBase.position.y = 0.68;

      const cartTray = new THREE.Mesh(
        new THREE.BoxGeometry(1.9, 0.1, 1.28),
        hitchSteelMat
      );
      cartTray.position.y = 1.2;

      const displayCase = new THREE.Mesh(
        new THREE.BoxGeometry(1.65, 0.62, 1.05),
        glassCaseMat
      );
      displayCase.position.y = 1.56;

      const handleBar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.04, 0.04, 1.1, 8),
        hitchSteelMat
      );
      handleBar.rotation.x = Math.PI / 2;
      handleBar.position.set(-1.02, 1.1, 0);

      for (const cx of [-0.68, 0.68]) {
        for (const cz of [-0.52, 0.52]) {
          const cWheel = new THREE.Mesh(
            new THREE.CylinderGeometry(0.22, 0.22, 0.14, 12),
            wheelBlackMat
          );
          cWheel.rotation.x = Math.PI / 2;
          cWheel.position.set(cx, 0.22, cz);
          cartGroup.add(cWheel);
        }
      }

      const umbrellaPole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.05, 0.05, 2.6, 8),
        whitePoleMat
      );
      umbrellaPole.position.y = 2.15;

      const umbrellaCanopy = new THREE.Mesh(
        new THREE.ConeGeometry(1.65, 0.72, 8),
        new THREE.MeshStandardMaterial({
          map: sc.useRedYellow ? cartRedYellowUmbrellaTex : cartBlueWhiteUmbrellaTex,
          roughness: 0.45,
          side: THREE.DoubleSide,
        })
      );
      umbrellaCanopy.position.y = 3.45;

      cartGroup.add(cartBase, cartTray, displayCase, handleBar, umbrellaPole, umbrellaCanopy);
      addCollider(sc.x, 1.5, sc.z, 2.1, 3.0, 1.5, true);

      // Conjunto de Mesa e Cadeiras leves (empurráveis ao encostar/atropelar — nunca travam veículos!)
      const tx = sc.x + sc.tableDx;
      const tz = sc.z + sc.tableDz;
      if (canPlaceProp(tx, tz, 2.2)) {
        registerProp(tx, tz, 2.2);
        const tableGroup = new THREE.Group();
        const tableTop = new THREE.Mesh(
          new THREE.CylinderGeometry(0.78, 0.78, 0.08, 14),
          tablePlasticMat
        );
        tableTop.position.y = 0.76;
        const tableLeg = new THREE.Mesh(
          new THREE.CylinderGeometry(0.08, 0.16, 0.76, 10),
          whitePoleMat
        );
        tableLeg.position.y = 0.38;
        tableGroup.add(tableTop, tableLeg);
        scene.add(tableGroup);
        knockables.register(tableGroup, tx, 0, tz, 0, 0.78, 0);

        const stoolMat = sc.useRedYellow ? stoolRedMat : stoolBlueMat;
        const stool1 = new THREE.Mesh(
          new THREE.CylinderGeometry(0.28, 0.32, 0.44, 12),
          stoolMat
        );
        scene.add(stool1);
        knockables.register(stool1, tx - 0.88, 0.22, tz, 0, 0.42, 0.22);

        const stool2 = new THREE.Mesh(
          new THREE.CylinderGeometry(0.28, 0.32, 0.44, 12),
          stoolMat
        );
        scene.add(stool2);
        knockables.register(stool2, tx + 0.88, 0.22, tz, 0, 0.42, 0.22);
      }

      scene.add(cartGroup);
    });

    // Totem 3D de Ranking (Top 3 da Turma) em posição aberta voltado para o centro/spawn
    const totemGroup = new THREE.Group();
    totemGroup.position.set(-11.5, 0, 17.5);
    totemGroup.lookAt(0, 0, 9);
    const totemTex = createTop3TotemTexture(top3StudentsRef.current);
    const totemBoardMat = new THREE.MeshStandardMaterial({ map: totemTex, roughness: 0.3 });
    const totemBoard = new THREE.Mesh(new THREE.BoxGeometry(4.8, 4.8, 0.5), totemBoardMat);
    totemBoard.position.y = 3.2;
    const totemBase = new THREE.Mesh(
      new THREE.BoxGeometry(5.4, 0.9, 1.4),
      new THREE.MeshStandardMaterial({ color: 0x1e293b })
    );
    totemBase.position.y = 0.45;
    totemGroup.add(totemBase, totemBoard);
    scene.add(totemGroup);
    cameraOccluders.push(totemBoard);
    addCollider(-11.5, 2.5, 17.5, 4.4, 5.0, 2.6, true);

    updateTop3TotemRef.current = (list: StudentProfile[]) => {
      const nextTex = createTop3TotemTexture(list);
      const prevTex = totemBoardMat.map;
      totemBoardMat.map = nextTex;
      totemBoardMat.needsUpdate = true;
      prevTex?.dispose();
    };

    // Plataforma Círculo de Energia ("Zona de Farmar Aura") no quadrante Sudeste (livre de portais)
    const AURA_ZONE_X = 20.5;
    const AURA_ZONE_Z = 20.5;
    const AURA_ZONE_RADIUS = 3.6;

    const auraZoneGroup = new THREE.Group();
    auraZoneGroup.position.set(AURA_ZONE_X, 0, AURA_ZONE_Z);
    auraZoneGroup.lookAt(0, 0, 0);

    const auraPadBase = new THREE.Mesh(
      new THREE.CylinderGeometry(AURA_ZONE_RADIUS, AURA_ZONE_RADIUS + 0.35, 0.24, 32),
      new THREE.MeshStandardMaterial({
        color: 0x0f172a,
        roughness: 0.3,
        metalness: 0.6,
      })
    );
    auraPadBase.position.y = 0.12;

    const auraOuterRing = new THREE.Mesh(
      new THREE.TorusGeometry(AURA_ZONE_RADIUS - 0.15, 0.12, 12, 40),
      new THREE.MeshStandardMaterial({
        color: 0x00f5d4,
        emissive: 0x00f5d4,
        emissiveIntensity: 1.5,
      })
    );
    auraOuterRing.rotation.x = Math.PI / 2;
    auraOuterRing.position.y = 0.26;

    const auraInnerRing = new THREE.Mesh(
      new THREE.TorusGeometry(AURA_ZONE_RADIUS * 0.62, 0.09, 12, 32),
      new THREE.MeshStandardMaterial({
        color: 0xfacc15,
        emissive: 0xeab308,
        emissiveIntensity: 1.4,
      })
    );
    auraInnerRing.rotation.x = Math.PI / 2;
    auraInnerRing.position.y = 0.28;

    // Arco decorativo luminoso enquadrando a Zona de Farmar Aura
    const auraArchMesh = new THREE.Mesh(
      new THREE.TorusGeometry(AURA_ZONE_RADIUS - 0.2, 0.14, 12, 36, Math.PI),
      new THREE.MeshStandardMaterial({
        color: 0x00f5d4,
        emissive: 0x06b6d4,
        emissiveIntensity: 1.25,
        roughness: 0.25,
        metalness: 0.6,
      })
    );
    auraArchMesh.position.set(0, 0.25, -0.35);

    const auraSignTex = createPortalSignTexture(
      '✨ ZONA DE FARMAR AURA',
      'Fique no círculo: +Aura e +2 Coins / 10s',
      '#00f5d4'
    );
    const auraSignBoard = new THREE.Mesh(
      new THREE.BoxGeometry(5.6, 1.65, 0.24),
      new THREE.MeshStandardMaterial({ map: auraSignTex, roughness: 0.24 })
    );
    auraSignBoard.position.set(0, 4.75, -0.2);
    auraSignBoard.rotation.x = THREE.MathUtils.degToRad(10);

    auraZoneGroup.add(auraPadBase, auraOuterRing, auraInnerRing, auraArchMesh, auraSignBoard);
    scene.add(auraZoneGroup);

    // =========================================================================
    // GALERIA PERIFÉRICA DE 13 PORTAIS TECNOLÓGICOS (TODOS VIRADOS PARA O CENTRO)
    // =========================================================================
    interface TechPortalAnim {
      outerRing: THREE.Mesh;
      innerRing: THREE.Mesh;
      curtainTex: THREE.CanvasTexture;
      particles: { mesh: THREE.Mesh; baseAngle: number; speed: number; offset: number }[];
    }
    const techPortals: TechPortalAnim[] = [];
    const darkFrameMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.25,
      metalness: 0.85,
    });

    for (const p of portalDefs) {
      const pGroup = new THREE.Group();
      pGroup.position.set(p.x, 0, p.z);
      // Orientação rigorosa: a face frontal (+Z) e a placa do portal sempre apontam para o centro da Praça (0, 0, 0)
      pGroup.lookAt(0, 0, 0);

      const techPad = new THREE.Mesh(
        new THREE.CylinderGeometry(2.15, 2.45, 0.24, 24),
        darkFrameMat
      );
      techPad.position.y = 0.12;

      const padNeonRing = new THREE.Mesh(
        new THREE.TorusGeometry(2.12, 0.08, 12, 28),
        new THREE.MeshStandardMaterial({
          color: p.colorNum,
          emissive: p.colorNum,
          emissiveIntensity: 1.5,
        })
      );
      padNeonRing.rotation.x = Math.PI / 2;
      padNeonRing.position.y = 0.25;

      const outerFrame = new THREE.Mesh(
        new THREE.TorusGeometry(1.78, 0.22, 14, 32),
        darkFrameMat
      );
      outerFrame.position.y = 2.02;

      const outerNeonRing = new THREE.Mesh(
        new THREE.TorusGeometry(1.66, 0.09, 12, 32),
        new THREE.MeshStandardMaterial({
          color: p.colorNum,
          emissive: p.colorNum,
          emissiveIntensity: 1.6,
        })
      );
      outerNeonRing.position.set(0, 2.02, 0.13);

      const innerNeonRing = new THREE.Mesh(
        new THREE.TorusGeometry(1.3, 0.065, 12, 28),
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          emissive: p.colorNum,
          emissiveIntensity: 1.8,
        })
      );
      innerNeonRing.position.set(0, 2.02, -0.07);

      const holoTex = createHologramGridTexture(p.colorHex);
      const holoCurtain = new THREE.Mesh(
        new THREE.CircleGeometry(1.62, 28),
        new THREE.MeshBasicMaterial({
          map: holoTex,
          transparent: true,
          opacity: 0.45,
          side: THREE.DoubleSide,
        })
      );
      holoCurtain.position.y = 2.02;

      const pMat = new THREE.MeshBasicMaterial({ color: p.colorNum });
      const pGeo = new THREE.BoxGeometry(0.14, 0.14, 0.14);
      const portalParticles: { mesh: THREE.Mesh; baseAngle: number; speed: number; offset: number }[] = [];
      for (let k = 0; k < 8; k++) {
        const pm = new THREE.Mesh(pGeo, pMat);
        pGroup.add(pm);
        portalParticles.push({
          mesh: pm,
          baseAngle: (k / 8) * Math.PI * 2,
          speed: 1.4 + (k % 3) * 0.4,
          offset: k * 0.45,
        });
      }

      // Placa apoiada diretamente no topo do arco (y = 3.5) inclinada 12° para frente (legível de longe e de perto)
      const signTex = createPortalSignTexture(p.title, p.subtitle, p.colorHex);
      const signMesh = new THREE.Mesh(
        new THREE.BoxGeometry(4.0, 1.5, 0.22),
        new THREE.MeshStandardMaterial({
          map: signTex,
          roughness: 0.22,
          emissive: 0x0f172a,
          emissiveIntensity: 0.22,
        })
      );
      signMesh.position.set(0, 3.5, 0.34);
      signMesh.rotation.x = THREE.MathUtils.degToRad(12);

      pGroup.add(
        techPad,
        padNeonRing,
        outerFrame,
        outerNeonRing,
        innerNeonRing,
        holoCurtain,
        signMesh
      );
      scene.add(pGroup);

      techPortals.push({
        outerRing: outerNeonRing,
        innerRing: innerNeonRing,
        curtainTex: holoTex,
        particles: portalParticles,
      });
    }

    // =========================================================================
    // 3.3. 4 VEÍCULOS ESTACIONADOS DISPONÍVEIS PARA PASSEIO NA RUA
    // =========================================================================
    interface ActiveVehicleEntity {
      def: PlazaVehicleDef;
      kartRig: KartRig;
      x: number;
      y: number;
      z: number;
      rotY: number;
      speed: number;
      velY: number;
    }
    const vehicleEntities = new Map<string, ActiveVehicleEntity>();

    for (const vDef of PLAZA_VEHICLES) {
      // Vaga demarcada no asfalto
      const bayGroup = new THREE.Group();
      bayGroup.position.set(vDef.spawnX, 0.02, vDef.spawnZ);
      bayGroup.rotation.y = vDef.spawnRotY;
      const bayBorder = new THREE.Mesh(
        new THREE.BoxGeometry(2.6, 0.02, 4.2),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8, wireframe: true })
      );
      bayGroup.add(bayBorder);
      scene.add(bayGroup);

      const initStudent = studentRef.current;
      const kartRig = createKartRig(
        initStudent.avatarColor,
        initStudent.equippedHat,
        initStudent.equippedJersey,
        vDef.style,
        vDef.primaryHex,
        vDef.secondaryHex,
        initStudent.equippedBack ?? null,
        initStudent.equippedAura ?? null
      );
      // Enquanto estacionado sem motorista, ocultamos o avatar sentado no banco
      kartRig.driverRig.root.visible = false;
      kartRig.root.position.set(vDef.spawnX, 0, vDef.spawnZ);
      kartRig.root.rotation.y = vDef.spawnRotY;
      scene.add(kartRig.root);

      vehicleEntities.set(vDef.id, {
        def: vDef,
        kartRig,
        x: vDef.spawnX,
        y: 0,
        z: vDef.spawnZ,
        rotY: vDef.spawnRotY,
        speed: 0,
        velY: 0,
      });
    }

    // Bots Vendedores serão instanciados de forma assíncrona após o 1º frame renderizado (evita travamento mobile)

    // Pool leve de faíscas do escapamento ao dar grau de moto (> 26°)
    const wheelieSparkPool = new ParticlePool(64, graphicsQuality);
    scene.add(wheelieSparkPool.mesh);

    // Estado interno do "Dar Grau" (Wheelie) da moto
    let wheelieAngleDeg = 0;
    let motoLeanRad = 0;
    let wheelieHoldSec = 0;
    let wasWheelieActive = false;
    let lastWheelieRewardMs = -99999;
    let lastWheelieHudSec = 0;
    let sparkSpawnAccum = 0;

    // Nuvens 3D no Céu
    const clouds: { group: THREE.Group; speed: number }[] = [];
    const cloudMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });
    for (let i = 0; i < 12; i++) {
      const cg = new THREE.Group();
      for (let b = 0; b < 3; b++) {
        const puff = new THREE.Mesh(
          new THREE.BoxGeometry(5.5 + b * 2, 2.0 + (b % 2), 4.2 + b),
          cloudMat
        );
        puff.position.set(b * 2.8 - 2.5, (b % 2) * 0.6, 0);
        cg.add(puff);
      }
      const angle = (i / 12) * Math.PI * 2;
      cg.position.set(
        Math.cos(angle) * (48 + (i % 3) * 14),
        26 + (i % 4) * 5,
        Math.sin(angle) * (48 + (i % 3) * 14) - 10
      );
      scene.add(cg);
      clouds.push({ group: cg, speed: 1.2 + (i % 3) * 0.5 });
    }

    // Build Local Player Avatar Rig + Overhead Billboard + Speech Bubble + Meme "Fá!" Shockwave Ring
    const startStudent = studentRef.current;
    let localRig: AvatarRig = createAvatarRig(
      startStudent.avatarColor,
      startStudent.equippedHat,
      startStudent.equippedJersey,
      startStudent.equippedBack ?? null,
      startStudent.equippedAura ?? null
    );
    scene.add(localRig.root);

    // Troca cor/chapéu/fantasia/costas/aura em tempo real sem destruir ou resetar a cena 3D
    rebuildLocalCosmeticsRef.current = (color, hat, jersey, back, aura) => {
      const prevPos = localRig.root.position.clone();
      const prevRotY = localRig.root.rotation.y;
      const prevVis = localRig.root.visible;
      scene.remove(localRig.root);
      const nextLocal = createAvatarRig(color, hat, jersey, back, aura);
      nextLocal.root.position.copy(prevPos);
      nextLocal.root.rotation.y = prevRotY;
      nextLocal.root.visible = prevVis;
      scene.add(nextLocal.root);
      localRig = nextLocal;

      vehicleEntities.forEach((ve) => {
        const prevDriver = ve.kartRig.driverRig;
        const parent = prevDriver.root.parent;
        if (!parent) return;
        const dPos = prevDriver.root.position.clone();
        const dRot = prevDriver.root.rotation.clone();
        const dScale = prevDriver.root.scale.clone();
        const dVis = prevDriver.root.visible;
        const lArmRot = prevDriver.leftArmPivot.rotation.clone();
        const rArmRot = prevDriver.rightArmPivot.rotation.clone();
        const lLegRot = prevDriver.leftLegPivot.rotation.clone();
        const rLegRot = prevDriver.rightLegPivot.rotation.clone();
        const bodyRot = prevDriver.bodyGroup.rotation.clone();

        parent.remove(prevDriver.root);
        const nextDriver = createAvatarRig(color, hat, jersey, back, aura);
        nextDriver.root.position.copy(dPos);
        nextDriver.root.rotation.copy(dRot);
        nextDriver.root.scale.copy(dScale);
        nextDriver.root.visible = dVis;
        nextDriver.leftArmPivot.rotation.copy(lArmRot);
        nextDriver.rightArmPivot.rotation.copy(rArmRot);
        nextDriver.leftLegPivot.rotation.copy(lLegRot);
        nextDriver.rightLegPivot.rotation.copy(rLegRot);
        nextDriver.bodyGroup.rotation.copy(bodyRot);
        parent.add(nextDriver.root);
        ve.kartRig.driverRig = nextDriver;
      });
    };

    // Anel de Pulso Dourado/Vermelho para o Meme "Fá! 🎺💥"
    const faShockwaveRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.1, 0.16, 12, 36),
      new THREE.MeshBasicMaterial({
        color: 0xef4444,
        transparent: true,
        opacity: 0,
      })
    );
    faShockwaveRing.rotation.x = Math.PI / 2;
    faShockwaveRing.position.y = 1.1;
    scene.add(faShockwaveRing);

    const faShockwaveInner = new THREE.Mesh(
      new THREE.TorusGeometry(0.75, 0.14, 12, 32),
      new THREE.MeshBasicMaterial({
        color: 0xfacc15,
        transparent: true,
        opacity: 0,
      })
    );
    faShockwaveInner.rotation.x = Math.PI / 2;
    faShockwaveInner.position.y = 1.2;
    scene.add(faShockwaveInner);

    let lastRenderedAuraPower = student.auraPower || 0;
    let lastRenderedFarming = false;
    let lastRenderedTitle: string | null = student.equippedTitle || null;

    const localLabelSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: createBillboardTexture(
          student.name,
          student.grade,
          student.school,
          lastRenderedAuraPower,
          lastRenderedFarming,
          lastRenderedTitle
        ),
        transparent: true,
        depthWrite: false,
      })
    );
    localLabelSprite.scale.set(2.05, 0.42, 1);
    localLabelSprite.position.set(0, 2.65, 0);
    localLabelSprite.raycast = () => {};
    scene.add(localLabelSprite);

    const localChatSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ transparent: true, opacity: 0, depthWrite: false })
    );
    localChatSprite.scale.set(2.9, 0.8, 1);
    localChatSprite.position.set(0, 3.38, 0);
    localChatSprite.raycast = () => {};
    scene.add(localChatSprite);
    let lastRenderedChatMsg: string | null = null;

    // Build Classmate Bots + Dynamic 60 FPS Real Online Peer Pool
    interface PeerEntity {
      id: string;
      rig: AvatarRig;
      baseX: number;
      baseZ: number;
      phase: number;
      chatSprite: THREE.Sprite;
      lastChat: string | null;
      isSimFarming: boolean;
    }
    const peerEntities = new Map<string, PeerEntity>();

    const initialClassmates = simulatedClassmatesRef.current;
    initialClassmates.forEach((mate, idx) => {
      const jersey = mate.equippedJersey || CLASSMATE_JERSEYS[idx % CLASSMATE_JERSEYS.length];
      const rig = createAvatarRig(
        mate.avatarColor,
        mate.equippedHat,
        jersey,
        mate.equippedBack ?? null,
        mate.equippedAura ?? null
      );
      const isSimFarming = idx === 0;
      const angle = ((idx + 1) / initialClassmates.length) * Math.PI * 2;
      const bx = isSimFarming ? AURA_ZONE_X - 1.4 : Math.cos(angle) * 7.5;
      const bz = isSimFarming ? AURA_ZONE_Z + 0.8 : Math.sin(angle) * 5.5 + 5.5;
      rig.root.position.set(bx, 0, bz);

      const label = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: createBillboardTexture(
            mate.name,
            mate.grade,
            mate.school,
            (idx + 2) * 15,
            isSimFarming,
            mate.equippedTitle || null
          ),
          transparent: true,
          depthWrite: false,
        })
      );
      label.scale.set(1.95, 0.4, 1);
      label.position.set(0, 2.65, 0);
      label.raycast = () => {};
      rig.root.add(label);

      const chatSp = new THREE.Sprite(
        new THREE.SpriteMaterial({ transparent: true, opacity: 0, depthWrite: false })
      );
      chatSp.scale.set(2.85, 0.78, 1);
      chatSp.position.set(0, 3.35, 0);
      chatSp.raycast = () => {};
      rig.root.add(chatSp);

      scene.add(rig.root);
      peerEntities.set(mate.id, {
        id: mate.id,
        rig,
        baseX: bx,
        baseZ: bz,
        phase: idx * 1.7,
        chatSprite: chatSp,
        lastChat: null,
        isSimFarming,
      });
    });

    // Dynamic Real Online Peers (spawned/interpolated at 60 FPS for up to 15 closest connected students)
    interface LiveOnlinePeerEntity {
      id: string;
      group: THREE.Group;
      avatarRig: AvatarRig;
      kartRig: KartRig | null;
      kartStyle: VehicleModelStyle | null;
      appearanceKey: string;
      labelSprite: THREE.Sprite;
      chatSprite: THREE.Sprite;
      lastChat: string | null;
      lastTitle: string | null;
      lastAuraPower: number;
      lastFarming: boolean;
      curPos: THREE.Vector3;
      curRotY: number;
      lastSeenMs: number;
    }
    const dynamicOnlinePeers = new Map<string, LiveOnlinePeerEntity>();
    const _peerTargetPos = new THREE.Vector3();

    // Connect Realtime Presence Manager (Full 4-Slot Cosmetic Presence + 'avatar_appearance' + 5 Hz 'player_state')
    const initialPresence: OnlinePlayerPresence = {
      id: student.id,
      name: student.name,
      grade: student.grade,
      school: student.school,
      avatarColor: student.avatarColor,
      equippedHat: student.equippedHat || null,
      equippedJersey: student.equippedJersey || null,
      equippedBack: student.equippedBack || null,
      equippedAura: student.equippedAura || null,
      equippedTitle: student.equippedTitle || null,
      movementStyle: student.movementStyle || 'classic',
      auraPower: student.auraPower || 0,
      auraLevel: computeAuraLevel(student.auraPower || 0),
      isFarmingAura: false,
      drivingVehicleId: null,
      isDriving: false,
      isWheelie: false,
      isJumping: false,
      vehicleType: null,
      x: 0,
      y: 0,
      z: 9,
      rotY: 0,
      isMoving: false,
      emote: null,
      emoteTimestamp: 0,
      chatMessage: null,
      chatTimestamp: 0,
      updatedAt: Date.now(),
    };
    const presence = new PlazaPresenceManager(initialPresence, (peers) => {
      setOnlinePeers(peers.filter((p) => p.id !== student.id));
    });
    presence.start();
    presenceManagerRef.current = presence;

    // Local Player Physics & Controls in Plaza
    const pos = { x: 0, y: 0, z: 9 };
    const vel = { x: 0, y: 0, z: 0 };
    let isGrounded = true;
    const MOVE_SPEED = 9.0;
    const GRAVITY = -28;
    const JUMP_VEL = 11.4;
    const HALF_W = 0.45;
    const HALF_D = 0.45;
    const STEP_HEIGHT = 0.5;
    let portalTriggered = false;
    let lastNearbyVehicleId: string | null = null;
    let lastNearbyPortalId: string | null = null;

    let cameraYaw = 0;
    let cameraPitchOffset = 0;
    let curFov = initialPortrait ? 82 : 72;
    let curCamDist = 11.0;
    let curCamPitch = THREE.MathUtils.degToRad(26);
    let curLookY = 2.2;
    let curLookFwd = 3.2;

    const keys = new Set<string>();
    let prevJumpTouch = false;
    let draggingCam = false;
    let camPointerId: number | null = null;
    let lastCamX = 0;
    let lastCamY = 0;
    let lastManualCamDragMs = 0;

    // Reusable anti-clipping Raycaster & vectors (zero per-frame allocations)
    const camRaycaster = new THREE.Raycaster();
    const camOrigin = new THREE.Vector3();
    const camDir = new THREE.Vector3();
    const wrapAngleDiff = (target: number, current: number) =>
      Math.atan2(Math.sin(target - current), Math.cos(target - current));

    const onKeyDown = (e: KeyboardEvent) => keys.add(e.code);
    const onKeyUp = (e: KeyboardEvent) => keys.delete(e.code);
    const onPointerDown = (e: PointerEvent) => {
      if (camPointerId !== null) return;
      camPointerId = e.pointerId;
      draggingCam = true;
      lastCamX = e.clientX;
      lastCamY = e.clientY;
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!draggingCam || e.pointerId !== camPointerId) return;
      const dx = e.clientX - lastCamX;
      const dy = e.clientY - lastCamY;
      lastCamX = e.clientX;
      lastCamY = e.clientY;
      if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
        lastManualCamDragMs = performance.now();
      }
      cameraYawTargetRef.current -= dx * 0.0065;
      cameraPitchOffset = THREE.MathUtils.clamp(cameraPitchOffset + dy * 0.004, -0.24, 0.45);
    };
    const onPointerUp = (e: PointerEvent) => {
      if (e.pointerId === camPointerId) {
        draggingCam = false;
        camPointerId = null;
        lastManualCamDragMs = performance.now();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      isPortraitRef.current = h > w;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);

    let lastBroadcast = 0;
    const clock = new THREE.Clock();
    let frameId = 0;
    let deferredExpandRaf = 0;
    let firstFrameRendered = false;
    let disposed = false;
    setSceneReady(false);

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (disposed) return;
      const delta = Math.min(clock.getDelta(), 0.045);
      const elapsed = clock.getElapsedTime();
      const now = Date.now();

      // 1. Animate 3 Flagpoles Wave (Brasil, Pará e Bragança-PA)
      flagRig.animate(elapsed);

      // Animate Technological Hologram Portals
      techPortals.forEach((tp, pIdx) => {
        tp.curtainTex.offset.y = (elapsed * 0.45 + pIdx * 0.2) % 1;
        tp.outerRing.rotation.z = elapsed * 1.4;
        tp.innerRing.rotation.z = -elapsed * 2.2;
        const scalePulse = 1 + Math.sin(elapsed * 3.5 + pIdx) * 0.04;
        tp.innerRing.scale.set(scalePulse, scalePulse, 1);

        tp.particles.forEach((pt) => {
          const cycle = (elapsed * pt.speed + pt.offset) % 4.2;
          const angle = pt.baseAngle + elapsed * 1.8;
          const rad = 1.85 + Math.sin(cycle * 2) * 0.25;
          pt.mesh.position.set(
            Math.cos(angle) * rad,
            0.4 + cycle,
            Math.sin(angle) * 0.35
          );
          pt.mesh.rotation.x = elapsed * 3;
          pt.mesh.rotation.y = elapsed * 2.5;
        });
      });

      auraOuterRing.rotation.z = elapsed * 1.8;
      auraInnerRing.rotation.z = -elapsed * 2.6;

      clouds.forEach((cl) => {
        cl.group.position.x += cl.speed * delta;
        if (cl.group.position.x > 85) cl.group.position.x = -85;
      });

      plazaFlora.update(elapsed);

      // Handle Teleport to Aura Zone button click
      if (teleportToAuraZoneRef.current) {
        teleportToAuraZoneRef.current = false;
        pos.x = AURA_ZONE_X;
        pos.y = 0.25;
        pos.z = AURA_ZONE_Z;
        vel.x = 0;
        vel.y = 0;
        vel.z = 0;
      }

      // Handle Enter / Exit Vehicle Requests
      if (enterVehicleRequestRef.current) {
        const targetId = enterVehicleRequestRef.current;
        enterVehicleRequestRef.current = null;
        const veh = vehicleEntities.get(targetId);
        if (veh) {
          drivingVehicleIdRef.current = targetId;
          setDrivingVehicleId(targetId);
          setNearbyVehicle(null);
          lastNearbyVehicleId = null;
          veh.kartRig.driverRig.root.visible = true;
          localRig.root.visible = false;
          pos.x = veh.x;
          pos.y = veh.y;
          pos.z = veh.z;
          cameraYawTargetRef.current = veh.rotY;
          cameraResetRequestRef.current = true;
          wheelieAngleDeg = 0;
          motoLeanRad = 0;
          wheelieHoldSec = 0;
          wasWheelieActive = false;
          wheeliePressedRef.current = false;
          setWheelieHoldingUi(false);
          setWheelieTimerSec(0);
          soundEngine.startEngineLoop(isMotorcycleStyle(veh.def.style) ? 'moto' : 'car');
        }
      }

      if (exitVehicleRequestRef.current && drivingVehicleIdRef.current) {
        exitVehicleRequestRef.current = false;
        const activeVeh = vehicleEntities.get(drivingVehicleIdRef.current);
        if (activeVeh) {
          activeVeh.speed = 0;
          activeVeh.kartRig.driverRig.root.visible = false;
          animateKartRig(activeVeh.kartRig, 0, 0, false, 0, elapsed, delta, 0, 0);
          pos.x = activeVeh.x + Math.cos(activeVeh.rotY) * 2.2;
          pos.y = 0.1;
          pos.z = activeVeh.z - Math.sin(activeVeh.rotY) * 2.2;
        }
        wheelieAngleDeg = 0;
        motoLeanRad = 0;
        wheelieHoldSec = 0;
        wasWheelieActive = false;
        wheeliePressedRef.current = false;
        setWheelieHoldingUi(false);
        setWheelieTimerSec(0);
        soundEngine.stopEngineLoop();
        drivingVehicleIdRef.current = null;
        setDrivingVehicleId(null);
        localRig.root.visible = true;
        cameraResetRequestRef.current = true;
      }

      // 2. Read Movement / Steering Input
      let inputX = mobileInputRef.current.moveX;
      let inputY = mobileInputRef.current.moveY;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) inputX -= 1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) inputX += 1;
      if (keys.has('KeyW') || keys.has('ArrowUp') || driveControlsRef.current.throttle) inputY += 1;
      if (keys.has('KeyS') || keys.has('ArrowDown') || driveControlsRef.current.brakeReverse)
        inputY -= 1;

      const activeVehId = drivingVehicleIdRef.current;
      const activeVehicle = activeVehId ? vehicleEntities.get(activeVehId) || null : null;

      let horizSpeed = 0;

      if (activeVehicle) {
        // =====================================================================
        // MODO DIREÇÃO DE CARRO / MOTO (+ MECÂNICA "DAR GRAU") EM BRAGANÇA
        // =====================================================================
        const isMoto = isMotorcycleStyle(activeVehicle.def.style);
        const modalPaused = deliveryQuizOpenRef.current;
        const steer = modalPaused ? 0 : THREE.MathUtils.clamp(inputX, -1, 1);
        const throttle = modalPaused ? 0 : THREE.MathUtils.clamp(inputY, -1, 1);
        const MAX_SPEED = isMoto ? 24.5 : 20.5;
        const REVERSE_MAX = isMoto ? -7.5 : -9.0;
        const accelDamp = isMoto ? 5.6 : 4.5;

        if (modalPaused) {
          activeVehicle.speed = THREE.MathUtils.damp(activeVehicle.speed, 0, 10, delta);
        } else if (throttle > 0.05) {
          activeVehicle.speed = THREE.MathUtils.damp(
            activeVehicle.speed,
            MAX_SPEED * throttle,
            accelDamp,
            delta
          );
        } else if (throttle < -0.05) {
          activeVehicle.speed = THREE.MathUtils.damp(
            activeVehicle.speed,
            REVERSE_MAX * Math.abs(throttle),
            5.5,
            delta
          );
        } else {
          activeVehicle.speed = THREE.MathUtils.damp(activeVehicle.speed, 0, 4.0, delta);
        }

        if (Math.abs(activeVehicle.speed) > 0.4) {
          const turnDir = activeVehicle.speed >= 0 ? 1 : -1;
          const steerRate = isMoto ? 2.45 : 2.1;
          activeVehicle.rotY -= steer * steerRate * turnDir * delta;
        }

        // Kart / Moto faces -Z in local space
        const forwardX = -Math.sin(activeVehicle.rotY);
        const forwardZ = -Math.cos(activeVehicle.rotY);
        let nextX = activeVehicle.x + forwardX * activeVehicle.speed * delta;
        let nextZ = activeVehicle.z + forwardZ * activeVehicle.speed * delta;

        // Mantém o veículo dentro dos limites expandidos da cidade de Bragança
        nextX = THREE.MathUtils.clamp(nextX, EXPANDED_MAP_BOUNDS.minX, EXPANDED_MAP_BOUNDS.maxX);
        nextZ = THREE.MathUtils.clamp(nextZ, EXPANDED_MAP_BOUNDS.minZ, EXPANDED_MAP_BOUNDS.maxZ);

        // Colisão simples do veículo com obstáculos altos (h > 0.5)
        let collided = false;
        const hitHalf = isMoto ? 0.78 : 1.1;
        for (const c of plazaColliders) {
          if (c.h <= 0.5) continue;
          const overlapX = nextX + hitHalf > c.x - c.w / 2 && nextX - hitHalf < c.x + c.w / 2;
          const overlapZ = nextZ + hitHalf > c.z - c.d / 2 && nextZ - hitHalf < c.z + c.d / 2;
          if (overlapX && overlapZ) {
            activeVehicle.speed *= -0.35;
            nextX = activeVehicle.x;
            nextZ = activeVehicle.z;
            collided = true;
            break;
          }
        }

        activeVehicle.x = nextX;
        activeVehicle.z = nextZ;

        const vehGroundY = Math.max(
          expansion ? expansion.getGroundHeightAt(activeVehicle.x, activeVehicle.z) : 0,
          playground.getGroundHeightAt(activeVehicle.x, activeVehicle.z)
        );

        // Verifica salto suave nas lombadas (quebra-molas), rampas acrobáticas e Pista de Manobras
        if (activeVehicle.y <= vehGroundY + 0.18 && Math.abs(activeVehicle.speed) > 3.5) {
          for (const sb of speedBumpCoords) {
            if (Math.hypot(activeVehicle.x - sb.x, activeVehicle.z - sb.z) < 2.2) {
              activeVehicle.velY = 4.8;
              soundEngine.playJump();
              break;
            }
          }
          for (const jr of jumpRampCoords) {
            if (Math.hypot(activeVehicle.x - jr.x, activeVehicle.z - jr.z) < 2.5) {
              activeVehicle.velY = 9.8;
              soundEngine.playJumpPad();
              break;
            }
          }
          if (expansion) {
            for (const er of expansion.jumpRamps) {
              if (Math.hypot(activeVehicle.x - er.x, activeVehicle.z - er.z) < 3.0) {
                activeVehicle.velY = 10.8;
                soundEngine.playJumpPad();
                break;
              }
            }
          }
          for (const sr of playground.stuntRamps) {
            if (Math.hypot(activeVehicle.x - sr.x, activeVehicle.z - sr.z) < sr.radius) {
              activeVehicle.velY = sr.launchVy;
              soundEngine.playJumpPad();
              break;
            }
          }
        }

        activeVehicle.velY += GRAVITY * delta;
        activeVehicle.y += activeVehicle.velY * delta;
        if (activeVehicle.y < vehGroundY) {
          activeVehicle.y = vehGroundY;
          activeVehicle.velY = 0;
        }

        // Mecânica "Dar Grau" (Empinar Moto) + Faíscas no Escapamento + Recompensa 3s
        if (isMoto) {
          const wheelieKeyHeld =
            wheeliePressedRef.current ||
            keys.has('ShiftLeft') ||
            keys.has('ShiftRight') ||
            keys.has('Space');
          const wantsWheelie =
            !modalPaused &&
            !collided &&
            wheelieKeyHeld &&
            activeVehicle.speed > 4.2 &&
            activeVehicle.y <= vehGroundY + 0.3;

          if (wantsWheelie && !wasWheelieActive) {
            soundEngine.playWheelieBoost();
          } else if (!wantsWheelie && wasWheelieActive && wheelieAngleDeg > 18) {
            soundEngine.playExhaustPop();
          }
          wasWheelieActive = wantsWheelie;

          const targetWheelieDeg = collided ? 0 : wantsWheelie ? 36 : 0;
          wheelieAngleDeg = THREE.MathUtils.damp(
            wheelieAngleDeg,
            targetWheelieDeg,
            wantsWheelie ? 7.8 : 9.5,
            delta
          );

          const speedFactor = Math.min(1, Math.abs(activeVehicle.speed) / 14);
          const targetLean = -steer * 0.384 * speedFactor;
          motoLeanRad = THREE.MathUtils.damp(motoLeanRad, targetLean, 9.5, delta);

          // Emite faíscas laranja/douradas no escapamento quando ângulo > 26° em movimento
          if (wheelieAngleDeg > 26 && activeVehicle.speed > 5.0) {
            sparkSpawnAccum += delta;
            if (sparkSpawnAccum >= 0.038) {
              sparkSpawnAccum = 0;
              const tailX = activeVehicle.x - forwardX * 1.18;
              const tailY = activeVehicle.y + 0.18;
              const tailZ = activeVehicle.z - forwardZ * 1.18;
              wheelieSparkPool.emit(
                tailX + (Math.random() - 0.5) * 0.16,
                tailY,
                tailZ + (Math.random() - 0.5) * 0.16,
                -forwardX * (4.5 + Math.random() * 2.5) + (Math.random() - 0.5) * 1.8,
                1.4 + Math.random() * 2.2,
                -forwardZ * (4.5 + Math.random() * 2.5) + (Math.random() - 0.5) * 1.8,
                Math.random() < 0.55 ? 0xf97316 : 0xfacc15,
                0.14 + Math.random() * 0.08,
                0.32,
                8.5
              );
            }
          }

          if (wheelieAngleDeg >= 24 && activeVehicle.speed > 4.2 && !collided) {
            wheelieHoldSec += delta;
            const rounded = Math.round(wheelieHoldSec * 10) / 10;
            if (rounded !== lastWheelieHudSec) {
              lastWheelieHudSec = rounded;
              setWheelieTimerSec(rounded);
            }
            const nowMs = performance.now();
            if (wheelieHoldSec >= 3.0 && nowMs - lastWheelieRewardMs >= 12000) {
              lastWheelieRewardMs = nowMs;
              wheelieHoldSec = 0;
              lastWheelieHudSec = 0;
              setWheelieTimerSec(0);
              soundEngine.playCorrect();
              setAuraToast('🔥 GRAU PERFEITO! +2 BloxCoins & +5 Aura!');
              window.setTimeout(() => setAuraToast(null), 2600);
              const cur = studentRef.current;
              callbacksRef.current.onUpdateStudent({
                ...cur,
                coins: cur.coins + 2,
                auraPower: (cur.auraPower || 0) + 5,
              });
            }
          } else if (wheelieHoldSec > 0 || lastWheelieHudSec > 0) {
            wheelieHoldSec = 0;
            lastWheelieHudSec = 0;
            setWheelieTimerSec(0);
          }
        } else {
          wheelieAngleDeg = 0;
          motoLeanRad = 0;
        }

        // Atualiza síntese contínua de motor (carro / moto + boost do grau)
        soundEngine.updateEngineSound(
          Math.min(1, Math.abs(activeVehicle.speed) / MAX_SPEED),
          isMoto && wheelieAngleDeg > 14
        );

        activeVehicle.kartRig.root.position.set(
          activeVehicle.x,
          activeVehicle.y,
          activeVehicle.z
        );
        activeVehicle.kartRig.root.rotation.y = activeVehicle.rotY;

        animateKartRig(
          activeVehicle.kartRig,
          activeVehicle.speed,
          steer,
          activeVehicle.speed > 12 || wheelieAngleDeg > 22,
          0,
          elapsed,
          delta,
          (wheelieAngleDeg * Math.PI) / 180,
          motoLeanRad
        );

        pos.x = activeVehicle.x;
        pos.y = activeVehicle.y;
        pos.z = activeVehicle.z;
        localRig.root.rotation.y = activeVehicle.rotY;
        horizSpeed = Math.abs(activeVehicle.speed);

        // Câmera acompanha automaticamente atrás da traseira do veículo (shortest-arc, respeitando drag manual)
        const manualCooldownDone = !draggingCam && performance.now() - lastManualCamDragMs > 900;
        if (manualCooldownDone && (Math.abs(activeVehicle.speed) > 0.5 || Math.abs(steer) > 0.05)) {
          const yawDiff = wrapAngleDiff(activeVehicle.rotY, cameraYawTargetRef.current);
          cameraYawTargetRef.current += yawDiff * Math.min(1, delta * 5.2);
        }
        cameraYaw += wrapAngleDiff(cameraYawTargetRef.current, cameraYaw) * Math.min(1, delta * 9.5);
      } else {
        // =====================================================================
        // MODO A PÉ NA PRAÇA E EXPANSÃO URBANA
        // =====================================================================
        const mag = Math.hypot(inputX, inputY);
        if (mag > 1) {
          inputX /= mag;
          inputY /= mag;
        }

        cameraYaw += wrapAngleDiff(cameraYawTargetRef.current, cameraYaw) * Math.min(1, delta * 12);
        const sinY = Math.sin(cameraYaw);
        const cosY = Math.cos(cameraYaw);
        const worldVx = (inputX * cosY - inputY * sinY) * MOVE_SPEED;
        const worldVz = (-inputX * sinY - inputY * cosY) * MOVE_SPEED;

        vel.x = THREE.MathUtils.damp(vel.x, worldVx, 16, delta);
        vel.z = THREE.MathUtils.damp(vel.z, worldVz, 16, delta);

        const jumpTouch = mobileInputRef.current.jumpPressed;
        if ((keys.has('Space') || (jumpTouch && !prevJumpTouch)) && isGrounded) {
          vel.y = JUMP_VEL;
          isGrounded = false;
          soundEngine.playJump();
        }
        prevJumpTouch = jumpTouch;

        // AABB Collision Resolution with Auto-Step
        pos.x = THREE.MathUtils.clamp(
          pos.x + vel.x * delta,
          EXPANDED_MAP_BOUNDS.minX,
          EXPANDED_MAP_BOUNDS.maxX
        );
        for (const c of plazaColliders) {
          if (!c.blockPlayer) continue;
          const cTop = c.y + c.h / 2;
          const cBot = c.y - c.h / 2;
          if (pos.y + 2.3 <= cBot || pos.y >= cTop - 0.05) continue;

          const overlapZ = pos.z + HALF_D > c.z - c.d / 2 && pos.z - HALF_D < c.z + c.d / 2;
          if (!overlapZ) continue;

          const cLeft = c.x - c.w / 2;
          const cRight = c.x + c.w / 2;
          if (pos.x + HALF_W > cLeft && pos.x - HALF_W < cRight) {
            if (cTop <= pos.y + STEP_HEIGHT) continue;
            if (vel.x > 0) pos.x = cLeft - HALF_W;
            else if (vel.x < 0) pos.x = cRight + HALF_W;
            vel.x = 0;
          }
        }

        pos.z = THREE.MathUtils.clamp(
          pos.z + vel.z * delta,
          EXPANDED_MAP_BOUNDS.minZ,
          EXPANDED_MAP_BOUNDS.maxZ
        );
        for (const c of plazaColliders) {
          if (!c.blockPlayer) continue;
          const cTop = c.y + c.h / 2;
          const cBot = c.y - c.h / 2;
          if (pos.y + 2.3 <= cBot || pos.y >= cTop - 0.05) continue;

          const overlapX = pos.x + HALF_W > c.x - c.w / 2 && pos.x - HALF_W < c.x + c.w / 2;
          if (!overlapX) continue;

          const cBack = c.z - c.d / 2;
          const cFront = c.z + c.d / 2;
          if (pos.z + HALF_D > cBack && pos.z - HALF_D < cFront) {
            if (cTop <= pos.y + STEP_HEIGHT) continue;
            if (vel.z > 0) pos.z = cBack - HALF_D;
            else if (vel.z < 0) pos.z = cFront + HALF_D;
            vel.z = 0;
          }
        }

        vel.y += GRAVITY * delta;
        pos.y += vel.y * delta;

        let supportY = Math.max(
          expansion ? expansion.getGroundHeightAt(pos.x, pos.z) : 0,
          playground.getGroundHeightAt(pos.x, pos.z)
        );
        for (const c of plazaColliders) {
          if (!c.blockPlayer) continue;
          const overlapX = pos.x + HALF_W > c.x - c.w / 2 && pos.x - HALF_W < c.x + c.w / 2;
          const overlapZ = pos.z + HALF_D > c.z - c.d / 2 && pos.z - HALF_D < c.z + c.d / 2;
          if (!overlapX || !overlapZ) continue;

          const cTop = c.y + c.h / 2;
          if (pos.y + STEP_HEIGHT >= cTop && cTop > supportY) {
            supportY = cTop;
          }
        }

        if (pos.y <= supportY) {
          pos.y = supportY;
          vel.y = 0;
          isGrounded = true;
        }

        horizSpeed = Math.hypot(vel.x, vel.z);
        if (horizSpeed > 0.5) {
          const targetAngle = Math.atan2(vel.x, vel.z);
          let diff = targetAngle - localRig.root.rotation.y;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          localRig.root.rotation.y += diff * Math.min(1, delta * 14);

          // Giro automático suave da câmera para trás das costas do personagem ao virar ou andar
          const manualCooldownDone = !draggingCam && performance.now() - lastManualCamDragMs > 950;
          if (manualCooldownDone && inputY > -0.45) {
            const desiredBackYaw = localRig.root.rotation.y + Math.PI;
            const camDiff = wrapAngleDiff(desiredBackYaw, cameraYawTargetRef.current);
            const followRate = Math.abs(inputX) > 0.15 ? 2.6 : 1.7;
            cameraYawTargetRef.current += camDiff * Math.min(1, delta * followRate);
          }
        }

        // Detecta proximidade (< 3.5u) de qualquer veículo estacionado (Praça + Orla do Caeté)
        let foundNear: PlazaVehicleDef | null = null;
        vehicleEntities.forEach((ve) => {
          const d = Math.hypot(pos.x - ve.x, pos.z - ve.z);
          if (d < 3.5 && !foundNear) {
            foundNear = ve.def;
          }
        });
        const foundId = foundNear ? (foundNear as PlazaVehicleDef).id : null;
        if (foundId !== lastNearbyVehicleId) {
          lastNearbyVehicleId = foundId;
          setNearbyVehicle(foundNear);
        }
      }

      // Atualiza Física dos Objetos Leves Empurráveis (cones, barreiras, mesas, banquinhos, lixeiras)
      const moverVx = activeVehicle ? -Math.sin(activeVehicle.rotY) * activeVehicle.speed : vel.x;
      const moverVz = activeVehicle ? -Math.cos(activeVehicle.rotY) * activeVehicle.speed : vel.z;
      const moverRad = activeVehicle
        ? isMotorcycleStyle(activeVehicle.def.style)
          ? 0.85
          : 1.2
        : 0.58;
      const knockRes = knockables.update(
        delta,
        elapsed,
        pos.x,
        pos.y,
        pos.z,
        moverVx,
        moverVz,
        moverRad,
        Boolean(activeVehicle),
        expansion ? expansion.getGroundHeightAt : () => 0
      );
      if (knockRes.bumped) {
        soundEngine.playPropBump(knockRes.hitIntensity);
        // Redução máxima de 5% ao empurrar objetos leves — o veículo nunca trava!
        if (activeVehicle) {
          activeVehicle.speed *= 0.95;
        }
      }

      // Atualiza Faíscas do Grau, Bots Vendedores e Playground Interativo + Pista de Manobras
      wheelieSparkPool.update(delta);
      vendors?.update(elapsed, delta, pos.x, pos.z);

      const pgRes = playground.update({
        elapsed,
        delta,
        playerX: pos.x,
        playerY: pos.y,
        playerZ: pos.z,
        playerVx: moverVx,
        playerVz: moverVz,
        isDriving: Boolean(activeVehicle),
        isGrounded,
        onTrampolineBounce: () => {
          soundEngine.playJumpPad();
        },
        onStuntBoost: (label) => {
          soundEngine.playCorrect();
          setAuraToast(`🔥 ${label} +2 BloxCoins!`);
          window.setTimeout(() => setAuraToast(null), 2200);
          const cur = studentRef.current;
          callbacksRef.current.onUpdateStudent({
            ...cur,
            coins: cur.coins + 2,
          });
        },
        onGoalScored: (kind) => {
          soundEngine.playCorrect();
          setAuraToast(
            kind === 'basquete'
              ? '🏀 CESTAÇA NA PRAÇA! +3 BloxCoins!'
              : '⚽ GOLAÇO NA MINI-QUADRA! +3 BloxCoins!'
          );
          window.setTimeout(() => setAuraToast(null), 2400);
          const cur = studentRef.current;
          callbacksRef.current.onUpdateStudent({
            ...cur,
            coins: cur.coins + 3,
          });
        },
      });
      if (!activeVehicle) {
        if (pgRes.overrideVelY !== null) {
          vel.y = pgRes.overrideVelY;
          isGrounded = false;
        }
        if (pgRes.pushDx !== 0 || pgRes.pushDz !== 0) {
          pos.x += pgRes.pushDx;
          pos.z += pgRes.pushDz;
        }
        if (pgRes.slideVx !== null && pgRes.slideVz !== null) {
          vel.x = pgRes.slideVx;
          vel.z = pgRes.slideVz;
        }
      }

      // Atualiza Moedas Coletáveis (20x, +3 BloxCoins cada — sem resetar a cena 3D!) e Entrega Expressa de Bragança
      const distMeters = expansion
        ? expansion.update({
        elapsed,
        delta,
        playerX: pos.x,
        playerY: pos.y,
        playerZ: pos.z,
        isDriving: Boolean(activeVehicle),
        activeDeliveryId: activeDeliveryRef.current ? activeDeliveryRef.current.id : null,
        onCollectCoin: () => {
          soundEngine.playCoin();
          setAuraToast(`🪙 +3 BloxCoins coletados na cidade!`);
          window.setTimeout(() => setAuraToast(null), 1600);
          const cur = studentRef.current;
          callbacksRef.current.onUpdateStudent({
            ...cur,
            coins: cur.coins + 3,
          });
        },
        onArriveDelivery: (dest) => {
          if (deliveryQuizOpenRef.current) return;
          driveControlsRef.current.throttle = false;
          driveControlsRef.current.brakeReverse = false;
          soundEngine.playCheckpoint();
          const cur = studentRef.current;
          const picked = getQuestionsForMode(cur.worldId, 'vehicle_rally', 1, cur.id)[0];
          if (picked) {
            deliveryQuizOpenRef.current = true;
            setDeliveryQuiz({
              dest,
              question: picked,
              shownAtMs: Date.now(),
              answeredIdx: null,
            });
          }
        },
      })
        : null;
      if (distMeters !== null) {
        setDeliveryDistMeters((prev) =>
          prev === null || Math.abs(prev - distMeters) >= 2 ? distMeters : prev
        );
      }

      // Check if player is inside the Energy Circle ("Zona de Farmar Aura")
      const distToAuraZone = Math.hypot(pos.x - AURA_ZONE_X, pos.z - AURA_ZONE_Z);
      const inAuraCircle = !activeVehicle && distToAuraZone <= AURA_ZONE_RADIUS;
      if (inAuraCircle && !isFarmingRef.current && horizSpeed < 1.2) {
        isFarmingRef.current = true;
        setIsFarmingAura(true);
      } else if ((!inAuraCircle || activeVehicle) && isFarmingRef.current && horizSpeed > 2.5) {
        isFarmingRef.current = false;
        setIsFarmingAura(false);
      }

      const activeFarming = !activeVehicle && isFarmingRef.current && horizSpeed < 1.5;

      // Refresh local overhead billboard if Aura Power, farming state, or equippedTitle changed
      const curAuraPower = studentRef.current.auraPower || 0;
      const curEquippedTitle = studentRef.current.equippedTitle || null;
      if (
        curAuraPower !== lastRenderedAuraPower ||
        activeFarming !== lastRenderedFarming ||
        curEquippedTitle !== lastRenderedTitle
      ) {
        lastRenderedAuraPower = curAuraPower;
        lastRenderedFarming = activeFarming;
        lastRenderedTitle = curEquippedTitle;
        const lMat = localLabelSprite.material as THREE.SpriteMaterial;
        lMat.map = createBillboardTexture(
          studentRef.current.name,
          studentRef.current.grade,
          studentRef.current.school,
          curAuraPower,
          activeFarming,
          curEquippedTitle
        );
        localLabelSprite.scale.set(2.05, 0.42, 1);
        lMat.needsUpdate = true;
      }

      // Check Active Emote & Quick Chat Expiration
      const currentEmote = now < emoteRef.current.until ? emoteRef.current.emote : null;
      const currentChat = now < chatRef.current.until ? chatRef.current.msg : null;

      if (currentChat !== lastRenderedChatMsg) {
        lastRenderedChatMsg = currentChat;
        const mat = localChatSprite.material as THREE.SpriteMaterial;
        if (currentChat) {
          mat.map = createSpeechBubbleTexture(currentChat);
          mat.opacity = 1;
        } else {
          mat.opacity = 0;
        }
        mat.needsUpdate = true;
      }

      // Posiciona o Billboard compacto e o Balão de Chat acima do jogador (oculta o próprio nome quando a câmera está próxima ou aérea)
      localLabelSprite.position.set(pos.x, pos.y + 2.65, pos.z);
      localLabelSprite.visible =
        cameraModeRef.current === 'angular' && curCamDist >= 7.2;
      localChatSprite.position.set(pos.x, pos.y + 3.38, pos.z);

      // Anima o pulso dourado/vermelho do Meme "Fá! 🎺💥"
      if (now < faBurstUntilRef.current) {
        const progress = 1 - (faBurstUntilRef.current - now) / 1250;
        const ringScale = 1 + progress * 4.5;
        faShockwaveRing.position.set(pos.x, pos.y + 1.0, pos.z);
        faShockwaveRing.scale.set(ringScale, ringScale, 1);
        (faShockwaveRing.material as THREE.MeshBasicMaterial).opacity = Math.max(
          0,
          0.95 * (1 - progress)
        );

        const innerScale = 1 + progress * 3.2;
        faShockwaveInner.position.set(pos.x, pos.y + 1.15, pos.z);
        faShockwaveInner.scale.set(innerScale, innerScale, 1);
        (faShockwaveInner.material as THREE.MeshBasicMaterial).opacity = Math.max(
          0,
          0.95 * (1 - progress)
        );
      } else {
        (faShockwaveRing.material as THREE.MeshBasicMaterial).opacity = 0;
        (faShockwaveInner.material as THREE.MeshBasicMaterial).opacity = 0;
      }

      localRig.root.position.set(pos.x, pos.y, pos.z);
      if (!activeVehicle) {
        animateAvatarRig(
          localRig,
          horizSpeed,
          isGrounded,
          elapsed,
          delta,
          currentEmote,
          studentRef.current.movementStyle || 'classic',
          activeFarming
        );
      }

      wheelTotem.update(elapsed);

      // Check Physical Portal & Daily Wheel Totem Proximity (< 4.5u HUD card)
      let closestPortal: NearbyPortalInfo | null = null;
      let closestPortalDist = 4.5;
      const wheelDist = Math.hypot(pos.x - wheelTotem.x, pos.z - wheelTotem.z);
      if (wheelDist < wheelTotem.interactRadius) {
        closestPortalDist = wheelDist;
        closestPortal = {
          id: 'wheel',
          title: '🎡 Roleta Diária',
          subtitle: 'Gire grátis e ganhe Coins, XP ou 2x XP!',
          colorHex: '#facc15',
        };
      }
      for (const p of portalDefs) {
        const dist = Math.hypot(pos.x - p.x, pos.z - p.z);
        if (dist < closestPortalDist) {
          closestPortalDist = dist;
          closestPortal = {
            id: p.id,
            title: p.title,
            subtitle: p.subtitle,
            colorHex: p.colorHex,
          };
        }
        if (!portalTriggered && dist < 2.25) {
          portalTriggered = true;
          soundEngine.playCheckpoint();
          if (p.id === 'shop') {
            callbacksRef.current.onOpenShop();
          } else if (p.id === 'multiplayer') {
            callbacksRef.current.onOpenMultiplayer();
            window.setTimeout(() => {
              portalTriggered = false;
            }, 2000);
          } else {
            callbacksRef.current.onEnterGameMode(p.id);
          }
          break;
        }
      }
      const nextPortalId = closestPortal ? closestPortal.id : null;
      if (nextPortalId !== lastNearbyPortalId) {
        lastNearbyPortalId = nextPortalId;
        setNearbyPortal(closestPortal);
      }

      // Update Local Realtime Presence (5 Hz / 200ms throttled internally, sends immediately on state/cosmetic changes)
      if (elapsed - lastBroadcast >= 0.2 || !isGrounded || currentEmote || currentChat) {
        if (elapsed - lastBroadcast >= 0.2) lastBroadcast = elapsed;
        presence.updateLocal({
          name: studentRef.current.name,
          grade: studentRef.current.grade,
          school: studentRef.current.school,
          avatarColor: studentRef.current.avatarColor,
          equippedHat: studentRef.current.equippedHat || null,
          equippedJersey: studentRef.current.equippedJersey || null,
          equippedBack: studentRef.current.equippedBack || null,
          equippedAura: studentRef.current.equippedAura || null,
          equippedTitle: curEquippedTitle,
          movementStyle: studentRef.current.movementStyle || 'classic',
          auraPower: curAuraPower,
          auraLevel: computeAuraLevel(curAuraPower),
          isFarmingAura: activeFarming,
          drivingVehicleId: activeVehId,
          isDriving: Boolean(activeVehId),
          isWheelie: Boolean(activeVehicle && wheelieAngleDeg > 14),
          isJumping: !isGrounded,
          vehicleType: activeVehicle ? activeVehicle.def.style : null,
          x: pos.x,
          y: pos.y,
          z: pos.z,
          rotY: localRig.root.rotation.y,
          isMoving: horizSpeed > 0.35,
          emote: currentEmote,
          chatMessage: currentChat,
        });
      }

      // =====================================================================
      // 60 FPS REALTIME ONLINE PEER INTERPOLATION, 4-SLOT LIVE COSMETICS & 15-CLOSEST CAP
      // =====================================================================
      const allRemotePeers = onlinePeersRef.current.filter((p) => p.id !== student.id);
      // Limit simultaneous 3D rendering to the 15 closest classmates to keep 60 FPS in large rooms
      const closest15Peers =
        allRemotePeers.length > 15
          ? [...allRemotePeers]
              .sort((a, b) => {
                const da = (a.x - pos.x) * (a.x - pos.x) + (a.z - pos.z) * (a.z - pos.z);
                const db = (b.x - pos.x) * (b.x - pos.x) + (b.z - pos.z) * (b.z - pos.z);
                return da - db;
              })
              .slice(0, 15)
          : allRemotePeers;

      const livePeerIds = new Set<string>();
      const lerpAlpha = Math.min(1, delta * 12);

      for (const lp of closest15Peers) {
        livePeerIds.add(lp.id);
        let entry = dynamicOnlinePeers.get(lp.id);
        const nextAppearanceKey = computeAppearanceHash(lp);

        if (!entry) {
          const group = new THREE.Group();
          const avatarRig = createAvatarRig(
            lp.avatarColor || '#38bdf8',
            lp.equippedHat || null,
            lp.equippedJersey || null,
            lp.equippedBack || null,
            lp.equippedAura || null
          );
          group.add(avatarRig.root);

          const labelSprite = new THREE.Sprite(
            new THREE.SpriteMaterial({
              map: createBillboardTexture(
                lp.name,
                lp.grade,
                lp.school,
                lp.auraPower || 0,
                Boolean(lp.isFarmingAura),
                lp.equippedTitle || null
              ),
              transparent: true,
              depthWrite: false,
            })
          );
          labelSprite.scale.set(1.95, 0.4, 1);
          labelSprite.position.set(0, 2.65, 0);
          labelSprite.raycast = () => {};
          group.add(labelSprite);

          const chatSprite = new THREE.Sprite(
            new THREE.SpriteMaterial({ transparent: true, opacity: 0, depthWrite: false })
          );
          chatSprite.scale.set(2.85, 0.78, 1);
          chatSprite.position.set(0, 3.35, 0);
          chatSprite.raycast = () => {};
          group.add(chatSprite);

          group.position.set(lp.x, lp.y, lp.z);
          scene.add(group);

          entry = {
            id: lp.id,
            group,
            avatarRig,
            kartRig: null,
            kartStyle: null,
            appearanceKey: nextAppearanceKey,
            labelSprite,
            chatSprite,
            lastChat: null,
            lastTitle: lp.equippedTitle || null,
            lastAuraPower: lp.auraPower || 0,
            lastFarming: Boolean(lp.isFarmingAura),
            curPos: new THREE.Vector3(lp.x, lp.y, lp.z),
            curRotY: lp.rotY,
            lastSeenMs: now,
          };
          dynamicOnlinePeers.set(lp.id, entry);
        } else if (entry.appearanceKey !== nextAppearanceKey) {
          // Instant in-place 4-slot cosmetic rebuild (slot_jersey, slot_hat, slot_back, slot_aura)
          // without recreating the peer or resetting its world position!
          entry.appearanceKey = nextAppearanceKey;
          applyCosmeticsToAvatar(entry.avatarRig, {
            avatarColor: lp.avatarColor || '#38bdf8',
            equippedJersey: lp.equippedJersey || null,
            equippedHat: lp.equippedHat || null,
            equippedBack: lp.equippedBack || null,
            equippedAura: lp.equippedAura || null,
          });
          if (entry.kartRig) {
            applyCosmeticsToAvatar(entry.kartRig.driverRig, {
              avatarColor: lp.avatarColor || '#38bdf8',
              equippedJersey: lp.equippedJersey || null,
              equippedHat: lp.equippedHat || null,
              equippedBack: lp.equippedBack || null,
              equippedAura: lp.equippedAura || null,
            });
          }
        }

        entry.lastSeenMs = lp.updatedAt || now;

        // Smooth 60 FPS Position Lerp + Derived Velocity
        const prevX = entry.curPos.x;
        const prevZ = entry.curPos.z;
        _peerTargetPos.set(lp.x, lp.y, lp.z);
        entry.curPos.lerp(_peerTargetPos, lerpAlpha);
        const derivedSpeed = Math.hypot(entry.curPos.x - prevX, entry.curPos.z - prevZ) / Math.max(delta, 0.001);
        entry.group.position.copy(entry.curPos);

        // Shortest-Arc Rotation Interpolation
        let rotDiff = lp.rotY - entry.curRotY;
        while (rotDiff > Math.PI) rotDiff -= Math.PI * 2;
        while (rotDiff < -Math.PI) rotDiff += Math.PI * 2;
        entry.curRotY += rotDiff * lerpAlpha;

        // Toggle between Walking AvatarRig vs Driving KartRig
        const peerDriving = Boolean(lp.isDriving || lp.drivingVehicleId);
        if (peerDriving) {
          const desiredStyle = (lp.vehicleType as VehicleModelStyle) || 'sport_kart';
          if (!entry.kartRig || entry.kartStyle !== desiredStyle) {
            if (entry.kartRig) entry.group.remove(entry.kartRig.root);
            entry.kartRig = createKartRig(
              lp.avatarColor || '#38bdf8',
              lp.equippedHat || null,
              lp.equippedJersey || null,
              desiredStyle,
              undefined,
              undefined,
              lp.equippedBack || null,
              lp.equippedAura || null
            );
            entry.kartStyle = desiredStyle;
            entry.group.add(entry.kartRig.root);
          }
          entry.avatarRig.root.visible = false;
          entry.kartRig.root.visible = true;
          entry.kartRig.root.rotation.y = entry.curRotY;
          animateKartRig(
            entry.kartRig,
            derivedSpeed,
            0,
            derivedSpeed > 12,
            lp.isWheelie ? 0.52 : 0,
            elapsed,
            delta
          );
        } else {
          entry.avatarRig.root.visible = true;
          if (entry.kartRig) entry.kartRig.root.visible = false;
          entry.avatarRig.root.rotation.y = entry.curRotY;
          animateAvatarRig(
            entry.avatarRig,
            Math.max(derivedSpeed, lp.isMoving ? 4.2 : 0),
            !lp.isJumping && entry.curPos.y <= 0.12,
            elapsed,
            delta,
            lp.emote,
            lp.movementStyle || 'classic',
            Boolean(lp.isFarmingAura)
          );
        }

        // Refresh Peer Billboard if Title / Aura / Farming changed
        const peerTitle = lp.equippedTitle || null;
        if (
          peerTitle !== entry.lastTitle ||
          (lp.auraPower || 0) !== entry.lastAuraPower ||
          Boolean(lp.isFarmingAura) !== entry.lastFarming
        ) {
          entry.lastTitle = peerTitle;
          entry.lastAuraPower = lp.auraPower || 0;
          entry.lastFarming = Boolean(lp.isFarmingAura);
          const lMat = entry.labelSprite.material as THREE.SpriteMaterial;
          lMat.map = createBillboardTexture(
            lp.name,
            lp.grade,
            lp.school,
            entry.lastAuraPower,
            entry.lastFarming,
            peerTitle
          );
          entry.labelSprite.scale.set(1.95, 0.4, 1);
          lMat.needsUpdate = true;
        }

        // Peer Speech Bubble + "Fá!" Audio Sync
        const peerChatActive =
          lp.chatMessage && now - lp.chatTimestamp < 4200 ? lp.chatMessage : null;
        if (peerChatActive !== entry.lastChat) {
          entry.lastChat = peerChatActive;
          const cMat = entry.chatSprite.material as THREE.SpriteMaterial;
          if (peerChatActive) {
            cMat.map = createSpeechBubbleTexture(peerChatActive);
            cMat.opacity = 1;
            if (peerChatActive.includes('Fá!')) {
              soundEngine.playMemeFaSound();
            }
          } else {
            cMat.opacity = 0;
          }
          cMat.needsUpdate = true;
        }
      }

      // Auto-remove disconnected, silent (> 10s), or beyond-15-closest peers cleanly from scene
      for (const [peerId, entry] of dynamicOnlinePeers.entries()) {
        if (!livePeerIds.has(peerId) || now - entry.lastSeenMs > 10000) {
          scene.remove(entry.group);
          dynamicOnlinePeers.delete(peerId);
        }
      }

      // Animate Simulated Classmate Bots (hidden if real player with same ID is online)
      let idx = 0;
      peerEntities.forEach((pe) => {
        const isLiveOnline = livePeerIds.has(pe.id);
        pe.rig.root.visible = !isLiveOnline;
        if (isLiveOnline) {
          idx++;
          return;
        }
        if (pe.isSimFarming) {
          pe.rig.root.position.set(pe.baseX, 0.25, pe.baseZ);
          animateAvatarRig(pe.rig, 0, true, elapsed + pe.phase, delta, null, 'levitate', true);
        } else {
          const t = elapsed * 0.55 + pe.phase;
          const walkRadius = 1.9;
          const nx = pe.baseX + Math.cos(t) * walkRadius;
          const nz = pe.baseZ + Math.sin(t * 1.3) * walkRadius;
          const vx = nx - pe.rig.root.position.x;
          const vz = nz - pe.rig.root.position.z;
          pe.rig.root.position.set(nx, 0, nz);
          pe.rig.root.rotation.y = Math.atan2(vx, vz);

          const styles: MovementStyle[] = ['classic', 'ninja', 'levitate', 'champion'];
          const simStyle = styles[idx % styles.length];
          const cycle = (elapsed + idx * 3.5) % 14;
          const peerEmote: AvatarEmote =
            cycle > 11.5 ? (idx % 2 === 0 ? 'wave' : 'goal') : null;
          animateAvatarRig(
            pe.rig,
            peerEmote ? 0 : 3.2,
            true,
            elapsed + pe.phase,
            delta,
            peerEmote,
            simStyle,
            false
          );
        }
        idx++;
      });

      // =====================================================================
      // 3 MODOS DE CÂMERA ESFÉRICOS COM TRAVA RIGOROSA DE PITCH (12°–62°) + AUTO-RESET + GUARDA NaN
      // =====================================================================
      if (cameraResetRequestRef.current) {
        cameraResetRequestRef.current = false;
        cameraPitchOffset = 0;
        lastManualCamDragMs = 0;
        cameraYawTargetRef.current = activeVehicle
          ? activeVehicle.rotY
          : localRig.root.rotation.y + Math.PI;
      }

      const camMode = cameraModeRef.current;
      const portraitNow = isPortraitRef.current;
      const fovBoost = portraitNow ? 10 : 0;

      let tgtFov = 72 + fovBoost;
      let tgtDist = activeVehicle ? 13.4 : 11.0;
      let basePitchDeg = activeVehicle ? 25 : 26;
      let minPitchDeg = 12;
      let maxPitchDeg = 55;
      let tgtLookY = 2.2;
      let tgtLookFwd = 3.2;

      if (camMode === 'aerial') {
        tgtFov = 64 + fovBoost;
        tgtDist = 20.5;
        basePitchDeg = 50;
        minPitchDeg = 25;
        maxPitchDeg = 62;
        tgtLookY = 1.2;
        tgtLookFwd = 1.0;
      } else if (camMode === 'action') {
        tgtFov = 56 + fovBoost;
        tgtDist = activeVehicle ? 8.6 : 5.4;
        basePitchDeg = activeVehicle ? 20 : 21;
        minPitchDeg = 12;
        maxPitchDeg = 52;
        tgtLookY = 1.8;
        tgtLookFwd = 2.0;
      }

      const tgtPitchRad = THREE.MathUtils.clamp(
        THREE.MathUtils.degToRad(basePitchDeg) + cameraPitchOffset,
        THREE.MathUtils.degToRad(minPitchDeg),
        THREE.MathUtils.degToRad(maxPitchDeg)
      );

      const camLerp = Math.min(1, delta * 7.0);
      curFov = THREE.MathUtils.lerp(curFov, tgtFov, camLerp);
      curCamDist = THREE.MathUtils.lerp(curCamDist, tgtDist, camLerp);
      curCamPitch = THREE.MathUtils.lerp(curCamPitch, tgtPitchRad, camLerp);
      curLookY = THREE.MathUtils.lerp(curLookY, tgtLookY, camLerp);
      curLookFwd = THREE.MathUtils.lerp(curLookFwd, tgtLookFwd, camLerp);

      if (Math.abs(camera.fov - curFov) > 0.05) {
        camera.fov = curFov;
        camera.updateProjectionMatrix();
      }

      const sinYaw = Math.sin(cameraYaw);
      const cosYaw = Math.cos(cameraYaw);
      const horizCamDist = Math.cos(curCamPitch) * curCamDist;
      const vertCamDist = Math.sin(curCamPitch) * curCamDist;
      let camX = pos.x + sinYaw * horizCamDist;
      let camY = Math.max(1.35, pos.y + 1.65 + vertCamDist);
      let camZ = pos.z + cosYaw * horizCamDist;

      // Guarda de Segurança contra NaN ou câmera travada fora do mapa
      if (
        !Number.isFinite(camX) ||
        !Number.isFinite(camY) ||
        !Number.isFinite(camZ) ||
        !Number.isFinite(cameraYaw) ||
        !Number.isFinite(curCamPitch) ||
        Math.abs(camX) > 400 ||
        Math.abs(camZ) > 400 ||
        camY > 120
      ) {
        cameraPitchOffset = 0;
        curCamPitch = THREE.MathUtils.degToRad(26);
        cameraYaw = activeVehicle ? activeVehicle.rotY : localRig.root.rotation.y + Math.PI;
        cameraYawTargetRef.current = cameraYaw;
        camX = pos.x + Math.sin(cameraYaw) * 10;
        camY = pos.y + 5.2;
        camZ = pos.z + Math.cos(cameraYaw) * 10;
      }

      // Anti-Clipping da Câmera (Spring-Arm Raycaster contra casas, muros, trailers e Mirante)
      camOrigin.set(pos.x, pos.y + 1.85, pos.z);
      camDir.set(camX - camOrigin.x, camY - camOrigin.y, camZ - camOrigin.z);
      const desiredCamLen = camDir.length();
      if (desiredCamLen > 0.5 && cameraOccluders.length > 0) {
        camDir.divideScalar(desiredCamLen);
        camRaycaster.set(camOrigin, camDir);
        camRaycaster.near = 0.25;
        camRaycaster.far = desiredCamLen;
        const hits = camRaycaster.intersectObjects(cameraOccluders, false);
        if (hits.length > 0) {
          const safeDist = Math.max(1.8, hits[0].distance - 0.45);
          camX = camOrigin.x + camDir.x * safeDist;
          camY = Math.max(1.15, camOrigin.y + camDir.y * safeDist);
          camZ = camOrigin.z + camDir.z * safeDist;
        }
      }
      camera.position.set(camX, camY, camZ);

      // Ponto de visão elevado + deslocado à frente (horizonte aberto e placas legíveis)
      const lookX = pos.x - sinYaw * curLookFwd;
      const lookY = pos.y + curLookY;
      const lookZ = pos.z - cosYaw * curLookFwd;
      camera.lookAt(lookX, lookY, lookZ);
      envRig.updateShadowTarget(pos.x, pos.y, pos.z);

      // Anti-obstrução suave: reduz opacidade (0.22) de postes e árvores entre a câmera e o avatar
      const segX = pos.x - camX;
      const segZ = pos.z - camZ;
      const segLenSq = segX * segX + segZ * segZ;
      if (segLenSq > 0.25) {
        for (let oi = 0; oi < occludableProps.length; oi++) {
          const prop = occludableProps[oi];
          const t = ((prop.x - camX) * segX + (prop.z - camZ) * segZ) / segLenSq;
          let occluded = false;
          if (t > 0.06 && t < 0.94) {
            const projX = camX + t * segX;
            const projZ = camZ + t * segZ;
            const distSq = (prop.x - projX) ** 2 + (prop.z - projZ) ** 2;
            if (distSq < prop.radius * prop.radius) {
              occluded = true;
            }
          }
          const desiredOpacity = occluded ? 0.22 : 1.0;
          if (Math.abs(prop.currentOpacity - desiredOpacity) > 0.01) {
            prop.currentOpacity = THREE.MathUtils.lerp(
              prop.currentOpacity,
              desiredOpacity,
              Math.min(1, delta * 10)
            );
            const isTrans = prop.currentOpacity < 0.98;
            for (let mi = 0; mi < prop.materials.length; mi++) {
              const mat = prop.materials[mi];
              if (mat.transparent !== isTrans) {
                mat.transparent = isTrans;
                mat.needsUpdate = true;
              }
              mat.opacity = prop.currentOpacity;
              mat.depthWrite = prop.currentOpacity > 0.8;
            }
          }
        }
      }

      renderer.render(scene, camera);

      if (!firstFrameRendered) {
        firstFrameRendered = true;
        requestAnimationFrame(() => {
          if (!disposed) setSceneReady(true);
        });
        deferredExpandRaf = requestAnimationFrame(() => {
          if (disposed) return;
          expansion = buildPlazaExpansion(
            scene,
            maxAniso,
            graphicsQuality,
            addCollider,
            knockables
          );
          cameraOccluders.push(...expansion.cameraOccluders);
          vendors = buildPlazaVendors(scene);
        });
      }

      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    };

    tick();

    return () => {
      disposed = true;
      presence.stop();
      cancelAnimationFrame(frameId);
      cancelAnimationFrame(deferredExpandRaf);
      clearTimeout(frameId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      if (pendingCoinsRef.current > 0) {
        const leftover = pendingCoinsRef.current;
        pendingCoinsRef.current = 0;
        const cur = studentRef.current;
        callbacksRef.current.onUpdateStudent({
          ...cur,
          coins: cur.coins + leftover,
        });
      }
      rebuildLocalCosmeticsRef.current = null;
      updateTop3TotemRef.current = null;
      soundEngine.stopEngineLoop();
      vendors?.dispose();
      wheelieSparkPool.mesh.geometry.dispose();
      (wheelieSparkPool.mesh.material as THREE.Material).dispose();
      flagRig.dispose();
      plazaFlora.dispose();
      knockables.clear();
      wheelTotem.dispose();
      playground.dispose();
      expansion?.dispose();
      disposeSceneResources(scene, renderer, envRig.envTexture);
    };
  }, [student.id, graphicsQuality]);

  const totalOnlineCount = 1 + Math.max(onlinePeers.length, simulatedClassmates.length);
  const currentAuraLv = getAuraLevel(student.auraPower || 0);
  const currentMoveStyle = student.movementStyle || 'classic';
  const activeVehicleDef = drivingVehicleId
    ? PLAZA_VEHICLES.find((v) => v.id === drivingVehicleId) || null
    : null;
  const drivingMoto = Boolean(activeVehicleDef && isMotorcycleStyle(activeVehicleDef.style));

  const handleEnterNearbyPortal = () => {
    if (!nearbyPortal) return;
    soundEngine.playCheckpoint();
    if (nearbyPortal.id === 'shop') {
      onOpenShop();
    } else if (nearbyPortal.id === 'multiplayer') {
      onOpenMultiplayer();
    } else if (nearbyPortal.id === 'wheel') {
      onOpenWheel();
    } else {
      onEnterGameMode(nearbyPortal.id);
    }
  };

  return (
    <div className="fixed inset-0 h-[100dvh] w-screen overflow-hidden bg-slate-950 select-none">
      <div
        ref={mountRef}
        className="touch-none-select h-full w-full cursor-grab active:cursor-grabbing"
      />
      {!sceneReady && (
        <ModeLoadingSplash
          label="Carregando Praça da Bandeira..."
          subtitle="Renderizando cenário 3D e avatares de Bragança-PA"
        />
      )}

      {/* 2 Pílulas Superiores Translúcidas Flutuantes (100vw × 100dvh, Paisagem 1 linha / Vertical 2 linhas) */}
      <div className="pointer-events-none fixed inset-x-0 top-3 z-30 flex flex-col gap-1.5 px-2.5 sm:px-4">
        <div
          className={`flex gap-2 ${
            isPortrait
              ? 'flex-col items-stretch'
              : 'flex-row items-center justify-between'
          }`}
        >
          {/* PÍLULA SUPERIOR ESQUERDA: Avatar + Nome + Série + XP + BloxCoins + ☰ Menu */}
          <div className="pointer-events-auto relative flex items-center justify-between gap-2 rounded-2xl border border-white/15 bg-slate-900/75 px-2.5 py-1.5 shadow-xl backdrop-blur-md">
            <div className="flex items-center gap-2 min-w-0">
              <div
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/25 font-display text-xs font-black text-white shadow-inner"
                style={{
                  backgroundColor: equippedClub ? equippedClub.primary : student.avatarColor,
                }}
              >
                {equippedClub ? equippedClub.shortTag : student.name.charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="max-w-[115px] sm:max-w-[160px] truncate text-xs font-extrabold text-white">
                    {student.name}
                  </span>
                  <span className="shrink-0 text-[10px] font-bold text-sky-300">
                    {student.grade}
                  </span>
                </div>
                <div className="flex items-center gap-2 font-mono text-[10px] font-bold tabular-nums">
                  <span className="text-emerald-400">{student.xp} XP</span>
                  <span className="flex items-center gap-0.5 text-amber-300">
                    <Coins className="h-3 w-3 shrink-0" />
                    {student.coins}
                  </span>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setPlazaMenuOpen((v) => !v);
                setSocialDrawerOpen(false);
              }}
              className={`flex min-h-[34px] items-center gap-1 rounded-xl border px-2.5 py-1 text-xs font-extrabold transition-colors whitespace-nowrap shrink-0 ${
                plazaMenuOpen
                  ? 'border-sky-300 bg-sky-400 text-slate-950'
                  : 'border-white/15 bg-slate-950/75 text-white hover:bg-slate-800'
              }`}
              aria-label="Abrir menu da praça"
            >
              {plazaMenuOpen ? <X className="h-3.5 w-3.5" /> : <Menu className="h-3.5 w-3.5" />}
              <span>Menu</span>
            </button>

            {/* Drawer / Modal Limpo do Menu Principal */}
            {plazaMenuOpen && (
              <div className="absolute left-0 top-12 z-50 flex w-64 max-h-[72dvh] overflow-y-auto flex-col gap-1 rounded-2xl border border-white/15 bg-slate-950/95 p-2.5 shadow-2xl backdrop-blur-md">
                <p className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Navegação Rápida
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setPlazaMenuOpen(false);
                    onOpenModes();
                  }}
                  className="flex min-h-[38px] items-center gap-2 rounded-xl bg-sky-500/15 px-3 py-1.5 text-xs font-black text-sky-300 hover:bg-sky-500/25"
                >
                  <Gamepad2 className="h-4 w-4 shrink-0" />
                  <span>Escolher jogo (11 modos)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPlazaMenuOpen(false);
                    onOpenShop();
                  }}
                  className="flex min-h-[38px] items-center gap-2 rounded-xl bg-purple-500/15 px-3 py-1.5 text-xs font-black text-purple-300 hover:bg-purple-500/25"
                >
                  <ShoppingBag className="h-4 w-4 shrink-0" />
                  <span>Vestiário &amp; Times (19)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPlazaMenuOpen(false);
                    onOpenRanking();
                  }}
                  className="flex min-h-[38px] items-center gap-2 rounded-xl bg-amber-500/15 px-3 py-1.5 text-xs font-black text-amber-300 hover:bg-amber-500/25"
                >
                  <Trophy className="h-4 w-4 shrink-0" />
                  <span>Ranking &amp; Batalha de Colégios</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPlazaMenuOpen(false);
                    onOpenMultiplayer();
                  }}
                  className="flex min-h-[38px] items-center gap-2 rounded-xl bg-cyan-500/15 px-3 py-1.5 text-xs font-black text-cyan-300 hover:bg-cyan-500/25"
                >
                  <Swords className="h-4 w-4 shrink-0" />
                  <span>Arena Multiplayer</span>
                </button>

                <div className="my-1 border-t border-slate-800" />
                <p className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Portais Diretos
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setPlazaMenuOpen(false);
                    onEnterGameMode('caete_boat');
                  }}
                  className="flex min-h-[34px] items-center rounded-xl px-3 py-1 text-xs font-bold text-teal-300 hover:bg-teal-500/15"
                >
                  🚤 Regata no Rio Caeté
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPlazaMenuOpen(false);
                    onEnterGameMode('vehicle_rally');
                  }}
                  className="flex min-h-[34px] items-center rounded-xl px-3 py-1 text-xs font-bold text-yellow-300 hover:bg-yellow-500/15"
                >
                  🏎️ Rali de Kart (Ajuruteua)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPlazaMenuOpen(false);
                    onEnterGameMode('penalty');
                  }}
                  className="flex min-h-[34px] items-center rounded-xl px-3 py-1 text-xs font-bold text-emerald-300 hover:bg-emerald-500/15"
                >
                  ⚽ Pênaltis da Matemática
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPlazaMenuOpen(false);
                    onEnterGameMode('obby');
                  }}
                  className="flex min-h-[34px] items-center rounded-xl px-3 py-1 text-xs font-bold text-emerald-300 hover:bg-emerald-500/15"
                >
                  🏔️ Torre Obby 3D
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPlazaMenuOpen(false);
                    onEnterGameMode('survival');
                  }}
                  className="flex min-h-[34px] items-center rounded-xl px-3 py-1 text-xs font-bold text-amber-300 hover:bg-amber-500/15"
                >
                  🔥 Arena Sobrevivência
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPlazaMenuOpen(false);
                    onEnterGameMode('turbo_race');
                  }}
                  className="flex min-h-[34px] items-center rounded-xl px-3 py-1 text-xs font-bold text-sky-300 hover:bg-sky-500/15"
                >
                  ⚡ Corrida Turbo
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPlazaMenuOpen(false);
                    onEnterGameMode('rising_tide');
                  }}
                  className="flex min-h-[34px] items-center rounded-xl px-3 py-1 text-xs font-bold text-cyan-300 hover:bg-cyan-500/15"
                >
                  🌊 A Maré Subiu! (Ajuruteua)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPlazaMenuOpen(false);
                    onEnterGameMode('math_runner');
                  }}
                  className="flex min-h-[34px] items-center rounded-xl px-3 py-1 text-xs font-bold text-violet-300 hover:bg-violet-500/15"
                >
                  ⚡ Corredor Multiplicador
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPlazaMenuOpen(false);
                    onEnterGameMode('prop_hunt');
                  }}
                  className="flex min-h-[34px] items-center rounded-xl px-3 py-1 text-xs font-bold text-fuchsia-300 hover:bg-fuchsia-500/15"
                >
                  🎭 Esconde-Esconde (Prop Hunt)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPlazaMenuOpen(false);
                    onEnterGameMode('treasure_hunt');
                  }}
                  className="flex min-h-[34px] items-center rounded-xl px-3 py-1 text-xs font-bold text-amber-300 hover:bg-amber-500/15"
                >
                  🧭 Caça ao Tesouro
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPlazaMenuOpen(false);
                    onEnterGameMode('battle_royale');
                  }}
                  className="flex min-h-[34px] items-center rounded-xl px-3 py-1 text-xs font-bold text-rose-400 hover:bg-rose-500/15"
                >
                  🎯 Batalha Royale Edu
                </button>

                <div className="my-1 border-t border-slate-800" />
                <button
                  type="button"
                  onClick={() => {
                    setPlazaMenuOpen(false);
                    setAudioModalOpen(true);
                  }}
                  className="flex min-h-[36px] items-center gap-2 rounded-xl px-3 py-1 text-xs font-bold text-slate-100 hover:bg-slate-800"
                >
                  <Sliders className="h-3.5 w-3.5 text-sky-400" />
                  <span>Som &amp; Gráficos 3D</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPlazaMenuOpen(false);
                    onLogout();
                  }}
                  className="flex min-h-[36px] items-center gap-2 rounded-xl px-3 py-1 text-xs font-bold text-rose-300 hover:bg-rose-500/15"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Trocar Conta / Sair</span>
                </button>
              </div>
            )}
          </div>

          {/* PÍLULA SUPERIOR DIREITA: 📷 Câmera, 💬 Social, 🎯 Missões, ⛶ Tela Cheia, 🔊 */}
          <div className="pointer-events-auto flex items-center justify-between sm:justify-end gap-1 rounded-2xl border border-white/15 bg-slate-900/75 px-2 py-1.5 shadow-xl backdrop-blur-md">
            <button
              type="button"
              onClick={handleCycleCameraMode}
              className="flex min-h-[34px] items-center gap-1 rounded-xl border border-sky-400/40 bg-sky-500/15 px-2.5 py-1 text-[11px] font-extrabold text-sky-200 hover:bg-sky-400 hover:text-slate-950 active:scale-95 transition-all whitespace-nowrap shrink-0"
              title="Alternar modo de câmera (Angular / Aérea / Ação)"
            >
              <Camera className="h-3.5 w-3.5 shrink-0" />
              <span>{CAMERA_MODE_LABELS[cameraMode]}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setSocialDrawerOpen((v) => !v);
                setPlazaMenuOpen(false);
              }}
              className={`flex min-h-[34px] items-center gap-1 rounded-xl border px-2.5 py-1 text-[11px] font-extrabold transition-colors whitespace-nowrap shrink-0 ${
                socialDrawerOpen || isFarmingAura
                  ? 'border-cyan-300 bg-cyan-400 text-slate-950'
                  : 'border-white/15 bg-slate-950/70 text-white hover:bg-slate-800'
              }`}
              aria-label="Abrir painel social"
            >
              <MessageSquare className="h-3.5 w-3.5 shrink-0" />
              <span>Social</span>
              <span className="hidden sm:inline-flex items-center gap-0.5 rounded-md bg-emerald-500/20 px-1 text-[10px] font-mono text-emerald-300">
                <Users className="h-2.5 w-2.5" />
                {totalOnlineCount}
              </span>
            </button>

            <button
              type="button"
              onClick={onOpenWheel}
              className="relative flex min-h-[34px] items-center gap-1 rounded-xl border border-fuchsia-400/55 bg-fuchsia-500/20 px-2.5 py-1 text-[11px] font-extrabold text-fuchsia-200 hover:bg-fuchsia-400 hover:text-slate-950 transition-colors whitespace-nowrap shrink-0"
              title="Roleta Diária de Prêmios"
            >
              <span>🎡</span>
              <span className="hidden xs:inline sm:inline">Roleta</span>
              {wheelSpinsLeft > 0 && (
                <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-amber-300 px-1 text-[10px] font-black text-slate-950">
                  {wheelSpinsLeft}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={onOpenMissions}
              className="relative flex min-h-[34px] items-center gap-1 rounded-xl border border-amber-400/50 bg-amber-500/15 px-2.5 py-1 text-[11px] font-extrabold text-amber-200 hover:bg-amber-400 hover:text-slate-950 transition-colors whitespace-nowrap shrink-0"
              title="Missões Diárias & Títulos"
            >
              <Target className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden xs:inline sm:inline">Missões</span>
              {claimableMissions > 0 && (
                <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-emerald-400 px-1 text-[10px] font-black text-slate-950">
                  {claimableMissions}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => void handleToggleFullscreen()}
              className="flex h-[34px] w-[34px] items-center justify-center rounded-xl border border-white/15 bg-slate-950/70 text-slate-100 hover:bg-slate-800 active:scale-95 transition-all shrink-0"
              aria-label="Alternar tela cheia"
              title={isFullscreen ? 'Sair da Tela Cheia' : 'Tela Cheia'}
            >
              {isFullscreen ? (
                <Minimize2 className="h-3.5 w-3.5 text-sky-300" />
              ) : (
                <Maximize2 className="h-3.5 w-3.5 text-sky-300" />
              )}
            </button>

            <button
              type="button"
              onClick={handleToggleMute}
              className="flex h-[34px] w-[34px] items-center justify-center rounded-xl border border-white/15 bg-slate-950/70 text-slate-100 hover:bg-slate-800 active:scale-95 transition-all shrink-0"
              aria-label={muted ? 'Ativar som' : 'Silenciar som'}
              title={muted ? 'Ativar som' : 'Silenciar som'}
            >
              {muted ? (
                <VolumeX className="h-3.5 w-3.5 text-rose-400" />
              ) : (
                <Volume2 className="h-3.5 w-3.5 text-emerald-400" />
              )}
            </button>
          </div>
        </div>

        {/* Retractable Social Drawer: Multiplayer, Missões, Farmar Aura, Emotes, Estilos & Chat */}
        {socialDrawerOpen && (
          <div className="pointer-events-auto ml-auto w-full max-w-[300px] max-h-[58dvh] overflow-y-auto rounded-2xl border border-white/15 bg-slate-950/92 p-3 shadow-2xl backdrop-blur-md space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold text-cyan-300">
                Social ({totalOnlineCount} online) · Aura Nv. {currentAuraLv}
              </span>
              <button
                type="button"
                onClick={() => setSocialDrawerOpen(false)}
                className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-800 text-slate-300 hover:text-white"
                aria-label="Fechar painel social"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Compact Multiplayer & Daily Missions Quick Actions */}
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setSocialDrawerOpen(false);
                  onOpenMultiplayer();
                }}
                className="flex min-h-[38px] items-center justify-center gap-1 rounded-xl border border-cyan-400/60 bg-gradient-to-r from-cyan-500/25 to-blue-500/25 px-2 py-1.5 text-[11px] font-black text-cyan-200 hover:bg-cyan-400 hover:text-slate-950 transition-all"
              >
                <span>⚔️ Jogar com Amigos</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setSocialDrawerOpen(false);
                  onOpenMissions();
                }}
                className="relative flex min-h-[38px] items-center justify-center gap-1 rounded-xl border border-amber-400/60 bg-amber-500/20 px-2 py-1.5 text-[11px] font-black text-amber-200 hover:bg-amber-400 hover:text-slate-950 transition-all"
              >
                <span>🎯 Missões</span>
                {claimableMissions > 0 && (
                  <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-emerald-400 px-1 text-[10px] font-black text-slate-950">
                    {claimableMissions}
                  </span>
                )}
              </button>
            </div>

            {/* Farmar Aura */}
            <button
              type="button"
              onClick={handleToggleFarmAuraButton}
              className={`flex w-full min-h-[38px] items-center justify-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-black transition-all ${
                isFarmingAura
                  ? 'border-cyan-300 bg-cyan-400 text-slate-950'
                  : 'border-cyan-400/50 bg-cyan-500/15 text-cyan-200 hover:bg-cyan-400 hover:text-slate-950'
              }`}
            >
              <Flame className="h-3.5 w-3.5" />
              <span>
                {isFarmingAura
                  ? `Farmando Aura (${dailyAuraCoins}/${DAILY_AURA_MAX_COINS} Coins)`
                  : 'Ativar Farmar Aura'}
              </span>
            </button>

            {/* Movement Styles */}
            {!drivingVehicleId && (
              <div>
                <p className="mb-1 flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  <Footprints className="h-3 w-3 text-sky-400" />
                  Estilo de Passo
                </p>
                <div className="grid grid-cols-2 gap-1.5">
                  {MOVEMENT_STYLE_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleSelectMovementStyle(opt.id)}
                      className={`min-h-[32px] rounded-lg px-2 py-1 text-[11px] font-bold transition-all ${
                        currentMoveStyle === opt.id
                          ? 'bg-sky-500 text-slate-950 font-extrabold'
                          : 'bg-slate-900 text-slate-300 border border-slate-800 hover:bg-slate-800'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Emotes + Viral 1-Click Buttons */}
            <div>
              <p className="mb-1 flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                <Smile className="h-3 w-3 text-amber-400" />
                Emotes &amp; Sons
              </p>
              <div className="flex flex-wrap gap-1.5">
                {EMOTE_BUTTONS.map((btn) => (
                  <button
                    key={btn.id}
                    type="button"
                    onClick={() => triggerEmote(btn.id)}
                    className={`min-h-[32px] rounded-lg px-2 py-1 text-[11px] font-bold transition-all active:scale-95 ${
                      activeEmote === btn.id
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-slate-900 text-slate-200 border border-slate-800 hover:bg-slate-800'
                    }`}
                  >
                    {btn.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => triggerQuickChat('Fá! 🎺💥')}
                  className="min-h-[32px] rounded-lg border border-rose-500/70 bg-gradient-to-r from-rose-600 to-amber-500 px-2.5 py-1 text-[11px] font-black text-white active:scale-95"
                >
                  🎺 Fá! 💥
                </button>
                <button
                  type="button"
                  onClick={() => triggerQuickChat('Obrigado, meu prefeito! 🫡🏛️')}
                  className="min-h-[32px] rounded-lg border border-amber-400/60 bg-amber-500/20 px-2.5 py-1 text-[11px] font-extrabold text-amber-200 active:scale-95"
                >
                  🫡 Meu Prefeito!
                </button>
              </div>
            </div>

            {/* Quick Chat Phrases */}
            <div>
              <button
                type="button"
                onClick={() => setShowChatMenu((v) => !v)}
                className={`flex w-full min-h-[34px] items-center justify-between rounded-lg px-2.5 py-1 text-[11px] font-extrabold transition-all ${
                  showChatMenu || activeChatMsg
                    ? 'bg-sky-500 text-slate-950'
                    : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                }`}
              >
                <span>Frases Rápidas ({QUICK_CHAT_PHRASES.length})</span>
                <span>{showChatMenu ? '▲' : '▼'}</span>
              </button>
              {showChatMenu && (
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {QUICK_CHAT_PHRASES.map((phrase) => (
                    <button
                      key={phrase}
                      type="button"
                      onClick={() => {
                        triggerQuickChat(phrase);
                        setSocialDrawerOpen(false);
                      }}
                      className="rounded-lg border border-slate-800 bg-slate-900 px-2 py-1 text-[11px] font-bold text-slate-100 hover:border-sky-400"
                    >
                      “{phrase}”
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Compact Aura Farming Micro-Challenge */}
        {isFarmingAura && microSpark && (
          <div className="pointer-events-auto mx-auto flex items-center gap-2 rounded-xl border border-amber-400/50 bg-slate-950/85 px-3 py-1.5 shadow-xl backdrop-blur-sm">
            <span className="text-xs font-extrabold text-amber-300">{microSpark.prompt}</span>
            {microSpark.options.map((opt, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => handleAnswerMicroSpark(idx as 0 | 1)}
                className="rounded-lg bg-amber-400 px-2.5 py-1 font-mono text-xs font-black text-slate-950 hover:bg-amber-300 active:scale-95"
              >
                {opt}
              </button>
            ))}
          </div>
        )}

        {/* Mini-Missão de Carro: Entrega Expressa de Bragança */}
        {drivingVehicleId && !deliveryQuiz && (
          <div className="pointer-events-auto mx-auto flex items-center gap-2">
            {!activeDelivery ? (
              <button
                type="button"
                onClick={() => handleStartDelivery()}
                className="flex items-center gap-1.5 rounded-xl border border-emerald-400/70 bg-emerald-500/90 px-3.5 py-1.5 text-xs font-black text-slate-950 shadow-xl backdrop-blur-sm hover:bg-emerald-400 active:scale-95 transition-all"
              >
                <Package className="h-3.5 w-3.5 shrink-0" />
                <span>Iniciar Entrega (+25 Coins)</span>
              </button>
            ) : (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-400/70 bg-slate-950/90 px-3 py-1.5 text-xs font-extrabold text-emerald-200 shadow-xl backdrop-blur-md">
                <Navigation className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                <span>
                  Destino: <strong className="text-white">{activeDelivery.name}</strong>
                </span>
                <span className="rounded-md bg-emerald-500/20 px-1.5 py-0.5 font-mono text-[11px] font-black text-emerald-300 tabular-nums">
                  {deliveryDistMeters !== null ? `${deliveryDistMeters}m` : '...'}
                </span>
                <button
                  type="button"
                  onClick={handleCancelDelivery}
                  className="ml-0.5 flex h-5 w-5 items-center justify-center rounded-md bg-slate-800 text-slate-300 hover:bg-rose-500 hover:text-white"
                  aria-label="Cancelar entrega"
                  title="Cancelar entrega"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            )}
          </div>
        )}

        {drivingMoto && wheelieTimerSec > 0.1 && (
          <div className="mx-auto flex items-center gap-1.5 rounded-xl border-2 border-amber-400 bg-gradient-to-r from-orange-600/95 via-amber-500/95 to-orange-600/95 px-3.5 py-1 text-xs font-black text-slate-950 shadow-xl animate-pulse">
            <span>🔥 GRAU: {wheelieTimerSec.toFixed(1)}s</span>
            <span className="rounded bg-slate-950/20 px-1.5 py-0.5 text-[10px]">
              Meta 3.0s
            </span>
          </div>
        )}

        {auraToast && (
          <div className="mx-auto rounded-lg border border-cyan-400/70 bg-cyan-950/90 px-3 py-1 text-xs font-extrabold text-cyan-200 shadow-lg">
            {auraToast}
          </div>
        )}

        {/* Prompts de Proximidade (Portal / Veículo) restritos ao topo central — NUNCA na metade inferior! */}
        {nearbyPortal && !drivingVehicleId && (
          <button
            type="button"
            onClick={handleEnterNearbyPortal}
            className="pointer-events-auto mx-auto flex items-center gap-2 rounded-2xl border-2 bg-slate-950/90 px-4 py-2 text-xs sm:text-sm font-black text-white shadow-2xl backdrop-blur-md active:scale-95 transition-transform"
            style={{ borderColor: nearbyPortal.colorHex }}
          >
            <span>
              {nearbyPortal.id === 'wheel'
                ? '✨ Girar:'
                : '🚪 Entrar:'}
            </span>
            <span style={{ color: nearbyPortal.colorHex }}>{nearbyPortal.title}</span>
          </button>
        )}

        {nearbyVehicle && !drivingVehicleId && (
          <button
            type="button"
            onClick={handleEnterNearbyVehicle}
            className="pointer-events-auto mx-auto flex items-center gap-2 rounded-2xl border-2 border-amber-300 bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-400 px-4 py-2 font-display text-xs sm:text-sm font-black text-slate-950 shadow-2xl active:scale-95 transition-transform"
          >
            <Car className="h-4 w-4" />
            <span>Dirigir ({nearbyVehicle.name})</span>
          </button>
        )}
      </div>

      {/* Controles Contextuais de Veículo (Zero Sobreposição com Joystick ou Pular) */}
      {drivingVehicleId && activeVehicleDef && (
        <>
          {/* Botão compacto "🚪 Sair do Veículo" no canto superior direito, abaixo da pílula de topo */}
          <button
            type="button"
            onClick={handleExitVehicle}
            style={{ top: '110px', right: '14px' }}
            className="pointer-events-auto fixed z-[55] flex items-center gap-1.5 rounded-xl border border-rose-400/75 bg-slate-950/90 px-3 py-2 text-xs font-black text-rose-200 shadow-xl backdrop-blur-sm hover:bg-rose-500 hover:text-white active:scale-95 transition-colors"
            aria-label="Sair do Veículo"
          >
            <DoorOpen className="h-4 w-4" />
            <span>Sair do Veículo</span>
          </button>

          {/* Pedais ACELERAR + FREAR/RÉ empilhados com folga no canto inferior direito */}
          <div
            style={{
              bottom: 'calc(108px + env(safe-area-inset-bottom))',
              right: '16px',
            }}
            className="pointer-events-auto fixed z-[55] flex w-[112px] flex-col gap-1.5"
          >
            <button
              type="button"
              onPointerDown={() => {
                driveControlsRef.current.throttle = true;
              }}
              onPointerUp={() => {
                driveControlsRef.current.throttle = false;
              }}
              onPointerLeave={() => {
                driveControlsRef.current.throttle = false;
              }}
              onPointerCancel={() => {
                driveControlsRef.current.throttle = false;
              }}
              className="flex h-[42px] w-full items-center justify-center rounded-2xl border-2 border-emerald-200/90 bg-gradient-to-br from-emerald-400 to-teal-500 font-display text-xs font-black tracking-wide text-slate-950 shadow-xl active:scale-95 touch-none"
            >
              ACELERAR
            </button>
            <button
              type="button"
              onPointerDown={() => {
                driveControlsRef.current.brakeReverse = true;
              }}
              onPointerUp={() => {
                driveControlsRef.current.brakeReverse = false;
              }}
              onPointerLeave={() => {
                driveControlsRef.current.brakeReverse = false;
              }}
              onPointerCancel={() => {
                driveControlsRef.current.brakeReverse = false;
              }}
              className="flex h-[36px] w-full items-center justify-center rounded-xl border border-amber-200/80 bg-amber-400/95 font-display text-[11px] font-black tracking-wide text-slate-950 shadow-lg active:scale-95 touch-none"
            >
              FREAR / RÉ
            </button>
          </div>
        </>
      )}

      {/* Modal Rápido BNCC da Entrega Expressa de Bragança */}
      {deliveryQuiz && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-emerald-400/50 bg-slate-900 p-5 text-white shadow-2xl">
            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-300">
                  <Package className="h-5 w-5" />
                </span>
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                    Entrega Expressa · {deliveryQuiz.dest.name}
                  </p>
                  <p className="text-xs text-slate-400">{deliveryQuiz.dest.subtitle}</p>
                </div>
              </div>
              <span className="rounded-lg border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 font-mono text-xs font-black text-amber-300">
                +25 Coins
              </span>
            </div>

            <div className="mb-4 rounded-xl border border-white/10 bg-slate-950/80 p-3.5">
              <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-sky-400">
                {deliveryQuiz.question.bnccCode || 'BNCC'} · {deliveryQuiz.question.topic}
              </p>
              <p className="text-sm font-extrabold leading-snug text-white">
                {deliveryQuiz.question.prompt}
              </p>
            </div>

            <div className="grid grid-cols-1 gap-2">
              {deliveryQuiz.question.options.map((opt, idx) => {
                const answered = deliveryQuiz.answeredIdx !== null;
                const isSelected = deliveryQuiz.answeredIdx === idx;
                const isCorrectOpt = idx === deliveryQuiz.question.correctIndex;
                let btnStyle =
                  'border-white/15 bg-slate-800/80 text-white hover:border-sky-400 hover:bg-slate-800';
                if (answered) {
                  if (isCorrectOpt) {
                    btnStyle = 'border-emerald-400 bg-emerald-500/25 text-emerald-200';
                  } else if (isSelected) {
                    btnStyle = 'border-rose-400 bg-rose-500/25 text-rose-200';
                  } else {
                    btnStyle = 'border-white/5 bg-slate-900/50 text-slate-500';
                  }
                }
                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={answered}
                    onClick={() => handleAnswerDeliveryQuestion(idx)}
                    className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-left text-xs sm:text-sm font-bold transition-all ${btnStyle}`}
                  >
                    <span>
                      <strong className="mr-2 text-sky-300">
                        {String.fromCharCode(65 + idx)}.
                      </strong>
                      {opt}
                    </span>
                    {answered && isCorrectOpt && (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                    )}
                    {answered && isSelected && !isCorrectOpt && (
                      <XCircle className="h-4 w-4 shrink-0 text-rose-400" />
                    )}
                  </button>
                );
              })}
            </div>

            {deliveryQuiz.answeredIdx !== null && (
              <div className="mt-4 space-y-3">
                <div
                  className={`rounded-xl border p-3 text-xs leading-relaxed ${
                    deliveryQuiz.answeredIdx === deliveryQuiz.question.correctIndex
                      ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-100'
                      : 'border-amber-400/50 bg-amber-500/15 text-amber-100'
                  }`}
                >
                  <p className="font-black">
                    {deliveryQuiz.answeredIdx === deliveryQuiz.question.correctIndex
                      ? '🎉 Entrega concluída! Você ganhou +25 BloxCoins e +40 XP!'
                      : '💡 Quase lá! Você ganhou +5 BloxCoins de participação.'}
                  </p>
                  {deliveryQuiz.question.explanation && (
                    <p className="mt-1 text-slate-200">{deliveryQuiz.question.explanation}</p>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleStartDelivery(deliveryQuiz.dest.id)}
                    className="flex items-center justify-center gap-1.5 rounded-xl bg-emerald-400 px-3 py-2.5 text-xs font-black text-slate-950 hover:bg-emerald-300 active:scale-95"
                  >
                    <Package className="h-4 w-4" />
                    <span>Próxima Entrega</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeliveryQuiz(null)}
                    className="flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-slate-800 px-3 py-2.5 text-xs font-extrabold text-white hover:bg-slate-700 active:scale-95"
                  >
                    <Car className="h-4 w-4" />
                    <span>Continuar Dirigindo</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Audio & Graphics Settings Modal */}
      <AudioSettingsModal isOpen={audioModalOpen} onClose={() => setAudioModalOpen(false)} />

      {/* Botão Touch "🏍️ GRAU" acima do acelerador na direita (zero sobreposição com pedais!) */}
      {drivingMoto && (
        <button
          type="button"
          onPointerDown={(e) => {
            e.stopPropagation();
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
            wheeliePressedRef.current = true;
            setWheelieHoldingUi(true);
          }}
          onPointerUp={(e) => {
            e.stopPropagation();
            wheeliePressedRef.current = false;
            setWheelieHoldingUi(false);
          }}
          onPointerCancel={() => {
            wheeliePressedRef.current = false;
            setWheelieHoldingUi(false);
          }}
          style={{
            bottom: 'calc(198px + env(safe-area-inset-bottom))',
            right: '16px',
          }}
          className={`pointer-events-auto touch-none-select fixed z-[60] flex h-[60px] w-[112px] items-center justify-center gap-1.5 rounded-2xl border-2 border-amber-200/95 text-slate-950 shadow-2xl transition-transform ${
            wheelieHoldingUi
              ? 'scale-95 bg-gradient-to-br from-orange-500 to-amber-300'
              : 'bg-gradient-to-br from-amber-400 via-orange-400 to-amber-500 hover:brightness-110'
          }`}
          aria-label="Dar Grau na Moto"
          title="Segure para empinar a moto (Shift/Espaço no PC)"
        >
          <span className="text-lg leading-none">🏍️</span>
          <span className="font-display text-xs font-black tracking-wide leading-none">
            GRAU
          </span>
        </button>
      )}

      {/* Mobile Touch Controls (Joystick + Pular oculto ao dirigir qualquer veículo) */}
      <MobileControls
        inputRef={mobileInputRef}
        hideJumpButton={Boolean(drivingVehicleId)}
      />
    </div>
  );
}
