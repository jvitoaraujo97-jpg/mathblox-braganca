import * as THREE from 'three';
import { createFlora, FloraPlacement } from './regionalFlora';

/**
 * Orla de Bragança (PA) como ficou depois da reforma entregue em 2023.
 *
 * Referências (fotos da orla reformada e vista aérea):
 *  - calçada de cima em pedra portuguesa, guarda-corpo vermelho com tubos brancos
 *  - talude gramado com escadarias brancas descendo até o passeio de baixo
 *  - passeio de baixo em piso bege com desenhos escuros e medalhões, faixa vermelha
 *    junto à água, balizadores vermelhos e bancos brancos de concreto
 *  - quiosques brancos com telhado cinza de quatro águas
 *  - coqueiros novos em canteiros redondos
 *  - palco com cobertura redonda branca sobre colunas
 *  - letreiro "BRAGANÇA", letras verdes sobre base azul, com coração vermelho
 *  - água barrenta do Caeté
 *  - igreja branca com torre de detalhes azuis (Igreja de São Benedito) do lado da cidade
 *
 * Medidas, quantidades e a posição exata de cada elemento são aproximações.
 */

export const ORLA_WATER_Y = -1.35;

export interface OrlaContext {
  addCollider: (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    blockPlayer?: boolean,
  ) => void;
  cameraOccluders: THREE.Mesh[];
  lowQuality: boolean;
  /** Cor de destaque de cada quiosque (faixa do toldo), na ordem de `kiosks`. */
  kiosks: { x: number; z: number; accent: number }[];
}

export interface OrlaRig {
  group: THREE.Group;
  update: (elapsed: number) => void;
  dispose: () => void;
}

// ---------------------------------------------------------------------------
// Texturas
// ---------------------------------------------------------------------------

/** Piso do passeio de baixo: bege com volutas escuras e medalhões. */
function makePromenadeTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#ddd0b4';
  ctx.fillRect(0, 0, w, h);
  // Placas do piso
  ctx.strokeStyle = 'rgba(90,70,50,0.18)';
  ctx.lineWidth = 1;
  for (let x = 0; x < w; x += 32) ctx.strokeRect(x, 0, 32, h);
  for (let y = 0; y < h; y += 32) ctx.strokeRect(0, y, w, 32);
  // Volutas
  ctx.strokeStyle = '#5b4a3a';
  ctx.lineWidth = 9;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let x = 0; x <= w; x += 6) {
    const y = h / 2 + Math.sin((x / w) * Math.PI * 4) * 58;
    if (x === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
  // Medalhão com espiral
  const cx = w * 0.375;
  const cy = h / 2;
  ctx.fillStyle = '#c9b48d';
  ctx.beginPath();
  ctx.arc(cx, cy, 46, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(cx, cy, 46, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  for (let a = 0; a < Math.PI * 6; a += 0.15) {
    const r = 4 + a * 2.1;
    const px = cx + Math.cos(a) * r;
    const py = cy + Math.sin(a) * r;
    if (a === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.lineWidth = 4;
  ctx.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

/** Letras do letreiro (fundo transparente). */
function makeLetterSignTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, c.width, c.height);
  ctx.font = '900 168px "Baloo 2", "Arial Black", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  // Coração vermelho vazado atrás do "Ç"
  ctx.strokeStyle = '#e02424';
  ctx.lineWidth = 16;
  const hx = 700;
  const hy = 118;
  ctx.beginPath();
  ctx.moveTo(hx, hy + 70);
  ctx.bezierCurveTo(hx - 120, hy - 10, hx - 70, hy - 105, hx, hy - 45);
  ctx.bezierCurveTo(hx + 70, hy - 105, hx + 120, hy - 10, hx, hy + 70);
  ctx.stroke();
  // Texto com contorno escuro (volume)
  ctx.lineWidth = 22;
  ctx.strokeStyle = '#0f5130';
  ctx.strokeText('BRAGANÇA', 512, 140);
  ctx.fillStyle = '#2fb35a';
  ctx.fillText('BRAGANÇA', 512, 132);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeSignBaseTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#1d5fb8';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 64px "Baloo 2", "Arial", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('Pérola do Caeté', 512, 68);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ---------------------------------------------------------------------------
// Orla
// ---------------------------------------------------------------------------

/**
 * Faixas (z diminui em direção ao rio):
 *   -118.75 .. -126.25  calçada de cima (já existe na praça, pedra portuguesa)
 *   -126.1              guarda-corpo vermelho e branco (com abertura no trapiche)
 *   -126.3 .. -130.3    talude gramado com escadarias
 *   -130.3 .. -136.3    passeio de baixo + faixa vermelha
 *   < -136.3            Rio Caeté
 */
export function buildReformedOrla(parent: THREE.Object3D, ctx: OrlaContext): OrlaRig {
  const group = new THREE.Group();
  group.name = 'orla-braganca-2023';
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];
  const G = <T extends THREE.BufferGeometry>(g: T) => (geos.push(g), g);
  const M = <T extends THREE.Material>(m: T) => (mats.push(m), m);
  const { addCollider, cameraOccluders } = ctx;

  const X0 = -55;
  const X1 = 115;
  const LEN = X1 - X0;
  const CX = (X0 + X1) / 2;
  const GAP = 5.5; // abertura do trapiche em x ∈ [-5.5, 5.5]

  const red = M(new THREE.MeshStandardMaterial({ color: 0xc8262c, roughness: 0.45 }));
  const white = M(new THREE.MeshStandardMaterial({ color: 0xf5f3ee, roughness: 0.5 }));
  const concrete = M(new THREE.MeshStandardMaterial({ color: 0xb9b4aa, roughness: 0.9 }));
  const grass = M(new THREE.MeshStandardMaterial({ color: 0x5f9a3e, roughness: 0.95 }));
  const roofGrey = M(new THREE.MeshStandardMaterial({ color: 0x6b6f76, roughness: 0.7 }));
  const doorBrown = M(new THREE.MeshStandardMaterial({ color: 0x6a3f22, roughness: 0.7 }));
  const wood = M(new THREE.MeshStandardMaterial({ color: 0x8a5a32, roughness: 0.8 }));

  // ---- Guarda-corpo: postes vermelhos + 2 tubos brancos --------------------
  const railSegs = [
    { a: X0, b: -GAP },
    { a: GAP, b: X1 },
  ];
  const postGeo = G(new THREE.BoxGeometry(0.16, 1.15, 0.16));
  const postsPerSeg = railSegs.map((s) => Math.floor((s.b - s.a) / 2.4) + 1);
  const posts = new THREE.InstancedMesh(
    postGeo,
    red,
    postsPerSeg.reduce((a, b) => a + b, 0),
  );
  const dummy = new THREE.Object3D();
  let pi = 0;
  railSegs.forEach((s, si) => {
    const n = postsPerSeg[si];
    for (let i = 0; i < n; i++) {
      dummy.position.set(s.a + ((s.b - s.a) * i) / Math.max(1, n - 1), 0.85, -126.1);
      dummy.updateMatrix();
      posts.setMatrixAt(pi++, dummy.matrix);
    }
    const w = s.b - s.a;
    const mx = (s.a + s.b) / 2;
    for (const y of [0.85, 1.35]) {
      const tubeMesh = new THREE.Mesh(G(new THREE.CylinderGeometry(0.06, 0.06, w, 8)), white);
      tubeMesh.rotation.z = Math.PI / 2;
      tubeMesh.position.set(mx, y, -126.1);
      group.add(tubeMesh);
    }
    addCollider(mx, 0.7, -126.1, w, 1.4, 0.6, true);
  });
  group.add(posts);

  // ---- Talude gramado -------------------------------------------------------
  const PROM_TOP = -0.75;
  const slopeRun = 4;
  const slopeDrop = 0.27 - PROM_TOP;
  const slopeLen = Math.hypot(slopeRun, slopeDrop);
  const slopeAngle = Math.atan2(slopeDrop, slopeRun);
  const talude = new THREE.Mesh(G(new THREE.BoxGeometry(LEN, 0.3, slopeLen)), grass);
  talude.position.set(CX, (0.27 + PROM_TOP) / 2 - 0.15, -126.3 - slopeRun / 2);
  talude.rotation.x = -slopeAngle;
  talude.receiveShadow = true;
  group.add(talude);
  // Escadarias brancas descendo o talude
  const stairXs: number[] = [];
  for (let x = X0 + 12; x < X1 - 6; x += 26) if (Math.abs(x) > 9) stairXs.push(x);
  stairXs.forEach((sx) => {
    const st = new THREE.Group();
    const steps = 5;
    for (let i = 0; i < steps; i++) {
      const step = new THREE.Mesh(G(new THREE.BoxGeometry(2.6, 0.22, slopeRun / steps)), white);
      step.position.set(
        0,
        0.27 - (slopeDrop * (i + 0.5)) / steps,
        -126.3 - (slopeRun * (i + 0.5)) / steps,
      );
      step.receiveShadow = true;
      st.add(step);
    }
    // Muretas laterais da escada
    for (const side of [-1, 1]) {
      const wall = new THREE.Mesh(G(new THREE.BoxGeometry(0.22, 0.4, slopeLen)), white);
      wall.position.set(side * 1.4, (0.27 + PROM_TOP) / 2 + 0.15, -126.3 - slopeRun / 2);
      wall.rotation.x = -slopeAngle;
      st.add(wall);
    }
    st.position.x = sx;
    group.add(st);
  });

  // ---- Passeio de baixo -----------------------------------------------------
  const promTex = makePromenadeTexture();
  promTex.repeat.set(LEN / 12, 1);
  texs.push(promTex);
  const promMat = M(new THREE.MeshStandardMaterial({ map: promTex, roughness: 0.75 }));
  const PROM_Z0 = -130.3;
  const PROM_Z1 = -136.3;
  const promDepth = PROM_Z0 - PROM_Z1;
  const wallH = PROM_TOP - (ORLA_WATER_Y - 0.6);
  const promenade = new THREE.Mesh(G(new THREE.BoxGeometry(LEN, wallH, promDepth)), [
    concrete,
    concrete,
    promMat,
    concrete,
    concrete,
    concrete,
  ]);
  promenade.position.set(CX, PROM_TOP - wallH / 2, (PROM_Z0 + PROM_Z1) / 2);
  promenade.receiveShadow = true;
  group.add(promenade);
  // Faixa vermelha (ciclovia) junto à água
  const stripe = new THREE.Mesh(G(new THREE.BoxGeometry(LEN, 0.03, 1.1)), red);
  stripe.position.set(CX, PROM_TOP + 0.015, PROM_Z1 + 0.9);
  group.add(stripe);
  // Balizadores vermelhos + bancos brancos
  const bollardGeo = G(new THREE.CylinderGeometry(0.12, 0.14, 0.8, 8));
  const nBollards = Math.floor(LEN / 4);
  const bollards = new THREE.InstancedMesh(bollardGeo, red, nBollards);
  for (let i = 0; i < nBollards; i++) {
    dummy.position.set(X0 + 2 + i * 4, PROM_TOP + 0.4, PROM_Z1 + 0.2);
    dummy.updateMatrix();
    bollards.setMatrixAt(i, dummy.matrix);
  }
  group.add(bollards);
  const benchGeo = G(new THREE.BoxGeometry(2.4, 0.45, 0.7));
  const benchXs: number[] = [];
  for (let x = X0 + 6; x < X1 - 4; x += 12) if (Math.abs(x) > 7) benchXs.push(x);
  const benches = new THREE.InstancedMesh(benchGeo, white, benchXs.length);
  benchXs.forEach((bx, i) => {
    dummy.position.set(bx, PROM_TOP + 0.22, -131.4);
    dummy.updateMatrix();
    benches.setMatrixAt(i, dummy.matrix);
  });
  group.add(benches);

  // ---- Quiosques brancos com telhado cinza ----------------------------------
  const kioskBody = G(new THREE.BoxGeometry(3.4, 2.5, 3.0));
  const kioskRoof = G(new THREE.ConeGeometry(2.9, 1.2, 4, 1));
  const kioskDoor = G(new THREE.BoxGeometry(1.0, 1.9, 0.06));
  const kioskAwning = G(new THREE.BoxGeometry(3.6, 0.22, 0.9));
  ctx.kiosks.forEach((k) => {
    const kg = new THREE.Group();
    kg.position.set(k.x, 0.27, k.z);
    const body = new THREE.Mesh(kioskBody, white);
    body.position.y = 1.25;
    const roof = new THREE.Mesh(kioskRoof, roofGrey);
    roof.position.y = 3.1;
    roof.rotation.y = Math.PI / 4;
    const door = new THREE.Mesh(kioskDoor, doorBrown);
    door.position.set(-0.7, 0.95, 1.53);
    const awningMat = M(new THREE.MeshStandardMaterial({ color: k.accent, roughness: 0.55 }));
    const awning = new THREE.Mesh(kioskAwning, awningMat);
    awning.position.set(0, 2.25, 1.9);
    awning.rotation.x = 0.25;
    body.castShadow = roof.castShadow = true;
    kg.add(body, roof, door, awning);
    group.add(kg);
    cameraOccluders.push(body, roof);
    addCollider(k.x, 1.4, k.z, 4.2, 2.8, 4.2, true);
  });

  // ---- Palco com cobertura redonda ------------------------------------------
  const stage = new THREE.Group();
  stage.position.set(104, 0.27, -122.5);
  const disc = new THREE.Mesh(G(new THREE.CylinderGeometry(5.2, 5.0, 0.4, 40)), white);
  disc.position.y = 5.4;
  disc.castShadow = true;
  const floor = new THREE.Mesh(G(new THREE.CylinderGeometry(3.4, 3.4, 0.06, 32)), concrete);
  floor.position.y = 0.03;
  stage.add(disc, floor);
  const colGeo = G(new THREE.CylinderGeometry(0.2, 0.2, 5.3, 10));
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
    const col = new THREE.Mesh(colGeo, white);
    col.position.set(Math.cos(a) * 2.9, 2.7, Math.sin(a) * 2.9);
    col.castShadow = true;
    stage.add(col);
    addCollider(104 + Math.cos(a) * 2.9, 2.7, -122.5 + Math.sin(a) * 2.9, 0.5, 5.4, 0.5, true);
  }
  group.add(stage);

  // ---- Letreiro BRAGANÇA ----------------------------------------------------
  const letterTex = makeLetterSignTexture();
  const baseTex = makeSignBaseTexture();
  texs.push(letterTex, baseTex);
  const sign = new THREE.Group();
  sign.position.set(-15, 0.27, -124.4);
  const baseSide = M(new THREE.MeshStandardMaterial({ color: 0x1d5fb8, roughness: 0.5 }));
  const baseFront = M(new THREE.MeshStandardMaterial({ map: baseTex, roughness: 0.5 }));
  const base = new THREE.Mesh(G(new THREE.BoxGeometry(9.4, 0.8, 1.0)), [
    baseSide,
    baseSide,
    baseSide,
    baseSide,
    baseFront,
    baseSide,
  ]);
  base.position.y = 0.4;
  sign.add(base);
  const letterMat = M(
    new THREE.MeshStandardMaterial({
      map: letterTex,
      alphaTest: 0.35,
      roughness: 0.4,
      side: THREE.DoubleSide,
    }),
  );
  const letterGeo = G(new THREE.PlaneGeometry(9.4, 2.35));
  // Várias camadas dão espessura às letras
  for (let i = 0; i < 4; i++) {
    const l = new THREE.Mesh(letterGeo, letterMat);
    l.position.set(0, 0.8 + 1.15, 0.12 - i * 0.08);
    sign.add(l);
  }
  group.add(sign);
  cameraOccluders.push(base);
  addCollider(-15, 0.6, -124.4, 9.4, 1.2, 1.0, true);

  // ---- Coqueiros novos em canteiros redondos ---------------------------------
  const avoid = [...ctx.kiosks.map((k) => k.x), -15, 104];
  const upperPalms: FloraPlacement[] = [];
  for (let x = X0 + 4; x <= X1 - 4; x += 11) {
    if (Math.abs(x) < 8) continue;
    if (avoid.some((ax) => Math.abs(ax - x) < (ax === -15 ? 7 : 4.5))) continue;
    upperPalms.push({
      x,
      z: -124.9,
      scale: 0.55 + ((x * 7) % 5) * 0.02,
      rotY: (x * 1.7) % (Math.PI * 2),
    });
  }
  const lowerPalms: FloraPlacement[] = [];
  for (let x = X0 + 10; x <= X1 - 6; x += 16) {
    if (Math.abs(x) < 8) continue;
    lowerPalms.push({ x, z: -133.4, y: PROM_TOP, scale: 0.6, rotY: (x * 2.3) % (Math.PI * 2) });
  }
  const planterGeo = G(new THREE.CylinderGeometry(0.75, 0.68, 0.55, 16));
  const allPalms = [...upperPalms, ...lowerPalms];
  const planters = new THREE.InstancedMesh(planterGeo, white, allPalms.length);
  allPalms.forEach((p, i) => {
    dummy.position.set(p.x, (p.y ?? 0.27) + 0.27, p.z);
    dummy.updateMatrix();
    planters.setMatrixAt(i, dummy.matrix);
  });
  group.add(planters);
  upperPalms.forEach((p) => addCollider(p.x, 0.6, p.z, 1.4, 1.2, 1.4, true));
  const palms = createFlora(
    { coqueiro: allPalms.map((p) => ({ ...p, y: (p.y ?? 0.27) + 0.45 })) },
    { castShadow: !ctx.lowQuality, sway: 1 },
  );
  group.add(palms.group);

  // ---- Barcos no Caeté ------------------------------------------------------
  const hullColors = [0xc8262c, 0x1d5fb8, 0xc8262c, 0x1d5fb8, 0x2f8f4e];
  const boats: { g: THREE.Group; phase: number }[] = [];
  const boatSpots = [
    { x: -9, z: -144, r: 0.12 },
    { x: 9, z: -145, r: -0.18 },
    { x: 22, z: -141, r: 0.3 },
    { x: -26, z: -142, r: -0.1 },
    { x: 46, z: -148, r: 0.5 },
  ];
  const hullGeo = G(new THREE.BoxGeometry(5.4, 0.7, 1.8));
  const bowGeo = G(new THREE.ConeGeometry(0.9, 1.6, 4));
  const deckGeo = G(new THREE.BoxGeometry(4.4, 0.14, 1.4));
  const roofGeo = G(new THREE.BoxGeometry(2.4, 0.1, 1.6));
  const roofPostGeo = G(new THREE.CylinderGeometry(0.05, 0.05, 1.1, 5));
  boatSpots.forEach((b, i) => {
    const g = new THREE.Group();
    g.position.set(b.x, ORLA_WATER_Y + 0.15, b.z);
    g.rotation.y = b.r;
    const hullMat = M(
      new THREE.MeshStandardMaterial({ color: hullColors[i % hullColors.length], roughness: 0.5 }),
    );
    const hull = new THREE.Mesh(hullGeo, hullMat);
    const bow = new THREE.Mesh(bowGeo, hullMat);
    bow.rotation.z = -Math.PI / 2;
    bow.rotation.x = Math.PI / 4;
    bow.scale.set(1, 1, 0.55);
    bow.position.x = 3.4;
    const deck = new THREE.Mesh(deckGeo, white);
    deck.position.y = 0.38;
    const roof = new THREE.Mesh(roofGeo, i % 2 ? white : wood);
    roof.position.set(-0.6, 1.5, 0);
    g.add(hull, bow, deck, roof);
    for (const [px, pz] of [
      [-1.6, -0.7],
      [-1.6, 0.7],
      [0.4, -0.7],
      [0.4, 0.7],
    ]) {
      const p = new THREE.Mesh(roofPostGeo, white);
      p.position.set(px, 0.95, pz);
      g.add(p);
    }
    group.add(g);
    boats.push({ g, phase: i * 1.3 });
  });

  parent.add(group);
  return {
    group,
    update: (t) => {
      palms.update(t);
      for (const b of boats) {
        b.g.position.y = ORLA_WATER_Y + 0.15 + Math.sin(t * 2 + b.phase) * 0.07;
        b.g.rotation.z = Math.sin(t * 1.6 + b.phase) * 0.035;
      }
    },
    dispose: () => {
      parent.remove(group);
      palms.dispose();
      posts.dispose();
      bollards.dispose();
      benches.dispose();
      planters.dispose();
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      texs.forEach((t) => t.dispose());
    },
  };
}

// ---------------------------------------------------------------------------
// Igreja de São Benedito (branca, torre central com detalhes azuis)
// ---------------------------------------------------------------------------

/** Fachada voltada para +Z local. Formas e proporções aproximadas. */
export function buildWhiteChurch(): {
  group: THREE.Group;
  occluders: THREE.Mesh[];
  dispose: () => void;
} {
  const group = new THREE.Group();
  group.name = 'igreja-sao-benedito';
  const geos: THREE.BufferGeometry[] = [];
  const G = <T extends THREE.BufferGeometry>(g: T) => (geos.push(g), g);
  const white = new THREE.MeshStandardMaterial({ color: 0xf7f5ef, roughness: 0.6 });
  const blue = new THREE.MeshStandardMaterial({ color: 0x2f67b8, roughness: 0.5 });
  const roof = new THREE.MeshStandardMaterial({ color: 0x9a4a32, roughness: 0.8 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x3a2a20, roughness: 0.8 });
  const occluders: THREE.Mesh[] = [];

  const W = 10;
  const D = 16;
  const H = 7.5;
  const nave = new THREE.Mesh(G(new THREE.BoxGeometry(W, H, D)), white);
  nave.position.y = H / 2;
  occluders.push(nave);
  // Telhado de duas águas
  const roofShape = new THREE.Shape();
  roofShape.moveTo(-W / 2 - 0.4, 0);
  roofShape.lineTo(0, 3.2);
  roofShape.lineTo(W / 2 + 0.4, 0);
  roofShape.closePath();
  const roofMesh = new THREE.Mesh(
    G(new THREE.ExtrudeGeometry(roofShape, { depth: D - 0.4, bevelEnabled: false })),
    roof,
  );
  roofMesh.position.set(0, H, -D / 2 + 0.2);
  occluders.push(roofMesh);
  // Frontão da fachada
  const pedShape = new THREE.Shape();
  pedShape.moveTo(-W / 2, 0);
  pedShape.quadraticCurveTo(-W / 4, 2.2, -1.6, 3.4);
  pedShape.lineTo(1.6, 3.4);
  pedShape.quadraticCurveTo(W / 4, 2.2, W / 2, 0);
  pedShape.closePath();
  const ped = new THREE.Mesh(
    G(new THREE.ExtrudeGeometry(pedShape, { depth: 0.5, bevelEnabled: false })),
    white,
  );
  ped.position.set(0, H, D / 2 - 0.5);
  // Frisos azuis: cornija, cunhais e moldura da porta
  const cornice = new THREE.Mesh(G(new THREE.BoxGeometry(W + 0.3, 0.3, 0.3)), blue);
  cornice.position.set(0, H, D / 2 + 0.05);
  group.add(nave, roofMesh, ped, cornice);
  for (const sx of [-1, 1]) {
    const pil = new THREE.Mesh(G(new THREE.BoxGeometry(0.5, H, 0.3)), blue);
    pil.position.set((sx * (W - 0.5)) / 2, H / 2, D / 2 + 0.05);
    group.add(pil);
  }
  // Porta em arco + janelas
  const doorShape = new THREE.Shape();
  doorShape.moveTo(-1.1, 0);
  doorShape.lineTo(-1.1, 2.6);
  doorShape.absarc(0, 2.6, 1.1, Math.PI, 0, true);
  doorShape.lineTo(1.1, 0);
  doorShape.closePath();
  const door = new THREE.Mesh(G(new THREE.ShapeGeometry(doorShape)), dark);
  door.position.set(0, 0.05, D / 2 + 0.02);
  const doorFrame = new THREE.Mesh(G(new THREE.ShapeGeometry(doorShape)), blue);
  doorFrame.scale.set(1.25, 1.12, 1);
  doorFrame.position.set(0, 0, D / 2 + 0.01);
  group.add(doorFrame, door);
  const winGeo = G(new THREE.BoxGeometry(0.9, 1.6, 0.06));
  for (const sx of [-3, 3]) {
    const w = new THREE.Mesh(winGeo, dark);
    w.position.set(sx, 4.6, D / 2 + 0.03);
    group.add(w);
  }
  // Torre central sobre a fachada
  const tower = new THREE.Mesh(G(new THREE.BoxGeometry(3.2, 6, 3.2)), white);
  tower.position.set(0, H + 3.4 + 3, D / 2 - 1.8);
  occluders.push(tower);
  const belfry = new THREE.Mesh(G(new THREE.BoxGeometry(1.2, 1.8, 3.3)), dark);
  belfry.position.set(0, H + 3.4 + 3.6, D / 2 - 1.8);
  const belfry2 = new THREE.Mesh(G(new THREE.BoxGeometry(3.3, 1.8, 1.2)), dark);
  belfry2.position.copy(belfry.position);
  const towerBand = new THREE.Mesh(G(new THREE.BoxGeometry(3.5, 0.3, 3.5)), blue);
  towerBand.position.set(0, H + 3.4 + 6, D / 2 - 1.8);
  const spire = new THREE.Mesh(G(new THREE.ConeGeometry(2.0, 3.6, 4)), blue);
  spire.rotation.y = Math.PI / 4;
  spire.position.set(0, H + 3.4 + 6 + 1.95, D / 2 - 1.8);
  const crossV = new THREE.Mesh(G(new THREE.BoxGeometry(0.12, 1.1, 0.12)), white);
  crossV.position.set(0, H + 3.4 + 6 + 4.2, D / 2 - 1.8);
  const crossH = new THREE.Mesh(G(new THREE.BoxGeometry(0.6, 0.12, 0.12)), white);
  crossH.position.set(0, H + 3.4 + 6 + 4.35, D / 2 - 1.8);
  group.add(tower, belfry, belfry2, towerBand, spire, crossV, crossH);
  group.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) {
      (o as THREE.Mesh).castShadow = true;
      (o as THREE.Mesh).receiveShadow = true;
    }
  });
  return {
    group,
    occluders,
    dispose: () => {
      geos.forEach((g) => g.dispose());
      [white, blue, roof, dark].forEach((m) => m.dispose());
    },
  };
}
