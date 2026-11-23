import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Coins,
  RotateCcw,
  Shield,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import type { StudentProfile, TowerDifficulty } from '../types/game';
import { createAvatarRig, animateAvatarRig } from '../game/avatarBuilder';
import { createFaceTexture } from '../game/textures';
import { soundEngine } from '../audio/soundEngine';
import {
  createPbrRenderer,
  disposeSceneResources,
  getGraphicsQuality,
  ParticlePool,
  setupTropicalEnvironment,
} from './graphicsEngine';
import { buildCosmeticRig, getCosmeticSlot, normalizeCosmeticId } from './cosmeticBuilder';
import { buildJerseyTextures } from './jerseyBuilder';
import { createTiledPbrTextures } from './textureFactory';
import { logQuestionAttempt } from '../services/researchTelemetry';

interface MathRunnerGameProps {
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

interface GateOption {
  label: string;
  apply: (n: number) => number;
  tone: 'blue' | 'gold' | 'violet' | 'rose';
}

interface RunnerGatePair {
  index: number;
  z: number;
  bnccTopic: string;
  left: GateOption;
  right: GateOption;
  triggered: boolean;
  leftMesh: THREE.Mesh;
  rightMesh: THREE.Mesh;
}

interface BossWallRuntime {
  z: number;
  cost: number;
  broken: boolean;
  mesh: THREE.Group;
}

interface SpinningHammerObstacle {
  z: number;
  pivot: THREE.Group;
  speed: number;
  phase: number;
  cooldown: number;
}

interface SlidingBarrierObstacle {
  z: number;
  mesh: THREE.Group;
  speed: number;
  phase: number;
  currentX: number;
  cooldown: number;
}

interface RedHazardZone {
  x: number;
  z: number;
  loss: number;
  triggered: boolean;
  mesh: THREE.Mesh;
}

interface RunnerJumpRamp {
  x: number;
  z: number;
  triggered: boolean;
}

interface RunnerCoin {
  x: number;
  z: number;
  collected: boolean;
  mesh: THREE.Mesh;
}

interface ArticulatedClone {
  root: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  popScale: number;
  wasVisible: boolean;
}

const TOTAL_GATES = 8;
const INITIAL_SQUAD = 5;
const MAX_VISIBLE_CLONES = 60;
const GATE_SPACING_Z = 24;
const FIRST_GATE_Z = -26;

function buildGatePairsForGrade(worldId: number): {
  bnccTopic: string;
  left: GateOption;
  right: GateOption;
}[] {
  const grade = Math.max(1, Math.min(9, worldId === 10 ? 3 : worldId));

  // 1º ao 3º Ano: Cálculos imediatos de 1-2s (somas, dobro, metade, multiplicação básica)
  if (grade <= 3) {
    const templates: { bnccTopic: string; a: GateOption; b: GateOption }[] = [
      {
        bnccTopic: 'Operações',
        a: { label: '+6', apply: (n) => n + 6, tone: 'blue' },
        b: { label: '×2', apply: (n) => n * 2, tone: 'gold' },
      },
      {
        bnccTopic: 'Operações',
        a: { label: 'Dobro de 4', apply: (n) => n + 8, tone: 'violet' },
        b: { label: '+5', apply: (n) => n + 5, tone: 'blue' },
      },
      {
        bnccTopic: 'Operações',
        a: { label: '+10', apply: (n) => n + 10, tone: 'blue' },
        b: { label: '+7', apply: (n) => n + 7, tone: 'violet' },
      },
      {
        bnccTopic: 'Operações',
        a: { label: 'Metade de 12', apply: (n) => n + 6, tone: 'violet' },
        b: { label: '+4', apply: (n) => n + 4, tone: 'blue' },
      },
      {
        bnccTopic: 'Operações',
        a: { label: '×2', apply: (n) => n * 2, tone: 'gold' },
        b: { label: '+8', apply: (n) => n + 8, tone: 'blue' },
      },
      {
        bnccTopic: 'Operações',
        a: { label: 'Dobro de 5', apply: (n) => n + 10, tone: 'gold' },
        b: { label: '+8', apply: (n) => n + 8, tone: 'blue' },
      },
      {
        bnccTopic: 'Operações',
        a: { label: '+12', apply: (n) => n + 12, tone: 'blue' },
        b: { label: '+9', apply: (n) => n + 9, tone: 'violet' },
      },
      {
        bnccTopic: 'Operações',
        a: { label: 'Metade de 16', apply: (n) => n + 8, tone: 'gold' },
        b: { label: '+6', apply: (n) => n + 6, tone: 'blue' },
      },
    ];
    return templates.map((t) =>
      Math.random() < 0.5
        ? { bnccTopic: t.bnccTopic, left: t.a, right: t.b }
        : { bnccTopic: t.bnccTopic, left: t.b, right: t.a }
    );
  }

  // 4º ao 6º Ano: Comparação mental rápida (multiplicadores, tabuada, metade, triplo, divisões)
  if (grade <= 6) {
    const templates: { bnccTopic: string; a: GateOption; b: GateOption }[] = [
      {
        bnccTopic: 'Operações',
        a: { label: '×3', apply: (n) => n * 3, tone: 'gold' },
        b: { label: '+18', apply: (n) => n + 18, tone: 'blue' },
      },
      {
        bnccTopic: 'Operações',
        a: { label: '+ (4 × 5)', apply: (n) => n + 20, tone: 'violet' },
        b: { label: '+15', apply: (n) => n + 15, tone: 'blue' },
      },
      {
        bnccTopic: 'Frações/Decimais',
        a: { label: 'Metade de 30', apply: (n) => n + 15, tone: 'gold' },
        b: { label: '+12', apply: (n) => n + 12, tone: 'blue' },
      },
      {
        bnccTopic: 'Operações',
        a: { label: '÷2', apply: (n) => Math.max(1, Math.floor(n / 2)), tone: 'rose' },
        b: { label: '−10', apply: (n) => Math.max(1, n - 10), tone: 'rose' },
      },
      {
        bnccTopic: 'Operações',
        a: { label: 'Triplo de 6', apply: (n) => n + 18, tone: 'violet' },
        b: { label: '+14', apply: (n) => n + 14, tone: 'blue' },
      },
      {
        bnccTopic: 'Operações',
        a: { label: '×2', apply: (n) => n * 2, tone: 'gold' },
        b: { label: '+22', apply: (n) => n + 22, tone: 'blue' },
      },
      {
        bnccTopic: 'Operações',
        a: { label: '+ (6 × 4)', apply: (n) => n + 24, tone: 'violet' },
        b: { label: '+20', apply: (n) => n + 20, tone: 'blue' },
      },
      {
        bnccTopic: 'Operações',
        a: { label: 'Dobro de 12', apply: (n) => n + 24, tone: 'gold' },
        b: { label: '+18', apply: (n) => n + 18, tone: 'blue' },
      },
    ];
    return templates.map((t) =>
      Math.random() < 0.5
        ? { bnccTopic: t.bnccTopic, left: t.a, right: t.b }
        : { bnccTopic: t.bnccTopic, left: t.b, right: t.a }
    );
  }

  // 7º ao 9º Ano: Raciocínio mental imediato (porcentagens intuitivas, tabuada, dobro/triplo — SEM equações longas com x)
  const templates: { bnccTopic: string; a: GateOption; b: GateOption }[] = [
    {
      bnccTopic: 'Operações',
      a: { label: '×2', apply: (n) => n * 2, tone: 'gold' },
      b: { label: '+25', apply: (n) => n + 25, tone: 'blue' },
    },
    {
      bnccTopic: 'Frações/Decimais',
      a: { label: '25% de 40', apply: (n) => n + 10, tone: 'violet' },
      b: { label: '+8', apply: (n) => n + 8, tone: 'blue' },
    },
    {
      bnccTopic: 'Operações',
      a: { label: '+ (6 × 7)', apply: (n) => n + 42, tone: 'gold' },
      b: { label: '+35', apply: (n) => n + 35, tone: 'blue' },
    },
    {
      bnccTopic: 'Operações',
      a: { label: '÷2', apply: (n) => Math.max(1, Math.floor(n / 2)), tone: 'rose' },
      b: { label: '−15', apply: (n) => Math.max(1, n - 15), tone: 'rose' },
    },
    {
      bnccTopic: 'Operações',
      a: { label: 'Dobro de 18', apply: (n) => n + 36, tone: 'violet' },
      b: { label: '+30', apply: (n) => n + 30, tone: 'blue' },
    },
    {
      bnccTopic: 'Frações/Decimais',
      a: { label: '50% de 60', apply: (n) => n + 30, tone: 'gold' },
      b: { label: '+24', apply: (n) => n + 24, tone: 'blue' },
    },
    {
      bnccTopic: 'Operações',
      a: { label: '+ (8 × 7)', apply: (n) => n + 56, tone: 'gold' },
      b: { label: '+45', apply: (n) => n + 45, tone: 'blue' },
    },
    {
      bnccTopic: 'Operações',
      a: { label: 'Triplo de 15', apply: (n) => n + 45, tone: 'violet' },
      b: { label: '+40', apply: (n) => n + 40, tone: 'blue' },
    },
  ];
  return templates.map((t) =>
    Math.random() < 0.5
      ? { bnccTopic: t.bnccTopic, left: t.a, right: t.b }
      : { bnccTopic: t.bnccTopic, left: t.b, right: t.a }
  );
}

function createGateTexture(label: string, tone: GateOption['tone']): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 384;
  const ctx = canvas.getContext('2d')!;

  const palette: Record<GateOption['tone'], [string, string, string]> = {
    blue: ['rgba(2, 132, 199, 0.90)', 'rgba(12, 74, 110, 0.96)', '#38BDF8'],
    gold: ['rgba(217, 119, 6, 0.90)', 'rgba(120, 53, 15, 0.96)', '#FDE047'],
    violet: ['rgba(124, 58, 237, 0.90)', 'rgba(76, 29, 149, 0.96)', '#C4B5FD'],
    rose: ['rgba(225, 29, 72, 0.90)', 'rgba(136, 19, 55, 0.96)', '#FDA4AF'],
  };
  const [c1, c2, stroke] = palette[tone];

  const grad = ctx.createLinearGradient(0, 0, 0, 384);
  grad.addColorStop(0, c1);
  grad.addColorStop(1, c2);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.roundRect(14, 14, 484, 356, 28);
  ctx.fill();

  ctx.lineWidth = 16;
  ctx.strokeStyle = stroke;
  ctx.stroke();

  // Subtle holographic scanlines
  ctx.fillStyle = 'rgba(255,255,255,0.09)';
  for (let y = 38; y < 346; y += 28) {
    ctx.fillRect(28, y, 456, 3);
  }

  // Dark contrast pill behind text for split-second readability at running speed
  ctx.fillStyle = 'rgba(15, 23, 42, 0.45)';
  ctx.beginPath();
  ctx.roundRect(34, 116, 444, 154, 22);
  ctx.fill();

  // Auto-fit bold typography so long labels like "Metade de 16" never clip
  let fontSize = label.length <= 4 ? 124 : label.length <= 8 ? 86 : 64;
  ctx.font = `900 ${fontSize}px system-ui, sans-serif`;
  while (ctx.measureText(label).width > 420 && fontSize > 38) {
    fontSize -= 4;
    ctx.font = `900 ${fontSize}px system-ui, sans-serif`;
  }

  ctx.fillStyle = '#FFFFFF';
  ctx.shadowColor = 'rgba(0,0,0,0.85)';
  ctx.shadowBlur = 14;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 256, 194);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function createWallBadgeTexture(title: string, subtitle: string, bgHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = bgHex;
  ctx.beginPath();
  ctx.roundRect(10, 10, 492, 172, 26);
  ctx.fill();
  ctx.lineWidth = 8;
  ctx.strokeStyle = '#FACC15';
  ctx.stroke();

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '900 56px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 256, 74);

  ctx.fillStyle = '#FEF08A';
  ctx.font = '800 32px system-ui, sans-serif';
  ctx.fillText(subtitle, 256, 138);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createSquadCounterTexture(count: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 112;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
  ctx.beginPath();
  ctx.roundRect(10, 12, 300, 88, 28);
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#38BDF8';
  ctx.stroke();

  ctx.fillStyle = '#FACC15';
  ctx.font = '900 44px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`Tropa: ${count}`, 160, 56);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function MathRunnerGame({
  student,
  worldId,
  difficulty,
  muted,
  onToggleMute,
  onProgressEvent,
  onExit,
}: MathRunnerGameProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const targetLaneRef = useRef<-1 | 1>(-1); // -1 = left, +1 = right
  const jumpRequestRef = useRef(false);

  const [restartTick, setRestartTick] = useState(0);
  const [squadCount, setSquadCount] = useState(INITIAL_SQUAD);
  const [gatesPassed, setGatesPassed] = useState(0);
  const [optimalHits, setOptimalHits] = useState(0);
  const [phase, setPhase] = useState<'run' | 'boss' | 'finished'>('run');
  const [feedback, setFeedback] = useState<{ text: string; good: boolean } | null>(null);
  const [bossHpUi, setBossHpUi] = useState({ current: 100, max: 100 });
  const [summary, setSummary] = useState({
    xp: 0,
    coins: 0,
    finalSquad: INITIAL_SQUAD,
    optimal: 0,
    wallsBroken: 0,
    bossDefeated: false,
  });

  const progressCbRef = useRef(onProgressEvent);
  progressCbRef.current = onProgressEvent;
  const studentRef = useRef(student);
  studentRef.current = student;

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    targetLaneRef.current = -1;
    jumpRequestRef.current = false;
    soundEngine.startBgm('race');

    const quality = getGraphicsQuality();
    const { renderer, preset } = createPbrRenderer(container, quality);
    const maxAniso = Math.min(4, renderer.capabilities.getMaxAnisotropy());

    const scene = new THREE.Scene();
    const envRig = setupTropicalEnvironment(scene, renderer, {
      fogColor: 0xfde6c4,
      fogDensity: 0.0036,
      hemiIntensity: 0.95,
      sunIntensity: 1.38,
      shadowFrustum: 36,
      quality,
    });

    // Tropical Sunset Gradient Sky Dome (eliminates any "all-blue void")
    const skyCanvas = document.createElement('canvas');
    skyCanvas.width = 16;
    skyCanvas.height = 256;
    const skyCtx = skyCanvas.getContext('2d')!;
    const skyGrad = skyCtx.createLinearGradient(0, 0, 0, 256);
    skyGrad.addColorStop(0.0, '#1e3a8a');
    skyGrad.addColorStop(0.32, '#0284c7');
    skyGrad.addColorStop(0.54, '#38bdf8');
    skyGrad.addColorStop(0.72, '#fb923c');
    skyGrad.addColorStop(0.86, '#fde047');
    skyGrad.addColorStop(1.0, '#fef3c7');
    skyCtx.fillStyle = skyGrad;
    skyCtx.fillRect(0, 0, 16, 256);
    const skyTex = new THREE.CanvasTexture(skyCanvas);
    skyTex.colorSpace = THREE.SRGBColorSpace;
    const skyDome = new THREE.Mesh(
      new THREE.SphereGeometry(280, 24, 16),
      new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false })
    );
    scene.add(skyDome);

    const camera = new THREE.PerspectiveCamera(
      58,
      (container.clientWidth || window.innerWidth) /
        Math.max(1, container.clientHeight || window.innerHeight),
      0.2,
      360
    );

    const particles = new ParticlePool(220, quality);
    scene.add(particles.mesh);

    // =========================================================================
    // ORLA & ESTRADA DE BRAGANÇA — PBR ASPHALT, RIO CAETÉ, CASARIO & PALMEIRAS
    // =========================================================================
    const trackLength = 340;
    const trackCenterZ = -trackLength / 2 + 22;

    const asphaltPbr = createTiledPbrTextures('asphalt', 2, 46, maxAniso);
    const roadMat = new THREE.MeshStandardMaterial({
      map: asphaltPbr.map,
      bumpMap: asphaltPbr.bumpMap,
      bumpScale: 0.06,
      color: 0x334155,
      roughness: 0.72,
      metalness: 0.12,
    });
    const road = new THREE.Mesh(new THREE.BoxGeometry(11.6, 0.5, trackLength), roadMat);
    road.position.set(0, -0.25, trackCenterZ);
    road.receiveShadow = true;
    scene.add(road);

    // Crisp dashed lane divider & boardwalk sidewalks + low protective curbs
    const neonCyanMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.65,
      roughness: 0.25,
    });
    const sidewalkMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.78 });
    const curbWallMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.6 });
    const yellowStripeMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xd97706,
      emissiveIntensity: 0.35,
    });

    const centerLine = new THREE.Mesh(
      new THREE.BoxGeometry(0.2, 0.06, trackLength),
      yellowStripeMat
    );
    centerLine.position.set(0, 0.02, trackCenterZ);
    scene.add(centerLine);

    for (const sx of [-6.9, 6.9]) {
      const walkway = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.56, trackLength), sidewalkMat);
      walkway.position.set(sx, -0.18, trackCenterZ);
      walkway.receiveShadow = true;
      scene.add(walkway);

      const mureta = new THREE.Mesh(
        new THREE.BoxGeometry(0.32, 0.72, trackLength),
        curbWallMat
      );
      mureta.position.set(sx + (sx < 0 ? -0.95 : 0.95), 0.38, trackCenterZ);
      scene.add(mureta);
    }

    // Left Side: Animated Sparkling Rio Caeté + Floating Voadeira Boats
    const riverPbr = createTiledPbrTextures('mangroveWater', 12, 46, maxAniso);
    const riverMat = new THREE.MeshStandardMaterial({
      map: riverPbr.map,
      bumpMap: riverPbr.bumpMap,
      bumpScale: 0.08,
      color: 0x0e7490,
      roughness: 0.2,
      metalness: 0.28,
    });
    const riverPlane = new THREE.Mesh(new THREE.PlaneGeometry(150, trackLength + 120), riverMat);
    riverPlane.rotation.x = -Math.PI / 2;
    riverPlane.position.set(-82, -0.42, trackCenterZ);
    scene.add(riverPlane);

    // Opposite distant mangrove riverbank across Rio Caeté
    const farBankGrass = new THREE.Mesh(
      new THREE.BoxGeometry(90, 1.4, trackLength + 120),
      new THREE.MeshStandardMaterial({ color: 0x166534, roughness: 0.9 })
    );
    farBankGrass.position.set(-148, -0.2, trackCenterZ);
    scene.add(farBankGrass);

    // Right Side: Lush Continuous Bragança Coastal Ground
    const coastalGrassPbr = createTiledPbrTextures('grass', 22, 48, maxAniso);
    const rightGround = new THREE.Mesh(
      new THREE.PlaneGeometry(170, trackLength + 120),
      new THREE.MeshStandardMaterial({
        map: coastalGrassPbr.map,
        bumpMap: coastalGrassPbr.bumpMap,
        bumpScale: 0.05,
        color: 0x22c55e,
        roughness: 0.9,
      })
    );
    rightGround.rotation.x = -Math.PI / 2;
    rightGround.position.set(92, -0.35, trackCenterZ);
    rightGround.receiveShadow = true;
    scene.add(rightGround);

    // 8 Colorful Bragança Voadeira Boats cruising on Rio Caeté
    const runnerBoats: { group: THREE.Group; phase: number; speed: number; baseX: number }[] = [];
    const boatColors = [0x0284c7, 0xdc2626, 0x16a34a, 0xf59e0b, 0x7c3aed];
    for (let i = 0; i < 8; i++) {
      const bg = new THREE.Group();
      const bx = -16 - (i % 3) * 14;
      const bz = 10 - i * 36;
      bg.position.set(bx, -0.18, bz);
      const hull = new THREE.Mesh(
        new THREE.BoxGeometry(2.2, 0.7, 6.2),
        new THREE.MeshStandardMaterial({ color: boatColors[i % boatColors.length], roughness: 0.45 })
      );
      const canopy = new THREE.Mesh(
        new THREE.BoxGeometry(1.75, 0.14, 2.8),
        new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 })
      );
      canopy.position.set(0, 1.35, 0);
      bg.add(hull, canopy);
      scene.add(bg);
      runnerBoats.push({ group: bg, phase: i * 1.1, speed: 3.0 + (i % 3) * 1.1, baseX: bx });
    }

    // Boardwalk Streetlamps + Colorful Colonial Bragança Townhouses on the Right
    const lampPoleMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.35, metalness: 0.45 });
    const lampGlowMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.1,
    });
    const houseColors = [0xfef08a, 0x93c5fd, 0xfda4af, 0x86efac, 0xfdba74, 0xc4b5fd];
    const roofTileMat = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.72 });
    const warmWinMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.45,
    });

    for (let z = 12; z > -295; z -= 22) {
      // Warm streetlamps flanking the boardwalk
      for (const side of [-1, 1]) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.15, 5.4, 8), lampPoleMat);
        pole.position.set(side * 7.5, 2.7, z);
        const globe = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 10), lampGlowMat);
        globe.position.set(side * 7.1, 5.45, z);
        scene.add(pole, globe);
      }

      // Colonial colorful Bragança house along the right avenue
      const hIdx = Math.abs(Math.round(z / 22));
      const hh = 6.2 + (hIdx % 3) * 1.8;
      const hw = 8.4;
      const hd = 9.2;
      const hx = 17.5 + (hIdx % 2) * 3.5;
      const hg = new THREE.Group();
      hg.position.set(hx, -0.3, z - 6);
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(hw, hh, hd),
        new THREE.MeshStandardMaterial({
          color: houseColors[hIdx % houseColors.length],
          roughness: 0.68,
        })
      );
      body.position.y = hh / 2;
      const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(hw, hd) * 0.72, 2.6, 4), roofTileMat);
      roof.rotation.y = Math.PI / 4;
      roof.position.y = hh + 1.3;
      const winA = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.5, 1.3), warmWinMat);
      winA.position.set(-hw / 2 - 0.05, hh * 0.56, -2.0);
      const winB = winA.clone();
      winB.position.z = 2.0;
      hg.add(body, roof, winA, winB);
      scene.add(hg);
    }

    // Dense Palms & Mangrove Trees via InstancedMesh (4 draw calls for 130+ trees!)
    const palmSpots: { x: number; z: number; scale: number; isMangrove: boolean }[] = [];
    for (let z = 14; z > -300; z -= 11) {
      // Right boardwalk palms + background grove
      palmSpots.push({ x: 10.6, z, scale: 0.95 + (Math.abs(z) % 3) * 0.1, isMangrove: false });
      palmSpots.push({ x: 28 + (Math.abs(z * 7) % 18), z: z - 4, scale: 1.1, isMangrove: z % 22 === 0 });
      // Left river mangrove edge islets & far bank mangroves
      if (Math.abs(z) % 22 === 0) {
        palmSpots.push({ x: -10.8, z: z - 3, scale: 0.85, isMangrove: true });
      }
      palmSpots.push({ x: -112 - (Math.abs(z * 5) % 26), z, scale: 1.25, isMangrove: true });
    }
    const trunkGeo = new THREE.CylinderGeometry(0.2, 0.34, 6.4, 7);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.85 });
    const palmLeafGeo = new THREE.DodecahedronGeometry(2.2, 0);
    const palmLeafMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.65 });
    const mangroveGeo = new THREE.DodecahedronGeometry(2.6, 0);
    const mangroveMat = new THREE.MeshStandardMaterial({ color: 0x166534, roughness: 0.72 });

    const trunksInst = new THREE.InstancedMesh(trunkGeo, trunkMat, palmSpots.length);
    const palmsInst = new THREE.InstancedMesh(palmLeafGeo, palmLeafMat, palmSpots.length);
    const mangrovesInst = new THREE.InstancedMesh(mangroveGeo, mangroveMat, palmSpots.length);
    const treeDummy = new THREE.Object3D();

    palmSpots.forEach((ps, idx) => {
      if (!ps.isMangrove) {
        treeDummy.position.set(ps.x, 3.0 * ps.scale - 0.3, ps.z);
        treeDummy.rotation.set(0, idx * 0.7, ps.x > 0 ? -0.08 : 0.08);
        treeDummy.scale.set(ps.scale, ps.scale, ps.scale);
        treeDummy.updateMatrix();
        trunksInst.setMatrixAt(idx, treeDummy.matrix);

        treeDummy.position.set(ps.x, 6.3 * ps.scale - 0.3, ps.z);
        treeDummy.scale.set(ps.scale * 1.2, ps.scale * 0.55, ps.scale * 1.2);
        treeDummy.updateMatrix();
        palmsInst.setMatrixAt(idx, treeDummy.matrix);

        treeDummy.scale.set(0, 0, 0);
        treeDummy.updateMatrix();
        mangrovesInst.setMatrixAt(idx, treeDummy.matrix);
      } else {
        treeDummy.position.set(ps.x, 1.5 * ps.scale - 0.3, ps.z);
        treeDummy.rotation.set(0, idx * 1.2, 0);
        treeDummy.scale.set(ps.scale * 1.15, ps.scale * 0.85, ps.scale * 1.15);
        treeDummy.updateMatrix();
        mangrovesInst.setMatrixAt(idx, treeDummy.matrix);

        treeDummy.scale.set(0, 0, 0);
        treeDummy.updateMatrix();
        trunksInst.setMatrixAt(idx, treeDummy.matrix);
        palmsInst.setMatrixAt(idx, treeDummy.matrix);
      }
    });
    trunksInst.instanceMatrix.needsUpdate = true;
    palmsInst.instanceMatrix.needsUpdate = true;
    mangrovesInst.instanceMatrix.needsUpdate = true;
    scene.add(trunksInst, palmsInst, mangrovesInst);

    // 3D Sunset Clouds drifting high overhead
    const cloudMat = new THREE.MeshStandardMaterial({
      color: 0xfff7ed,
      emissive: 0xfdba74,
      emissiveIntensity: 0.25,
      roughness: 0.9,
    });
    const clouds: { group: THREE.Group; baseX: number; phase: number }[] = [];
    for (let i = 0; i < 16; i++) {
      const cg = new THREE.Group();
      const cx = (i % 2 === 0 ? -1 : 1) * (18 + (i % 4) * 14);
      const cy = 24 + (i % 3) * 5;
      const cz = 10 - i * 20;
      cg.position.set(cx, cy, cz);
      const p1 = new THREE.Mesh(new THREE.SphereGeometry(4.2, 9, 7), cloudMat);
      const p2 = new THREE.Mesh(new THREE.SphereGeometry(3.2, 8, 7), cloudMat);
      p2.position.set(3.4, -0.6, 0.5);
      const p3 = new THREE.Mesh(new THREE.SphereGeometry(3.0, 8, 7), cloudMat);
      p3.position.set(-3.2, -0.7, -0.4);
      cg.scale.set(1.3, 0.62, 1.0);
      cg.add(p1, p2, p3);
      scene.add(cg);
      clouds.push({ group: cg, baseX: cx, phase: i * 0.9 });
    }

    // =========================================================================
    // DYNAMIC TRACK OBSTACLES (HAMMERS, SLIDING BARRIERS, RED ZONES, RAMPS & COINS)
    // =========================================================================
    const hammers: SpinningHammerObstacle[] = [];
    const barriers: SlidingBarrierObstacle[] = [];
    const hazards: RedHazardZone[] = [];
    const jumpRamps: RunnerJumpRamp[] = [];
    const coins: RunnerCoin[] = [];

    const dangerRedMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xdc2626,
      emissiveIntensity: 0.65,
      roughness: 0.35,
    });
    const hammerPoleMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.3, metalness: 0.5 });
    const rampCyanMat = new THREE.MeshStandardMaterial({
      color: 0x06b6d4,
      emissive: 0x0284c7,
      emissiveIntensity: 0.55,
      roughness: 0.25,
    });
    const coinGoldMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xd97706,
      emissiveIntensity: 0.5,
      roughness: 0.2,
      metalness: 0.75,
    });
    const coinGeo = new THREE.CylinderGeometry(0.55, 0.55, 0.16, 14);
    coinGeo.rotateZ(Math.PI / 2);

    for (let i = 0; i < TOTAL_GATES - 1; i++) {
      const midZ = FIRST_GATE_Z - i * GATE_SPACING_Z - GATE_SPACING_Z * 0.5;

      // Alternate Spinning Hammer & Sliding Barrier between gates
      if (i % 2 === 0) {
        const pivot = new THREE.Group();
        pivot.position.set(0, 0, midZ);
        const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 2.2, 10), hammerPoleMat);
        hub.position.y = 1.1;
        const arm = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.5, 0.5), dangerRedMat);
        arm.position.set(2.6, 1.05, 0);
        const head = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.65, 1.3, 10), hammerPoleMat);
        head.rotation.z = Math.PI / 2;
        head.position.set(4.8, 1.05, 0);
        pivot.add(hub, arm, head);
        scene.add(pivot);
        hammers.push({ z: midZ, pivot, speed: 2.0 + (i % 3) * 0.35, phase: i * 1.4, cooldown: 0 });
      } else {
        const bGrp = new THREE.Group();
        bGrp.position.set(0, 0, midZ);
        const bar = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.35, 0.65), dangerRedMat);
        bar.position.y = 0.72;
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(4.24, 0.32, 0.68), curbWallMat);
        stripe.position.y = 0.92;
        bGrp.add(bar, stripe);
        scene.add(bGrp);
        barriers.push({ z: midZ, mesh: bGrp, speed: 2.15 + (i % 2) * 0.4, phase: i * 1.7, currentX: 0, cooldown: 0 });
      }

      // Red Hazard Zone on one lane + Jump Ramp on alternate spots
      const hazLane = i % 2 === 0 ? -2.7 : 2.7;
      const hazZ = midZ + 4.8;
      const loss = i % 2 === 0 ? 2 : 3;
      const hazMesh = new THREE.Mesh(
        new THREE.BoxGeometry(4.4, 0.12, 3.4),
        new THREE.MeshStandardMaterial({
          color: 0xdc2626,
          emissive: 0xef4444,
          emissiveIntensity: 0.7,
          roughness: 0.4,
        })
      );
      hazMesh.position.set(hazLane, 0.06, hazZ);
      scene.add(hazMesh);
      hazards.push({ x: hazLane, z: hazZ, loss, triggered: false, mesh: hazMesh });

      // Jump Ramp right on the safe lane (or right before hazard!) for fun airtime
      if (i % 2 === 1) {
        const rampX = -hazLane;
        const rampZ = hazZ + 1.5;
        const wedge = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.35, 3.6), rampCyanMat);
        wedge.position.set(rampX, 0.35, rampZ);
        wedge.rotation.x = 0.22;
        scene.add(wedge);
        jumpRamps.push({ x: rampX, z: rampZ, triggered: false });
      }

      // 3 Golden Coins leading along the safe side between each gate
      const coinLane = -hazLane;
      for (let c = 0; c < 3; c++) {
        const cz = midZ + 3.2 - c * 2.8;
        const cMesh = new THREE.Mesh(coinGeo, coinGoldMat);
        cMesh.position.set(coinLane, 1.15, cz);
        scene.add(cMesh);
        coins.push({ x: coinLane, z: cz, collected: false, mesh: cMesh });
      }
    }

    // =========================================================================
    // 8 DUAL HOLOGRAPHIC MATH GATES
    // =========================================================================
    const gateDefs = buildGatePairsForGrade(worldId);
    const gates: RunnerGatePair[] = [];
    const gateFrameMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.25,
      metalness: 0.65,
    });

    for (let i = 0; i < TOTAL_GATES; i++) {
      const def = gateDefs[i];
      const gz = FIRST_GATE_Z - i * GATE_SPACING_Z;

      // Center & outer frame posts
      for (const px of [-5.4, 0, 5.4]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.26, 4.2, 0.26), gateFrameMat);
        post.position.set(px, 2.1, gz);
        scene.add(post);
      }

      const leftTex = createGateTexture(def.left.label, def.left.tone);
      const rightTex = createGateTexture(def.right.label, def.right.tone);

      const leftMesh = new THREE.Mesh(
        new THREE.BoxGeometry(4.9, 3.6, 0.22),
        new THREE.MeshBasicMaterial({ map: leftTex, transparent: true, opacity: 0.92 })
      );
      leftMesh.position.set(-2.7, 2.0, gz);
      scene.add(leftMesh);

      const rightMesh = new THREE.Mesh(
        new THREE.BoxGeometry(4.9, 3.6, 0.22),
        new THREE.MeshBasicMaterial({ map: rightTex, transparent: true, opacity: 0.92 })
      );
      rightMesh.position.set(2.7, 2.0, gz);
      scene.add(rightMesh);

      gates.push({
        index: i,
        z: gz,
        bnccTopic: def.bnccTopic,
        left: def.left,
        right: def.right,
        triggered: false,
        leftMesh,
        rightMesh,
      });
    }

    // =========================================================================
    // FINAL BOSS ARENA — 3 NUMBERED DESTRUCTIBLE WALLS + GOLEM NUMÉRICO
    // =========================================================================
    const bossStartZ = FIRST_GATE_Z - TOTAL_GATES * GATE_SPACING_Z - 14;
    const bossWalls: BossWallRuntime[] = [];
    const wallCosts =
      worldId <= 3 ? [15, 25, 35] : worldId <= 6 ? [25, 45, 70] : [35, 65, 100];

    // Portal de Chegada iluminado antes da Arena do Golem Numérico
    const finishArchGroup = new THREE.Group();
    finishArchGroup.position.set(0, 0, bossStartZ + 8);
    const finishPillarMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.3, metalness: 0.5 });
    for (const fx of [-6.0, 6.0]) {
      const fp = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.46, 7.6, 12), finishPillarMat);
      fp.position.set(fx, 3.8, 0);
      finishArchGroup.add(fp);
    }
    const finishHeaderTex = createWallBadgeTexture('🏁 CHEGADA · ARENA DO GOLEM', 'Quebre os muros com seus clones!', '#1E1B4B');
    const finishHeader = new THREE.Mesh(
      new THREE.BoxGeometry(12.6, 2.2, 0.4),
      new THREE.MeshStandardMaterial({ map: finishHeaderTex, roughness: 0.25 })
    );
    finishHeader.position.set(0, 7.6, 0);
    finishArchGroup.add(finishHeader);
    scene.add(finishArchGroup);

    for (let wIdx = 0; wIdx < 3; wIdx++) {
      const wz = bossStartZ - wIdx * 14;
      const cost = wallCosts[wIdx];
      const wallGroup = new THREE.Group();
      wallGroup.position.set(0, 0, wz);

      const wallMat = new THREE.MeshStandardMaterial({
        color: wIdx === 0 ? 0xf59e0b : wIdx === 1 ? 0xf97316 : 0xef4444,
        roughness: 0.45,
        metalness: 0.25,
      });
      const wallBlock = new THREE.Mesh(new THREE.BoxGeometry(10.6, 3.6, 1.1), wallMat);
      wallBlock.position.y = 1.8;
      wallBlock.castShadow = preset.shadows;
      wallGroup.add(wallBlock);

      const badgeTex = createWallBadgeTexture(
        `MURO ${wIdx + 1}`,
        `FORÇA: ${cost} CLONES`,
        '#0F172A'
      );
      const badge = new THREE.Sprite(new THREE.SpriteMaterial({ map: badgeTex, transparent: true }));
      badge.scale.set(5.4, 2.0, 1);
      badge.position.set(0, 4.9, 0.6);
      wallGroup.add(badge);

      scene.add(wallGroup);
      bossWalls.push({ z: wz, cost, broken: false, mesh: wallGroup });
    }

    // Golem Numérico 3D Boss at the end of the avenue
    const bossZ = bossStartZ - 48;
    const bossMaxHp = worldId <= 3 ? 60 : worldId <= 6 ? 120 : 180;
    setBossHpUi({ current: bossMaxHp, max: bossMaxHp });

    const bossGroup = new THREE.Group();
    bossGroup.position.set(0, 0, bossZ);

    const golemBodyMat = new THREE.MeshStandardMaterial({
      color: 0x7c3aed,
      emissive: 0x4c1d95,
      emissiveIntensity: 0.45,
      roughness: 0.3,
      metalness: 0.55,
    });
    const golemCoreMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.0,
    });
    const golemTorso = new THREE.Mesh(new THREE.BoxGeometry(4.4, 4.8, 2.8), golemBodyMat);
    golemTorso.position.y = 4.6;
    const golemHead = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.4, 2.4), golemBodyMat);
    golemHead.position.y = 8.2;
    const golemEyeL = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.4, 0.3), golemCoreMat);
    golemEyeL.position.set(-0.6, 8.4, 1.25);
    const golemEyeR = golemEyeL.clone();
    golemEyeR.position.x = 0.6;
    const golemCore = new THREE.Mesh(new THREE.OctahedronGeometry(1.05, 0), golemCoreMat);
    golemCore.position.set(0, 4.8, 1.5);
    const golemArmL = new THREE.Mesh(new THREE.BoxGeometry(1.4, 4.4, 1.5), golemBodyMat);
    golemArmL.position.set(-3.1, 4.4, 0.4);
    const golemArmR = golemArmL.clone();
    golemArmR.position.x = 3.1;
    const golemLegL = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.4, 1.7), golemBodyMat);
    golemLegL.position.set(-1.3, 1.2, 0);
    const golemLegR = golemLegL.clone();
    golemLegR.position.x = 1.3;
    bossGroup.add(
      golemTorso,
      golemHead,
      golemEyeL,
      golemEyeR,
      golemCore,
      golemArmL,
      golemArmR,
      golemLegL,
      golemLegR
    );

    const bossBannerTex = createWallBadgeTexture(
      '🤖 GOLEM NUMÉRICO',
      `BOSS HP: ${bossMaxHp}`,
      '#3B0764'
    );
    const bossBanner = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: bossBannerTex, transparent: true })
    );
    bossBanner.scale.set(7.0, 2.5, 1);
    bossBanner.position.set(0, 11.2, 0);
    bossGroup.add(bossBanner);
    scene.add(bossGroup);

    // =========================================================================
    // PLAYER 4-SLOT AVATAR + 60 ARTICULATED IDENTICAL PLAYER CLONES (60 FPS!)
    // =========================================================================
    const st = studentRef.current;
    const avatar = createAvatarRig(
      st.avatarColor,
      st.equippedHat,
      st.equippedJersey ?? null,
      st.equippedBack ?? null,
      st.equippedAura ?? null
    );
    scene.add(avatar.root);

    // Shared geometries & materials for 60 identical articulated clones of the student's avatar
    const cloneJerseyData = st.equippedJersey ? buildJerseyTextures(st.equippedJersey) : null;
    const cloneSkinMat = new THREE.MeshStandardMaterial({ color: 0xfcd34d, roughness: 0.55 });
    const cloneSleeveMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(cloneJerseyData ? cloneJerseyData.sleeveColor : st.avatarColor),
      roughness: 0.42,
    });
    const clonePantsMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(cloneJerseyData ? cloneJerseyData.shortsColor : '#1e293b'),
      roughness: 0.65,
    });
    const cloneShoeMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35 });
    const cloneFaceMat = new THREE.MeshStandardMaterial({ map: createFaceTexture(), roughness: 0.45 });
    const cloneHeadMats: THREE.Material[] = [
      cloneSkinMat,
      cloneSkinMat,
      cloneSkinMat,
      cloneSkinMat,
      cloneFaceMat,
      cloneSkinMat,
    ];
    let cloneTorsoMats: THREE.Material | THREE.Material[] = cloneSleeveMat;
    if (cloneJerseyData) {
      const fMat = new THREE.MeshStandardMaterial({ map: cloneJerseyData.frontMap, roughness: 0.4 });
      const bMat = new THREE.MeshStandardMaterial({ map: cloneJerseyData.backMap, roughness: 0.4 });
      cloneTorsoMats = [cloneSleeveMat, cloneSleeveMat, cloneSleeveMat, cloneSleeveMat, fMat, bMat];
    }

    // Shared Hat Template matching student's equippedHat
    let resolvedCloneHat = normalizeCosmeticId(st.equippedHat);
    if (resolvedCloneHat && getCosmeticSlot(resolvedCloneHat) !== 'hat') {
      resolvedCloneHat = null;
    }
    const cloneHatTemplate = resolvedCloneHat ? buildCosmeticRig(resolvedCloneHat) : null;

    const cLegGeo = new THREE.BoxGeometry(0.32, 0.58, 0.34);
    const cShoeGeo = new THREE.BoxGeometry(0.34, 0.18, 0.4);
    const cTorsoGeo = new THREE.BoxGeometry(0.76, 0.82, 0.42);
    const cArmGeo = new THREE.BoxGeometry(0.28, 0.62, 0.28);
    const cHeadGeo = new THREE.BoxGeometry(0.62, 0.62, 0.62);

    const clones: ArticulatedClone[] = [];
    for (let i = 0; i < MAX_VISIBLE_CLONES; i++) {
      const root = new THREE.Group();
      root.scale.setScalar(0.66); // crisp mini-clone scale in tight squad formation
      root.visible = i < INITIAL_SQUAD;

      const makeCloneLeg = (lx: number): THREE.Group => {
        const pivot = new THREE.Group();
        pivot.position.set(lx, 0.78, 0);
        const leg = new THREE.Mesh(cLegGeo, clonePantsMat);
        leg.position.y = -0.29;
        const shoe = new THREE.Mesh(cShoeGeo, cloneShoeMat);
        shoe.position.set(0, -0.66, 0.03);
        pivot.add(leg, shoe);
        return pivot;
      };
      const leftLeg = makeCloneLeg(-0.18);
      const rightLeg = makeCloneLeg(0.18);

      const torso = new THREE.Mesh(cTorsoGeo, cloneTorsoMats);
      torso.position.y = 1.2;

      const makeCloneArm = (ax: number): THREE.Group => {
        const pivot = new THREE.Group();
        pivot.position.set(ax, 1.52, 0);
        const arm = new THREE.Mesh(cArmGeo, cloneSleeveMat);
        arm.position.y = -0.31;
        pivot.add(arm);
        return pivot;
      };
      const leftArm = makeCloneArm(-0.54);
      const rightArm = makeCloneArm(0.54);

      const head = new THREE.Mesh(cHeadGeo, cloneHeadMats);
      head.position.y = 1.94;
      root.add(leftLeg, rightLeg, torso, leftArm, rightArm, head);

      if (cloneHatTemplate) {
        const hatClone = cloneHatTemplate.group.clone();
        hatClone.position.set(0, 2.25, 0);
        root.add(hatClone);
      }

      scene.add(root);
      clones.push({
        root,
        leftArm,
        rightArm,
        leftLeg,
        rightLeg,
        popScale: i < INITIAL_SQUAD ? 1 : 0,
        wasVisible: i < INITIAL_SQUAD,
      });
    }

    // Floating 3D Counter Sprite above the Squad ("Tropa: 5")
    const squadBadgeMat = new THREE.SpriteMaterial({
      map: createSquadCounterTexture(INITIAL_SQUAD),
      transparent: true,
      depthTest: false,
    });
    const squadBadgeSprite = new THREE.Sprite(squadBadgeMat);
    squadBadgeSprite.scale.set(2.9, 1.0, 1);
    squadBadgeSprite.renderOrder = 20;
    scene.add(squadBadgeSprite);

    let lastBadgeCount = INITIAL_SQUAD;
    const syncSquadBadge = (count: number) => {
      if (count === lastBadgeCount) return;
      lastBadgeCount = count;
      if (squadBadgeMat.map) squadBadgeMat.map.dispose();
      squadBadgeMat.map = createSquadCounterTexture(count);
      squadBadgeMat.needsUpdate = true;
    };

    // =========================================================================
    // GAME RUNTIME STATE
    // =========================================================================
    let playerX = -2.7;
    let playerY = 0;
    let playerVy = 0;
    let playerZ = 6;
    let currentSquad = INITIAL_SQUAD;
    let passedCount = 0;
    let optimalCount = 0;
    let streak = 0;
    let wallsBroken = 0;
    let bossHp = bossMaxHp;
    let currentPhase: 'run' | 'boss' | 'finished' = 'run';
    let bossClashTimer = 0;
    let lastGateTimeMs = performance.now();
    let sessionXp = 0;
    let sessionCoins = 0;

    const rewardMult =
      difficulty === 'gold' ? 1.5 : difficulty === 'silver' ? 1.25 : 1.0;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        targetLaneRef.current = -1;
      } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        targetLaneRef.current = 1;
      } else if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
        e.preventDefault();
        jumpRequestRef.current = true;
      }
    };
    window.addEventListener('keydown', onKeyDown, { passive: false });

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = Math.max(1, container.clientHeight || window.innerHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    const finishRun = (bossDefeated: boolean) => {
      if (currentPhase === 'finished') return;
      currentPhase = 'finished';
      setPhase('finished');

      const squadBonusXp = Math.min(180, Math.round(currentSquad * 0.9 * rewardMult));
      const bossBonusXp = bossDefeated ? Math.round(110 * rewardMult) : wallsBroken * 20;
      const bossBonusCoins = bossDefeated ? Math.round(65 * rewardMult) : wallsBroken * 12 + 10;

      const finalXpGain = squadBonusXp + bossBonusXp;
      const finalCoinsGain = bossBonusCoins;
      sessionXp += finalXpGain;
      sessionCoins += finalCoinsGain;

      if (bossDefeated) {
        soundEngine.playFinishFanfare();
        particles.emitBurst(0, 4.5, bossZ, 55, 0xfacc15, 11.5, 0.35, 0.95);
        bossGroup.visible = false;
      } else {
        soundEngine.playCheckpoint();
      }

      progressCbRef.current({
        xpGain: finalXpGain,
        coinsGain: finalCoinsGain,
        answeredDelta: 0,
        correctDelta: 0,
        streak,
      });

      setSummary({
        xp: sessionXp,
        coins: sessionCoins,
        finalSquad: currentSquad,
        optimal: optimalCount,
        wallsBroken,
        bossDefeated,
      });
    };

    let rafId = 0;
    let lastTime = performance.now();
    let elapsed = 0;

    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      elapsed += dt;

      if (currentPhase === 'run') {
        const runSpeed = 12.6;
        playerZ -= runSpeed * dt;

        const desiredX = targetLaneRef.current * 2.7;
        playerX += (desiredX - playerX) * Math.min(1, dt * 13);

        // Jump physics (Space / Pular button or Jump Ramp)
        if (jumpRequestRef.current && playerY <= 0.05) {
          playerVy = 11.8;
          soundEngine.playJump();
        }
        jumpRequestRef.current = false;
        playerVy -= 28 * dt;
        playerY = Math.max(0, playerY + playerVy * dt);
        if (playerY === 0 && playerVy < 0) playerVy = 0;

        // Jump Ramps
        for (const ramp of jumpRamps) {
          if (ramp.triggered) continue;
          if (Math.abs(playerZ - ramp.z) < 1.9 && Math.abs(playerX - ramp.x) < 2.1 && playerY < 0.6) {
            ramp.triggered = true;
            playerVy = 14.5;
            soundEngine.playJumpPad();
            particles.emitBurst(ramp.x, 0.6, ramp.z, 18, 0x38bdf8, 7.0, 0.25, 0.55);
          }
        }

        // Golden Coins along the track (+2 BloxCoins each)
        for (const coin of coins) {
          if (coin.collected) continue;
          coin.mesh.rotation.y = elapsed * 3.4;
          if (Math.abs(playerZ - coin.z) < 1.5 && Math.abs(playerX - coin.x) < 1.65) {
            coin.collected = true;
            coin.mesh.visible = false;
            sessionCoins += 2;
            soundEngine.playCoin();
            particles.emitBurst(coin.x, 1.2, coin.z, 12, 0xfacc15, 5.5, 0.2, 0.45);
            progressCbRef.current({
              xpGain: 2,
              coinsGain: 2,
              answeredDelta: 0,
              correctDelta: 0,
              streak,
            });
          }
        }

        // Spinning Hammers
        for (const h of hammers) {
          const angle = elapsed * h.speed + h.phase;
          h.pivot.rotation.y = angle;
          if (h.cooldown > 0) h.cooldown -= dt;
          if (h.cooldown <= 0 && Math.abs(playerZ - h.z) < 1.25 && playerY < 1.55) {
            const tipX = Math.cos(-angle) * 2.8;
            if ((tipX < -0.4 && playerX < 0) || (tipX > 0.4 && playerX >= 0)) {
              h.cooldown = 1.2;
              const lost = Math.min(currentSquad - 1, 3);
              if (lost > 0) {
                currentSquad = Math.max(1, currentSquad - lost);
                setSquadCount(currentSquad);
              }
              soundEngine.playPropBump(1.1);
              particles.emitBurst(playerX, 1.1, playerZ, 18, 0xef4444, 6.5, 0.24, 0.5);
              setFeedback({ text: `💥 Martelo Giratório! −${Math.max(1, lost)} clones!`, good: false });
            }
          }
        }

        // Sliding Barriers
        for (const sb of barriers) {
          sb.currentX = Math.sin(elapsed * sb.speed + sb.phase) * 3.1;
          sb.mesh.position.x = sb.currentX;
          if (sb.cooldown > 0) sb.cooldown -= dt;
          if (
            sb.cooldown <= 0 &&
            Math.abs(playerZ - sb.z) < 1.15 &&
            Math.abs(playerX - sb.currentX) < 2.25 &&
            playerY < 1.45
          ) {
            sb.cooldown = 1.2;
            const lost = Math.min(currentSquad - 1, 3);
            if (lost > 0) {
              currentSquad = Math.max(1, currentSquad - lost);
              setSquadCount(currentSquad);
            }
            soundEngine.playPropBump(1.0);
            particles.emitBurst(playerX, 1.1, playerZ, 16, 0xef4444, 6.0, 0.24, 0.5);
            setFeedback({ text: `🚧 Barreira Deslizante! −${Math.max(1, lost)} clones!`, good: false });
          }
        }

        // Red Hazard Zones (-2 or -3 clones when grounded)
        for (const hz of hazards) {
          if (hz.triggered) continue;
          if (Math.abs(playerZ - hz.z) < 1.65 && Math.abs(playerX - hz.x) < 2.15 && playerY < 0.45) {
            hz.triggered = true;
            const lost = Math.min(currentSquad - 1, hz.loss);
            if (lost > 0) {
              currentSquad = Math.max(1, currentSquad - lost);
              setSquadCount(currentSquad);
            }
            soundEngine.playWrong();
            particles.emitBurst(hz.x, 0.5, hz.z, 18, 0xf43f5e, 6.0, 0.25, 0.55);
            setFeedback({ text: `🔥 Zona Vermelha! −${hz.loss} clones! (Desvie ou pule!)`, good: false });
          }
        }

        // Check Dual Gate Crossing
        for (const g of gates) {
          if (g.triggered) continue;
          if (playerZ <= g.z + 0.5) {
            g.triggered = true;
            passedCount += 1;
            setGatesPassed(passedCount);

            const choseLeft = playerX < 0;
            const leftVal = g.left.apply(currentSquad);
            const rightVal = g.right.apply(currentSquad);
            const chosenVal = choseLeft ? leftVal : rightVal;
            const otherVal = choseLeft ? rightVal : leftVal;
            const isOptimal = chosenVal >= otherVal;

            const prevSquad = currentSquad;
            currentSquad = Math.max(1, chosenVal);
            setSquadCount(currentSquad);

            const responseMs = Math.max(300, Math.round(performance.now() - lastGateTimeMs));
            lastGateTimeMs = performance.now();

            const hitMesh = choseLeft ? g.leftMesh : g.rightMesh;
            hitMesh.visible = false;

            void logQuestionAttempt({
              studentId: studentRef.current.id,
              school: studentRef.current.school,
              grade: studentRef.current.grade,
              worldId,
              gameMode: 'math_runner',
              bnccTopic: g.bnccTopic,
              isCorrect: isOptimal,
              responseTimeMs: responseMs,
            });

            if (isOptimal) {
              optimalCount += 1;
              streak += 1;
              setOptimalHits(optimalCount);
              const xpGain = Math.round(22 * rewardMult);
              const coinsGain = Math.round(11 * rewardMult);
              sessionXp += xpGain;
              sessionCoins += coinsGain;
              soundEngine.playCorrect();
              particles.emitBurst(playerX, 1.5, playerZ, 28, 0xfacc15, 7.6, 0.28, 0.65);
              particles.emitBurst(playerX, 1.4, playerZ, 20, 0x38bdf8, 6.8, 0.25, 0.55);
              setFeedback({
                text: `⚡ Melhor portão! Clones: ${prevSquad} → ${currentSquad}`,
                good: true,
              });
              progressCbRef.current({
                xpGain,
                coinsGain,
                answeredDelta: 1,
                correctDelta: 1,
                streak,
              });
            } else {
              streak = 0;
              soundEngine.playWrong();
              particles.emitBurst(playerX, 1.4, playerZ, 16, 0xf43f5e, 5.5, 0.22, 0.5);
              setFeedback({
                text: `⚠️ O outro portão dava ${otherVal}! Clones: ${currentSquad}`,
                good: false,
              });
              progressCbRef.current({
                xpGain: 6,
                coinsGain: 3,
                answeredDelta: 1,
                correctDelta: 0,
                streak: 0,
              });
              sessionXp += 6;
              sessionCoins += 3;
            }
          }
        }

        // Enter Final Boss Arena after Gate 8
        if (playerZ <= bossStartZ + 8) {
          currentPhase = 'boss';
          playerY = 0;
          playerVy = 0;
          setPhase('boss');
          setFeedback({
            text: '🤖 ARENA FINAL! Esmague os muros e derrote o Golem Numérico!',
            good: true,
          });
        }
      } else if (currentPhase === 'boss') {
        playerX += (0 - playerX) * Math.min(1, dt * 8);
        playerY = Math.max(0, playerY - 12 * dt);
        const chargeSpeed = 14.2;
        if (playerZ > bossZ + 5.5) {
          playerZ -= chargeSpeed * dt;
        } else {
          bossClashTimer += dt;
          if (bossClashTimer >= 0.08) {
            bossClashTimer = 0;
            const dmg = Math.max(4, Math.ceil(currentSquad * 0.16));
            bossHp = Math.max(0, bossHp - dmg);
            currentSquad = Math.max(0, currentSquad - Math.max(2, Math.ceil(dmg * 0.55)));
            setSquadCount(currentSquad);
            setBossHpUi({ current: bossHp, max: bossMaxHp });
            particles.emitBurst(0, 3.6, bossZ + 1.8, 12, 0xfacc15, 7.5, 0.25, 0.45);
            soundEngine.playClick();

            if (bossHp <= 0) {
              finishRun(true);
            } else if (currentSquad <= 0) {
              finishRun(false);
            }
          }
        }

        for (const wall of bossWalls) {
          if (wall.broken) continue;
          if (playerZ <= wall.z + 1.2) {
            wall.broken = true;
            if (currentSquad >= wall.cost) {
              wallsBroken += 1;
              currentSquad = Math.max(1, currentSquad - Math.round(wall.cost * 0.42));
              setSquadCount(currentSquad);
              wall.mesh.visible = false;
              soundEngine.playMeteorExplosion();
              particles.emitBurst(0, 2.2, wall.z, 34, 0xf59e0b, 9.5, 0.32, 0.7);
            } else {
              particles.emitBurst(0, 2.2, wall.z, 24, 0xef4444, 7.0, 0.28, 0.6);
              finishRun(false);
            }
          }
        }
      }

      // Animate Tropical River, Voadeira Boats, Clouds & Golem
      riverPbr.map.offset.y = (elapsed * 0.055) % 1;
      riverPbr.bumpMap.offset.y = (elapsed * 0.055) % 1;
      for (const rb of runnerBoats) {
        rb.group.position.y = -0.16 + Math.sin(elapsed * 2.4 + rb.phase) * 0.14;
        rb.group.position.z -= rb.speed * dt;
        if (rb.group.position.z < -290) rb.group.position.z = 20;
      }
      for (const cl of clouds) {
        cl.group.position.x = cl.baseX + Math.sin(elapsed * 0.2 + cl.phase) * 3.5;
      }
      if (bossGroup.visible) {
        golemArmL.rotation.x = Math.sin(elapsed * 4.2) * 0.4;
        golemArmR.rotation.x = -Math.sin(elapsed * 4.2) * 0.4;
        golemCore.rotation.y = elapsed * 2.5;
      }

      // Position player avatar & floating 3D squad badge
      avatar.root.position.set(playerX, playerY, playerZ);
      avatar.root.rotation.y = Math.PI;
      syncSquadBadge(currentSquad);
      squadBadgeSprite.position.set(playerX, playerY + 3.05 + Math.sin(elapsed * 5) * 0.1, playerZ + 0.8);
      animateAvatarRig(
        avatar,
        currentPhase !== 'finished' ? 10.5 : 0,
        playerY <= 0.08,
        elapsed,
        dt
      );

      // Update 60 Articulated Identical Player Clones in tight fluid formation (60 FPS)
      const visibleClones = Math.min(MAX_VISIBLE_CLONES, Math.max(0, currentSquad));
      const isRunning = currentPhase !== 'finished';
      for (let i = 0; i < MAX_VISIBLE_CLONES; i++) {
        const cl = clones[i];
        const shouldShow = i < visibleClones;
        if (!shouldShow) {
          cl.root.visible = false;
          cl.wasVisible = false;
          cl.popScale = 0;
          continue;
        }
        if (!cl.wasVisible) {
          cl.wasVisible = true;
          cl.root.visible = true;
          cl.popScale = 0.25;
        }
        cl.popScale = Math.min(1, cl.popScale + dt * 5.2);

        const ringIdx = i + 1;
        const angle = ringIdx * 2.39996;
        const radius = Math.min(2.45, 0.56 * Math.sqrt(ringIdx));
        const cx = playerX + Math.cos(angle) * radius;
        const cz = playerZ + 1.55 + Math.abs(Math.sin(angle)) * radius * 1.45 + Math.floor(i / 14) * 0.45;
        const stride = elapsed * 13.5 + i * 0.55;
        const bounce = isRunning ? Math.abs(Math.sin(stride)) * 0.16 : 0;
        const cloneAirY = Math.max(0, playerY * 0.85);

        cl.root.position.set(cx, cloneAirY + bounce, cz);
        cl.root.rotation.set(0, Math.PI, 0);
        cl.root.scale.setScalar(0.66 * cl.popScale);

        const swing = isRunning ? Math.sin(stride) * 0.78 : 0;
        cl.leftArm.rotation.x = swing;
        cl.rightArm.rotation.x = -swing;
        cl.leftLeg.rotation.x = -swing * 0.95;
        cl.rightLeg.rotation.x = swing * 0.95;
      }

      particles.update(dt);
      envRig.updateShadowTarget(playerX, 0, playerZ);
      skyDome.position.set(playerX, 0, playerZ);

      // Smooth dynamic runner camera looking ahead down the tropical boardwalk
      const camTargetX = playerX * 0.45;
      const camTargetY = 6.6 + Math.min(2.0, visibleClones * 0.025) + playerY * 0.35;
      const camTargetZ = playerZ + 11.4;
      camera.position.x += (camTargetX - camera.position.x) * Math.min(1, dt * 8);
      camera.position.y += (camTargetY - camera.position.y) * Math.min(1, dt * 6);
      camera.position.z = camTargetZ;
      camera.lookAt(playerX * 0.3, 1.85 + playerY * 0.2, playerZ - 15);

      renderer.render(scene, camera);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onResize);
      soundEngine.stopBgm();
      skyTex.dispose();
      disposeSceneResources(scene, renderer, envRig.envTexture);
    };
  }, [worldId, difficulty, restartTick]);

  const handleViewportTap = (clientX: number) => {
    if (phase !== 'run') return;
    const mid = window.innerWidth / 2;
    targetLaneRef.current = clientX < mid ? -1 : 1;
  };

  return (
    <div
      className="fixed inset-0 h-[100dvh] w-screen overflow-hidden bg-slate-950 select-none"
      onPointerDown={(e) => {
        if ((e.target as HTMLElement).closest('button')) return;
        handleViewportTap(e.clientX);
      }}
    >
      {/* 3D WebGL Canvas */}
      <div ref={mountRef} className="h-full w-full" />

      {/* Top HUD */}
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

          {/* Squad Counter Pill */}
          <div className="flex items-center gap-2.5 rounded-2xl border border-sky-400/50 bg-slate-950/85 px-4 py-1.5 shadow-xl backdrop-blur-md">
            <span className="inline-flex items-center gap-1.5 font-display text-base sm:text-lg font-black text-sky-300">
              <Users className="h-4 w-4 text-amber-300" />
              Tropa: {squadCount}
            </span>
            <span className="h-4 w-px bg-white/15" />
            <span className="text-xs font-extrabold text-slate-200">
              Portão {Math.min(TOTAL_GATES, gatesPassed)}/{TOTAL_GATES}
            </span>
          </div>

          <button
            type="button"
            onClick={onToggleMute}
            className="pointer-events-auto flex h-[38px] w-[38px] items-center justify-center rounded-xl border border-white/20 bg-slate-950/80 text-white shadow-lg backdrop-blur-md hover:bg-slate-800"
            aria-label={muted ? 'Ativar som' : 'Silenciar som'}
          >
            {muted ? (
              <VolumeX className="h-4 w-4 text-rose-400" />
            ) : (
              <Volume2 className="h-4 w-4 text-emerald-400" />
            )}
          </button>
        </div>

        {/* Boss HP Bar during Arena Final */}
        {phase === 'boss' && (
          <div className="mx-auto w-full max-w-md rounded-2xl border border-purple-400/50 bg-slate-950/85 px-4 py-2 text-center shadow-2xl backdrop-blur-md">
            <div className="flex items-center justify-between text-xs font-black text-purple-200">
              <span className="inline-flex items-center gap-1">
                <Shield className="h-3.5 w-3.5 text-amber-300" />
                Golem Numérico
              </span>
              <span>
                {bossHpUi.current} / {bossHpUi.max} HP
              </span>
            </div>
            <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                style={{
                  width: `${Math.max(0, (bossHpUi.current / Math.max(1, bossHpUi.max)) * 100)}%`,
                }}
                className="h-full bg-gradient-to-r from-purple-500 via-pink-500 to-amber-400 transition-all duration-100"
              />
            </div>
          </div>
        )}

        {/* Gate Choice Feedback */}
        {feedback && phase !== 'finished' && (
          <div
            className={`mx-auto max-w-md rounded-xl border px-3.5 py-1.5 text-center text-xs sm:text-sm font-black shadow-xl backdrop-blur-md ${
              feedback.good
                ? 'border-sky-400/50 bg-slate-950/85 text-sky-200'
                : 'border-rose-400/50 bg-rose-950/85 text-rose-200'
            }`}
          >
            {feedback.text}
          </div>
        )}
      </div>

      {/* Safe-Zone Lane Steering + Jump Controls (bottom >= 116px + env(safe-area-inset-bottom)) */}
      {phase === 'run' && (
        <div
          style={{ bottom: 'calc(116px + env(safe-area-inset-bottom))' }}
          className="pointer-events-none fixed inset-x-0 z-50 flex items-center justify-between gap-2 px-4 sm:px-10"
        >
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              targetLaneRef.current = -1;
            }}
            className="pointer-events-auto flex h-16 w-28 sm:w-32 items-center justify-center gap-1 rounded-2xl border-2 border-sky-300/70 bg-slate-950/75 font-display text-sm font-black text-sky-200 shadow-2xl backdrop-blur-md active:scale-95 active:bg-sky-500 active:text-slate-950"
          >
            <ChevronLeft className="h-6 w-6 stroke-[3]" />
            <span>ESQUERDA</span>
          </button>

          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              jumpRequestRef.current = true;
            }}
            className="pointer-events-auto flex h-14 px-5 items-center justify-center rounded-2xl border-2 border-emerald-300/75 bg-emerald-600/85 font-display text-xs sm:text-sm font-black text-white shadow-2xl backdrop-blur-md active:scale-95 active:bg-emerald-400 active:text-slate-950"
          >
            ⬆️ PULAR
          </button>

          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              targetLaneRef.current = 1;
            }}
            className="pointer-events-auto flex h-16 w-28 sm:w-32 items-center justify-center gap-1 rounded-2xl border-2 border-amber-300/70 bg-slate-950/75 font-display text-sm font-black text-amber-200 shadow-2xl backdrop-blur-md active:scale-95 active:bg-amber-400 active:text-slate-950"
          >
            <span>DIREITA</span>
            <ChevronRight className="h-6 w-6 stroke-[3]" />
          </button>
        </div>
      )}

      {/* Summary Modal */}
      {phase === 'finished' && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-md">
          <div className="w-full max-w-md rounded-3xl border border-amber-400/40 bg-slate-900 p-6 text-center shadow-2xl space-y-4">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-500/20 text-4xl ring-2 ring-amber-400/40">
              {summary.bossDefeated ? '🏆' : '🤖'}
            </div>
            <div>
              <h2 className="font-display text-2xl font-black text-white">
                {summary.bossDefeated
                  ? 'Golem Numérico Derrotado!'
                  : 'Corrida Multiplicadora Concluída!'}
              </h2>
              <p className="mt-1 text-sm text-slate-300">
                Você escolheu o melhor portão{' '}
                <strong className="text-sky-300">
                  {summary.optimal}/{TOTAL_GATES} vezes
                </strong>{' '}
                e rompeu <strong className="text-amber-300">{summary.wallsBroken}/3 muros</strong>!
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-2xl border border-white/10 bg-slate-950/70 p-2.5">
                <Zap className="mx-auto h-4 w-4 text-sky-400" />
                <p className="mt-1 font-display text-lg font-black text-white">
                  +{summary.xp}
                </p>
                <p className="text-[10px] font-bold text-slate-400">XP Ganho</p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-slate-950/70 p-2.5">
                <Coins className="mx-auto h-4 w-4 text-amber-400" />
                <p className="mt-1 font-display text-lg font-black text-amber-300">
                  +{summary.coins}
                </p>
                <p className="text-[10px] font-bold text-slate-400">BloxCoins</p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-slate-950/70 p-2.5">
                <Users className="mx-auto h-4 w-4 text-emerald-400" />
                <p className="mt-1 font-display text-lg font-black text-emerald-300">
                  {summary.optimal}/{TOTAL_GATES}
                </p>
                <p className="text-[10px] font-bold text-slate-400">Portões Ótimos</p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  setSquadCount(INITIAL_SQUAD);
                  setGatesPassed(0);
                  setOptimalHits(0);
                  setPhase('run');
                  setFeedback(null);
                  setRestartTick((t) => t + 1);
                }}
                className="flex min-h-[46px] items-center justify-center gap-1.5 rounded-2xl bg-amber-400 px-4 py-2.5 text-sm font-black text-slate-950 hover:bg-amber-300"
              >
                <RotateCcw className="h-4 w-4" />
                Correr de Novo
              </button>
              <button
                type="button"
                onClick={onExit}
                className="flex min-h-[46px] items-center justify-center gap-1.5 rounded-2xl border border-white/15 bg-slate-800 px-4 py-2.5 text-sm font-black text-white hover:bg-slate-700"
              >
                <Trophy className="h-4 w-4 text-amber-400" />
                Voltar à Praça
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
