import * as THREE from 'three';
import { GraphicsQuality, ParticlePool } from './graphicsEngine';

export interface PlaygroundStepInput {
  elapsed: number;
  delta: number;
  playerX: number;
  playerY: number;
  playerZ: number;
  playerVx: number;
  playerVz: number;
  isDriving: boolean;
  isGrounded: boolean;
  onTrampolineBounce: () => void;
  onStuntBoost: (label: string) => void;
  onGoalScored: (kind: 'futebol' | 'basquete') => void;
}

export interface PlaygroundStepResult {
  overrideVelY: number | null;
  pushDx: number;
  pushDz: number;
  slideVx: number | null;
  slideVz: number | null;
  supportY: number;
}

export interface PlazaPlaygroundRig {
  group: THREE.Group;
  stuntRamps: { x: number; z: number; launchVy: number; radius: number }[];
  getGroundHeightAt: (x: number, z: number) => number;
  update: (input: PlaygroundStepInput) => PlaygroundStepResult;
  dispose: () => void;
}

interface TrampolineNode {
  x: number;
  z: number;
  radius: number;
  padMesh: THREE.Mesh;
  ringMesh: THREE.Mesh;
  bounceAnim: number;
  cooldown: number;
}

interface PlayBall {
  kind: 'futebol' | 'basquete';
  mesh: THREE.Mesh;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  radius: number;
  homeX: number;
  homeZ: number;
  scoreCooldown: number;
}

interface BoostArch {
  x: number;
  y: number;
  z: number;
  ring: THREE.Mesh;
  cooldown: number;
  label: string;
}

function createBasketballTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#ea580c';
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(0, 64);
  ctx.lineTo(256, 64);
  ctx.moveTo(64, 0);
  ctx.lineTo(64, 128);
  ctx.moveTo(192, 0);
  ctx.lineTo(192, 128);
  ctx.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function createSoccerBallTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 256, 128);
  ctx.fillStyle = '#0f172a';
  const spots = [
    [32, 32],
    [128, 32],
    [224, 32],
    [80, 96],
    [176, 96],
  ];
  for (const [sx, sy] of spots) {
    ctx.beginPath();
    ctx.arc(sx, sy, 18, 0, Math.PI * 2);
    ctx.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * Playground Interativo & Pista de Manobras da Praça da Bandeira:
 * 1. 3 Camas Elásticas / Trampolins (vy = 18 + partículas + mola)
 * 2. Escorregador Gigante Colorido (escada subível + rampa deslizante)
 * 3. Gira-Gira / Carrossel Giratório (transporta o avatar ao subir)
 * 4. Mini-Quadra de Basquete & Golzinho Livre com bolas físicas empurráveis
 * 5. Pista de Manobras & Mini-Halfpipe na expansão Leste (para motos, carros e pulo)
 */
export function buildPlazaPlayground(
  scene: THREE.Scene,
  graphicsQuality: GraphicsQuality,
  addCollider: (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    blockPlayer?: boolean
  ) => void
): PlazaPlaygroundRig {
  const group = new THREE.Group();
  const ownedGeos: THREE.BufferGeometry[] = [];
  const ownedMats: THREE.Material[] = [];
  const ownedTexs: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    ownedGeos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    ownedMats.push(m);
    return m;
  };

  const fxPool = new ParticlePool(110, graphicsQuality);
  group.add(fxPool.mesh);

  // =========================================================================
  // 1. 3 CAMAS ELÁSTICAS / TRAMPOLINS (ÁREA LIVRE CENTRO-LESTE DA PRAÇA)
  // =========================================================================
  const trampFrameBlueMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.35, metalness: 0.25 })
  );
  const trampFrameOrangeMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.35, metalness: 0.25 })
  );
  const trampPadMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.65 })
  );
  const trampGlowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 1.0,
      roughness: 0.2,
    })
  );

  const trampCoords = [
    { x: 12.2, z: -6.8, orange: false },
    { x: 18.2, z: -6.8, orange: true },
    { x: 15.2, z: -1.6, orange: false },
  ];
  const trampolines: TrampolineNode[] = [];

  for (const tc of trampCoords) {
    const tGrp = new THREE.Group();
    tGrp.position.set(tc.x, 0, tc.z);

    // 6 pernas metálicas
    const legGeo = trackGeo(new THREE.CylinderGeometry(0.08, 0.1, 0.52, 8));
    const legMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.65, roughness: 0.3 }));
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const leg = new THREE.Mesh(legGeo, legMat);
      leg.position.set(Math.cos(a) * 1.75, 0.26, Math.sin(a) * 1.75);
      tGrp.add(leg);
    }

    // Aro acolchoado azul ou laranja
    const frameRing = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(1.9, 0.26, 12, 28)),
      tc.orange ? trampFrameOrangeMat : trampFrameBlueMat
    );
    frameRing.rotation.x = Math.PI / 2;
    frameRing.position.y = 0.56;
    tGrp.add(frameRing);

    // Lona elástica central
    const padMesh = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(1.66, 1.66, 0.12, 24)),
      trampPadMat
    );
    padMesh.position.y = 0.54;
    padMesh.receiveShadow = true;
    tGrp.add(padMesh);

    // Anel neon indicador
    const ringMesh = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(1.1, 0.06, 8, 24)),
      trampGlowMat
    );
    ringMesh.rotation.x = Math.PI / 2;
    ringMesh.position.y = 0.62;
    tGrp.add(ringMesh);

    group.add(tGrp);
    trampolines.push({
      x: tc.x,
      z: tc.z,
      radius: 1.95,
      padMesh,
      ringMesh,
      bounceAnim: 0,
      cooldown: 0,
    });
  }

  // =========================================================================
  // 2. ESCORREGADOR GIGANTE COLORIDO (x = 18.5, z = 4.2 — ESCADA + RAMPA LISA)
  // =========================================================================
  const SLIDE_DECK_X = 20.4;
  const SLIDE_Z = 4.2;
  const SLIDE_DECK_Y = 3.2;

  const slideGrp = new THREE.Group();
  const slideTowerMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.35 }));
  const slideChuteMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.2, metalness: 0.12 }));
  const slideRailMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.3 }));
  const stepColors = [0x22c55e, 0x38bdf8, 0xa855f7, 0xf97316];

  // Escada subível pelo lado Leste (x: 24.4 -> 21.4, degraus de 0.40m cada — auto-step suave!)
  const numSlideSteps = 8;
  for (let s = 0; s < numSlideSteps; s++) {
    const topY = (s + 1) * 0.4;
    const sx = 24.6 - s * 0.5;
    const stMesh = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.55, topY, 2.2)),
      trackMat(new THREE.MeshStandardMaterial({ color: stepColors[s % stepColors.length], roughness: 0.4 }))
    );
    stMesh.position.set(sx, topY / 2, SLIDE_Z);
    slideGrp.add(stMesh);
    addCollider(sx, topY / 2, SLIDE_Z, 0.55, topY, 2.2, true);
  }

  // Plataforma superior do escorregador (x ∈ [19.4, 21.4], y = 3.2)
  const deckBox = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.2, 0.32, 2.5)), slideTowerMat);
  deckBox.position.set(SLIDE_DECK_X, SLIDE_DECK_Y - 0.16, SLIDE_Z);
  slideGrp.add(deckBox);
  addCollider(SLIDE_DECK_X, SLIDE_DECK_Y / 2, SLIDE_Z, 2.2, SLIDE_DECK_Y, 2.5, true);

  // 4 pilares de sustentação
  const pillarGeo = trackGeo(new THREE.CylinderGeometry(0.14, 0.16, SLIDE_DECK_Y, 10));
  for (const px of [SLIDE_DECK_X - 0.9, SLIDE_DECK_X + 0.9]) {
    for (const pz of [SLIDE_Z - 1.0, SLIDE_Z + 1.0]) {
      const p = new THREE.Mesh(pillarGeo, slideRailMat);
      p.position.set(px, SLIDE_DECK_Y / 2, pz);
      slideGrp.add(p);
    }
  }

  // Guarda-corpos laterais da plataforma superior
  for (const gz of [SLIDE_Z - 1.18, SLIDE_Z + 1.18]) {
    const rail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.2, 0.95, 0.14)), slideRailMat);
    rail.position.set(SLIDE_DECK_X, SLIDE_DECK_Y + 0.48, gz);
    slideGrp.add(rail);
  }

  // Rampa deslizante gigante descendo para Oeste (x: 19.3 -> 12.8, y: 3.2 -> 0.15)
  const chuteDx = 6.5;
  const chuteDy = 3.05;
  const chuteLen = Math.hypot(chuteDx, chuteDy);
  const chuteAngle = Math.atan2(chuteDy, chuteDx);
  const chuteMidX = 19.3 - chuteDx / 2;
  const chuteMidY = 3.2 - chuteDy / 2;

  const chuteBed = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(chuteLen, 0.18, 2.1)), slideChuteMat);
  chuteBed.position.set(chuteMidX, chuteMidY, SLIDE_Z);
  chuteBed.rotation.z = chuteAngle;
  slideGrp.add(chuteBed);

  for (const side of [-1.05, 1.05]) {
    const wall = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(chuteLen, 0.52, 0.16)), slideTowerMat);
    wall.position.set(chuteMidX, chuteMidY + 0.24, SLIDE_Z + side);
    wall.rotation.z = chuteAngle;
    slideGrp.add(wall);
  }
  group.add(slideGrp);

  // =========================================================================
  // 3. GIRA-GIRA / CARROSSEL GIRATÓRIO (x = -13.0, z = 8.5)
  // =========================================================================
  const MERRY_X = -13.0;
  const MERRY_Z = 8.5;
  const MERRY_R = 3.25;
  const MERRY_Y = 0.36;
  const MERRY_OMEGA = 1.05; // rad/s

  const merryPivot = new THREE.Group();
  merryPivot.position.set(MERRY_X, 0, MERRY_Z);

  const merryBase = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(MERRY_R, MERRY_R + 0.15, MERRY_Y, 24)),
    trackMat(new THREE.MeshStandardMaterial({ color: 0xf43f5e, roughness: 0.35 }))
  );
  merryBase.position.y = MERRY_Y / 2;
  merryBase.receiveShadow = true;
  merryPivot.add(merryBase);

  // Fatias coloridas decorativas no topo do gira-gira
  const sliceColors = [0xfacc15, 0x38bdf8, 0x22c55e, 0xa855f7];
  for (let i = 0; i < 4; i++) {
    const bar = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(MERRY_R * 1.9, 0.06, 0.42)),
      trackMat(new THREE.MeshStandardMaterial({ color: sliceColors[i], roughness: 0.3 }))
    );
    bar.position.y = MERRY_Y + 0.02;
    bar.rotation.y = (i * Math.PI) / 4;
    merryPivot.add(bar);
  }

  // Volante central + 4 alças de apoio coloridas
  const merryHub = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.45, 0.55, 1.05, 14)),
    trackMat(new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.28, metalness: 0.45 }))
  );
  merryHub.position.y = MERRY_Y + 0.52;
  merryPivot.add(merryHub);

  const merryWheel = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.75, 0.08, 10, 20)),
    slideRailMat
  );
  merryWheel.rotation.x = Math.PI / 2;
  merryWheel.position.y = MERRY_Y + 1.05;
  merryPivot.add(merryWheel);

  const handleMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3, metalness: 0.5 }));
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const hGrp = new THREE.Group();
    hGrp.rotation.y = a;
    const arch = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.65, 0.06, 8, 16, Math.PI)),
      handleMat
    );
    arch.position.set(MERRY_R - 0.85, MERRY_Y + 0.65, 0);
    hGrp.add(arch);
    merryPivot.add(hGrp);
  }
  group.add(merryPivot);

  // =========================================================================
  // 4. MINI-QUADRA DE BASQUETE / GOLZINHO LIVRE (x = -13.5, z = -7.5)
  // =========================================================================
  const COURT_X = -13.5;
  const COURT_Z = -7.5;
  const COURT_W = 10.6;
  const COURT_D = 7.2;

  const courtFloor = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(COURT_W, 0.06, COURT_D)),
    trackMat(new THREE.MeshStandardMaterial({ color: 0x0369a1, roughness: 0.65 }))
  );
  courtFloor.position.set(COURT_X, 0.03, COURT_Z);
  courtFloor.receiveShadow = true;
  group.add(courtFloor);

  const lineMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xffffff }));
  const midLine = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.14, 0.07, COURT_D - 0.4)), lineMat);
  midLine.position.set(COURT_X, 0.04, COURT_Z);
  const centerCircle = new THREE.Mesh(trackGeo(new THREE.RingGeometry(1.15, 1.3, 24)), lineMat);
  centerCircle.rotation.x = -Math.PI / 2;
  centerCircle.position.set(COURT_X, 0.07, COURT_Z);
  group.add(midLine, centerCircle);

  // Tabela de Basquete (Lado Leste da mini-quadra: x = COURT_X + 4.9)
  const hoopX = COURT_X + 4.85;
  const hoopPost = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.12, 0.14, 3.8, 10)),
    trackMat(new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.6, roughness: 0.3 }))
  );
  hoopPost.position.set(hoopX + 0.35, 1.9, COURT_Z);
  const backboard = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.14, 1.35, 2.05)),
    trackMat(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.25 }))
  );
  backboard.position.set(hoopX, 3.35, COURT_Z);
  const rim = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.45, 0.055, 8, 20)),
    trampFrameOrangeMat
  );
  rim.rotation.x = Math.PI / 2;
  rim.position.set(hoopX - 0.5, 2.95, COURT_Z);
  group.add(hoopPost, backboard, rim);
  addCollider(hoopX + 0.35, 1.9, COURT_Z, 0.6, 3.8, 0.6, true);

  // Mini-Trave / Golzinho (Lado Oeste da mini-quadra: x = COURT_X - 4.85)
  const goalX = COURT_X - 4.85;
  const goalPostMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3 }));
  const goalNetMat = trackMat(
    new THREE.MeshBasicMaterial({ color: 0xe2e8f0, wireframe: true, transparent: true, opacity: 0.55 })
  );
  const gPostL = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.08, 0.08, 1.9, 8)), goalPostMat);
  gPostL.position.set(goalX, 0.95, COURT_Z - 1.5);
  const gPostR = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.08, 0.08, 1.9, 8)), goalPostMat);
  gPostR.position.set(goalX, 0.95, COURT_Z + 1.5);
  const gCross = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.08, 0.08, 3.1, 8)), goalPostMat);
  gCross.rotation.x = Math.PI / 2;
  gCross.position.set(goalX, 1.9, COURT_Z);
  const gNet = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.95, 1.85, 3.0)), goalNetMat);
  gNet.position.set(goalX - 0.48, 0.93, COURT_Z);
  group.add(gPostL, gPostR, gCross, gNet);

  // 2 Bolas Físicas Empurráveis (Bola de Futebol + Bola de Basquete)
  const soccerTex = createSoccerBallTexture();
  const basketTex = createBasketballTexture();
  ownedTexs.push(soccerTex, basketTex);

  const soccerMesh = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.42, 16, 14)),
    trackMat(new THREE.MeshStandardMaterial({ map: soccerTex, roughness: 0.4 }))
  );
  const basketMesh = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.42, 16, 14)),
    trackMat(new THREE.MeshStandardMaterial({ map: basketTex, roughness: 0.5 }))
  );
  group.add(soccerMesh, basketMesh);

  const balls: PlayBall[] = [
    {
      kind: 'futebol',
      mesh: soccerMesh,
      x: COURT_X - 1.2,
      y: 0.42,
      z: COURT_Z,
      vx: 0,
      vy: 0,
      vz: 0,
      radius: 0.42,
      homeX: COURT_X - 1.2,
      homeZ: COURT_Z,
      scoreCooldown: 0,
    },
    {
      kind: 'basquete',
      mesh: basketMesh,
      x: COURT_X + 1.4,
      y: 0.42,
      z: COURT_Z + 0.6,
      vx: 0,
      vy: 0,
      vz: 0,
      radius: 0.42,
      homeX: COURT_X + 1.4,
      homeZ: COURT_Z + 0.6,
      scoreCooldown: 0,
    },
  ];

  // =========================================================================
  // 5. PISTA DE MANOBRAS & MINI-HALFPIPE (LATERAL LESTE DA EXPANSÃO URBANA)
  // Área aberta: x ∈ [50, 86], z ∈ [10, 34] — Acesso direto da Avenida Leste!
  // =========================================================================
  const parkPadMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.8 }));
  const parkPad = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(36, 0.14, 24)), parkPadMat);
  parkPad.position.set(68, -0.05, 22);
  parkPad.receiveShadow = true;
  group.add(parkPad);

  // Rampa dupla acrobática (Duas rampas espelhadas + lombadas rítmicas)
  const stuntOrangeMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.35 })
  );
  const stuntCyanMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x06b6d4,
      emissive: 0x0891b2,
      emissiveIntensity: 0.45,
      roughness: 0.3,
    })
  );

  const stuntRamps: { x: number; z: number; launchVy: number; radius: number }[] = [];

  // Par de rampas duplas de salto em z = 14.5
  for (const rSpec of [
    { x: 58, z: 14.5, tilt: -0.26, launchVy: 13.5 },
    { x: 75, z: 14.5, tilt: 0.26, launchVy: 13.5 },
  ]) {
    const rMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(5.6, 0.32, 5.4)), stuntOrangeMat);
    rMesh.position.set(rSpec.x, 0.72, rSpec.z);
    rMesh.rotation.z = rSpec.tilt;
    group.add(rMesh);
    stuntRamps.push({ x: rSpec.x, z: rSpec.z, launchVy: rSpec.launchVy, radius: 3.2 });
  }

  // 3 Lombadas rápidas de impulso em z = 29.5
  for (const bx of [56, 66, 76]) {
    const bump = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.45, 0.45, 5.2, 12, 1, false, 0, Math.PI)),
      stuntCyanMat
    );
    bump.rotation.x = Math.PI / 2;
    bump.position.set(bx, 0.02, 29.5);
    group.add(bump);
    stuntRamps.push({ x: bx, z: 29.5, launchVy: 9.2, radius: 2.3 });
  }

  // Mini-Halfpipe Neon em (x = 68, z = 22.5)
  const hpBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(10.0, 0.16, 7.6)), stuntCyanMat);
  hpBase.position.set(68, 0.08, 22.5);
  group.add(hpBase);

  const hpWallGeo = trackGeo(new THREE.BoxGeometry(4.4, 0.28, 7.6));
  const hpLeft = new THREE.Mesh(hpWallGeo, stuntOrangeMat);
  hpLeft.position.set(61.4, 1.15, 22.5);
  hpLeft.rotation.z = -0.52;
  const hpRight = new THREE.Mesh(hpWallGeo, stuntOrangeMat);
  hpRight.position.set(74.6, 1.15, 22.5);
  hpRight.rotation.z = 0.52;
  group.add(hpLeft, hpRight);
  stuntRamps.push(
    { x: 61.5, z: 22.5, launchVy: 14.5, radius: 3.1 },
    { x: 74.5, z: 22.5, launchVy: 14.5, radius: 3.1 }
  );

  // 3 Arcos Aéreos Luminosos de Impulso (para saltar e dar grau no ar!)
  const archMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xeab308,
      emissiveIntensity: 1.25,
      roughness: 0.2,
    })
  );
  const boostArches: BoostArch[] = [
    { x: 66.5, y: 3.6, z: 14.5, ring: new THREE.Mesh(trackGeo(new THREE.TorusGeometry(2.3, 0.18, 12, 28)), archMat), cooldown: 0, label: 'ARCO AÉREO DUPLO!' },
    { x: 68.0, y: 4.0, z: 22.5, ring: new THREE.Mesh(trackGeo(new THREE.TorusGeometry(2.4, 0.18, 12, 28)), archMat), cooldown: 0, label: 'MANOBRA NO HALFPIPE!' },
    { x: 66.0, y: 2.6, z: 29.5, ring: new THREE.Mesh(trackGeo(new THREE.TorusGeometry(2.1, 0.16, 12, 28)), archMat), cooldown: 0, label: 'SALTO TURBO!' },
  ];
  for (const ba of boostArches) {
    ba.ring.position.set(ba.x, ba.y, ba.z);
    ba.ring.rotation.y = Math.PI / 2;
    group.add(ba.ring);
  }

  scene.add(group);

  // Altura de terreno dinâmica (Escorregador, Gira-Gira e Mini-Halfpipe)
  const getGroundHeightAt = (x: number, z: number): number => {
    // Rampa do Escorregador Gigante (x ∈ [12.8, 19.3], z ∈ [3.1, 5.3])
    if (x >= 12.6 && x <= 19.4 && Math.abs(z - SLIDE_Z) <= 1.25) {
      const t = THREE.MathUtils.clamp((x - 12.8) / chuteDx, 0, 1);
      return 0.14 + t * chuteDy;
    }
    // Gira-Gira / Carrossel
    if (Math.hypot(x - MERRY_X, z - MERRY_Z) <= MERRY_R) {
      return MERRY_Y;
    }
    // Mini-Halfpipe paredes curvas (x ∈ [59.4, 63.4] e [72.6, 76.6], z ∈ [18.7, 26.3])
    if (Math.abs(z - 22.5) <= 3.85) {
      if (x >= 59.4 && x <= 63.4) {
        return THREE.MathUtils.clamp((63.4 - x) * 0.56, 0, 2.2);
      }
      if (x >= 72.6 && x <= 76.6) {
        return THREE.MathUtils.clamp((x - 72.6) * 0.56, 0, 2.2);
      }
    }
    return 0;
  };

  return {
    group,
    stuntRamps,
    getGroundHeightAt,
    update: ({
      elapsed,
      delta,
      playerX,
      playerY,
      playerZ,
      playerVx,
      playerVz,
      isDriving,
      onTrampolineBounce,
      onStuntBoost,
      onGoalScored,
    }) => {
      let overrideVelY: number | null = null;
      let pushDx = 0;
      let pushDz = 0;
      let slideVx: number | null = null;
      let slideVz: number | null = null;
      const supportY = getGroundHeightAt(playerX, playerZ);

      // 1. Gira-Gira girando continuamente e transportando o avatar em cima
      merryPivot.rotation.y += MERRY_OMEGA * delta;
      if (!isDriving) {
        const dxM = playerX - MERRY_X;
        const dzM = playerZ - MERRY_Z;
        const distM = Math.hypot(dxM, dzM);
        if (distM <= MERRY_R - 0.1 && playerY <= MERRY_Y + 0.35) {
          const dTheta = MERRY_OMEGA * delta;
          const cosT = Math.cos(dTheta);
          const sinT = Math.sin(dTheta);
          // Rotação em torno de +Y: x' = x*cos + z*sin, z' = -x*sin + z*cos
          const nx = dxM * cosT + dzM * sinT;
          const nz = -dxM * sinT + dzM * cosT;
          pushDx += nx - dxM;
          pushDz += nz - dzM;
        }
      }

      // 2. Camas Elásticas / Trampolins (vy = 18 + som de mola + anel de partículas)
      for (const tr of trampolines) {
        if (tr.cooldown > 0) tr.cooldown = Math.max(0, tr.cooldown - delta);
        if (tr.bounceAnim > 0) {
          tr.bounceAnim = Math.max(0, tr.bounceAnim - delta * 4.5);
          const dip = Math.sin(tr.bounceAnim * Math.PI) * 0.22;
          tr.padMesh.position.y = 0.54 - dip;
          tr.ringMesh.scale.setScalar(1 + dip * 1.1);
        } else {
          tr.padMesh.position.y = 0.54;
          tr.ringMesh.scale.setScalar(1 + Math.sin(elapsed * 3.5) * 0.04);
        }

        if (
          !isDriving &&
          tr.cooldown <= 0 &&
          Math.hypot(playerX - tr.x, playerZ - tr.z) <= tr.radius &&
          playerY <= 1.25
        ) {
          tr.cooldown = 0.45;
          tr.bounceAnim = 1.0;
          overrideVelY = 18.0;
          fxPool.emitBurst(tr.x, 0.7, tr.z, 18, 0x38bdf8, 6.2, 0.24, 0.65);
          fxPool.emitBurst(tr.x, 0.7, tr.z, 10, 0xfacc15, 5.2, 0.2, 0.55);
          onTrampolineBounce();
        }
      }

      // 3. Escorregador Gigante Colorido: desliza suavemente pela rampa até a base
      if (
        !isDriving &&
        playerX >= 12.9 &&
        playerX <= 19.35 &&
        Math.abs(playerZ - SLIDE_Z) <= 1.15 &&
        Math.abs(playerY - supportY) <= 0.45
      ) {
        slideVx = -8.6;
        slideVz = (SLIDE_Z - playerZ) * 3.5;
      }

      // 4. Arcos Aéreos de Impulso na Pista de Manobras
      for (const ba of boostArches) {
        if (ba.cooldown > 0) ba.cooldown = Math.max(0, ba.cooldown - delta);
        ba.ring.rotation.x = Math.sin(elapsed * 2.2) * 0.08;
        const distArch = Math.hypot(playerX - ba.x, playerY + 1.0 - ba.y, playerZ - ba.z);
        if (ba.cooldown <= 0 && distArch < 2.9) {
          ba.cooldown = 4.0;
          fxPool.emitBurst(ba.x, ba.y, ba.z, 22, 0xfacc15, 7.2, 0.28, 0.75);
          onStuntBoost(ba.label);
        }
      }

      // 5. Física das Bolas (Futebol & Basquete) na Mini-Quadra
      const moverRadius = isDriving ? 1.2 : 0.62;
      for (const b of balls) {
        if (b.scoreCooldown > 0) b.scoreCooldown = Math.max(0, b.scoreCooldown - delta);

        // Chute / Empurrão pelo jogador ou veículo
        const dxB = b.x - playerX;
        const dzB = b.z - playerZ;
        const distB = Math.hypot(dxB, dzB);
        const minDist = moverRadius + b.radius;
        if (distB < minDist && playerY < 1.6) {
          const nx = distB > 0.001 ? dxB / distB : 1;
          const nz = distB > 0.001 ? dzB / distB : 0;
          const kickPower = Math.max(7.5, Math.hypot(playerVx, playerVz) * 1.45);
          b.vx = nx * kickPower + playerVx * 0.35;
          b.vz = nz * kickPower + playerVz * 0.35;
          b.vy = Math.max(b.vy, b.kind === 'basquete' ? 6.2 : 3.6);
          b.x = playerX + nx * (minDist + 0.04);
          b.z = playerZ + nz * (minDist + 0.04);
        }

        // Gravidade, quique e atrito no chão
        b.vy -= 18.5 * delta;
        b.x += b.vx * delta;
        b.y += b.vy * delta;
        b.z += b.vz * delta;

        if (b.y < b.radius) {
          b.y = b.radius;
          if (Math.abs(b.vy) > 1.2) {
            b.vy = -b.vy * 0.58;
          } else {
            b.vy = 0;
          }
        }
        const damp = Math.exp(-1.8 * delta);
        b.vx *= damp;
        b.vz *= damp;

        // Mantém as bolas próximas da área da quadra (rebote suave nas bordas invisíveis)
        const minBx = COURT_X - COURT_W / 2 - 1.5;
        const maxBx = COURT_X + COURT_W / 2 + 1.5;
        const minBz = COURT_Z - COURT_D / 2 - 1.5;
        const maxBz = COURT_Z + COURT_D / 2 + 1.5;
        if (b.x < minBx || b.x > maxBx) {
          b.x = THREE.MathUtils.clamp(b.x, minBx, maxBx);
          b.vx = -b.vx * 0.65;
        }
        if (b.z < minBz || b.z > maxBz) {
          b.z = THREE.MathUtils.clamp(b.z, minBz, maxBz);
          b.vz = -b.vz * 0.65;
        }

        // Detecta GOL na Mini-Trave!
        if (
          b.scoreCooldown <= 0 &&
          b.x <= goalX - 0.1 &&
          Math.abs(b.z - COURT_Z) < 1.45 &&
          b.y < 1.85
        ) {
          b.scoreCooldown = 2.5;
          fxPool.emitBurst(goalX, 1.2, COURT_Z, 20, 0x22c55e, 6.5, 0.25, 0.7);
          b.x = b.homeX;
          b.y = 1.2;
          b.z = b.homeZ;
          b.vx = 0;
          b.vy = 0;
          b.vz = 0;
          onGoalScored('futebol');
        }

        // Detecta CESTA na Tabela de Basquete!
        if (
          b.scoreCooldown <= 0 &&
          Math.hypot(b.x - (hoopX - 0.5), b.z - COURT_Z) < 0.95 &&
          b.y > 2.2
        ) {
          b.scoreCooldown = 2.5;
          fxPool.emitBurst(hoopX - 0.5, 2.95, COURT_Z, 20, 0xf97316, 6.5, 0.25, 0.7);
          b.x = b.homeX;
          b.y = 1.2;
          b.z = b.homeZ;
          b.vx = 0;
          b.vy = 0;
          b.vz = 0;
          onGoalScored('basquete');
        }

        b.mesh.position.set(b.x, b.y, b.z);
        b.mesh.rotation.x += b.vz * delta * 1.4;
        b.mesh.rotation.z -= b.vx * delta * 1.4;
      }

      fxPool.update(delta);

      return {
        overrideVelY,
        pushDx,
        pushDz,
        slideVx,
        slideVz,
        supportY,
      };
    },
    dispose: () => {
      scene.remove(group);
      fxPool.mesh.geometry.dispose();
      (fxPool.mesh.material as THREE.Material).dispose();
      for (const g of ownedGeos) g.dispose();
      for (const m of ownedMats) m.dispose();
      for (const t of ownedTexs) t.dispose();
    },
  };
}
