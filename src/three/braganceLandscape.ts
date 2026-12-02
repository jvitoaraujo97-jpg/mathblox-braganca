import * as THREE from 'three';
import { createFlora, FloraPlacement, FloraRig, scatterInBand } from './regionalFlora';

/**
 * Paisagem de Bragança (PA) para a praça e os modos de jogo:
 *  - margem oposta do Rio Caeté: lamaçal, paredão de mangue e relevo com mata de várzea
 *  - piso de pedra portuguesa da orla
 *  - casario colonial com fachada de azulejo português, platibanda e janelas altas
 *
 * Referências: fotos da orla reformada (2023) e roteiro turístico UFPA
 * (casario com azulejos portugueses). A orla em si fica em bragancaOrla.ts.
 * Cores do casario e desenho do piso são aproximações.
 */

// ---------------------------------------------------------------------------
// Texturas procedurais
// ---------------------------------------------------------------------------

let portugueseStoneTex: THREE.CanvasTexture | null = null;

/** Pedra portuguesa: mosaico de pedrinhas claras com ondas escuras. */
export function getPortugueseStoneTexture(): THREE.CanvasTexture {
  if (portugueseStoneTex) return portugueseStoneTex;
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#e9e4d8';
  ctx.fillRect(0, 0, size, size);

  // Faixas onduladas escuras (desenho clássico de calçadão)
  ctx.fillStyle = '#3d3a36';
  for (let band = -1; band < 3; band++) {
    ctx.beginPath();
    const y0 = band * 256 + 60;
    ctx.moveTo(0, y0);
    for (let x = 0; x <= size; x += 8) ctx.lineTo(x, y0 + Math.sin((x / size) * Math.PI * 2) * 60);
    for (let x = size; x >= 0; x -= 8)
      ctx.lineTo(x, y0 + 110 + Math.sin((x / size) * Math.PI * 2) * 60);
    ctx.closePath();
    ctx.fill();
  }

  // Juntas das pedrinhas (grade irregular)
  let seed = 7;
  const r = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
  ctx.strokeStyle = 'rgba(0,0,0,0.16)';
  ctx.lineWidth = 1;
  for (let y = 0; y < size; y += 14) {
    for (let x = (y / 14) % 2 ? 0 : 7; x < size; x += 14) {
      const w = 11 + r() * 4;
      const h = 11 + r() * 4;
      ctx.strokeRect(x + r() * 1.5, y + r() * 1.5, w, h);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.userData.isSharedCachedTexture = true;
  portugueseStoneTex = tex;
  return tex;
}

const azulejoCache = new Map<string, THREE.CanvasTexture>();

/** Azulejo português (padrão geométrico) para fachadas do casario. */
export function getAzulejoTexture(ink = '#1f4fa3', base = '#f4f1e8'): THREE.CanvasTexture {
  const key = `${ink}|${base}`;
  const cached = azulejoCache.get(key);
  if (cached) return cached;
  const s = 128;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, s, s);
  ctx.strokeStyle = ink;
  ctx.fillStyle = ink;
  ctx.lineWidth = 5;
  // Losango central + quartos de círculo nos cantos (encaixam ao repetir)
  ctx.beginPath();
  ctx.moveTo(s / 2, 18);
  ctx.lineTo(s - 18, s / 2);
  ctx.lineTo(s / 2, s - 18);
  ctx.lineTo(18, s / 2);
  ctx.closePath();
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(s / 2, s / 2, 12, 0, Math.PI * 2);
  ctx.fill();
  for (const [cx, cy] of [
    [0, 0],
    [s, 0],
    [0, s],
    [s, s],
  ]) {
    ctx.beginPath();
    ctx.arc(cx, cy, 30, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(0,0,0,0.12)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, s - 2, s - 2);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.userData.isSharedCachedTexture = true;
  azulejoCache.set(key, tex);
  return tex;
}

// ---------------------------------------------------------------------------
// Casario colonial
// ---------------------------------------------------------------------------

export interface ColonialHouseOptions {
  width: number;
  height: number;
  depth: number;
  /** Cor da pintura (quando a fachada não é de azulejo). */
  color: number;
  /** Fachada revestida de azulejo (casas das famílias tradicionais). */
  azulejo?: boolean;
  azulejoInk?: string;
  /** Dois pavimentos com sacadas de ferro. */
  sobrado?: boolean;
  seed?: number;
}

/**
 * Casa/sobrado colonial: platibanda no topo (esconde o telhado), cornija branca,
 * portas e janelas altas em arco abatido com molduras brancas e venezianas verdes.
 * A fachada principal fica voltada para +Z.
 */
export function buildColonialHouse(opts: ColonialHouseOptions): {
  group: THREE.Group;
  occluders: THREE.Mesh[];
  dispose: () => void;
} {
  const { width: w, height: h, depth: d } = opts;
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const G = <T extends THREE.BufferGeometry>(g: T) => (geos.push(g), g);
  const M = <T extends THREE.Material>(m: T) => (mats.push(m), m);

  const wallMat = M(new THREE.MeshStandardMaterial({ color: opts.color, roughness: 0.78 }));
  const trimMat = M(new THREE.MeshStandardMaterial({ color: 0xf7f4ec, roughness: 0.6 }));
  const shutterMat = M(
    new THREE.MeshStandardMaterial({
      color: opts.seed && opts.seed % 2 ? 0x2f6b4f : 0x6b3f2a,
      roughness: 0.7,
    }),
  );
  const glassMat = M(
    new THREE.MeshStandardMaterial({ color: 0x1c2a38, roughness: 0.25, metalness: 0.2 }),
  );
  const roofMat = M(new THREE.MeshStandardMaterial({ color: 0xa4502c, roughness: 0.85 }));

  let facadeMat: THREE.Material = wallMat;
  if (opts.azulejo) {
    const tex = getAzulejoTexture(opts.azulejoInk).clone();
    tex.needsUpdate = true;
    tex.repeat.set(w / 1.1, h / 1.1);
    tex.userData.isSharedCachedTexture = false;
    const azMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.35, metalness: 0.05 });
    mats.push(azMat);
    facadeMat = azMat;
    group.userData.ownedTexture = tex;
  }

  // Corpo: fachada frontal com material próprio (azulejo) e laterais pintadas
  const body = new THREE.Mesh(G(new THREE.BoxGeometry(w, h, d)), [
    wallMat,
    wallMat,
    wallMat,
    wallMat,
    facadeMat,
    wallMat,
  ]);
  body.position.y = h / 2;
  body.castShadow = true;
  body.receiveShadow = true;

  // Telhado cerâmico de quatro águas, baixo (fica atrás da platibanda)
  const roof = new THREE.Mesh(G(new THREE.ConeGeometry(Math.max(w, d) * 0.7, 1.6, 4)), roofMat);
  roof.rotation.y = Math.PI / 4;
  roof.scale.set(w / Math.max(w, d), 1, d / Math.max(w, d));
  roof.position.y = h + 0.6;

  // Platibanda + cornija
  const parapet = new THREE.Mesh(G(new THREE.BoxGeometry(w + 0.2, 1.0, 0.35)), wallMat);
  parapet.position.set(0, h + 0.5, d / 2 - 0.05);
  const cornice = new THREE.Mesh(G(new THREE.BoxGeometry(w + 0.5, 0.28, 0.6)), trimMat);
  cornice.position.set(0, h + 0.02, d / 2);
  const parapetCap = new THREE.Mesh(G(new THREE.BoxGeometry(w + 0.35, 0.16, 0.5)), trimMat);
  parapetCap.position.set(0, h + 1.05, d / 2 - 0.05);
  // Frontão central triangular sobre a platibanda
  const pedShape = new THREE.Shape();
  pedShape.moveTo(-1.6, 0);
  pedShape.lineTo(1.6, 0);
  pedShape.lineTo(0, 0.9);
  pedShape.closePath();
  const pediment = new THREE.Mesh(
    G(new THREE.ExtrudeGeometry(pedShape, { depth: 0.3, bevelEnabled: false })),
    wallMat,
  );
  pediment.position.set(0, h + 1.12, d / 2 - 0.2);
  // Embasamento (barra inferior) e cunhais (pilastras de canto)
  const plinth = new THREE.Mesh(
    G(new THREE.BoxGeometry(w + 0.12, 0.6, d + 0.12)),
    M(new THREE.MeshStandardMaterial({ color: 0x8a8378, roughness: 0.9 })),
  );
  plinth.position.y = 0.3;
  group.add(body, roof, parapet, cornice, parapetCap, pediment, plinth);
  for (const sx of [-w / 2, w / 2]) {
    const pil = new THREE.Mesh(G(new THREE.BoxGeometry(0.45, h, 0.2)), trimMat);
    pil.position.set(sx, h / 2, d / 2 + 0.06);
    group.add(pil);
  }

  // Vãos da fachada: porta central e janelas altas
  const floors = opts.sobrado ? 2 : 1;
  const bays = Math.max(3, Math.round(w / 2.4)) | 1; // ímpar, porta no meio
  const bayW = w / bays;
  const openingGeo = G(new THREE.BoxGeometry(bayW * 0.46, 1, 0.12));
  const frameGeo = G(new THREE.BoxGeometry(bayW * 0.6, 1, 0.1));
  const archGeo = G(
    new THREE.CylinderGeometry(bayW * 0.3, bayW * 0.3, 0.12, 10, 1, false, 0, Math.PI),
  );
  const shutterGeo = G(new THREE.BoxGeometry(bayW * 0.22, 1, 0.08));
  const railGeo = G(new THREE.BoxGeometry(bayW * 0.7, 0.08, 0.5));
  const balusterGeo = G(new THREE.BoxGeometry(0.04, 0.8, 0.04));
  const floorH = (h - 0.6) / floors;

  for (let f = 0; f < floors; f++) {
    for (let i = 0; i < bays; i++) {
      const x = -w / 2 + bayW * (i + 0.5);
      const isDoor = f === 0 && i === Math.floor(bays / 2);
      const oh = isDoor ? floorH * 0.72 : floorH * 0.55;
      const y0 = 0.6 + f * floorH + (isDoor ? 0 : floorH * 0.18);
      const cy = y0 + oh / 2;

      const frame = new THREE.Mesh(frameGeo, trimMat);
      frame.scale.y = oh + 0.25;
      frame.position.set(x, cy, d / 2 + 0.05);
      const arch = new THREE.Mesh(archGeo, trimMat);
      arch.rotation.set(Math.PI / 2, 0, 0);
      arch.scale.set(1.08, 1, 0.6);
      arch.position.set(x, y0 + oh + 0.08, d / 2 + 0.06);
      const opening = new THREE.Mesh(openingGeo, isDoor ? shutterMat : glassMat);
      opening.scale.y = oh;
      opening.position.set(x, cy, d / 2 + 0.1);
      group.add(frame, arch, opening);

      if (!isDoor) {
        for (const side of [-1, 1]) {
          const sh = new THREE.Mesh(shutterGeo, shutterMat);
          sh.scale.y = oh;
          sh.position.set(x + side * bayW * 0.36, cy, d / 2 + 0.14);
          sh.rotation.y = side * 0.35;
          group.add(sh);
        }
      }
      // Sacada de ferro no 2º pavimento
      if (f === 1) {
        const rail = new THREE.Mesh(railGeo, trimMat);
        rail.position.set(x, y0 - 0.05, d / 2 + 0.3);
        const top = new THREE.Mesh(railGeo, shutterMat);
        top.scale.set(1, 0.6, 0.15);
        top.position.set(x, y0 + 0.75, d / 2 + 0.5);
        group.add(rail, top);
        for (let k = -2; k <= 2; k++) {
          const b = new THREE.Mesh(balusterGeo, shutterMat);
          b.position.set(x + k * bayW * 0.14, y0 + 0.35, d / 2 + 0.5);
          group.add(b);
        }
      }
    }
  }

  return {
    group,
    occluders: [body, roof, parapet],
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      (group.userData.ownedTexture as THREE.Texture | undefined)?.dispose();
    },
  };
}

// ---------------------------------------------------------------------------
// Margem oposta do Rio Caeté
// ---------------------------------------------------------------------------

export interface FarBankOptions {
  /** Linha da margem oposta (z, onde a água encontra o lamaçal). */
  shoreZ: number;
  minX: number;
  maxX: number;
  /** Profundidade da faixa de terra (para -z). */
  depth?: number;
  /** Altura máxima do relevo. */
  relief?: number;
  /** Direção da terra a partir da margem: -1 (padrão, para -z) ou +1. */
  direction?: 1 | -1;
  /** Multiplicador da densidade de árvores (0.5 no celular, por exemplo). */
  density?: number;
  seed?: number;
  /** Largura da faixa de mangue a partir da água (padrão 9). Mangue largo = margem baixa e fechada. */
  mangroveWidth?: number;
  /** Escala do mangue (min, max). Padrão [0.9, 1.35]. */
  mangroveScale?: [number, number];
}

export interface FarBankRig {
  group: THREE.Group;
  flora: FloraRig;
  heightAt: (x: number, z: number) => number;
  update: (t: number) => void;
  dispose: () => void;
}

function hash2(x: number, z: number) {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
function valueNoise(x: number, z: number) {
  const xi = Math.floor(x);
  const zi = Math.floor(z);
  const xf = x - xi;
  const zf = z - zi;
  const u = xf * xf * (3 - 2 * xf);
  const v = zf * zf * (3 - 2 * zf);
  const a = hash2(xi, zi);
  const b = hash2(xi + 1, zi);
  const c = hash2(xi, zi + 1);
  const d = hash2(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/**
 * Margem oposta: lamaçal na beira d'água, paredão de mangue-vermelho, siriúbas,
 * e atrás o relevo subindo com açaizeiros e buritis (mata de várzea / terra firme).
 */
export function buildFarBank(scene: THREE.Object3D, opts: FarBankOptions): FarBankRig {
  const depth = opts.depth ?? 80;
  const relief = opts.relief ?? 9;
  const dir = opts.direction ?? -1;
  const density = opts.density ?? 1;
  const seed = opts.seed ?? 11;
  const width = opts.maxX - opts.minX;
  const group = new THREE.Group();
  group.name = 'far-bank-caete';

  // Altura do terreno: 0 no lamaçal, sobe depois do mangue com colinas suaves
  const heightAt = (x: number, z: number) => {
    const dist = (z - opts.shoreZ) * dir; // distância para dentro da terra
    if (dist <= 0) return -0.4;
    const mudFlat = Math.min(1, dist / 6) * 0.35 - 0.3;
    const riseStart = (opts.mangroveWidth ?? 9) + 5;
    const rise = Math.max(0, (dist - riseStart) / (depth - riseStart));
    const hills =
      valueNoise(x * 0.045 + seed, z * 0.05) * 0.7 + valueNoise(x * 0.11, z * 0.12 + seed) * 0.3;
    return mudFlat + Math.pow(rise, 0.8) * relief * (0.45 + hills * 0.75);
  };

  const segX = Math.max(24, Math.round(width / 5));
  const segZ = Math.max(10, Math.round(depth / 5));
  const geo = new THREE.PlaneGeometry(width, depth, segX, segZ);
  geo.rotateX(-Math.PI / 2);
  const cx = (opts.minX + opts.maxX) / 2;
  const cz = opts.shoreZ + (dir * depth) / 2;
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const mud = new THREE.Color(0x5d4a37);
  const wetMud = new THREE.Color(0x4a3a2c);
  const forest = new THREE.Color(0x2f5d2e);
  const forestLight = new THREE.Color(0x4a7a3a);
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + cx;
    const z = pos.getZ(i) + cz;
    const y = heightAt(x, z);
    pos.setY(i, y);
    const dist = (z - opts.shoreZ) * dir;
    if (dist < 4) tmp.copy(wetMud);
    else if (dist < 8) tmp.copy(mud).lerp(forest, (dist - 4) / 8);
    else tmp.copy(forest).lerp(forestLight, valueNoise(x * 0.2, z * 0.2));
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const groundMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.95,
    flatShading: true,
  });
  const ground = new THREE.Mesh(geo, groundMat);
  ground.position.set(cx, 0, cz);
  ground.receiveShadow = true;
  group.add(ground);

  // Vegetação em faixas, da água para dentro
  const band = (from: number, to: number) => {
    const a = opts.shoreZ + dir * from;
    const b = opts.shoreZ + dir * to;
    return [Math.min(a, b), Math.max(a, b)] as const;
  };
  const n = (k: number) => Math.max(4, Math.round(k * density * (width / 200)));
  const mw = opts.mangroveWidth ?? 9;
  const [ms0, ms1] = opts.mangroveScale ?? [0.9, 1.35];
  const [m1, m2] = band(1.5, mw);
  const [s1, s2] = band(mw - 2, mw + 5);
  const [a1, a2] = band(mw + 4, Math.max(mw + 10, depth * 0.6));
  const [b1, b2] = band(depth * 0.35, depth - 4);
  const withHeight = (list: FloraPlacement[]) =>
    list.map((p) => ({ ...p, y: heightAt(p.x, p.z) - 0.1 }));

  const flora = createFlora(
    {
      mangue: withHeight(
        scatterInBand(
          seed + 1,
          Math.round(n(90) * Math.max(1, mw / 9) * 0.8),
          opts.minX,
          opts.maxX,
          m1,
          m2,
          ms0,
          ms1,
        ),
      ),
      siriuba: withHeight(scatterInBand(seed + 2, n(26), opts.minX, opts.maxX, s1, s2, 0.9, 1.2)),
      acai: withHeight(scatterInBand(seed + 3, n(46), opts.minX, opts.maxX, a1, a2, 0.85, 1.15)),
      buriti: withHeight(scatterInBand(seed + 4, n(22), opts.minX, opts.maxX, b1, b2, 0.9, 1.25)),
      mangueira: withHeight(scatterInBand(seed + 5, n(18), opts.minX, opts.maxX, b1, b2, 1.1, 1.6)),
    },
    { castShadow: false, sway: 0.8 },
  );
  group.add(flora.group);
  scene.add(group);

  return {
    group,
    flora,
    heightAt,
    update: (t) => flora.update(t),
    dispose: () => {
      scene.remove(group);
      geo.dispose();
      groundMat.dispose();
      flora.dispose();
    },
  };
}
