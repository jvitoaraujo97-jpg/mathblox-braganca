import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Coins,
  Compass,
  Lock,
  Pickaxe,
  RotateCcw,
  Sparkles,
  Trophy,
  Unlock,
  Volume2,
  VolumeX,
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

interface TreasureHuntGameProps {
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

interface DigitClue {
  clue: string;
  digit: number; // 0..9
  bnccTopic: string;
}

interface TreasureSpotRuntime {
  id: number;
  relicName: string;
  relicEmoji: string;
  x: number;
  z: number;
  y: number;
  dug: boolean;
  opened: boolean;
  clues: [DigitClue, DigitClue, DigitClue];
  chestGroup: THREE.Group;
  lidPivot: THREE.Group;
}

const TOTAL_CHESTS = 5;
const RELICS: { name: string; emoji: string }[] = [
  { name: 'Bússola do Caeté', emoji: '🧭' },
  { name: 'Pérola de Ajuruteua', emoji: '🦪' },
  { name: 'Coroa da Marujada', emoji: '👑' },
  { name: 'Mapa do Manguezal', emoji: '🗺️' },
  { name: 'Âncora Dourada', emoji: '⚓' },
];

function getDuneHeight(x: number, z: number): number {
  const distFromCenter = Math.hypot(x, z);
  const islandFalloff = Math.max(0, 1 - Math.max(0, distFromCenter - 26) / 14);
  const wave =
    Math.sin(x * 0.14) * Math.cos(z * 0.13) * 0.85 +
    Math.sin((x + z) * 0.09) * 0.45;
  return Math.max(0, (0.65 + wave) * islandFalloff);
}

function generateDigitClue(worldId: number, slot: number): DigitClue {
  const grade = Math.max(1, Math.min(9, worldId === 10 ? 3 : worldId));
  const variant = Math.floor(Math.random() * 4);

  if (grade <= 3) {
    if (variant === 0) {
      const base = 1 + Math.floor(Math.random() * 4); // 1..4 -> double = 2..8
      return {
        clue: `Dobro de ${base}`,
        digit: base * 2,
        bnccTopic: 'Operações',
      };
    }
    if (variant === 1) {
      const digit = 2 + Math.floor(Math.random() * 7); // 2..8
      const sub = 2 + Math.floor(Math.random() * 6);
      return {
        clue: `${digit + sub} − ${sub}`,
        digit,
        bnccTopic: 'Operações',
      };
    }
    if (variant === 2) {
      const pairs: [number, number][] = [
        [2, 2],
        [2, 3],
        [2, 4],
        [3, 2],
        [3, 3],
        [4, 2],
      ];
      const [a, b] = pairs[(slot + Math.floor(Math.random() * pairs.length)) % pairs.length];
      return {
        clue: `${a} × ${b}`,
        digit: a * b,
        bnccTopic: 'Operações',
      };
    }
    const digit = 3 + Math.floor(Math.random() * 6); // 3..8
    const a = 1 + Math.floor(Math.random() * (digit - 1));
    return {
      clue: `${a} + ${digit - a}`,
      digit,
      bnccTopic: 'Operações',
    };
  }

  if (grade <= 6) {
    if (variant === 0) {
      const digit = 2 + Math.floor(Math.random() * 8); // 2..9
      const div = 3 + Math.floor(Math.random() * 6);
      return {
        clue: `${digit * div} ÷ ${div}`,
        digit,
        bnccTopic: 'Operações',
      };
    }
    if (variant === 1) {
      const digit = 1 + Math.floor(Math.random() * 4); // remainder 1..4
      const divisor = digit + 1 + Math.floor(Math.random() * 3);
      const q = 2 + Math.floor(Math.random() * 4);
      return {
        clue: `Resto de ${q * divisor + digit} ÷ ${divisor}`,
        digit,
        bnccTopic: 'Operações',
      };
    }
    if (variant === 2) {
      const digit = 2 + Math.floor(Math.random() * 7);
      return {
        clue: `Metade de ${digit * 2}`,
        digit,
        bnccTopic: 'Frações/Decimais',
      };
    }
    const digit = 2 + Math.floor(Math.random() * 7);
    return {
      clue: `1/3 de ${digit * 3}`,
      digit,
      bnccTopic: 'Frações/Decimais',
    };
  }

  // Grades 7-9: Square roots, powers, percentages, linear equations, modulo
  if (variant === 0) {
    const digit = 2 + Math.floor(Math.random() * 8); // 2..9
    return {
      clue: `Raiz quadrada de ${digit * digit}`,
      digit,
      bnccTopic: 'Operações',
    };
  }
  if (variant === 1) {
    const digit = 2 + Math.floor(Math.random() * 7);
    const coef = 2 + Math.floor(Math.random() * 4);
    const offset = 1 + Math.floor(Math.random() * 5);
    return {
      clue: `Valor de x em ${coef}x + ${offset} = ${coef * digit + offset}`,
      digit,
      bnccTopic: 'Álgebra/Equações',
    };
  }
  if (variant === 2) {
    const digit = 2 + Math.floor(Math.random() * 7);
    return {
      clue: `10% de ${digit * 10}`,
      digit,
      bnccTopic: 'Frações/Decimais',
    };
  }
  const powerPool: { clue: string; digit: number }[] = [
    { clue: '2³', digit: 8 },
    { clue: '3²', digit: 9 },
    { clue: '2² + 3', digit: 7 },
    { clue: '5² − 19', digit: 6 },
    { clue: 'Resto de 29 ÷ 6', digit: 5 },
    { clue: 'Resto de 19 ÷ 5', digit: 4 },
  ];
  const pick = powerPool[(slot + Math.floor(Math.random() * powerPool.length)) % powerPool.length];
  return {
    clue: pick.clue,
    digit: pick.digit,
    bnccTopic: 'Operações',
  };
}

function buildPirateChestMesh(): {
  group: THREE.Group;
  lidPivot: THREE.Group;
} {
  const group = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.72 });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0xca8a04,
    emissiveIntensity: 0.35,
    roughness: 0.25,
    metalness: 0.72,
  });

  const base = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.78, 1.05), woodMat);
  base.position.y = 0.39;
  base.castShadow = true;
  group.add(base);

  // Gold straps on chest base
  for (const sx of [-0.52, 0.52]) {
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.82, 1.1), goldMat);
    strap.position.set(sx, 0.4, 0);
    group.add(strap);
  }

  // Pile of glowing gold coins inside chest
  const coinsPile = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.22, 0.85), goldMat);
  coinsPile.position.y = 0.74;
  group.add(coinsPile);

  // Articulated lid pivot on back edge
  const lidPivot = new THREE.Group();
  lidPivot.position.set(0, 0.78, -0.52);

  const lid = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.38, 1.08), woodMat);
  lid.position.set(0, 0.19, 0.52);
  lid.castShadow = true;
  const lockPlate = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.32, 0.12), goldMat);
  lockPlate.position.set(0, 0.06, 1.08);
  lidPivot.add(lid, lockPlate);
  group.add(lidPivot);

  return { group, lidPivot };
}

export function TreasureHuntGame({
  student,
  worldId,
  difficulty,
  muted,
  onToggleMute,
  onProgressEvent,
  onExit,
}: TreasureHuntGameProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const mobileInputRef = useRef<MobileInputState>({
    moveX: 0,
    moveY: 0,
    jumpPressed: false,
    cameraYawDelta: 0,
  });

  const [restartTick, setRestartTick] = useState(0);
  const [nearestDist, setNearestDist] = useState(40);
  const [signalZone, setSignalZone] = useState<'cold' | 'warm' | 'hot' | 'on_top'>('cold');
  const [signalStrength, setSignalStrength] = useState(0);
  const [canDigSpotId, setCanDigSpotId] = useState<number | null>(null);
  const [openedCount, setOpenedCount] = useState(0);
  const [collectedRelics, setCollectedRelics] = useState<{ name: string; emoji: string }[]>([]);
  const [finished, setFinished] = useState(false);

  // Vault Modal State
  const [vaultSpot, setVaultSpot] = useState<{
    id: number;
    relicName: string;
    relicEmoji: string;
    clues: [DigitClue, DigitClue, DigitClue];
  } | null>(null);
  const [dials, setDials] = useState<[number, number, number]>([0, 0, 0]);
  const [vaultError, setVaultError] = useState<string | null>(null);
  const vaultOpenedAtRef = useRef<number>(0);

  const [sessionStats, setSessionStats] = useState({
    xp: 0,
    coins: 0,
    streak: 0,
  });

  // Bridge refs between React UI and 3D loop
  const digRequestSpotRef = useRef<number | null>(null);
  const unlockSpotIdRef = useRef<number | null>(null);
  const vaultOpenRef = useRef(false);
  vaultOpenRef.current = Boolean(vaultSpot);

  const progressCbRef = useRef(onProgressEvent);
  progressCbRef.current = onProgressEvent;
  const studentRef = useRef(student);
  studentRef.current = student;

  const rewardMult =
    difficulty === 'gold' ? 1.5 : difficulty === 'silver' ? 1.25 : 1.0;

  const spinDial = (index: 0 | 1 | 2, delta: 1 | -1) => {
    soundEngine.playDialClick();
    setVaultError(null);
    setDials((prev) => {
      const next: [number, number, number] = [...prev];
      next[index] = (next[index] + delta + 10) % 10;
      return next;
    });
  };

  const handleTryUnlockVault = () => {
    if (!vaultSpot) return;
    const expected = vaultSpot.clues.map((c) => c.digit);
    const isCorrect =
      dials[0] === expected[0] &&
      dials[1] === expected[1] &&
      dials[2] === expected[2];

    const responseMs = Math.max(500, Math.round(performance.now() - vaultOpenedAtRef.current));

    void logQuestionAttempt({
      studentId: studentRef.current.id,
      school: studentRef.current.school,
      grade: studentRef.current.grade,
      worldId,
      gameMode: 'treasure_hunt',
      bnccTopic: vaultSpot.clues[0].bnccTopic,
      isCorrect,
      responseTimeMs: responseMs,
    });

    if (isCorrect) {
      soundEngine.playChestUnlock();
      unlockSpotIdRef.current = vaultSpot.id;

      const nextOpened = openedCount + 1;
      const isFinal = nextOpened >= TOTAL_CHESTS;
      const xpGain = Math.round((55 + (isFinal ? 120 : 0)) * rewardMult);
      const coinsGain = Math.round((30 + (isFinal ? 75 : 0)) * rewardMult);

      setOpenedCount(nextOpened);
      setCollectedRelics((prev) => [
        ...prev,
        { name: vaultSpot.relicName, emoji: vaultSpot.relicEmoji },
      ]);
      setSessionStats((prev) => ({
        xp: prev.xp + xpGain,
        coins: prev.coins + coinsGain,
        streak: prev.streak + 1,
      }));

      progressCbRef.current({
        xpGain,
        coinsGain,
        answeredDelta: 1,
        correctDelta: 1,
        streak: sessionStats.streak + 1,
      });

      setVaultSpot(null);
      setDials([0, 0, 0]);
      setVaultError(null);

      if (isFinal) {
        window.setTimeout(() => {
          soundEngine.playFinishFanfare();
          setFinished(true);
        }, 900);
      }
    } else {
      soundEngine.playWrong();
      const matchedCount = [0, 1, 2].filter((i) => dials[i] === expected[i]).length;
      setVaultError(
        `Combinação incorreta! (${matchedCount}/3 dígitos corretos — confira as pistas abaixo)`
      );
      progressCbRef.current({
        xpGain: 3,
        coinsGain: 1,
        answeredDelta: 1,
        correctDelta: 0,
        streak: 0,
      });
    }
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    soundEngine.startBgm('plaza');
    const quality = getGraphicsQuality();
    const { renderer, preset } = createPbrRenderer(container, quality);

    const scene = new THREE.Scene();
    const envRig = setupTropicalEnvironment(scene, renderer, {
      fogColor: 0xcceeff,
      fogDensity: 0.0044,
      shadowFrustum: 38,
      quality,
    });

    const camera = new THREE.PerspectiveCamera(
      56,
      (container.clientWidth || window.innerWidth) /
        Math.max(1, container.clientHeight || window.innerHeight),
      0.2,
      280
    );

    const particles = new ParticlePool(180, quality);
    scene.add(particles.mesh);

    // =========================================================================
    // DUNAS DE AJURUTEUA & MARGEM DO MANGUE COASTAL ISLAND
    // =========================================================================
    const terrainGeo = new THREE.PlaneGeometry(82, 82, 36, 36);
    terrainGeo.rotateX(-Math.PI / 2);
    const posAttr = terrainGeo.attributes.position;
    for (let i = 0; i < posAttr.count; i++) {
      const vx = posAttr.getX(i);
      const vz = posAttr.getZ(i);
      posAttr.setY(i, getDuneHeight(vx, vz));
    }
    terrainGeo.computeVertexNormals();

    const duneMat = new THREE.MeshStandardMaterial({
      color: 0xfde68a,
      roughness: 0.9,
      metalness: 0.02,
    });
    const islandMesh = new THREE.Mesh(terrainGeo, duneMat);
    islandMesh.receiveShadow = true;
    scene.add(islandMesh);

    // Surrounding Turquoise Ajuruteua Sea
    const seaMat = new THREE.MeshStandardMaterial({
      color: 0x0284c7,
      roughness: 0.2,
      metalness: 0.22,
      transparent: true,
      opacity: 0.86,
    });
    const seaMesh = new THREE.Mesh(new THREE.PlaneGeometry(240, 240), seaMat);
    seaMesh.rotation.x = -Math.PI / 2;
    seaMesh.position.y = 0.08;
    scene.add(seaMesh);

    // Mangrove Edge on West Side + Coastal Palms + Rocks + Beached Boats
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.9 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.72 });
    const mangueMat = new THREE.MeshStandardMaterial({ color: 0x166534, roughness: 0.78 });
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.88 });

    // Coconut Palms around dunes
    const palmSpots: [number, number][] = [
      [-18, -16],
      [-6, -22],
      [14, -18],
      [21, -4],
      [19, 14],
      [4, 21],
      [-14, 19],
      [-22, 6],
      [-10, 4],
      [11, 6],
    ];
    const frondGeo = new THREE.ConeGeometry(1.1, 3.4, 5);
    for (const [px, pz] of palmSpots) {
      const py = getDuneHeight(px, pz);
      const palm = new THREE.Group();
      palm.position.set(px, py, pz);
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.38, 6.8, 8), trunkMat);
      trunk.position.y = 3.4;
      trunk.rotation.z = (px > 0 ? -1 : 1) * 0.14;
      trunk.castShadow = preset.shadows;
      palm.add(trunk);

      const crown = new THREE.Group();
      crown.position.set(-Math.sin(trunk.rotation.z) * 3.1, 6.7, 0);
      for (let f = 0; f < 6; f++) {
        const frond = new THREE.Mesh(frondGeo, leafMat);
        const a = (f / 6) * Math.PI * 2;
        frond.rotation.z = Math.PI * 0.6;
        frond.rotation.y = a;
        frond.position.set(Math.cos(a) * 1.35, -0.15, Math.sin(a) * 1.35);
        crown.add(frond);
      }
      palm.add(crown);
      scene.add(palm);
    }

    // Mangrove Cluster along West Shoreline (-28..-24)
    for (let mz = -18; mz <= 18; mz += 6) {
      const mx = -26 + Math.sin(mz) * 2.2;
      const tree = new THREE.Group();
      tree.position.set(mx, 0.1, mz);
      for (let r = 0; r < 4; r++) {
        const a = (r / 4) * Math.PI * 2;
        const root = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 1.9, 6), trunkMat);
        root.position.set(Math.cos(a) * 0.45, 0.8, Math.sin(a) * 0.45);
        root.rotation.z = Math.cos(a) * 0.35;
        root.rotation.x = -Math.sin(a) * 0.35;
        tree.add(root);
      }
      const canopy = new THREE.Mesh(new THREE.DodecahedronGeometry(2.1, 0), mangueMat);
      canopy.position.y = 2.8;
      tree.add(canopy);
      scene.add(tree);
    }

    // Coastal Boulders
    for (const [rx, rz, sc] of [[-16, -6, 1.6], [16, -12, 1.9], [9, 17, 1.5], [-8, 15, 1.3], [22, 6, 1.8]]) {
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(sc, 0), rockMat);
      rock.position.set(rx, getDuneHeight(rx, rz) + sc * 0.35, rz);
      rock.scale.set(1.2, 0.72, 1.1);
      rock.castShadow = preset.shadows;
      scene.add(rock);
    }

    // 2 Beached Wooden Boats on the Dune Shoreline
    const boatBlueMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.5 });
    const boatYellowMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.45 });
    for (const [bx, bz, rot] of [[24, -14, -0.7], [-18, 22, 0.9]]) {
      const boat = new THREE.Group();
      boat.position.set(bx, getDuneHeight(bx, bz) + 0.35, bz);
      boat.rotation.y = rot;
      boat.rotation.z = 0.14;
      const hull = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.72, 4.8), boatBlueMat);
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.2, 4.9), boatYellowMat);
      stripe.position.y = 0.25;
      boat.add(hull, stripe);
      scene.add(boat);
    }

    // =========================================================================
    // 5 RANDOMIZED TREASURE DIG SPOTS
    // =========================================================================
    const spots: TreasureSpotRuntime[] = [];
    const sectors = [
      { angleMin: 0.1, angleMax: 1.1 },
      { angleMin: 1.3, angleMax: 2.3 },
      { angleMin: 2.5, angleMax: 3.6 },
      { angleMin: 3.8, angleMax: 4.9 },
      { angleMin: 5.1, angleMax: 6.1 },
    ];

    for (let i = 0; i < TOTAL_CHESTS; i++) {
      const sec = sectors[i];
      const ang = sec.angleMin + Math.random() * (sec.angleMax - sec.angleMin);
      const radius = 10 + Math.random() * 14;
      const sx = Math.cos(ang) * radius;
      const sz = Math.sin(ang) * radius;
      const sy = getDuneHeight(sx, sz);

      // 100% uniform, natural sand dunes — zero visible marks before digging!
      // Buried Pirate Chest stays completely invisible underground until excavated.
      const { group: chestGroup, lidPivot } = buildPirateChestMesh();
      chestGroup.position.set(sx, sy - 1.4, sz);
      chestGroup.visible = false;
      scene.add(chestGroup);

      const relic = RELICS[i % RELICS.length];
      spots.push({
        id: i,
        relicName: relic.name,
        relicEmoji: relic.emoji,
        x: sx,
        z: sz,
        y: sy,
        dug: false,
        opened: false,
        clues: [
          generateDigitClue(worldId, 0),
          generateDigitClue(worldId, 1),
          generateDigitClue(worldId, 2),
        ],
        chestGroup,
        lidPivot,
      });
    }

    // =========================================================================
    // PLAYER 4-SLOT AVATAR + 3D METAL DETECTOR WITH DYNAMIC LED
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

    // 3D Metal Detector attached in front of player's right hand
    const detectorGroup = new THREE.Group();
    const shaftMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.35, metalness: 0.7 });
    const coilMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.45, metalness: 0.4 });
    const ledMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 1.4,
      roughness: 0.15,
    });

    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.55, 8), shaftMat);
    shaft.rotation.x = 0.68;
    shaft.position.set(0.48, 0.82, 0.65);
    const coil = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.08, 16), coilMat);
    coil.position.set(0.48, 0.24, 1.18);
    const coilRing = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.035, 8, 20), ledMat);
    coilRing.rotation.x = Math.PI / 2;
    coilRing.position.set(0.48, 0.28, 1.18);
    const ledDome = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 10), ledMat);
    ledDome.position.set(0.48, 1.42, 0.24);
    detectorGroup.add(shaft, coil, coilRing, ledDome);
    avatar.root.add(detectorGroup);

    // =========================================================================
    // RUNTIME STATE & INPUTS
    // =========================================================================
    const player = {
      x: 0,
      y: getDuneHeight(0, 0),
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      rotY: 0,
      grounded: true,
    };
    let camYaw = 0;

    const keys: Record<string, boolean> = {};
    const onKeyDown = (e: KeyboardEvent) => {
      keys[e.code] = true;
      if (e.code === 'Space' && player.grounded && !vaultOpenRef.current) {
        player.vy = 10.2;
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

    let rafId = 0;
    let lastTime = performance.now();
    let elapsed = 0;
    let sonarTimer = 0;
    let hudSyncAccum = 0;

    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      elapsed += dt;

      // Process Dig Request from HUD Button
      if (digRequestSpotRef.current !== null) {
        const sId = digRequestSpotRef.current;
        digRequestSpotRef.current = null;
        const targetSpot = spots.find((s) => s.id === sId && !s.opened);
        if (targetSpot) {
          targetSpot.dug = true;
          targetSpot.chestGroup.visible = true;
          particles.emitBurst(targetSpot.x, targetSpot.y + 0.5, targetSpot.z, 34, 0xd97706, 6.8, 0.28, 0.65);
          soundEngine.playJumpPad();
          vaultOpenedAtRef.current = performance.now();
          setDials([0, 0, 0]);
          setVaultError(null);
          setVaultSpot({
            id: targetSpot.id,
            relicName: targetSpot.relicName,
            relicEmoji: targetSpot.relicEmoji,
            clues: targetSpot.clues,
          });
        }
      }

      // Process Unlocked Chest Celebration
      if (unlockSpotIdRef.current !== null) {
        const uId = unlockSpotIdRef.current;
        unlockSpotIdRef.current = null;
        const unlocked = spots.find((s) => s.id === uId);
        if (unlocked) {
          unlocked.opened = true;
          particles.emitBurst(unlocked.x, unlocked.y + 1.1, unlocked.z, 52, 0xfacc15, 8.8, 0.3, 0.95);
        }
      }

      // Animate dug & opened pirate chests
      for (const sp of spots) {
        if (sp.dug && sp.chestGroup.position.y < sp.y + 0.02) {
          sp.chestGroup.position.y = Math.min(sp.y + 0.02, sp.chestGroup.position.y + dt * 4.2);
        }
        if (sp.opened && sp.lidPivot.rotation.x > -1.35) {
          sp.lidPivot.rotation.x = Math.max(-1.35, sp.lidPivot.rotation.x - dt * 3.8);
        }
      }

      // Camera rotation step
      if (mobileInputRef.current.cameraYawDelta !== 0) {
        camYaw += mobileInputRef.current.cameraYawDelta;
        mobileInputRef.current.cameraYawDelta = 0;
      }

      // Player Movement (paused while padlock modal is open)
      if (!vaultOpenRef.current) {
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
          player.vy = 10.2;
          player.grounded = false;
          soundEngine.playJump();
        }
        const spd = 11.4;
        const sinY = Math.sin(camYaw);
        const cosY = Math.cos(camYaw);
        player.vx = (inX * cosY - inY * sinY) * spd;
        player.vz = (-inX * sinY - inY * cosY) * spd;

        const nextX = player.x + player.vx * dt;
        const nextZ = player.z + player.vz * dt;
        // Keep explorer on the coastal island (radius <= 28.5)
        const r = Math.hypot(nextX, nextZ);
        if (r <= 28.5) {
          player.x = nextX;
          player.z = nextZ;
        } else {
          player.x = (nextX / r) * 28.5;
          player.z = (nextZ / r) * 28.5;
        }
      } else {
        player.vx = 0;
        player.vz = 0;
      }

      const groundY = getDuneHeight(player.x, player.z);
      player.vy -= 26 * dt;
      player.y += player.vy * dt;
      if (player.y <= groundY) {
        player.y = groundY;
        player.vy = 0;
        player.grounded = true;
      }

      const horizSpd = Math.hypot(player.vx, player.vz);
      if (horizSpd > 0.3) {
        const targetRot = Math.atan2(player.vx, player.vz);
        let diff = targetRot - player.rotY;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        player.rotY += diff * Math.min(1, dt * 13);
      }

      avatar.root.position.set(player.x, player.y, player.z);
      avatar.root.rotation.y = player.rotY;
      animateAvatarRig(avatar, horizSpd, player.grounded, elapsed, dt);

      // Subtle metal detector sweep sway when walking
      detectorGroup.rotation.y = Math.sin(elapsed * 5.2) * (horizSpd > 0.5 ? 0.24 : 0.06);

      // Find nearest unopened treasure spot & drive Metal Detector LED + Sonar Audio
      let closestSpot: TreasureSpotRuntime | null = null;
      let minDist = 999;
      for (const sp of spots) {
        if (sp.opened) continue;
        const d = Math.hypot(sp.x - player.x, sp.z - player.z);
        if (d < minDist) {
          minDist = d;
          closestSpot = sp;
        }
      }

      if (closestSpot && !vaultOpenRef.current) {
        const proximity = Math.max(0, Math.min(1, 1 - minDist / 38));
        let zone: 'cold' | 'warm' | 'hot' | 'on_top' = 'cold';
        let beepInterval = 1.35;

        if (minDist < 4.5) {
          zone = 'on_top';
          beepInterval = 0.15;
          const flash = Math.sin(elapsed * 20) > 0;
          ledMat.color.setHex(0x22c55e);
          ledMat.emissive.setHex(flash ? 0x4ade80 : 0x15803d);
          ledMat.emissiveIntensity = flash ? 2.5 : 0.7;
        } else if (minDist < 15) {
          zone = 'hot';
          beepInterval = 0.36;
          const flash = Math.sin(elapsed * 10) > 0;
          ledMat.color.setHex(0xf97316);
          ledMat.emissive.setHex(flash ? 0xfb923c : 0xc2410c);
          ledMat.emissiveIntensity = flash ? 1.8 : 1.0;
        } else if (minDist < 30) {
          zone = 'warm';
          beepInterval = 0.78;
          ledMat.color.setHex(0xfacc15);
          ledMat.emissive.setHex(0xeab308);
          ledMat.emissiveIntensity = 1.25;
        } else {
          zone = 'cold';
          beepInterval = 1.35;
          ledMat.color.setHex(0x38bdf8);
          ledMat.emissive.setHex(0x0284c7);
          ledMat.emissiveIntensity = 0.9;
        }

        sonarTimer += dt;
        if (sonarTimer >= beepInterval) {
          sonarTimer = 0;
          soundEngine.playSonarBeep(proximity);
        }

        hudSyncAccum += dt;
        if (hudSyncAccum >= 0.1) {
          hudSyncAccum = 0;
          setNearestDist(Math.max(1, Math.round(minDist)));
          setSignalZone(zone);
          setSignalStrength(Math.round(proximity * 100));
          setCanDigSpotId(minDist <= 3.5 ? closestSpot.id : null);
        }
      } else if (!closestSpot) {
        setCanDigSpotId(null);
      }

      particles.update(dt);
      envRig.updateShadowTarget(player.x, player.y, player.z);

      // Elevated coastal explorer camera
      const camDist = 10.8;
      const camH = 6.8;
      camera.position.x += (player.x + Math.sin(camYaw) * camDist - camera.position.x) * Math.min(1, dt * 8);
      camera.position.y += (player.y + camH - camera.position.y) * Math.min(1, dt * 8);
      camera.position.z += (player.z + Math.cos(camYaw) * camDist - camera.position.z) * Math.min(1, dt * 8);
      camera.lookAt(player.x, player.y + 1.1, player.z);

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

          {/* Metal Detector Signal + Progress Bar + Chest Progress Strip */}
          <div className="flex flex-col items-center gap-1 rounded-2xl border border-white/15 bg-slate-950/88 px-3.5 py-1.5 text-xs font-black text-white shadow-xl backdrop-blur-md">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex items-center gap-1 text-amber-300">
                <Compass className="h-4 w-4" />
                Baús: {openedCount}/{TOTAL_CHESTS}
              </span>
              <span className="h-3.5 w-px bg-white/15" />
              <span
                className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-xs font-black ${
                  signalZone === 'on_top'
                    ? 'bg-emerald-500/30 text-emerald-300 animate-pulse'
                    : signalZone === 'hot'
                      ? 'bg-orange-500/25 text-orange-300'
                      : signalZone === 'warm'
                        ? 'bg-amber-500/25 text-amber-300'
                        : 'bg-sky-500/20 text-sky-300'
                }`}
              >
                {openedCount >= TOTAL_CHESTS
                  ? '🏆 Completo!'
                  : signalZone === 'on_top'
                    ? `🟢 Em Cima! ${nearestDist}m`
                    : signalZone === 'hot'
                      ? `🟠 Quente! ${nearestDist}m`
                      : signalZone === 'warm'
                        ? `🟡 Morno · ${nearestDist}m`
                        : `🔵 Frio · ${nearestDist}m`}
              </span>
              {isXpBoostActive(student.id) && (
                <span className="hidden sm:inline rounded-md bg-pink-500/25 px-1.5 py-0.5 text-[10px] font-black text-pink-300">
                  🔥 2x XP
                </span>
              )}
            </div>
            {openedCount < TOTAL_CHESTS && (
              <div className="flex w-full items-center gap-2">
                <span className="text-[9px] font-extrabold uppercase tracking-wider text-slate-400">
                  Detector
                </span>
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-800">
                  <div
                    className={`h-full rounded-full transition-all duration-150 ${
                      signalZone === 'on_top'
                        ? 'bg-emerald-400'
                        : signalZone === 'hot'
                          ? 'bg-orange-400'
                          : signalZone === 'warm'
                            ? 'bg-amber-400'
                            : 'bg-sky-400'
                    }`}
                    style={{ width: `${Math.max(8, signalStrength)}%` }}
                  />
                </div>
              </div>
            )}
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

        {/* Relics Strip */}
        {collectedRelics.length > 0 && !finished && (
          <div className="mx-auto flex flex-wrap items-center justify-center gap-1.5 rounded-xl border border-amber-400/35 bg-slate-950/80 px-3 py-1 text-[11px] font-bold text-amber-200 shadow-lg backdrop-blur-md">
            <span>Relíquias:</span>
            {collectedRelics.map((r, idx) => (
              <span
                key={idx}
                className="inline-flex items-center gap-1 rounded-md bg-amber-500/15 px-1.5 py-0.5"
              >
                <span>{r.emoji}</span>
                <span className="hidden sm:inline">{r.name}</span>
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Safe-Zone DIG CHEST Button (appears when within 3.5m of buried chest) */}
      {canDigSpotId !== null && !vaultSpot && !finished && (
        <div
          style={{
            bottom: 'calc(118px + env(safe-area-inset-bottom))',
            right: '104px',
          }}
          className="pointer-events-auto fixed z-[60]"
        >
          <button
            type="button"
            onClick={() => {
              digRequestSpotRef.current = canDigSpotId;
            }}
            className="flex min-h-[54px] items-center gap-2 rounded-2xl border-2 border-amber-200 bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-400 px-5 py-3 font-display text-sm font-black text-slate-950 shadow-2xl animate-bounce active:scale-95"
          >
            <Pickaxe className="h-5 w-5 stroke-[2.6]" />
            <span>⛏️ Cavar Baú</span>
          </button>
        </div>
      )}

      {/* Mobile Joystick + Safe-Zone Jump Button */}
      {!vaultSpot && !finished && (
        <MobileControls
          inputRef={mobileInputRef}
          onRotateCameraStep={() => {
            mobileInputRef.current.cameraYawDelta += Math.PI / 4;
          }}
        />
      )}

      {/* 3-Digit Numeric Padlock Vault Modal */}
      {vaultSpot && (
        <div className="fixed inset-0 z-[85] flex items-center justify-center bg-slate-950/80 p-3 backdrop-blur-md">
          <div className="w-full max-w-md rounded-3xl border border-amber-400/50 bg-gradient-to-b from-slate-900 to-slate-950 p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-amber-400/20 text-2xl ring-1 ring-amber-300/50">
                  {vaultSpot.relicEmoji}
                </span>
                <div>
                  <h2 className="font-display text-lg font-black text-white leading-tight">
                    Cofre do Tesouro #{vaultSpot.id + 1}
                  </h2>
                  <p className="text-[11px] font-bold text-amber-300">
                    Relíquia: {vaultSpot.relicName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setVaultSpot(null)}
                className="rounded-xl border border-white/15 bg-slate-800 px-3 py-1.5 text-xs font-bold text-slate-300 hover:bg-slate-700"
              >
                Fechar
              </button>
            </div>

            {/* 3 Rotatable Numeric Dials (0-9) */}
            <div className="grid grid-cols-3 gap-3 rounded-2xl border border-amber-400/30 bg-slate-950/85 p-3">
              {([0, 1, 2] as const).map((idx) => (
                <div key={idx} className="flex flex-col items-center gap-1.5">
                  <span className="text-[10px] font-black uppercase tracking-wider text-amber-300">
                    {idx + 1}º Dígito
                  </span>
                  <button
                    type="button"
                    onClick={() => spinDial(idx, 1)}
                    className="flex h-9 w-full items-center justify-center rounded-xl bg-slate-800 text-amber-300 hover:bg-slate-700 active:scale-95"
                    aria-label={`Aumentar ${idx + 1}º dígito`}
                  >
                    <ChevronUp className="h-5 w-5 stroke-[3]" />
                  </button>
                  <div className="flex h-14 w-full items-center justify-center rounded-xl border-2 border-amber-400/70 bg-slate-900 font-mono text-3xl font-black text-white shadow-inner">
                    {dials[idx]}
                  </div>
                  <button
                    type="button"
                    onClick={() => spinDial(idx, -1)}
                    className="flex h-9 w-full items-center justify-center rounded-xl bg-slate-800 text-amber-300 hover:bg-slate-700 active:scale-95"
                    aria-label={`Diminuir ${idx + 1}º dígito`}
                  >
                    <ChevronDown className="h-5 w-5 stroke-[3]" />
                  </button>
                </div>
              ))}
            </div>

            {/* 3 Chained BNCC Clues */}
            <div className="space-y-1.5 rounded-2xl border border-white/10 bg-slate-900/90 p-3">
              <p className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-sky-300">
                <Sparkles className="h-3.5 w-3.5" />
                Pistas do Cadeado Numérico
              </p>
              {vaultSpot.clues.map((c, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between gap-2 rounded-xl bg-slate-950/75 px-3 py-2 text-xs font-bold text-slate-100"
                >
                  <span className="text-amber-300 font-black">{idx + 1}º Dígito:</span>
                  <span className="text-right font-extrabold text-white">{c.clue}</span>
                </div>
              ))}
            </div>

            {vaultError && (
              <p className="rounded-xl border border-rose-400/50 bg-rose-950/75 px-3 py-2 text-center text-xs font-black text-rose-200">
                {vaultError}
              </p>
            )}

            <button
              type="button"
              onClick={handleTryUnlockVault}
              className="flex w-full min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-400 to-teal-400 px-5 py-3 font-display text-sm font-black text-slate-950 shadow-xl hover:brightness-105 active:scale-[0.98]"
            >
              <Unlock className="h-4 w-4 stroke-[2.8]" />
              <span>DESTRAVAR CADEADO ({dials.join('')})</span>
            </button>
          </div>
        </div>
      )}

      {/* Expedition Complete Victory Modal */}
      {finished && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-md">
          <div className="w-full max-w-md rounded-3xl border border-amber-400/50 bg-slate-900 p-6 text-center shadow-2xl space-y-4">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-400/20 text-4xl ring-2 ring-amber-300/50">
              🏴‍☠️
            </div>
            <div>
              <h2 className="font-display text-2xl font-black text-white">
                Expedição Concluída!
              </h2>
              <p className="mt-1 text-sm text-slate-300">
                Você desenterrou e destravou todos os{' '}
                <strong className="text-amber-300">5 Baús das Dunas de Ajuruteua</strong>!
              </p>
            </div>

            {/* All 5 Relics Collected */}
            <div className="flex flex-wrap justify-center gap-1.5 rounded-2xl border border-white/10 bg-slate-950/70 p-3">
              {collectedRelics.map((r, i) => (
                <span
                  key={i}
                  className="inline-flex items-center gap-1 rounded-xl border border-amber-400/35 bg-amber-500/15 px-2.5 py-1 text-xs font-bold text-amber-200"
                >
                  <span>{r.emoji}</span>
                  <span>{r.name}</span>
                </span>
              ))}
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
                <Lock className="mx-auto h-4 w-4 text-emerald-400" />
                <p className="mt-1 font-display text-lg font-black text-emerald-300">
                  5/5
                </p>
                <p className="text-[10px] font-bold text-slate-400">Cofres</p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  setOpenedCount(0);
                  setCollectedRelics([]);
                  setSessionStats({ xp: 0, coins: 0, streak: 0 });
                  setFinished(false);
                  setRestartTick((t) => t + 1);
                }}
                className="flex min-h-[46px] items-center justify-center gap-1.5 rounded-2xl bg-amber-400 px-4 py-2.5 text-sm font-black text-slate-950 hover:bg-amber-300"
              >
                <RotateCcw className="h-4 w-4" />
                Nova Caçada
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
