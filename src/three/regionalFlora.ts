import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Flora do Nordeste Paraense para os cenários 3D (low-poly, facetado).
 *
 * Cada espécie vira UMA geometria mesclada com cores por vértice, desenhada
 * com InstancedMesh: 1 draw call por espécie, não importa quantas árvores.
 * Um shader leve faz as copas balançarem com o vento.
 *
 * Espécies:
 *  - acai      Açaizeiro (Euterpe oleracea): touceira de estipes finos, folhas pendentes e cacho roxo
 *  - buriti    Buritizeiro / miritizeiro (Mauritia flexuosa): tronco grosso e folhas em leque
 *  - imperial  Palmeira-imperial: tronco cinza-claro liso e capitel verde (orla de Bragança)
 *  - coqueiro  Coqueiro de praia, tronco curvo (Ajuruteua)
 *  - mangue    Mangue-vermelho (Rhizophora mangle) com raízes-escora em arco
 *  - siriuba   Siriúba / mangue-preto (Avicennia): copa baixa e larga, pneumatóforos
 *  - cajueiro  Cajueiro de restinga: galhos tortos e baixos, copa espalhada
 *  - mangueira Mangueira urbana (ruas e praças do Pará): copa densa e redonda
 */
export type FloraSpecies =
  | 'acai'
  | 'buriti'
  | 'imperial'
  | 'coqueiro'
  | 'mangue'
  | 'siriuba'
  | 'cajueiro'
  | 'mangueira';

export interface FloraPlacement {
  x: number;
  z: number;
  y?: number;
  scale?: number;
  rotY?: number;
  /** Variação de cor (0..1). Padrão: derivada da posição. */
  tint?: number;
}

type Part = { geo: THREE.BufferGeometry; color: THREE.ColorRepresentation };

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _v = new THREE.Vector3();
const _s = new THREE.Vector3();

function place(
  geo: THREE.BufferGeometry,
  pos: [number, number, number],
  rot: [number, number, number] = [0, 0, 0],
  scale: [number, number, number] = [1, 1, 1],
): THREE.BufferGeometry {
  _e.set(rot[0], rot[1], rot[2], 'YXZ');
  _q.setFromEuler(_e);
  _m.compose(_v.set(...pos), _q, _s.set(...scale));
  geo.applyMatrix4(_m);
  return geo;
}

/** Pseudo-aleatório determinístico para variações reproduzíveis. */
function rng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Folha de palmeira pinada: ráquis curvada para baixo com folíolos finos dos
 * dois lados (aspecto de "pena"), como no açaizeiro, coqueiro e palmeira-imperial.
 * Aponta para +Z a partir da origem. `width` é o comprimento dos folíolos.
 */
function frondGeometry(length: number, width: number, droop: number, segments = 9, hang = 0.55) {
  const pos: number[] = [];
  const spine = (t: number): [number, number, number] => [0, -droop * t * t, length * t];
  // Ráquis (faixa estreita)
  for (let i = 0; i < segments; i++) {
    const a = spine(i / segments);
    const b = spine((i + 1) / segments);
    const r = 0.05 * (1 - i / segments) + 0.015;
    pos.push(a[0] - r, a[1], a[2], b[0] - r, b[1], b[2], b[0] + r, b[1], b[2]);
    pos.push(a[0] - r, a[1], a[2], b[0] + r, b[1], b[2], a[0] + r, a[1], a[2]);
  }
  // Folíolos
  const count = segments * 2;
  for (let i = 1; i < count; i++) {
    const t = i / count;
    const p = spine(t);
    const q = spine(Math.min(1, t + 0.5 / count));
    // Mais longos no meio da folha, curtos na base e na ponta
    const len = width * Math.pow(Math.sin(Math.PI * Math.min(0.97, t * 0.92 + 0.06)), 0.7);
    for (const side of [-1, 1]) {
      const tip: [number, number, number] = [side * len, p[1] - len * hang, p[2] + len * 0.35];
      const w = 0.07;
      pos.push(p[0], p[1], p[2] - w, q[0], q[1], q[2], ...tip);
      pos.push(p[0], p[1] + 0.01, p[2] + w * 0.5, ...tip, p[0], p[1], p[2] - w);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/**
 * Folha em leque (buriti): setor circular de ~140° com segmentos dobrados em
 * sanfona e pontas caídas. Fica no plano XZ, abrindo para +Z.
 */
function fanLeafGeometry(radius: number) {
  const pos: number[] = [];
  const spokes = 12;
  const spread = (Math.PI * 140) / 180;
  const pt = (a: number, r: number, crease: number): [number, number, number] => {
    const x = Math.sin(a) * r;
    const z = Math.cos(a) * r;
    return [x, (-0.32 * (r * r)) / radius + crease * r * 0.08, z];
  };
  for (let i = 0; i < spokes; i++) {
    const a0 = -spread / 2 + (spread * i) / spokes;
    const a1 = a0 + spread / spokes;
    const am = (a0 + a1) / 2;
    const o: [number, number, number] = [0, 0, 0];
    const tip0 = pt(a0, radius, -1);
    const mid = pt(am, radius * 1.08, 1);
    const tip1 = pt(a1, radius, -1);
    pos.push(...o, ...tip0, ...mid, ...o, ...mid, ...tip1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/** Tubo ao longo de uma curva (troncos curvos, galhos e raízes). */
function tube(points: THREE.Vector3[], r0: number, r1: number, seg = 6, radial = 5) {
  const curve = new THREE.CatmullRomCurve3(points);
  const g = new THREE.TubeGeometry(curve, seg, 1, radial, false);
  // Afina do início (r0) ao fim (r1)
  const p = g.attributes.position as THREE.BufferAttribute;
  const ring = radial + 1;
  for (let i = 0; i <= seg; i++) {
    const t = i / seg;
    const r = r0 + (r1 - r0) * t;
    const c = curve.getPointAt(Math.min(1, t));
    for (let j = 0; j < ring; j++) {
      const idx = i * ring + j;
      _v.set(p.getX(idx), p.getY(idx), p.getZ(idx)).sub(c).multiplyScalar(r).add(c);
      p.setXYZ(idx, _v.x, _v.y, _v.z);
    }
  }
  g.computeVertexNormals();
  return g;
}

function blob(radius: number, detail = 0) {
  return new THREE.IcosahedronGeometry(radius, detail);
}

function palmCrown(
  parts: Part[],
  top: [number, number, number],
  count: number,
  length: number,
  width: number,
  droop: number,
  colorA: number,
  colorB: number,
  rand: () => number,
  tiltBase = 0.25,
  hang = 0.55,
) {
  for (let i = 0; i < count; i++) {
    const yaw = (i / count) * Math.PI * 2 + rand() * 0.4;
    const up = i % 3 === 0;
    const tilt = up ? -0.45 - rand() * 0.25 : tiltBase + rand() * 0.35;
    const len = length * (0.85 + rand() * 0.3);
    parts.push({
      geo: place(frondGeometry(len, width, droop * (up ? 0.6 : 1), 9, hang), top, [tilt, yaw, 0]),
      color: i % 2 ? colorA : colorB,
    });
  }
}

function buildSpeciesParts(species: FloraSpecies): Part[] {
  const parts: Part[] = [];
  const rand = rng(species.length * 977 + species.charCodeAt(0) * 31);

  switch (species) {
    case 'acai': {
      // Touceira com 4 estipes finos de alturas diferentes
      const stems: [number, number, number][] = [
        [0, 9.2, 0],
        [0.7, 7.6, 0.35],
        [-0.55, 8.4, 0.5],
        [0.2, 6.4, -0.65],
      ];
      for (const [sx, h, sz] of stems) {
        const lean = new THREE.Vector3(sx * 0.6, h, sz * 0.6);
        parts.push({
          geo: tube(
            [new THREE.Vector3(sx, 0, sz), new THREE.Vector3(sx * 1.1, h * 0.5, sz * 1.1), lean],
            0.13,
            0.09,
            5,
            5,
          ),
          color: 0x7b6f5c,
        });
        // Palmito / bainha avermelhada
        parts.push({
          geo: place(new THREE.CylinderGeometry(0.11, 0.13, 1.0, 6), [lean.x, h + 0.5, lean.z]),
          color: 0x6e8a3c,
        });
        palmCrown(
          parts,
          [lean.x, h + 1.0, lean.z],
          8,
          3.0,
          0.8,
          1.6,
          0x2f7d32,
          0x3d8f3a,
          rand,
          0.4,
          1.3,
        );
        // Cacho de açaí (roxo-escuro)
        parts.push({
          geo: place(
            new THREE.DodecahedronGeometry(0.32, 0),
            [lean.x + 0.3, h + 0.15, lean.z],
            [0, 0, 0],
            [1, 1.5, 1],
          ),
          color: 0x3b1846,
        });
      }
      break;
    }
    case 'buriti': {
      parts.push({
        geo: place(new THREE.CylinderGeometry(0.42, 0.55, 10, 8), [0, 5, 0]),
        color: 0x8a7a66,
      });
      // Anéis do tronco
      for (let y = 1.2; y < 9.5; y += 1.4) {
        parts.push({
          geo: place(new THREE.TorusGeometry(0.5, 0.05, 3, 8), [0, y, 0], [Math.PI / 2, 0, 0]),
          color: 0x6f604f,
        });
      }
      // "Saia" de folhas secas sob a copa
      parts.push({
        geo: place(new THREE.ConeGeometry(1.3, 2.2, 8, 1, true), [0, 9.2, 0], [Math.PI, 0, 0]),
        color: 0x8f6f3a,
      });
      // Leques verdes: pecíolos longos irradiando da copa
      for (let i = 0; i < 16; i++) {
        const yaw = (i / 16) * Math.PI * 2 + rand() * 0.3;
        const rise = i % 4 === 0 ? 1.3 : 0.35 + rand() * 0.5; // alguns mais em pé
        const len = 1.8 + rand() * 0.8;
        const dir = new THREE.Vector3(Math.sin(yaw), rise, Math.cos(yaw)).normalize();
        const end = new THREE.Vector3(dir.x * len, 10.2 + dir.y * len, dir.z * len);
        parts.push({
          geo: tube([new THREE.Vector3(0, 10.2, 0), end], 0.06, 0.04, 1, 3),
          color: 0x5f7d3a,
        });
        const pitch = -Math.atan2(dir.y, Math.hypot(dir.x, dir.z)) * 0.8;
        parts.push({
          geo: place(fanLeafGeometry(1.9 + rand() * 0.4), [end.x, end.y, end.z], [pitch, yaw, 0]),
          color: i % 2 ? 0x3f7d3a : 0x4c8b3f,
        });
      }
      break;
    }
    case 'imperial': {
      // Tronco liso, cinza-claro, levemente bojudo
      const profile = [
        new THREE.Vector2(0.62, 0),
        new THREE.Vector2(0.5, 0.8),
        new THREE.Vector2(0.44, 4),
        new THREE.Vector2(0.5, 7),
        new THREE.Vector2(0.4, 11.6),
        new THREE.Vector2(0.36, 12.2),
      ];
      parts.push({ geo: new THREE.LatheGeometry(profile, 9), color: 0xb9b3a6 });
      // Capitel verde (bainha das folhas)
      parts.push({
        geo: place(new THREE.CylinderGeometry(0.34, 0.4, 2.2, 9), [0, 13.3, 0]),
        color: 0x6f9a3e,
      });
      palmCrown(parts, [0, 14.4, 0], 14, 4.6, 1.15, 1.9, 0x2e7a34, 0x3b8a3c, rand, 0.15, 0.45);
      break;
    }
    case 'coqueiro': {
      const lean = 1.8;
      const top = new THREE.Vector3(lean, 7.6, 0.2);
      parts.push({
        geo: tube(
          [
            new THREE.Vector3(0, 0, 0),
            new THREE.Vector3(0.9, 2.6, 0),
            new THREE.Vector3(1.4, 5.2, 0.1),
            top,
          ],
          0.3,
          0.2,
          7,
          6,
        ),
        color: 0x8b7355,
      });
      palmCrown(
        parts,
        [top.x, top.y + 0.1, top.z],
        12,
        3.6,
        1.0,
        1.6,
        0x3c8c3a,
        0x4a9a3f,
        rand,
        0.3,
        0.6,
      );
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2;
        parts.push({
          geo: place(blob(0.26, 0), [
            top.x + Math.sin(a) * 0.32,
            top.y - 0.25,
            top.z + Math.cos(a) * 0.32,
          ]),
          color: i % 2 ? 0x7a5a2a : 0x6b8a2a,
        });
      }
      break;
    }
    case 'mangue': {
      // Raízes-escora em arco (marca registrada do mangue-vermelho)
      const roots = 8;
      for (let i = 0; i < roots; i++) {
        const a = (i / roots) * Math.PI * 2 + rand() * 0.3;
        const r = 1.6 + rand() * 0.7;
        const h = 1.2 + rand() * 0.5;
        parts.push({
          geo: tube(
            [
              new THREE.Vector3(Math.sin(a) * 0.15, h, Math.cos(a) * 0.15),
              new THREE.Vector3(Math.sin(a) * r * 0.6, h + 0.35, Math.cos(a) * r * 0.6),
              new THREE.Vector3(Math.sin(a) * r, -0.2, Math.cos(a) * r),
            ],
            0.09,
            0.07,
            5,
            4,
          ),
          color: 0x5b4636,
        });
      }
      parts.push({
        geo: place(new THREE.CylinderGeometry(0.2, 0.26, 2.6, 6), [0, 2.4, 0]),
        color: 0x5b4636,
      });
      // Galhos
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        parts.push({
          geo: tube(
            [
              new THREE.Vector3(0, 3.4, 0),
              new THREE.Vector3(Math.sin(a) * 1.3, 4.3, Math.cos(a) * 1.3),
            ],
            0.12,
            0.07,
            2,
            4,
          ),
          color: 0x5b4636,
        });
      }
      // Copa densa verde-escura
      const crown: [number, number, number, number][] = [
        [0, 4.9, 0, 1.9],
        [1.3, 4.5, 0.3, 1.4],
        [-1.2, 4.6, -0.4, 1.5],
        [0.3, 4.4, 1.3, 1.3],
        [-0.2, 4.5, -1.3, 1.3],
      ];
      crown.forEach(([x, y, z, r], i) =>
        parts.push({
          geo: place(blob(r, 0), [x, y, z], [0, i, 0], [1, 0.7, 1]),
          color: i % 2 ? 0x2b5f2e : 0x336b33,
        }),
      );
      break;
    }
    case 'siriuba': {
      // Pneumatóforos (raízes que saem do lodo)
      for (let i = 0; i < 14; i++) {
        const a = rand() * Math.PI * 2;
        const r = 0.9 + rand() * 1.6;
        parts.push({
          geo: place(new THREE.CylinderGeometry(0.03, 0.05, 0.5, 4), [
            Math.sin(a) * r,
            0.2,
            Math.cos(a) * r,
          ]),
          color: 0x6b5a48,
        });
      }
      parts.push({
        geo: tube(
          [
            new THREE.Vector3(0, 0, 0),
            new THREE.Vector3(0.3, 1.5, 0),
            new THREE.Vector3(0.1, 2.8, 0.2),
          ],
          0.28,
          0.16,
          4,
          6,
        ),
        color: 0x6b6158,
      });
      const crown: [number, number, number, number][] = [
        [0, 3.6, 0, 2.0],
        [1.6, 3.2, 0.4, 1.5],
        [-1.6, 3.3, -0.3, 1.5],
        [0.2, 3.1, 1.6, 1.3],
      ];
      crown.forEach(([x, y, z, r], i) =>
        parts.push({
          geo: place(blob(r, 0), [x, y, z], [0, i * 0.7, 0], [1, 0.6, 1]),
          color: i % 2 ? 0x4f6f45 : 0x58784b,
        }),
      );
      break;
    }
    case 'cajueiro': {
      // Tronco curto e torto com galhos baixos e espalhados
      parts.push({
        geo: tube(
          [
            new THREE.Vector3(0, 0, 0),
            new THREE.Vector3(0.3, 0.9, 0.1),
            new THREE.Vector3(0.1, 1.6, -0.1),
          ],
          0.32,
          0.24,
          4,
          6,
        ),
        color: 0x6e5a45,
      });
      const branchEnds: [number, number, number][] = [
        [2.6, 1.9, 0.6],
        [-2.3, 2.1, -0.4],
        [0.4, 2.4, 2.4],
        [-0.6, 2.2, -2.5],
      ];
      for (const [x, y, z] of branchEnds) {
        parts.push({
          geo: tube(
            [
              new THREE.Vector3(0.1, 1.5, 0),
              new THREE.Vector3(x * 0.45, y + 0.4, z * 0.45),
              new THREE.Vector3(x, y, z),
            ],
            0.17,
            0.08,
            4,
            4,
          ),
          color: 0x6e5a45,
        });
        parts.push({
          geo: place(blob(1.5, 0), [x, y + 0.8, z], [0, x, 0], [1.2, 0.65, 1.2]),
          color: 0x4f8a3a,
        });
      }
      parts.push({
        geo: place(blob(1.8, 0), [0, 3.3, 0], [0, 0.5, 0], [1.3, 0.6, 1.3]),
        color: 0x5a9a40,
      });
      // Cajus (vermelho e amarelo)
      for (let i = 0; i < 6; i++) {
        const [x, y, z] = branchEnds[i % 4];
        parts.push({
          geo: place(
            new THREE.SphereGeometry(0.15, 5, 4),
            [x * 0.85 + rand() * 0.6 - 0.3, y + 0.15, z * 0.85],
            [0, 0, 0],
            [1, 1.3, 1],
          ),
          color: i % 2 ? 0xd8342c : 0xf2b630,
        });
      }
      break;
    }
    case 'mangueira': {
      parts.push({
        geo: place(new THREE.CylinderGeometry(0.38, 0.52, 3.2, 8), [0, 1.6, 0]),
        color: 0x5e4a3a,
      });
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + 0.4;
        parts.push({
          geo: tube(
            [
              new THREE.Vector3(0, 2.8, 0),
              new THREE.Vector3(Math.sin(a) * 1.4, 4.2, Math.cos(a) * 1.4),
            ],
            0.2,
            0.12,
            2,
            5,
          ),
          color: 0x5e4a3a,
        });
      }
      const crown: [number, number, number, number][] = [
        [0, 5.6, 0, 2.6],
        [1.7, 5.0, 0.6, 1.9],
        [-1.6, 5.1, -0.5, 2.0],
        [0.5, 4.8, 1.8, 1.8],
        [-0.4, 5.0, -1.8, 1.8],
        [0, 6.8, 0.2, 1.6],
      ];
      crown.forEach(([x, y, z, r], i) =>
        parts.push({
          geo: place(blob(r, 0), [x, y, z], [0, i * 0.9, 0], [1, 0.85, 1]),
          color: i % 2 ? 0x1f5a2a : 0x276a30,
        }),
      );
      break;
    }
  }
  return parts;
}

const geometryCache = new Map<FloraSpecies, THREE.BufferGeometry>();

/** Geometria mesclada (com cor por vértice) de uma espécie. Compartilhada entre cenas. */
export function getFloraGeometry(species: FloraSpecies): THREE.BufferGeometry {
  const cached = geometryCache.get(species);
  if (cached) return cached;
  const color = new THREE.Color();
  const prepared = buildSpeciesParts(species).map(({ geo, color: c }) => {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (g !== geo) geo.dispose();
    g.deleteAttribute('uv');
    if (!g.attributes.normal) g.computeVertexNormals();
    color.set(c);
    const n = g.attributes.position.count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      arr[i * 3] = color.r;
      arr[i * 3 + 1] = color.g;
      arr[i * 3 + 2] = color.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    return g;
  });
  const merged = mergeGeometries(prepared, false);
  prepared.forEach((g) => g.dispose());
  merged.computeBoundingSphere();
  merged.userData.isSharedCachedGeometry = true;
  geometryCache.set(species, merged);
  return merged;
}

export interface FloraOptions {
  castShadow?: boolean;
  receiveShadow?: boolean;
  /** Intensidade do balanço ao vento (0 desliga). */
  sway?: number;
}

export interface FloraRig {
  group: THREE.Group;
  meshes: THREE.InstancedMesh[];
  update: (elapsedSeconds: number) => void;
  dispose: () => void;
}

/**
 * Cria a vegetação: um InstancedMesh por espécie.
 * Chame `update(tempo)` no loop de animação para o vento.
 */
export function createFlora(
  placements: Partial<Record<FloraSpecies, FloraPlacement[]>>,
  options: FloraOptions = {},
): FloraRig {
  const group = new THREE.Group();
  group.name = 'regional-flora';
  const meshes: THREE.InstancedMesh[] = [];
  const materials: THREE.Material[] = [];
  const uniforms = { uFloraTime: { value: 0 } };
  const sway = options.sway ?? 1;

  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();

  (Object.keys(placements) as FloraSpecies[]).forEach((species) => {
    const list = placements[species];
    if (!list || list.length === 0) return;

    const material = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.82,
      metalness: 0,
      flatShading: true,
      side: THREE.DoubleSide,
    });
    if (sway > 0) {
      const amount =
        (species === 'mangueira' ||
        species === 'mangue' ||
        species === 'siriuba' ||
        species === 'cajueiro'
          ? 0.012
          : 0.03) * sway;
      material.onBeforeCompile = (shader) => {
        shader.uniforms.uFloraTime = uniforms.uFloraTime;
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nuniform float uFloraTime;')
          .replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
#ifdef USE_INSTANCING
  float floraPhase = instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.23;
#else
  float floraPhase = 0.0;
#endif
  float floraH = max(0.0, transformed.y - 2.0);
  transformed.x += sin(uFloraTime * 1.25 + floraPhase) * ${amount.toFixed(4)} * floraH;
  transformed.z += cos(uFloraTime * 0.9 + floraPhase * 1.3) * ${(amount * 0.6).toFixed(4)} * floraH;`,
          );
      };
      material.customProgramCacheKey = () => `flora-sway-${amount.toFixed(4)}`;
    }
    materials.push(material);

    const mesh = new THREE.InstancedMesh(getFloraGeometry(species), material, list.length);
    mesh.castShadow = options.castShadow ?? true;
    mesh.receiveShadow = options.receiveShadow ?? false;
    mesh.name = `flora-${species}`;

    list.forEach((p, i) => {
      const s = p.scale ?? 1;
      dummy.position.set(p.x, p.y ?? 0, p.z);
      dummy.rotation.set(0, p.rotY ?? (p.x * 12.9898 + p.z * 78.233) % (Math.PI * 2), 0);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      const v = p.tint ?? Math.abs(Math.sin(p.x * 3.1 + p.z * 1.7));
      tint.setRGB(0.86 + v * 0.22, 0.88 + v * 0.18, 0.86 + v * 0.16);
      mesh.setColorAt(i, tint);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
    group.add(mesh);
    meshes.push(mesh);
  });

  return {
    group,
    meshes,
    update: (t: number) => {
      uniforms.uFloraTime.value = t;
    },
    dispose: () => {
      group.removeFromParent();
      meshes.forEach((m) => m.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}

/** Espalha posições numa faixa retangular com jitter determinístico. */
export function scatterInBand(
  seed: number,
  count: number,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  scaleMin = 0.85,
  scaleMax = 1.2,
  heightAt?: (x: number, z: number) => number,
): FloraPlacement[] {
  const r = rng(seed);
  const out: FloraPlacement[] = [];
  for (let i = 0; i < count; i++) {
    const x = minX + (maxX - minX) * ((i + r()) / count);
    const z = minZ + (maxZ - minZ) * r();
    out.push({
      x,
      z,
      y: heightAt ? heightAt(x, z) : 0,
      scale: scaleMin + (scaleMax - scaleMin) * r(),
      rotY: r() * Math.PI * 2,
    });
  }
  return out;
}
