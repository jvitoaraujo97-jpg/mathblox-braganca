import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  ArrowLeft,
  Coins,
  Flame,
  Heart,
  RotateCcw,
  Trophy,
  Volume2,
  VolumeX,
  Waves,
  Zap,
} from 'lucide-react';
import type { StudentProfile, TowerDifficulty } from '../types/game';
import { createAvatarRig, animateAvatarRig } from '../game/avatarBuilder';
import { soundEngine } from '../audio/soundEngine';
import { MobileControls, type MobileInputState } from '../components/MobileControls';
import {
  createPbrRenderer,
  disposeSceneResources,
  getGraphicsQuality,
  ParticlePool,
  setupTropicalEnvironment,
} from './graphicsEngine';
import { logQuestionAttempt } from '../services/researchTelemetry';
import { isXpBoostActive } from '../data/dailyWheel';

interface RisingTideGameProps {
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

interface TidePlatformLabel {
  text: string;
  isCorrect: boolean;
}

interface TideWaveChallenge {
  prompt: string;
  bnccTopic: string;
  explanation: string;
  items: TidePlatformLabel[]; // exactly 12 entries (3-4 correct, 8-9 distractors)
}

interface TidePlatformRuntime {
  index: number;
  x: number;
  z: number;
  baseY: number;
  currentY: number;
  w: number;
  d: number;
  group: THREE.Group;
  deckMat: THREE.MeshStandardMaterial;
  sprite: THREE.Sprite;
  spriteMat: THREE.SpriteMaterial;
  isCorrect: boolean;
  label: string;
  sinking: boolean;
}

const TOTAL_WAVES = 6;
const WAVE_SECONDS = 7.0;
const SURGE_SECONDS = 2.6;
const MAX_LIVES = 3;

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function generateTideWave(worldId: number, waveIdx: number): TideWaveChallenge {
  const grade = Math.max(1, Math.min(9, worldId === 10 ? 3 : worldId));
  const variant = (waveIdx + Math.floor(Math.random() * 3)) % 3;

  // Grade 1-3: Addition, subtraction, simple doubles & multiples of 2/5/10
  if (grade <= 3) {
    if (variant === 0) {
      const target = grade === 1 ? 8 + waveIdx * 2 : 12 + waveIdx * 3;
      const corrects: string[] = [];
      const used = new Set<string>();
      while (corrects.length < 4) {
        const a = 2 + Math.floor(Math.random() * Math.max(3, target - 3));
        const b = target - a;
        const expr = `${a} + ${b}`;
        if (!used.has(expr)) {
          used.add(expr);
          corrects.push(expr);
        }
      }
      const distractors: string[] = [];
      while (distractors.length < 8) {
        const a = 2 + Math.floor(Math.random() * (target + 3));
        const b = 1 + Math.floor(Math.random() * 9);
        if (a + b === target) continue;
        const expr = `${a} + ${b}`;
        if (!used.has(expr)) {
          used.add(expr);
          distractors.push(expr);
        }
      }
      return {
        prompt: `Suba nas plataformas com resultado ${target}!`,
        bnccTopic: 'Operações',
        explanation: `As somas corretas davam exatamente ${target}.`,
        items: shuffle([
          ...corrects.map((text) => ({ text, isCorrect: true })),
          ...distractors.map((text) => ({ text, isCorrect: false })),
        ]),
      };
    }

    if (variant === 1) {
      const wantEven = waveIdx % 2 === 0;
      const pool = shuffle(Array.from({ length: 30 }, (_, i) => i + 2));
      const corrects = pool.filter((n) => (wantEven ? n % 2 === 0 : n % 2 === 1)).slice(0, 4);
      const distractors = pool.filter((n) => (wantEven ? n % 2 === 1 : n % 2 === 0)).slice(0, 8);
      return {
        prompt: wantEven
          ? 'Pule apenas nos NÚMEROS PARES!'
          : 'Pule apenas nos NÚMEROS ÍMPARES!',
        bnccTopic: 'Operações',
        explanation: wantEven
          ? 'Números pares terminam em 0, 2, 4, 6 ou 8.'
          : 'Números ímpares terminam em 1, 3, 5, 7 ou 9.',
        items: shuffle([
          ...corrects.map((n) => ({ text: String(n), isCorrect: true })),
          ...distractors.map((n) => ({ text: String(n), isCorrect: false })),
        ]),
      };
    }

    const base = grade === 1 ? 2 : grade === 2 ? 5 : 4;
    const corrects = shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9]).slice(0, 4).map((k) => k * base);
    const corrSet = new Set(corrects);
    const distractors: number[] = [];
    let guard = 0;
    while (distractors.length < 8 && guard < 120) {
      guard++;
      const n = 2 + Math.floor(Math.random() * (base * 9 + 4));
      if (n % base !== 0 && !corrSet.has(n) && !distractors.includes(n)) {
        distractors.push(n);
      }
    }
    return {
      prompt: `Pule apenas nos MÚLTIPLOS de ${base}!`,
      bnccTopic: 'Operações',
      explanation: `Os múltiplos de ${base} aparecem na tabuada do ${base}.`,
      items: shuffle([
        ...corrects.map((n) => ({ text: String(n), isCorrect: true })),
        ...distractors.map((n) => ({ text: String(n), isCorrect: false })),
      ]),
    };
  }

  // Grade 4-6: Multiples, exact multiplication targets, fractions/decimals
  if (grade <= 6) {
    if (variant === 0) {
      const targets = [24, 36, 18, 30, 40, 48];
      const target = targets[waveIdx % targets.length];
      const factorPairs: [number, number][] = [];
      for (let a = 2; a <= 12; a++) {
        if (target % a === 0 && target / a <= 12) {
          factorPairs.push([a, target / a]);
        }
      }
      const corrects = shuffle(factorPairs)
        .slice(0, 3)
        .map(([a, b]) => `${a} × ${b}`);
      corrects.push(`${target - 7} + 7`);
      const used = new Set(corrects);
      const distractors: string[] = [];
      while (distractors.length < 8) {
        const a = 2 + Math.floor(Math.random() * 9);
        const b = 2 + Math.floor(Math.random() * 9);
        if (a * b === target) continue;
        const expr = `${a} × ${b}`;
        if (!used.has(expr)) {
          used.add(expr);
          distractors.push(expr);
        }
      }
      return {
        prompt: `Suba nas plataformas com resultado ${target}!`,
        bnccTopic: 'Operações',
        explanation: `Todas as expressões seguras tinham resultado ${target}.`,
        items: shuffle([
          ...corrects.map((text) => ({ text, isCorrect: true })),
          ...distractors.map((text) => ({ text, isCorrect: false })),
        ]),
      };
    }

    if (variant === 1) {
      const m = [6, 7, 8, 9][waveIdx % 4];
      const corrects = shuffle([2, 3, 4, 5, 6, 7, 8, 9]).slice(0, 4).map((k) => k * m);
      const distractors: number[] = [];
      while (distractors.length < 8) {
        const n = m + 1 + Math.floor(Math.random() * (m * 9));
        if (n % m !== 0 && !distractors.includes(n)) {
          distractors.push(n);
        }
      }
      return {
        prompt: `Pule apenas nos MÚLTIPLOS de ${m}!`,
        bnccTopic: 'Operações',
        explanation: `Múltiplos de ${m} são divisíveis exatamente por ${m}.`,
        items: shuffle([
          ...corrects.map((n) => ({ text: String(n), isCorrect: true })),
          ...distractors.map((n) => ({ text: String(n), isCorrect: false })),
        ]),
      };
    }

    // Fractions equivalent to 0,5 or 0,25
    const halfMode = waveIdx % 2 === 0;
    const corrects = halfMode
      ? ['1/2', '2/4', '5/10', '50%']
      : ['1/4', '2/8', '25%', '0,25'];
    const distractors = halfMode
      ? ['1/3', '2/5', '3/4', '0,25', '2/3', '4/10', '75%', '1/4']
      : ['1/2', '3/4', '0,5', '40%', '2/5', '1/5', '3/8', '50%'];
    return {
      prompt: halfMode
        ? 'Qual expressão equivale a 0,5?'
        : 'Qual expressão equivale a 1/4 (0,25)?',
      bnccTopic: 'Frações/Decimais',
      explanation: halfMode
        ? '0,5 equivale a metade: 1/2, 2/4, 5/10 e 50%.'
        : '1/4 equivale a um quarto: 2/8, 25% e 0,25.',
      items: shuffle([
        ...corrects.map((text) => ({ text, isCorrect: true })),
        ...distractors.map((text) => ({ text, isCorrect: false })),
      ]),
    };
  }

  // Grade 7-9: Powers, integer operations, linear equations & percentages
  if (variant === 0) {
    const xVal = [3, 4, 5, 6][waveIdx % 4];
    const corrects = [
      `2x = ${2 * xVal}`,
      `x + 5 = ${xVal + 5}`,
      `3x - 1 = ${3 * xVal - 1}`,
      `x × 4 = ${4 * xVal}`,
    ];
    const distractors = [
      `2x = ${2 * (xVal + 1)}`,
      `x + 5 = ${xVal + 8}`,
      `3x = ${3 * (xVal - 1)}`,
      `x - 2 = ${xVal + 1}`,
      `4x = ${4 * (xVal + 2)}`,
      `2x + 1 = ${2 * xVal + 5}`,
      `5x = ${5 * (xVal - 1)}`,
      `x + 3 = ${xVal + 6}`,
    ];
    return {
      prompt: `Suba nas equações onde x = ${xVal}!`,
      bnccTopic: 'Álgebra/Equações',
      explanation: `Substituindo x = ${xVal}, apenas essas equações ficam verdadeiras.`,
      items: shuffle([
        ...corrects.map((text) => ({ text, isCorrect: true })),
        ...distractors.map((text) => ({ text, isCorrect: false })),
      ]),
    };
  }

  if (variant === 1) {
    const sets = [
      { target: 16, corrects: ['4²', '2⁴', '8 × 2', '30 - 14'], distractors: ['3²', '5²', '2³', '4 × 3', '20 - 6', '6 × 3', '3³', '√16'] },
      { target: 25, corrects: ['5²', '50 ÷ 2', '100 ÷ 4', '40 - 15'], distractors: ['4²', '6²', '5 × 4', '2⁴', '30 - 8', '10 × 3', '3³', '√25'] },
      { target: 36, corrects: ['6²', '4 × 9', '72 ÷ 2', '50 - 14'], distractors: ['5²', '7²', '6 × 5', '2⁵', '40 - 8', '3 × 11', '4³', '√36'] },
      { target: 64, corrects: ['8²', '2⁶', '4 × 16', '100 - 36'], distractors: ['7²', '9²', '2⁵', '8 × 7', '70 - 12', '6 × 9', '4²', '√64'] },
    ];
    const chosen = sets[waveIdx % sets.length];
    return {
      prompt: `Encontre as plataformas iguais a ${chosen.target}!`,
      bnccTopic: 'Operações',
      explanation: `Todas as plataformas seguras equivaliam exatamente a ${chosen.target}!`,
      items: shuffle([
        ...chosen.corrects.map((text) => ({ text, isCorrect: true })),
        ...chosen.distractors.map((text) => ({ text, isCorrect: false })),
      ]),
    };
  }

  const corrects = ['50% de 40', '25% de 80', '10% de 200', '20% de 100'];
  const distractors = [
    '50% de 30',
    '25% de 40',
    '10% de 100',
    '20% de 50',
    '50% de 60',
    '10% de 300',
    '25% de 100',
    '20% de 150',
  ];
  return {
    prompt: 'Qual porcentagem resulta em 20?',
    bnccTopic: 'Frações/Decimais',
    explanation: '50% de 40, 25% de 80, 10% de 200 e 20% de 100 valem todos 20.',
    items: shuffle([
      ...corrects.map((text) => ({ text, isCorrect: true })),
      ...distractors.map((text) => ({ text, isCorrect: false })),
    ]),
  };
}

function drawPlatformLabelTexture(
  text: string,
  state: 'neutral' | 'correct' | 'wrong'
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 144;
  const ctx = canvas.getContext('2d')!;

  const bg =
    state === 'correct'
      ? '#059669'
      : state === 'wrong'
        ? '#DC2626'
        : '#0F172A';
  const border =
    state === 'correct'
      ? '#6EE7B7'
      : state === 'wrong'
        ? '#FCA5A5'
        : '#38BDF8';

  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.roundRect(10, 14, 364, 116, 26);
  ctx.fill();

  ctx.lineWidth = 8;
  ctx.strokeStyle = border;
  ctx.stroke();

  ctx.fillStyle = '#FFFFFF';
  const fontSize = text.length > 9 ? 36 : text.length > 6 ? 46 : 56;
  ctx.font = `900 ${fontSize}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 192, 74);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function RisingTideGame({
  student,
  worldId,
  difficulty,
  muted,
  onToggleMute,
  onProgressEvent,
  onExit,
}: RisingTideGameProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const mobileInputRef = useRef<MobileInputState>({
    moveX: 0,
    moveY: 0,
    jumpPressed: false,
    cameraYawDelta: 0,
  });

  const [restartTick, setRestartTick] = useState(0);
  const [waveIndex, setWaveIndex] = useState(0);
  const [phase, setPhase] = useState<'run' | 'surge' | 'finished'>('run');
  const [timeLeft, setTimeLeft] = useState(WAVE_SECONDS);
  const [lives, setLives] = useState(MAX_LIVES);
  const [prompt, setPrompt] = useState('Carregando maré de Ajuruteua...');
  const [bannerMsg, setBannerMsg] = useState<{
    text: string;
    tone: 'good' | 'bad' | 'warn';
  } | null>(null);
  const [sessionStats, setSessionStats] = useState({
    xp: 0,
    coins: 0,
    survived: 0,
    streak: 0,
    victory: false,
  });

  const progressCbRef = useRef(onProgressEvent);
  progressCbRef.current = onProgressEvent;
  const studentRef = useRef(student);
  studentRef.current = student;

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    soundEngine.startBgm('tower');
    const quality = getGraphicsQuality();
    const { renderer, preset } = createPbrRenderer(container, quality);

    const scene = new THREE.Scene();
    const envRig = setupTropicalEnvironment(scene, renderer, {
      fogColor: 0xcbeeff,
      fogDensity: 0.0046,
      shadowFrustum: 34,
      quality,
    });

    const camera = new THREE.PerspectiveCamera(
      56,
      (container.clientWidth || window.innerWidth) /
        Math.max(1, container.clientHeight || window.innerHeight),
      0.2,
      280
    );

    const particles = new ParticlePool(140, quality);
    scene.add(particles.mesh);

    // =========================================================================
    // PRAIA DE AJURUTEUA — SAND BEACH, PALMS, BOATS, SAFE START ROCK & OCEAN
    // =========================================================================
    const sandMat = new THREE.MeshStandardMaterial({
      color: 0xfde68a,
      roughness: 0.88,
      metalness: 0.02,
    });
    const wetSandMat = new THREE.MeshStandardMaterial({
      color: 0xd9b36c,
      roughness: 0.72,
      metalness: 0.05,
    });
    const beachFloor = new THREE.Mesh(new THREE.BoxGeometry(46, 1.2, 46), sandMat);
    beachFloor.position.set(0, -0.6, 0);
    beachFloor.receiveShadow = true;
    scene.add(beachFloor);

    // Shoreline outer sand shelf
    const outerSand = new THREE.Mesh(new THREE.BoxGeometry(110, 0.8, 110), wetSandMat);
    outerSand.position.set(0, -1.1, 0);
    scene.add(outerSand);

    // Animated Ocean Tide Plane (rises dynamically during surge!)
    const waterMat = new THREE.MeshStandardMaterial({
      color: 0x0284c7,
      emissive: 0x0369a1,
      emissiveIntensity: 0.25,
      roughness: 0.16,
      metalness: 0.25,
      transparent: true,
      opacity: 0.84,
    });
    const waterMesh = new THREE.Mesh(new THREE.PlaneGeometry(160, 160, 24, 24), waterMat);
    waterMesh.rotation.x = -Math.PI / 2;
    waterMesh.position.y = -0.35;
    scene.add(waterMesh);

    // Foam shoreline trim ring
    const foamMat = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.55,
    });
    const foamRing = new THREE.Mesh(new THREE.RingGeometry(19.5, 22.5, 36), foamMat);
    foamRing.rotation.x = -Math.PI / 2;
    foamRing.position.y = -0.32;
    scene.add(foamRing);

    // Starting Safe Coastal Rock / Sandbar (at z = 14.5, stays above sand until tide rises)
    const rockMat = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      roughness: 0.85,
      metalness: 0.06,
    });
    const startDock = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.8, 0.8, 12), rockMat);
    startDock.position.set(0, 0.4, 14.5);
    startDock.receiveShadow = true;
    startDock.castShadow = true;
    scene.add(startDock);

    // Coastal decorative rocks
    const decoRocks: [number, number, number][] = [
      [-19, 0.8, -14],
      [20, 1.0, -12],
      [-21, 0.7, 9],
      [21, 0.9, 12],
      [-15, 0.6, 19],
      [15, 0.8, 18],
    ];
    for (const [rx, ry, rz] of decoRocks) {
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(ry * 2.1, 0), rockMat);
      rock.position.set(rx, ry * 0.5, rz);
      rock.scale.set(1.2, 0.75, 1.1);
      rock.castShadow = preset.shadows;
      scene.add(rock);
    }

    // Tilted Ajuruteua Coconut Palms around perimeter
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.9 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.7 });
    const palmPositions: [number, number, number][] = [
      [-18.5, -16, 0.16],
      [-12, -19, -0.14],
      [12, -19, 0.12],
      [19, -15, -0.18],
      [-20, 0, 0.15],
      [20, 2, -0.16],
      [-18, 16, 0.14],
      [18, 16, -0.15],
    ];
    const leafGeo = new THREE.ConeGeometry(1.15, 3.6, 5);
    for (const [px, pz, tilt] of palmPositions) {
      const palm = new THREE.Group();
      palm.position.set(px, 0, pz);
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.42, 7.6, 8), trunkMat);
      trunk.position.y = 3.8;
      trunk.rotation.z = tilt;
      trunk.castShadow = preset.shadows;
      palm.add(trunk);

      const crown = new THREE.Group();
      crown.position.set(-Math.sin(tilt) * 3.6, 7.5, 0);
      for (let f = 0; f < 6; f++) {
        const frond = new THREE.Mesh(leafGeo, leafMat);
        const ang = (f / 6) * Math.PI * 2;
        frond.rotation.z = Math.PI * 0.62;
        frond.rotation.y = ang;
        frond.position.set(Math.cos(ang) * 1.4, -0.2, Math.sin(ang) * 1.4);
        crown.add(frond);
      }
      palm.add(crown);
      scene.add(palm);
    }

    // Moored Wooden Boats along Ajuruteua shoreline
    const boatHullMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.45 });
    const boatTrimMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4 });
    const mooredBoats: THREE.Group[] = [];
    const boatSpots: [number, number, number][] = [
      [-24, -4, 0.5],
      [24.5, -7, -0.8],
      [4, -24, 1.55],
    ];
    for (const [bx, bz, rot] of boatSpots) {
      const boat = new THREE.Group();
      boat.position.set(bx, 0.15, bz);
      boat.rotation.y = rot;
      const hull = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.7, 5.0), boatHullMat);
      const trim = new THREE.Mesh(new THREE.BoxGeometry(2.12, 0.2, 5.12), boatTrimMat);
      trim.position.y = 0.28;
      const bow = new THREE.Mesh(new THREE.ConeGeometry(1.1, 1.6, 4), boatHullMat);
      bow.rotation.x = Math.PI / 2;
      bow.rotation.y = Math.PI / 4;
      bow.position.set(0, 0, 3.2);
      boat.add(hull, trim, bow);
      scene.add(boat);
      mooredBoats.push(boat);
    }

    // =========================================================================
    // 12 ELEVATED WOODEN PLATFORMS (TRAPICHES DE AJURUTEUA)
    // =========================================================================
    const postMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.85 });
    const platforms: TidePlatformRuntime[] = [];
    const cols = 4;
    const rows = 3;
    const spacingX = 6.8;
    const spacingZ = 6.8;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const idx = r * cols + c;
        const px = (c - (cols - 1) / 2) * spacingX;
        const pz = (r - 1) * spacingZ - 1.5;
        // Varied jumpable trapiche heights (1.35 to 2.1) with stepping stairs on front
        const baseY = 1.4 + ((r + c) % 3) * 0.28;
        const w = 4.3;
        const d = 4.3;

        const group = new THREE.Group();
        group.position.set(px, baseY, pz);

        const deckMat = new THREE.MeshStandardMaterial({
          color: 0xd97706,
          roughness: 0.65,
          metalness: 0.08,
        });
        const deck = new THREE.Mesh(new THREE.BoxGeometry(w, 0.36, d), deckMat);
        deck.position.y = -0.18;
        deck.castShadow = preset.shadows;
        deck.receiveShadow = true;
        group.add(deck);

        // Wooden plank trim rails
        const trim = new THREE.Mesh(
          new THREE.BoxGeometry(w + 0.16, 0.14, d + 0.16),
          postMat
        );
        trim.position.y = -0.34;
        group.add(trim);

        // 4 Wooden stilts down into the sand
        for (const sx of [-w * 0.4, w * 0.4]) {
          for (const sz of [-d * 0.4, d * 0.4]) {
            const stilt = new THREE.Mesh(
              new THREE.CylinderGeometry(0.16, 0.2, 4.2, 8),
              postMat
            );
            stilt.position.set(sx, -2.25, sz);
            group.add(stilt);
          }
        }

        // Low side step ramp so jumping up is effortless on both desktop & mobile
        const step = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.22, 0.85), postMat);
        step.position.set(0, -0.78, d * 0.5 + 0.35);
        group.add(step);

        // Floating crisp expression billboard sprite above each trapiche
        const initTex = drawPlatformLabelTexture('...', 'neutral');
        const spriteMat = new THREE.SpriteMaterial({
          map: initTex,
          transparent: true,
        });
        const sprite = new THREE.Sprite(spriteMat);
        sprite.scale.set(3.5, 1.32, 1);
        sprite.position.set(0, 1.75, 0);
        group.add(sprite);

        scene.add(group);
        platforms.push({
          index: idx,
          x: px,
          z: pz,
          baseY,
          currentY: baseY,
          w,
          d,
          group,
          deckMat,
          sprite,
          spriteMat,
          isCorrect: false,
          label: '',
          sinking: false,
        });
      }
    }

    // =========================================================================
    // LOCAL 4-SLOT AVATAR RIG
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

    // =========================================================================
    // RUNTIME GAME STATE
    // =========================================================================
    const player = {
      x: 0,
      y: 0.85,
      z: 14.5,
      vx: 0,
      vy: 0,
      vz: 0,
      rotY: Math.PI,
      grounded: true,
    };
    let camYaw = 0;

    let currentWaveIdx = 0;
    let currentWaveData: TideWaveChallenge = generateTideWave(worldId, 0);
    let currentPhase: 'run' | 'surge' | 'finished' = 'run';
    let phaseTimer = WAVE_SECONDS;
    let waveStartMs = performance.now();
    let waterY = -0.35;
    let currentLives = MAX_LIVES;
    let streak = 0;
    let survivedCount = 0;
    let sessionXp = 0;
    let sessionCoins = 0;
    let waveEvaluated = false;

    const rewardMult =
      difficulty === 'gold' ? 1.5 : difficulty === 'silver' ? 1.25 : 1.0;

    const loadWave = (idx: number) => {
      currentWaveIdx = idx;
      currentWaveData = generateTideWave(worldId, idx);
      currentPhase = 'run';
      phaseTimer = WAVE_SECONDS;
      waveStartMs = performance.now();
      waveEvaluated = false;

      setWaveIndex(idx);
      setPhase('run');
      setTimeLeft(WAVE_SECONDS);
      setPrompt(currentWaveData.prompt);
      setBannerMsg(null);

      for (let i = 0; i < platforms.length; i++) {
        const plat = platforms[i];
        const item = currentWaveData.items[i];
        plat.isCorrect = item.isCorrect;
        plat.label = item.text;
        plat.sinking = false;
        plat.currentY = plat.baseY;
        plat.group.position.y = plat.baseY;
        plat.deckMat.color.setHex(0xd97706);
        plat.deckMat.emissive.setHex(0x000000);
        plat.deckMat.emissiveIntensity = 0;

        if (plat.spriteMat.map) {
          plat.spriteMat.map.dispose();
        }
        plat.spriteMat.map = drawPlatformLabelTexture(item.text, 'neutral');
        plat.spriteMat.needsUpdate = true;
      }
    };

    loadWave(0);

    // Keyboard Controls
    const keys: Record<string, boolean> = {};
    const onKeyDown = (e: KeyboardEvent) => {
      keys[e.code] = true;
      if (e.code === 'Space' && player.grounded && currentPhase !== 'finished') {
        player.vy = 11.4;
        player.grounded = false;
        soundEngine.playJump();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keys[e.code] = false;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = Math.max(1, container.clientHeight || window.innerHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    // Main 60 FPS Loop
    let rafId = 0;
    let lastTime = performance.now();
    let elapsed = 0;
    let hudSyncAccum = 0;

    const finishGame = (victory: boolean) => {
      currentPhase = 'finished';
      setPhase('finished');
      const bonusXp = victory ? Math.round(90 * rewardMult) : 0;
      const bonusCoins = victory ? Math.round(45 * rewardMult) : 0;
      if (victory) {
        sessionXp += bonusXp;
        sessionCoins += bonusCoins;
        soundEngine.playFinishFanfare();
        progressCbRef.current({
          xpGain: bonusXp,
          coinsGain: bonusCoins,
          answeredDelta: 0,
          correctDelta: 0,
          streak,
        });
      } else {
        soundEngine.playTrapFall();
      }
      setSessionStats({
        xp: sessionXp,
        coins: sessionCoins,
        survived: survivedCount,
        streak,
        victory,
      });
    };

    const evaluateWaveSurvival = () => {
      if (waveEvaluated) return;
      waveEvaluated = true;

      // Check which platform player is standing on
      let standingPlat: TidePlatformRuntime | null = null;
      for (const p of platforms) {
        const halfW = p.w * 0.5 + 0.45;
        const halfD = p.d * 0.5 + 0.45;
        if (
          Math.abs(player.x - p.x) <= halfW &&
          Math.abs(player.z - p.z) <= halfD &&
          player.y >= p.baseY - 0.55
        ) {
          standingPlat = p;
          break;
        }
      }

      const isSafe = Boolean(standingPlat && standingPlat.isCorrect);
      const responseMs = Math.max(400, Math.round(performance.now() - waveStartMs));

      // Reveal correct vs wrong trapiches visually
      for (const p of platforms) {
        if (p.spriteMat.map) p.spriteMat.map.dispose();
        p.spriteMat.map = drawPlatformLabelTexture(
          p.label,
          p.isCorrect ? 'correct' : 'wrong'
        );
        p.spriteMat.needsUpdate = true;

        if (p.isCorrect) {
          p.deckMat.color.setHex(0x10b981);
          p.deckMat.emissive.setHex(0x059669);
          p.deckMat.emissiveIntensity = 0.45;
        } else {
          p.sinking = true;
          p.deckMat.color.setHex(0xef4444);
        }
      }

      void logQuestionAttempt({
        studentId: studentRef.current.id,
        school: studentRef.current.school,
        grade: studentRef.current.grade,
        worldId,
        gameMode: 'rising_tide',
        bnccTopic: currentWaveData.bnccTopic,
        isCorrect: isSafe,
        responseTimeMs: responseMs,
      });

      if (isSafe) {
        survivedCount += 1;
        streak += 1;
        const xpGain = Math.round((35 + streak * 5) * rewardMult);
        const coinsGain = Math.round((16 + streak * 3) * rewardMult);
        sessionXp += xpGain;
        sessionCoins += coinsGain;

        soundEngine.playCorrect();
        particles.emitBurst(player.x, player.y + 1.2, player.z, 22, 0x34d399, 6.5, 0.25, 0.65);

        progressCbRef.current({
          xpGain,
          coinsGain,
          answeredDelta: 1,
          correctDelta: 1,
          streak,
        });
        setSessionStats({
          xp: sessionXp,
          coins: sessionCoins,
          survived: survivedCount,
          streak,
          victory: false,
        });
        setBannerMsg({
          text: `🌊 Maré vencida! +${xpGain} XP e +${coinsGain} BloxCoins!`,
          tone: 'good',
        });
      } else {
        streak = 0;
        currentLives = Math.max(0, currentLives - 1);
        setLives(currentLives);
        soundEngine.playWrong();
        particles.emitBurst(player.x, Math.max(0.6, player.y + 0.5), player.z, 26, 0x38bdf8, 6.0, 0.28, 0.65);

        progressCbRef.current({
          xpGain: 5,
          coinsGain: 2,
          answeredDelta: 1,
          correctDelta: 0,
          streak: 0,
        });
        sessionXp += 5;
        sessionCoins += 2;
        setSessionStats({
          xp: sessionXp,
          coins: sessionCoins,
          survived: survivedCount,
          streak: 0,
          victory: false,
        });
        setBannerMsg({
          text: `💦 A maré te pegou! ${currentWaveData.explanation}`,
          tone: 'bad',
        });
      }
    };

    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      elapsed += dt;

      // Rotate camera smoothly if mobile camera step requested
      if (mobileInputRef.current.cameraYawDelta !== 0) {
        camYaw += mobileInputRef.current.cameraYawDelta;
        mobileInputRef.current.cameraYawDelta = 0;
      }

      if (currentPhase !== 'finished') {
        phaseTimer -= dt;

        // Movement input (WASD / Arrows + Mobile Joystick)
        let inX = mobileInputRef.current.moveX;
        let inY = mobileInputRef.current.moveY;
        if (keys['KeyA'] || keys['ArrowLeft']) inX -= 1;
        if (keys['KeyD'] || keys['ArrowRight']) inX += 1;
        if (keys['KeyW'] || keys['ArrowUp']) inY += 1;
        if (keys['KeyS'] || keys['ArrowDown']) inY -= 1;

        const len = Math.hypot(inX, inY);
        if (len > 1) {
          inX /= len;
          inY /= len;
        }

        if (mobileInputRef.current.jumpPressed && player.grounded) {
          player.vy = 11.4;
          player.grounded = false;
          soundEngine.playJump();
        }

        const speed = 11.2;
        const sinY = Math.sin(camYaw);
        const cosY = Math.cos(camYaw);
        const worldDx = inX * cosY - inY * sinY;
        const worldDz = -inX * sinY - inY * cosY;

        player.vx = worldDx * speed;
        player.vz = worldDz * speed;

        player.x = Math.max(-18.5, Math.min(18.5, player.x + player.vx * dt));
        player.z = Math.max(-15.5, Math.min(17.5, player.z + player.vz * dt));

        // Gravity & platform top collision
        player.vy -= 26.5 * dt;
        const prevY = player.y;
        player.y += player.vy * dt;
        player.grounded = false;

        // Floor baseline (sand at y = 0)
        let supportY = 0;

        // Safe starting rock at (0, 14.5) radius ~3.3
        if (Math.hypot(player.x, player.z - 14.5) < 3.45) {
          supportY = Math.max(supportY, 0.8);
        }

        // Check elevated wooden trapiches
        for (const p of platforms) {
          if (p.sinking && p.currentY < 0.2) continue;
          const halfW = p.w * 0.5 + 0.35;
          const halfD = p.d * 0.5 + 0.35;
          if (
            Math.abs(player.x - p.x) <= halfW &&
            Math.abs(player.z - p.z) <= halfD
          ) {
            if (prevY >= p.currentY - 0.55) {
              supportY = Math.max(supportY, p.currentY);
            }
          }
          // Front step pad for effortless climbing
          if (
            Math.abs(player.x - p.x) <= 1.15 &&
            Math.abs(player.z - (p.z + p.d * 0.5 + 0.35)) <= 0.7 &&
            prevY >= p.currentY - 1.1
          ) {
            supportY = Math.max(supportY, p.currentY - 0.68);
          }
        }

        if (player.y <= supportY) {
          player.y = supportY;
          player.vy = 0;
          player.grounded = true;
        }

        const movingHoriz = Math.hypot(player.vx, player.vz) > 0.35;
        if (movingHoriz) {
          const targetRot = Math.atan2(player.vx, player.vz);
          let diff = targetRot - player.rotY;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          player.rotY += diff * Math.min(1, dt * 14);
        }

        // Phase transitions
        if (currentPhase === 'run') {
          // Gentle lapping low tide
          waterY += (-0.35 + Math.sin(elapsed * 2.2) * 0.08 - waterY) * Math.min(1, dt * 5);

          if (phaseTimer <= 2.1 && phaseTimer > 0 && Math.floor((phaseTimer + dt) * 1) !== Math.floor(phaseTimer * 1)) {
            soundEngine.playCountdown(false);
          }

          if (phaseTimer <= 0) {
            currentPhase = 'surge';
            phaseTimer = SURGE_SECONDS;
            setPhase('surge');
            evaluateWaveSurvival();
          }
        } else if (currentPhase === 'surge') {
          // Rapid Ajuruteua tide surge covering sand (y = +1.15) while wrong platforms sink!
          const targetWater = phaseTimer > 0.85 ? 1.18 : -0.35;
          waterY += (targetWater - waterY) * Math.min(1, dt * 5.2);

          for (const p of platforms) {
            if (p.sinking) {
              p.currentY = Math.max(-1.6, p.currentY - dt * 3.2);
              p.group.position.y = p.currentY;
              p.group.position.x = p.x + Math.sin(elapsed * 32 + p.index) * 0.09;
            } else {
              p.group.position.x = p.x;
            }
          }

          if (phaseTimer <= 0) {
            for (const p of platforms) {
              p.group.position.x = p.x;
            }
            if (currentLives <= 0) {
              finishGame(false);
            } else if (currentWaveIdx + 1 >= TOTAL_WAVES) {
              finishGame(true);
            } else {
              // If player fell into sand/water during surge, respawn safely on starting rock
              if (player.y < 1.1) {
                player.x = 0;
                player.y = 1.0;
                player.z = 14.5;
                player.vy = 0;
              }
              loadWave(currentWaveIdx + 1);
            }
          }
        }

        hudSyncAccum += dt;
        if (hudSyncAccum >= 0.08) {
          hudSyncAccum = 0;
          setTimeLeft(Math.max(0, phaseTimer));
        }
      }

      // Animate water, boats & avatar
      waterMesh.position.y = waterY;
      foamRing.position.y = waterY + 0.03;
      for (let i = 0; i < mooredBoats.length; i++) {
        mooredBoats[i].position.y = Math.max(0.15, waterY + 0.32) + Math.sin(elapsed * 2 + i) * 0.09;
        mooredBoats[i].rotation.z = Math.sin(elapsed * 1.6 + i) * 0.05;
      }

      avatar.root.position.set(player.x, player.y, player.z);
      avatar.root.rotation.y = player.rotY;
      const horizSpeed = Math.hypot(player.vx, player.vz);
      animateAvatarRig(avatar, horizSpeed, player.grounded, elapsed, dt);

      particles.update(dt);
      envRig.updateShadowTarget(player.x, player.y, player.z);

      // Third-person elevated camera so player can clearly read all 12 platforms
      const camDist = 13.5;
      const camHeight = 10.2;
      const desiredCamX = player.x + Math.sin(camYaw) * camDist;
      const desiredCamZ = player.z + Math.cos(camYaw) * camDist;
      const desiredCamY = player.y + camHeight;
      camera.position.x += (desiredCamX - camera.position.x) * Math.min(1, dt * 7);
      camera.position.y += (desiredCamY - camera.position.y) * Math.min(1, dt * 7);
      camera.position.z += (desiredCamZ - camera.position.z) * Math.min(1, dt * 7);
      camera.lookAt(player.x, player.y + 1.1, player.z - 2.5);

      renderer.render(scene, camera);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('resize', onResize);
      soundEngine.stopBgm();
      disposeSceneResources(scene, renderer, envRig.envTexture);
    };
  }, [worldId, difficulty, restartTick]);

  return (
    <div className="fixed inset-0 h-[100dvh] w-screen overflow-hidden bg-sky-950 select-none">
      {/* 3D WebGL Canvas */}
      <div ref={mountRef} className="h-full w-full" />

      {/* Top HUD Overlay */}
      <div className="pointer-events-none fixed inset-x-0 top-0 z-40 flex flex-col gap-2 p-2.5 sm:p-3.5">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onExit}
            className="pointer-events-auto flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/20 bg-slate-950/75 px-3 py-1.5 text-xs font-extrabold text-white shadow-lg backdrop-blur-md hover:bg-slate-800"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Praça</span>
          </button>

          {/* Center Stats Strip */}
          <div className="flex items-center gap-2 rounded-2xl border border-white/15 bg-slate-950/75 px-3 py-1.5 text-xs font-black text-white shadow-lg backdrop-blur-md">
            <span className="inline-flex items-center gap-1 text-sky-300">
              <Waves className="h-4 w-4" />
              Onda {Math.min(TOTAL_WAVES, waveIndex + 1)}/{TOTAL_WAVES}
            </span>
            <span className="h-3.5 w-px bg-white/15" />
            <span className="inline-flex items-center gap-0.5">
              {Array.from({ length: MAX_LIVES }, (_, i) => (
                <Heart
                  key={i}
                  className={`h-4 w-4 ${
                    i < lives ? 'fill-rose-500 text-rose-400' : 'text-slate-600'
                  }`}
                />
              ))}
            </span>
            <span className="hidden sm:inline-flex items-center gap-1 text-amber-300">
              <Coins className="h-3.5 w-3.5" />
              +{sessionStats.coins}
            </span>
            {isXpBoostActive(student.id) && (
              <span className="rounded-md bg-pink-500/25 px-1.5 py-0.5 text-[10px] font-black text-pink-300 border border-pink-400/40">
                🔥 2x XP
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={onToggleMute}
            className="pointer-events-auto flex h-[38px] w-[38px] items-center justify-center rounded-xl border border-white/20 bg-slate-950/75 text-white shadow-lg backdrop-blur-md hover:bg-slate-800"
            aria-label={muted ? 'Ativar som' : 'Silenciar som'}
          >
            {muted ? (
              <VolumeX className="h-4 w-4 text-rose-400" />
            ) : (
              <Volume2 className="h-4 w-4 text-emerald-400" />
            )}
          </button>
        </div>

        {/* Grade-Calibrated Command Card + Countdown Bar */}
        {phase !== 'finished' && (
          <div className="mx-auto w-full max-w-xl rounded-2xl border border-sky-300/40 bg-slate-950/85 px-4 py-2.5 text-center shadow-2xl backdrop-blur-md">
            <div className="flex items-center justify-between gap-3">
              <span className="rounded-lg bg-sky-500/20 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-sky-300">
                Praia de Ajuruteua
              </span>
              <span
                className={`font-display text-base font-black ${
                  phase === 'surge'
                    ? 'text-cyan-300 animate-pulse'
                    : timeLeft <= 2.5
                      ? 'text-rose-400 animate-pulse'
                      : 'text-amber-300'
                }`}
              >
                {phase === 'surge' ? '🌊 MARÉ SUBINDO!' : `⏱️ ${timeLeft.toFixed(1)}s`}
              </span>
            </div>
            <p className="mt-1 font-display text-base sm:text-lg font-black text-white leading-snug">
              {prompt}
            </p>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                style={{
                  width: `${
                    phase === 'surge'
                      ? 100
                      : Math.max(0, Math.min(100, (timeLeft / WAVE_SECONDS) * 100))
                  }%`,
                }}
                className={`h-full transition-all duration-100 ${
                  phase === 'surge'
                    ? 'bg-cyan-400'
                    : timeLeft <= 2.5
                      ? 'bg-rose-500'
                      : 'bg-gradient-to-r from-sky-400 to-emerald-400'
                }`}
              />
            </div>
          </div>
        )}

        {/* Wave Result Feedback Banner */}
        {bannerMsg && phase !== 'finished' && (
          <div
            className={`mx-auto max-w-md rounded-xl border px-3.5 py-1.5 text-center text-xs sm:text-sm font-black shadow-xl backdrop-blur-md ${
              bannerMsg.tone === 'good'
                ? 'border-emerald-400/50 bg-emerald-950/85 text-emerald-200'
                : 'border-rose-400/50 bg-rose-950/85 text-rose-200'
            }`}
          >
            {bannerMsg.text}
          </div>
        )}
      </div>

      {/* Mobile Joystick + Elevated Safe-Zone JUMP Button */}
      {phase !== 'finished' && (
        <MobileControls
          inputRef={mobileInputRef}
          onRotateCameraStep={() => {
            mobileInputRef.current.cameraYawDelta += Math.PI / 4;
          }}
        />
      )}

      {/* End-of-Match Summary Modal */}
      {phase === 'finished' && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-md">
          <div className="w-full max-w-md rounded-3xl border border-sky-400/40 bg-slate-900 p-6 text-center shadow-2xl space-y-4">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-sky-500/20 text-4xl ring-2 ring-sky-400/40">
              {sessionStats.victory ? '🏆' : '🌊'}
            </div>
            <div>
              <h2 className="font-display text-2xl font-black text-white">
                {sessionStats.victory
                  ? 'Sobreviveu à Maré de Ajuruteua!'
                  : 'A Maré Subiu Forte!'}
              </h2>
              <p className="mt-1 text-sm text-slate-300">
                Você venceu{' '}
                <strong className="text-sky-300">
                  {sessionStats.survived} de {TOTAL_WAVES} ondas
                </strong>
                . Seu XP e BloxCoins já foram salvos no Supabase!
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-2xl border border-white/10 bg-slate-950/70 p-2.5">
                <Zap className="mx-auto h-4 w-4 text-sky-400" />
                <p className="mt-1 font-display text-lg font-black text-white">
                  +{sessionStats.xp}
                </p>
                <p className="text-[10px] font-bold text-slate-400">XP Ganho</p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-slate-950/70 p-2.5">
                <Coins className="mx-auto h-4 w-4 text-amber-400" />
                <p className="mt-1 font-display text-lg font-black text-amber-300">
                  +{sessionStats.coins}
                </p>
                <p className="text-[10px] font-bold text-slate-400">BloxCoins</p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-slate-950/70 p-2.5">
                <Flame className="mx-auto h-4 w-4 text-emerald-400" />
                <p className="mt-1 font-display text-lg font-black text-emerald-300">
                  {sessionStats.survived}/{TOTAL_WAVES}
                </p>
                <p className="text-[10px] font-bold text-slate-400">Ondas</p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  setLives(MAX_LIVES);
                  setSessionStats({ xp: 0, coins: 0, survived: 0, streak: 0, victory: false });
                  setRestartTick((t) => t + 1);
                }}
                className="flex min-h-[46px] items-center justify-center gap-1.5 rounded-2xl bg-sky-500 px-4 py-2.5 text-sm font-black text-slate-950 hover:bg-sky-400"
              >
                <RotateCcw className="h-4 w-4" />
                Jogar de Novo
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
