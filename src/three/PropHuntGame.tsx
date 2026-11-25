import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  ArrowLeft,
  Bot,
  Check,
  CheckCircle2,
  Coins,
  Copy,
  Crown,
  Eye,
  Globe,
  KeyRound,
  Lock,
  Play,
  Radio,
  RotateCcw,
  Search,
  Sparkles,
  Timer,
  Trophy,
  Unlock,
  Users,
  Volume2,
  VolumeX,
  Wind,
  Zap,
} from 'lucide-react';
import type { MathQuestion, StudentProfile, TowerDifficulty } from '../types/game';
import { createAvatarRig, animateAvatarRig, type AvatarRig } from '../game/avatarBuilder';
import { getQuestionsForMode } from '../data/questionEngine';
import { soundEngine } from '../audio/soundEngine';
import { MobileControls, type MobileInputState } from '../components/MobileControls';
import {
  createPbrRenderer,
  disposeSceneResources,
  getGraphicsQuality,
  ParticlePool,
  setupTropicalEnvironment,
} from './graphicsEngine';
import { createTiledPbrTextures } from './textureFactory';
import { logQuestionAttempt } from '../services/researchTelemetry';
import { getSupabaseClient } from '../services/storageService';
import { isXpBoostActive } from '../data/dailyWheel';
import { generateBragancaBots } from '../services/botSimulator';
import { generatePrivateRoomCode } from '../services/multiplayerService';

interface PropHuntGameProps {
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

type PropKind = 'paneiro_acai' | 'cone' | 'banquinho' | 'vaso' | 'barril' | 'caixote';
type PlayerRole = 'prop' | 'seeker';
type MatchMode = 'bots' | 'multiplayer';

interface PropCatalogItem {
  kind: PropKind;
  label: string;
}

const PROP_CATALOG: PropCatalogItem[] = [
  { kind: 'paneiro_acai', label: 'Paneiro de Açaí' },
  { kind: 'cone', label: 'Cone de Trânsito' },
  { kind: 'banquinho', label: 'Banquinho' },
  { kind: 'vaso', label: 'Vaso de Planta' },
  { kind: 'barril', label: 'Barril de Madeira' },
  { kind: 'caixote', label: 'Caixote da Feira' },
];

interface InteractiveSceneProp {
  id: string;
  kind: PropKind;
  label: string;
  x: number;
  z: number;
  mesh: THREE.Group;
}

interface BotPropAgent {
  id: string;
  name: string;
  kind: PropKind;
  label: string;
  x: number;
  z: number;
  rotY: number;
  caught: boolean;
  mesh: THREE.Group;
  wigglePhase: number;
}

interface RemotePeerState {
  id: string;
  name: string;
  role: PlayerRole;
  propKind: PropKind | null;
  x: number;
  z: number;
  rotY: number;
  caught: boolean;
  updatedAt: number;
}

const MATCH_TOTAL_SEC = 120;
const PREP_PHASE_SEC = 15;
const ARENA_HALF = 21.5;

function buildPropMesh(kind: PropKind): THREE.Group {
  const g = new THREE.Group();
  if (kind === 'paneiro_acai') {
    const basketMat = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.85 });
    const acaiMat = new THREE.MeshStandardMaterial({ color: 0x3b0764, roughness: 0.35, metalness: 0.15 });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.42, 0.86, 12), basketMat);
    body.position.y = 0.43;
    body.castShadow = true;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.06, 8, 16), basketMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.86;
    const berries = new THREE.Mesh(new THREE.SphereGeometry(0.5, 10, 8), acaiMat);
    berries.scale.set(1, 0.42, 1);
    berries.position.y = 0.82;
    g.add(body, rim, berries);
  } else if (kind === 'cone') {
    const orangeMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.4 });
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35 });
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.12, 0.85), orangeMat);
    base.position.y = 0.06;
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.36, 1.05, 12), orangeMat);
    cone.position.y = 0.6;
    cone.castShadow = true;
    const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.25, 0.24, 12), whiteMat);
    stripe.position.y = 0.64;
    g.add(base, cone, stripe);
  } else if (kind === 'banquinho') {
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.78 });
    const seat = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.16, 0.65), woodMat);
    seat.position.y = 0.62;
    seat.castShadow = true;
    const legGeo = new THREE.BoxGeometry(0.14, 0.62, 0.55);
    const legL = new THREE.Mesh(legGeo, woodMat);
    legL.position.set(-0.56, 0.31, 0);
    const legR = new THREE.Mesh(legGeo, woodMat);
    legR.position.set(0.56, 0.31, 0);
    g.add(seat, legL, legR);
  } else if (kind === 'vaso') {
    const potMat = new THREE.MeshStandardMaterial({ color: 0xc2410c, roughness: 0.75 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.65 });
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.36, 0.76, 10), potMat);
    pot.position.y = 0.38;
    pot.castShadow = true;
    const bush1 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.55, 0), leafMat);
    bush1.position.y = 1.02;
    const bush2 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.38, 0), leafMat);
    bush2.position.set(0.24, 1.24, 0.15);
    g.add(pot, bush1, bush2);
  } else if (kind === 'barril') {
    const barrelMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.8 });
    const hoopMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.4, metalness: 0.6 });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.48, 1.15, 14), barrelMat);
    body.position.y = 0.58;
    body.castShadow = true;
    const h1 = new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.04, 8, 16), hoopMat);
    h1.rotation.x = Math.PI / 2;
    h1.position.y = 0.32;
    const h2 = h1.clone();
    h2.position.y = 0.86;
    g.add(body, h1, h2);
  } else {
    // caixote
    const crateMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.8 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.85 });
    const box = new THREE.Mesh(new THREE.BoxGeometry(1.05, 1.05, 1.05), crateMat);
    box.position.y = 0.53;
    box.castShadow = true;
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.18, 1.1), trimMat);
    frame.position.y = 0.53;
    g.add(box, frame);
  }
  return g;
}

export function PropHuntGame({
  student,
  worldId,
  difficulty,
  muted,
  onToggleMute,
  onProgressEvent,
  onExit,
}: PropHuntGameProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const mobileInputRef = useRef<MobileInputState>({
    moveX: 0,
    moveY: 0,
    jumpPressed: false,
    cameraYawDelta: 0,
  });

  // Pre-match Lobby State (Manual Host Start + Guest Ready + Synchronized 3-2-1-VAI!)
  const [screen, setScreen] = useState<'lobby' | 'waiting' | 'playing' | 'finished'>('lobby');
  const [selectedRole, setSelectedRole] = useState<PlayerRole>('prop');
  const [matchMode, setMatchMode] = useState<MatchMode>('bots');
  const [roomCode, setRoomCode] = useState('PUBLIC');
  const [isRoomCreator, setIsRoomCreator] = useState(false);
  const [roomCodeInput, setRoomCodeInput] = useState('');
  const [fillWithBots, setFillWithBots] = useState(true);
  const [myReady, setMyReady] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [syncTargetMs, setSyncTargetMs] = useState<number | null>(null);
  const [syncDisplay, setSyncDisplay] = useState<'3' | '2' | '1' | 'VAI!' | null>(null);
  const [lobbyHumans, setLobbyHumans] = useState<
    { id: string; name: string; school: string; isHost?: boolean; ready?: boolean; joinedAt: number }[]
  >([]);
  const [restartTick, setRestartTick] = useState(0);
  const propLobbyBridgeRef = useRef<{
    setReady: (ready: boolean) => void;
    triggerSyncStart: () => void;
  } | null>(null);
  const lastSyncBeepRef = useRef<string | null>(null);

  // Live HUD State
  const [timeLeft, setTimeLeft] = useState(MATCH_TOTAL_SEC);
  const [isPrepPhase, setIsPrepPhase] = useState(true);
  const [disguiseLabel, setDisguiseLabel] = useState<string | null>(null);
  const [positionLocked, setPositionLocked] = useState(false);
  const [nearbyPropLabel, setNearbyPropLabel] = useState<string | null>(null);
  const [propsAlive, setPropsAlive] = useState(4);
  const [propsTotal, setPropsTotal] = useState(4);
  const [radarActiveSec, setRadarActiveSec] = useState(0);
  const [powerCooldownSec, setPowerCooldownSec] = useState(0);
  const [onlinePeerCount, setOnlinePeerCount] = useState(1);
  const [toast, setToast] = useState<{ text: string; tone: 'good' | 'bad' | 'info' } | null>(null);

  // BNCC Power Question Modal
  const [activeQuestion, setActiveQuestion] = useState<MathQuestion | null>(null);
  const questionStartMsRef = useRef<number>(0);
  const questionsPoolRef = useRef<MathQuestion[]>([]);
  const questionCursorRef = useRef<number>(0);

  const [summary, setSummary] = useState({
    victory: false,
    xp: 0,
    coins: 0,
    captured: 0,
    questionsRight: 0,
    survivedSec: 0,
  });

  // Action trigger refs between React HUD buttons and 3D tick loop
  const morphActionRef = useRef(false);
  const investigateActionRef = useRef(false);
  const positionLockedRef = useRef(false);
  positionLockedRef.current = positionLocked;
  const triggerSmokeRewardRef = useRef(false);
  const triggerRadarRewardRef = useRef(false);
  const questionOpenRef = useRef(false);
  questionOpenRef.current = Boolean(activeQuestion);

  const progressCbRef = useRef(onProgressEvent);
  progressCbRef.current = onProgressEvent;
  const studentRef = useRef(student);
  studentRef.current = student;

  const rewardMult =
    difficulty === 'gold' ? 1.5 : difficulty === 'silver' ? 1.25 : 1.0;

  const showToast = (text: string, tone: 'good' | 'bad' | 'info' = 'info') => {
    setToast({ text, tone });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 2800);
  };

  const openMathPowerQuestion = () => {
    if (powerCooldownSec > 0 || activeQuestion) return;
    if (questionsPoolRef.current.length === 0) {
      questionsPoolRef.current = getQuestionsForMode(worldId, 'obby', 16, student.id);
    }
    const q =
      questionsPoolRef.current[
        questionCursorRef.current % questionsPoolRef.current.length
      ];
    questionCursorRef.current += 1;
    questionStartMsRef.current = performance.now();
    setActiveQuestion(q);
    soundEngine.playClick();
  };

  const handleAnswerPowerQuestion = (optionIdx: number) => {
    if (!activeQuestion) return;
    const isCorrect = optionIdx === activeQuestion.correctIndex;
    const responseMs = Math.max(300, Math.round(performance.now() - questionStartMsRef.current));

    void logQuestionAttempt({
      studentId: studentRef.current.id,
      school: studentRef.current.school,
      grade: studentRef.current.grade,
      worldId,
      gameMode: 'prop_hunt',
      bnccTopic: activeQuestion.topic,
      isCorrect,
      responseTimeMs: responseMs,
    });

    setActiveQuestion(null);

    if (isCorrect) {
      const xpGain = Math.round(28 * rewardMult);
      const coinsGain = Math.round(14 * rewardMult);
      progressCbRef.current({
        xpGain,
        coinsGain,
        answeredDelta: 1,
        correctDelta: 1,
        streak: 1,
      });

      if (selectedRole === 'prop') {
        triggerSmokeRewardRef.current = true;
        setPowerCooldownSec(8);
        soundEngine.playSmokePoof();
        showToast(`💨 Bomba de Fumaça ativada! +${xpGain} XP · Corra e mude de disfarce!`, 'good');
      } else {
        triggerRadarRewardRef.current = true;
        setRadarActiveSec(6);
        setPowerCooldownSec(8);
        soundEngine.playSonarBeep(0.95);
        showToast(`📡 Radar Sonoro ATIVO por 6s! Siga a seta luminosa! (+${xpGain} XP)`, 'good');
      }
    } else {
      soundEngine.playWrong();
      setPowerCooldownSec(4);
      progressCbRef.current({
        xpGain: 4,
        coinsGain: 2,
        answeredDelta: 1,
        correctDelta: 0,
        streak: 0,
      });
      showToast(`❌ Resposta incorreta! ${activeQuestion.explanation}`, 'bad');
    }
  };

  // Multiplayer Waiting Room Presence (NO AUTO-START! Host manual start + Synced 3-2-1-VAI!)
  useEffect(() => {
    if (screen !== 'waiting') return;

    type PropLobbyMember = {
      id: string;
      name: string;
      school: string;
      isHost?: boolean;
      ready?: boolean;
      joinedAt: number;
    };

    let currentLocal: PropLobbyMember = {
      id: student.id,
      name: student.name,
      school: student.school,
      isHost: isRoomCreator,
      ready: isRoomCreator,
      joinedAt: Date.now(),
    };
    setFillWithBots(true);
    setMyReady(isRoomCreator);
    setSyncTargetMs(null);
    setSyncDisplay(null);
    lastSyncBeepRef.current = null;

    const membersMap = new Map<string, PropLobbyMember>([[currentLocal.id, currentLocal]]);
    const emitMembers = () => {
      const sorted = Array.from(membersMap.values())
        .sort((a, b) => a.joinedAt - b.joinedAt)
        .slice(0, 6);
      setLobbyHumans(sorted);
    };
    emitMembers();

    const supabase = getSupabaseClient();
    const channelName = `prop_hunt_lobby_${roomCode.toUpperCase() || 'PUBLIC'}`;
    const ch = supabase
      ? supabase.channel(channelName, {
          config: { presence: { key: student.id }, broadcast: { self: false } },
        })
      : null;

    let bc: BroadcastChannel | null = null;
    let started = false;
    let countdownTimer: number | null = null;

    const launchPropHunt = () => {
      if (started) return;
      started = true;
      setSyncTargetMs(null);
      setSyncDisplay(null);
      setDisguiseLabel(null);
      setPositionLocked(false);
      soundEngine.playTurboBoost();
      setScreen('playing');
    };

    const scheduleSyncLaunch = (startAtMs: number) => {
      if (started || countdownTimer !== null) return;
      setSyncTargetMs(startAtMs);
      const waitMs = Math.max(0, Math.min(3500, startAtMs - Date.now()));
      countdownTimer = window.setTimeout(() => {
        countdownTimer = null;
        launchPropHunt();
      }, waitMs);
    };

    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      bc = new BroadcastChannel(channelName);
      bc.onmessage = (ev) => {
        const msg = ev.data as {
          type?: string;
          member?: PropLobbyMember;
          id?: string;
          startAtMs?: number;
        };
        if (!msg) return;
        if ((msg.type === 'ph:join' || msg.type === 'ph:ready') && msg.member) {
          membersMap.set(msg.member.id, msg.member);
          emitMembers();
          if (msg.type === 'ph:join' && msg.member.id !== currentLocal.id) {
            bc?.postMessage({ type: 'ph:ack', member: currentLocal });
          }
        } else if (msg.type === 'ph:ack' && msg.member) {
          membersMap.set(msg.member.id, msg.member);
          emitMembers();
        } else if (msg.type === 'ph:leave' && msg.id) {
          membersMap.delete(msg.id);
          emitMembers();
        } else if (msg.type === 'ph:countdown' && msg.startAtMs) {
          scheduleSyncLaunch(msg.startAtMs);
        }
      };
      bc.postMessage({ type: 'ph:join', member: currentLocal });
    }

    if (ch) {
      ch.on('presence', { event: 'sync' }, () => {
        const state = ch.presenceState<PropLobbyMember>();
        membersMap.clear();
        membersMap.set(currentLocal.id, currentLocal);
        Object.values(state).forEach((entries) => {
          entries.forEach((p) => {
            if (p && p.id && p.id !== currentLocal.id) {
              membersMap.set(p.id, {
                id: p.id,
                name: p.name,
                school: p.school,
                isHost: p.isHost,
                ready: p.ready,
                joinedAt: p.joinedAt || Date.now(),
              });
            }
          });
        });
        emitMembers();
      })
        .on('broadcast', { event: 'ph_countdown' }, ({ payload }) => {
          const p = payload as { startAtMs?: number };
          if (p?.startAtMs) {
            scheduleSyncLaunch(p.startAtMs);
          }
        })
        .subscribe(async (status) => {
          if (status === 'SUBSCRIBED') {
            await ch.track(currentLocal);
          }
        });
    }

    propLobbyBridgeRef.current = {
      setReady: (ready: boolean) => {
        currentLocal = { ...currentLocal, ready };
        membersMap.set(currentLocal.id, currentLocal);
        emitMembers();
        try {
          bc?.postMessage({ type: 'ph:ready', member: currentLocal });
        } catch {
          // Ignore
        }
        if (ch) {
          void ch.track(currentLocal).catch(() => {});
        }
      },
      triggerSyncStart: () => {
        const startAtMs = Date.now() + 3000;
        try {
          bc?.postMessage({ type: 'ph:countdown', startAtMs });
        } catch {
          // Ignore
        }
        if (ch) {
          void ch
            .send({
              type: 'broadcast',
              event: 'ph_countdown',
              payload: { startAtMs },
            })
            .catch(() => {});
        }
        scheduleSyncLaunch(startAtMs);
      },
    };

    return () => {
      propLobbyBridgeRef.current = null;
      if (countdownTimer !== null) {
        window.clearTimeout(countdownTimer);
      }
      if (bc) {
        try {
          bc.postMessage({ type: 'ph:leave', id: currentLocal.id });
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
  }, [screen, roomCode, isRoomCreator, student.id, student.name, student.school]);

  // Synchronized 3-2-1-VAI countdown visual tick for Prop Hunt lobby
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

  // Cooldown & Radar timer UI tick
  useEffect(() => {
    if (screen !== 'playing') return;
    const iv = window.setInterval(() => {
      setPowerCooldownSec((s) => Math.max(0, s - 1));
      setRadarActiveSec((s) => Math.max(0, s - 1));
    }, 1000);
    return () => window.clearInterval(iv);
  }, [screen]);

  // Main 3D Prop Hunt Scene
  useEffect(() => {
    if (screen !== 'playing') return;
    const container = mountRef.current;
    if (!container) return;

    questionsPoolRef.current = getQuestionsForMode(worldId, 'obby', 16, studentRef.current.id);
    questionCursorRef.current = 0;

    soundEngine.startBgm('plaza');
    const quality = getGraphicsQuality();
    const { renderer, preset } = createPbrRenderer(container, quality);

    const scene = new THREE.Scene();
    const envRig = setupTropicalEnvironment(scene, renderer, {
      fogColor: 0xcbe9fc,
      fogDensity: 0.0044,
      shadowFrustum: 34,
      quality,
    });

    const camera = new THREE.PerspectiveCamera(
      56,
      (container.clientWidth || window.innerWidth) /
        Math.max(1, container.clientHeight || window.innerHeight),
      0.2,
      320
    );

    const particles = new ParticlePool(180, quality);
    scene.add(particles.mesh);
    const maxAniso = Math.min(4, renderer.capabilities.getMaxAnisotropy());

    // =========================================================================
    // COMPACT BRAGANTINE VILLAGE & PLAZA ARENA (44 x 44) — HIGH-CONTRAST PBR FLOOR
    // =========================================================================
    const pavementPbr = createTiledPbrTextures('pavement', 11, 11, maxAniso);
    const floorMat = new THREE.MeshStandardMaterial({
      map: pavementPbr.map,
      bumpMap: pavementPbr.bumpMap,
      bumpScale: pavementPbr.bumpScale,
      color: 0x94a3b8, // tones cobblestone to crisp #334155/#475569 high-contrast slate
      roughness: 0.86,
      metalness: 0.06,
    });
    const floor = new THREE.Mesh(new THREE.BoxGeometry(46, 0.8, 46), floorMat);
    floor.position.set(0, -0.4, 0);
    floor.receiveShadow = true;
    scene.add(floor);

    // Central rustic dark stone compass medallion with golden rim
    const centerTileMat = new THREE.MeshStandardMaterial({
      map: pavementPbr.map,
      color: 0x475569,
      roughness: 0.78,
    });
    const centerTile = new THREE.Mesh(new THREE.CylinderGeometry(7.2, 7.5, 0.08, 28), centerTileMat);
    centerTile.position.y = 0.02;
    centerTile.receiveShadow = true;
    const centerGoldRim = new THREE.Mesh(
      new THREE.TorusGeometry(7.3, 0.14, 10, 36),
      new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.45, metalness: 0.35 })
    );
    centerGoldRim.rotation.x = Math.PI / 2;
    centerGoldRim.position.y = 0.07;
    scene.add(centerTile, centerGoldRim);

    // Wooden boardwalk walkways forming an axial cross across the plaza
    const walkwayWoodMat = new THREE.MeshStandardMaterial({
      color: 0x92400e,
      roughness: 0.82,
      metalness: 0.04,
    });
    const walkwayNS = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.06, 43.5), walkwayWoodMat);
    walkwayNS.position.set(0, 0.015, 0);
    walkwayNS.receiveShadow = true;
    const walkwayEW = new THREE.Mesh(new THREE.BoxGeometry(43.5, 0.06, 3.4), walkwayWoodMat);
    walkwayEW.position.set(0, 0.015, 0);
    walkwayEW.receiveShadow = true;
    scene.add(walkwayNS, walkwayEW);

    // 4 Green Grass Planter Beds framing the inner village quadrants
    const innerGrassPbr = createTiledPbrTextures('grass', 3, 3, maxAniso);
    const innerGrassMat = new THREE.MeshStandardMaterial({
      map: innerGrassPbr.map,
      bumpMap: innerGrassPbr.bumpMap,
      bumpScale: 0.04,
      color: 0x4ade80,
      roughness: 0.88,
    });
    const curbStoneMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.72 });
    const innerGrassPatches: [number, number, number, number][] = [
      [-12, -10, 7.4, 5.2],
      [12, -10, 7.4, 5.2],
      [-12, 10, 7.4, 5.2],
      [12, 10, 7.4, 5.2],
    ];
    for (const [gx, gz, gw, gd] of innerGrassPatches) {
      const curb = new THREE.Mesh(new THREE.BoxGeometry(gw + 0.45, 0.09, gd + 0.45), curbStoneMat);
      curb.position.set(gx, 0.03, gz);
      curb.receiveShadow = true;
      const patch = new THREE.Mesh(new THREE.BoxGeometry(gw, 0.11, gd), innerGrassMat);
      patch.position.set(gx, 0.04, gz);
      patch.receiveShadow = true;
      scene.add(curb, patch);
    }

    // Perimeter colonial low walls (stone base + warm stucco top)
    const wallColors = [0xfef08a, 0x93c5fd, 0xfca5a5, 0x86efac, 0xfdba74, 0xc4b5fd];
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x9a3412, roughness: 0.75 });
    const wallMatBase = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.8 });
    const wallTrimMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.65 });

    const borderSegs: [number, number, number, number][] = [
      [0, -23, 46, 1.4],
      [0, 23, 46, 1.4],
      [-23, 0, 1.4, 46],
      [23, 0, 1.4, 46],
    ];
    for (const [bx, bz, bw, bd] of borderSegs) {
      const wMesh = new THREE.Mesh(new THREE.BoxGeometry(bw, 2.6, bd), wallMatBase);
      wMesh.position.set(bx, 1.3, bz);
      wMesh.receiveShadow = true;
      const wCap = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.18, 0.25, bd + 0.18), wallTrimMat);
      wCap.position.set(bx, 2.7, bz);
      scene.add(wMesh, wCap);
    }

    // =========================================================================
    // 200m+ CONTINUOUS SURROUNDING BRAGANÇA WORLD (ZERO FLOATING ARENA!)
    // =========================================================================
    const outerGrassPbr = createTiledPbrTextures('grass', 36, 36, maxAniso);
    const outerGround = new THREE.Mesh(
      new THREE.PlaneGeometry(440, 440),
      new THREE.MeshStandardMaterial({
        map: outerGrassPbr.map,
        bumpMap: outerGrassPbr.bumpMap,
        bumpScale: 0.05,
        color: 0x22c55e,
        roughness: 0.92,
      })
    );
    outerGround.rotation.x = -Math.PI / 2;
    outerGround.position.y = -0.32;
    outerGround.receiveShadow = true;
    scene.add(outerGround);

    // Outer asphalt perimeter road circling the village walls
    const asphaltPbr = createTiledPbrTextures('asphalt', 12, 12, maxAniso);
    const outerRoadMat = new THREE.MeshStandardMaterial({
      map: asphaltPbr.map,
      bumpMap: asphaltPbr.bumpMap,
      bumpScale: 0.05,
      color: 0x475569,
      roughness: 0.85,
    });
    const outerRoadRing: [number, number, number, number][] = [
      [0, -30, 74, 11],
      [0, 30, 74, 11],
      [-30, 0, 11, 74],
      [30, 0, 11, 74],
    ];
    for (const [rx, rz, rw, rd] of outerRoadRing) {
      const rMesh = new THREE.Mesh(new THREE.BoxGeometry(rw, 0.16, rd), outerRoadMat);
      rMesh.position.set(rx, -0.22, rz);
      rMesh.receiveShadow = true;
      scene.add(rMesh);
    }

    // Rio Caeté animated river wrapping North & West horizon beyond the town
    const riverPbr = createTiledPbrTextures('mangroveWater', 26, 12, maxAniso);
    const riverWaterMat = new THREE.MeshStandardMaterial({
      map: riverPbr.map,
      bumpMap: riverPbr.bumpMap,
      bumpScale: 0.08,
      color: 0x0e7490,
      roughness: 0.25,
      metalness: 0.25,
    });
    const northRiver = new THREE.Mesh(new THREE.PlaneGeometry(420, 125), riverWaterMat);
    northRiver.rotation.x = -Math.PI / 2;
    northRiver.position.set(0, -0.18, -112);
    const westRiver = new THREE.Mesh(new THREE.PlaneGeometry(125, 360), riverWaterMat);
    westRiver.rotation.x = -Math.PI / 2;
    westRiver.position.set(-116, -0.18, 25);
    scene.add(northRiver, westRiver);

    // Bobbing Bragança Voadeira boats on Rio Caeté
    const outerBoats: { group: THREE.Group; phase: number; baseY: number }[] = [];
    const boatHullPalette = [0x0284c7, 0xdc2626, 0x16a34a, 0xf59e0b];
    const boatSpots: [number, number, number][] = [
      [-32, -68, 0.15],
      [8, -74, -0.2],
      [44, -66, 0.1],
      [-72, -18, 1.45],
      [-76, 26, 1.7],
    ];
    boatSpots.forEach(([bx, bz, rot], idx) => {
      const bg = new THREE.Group();
      bg.position.set(bx, 0.02, bz);
      bg.rotation.y = rot;
      const hull = new THREE.Mesh(
        new THREE.BoxGeometry(6.0, 0.8, 2.0),
        new THREE.MeshStandardMaterial({ color: boatHullPalette[idx % boatHullPalette.length], roughness: 0.45 })
      );
      const canopy = new THREE.Mesh(
        new THREE.BoxGeometry(2.6, 0.15, 1.6),
        new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 })
      );
      canopy.position.set(0, 1.4, 0);
      bg.add(hull, canopy);
      scene.add(bg);
      outerBoats.push({ group: bg, phase: idx * 1.3, baseY: 0.02 });
    });

    // Colorful Colonial Bragança Townhouses surrounding ALL 4 sides beyond the outer road
    const outerWindowMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.25 });
    const outerHouseCoords: [number, number, number, number, number][] = [];
    for (let i = -3; i <= 3; i++) {
      outerHouseCoords.push([i * 12, -41.5, 8.6, 6.8 + (Math.abs(i) % 3) * 1.1, 6.2]);
      outerHouseCoords.push([i * 12, 41.5, 8.6, 6.5 + ((Math.abs(i) + 1) % 3) * 1.2, 6.2]);
      if (Math.abs(i) <= 2) {
        outerHouseCoords.push([41.5, i * 12.5, 6.4, 7.2 + (Math.abs(i) % 2) * 1.4, 8.8]);
        outerHouseCoords.push([-41.5, i * 12.5, 6.4, 6.6 + ((Math.abs(i) + 1) % 2) * 1.4, 8.8]);
      }
    }
    outerHouseCoords.forEach(([hx, hz, hw, hh, hd], idx) => {
      const hg = new THREE.Group();
      hg.position.set(hx, -0.25, hz);
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(hw, hh, hd),
        new THREE.MeshStandardMaterial({
          color: wallColors[idx % wallColors.length],
          roughness: 0.72,
        })
      );
      body.position.y = hh / 2;
      const roof = new THREE.Mesh(
        new THREE.ConeGeometry(Math.max(hw, hd) * 0.74, 2.5, 4),
        roofMat
      );
      roof.rotation.y = Math.PI / 4;
      roof.position.y = hh + 1.25;
      const win = new THREE.Mesh(
        new THREE.BoxGeometry(hw * 0.55, 1.5, hd + 0.14),
        outerWindowMat
      );
      win.position.y = hh * 0.58;
      hg.add(body, roof, win);
      scene.add(hg);
    });

    // Dense Mangrove Forest & Coconut Palms around the 200m horizon via InstancedMesh (4 draw calls)
    const treePlacements: { x: number; z: number; scale: number; isPalm: boolean }[] = [];
    for (let i = 0; i < 145; i++) {
      const ang = (i * 2.39996) % (Math.PI * 2);
      const dist = 50 + ((i * 19.7) % 125);
      const tx = Math.cos(ang) * dist;
      const tz = Math.sin(ang) * dist;
      // Keep out of deep Rio Caeté channel
      if (tz < -56 || tx < -56) continue;
      treePlacements.push({
        x: tx,
        z: tz,
        scale: 0.85 + (i % 5) * 0.16,
        isPalm: i % 2 === 0,
      });
    }
    const trunkGeo = new THREE.CylinderGeometry(0.22, 0.38, 6.8, 7);
    const trunkMatOuter = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.88 });
    const palmCrownGeo = new THREE.DodecahedronGeometry(2.4, 0);
    const palmCrownMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.68 });
    const bushGeo = new THREE.DodecahedronGeometry(2.8, 0);
    const bushMat = new THREE.MeshStandardMaterial({ color: 0x166534, roughness: 0.76 });

    const trunksInst = new THREE.InstancedMesh(trunkGeo, trunkMatOuter, treePlacements.length);
    const crownsInst = new THREE.InstancedMesh(palmCrownGeo, palmCrownMat, treePlacements.length);
    const bushesInst = new THREE.InstancedMesh(bushGeo, bushMat, treePlacements.length);
    const treeDummy = new THREE.Object3D();

    treePlacements.forEach((tp, idx) => {
      if (tp.isPalm) {
        treeDummy.position.set(tp.x, 3.2 * tp.scale - 0.25, tp.z);
        treeDummy.rotation.set(0, idx * 0.8, 0.06);
        treeDummy.scale.set(tp.scale, tp.scale, tp.scale);
        treeDummy.updateMatrix();
        trunksInst.setMatrixAt(idx, treeDummy.matrix);

        treeDummy.position.set(tp.x, 6.8 * tp.scale - 0.25, tp.z);
        treeDummy.scale.set(tp.scale * 1.25, tp.scale * 0.56, tp.scale * 1.25);
        treeDummy.updateMatrix();
        crownsInst.setMatrixAt(idx, treeDummy.matrix);

        treeDummy.scale.set(0, 0, 0);
        treeDummy.updateMatrix();
        bushesInst.setMatrixAt(idx, treeDummy.matrix);
      } else {
        treeDummy.position.set(tp.x, 1.8 * tp.scale - 0.25, tp.z);
        treeDummy.rotation.set(0, idx * 1.1, 0);
        treeDummy.scale.set(tp.scale * 1.1, tp.scale * 0.9, tp.scale * 1.1);
        treeDummy.updateMatrix();
        bushesInst.setMatrixAt(idx, treeDummy.matrix);

        treeDummy.scale.set(0, 0, 0);
        treeDummy.updateMatrix();
        trunksInst.setMatrixAt(idx, treeDummy.matrix);
        crownsInst.setMatrixAt(idx, treeDummy.matrix);
      }
    });
    trunksInst.instanceMatrix.needsUpdate = true;
    crownsInst.instanceMatrix.needsUpdate = true;
    bushesInst.instanceMatrix.needsUpdate = true;
    scene.add(trunksInst, crownsInst, bushesInst);

    // 4 Açaí & Regional Stalls inside the Plaza (creating rich hiding corridors)
    const stallRoofColors = [0x7e22ce, 0x0284c7, 0x059669, 0xd97706];
    const stallCoords: [number, number, number][] = [
      [-12, -10, 0],
      [12, -10, Math.PI],
      [-12, 10, 0],
      [12, 10, Math.PI],
    ];
    const stallColliders: { x: number; z: number; hw: number; hd: number }[] = [];
    const postMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.8 });

    stallCoords.forEach(([sx, sz, rot], idx) => {
      const stall = new THREE.Group();
      stall.position.set(sx, 0, sz);
      stall.rotation.y = rot;
      const counter = new THREE.Mesh(
        new THREE.BoxGeometry(4.4, 1.15, 2.0),
        new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.75 })
      );
      counter.position.y = 0.58;
      counter.castShadow = preset.shadows;
      stall.add(counter);

      for (const px of [-2.0, 2.0]) {
        for (const pz of [-0.85, 0.85]) {
          const p = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 3.1, 8), postMat);
          p.position.set(px, 1.55, pz);
          stall.add(p);
        }
      }
      const canopy = new THREE.Mesh(
        new THREE.BoxGeometry(4.9, 0.35, 2.7),
        new THREE.MeshStandardMaterial({ color: stallRoofColors[idx], roughness: 0.5 })
      );
      canopy.position.y = 3.2;
      canopy.castShadow = preset.shadows;
      stall.add(canopy);
      scene.add(stall);
      stallColliders.push({ x: sx, z: sz, hw: 2.5, hd: 1.35 });
    });

    // Streetlamps & Decorative Red Crabs (Caranguejos de Bragança)
    const lampMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.4, metalness: 0.4 });
    const bulbMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfacc15, emissiveIntensity: 0.9 });
    for (const [lx, lz] of [[-6, -6], [6, -6], [-6, 6], [6, 6]]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 4.4, 8), lampMat);
      pole.position.set(lx, 2.2, lz);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 10), bulbMat);
      bulb.position.set(lx, 4.5, lz);
      scene.add(pole, bulb);
    }

    const crabMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.45 });
    const decoCrabs: THREE.Group[] = [];
    for (const [cx, cz] of [[-17, 0], [17, 2], [0, -17], [3, 17]]) {
      const crab = new THREE.Group();
      crab.position.set(cx, 0.25, cz);
      const shell = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8), crabMat);
      shell.scale.set(1.25, 0.65, 1.0);
      const clawL = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 8), crabMat);
      clawL.position.set(-0.52, 0.1, 0.32);
      const clawR = clawL.clone();
      clawR.position.x = 0.52;
      crab.add(shell, clawL, clawR);
      scene.add(crab);
      decoCrabs.push(crab);
    }

    // =========================================================================
    // INTERACTIVE VILLAGE PROPS (CAN BE COPIED AS DISGUISE!)
    // =========================================================================
    const interactiveProps: InteractiveSceneProp[] = [];
    const propPlacements: [PropKind, number, number, number][] = [
      ['paneiro_acai', -9.2, -10.2, 0.2],
      ['paneiro_acai', 9.2, 10.4, 1.1],
      ['paneiro_acai', -16.5, -14.5, 0.5],
      ['cone', -4.5, -14.5, 0],
      ['cone', 15.5, -3.5, 0],
      ['cone', -15.8, 4.5, 0],
      ['banquinho', 0, -9.8, 0],
      ['banquinho', 0, 9.8, Math.PI],
      ['banquinho', -17.5, -4.5, Math.PI / 2],
      ['vaso', -8.8, 0, 0],
      ['vaso', 8.8, 0, 0],
      ['vaso', 16.5, 15.5, 0],
      ['barril', -15.5, 14.8, 0],
      ['barril', 15.5, -14.8, 0],
      ['barril', -3.5, 15.2, 0],
      ['caixote', 6.5, -16.2, 0.3],
      ['caixote', -7.2, 16.5, -0.4],
      ['caixote', 17.8, 6.2, 0.2],
    ];

    propPlacements.forEach(([kind, px, pz, rot], i) => {
      const cat = PROP_CATALOG.find((c) => c.kind === kind)!;
      const mesh = buildPropMesh(kind);
      mesh.position.set(px, 0, pz);
      mesh.rotation.y = rot;
      scene.add(mesh);
      interactiveProps.push({
        id: `prop_${i}`,
        kind,
        label: cat.label,
        x: px,
        z: pz,
        mesh,
      });
    });

    // =========================================================================
    // LOCAL PLAYER (4-SLOT AVATAR + OPTIONAL MORPH PROP MODEL)
    // =========================================================================
    const st = studentRef.current;
    const localAvatar = createAvatarRig(
      st.avatarColor,
      st.equippedHat,
      st.equippedJersey ?? null,
      st.equippedBack ?? null,
      st.equippedAura ?? null
    );
    scene.add(localAvatar.root);

    let localDisguiseMesh: THREE.Group | null = null;
    let localDisguiseKind: PropKind | null = null;

    // 3D Sonar Pulse Ring & Guide Arrow (for Seeker Radar Power)
    const sonarRingMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
    });
    const sonarRing = new THREE.Mesh(new THREE.RingGeometry(0.8, 1.35, 32), sonarRingMat);
    sonarRing.rotation.x = -Math.PI / 2;
    sonarRing.position.y = 0.15;
    scene.add(sonarRing);

    const arrowMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.9,
    });
    const guideArrow = new THREE.Group();
    const arrowCone = new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.25, 8), arrowMat);
    arrowCone.rotation.x = Math.PI / 2;
    guideArrow.add(arrowCone);
    guideArrow.visible = false;
    scene.add(guideArrow);

    // =========================================================================
    // AI BOTS (SMART SEEKER WHEN PLAYER IS PROP, OR 4 HIDDEN BOT PROPS WHEN SEEKER)
    // =========================================================================
    const botProps: BotPropAgent[] = [];
    let botSeeker: {
      rig: AvatarRig;
      x: number;
      z: number;
      rotY: number;
      targetX: number;
      targetZ: number;
      scanTimer: number;
      blindedUntil: number;
    } | null = null;

    const hidingSpots: [number, number][] = [
      [-18.2, -17.5],
      [18.0, -16.8],
      [-18.5, 17.0],
      [17.8, 17.5],
      [-7.8, -17.2],
      [8.2, 16.5],
      [-15.2, -2.0],
      [15.2, 2.2],
    ];
    // Shuffle spots
    for (let i = hidingSpots.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [hidingSpots[i], hidingSpots[j]] = [hidingSpots[j], hidingSpots[i]];
    }

    const botCount = selectedRole === 'seeker' ? 4 : 3;
    const generatedBots = generateBragancaBots(
      botCount + 1,
      worldId,
      [studentRef.current.name],
      Date.now() + restartTick * 37
    );
    for (let i = 0; i < botCount; i++) {
      const cat = PROP_CATALOG[(i + Math.floor(Math.random() * PROP_CATALOG.length)) % PROP_CATALOG.length];
      const [bx, bz] = hidingSpots[i];
      const mesh = buildPropMesh(cat.kind);
      mesh.position.set(bx, 0, bz);
      mesh.rotation.y = Math.random() * Math.PI * 2;
      scene.add(mesh);
      botProps.push({
        id: generatedBots[i]?.id || `bot_prop_${i}`,
        name: generatedBots[i]?.name || `Bot ${i + 1}`,
        kind: cat.kind,
        label: cat.label,
        x: bx,
        z: bz,
        rotY: mesh.rotation.y,
        caught: false,
        mesh,
        wigglePhase: Math.random() * 10,
      });
    }

    if (selectedRole === 'prop') {
      const seekerBotProfile = generatedBots[botCount];
      const seekerRig = createAvatarRig(
        seekerBotProfile?.avatarColor || '#ef4444',
        seekerBotProfile?.equippedHat || 'hat_capacete_grau',
        seekerBotProfile?.equippedJersey || 'fantasia_cyber',
        seekerBotProfile?.equippedBack ?? null,
        'aura_raios'
      );
      seekerRig.root.position.set(0, 0, 0);
      scene.add(seekerRig.root);
      botSeeker = {
        rig: seekerRig,
        x: 0,
        z: 0,
        rotY: 0,
        targetX: 10,
        targetZ: -10,
        scanTimer: 0,
        blindedUntil: 0,
      };
    }

    const initialPropsCount = selectedRole === 'prop' ? botCount + 1 : botCount;
    setPropsTotal(initialPropsCount);
    setPropsAlive(initialPropsCount);

    // =========================================================================
    // OPTIONAL SUPABASE REALTIME MULTIPLAYER CHANNEL
    // =========================================================================
    const remotePeers = new Map<string, RemotePeerState>();
    const remotePeerMeshes = new Map<string, { group: THREE.Group; propKind: PropKind | null }>();
    const supabase = matchMode === 'multiplayer' ? getSupabaseClient() : null;
    const activeChannelName = `prop_hunt_room_${roomCode.toUpperCase() || 'PUBLIC'}`;
    const channel = supabase
      ? supabase.channel(activeChannelName, {
          config: { broadcast: { self: false } },
        })
      : null;

    if (channel) {
      channel
        .on('broadcast', { event: 'state' }, ({ payload }) => {
          const p = payload as RemotePeerState;
          if (!p || p.id === studentRef.current.id) return;
          remotePeers.set(p.id, { ...p, updatedAt: performance.now() });
          setOnlinePeerCount(1 + remotePeers.size);
        })
        .subscribe();
    }

    // =========================================================================
    // RUNTIME PLAYER PHYSICS & LOOP
    // =========================================================================
    const player = {
      x: selectedRole === 'prop' ? -4 : 0,
      y: 0,
      z: selectedRole === 'prop' ? 14 : 0,
      vx: 0,
      vy: 0,
      vz: 0,
      rotY: Math.PI,
      grounded: true,
      speedBoostUntil: 0,
    };
    let camYaw = 0;
    let remainingSec = MATCH_TOTAL_SEC;
    let radarUntilElapsed = 0;
    let sonarPulseProgress = 99;
    let capturedCount = 0;
    let playerCaught = false;
    let matchEnded = false;
    let sessionXp = 0;
    let sessionCoins = 0;
    let lastBroadcast = 0;
    let hudSyncAccum = 0;

    const keys: Record<string, boolean> = {};
    const onKeyDown = (e: KeyboardEvent) => {
      keys[e.code] = true;
      if (e.code === 'Space' && player.grounded && !questionOpenRef.current && !positionLockedRef.current) {
        player.vy = 10.6;
        player.grounded = false;
        soundEngine.playJump();
      }
      if (e.code === 'KeyE' && !questionOpenRef.current) {
        if (selectedRole === 'prop') morphActionRef.current = true;
        else investigateActionRef.current = true;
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

    const finishMatch = (victory: boolean) => {
      if (matchEnded) return;
      matchEnded = true;
      const survivedSec = Math.round(MATCH_TOTAL_SEC - Math.max(0, remainingSec));
      const bonusXp = victory ? Math.round(120 * rewardMult) : Math.round(35 * rewardMult);
      const bonusCoins = victory ? Math.round(60 * rewardMult) : Math.round(18 * rewardMult);
      sessionXp += bonusXp;
      sessionCoins += bonusCoins;

      if (victory) soundEngine.playFinishFanfare();
      else soundEngine.playTrapFall();

      progressCbRef.current({
        xpGain: bonusXp,
        coinsGain: bonusCoins,
        answeredDelta: 0,
        correctDelta: 0,
        streak: victory ? 3 : 0,
      });

      setSummary({
        victory,
        xp: sessionXp,
        coins: sessionCoins,
        captured: capturedCount,
        questionsRight: questionCursorRef.current,
        survivedSec,
      });
      setScreen('finished');
    };

    const applyMorphTo = (kind: PropKind, label: string) => {
      if (localDisguiseMesh) {
        scene.remove(localDisguiseMesh);
      }
      localDisguiseMesh = buildPropMesh(kind);
      localDisguiseMesh.position.set(player.x, player.y, player.z);
      localDisguiseMesh.rotation.y = player.rotY;
      scene.add(localDisguiseMesh);
      localAvatar.root.visible = false;
      localDisguiseKind = kind;
      setDisguiseLabel(label);
      soundEngine.playSmokePoof();
      particles.emitBurst(player.x, player.y + 0.9, player.z, 26, 0x38bdf8, 6.2, 0.28, 0.65);
      showToast(`🎭 Disfarçado de ${label}!`, 'good');
    };

    let rafId = 0;
    let lastTime = performance.now();
    let elapsed = 0;

    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      elapsed += dt;

      if (matchEnded) {
        particles.update(dt);
        renderer.render(scene, camera);
        return;
      }

      // Countdown
      remainingSec = Math.max(0, remainingSec - dt);
      const prepActive = remainingSec > MATCH_TOTAL_SEC - PREP_PHASE_SEC;
      if (remainingSec <= 0) {
        // Time expired: Props win if alive, Seeker loses if props remain
        finishMatch(selectedRole === 'prop' && !playerCaught);
        return;
      }

      // Handle Math Power Rewards
      if (triggerSmokeRewardRef.current) {
        triggerSmokeRewardRef.current = false;
        player.speedBoostUntil = elapsed + 4.5;
        setPositionLocked(false);
        positionLockedRef.current = false;
        particles.emitBurst(player.x, player.y + 1.0, player.z, 42, 0xe2e8f0, 7.5, 0.45, 1.1);
        if (botSeeker) {
          botSeeker.blindedUntil = elapsed + 5.0;
        }
      }
      if (triggerRadarRewardRef.current) {
        triggerRadarRewardRef.current = false;
        radarUntilElapsed = elapsed + 6.0;
        sonarPulseProgress = 0;
      }

      // Camera rotation step
      if (mobileInputRef.current.cameraYawDelta !== 0) {
        camYaw += mobileInputRef.current.cameraYawDelta;
        mobileInputRef.current.cameraYawDelta = 0;
      }

      // Movement (Seeker waits during first 15s prep phase; Prop locked cannot move)
      const seekerFrozenInPrep = selectedRole === 'seeker' && prepActive;
      const canMove = !questionOpenRef.current && !positionLockedRef.current && !seekerFrozenInPrep;

      if (canMove) {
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
          player.vy = 10.6;
          player.grounded = false;
          soundEngine.playJump();
        }
        const baseSpd = selectedRole === 'seeker' ? 10.6 : 10.0;
        const spd = elapsed < player.speedBoostUntil ? baseSpd * 1.45 : baseSpd;
        const sinY = Math.sin(camYaw);
        const cosY = Math.cos(camYaw);
        player.vx = (inX * cosY - inY * sinY) * spd;
        player.vz = (-inX * sinY - inY * cosY) * spd;

        const nextX = Math.max(-ARENA_HALF, Math.min(ARENA_HALF, player.x + player.vx * dt));
        const nextZ = Math.max(-ARENA_HALF, Math.min(ARENA_HALF, player.z + player.vz * dt));

        // Simple stall box collision
        let blocked = false;
        for (const c of stallColliders) {
          if (Math.abs(nextX - c.x) < c.hw && Math.abs(nextZ - c.z) < c.hd) {
            blocked = true;
            break;
          }
        }
        if (!blocked) {
          player.x = nextX;
          player.z = nextZ;
        }
      } else {
        player.vx = 0;
        player.vz = 0;
      }

      player.vy -= 26 * dt;
      player.y += player.vy * dt;
      if (player.y <= 0) {
        player.y = 0;
        player.vy = 0;
        player.grounded = true;
      }

      const horizSpd = Math.hypot(player.vx, player.vz);
      if (horizSpd > 0.35 && !positionLockedRef.current) {
        const targetRot = Math.atan2(player.vx, player.vz);
        let diff = targetRot - player.rotY;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        player.rotY += diff * Math.min(1, dt * 14);
      }

      // Sync local visual (avatar or disguised prop)
      localAvatar.root.position.set(player.x, player.y, player.z);
      localAvatar.root.rotation.y = player.rotY;
      animateAvatarRig(localAvatar, horizSpd, player.grounded, elapsed, dt);

      if (localDisguiseMesh) {
        localDisguiseMesh.position.set(player.x, player.y, player.z);
        localDisguiseMesh.rotation.y = player.rotY;
      }

      // Detect nearest interactive prop for morphing (when role === 'prop')
      let nearestProp: InteractiveSceneProp | null = null;
      let nearestPropDist = 3.4;
      for (const ip of interactiveProps) {
        const d = Math.hypot(player.x - ip.x, player.z - ip.z);
        if (d < nearestPropDist) {
          nearestPropDist = d;
          nearestProp = ip;
        }
      }

      if (morphActionRef.current) {
        morphActionRef.current = false;
        if (nearestProp) {
          applyMorphTo(nearestProp.kind, nearestProp.label);
        } else {
          // Allow random quick disguise if not next to a prop
          const fallback = PROP_CATALOG[Math.floor(Math.random() * PROP_CATALOG.length)];
          applyMorphTo(fallback.kind, fallback.label);
        }
      }

      // Seeker Investigate Action (checks hidden Bot Props within 3.8m)
      if (investigateActionRef.current) {
        investigateActionRef.current = false;
        if (seekerFrozenInPrep) {
          showToast('⏳ Aguarde o fim dos 15s de preparo para começar a caçada!', 'info');
        } else {
          particles.emitBurst(player.x, 1.1, player.z, 18, 0xfacc15, 5.5, 0.22, 0.45);
          let hitBot: BotPropAgent | null = null;
          for (const bp of botProps) {
            if (bp.caught) continue;
            if (Math.hypot(player.x - bp.x, player.z - bp.z) <= 3.9) {
              hitBot = bp;
              break;
            }
          }
          if (hitBot) {
            hitBot.caught = true;
            hitBot.mesh.visible = false;
            capturedCount += 1;
            const xpGain = Math.round(45 * rewardMult);
            const coinsGain = Math.round(22 * rewardMult);
            sessionXp += xpGain;
            sessionCoins += coinsGain;
            soundEngine.playCorrect();
            particles.emitBurst(hitBot.x, 1.0, hitBot.z, 36, 0x34d399, 8.0, 0.3, 0.75);
            progressCbRef.current({
              xpGain,
              coinsGain,
              answeredDelta: 0,
              correctDelta: 0,
              streak: capturedCount,
            });
            const aliveNow = botProps.filter((b) => !b.caught).length;
            setPropsAlive(aliveNow);
            showToast(`🎯 Pegou ${hitBot.name} disfarçado de ${hitBot.label}! (+${xpGain} XP)`, 'good');
            if (aliveNow === 0) {
              finishMatch(true);
              return;
            }
          } else {
            soundEngine.playWrong();
            showToast('🔍 Nada suspeito aqui! Use o 📡 Radar Sonoro para localizar!', 'bad');
          }
        }
      }

      // AI Seeker Patrol & Capture logic (when local player is Prop)
      if (botSeeker && !prepActive) {
        const blinded = elapsed < botSeeker.blindedUntil;
        const distToPlayer = Math.hypot(player.x - botSeeker.x, player.z - botSeeker.z);

        // Seeker notices moving/undisguised player easily; locked disguised player only at very close range
        const detectionRadius = !localDisguiseKind ? 16 : positionLockedRef.current ? 3.2 : 8.5;
        if (!blinded && distToPlayer < detectionRadius) {
          botSeeker.targetX = player.x;
          botSeeker.targetZ = player.z;
        } else if (Math.hypot(botSeeker.targetX - botSeeker.x, botSeeker.targetZ - botSeeker.z) < 2.2) {
          botSeeker.targetX = (Math.random() - 0.5) * 36;
          botSeeker.targetZ = (Math.random() - 0.5) * 36;
        }

        const dx = botSeeker.targetX - botSeeker.x;
        const dz = botSeeker.targetZ - botSeeker.z;
        const dLen = Math.max(0.01, Math.hypot(dx, dz));
        const aiSpd = blinded ? 2.5 : 6.8;
        botSeeker.x += (dx / dLen) * aiSpd * dt;
        botSeeker.z += (dz / dLen) * aiSpd * dt;
        botSeeker.rotY = Math.atan2(dx, dz);

        botSeeker.rig.root.position.set(botSeeker.x, 0, botSeeker.z);
        botSeeker.rig.root.rotation.y = botSeeker.rotY;
        animateAvatarRig(botSeeker.rig, aiSpd, true, elapsed, dt);

        // Capture check on local player
        const catchDist = !localDisguiseKind ? 2.1 : positionLockedRef.current ? 1.45 : 1.9;
        if (!blinded && distToPlayer < catchDist) {
          playerCaught = true;
          particles.emitBurst(player.x, 1.0, player.z, 34, 0xef4444, 7.5, 0.3, 0.7);
          finishMatch(false);
          return;
        }
      }

      // Subtle Bot Prop micro-wiggle when Radar is active (subtle clue!)
      const radarOn = elapsed < radarUntilElapsed;
      for (const bp of botProps) {
        if (bp.caught) continue;
        if (radarOn) {
          bp.mesh.position.y = Math.abs(Math.sin(elapsed * 8 + bp.wigglePhase)) * 0.16;
        } else {
          bp.mesh.position.y = 0;
        }
      }

      // Update 3D Sonar Ring & Directional Guide Arrow
      if (sonarPulseProgress < 1.0) {
        sonarPulseProgress += dt * 0.85;
        const sc = 1 + sonarPulseProgress * 22;
        sonarRing.position.set(player.x, 0.18, player.z);
        sonarRing.scale.set(sc, sc, 1);
        sonarRingMat.opacity = Math.max(0, 0.85 * (1 - sonarPulseProgress));
      } else {
        sonarRingMat.opacity = 0;
      }

      if (radarOn && selectedRole === 'seeker') {
        let closestBot: BotPropAgent | null = null;
        let minD = 999;
        for (const bp of botProps) {
          if (bp.caught) continue;
          const d = Math.hypot(bp.x - player.x, bp.z - player.z);
          if (d < minD) {
            minD = d;
            closestBot = bp;
          }
        }
        if (closestBot) {
          guideArrow.visible = true;
          guideArrow.position.set(player.x, 2.75 + Math.sin(elapsed * 6) * 0.14, player.z);
          guideArrow.lookAt(closestBot.x, 2.75, closestBot.z);
        } else {
          guideArrow.visible = false;
        }
      } else {
        guideArrow.visible = false;
      }

      // Decorative crabs subtle scurry + animated Rio Caeté river & boats
      decoCrabs.forEach((c, idx) => {
        c.rotation.y = Math.sin(elapsed * 1.4 + idx) * 0.5;
      });
      riverPbr.map.offset.x = (elapsed * 0.025) % 1;
      riverPbr.bumpMap.offset.x = (elapsed * 0.025) % 1;
      for (const ob of outerBoats) {
        ob.group.position.y = ob.baseY + Math.sin(elapsed * 2.1 + ob.phase) * 0.14;
        ob.group.rotation.z = Math.sin(elapsed * 1.6 + ob.phase) * 0.04;
      }

      // Broadcast multiplayer state at 10Hz
      if (channel && elapsed - lastBroadcast > 0.1) {
        lastBroadcast = elapsed;
        void channel.send({
          type: 'broadcast',
          event: 'state',
          payload: {
            id: studentRef.current.id,
            name: studentRef.current.name,
            role: selectedRole,
            propKind: localDisguiseKind,
            x: player.x,
            z: player.z,
            rotY: player.rotY,
            caught: playerCaught,
          },
        });
      }

      // Sync remote multiplayer peers in 3D
      for (const [peerId, peer] of remotePeers.entries()) {
        let entry = remotePeerMeshes.get(peerId);
        if (!entry || entry.propKind !== peer.propKind) {
          if (entry) scene.remove(entry.group);
          const group = peer.propKind
            ? buildPropMesh(peer.propKind)
            : createAvatarRig('#38bdf8', null, null, null, null).root;
          scene.add(group);
          entry = { group, propKind: peer.propKind };
          remotePeerMeshes.set(peerId, entry);
        }
        entry.group.position.set(peer.x, 0, peer.z);
        entry.group.rotation.y = peer.rotY;
        entry.group.visible = !peer.caught;
      }

      particles.update(dt);
      envRig.updateShadowTarget(player.x, player.y, player.z);

      // Smooth Auto-Follow Behind Third-Person Camera
      if (horizSpd > 0.4 && !positionLockedRef.current) {
        const desiredBackYaw = player.rotY + Math.PI;
        let cDiff = desiredBackYaw - camYaw;
        while (cDiff > Math.PI) cDiff -= Math.PI * 2;
        while (cDiff < -Math.PI) cDiff += Math.PI * 2;
        camYaw += cDiff * Math.min(1, dt * 1.9);
      }
      const camDist = 9.5;
      const camH = 6.2;
      camera.position.x += (player.x + Math.sin(camYaw) * camDist - camera.position.x) * Math.min(1, dt * 8);
      camera.position.y += (player.y + camH - camera.position.y) * Math.min(1, dt * 8);
      camera.position.z += (player.z + Math.cos(camYaw) * camDist - camera.position.z) * Math.min(1, dt * 8);
      camera.lookAt(player.x, player.y + 1.1, player.z);

      renderer.render(scene, camera);

      hudSyncAccum += dt;
      if (hudSyncAccum >= 0.15) {
        hudSyncAccum = 0;
        setTimeLeft(Math.ceil(remainingSec));
        setIsPrepPhase(prepActive);
        setNearbyPropLabel(nearestProp ? nearestProp.label : null);
      }
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('resize', onResize);
      if (channel && supabase) {
        void supabase.removeChannel(channel);
      }
      soundEngine.stopBgm();
      disposeSceneResources(scene, renderer, envRig.envTexture);
    };
  }, [screen, selectedRole, matchMode, roomCode, worldId, difficulty, restartTick]);

  // ===========================================================================
  // PRE-MATCH LOBBY (CHOOSE ROLE + BOTS OR REALTIME ROOM)
  // ===========================================================================
  if (screen === 'lobby') {
    return (
      <div className="fixed inset-0 flex items-center justify-center overflow-y-auto bg-gradient-to-b from-slate-950 via-indigo-950/60 to-slate-950 p-4">
        <div className="w-full max-w-xl rounded-3xl border border-indigo-400/35 bg-slate-900/95 p-5 sm:p-6 shadow-2xl space-y-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-500/20 text-3xl ring-1 ring-indigo-400/40">
                🎭
              </span>
              <div>
                <h1 className="font-display text-xl sm:text-2xl font-black text-white">
                  Esconde-Esconde (Prop Hunt)
                </h1>
                <p className="text-xs font-semibold text-indigo-200/85">
                  Vila &amp; Praça de Bragança · Partidas de 120s com poderes BNCC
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

          {/* Step 1: Choose Role */}
          <div className="space-y-2">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
              1. Escolha seu Papel na Rodada
            </p>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setSelectedRole('prop')}
                className={`rounded-2xl border p-3.5 text-left transition-all ${
                  selectedRole === 'prop'
                    ? 'border-fuchsia-400 bg-fuchsia-500/15 ring-2 ring-fuchsia-400/30'
                    : 'border-slate-800 bg-slate-950 hover:border-slate-700'
                }`}
              >
                <div className="text-2xl">🎭</div>
                <p className="mt-1 font-display text-sm font-black text-white">
                  Escondido (Prop)
                </p>
                <p className="mt-0.5 text-[11px] text-slate-300 leading-snug">
                  Vire paneiro de açaí, cone ou banquinho! Use 💨 Bomba de Fumaça acertando contas.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setSelectedRole('seeker')}
                className={`rounded-2xl border p-3.5 text-left transition-all ${
                  selectedRole === 'seeker'
                    ? 'border-sky-400 bg-sky-500/15 ring-2 ring-sky-400/30'
                    : 'border-slate-800 bg-slate-950 hover:border-slate-700'
                }`}
              >
                <div className="text-2xl">🔍</div>
                <p className="mt-1 font-display text-sm font-black text-white">
                  Pegador (Seeker)
                </p>
                <p className="mt-0.5 text-[11px] text-slate-300 leading-snug">
                  Investigue objetos suspeitos e ative o 📡 Radar Sonoro acertando questões!
                </p>
              </button>
            </div>
          </div>

          {/* Step 2: Play Now vs Bots OR Join Multiplayer Room */}
          <div className="space-y-3 border-t border-slate-800 pt-4">
            <button
              type="button"
              onClick={() => {
                setMatchMode('bots');
                setDisguiseLabel(null);
                setPositionLocked(false);
                setScreen('playing');
              }}
              className="flex w-full min-h-[52px] items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-400 via-teal-400 to-cyan-400 px-5 py-3 font-display text-sm sm:text-base font-black text-slate-950 shadow-xl hover:brightness-105 active:scale-[0.98]"
            >
              <Bot className="h-5 w-5" />
              <span>🤖 Jogar Agora (Contra Bots)</span>
            </button>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-slate-950/75 p-3.5">
                <div>
                  <span className="inline-flex items-center gap-1.5 text-xs font-black text-emerald-300">
                    <Globe className="h-4 w-4" />
                    Sala Pública Online
                  </span>
                  <p className="mt-1 text-[11px] text-slate-400">
                    Sala de espera sem tempo limite — o anfitrião escolhe a hora de iniciar!
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setMatchMode('multiplayer');
                    setRoomCode('PUBLIC');
                    setIsRoomCreator(false);
                    setScreen('waiting');
                  }}
                  className="mt-3 min-h-[40px] w-full rounded-xl bg-emerald-500 px-3 text-xs font-black text-slate-950 hover:bg-emerald-400"
                >
                  Entrar na Sala Pública
                </button>
              </div>

              <div className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-slate-950/75 p-3.5 space-y-2.5">
                <div>
                  <span className="inline-flex items-center gap-1.5 text-xs font-black text-sky-300">
                    <KeyRound className="h-4 w-4" />
                    Sala Privada (4 Dígitos)
                  </span>
                  <div className="mt-2 flex gap-1.5">
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={4}
                      value={roomCodeInput}
                      onChange={(e) => setRoomCodeInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
                      placeholder="Ex: 4829"
                      className="min-h-[38px] w-full rounded-xl border border-slate-700 bg-slate-900 px-2.5 font-mono text-xs font-bold tracking-widest text-white outline-none focus:border-sky-400"
                    />
                    <button
                      type="button"
                      disabled={roomCodeInput.length !== 4}
                      onClick={() => {
                        setMatchMode('multiplayer');
                        setRoomCode(roomCodeInput);
                        setIsRoomCreator(false);
                        setScreen('waiting');
                      }}
                      className="min-h-[38px] shrink-0 rounded-xl bg-sky-500 px-3 text-xs font-black text-slate-950 hover:bg-sky-400 disabled:opacity-45"
                    >
                      Entrar
                    </button>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const code = generatePrivateRoomCode();
                    setMatchMode('multiplayer');
                    setRoomCode(code);
                    setIsRoomCreator(true);
                    setScreen('waiting');
                  }}
                  className="min-h-[38px] w-full rounded-xl border border-cyan-400/50 bg-cyan-500/15 px-3 py-1.5 text-xs font-extrabold text-cyan-200 hover:bg-cyan-400 hover:text-slate-950"
                >
                  Criar Sala Privada
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ===========================================================================
  // MULTIPLAYER WAITING ROOM (MANUAL HOST START + SYNCED 3-2-1-VAI COUNTDOWN)
  // ===========================================================================
  if (screen === 'waiting') {
    const targetSlots = 5;
    const explicitHost = lobbyHumans.find((h) => h.isHost);
    const resolvedHostId =
      isRoomCreator
        ? student.id
        : explicitHost
          ? explicitHost.id
          : [...lobbyHumans].sort((a, b) => a.id.localeCompare(b.id))[0]?.id || student.id;
    const isHost = resolvedHostId === student.id;

    const missingBots = Math.max(0, targetSlots - lobbyHumans.length);
    const previewBots =
      isHost && fillWithBots
        ? generateBragancaBots(
            missingBots,
            worldId,
            lobbyHumans.map((h) => h.name),
            1042 + roomCode.length
          )
        : [];

    return (
      <div className="fixed inset-0 flex items-center justify-center overflow-y-auto bg-gradient-to-b from-slate-950 via-indigo-950/60 to-slate-950 p-4">
        <div className="relative w-full max-w-lg overflow-hidden rounded-3xl border border-sky-400/40 bg-slate-900/95 p-5 sm:p-6 shadow-2xl space-y-4">
          {/* Synchronized 3-2-1-VAI Countdown Overlay */}
          {syncDisplay && (
            <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-slate-950/90 backdrop-blur-md">
              <p className="text-xs font-extrabold uppercase tracking-widest text-indigo-300">
                Prop Hunt Sincronizado · Preparar!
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
                Iniciando o Esconde-Esconde em todos os dispositivos...
              </p>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-sky-300">
                Sala de Espera · 🎭 Esconde-Esconde (Prop Hunt)
              </p>
              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                {roomCode === 'PUBLIC' ? (
                  <h2 className="font-display text-xl font-black text-white">
                    Sala Pública Aberta
                  </h2>
                ) : (
                  <>
                    <span className="rounded-xl border border-sky-400/50 bg-sky-500/15 px-3 py-1 font-mono text-2xl font-black tracking-[0.22em] text-white">
                      {roomCode}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(roomCode).catch(() => {});
                        setCopiedCode(true);
                        window.setTimeout(() => setCopiedCode(false), 1600);
                      }}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-sky-400/40 bg-slate-800 px-3 py-1.5 text-xs font-bold text-sky-300 hover:bg-slate-700"
                    >
                      {copiedCode ? (
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      <span>{copiedCode ? 'Copiado!' : 'Copiar Código'}</span>
                    </button>
                  </>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <div className="rounded-xl border border-slate-800 bg-slate-950 px-3 py-1.5 text-center">
                <p className="text-[9px] font-bold text-slate-400">Conectados</p>
                <p className="font-mono text-sm font-black text-emerald-400 tabular-nums">
                  {lobbyHumans.length}/{targetSlots}
                </p>
              </div>
              <div className="rounded-xl border border-indigo-400/40 bg-indigo-500/15 px-3 py-1.5 text-center">
                <p className="text-[9px] font-bold text-indigo-200">Início</p>
                <p className="text-xs font-black text-white">Manual</p>
              </div>
            </div>
          </div>

          {isHost && (
            <label className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-950/75 px-4 py-3 hover:border-sky-400/40">
              <div className="flex items-center gap-2.5">
                <Bot className="h-4 w-4 shrink-0 text-amber-300" />
                <div>
                  <p className="text-xs font-extrabold text-white">
                    🤖 Completar vagas vazias com Bots
                  </p>
                  <p className="text-[11px] text-slate-400">
                    {fillWithBots
                      ? `+${missingBots} Bots de Bragança completam a praça ao iniciar.`
                      : 'Iniciar apenas com os jogadores conectados na sala.'}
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {lobbyHumans.map((h) => {
              const isMemberHost = h.id === resolvedHostId;
              return (
                <div
                  key={h.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-cyan-400/40 bg-cyan-950/30 px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-extrabold text-white">
                      {h.name} {h.id === student.id ? '(Você)' : ''}
                    </p>
                    <p className="truncate text-[10px] text-slate-400">{h.school}</p>
                  </div>
                  {isMemberHost ? (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-amber-400/40 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-black text-amber-300">
                      <Crown className="h-3 w-3" />
                      Anfitrião
                    </span>
                  ) : h.ready ? (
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
            {previewBots.map((b) => (
              <div
                key={b.id}
                className="flex items-center justify-between rounded-xl border border-dashed border-slate-700 bg-slate-950/50 px-3 py-2 opacity-80"
              >
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 truncate text-xs font-bold text-slate-200">
                    <span className="truncate">{b.name}</span>
                    <span className="rounded bg-slate-800 px-1 py-0.5 font-mono text-[9px] text-amber-300">
                      [BOT]
                    </span>
                  </p>
                  <p className="truncate text-[10px] text-slate-400">{b.school}</p>
                </div>
                <span className="text-[10px] font-bold text-slate-400">Vaga livre</span>
              </div>
            ))}
          </div>

          {!isHost && (
            <div className="rounded-xl border border-sky-400/30 bg-sky-500/10 px-4 py-2.5 text-center text-xs font-bold text-sky-200">
              ⏳ Aguardando o anfitrião iniciar a partida...
            </div>
          )}

          <div className="flex flex-col-reverse sm:flex-row gap-2.5 pt-2 border-t border-slate-800">
            <button
              type="button"
              onClick={() => setScreen('lobby')}
              className="min-h-[42px] rounded-xl border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-bold text-slate-200 hover:bg-slate-700"
            >
              Voltar
            </button>

            {isHost ? (
              <button
                type="button"
                disabled={syncTargetMs !== null}
                onClick={() => propLobbyBridgeRef.current?.triggerSyncStart()}
                className="flex flex-1 min-h-[46px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-400 to-cyan-400 px-4 py-2.5 font-display text-xs sm:text-sm font-black text-slate-950 shadow-lg hover:brightness-105 active:scale-[0.98] disabled:opacity-45"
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
                  propLobbyBridgeRef.current?.setReady(next);
                }}
                className={`flex flex-1 min-h-[46px] items-center justify-center gap-2 rounded-xl px-4 py-2.5 font-display text-xs sm:text-sm font-black shadow-lg active:scale-[0.98] ${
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

  return (
    <div className="fixed inset-0 h-[100dvh] w-screen overflow-hidden bg-slate-950 select-none">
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

          {/* Center Role + Timer + Alive Strip */}
          <div className="flex items-center gap-2 rounded-2xl border border-white/15 bg-slate-950/85 px-3.5 py-1.5 text-xs font-black text-white shadow-xl backdrop-blur-md">
            <span
              className={`rounded-lg px-2 py-0.5 text-[11px] font-black ${
                selectedRole === 'prop'
                  ? 'bg-fuchsia-500/25 text-fuchsia-200'
                  : 'bg-sky-500/25 text-sky-200'
              }`}
            >
              {selectedRole === 'prop'
                ? disguiseLabel
                  ? `🎭 ${disguiseLabel}`
                  : '🎭 Escondido'
                : '🔍 Pegador'}
            </span>
            <span className="inline-flex items-center gap-1 text-amber-300 font-mono">
              <Timer className="h-3.5 w-3.5" />
              {Math.floor(timeLeft / 60)}:{String(timeLeft % 60).padStart(2, '0')}
            </span>
            <span className="hidden sm:inline-flex items-center gap-1 text-emerald-300">
              <Eye className="h-3.5 w-3.5" />
              {propsAlive}/{propsTotal}
            </span>
            {matchMode === 'multiplayer' && (
              <span className="hidden md:inline-flex items-center gap-1 text-cyan-300">
                <Users className="h-3.5 w-3.5" />
                Sala {roomCode} ({onlinePeerCount})
              </span>
            )}
            {isXpBoostActive(student.id) && (
              <span className="rounded-md bg-pink-500/25 px-1.5 py-0.5 text-[10px] font-black text-pink-300">
                🔥 2x XP
              </span>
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

        {/* Prep Countdown Banner */}
        {isPrepPhase && screen === 'playing' && (
          <div className="mx-auto rounded-2xl border border-amber-400/50 bg-slate-950/85 px-4 py-1.5 text-center text-xs font-black text-amber-200 shadow-xl backdrop-blur-md">
            {selectedRole === 'prop'
              ? `⏳ Fase de Esconder (${Math.max(1, timeLeft - (MATCH_TOTAL_SEC - PREP_PHASE_SEC))}s): Aproxime-se de um objeto e toque em 🎭 Virar Objeto!`
              : `⏳ Os Escondidos estão se camuflando... Caçada libera em ${Math.max(1, timeLeft - (MATCH_TOTAL_SEC - PREP_PHASE_SEC))}s!`}
          </div>
        )}

        {/* Radar Active Banner */}
        {radarActiveSec > 0 && selectedRole === 'seeker' && screen === 'playing' && (
          <div className="mx-auto rounded-xl border border-cyan-400/60 bg-cyan-950/90 px-3.5 py-1 text-xs font-black text-cyan-200 shadow-lg">
            📡 RADAR SONORO ATIVO ({radarActiveSec}s) — Siga a seta azul acima do seu avatar!
          </div>
        )}

        {/* Toast */}
        {toast && screen === 'playing' && (
          <div
            className={`mx-auto max-w-md rounded-xl border px-3.5 py-1.5 text-center text-xs font-black shadow-xl backdrop-blur-md ${
              toast.tone === 'good'
                ? 'border-emerald-400/50 bg-emerald-950/90 text-emerald-200'
                : toast.tone === 'bad'
                  ? 'border-rose-400/50 bg-rose-950/90 text-rose-200'
                  : 'border-sky-400/50 bg-slate-950/90 text-sky-200'
            }`}
          >
            {toast.text}
          </div>
        )}
      </div>

      {/* Role Action Buttons stacked cleanly in mid-right column above Jump button (zero overlap!) */}
      {screen === 'playing' && !activeQuestion && (
        <div
          style={{
            bottom: 'calc(195px + env(safe-area-inset-bottom))',
            right: '14px',
          }}
          className="pointer-events-auto fixed z-[55] flex flex-col items-end gap-2"
        >
          {selectedRole === 'prop' ? (
            <>
              <button
                type="button"
                onClick={() => {
                  morphActionRef.current = true;
                }}
                className="flex min-h-[40px] items-center gap-1.5 rounded-2xl border-2 border-fuchsia-300/80 bg-fuchsia-600/90 px-3 py-1.5 font-display text-[11px] font-black text-white shadow-xl active:scale-95"
              >
                <span>🎭</span>
                <span>{nearbyPropLabel ? `Virar ${nearbyPropLabel}` : 'Virar Objeto'}</span>
              </button>

              {disguiseLabel && (
                <button
                  type="button"
                  onClick={() => {
                    setPositionLocked((v) => !v);
                    soundEngine.playClick();
                  }}
                  className={`flex min-h-[38px] items-center gap-1.5 rounded-2xl border px-3 py-1.5 text-[11px] font-black shadow-xl active:scale-95 ${
                    positionLocked
                      ? 'border-emerald-300 bg-emerald-500 text-slate-950'
                      : 'border-white/25 bg-slate-900/90 text-white'
                  }`}
                >
                  {positionLocked ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
                  <span>{positionLocked ? 'Travado' : 'Travar Posição'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={openMathPowerQuestion}
                disabled={powerCooldownSec > 0}
                className="flex min-h-[38px] items-center gap-1.5 rounded-2xl border border-sky-300/70 bg-sky-600/90 px-3 py-1.5 text-[11px] font-black text-white shadow-xl active:scale-95 disabled:opacity-50"
              >
                <Wind className="h-3.5 w-3.5" />
                <span>
                  {powerCooldownSec > 0
                    ? `Fumaça (${powerCooldownSec}s)`
                    : '💨 Bomba de Fumaça'}
                </span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  investigateActionRef.current = true;
                }}
                className="flex min-h-[44px] items-center gap-1.5 rounded-2xl border-2 border-amber-300/90 bg-amber-400 px-3.5 py-2 font-display text-xs font-black text-slate-950 shadow-xl active:scale-95"
              >
                <Search className="h-4 w-4 stroke-[3]" />
                <span>🔍 Investigar</span>
              </button>

              <button
                type="button"
                onClick={openMathPowerQuestion}
                disabled={powerCooldownSec > 0}
                className="flex min-h-[38px] items-center gap-1.5 rounded-2xl border border-cyan-300/80 bg-cyan-500/90 px-3 py-1.5 text-[11px] font-black text-slate-950 shadow-xl active:scale-95 disabled:opacity-50"
              >
                <Radio className="h-3.5 w-3.5" />
                <span>
                  {powerCooldownSec > 0
                    ? `Radar (${powerCooldownSec}s)`
                    : '📡 Radar Sonoro'}
                </span>
              </button>
            </>
          )}
        </div>
      )}

      {/* Mobile Joystick + Safe-Zone Jump Button */}
      {screen === 'playing' && !activeQuestion && (
        <MobileControls inputRef={mobileInputRef} />
      )}

      {/* Compact BNCC Power Question Modal */}
      {activeQuestion && screen === 'playing' && (
        <div className="fixed inset-0 z-[85] flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-3xl border border-sky-400/50 bg-slate-900 p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500/20 px-2.5 py-1 text-xs font-black text-sky-300">
                <Sparkles className="h-3.5 w-3.5" />
                {selectedRole === 'prop' ? 'Ativar Bomba de Fumaça' : 'Ativar Radar Sonoro (6s)'}
              </span>
              <span className="text-[11px] font-bold text-slate-400">{activeQuestion.topic}</span>
            </div>

            <p className="font-display text-lg font-black text-white leading-snug">
              {activeQuestion.prompt}
            </p>

            <div className="grid gap-2">
              {activeQuestion.options.map((opt, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => handleAnswerPowerQuestion(idx)}
                  className="flex min-h-[46px] items-center gap-3 rounded-2xl border border-slate-700 bg-slate-950 px-4 py-2.5 text-left text-sm font-black text-white hover:border-sky-400 hover:bg-sky-500/15 active:scale-[0.98]"
                >
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-sky-500/20 font-mono text-xs font-black text-sky-300">
                    {['A', 'B', 'C'][idx]}
                  </span>
                  <span>{opt}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Match Summary Modal */}
      {screen === 'finished' && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-md">
          <div className="w-full max-w-md rounded-3xl border border-indigo-400/45 bg-slate-900 p-6 text-center shadow-2xl space-y-4">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-indigo-500/20 text-4xl ring-2 ring-indigo-400/40">
              {summary.victory ? '🏆' : '🎭'}
            </div>
            <div>
              <h2 className="font-display text-2xl font-black text-white">
                {summary.victory
                  ? selectedRole === 'prop'
                    ? 'Mestre do Disfarce!'
                    : 'Todos os Escondidos Capturados!'
                  : selectedRole === 'prop'
                    ? 'Você Foi Descoberto!'
                    : 'O Tempo Acabou!'}
              </h2>
              <p className="mt-1 text-sm text-slate-300">
                {selectedRole === 'prop'
                  ? `Você sobreviveu por ${summary.survivedSec}s disfarçado na Vila de Bragança!`
                  : `Você capturou ${summary.captured} escondido(s) nesta rodada!`}
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-2xl border border-white/10 bg-slate-950/70 p-2.5">
                <Zap className="mx-auto h-4 w-4 text-sky-400" />
                <p className="mt-1 font-display text-lg font-black text-white">+{summary.xp}</p>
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
                <CheckCircle2 className="mx-auto h-4 w-4 text-emerald-400" />
                <p className="mt-1 font-display text-lg font-black text-emerald-300">
                  {selectedRole === 'seeker' ? `${summary.captured}/${propsTotal}` : `${summary.survivedSec}s`}
                </p>
                <p className="text-[10px] font-bold text-slate-400">
                  {selectedRole === 'seeker' ? 'Capturados' : 'Tempo'}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  setDisguiseLabel(null);
                  setPositionLocked(false);
                  setRestartTick((t) => t + 1);
                  setScreen('lobby');
                }}
                className="flex min-h-[46px] items-center justify-center gap-1.5 rounded-2xl bg-indigo-500 px-4 py-2.5 text-sm font-black text-white hover:bg-indigo-400"
              >
                <RotateCcw className="h-4 w-4" />
                Nova Rodada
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
