import * as THREE from 'three';
import { GraphicsQuality, ParticlePool } from './graphicsEngine';
import { KnockablePropSystem } from './knockableProps';
import { createTiledPbrTextures } from './textureFactory';
import { VehicleModelStyle } from './vehicleBuilder';

export interface PlazaCollider {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  blockPlayer: boolean;
}

export interface ExpansionVehicleDef {
  id: string;
  name: string;
  style: VehicleModelStyle;
  primaryHex: string;
  secondaryHex: string;
  spawnX: number;
  spawnZ: number;
  spawnRotY: number;
}

export interface DeliveryDestination {
  id: string;
  name: string;
  subtitle: string;
  x: number;
  y: number;
  z: number;
}

export const EXPANDED_MAP_BOUNDS = {
  minX: -56,
  maxX: 138,
  minZ: -136,
  maxZ: 56,
};

export const EXPANSION_VEHICLES: ExpansionVehicleDef[] = [
  {
    id: 'moto_gold_racing',
    name: 'Moto Racing Dourada',
    style: 'moto_sport',
    primaryHex: '#eab308',
    secondaryHex: '#1e293b',
    spawnX: 11.5,
    spawnZ: -72,
    spawnRotY: 0.4,
  },
  {
    id: 'moto_sport_neon',
    name: 'Moto Esportiva Azul-Neon',
    style: 'moto_sport',
    primaryHex: '#0284c7',
    secondaryHex: '#00f5d4',
    spawnX: 25,
    spawnZ: -108,
    spawnRotY: Math.PI / 2,
  },
  {
    id: 'veh_orla_aqua',
    name: 'Buggy da Orla Turquesa',
    style: 'beach_buggy',
    primaryHex: '#0d9488',
    secondaryHex: '#2dd4bf',
    spawnX: 34,
    spawnZ: -108,
    spawnRotY: Math.PI / 2,
  },
  {
    id: 'veh_orla_gold',
    name: 'Kart Dourado do Caeté',
    style: 'turbo_kart',
    primaryHex: '#eab308',
    secondaryHex: '#fef08a',
    spawnX: 43,
    spawnZ: -108,
    spawnRotY: Math.PI / 2,
  },
];

export const DELIVERY_DESTINATIONS: DeliveryDestination[] = [
  {
    id: 'orla_caete',
    name: 'Orla do Rio Caeté',
    subtitle: 'Calçadão Beira-Rio & Voadeiras',
    x: 0,
    y: 0.05,
    z: -116,
  },
  {
    id: 'trapiche_caete',
    name: 'Trapiche do Caeté',
    subtitle: 'Píer Panorâmico no Rio Caeté',
    x: 0,
    y: 0.28,
    z: -133,
  },
  {
    id: 'rotatoria_central',
    name: 'Rotatória Central',
    subtitle: 'Avenida Principal de Bragança',
    x: 0,
    y: 0.05,
    z: -78,
  },
  {
    id: 'quiosque_acai',
    name: 'Quiosque do Açaí na Orla',
    subtitle: 'Sabor da Terra Bragantina',
    x: 52,
    y: 0.05,
    z: -112,
  },
  {
    id: 'praca_bandeira',
    name: 'Praça da Bandeira',
    subtitle: 'Monumento dos Três Mastros',
    x: 0,
    y: 0.05,
    z: 36,
  },
];

interface CoinNode {
  x: number;
  y: number;
  z: number;
  respawnAt: number;
  phase: number;
}

const COIN_POSITIONS: { x: number; y: number; z: number }[] = [
  // Avenida Norte (Praça -> Rotatória -> Orla)
  { x: 0, y: 1.0, z: -50 },
  { x: 0, y: 1.0, z: -61 },
  { x: -13, y: 1.0, z: -78 },
  { x: 13, y: 1.0, z: -78 },
  { x: 0, y: 1.0, z: -96 },
  // Calçadão da Orla do Rio Caeté & Trapiche
  { x: -32, y: 1.0, z: -115 },
  { x: -14, y: 1.0, z: -116 },
  { x: 0, y: 1.4, z: -129 },
  { x: 18, y: 1.0, z: -115 },
  { x: 40, y: 1.0, z: -115 },
  { x: 66, y: 1.0, z: -112 },
  // Avenida Leste (Praça -> Parque de Rampas -> Mirante)
  { x: 52, y: 1.0, z: 0 },
  { x: 68, y: 2.3, z: 0 }, // No topo da rampa acrobática Leste
  { x: 84, y: 1.0, z: 0 },
  { x: 96, y: 1.0, z: -14 },
  { x: 96, y: 2.6, z: -30 }, // Subindo a rampa do Mirante
  { x: 96, y: 4.5, z: -48 }, // Centro do Mirante de São Benedito
  { x: 96, y: 2.6, z: -66 }, // Descendo a rampa norte do Mirante
  { x: 96, y: 2.3, z: -90 }, // Rampa acrobática rumo à Orla
  { x: 74, y: 1.0, z: -78 }, // Avenida transversal Rotatória <-> Mirante
];

function createRoadSignTexture(label: string, accentHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 160;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#065f46';
  ctx.fillRect(0, 0, 512, 160);
  ctx.lineWidth = 10;
  ctx.strokeStyle = '#ffffff';
  ctx.strokeRect(8, 8, 496, 144);

  ctx.fillStyle = accentHex;
  ctx.fillRect(14, 14, 484, 18);

  let fontSize = 36;
  ctx.font = `900 ${fontSize}px sans-serif`;
  while (ctx.measureText(label).width > 456 && fontSize > 20) {
    fontSize -= 2;
    ctx.font = `900 ${fontSize}px sans-serif`;
  }
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 256, 94);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createLandmarkSignTexture(title: string, subtitle: string, borderHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 512, 192);
  ctx.lineWidth = 10;
  ctx.strokeStyle = borderHex;
  ctx.strokeRect(8, 8, 496, 176);

  let size = 38;
  ctx.font = `900 ${size}px sans-serif`;
  while (ctx.measureText(title).width > 454 && size > 20) {
    size -= 2;
    ctx.font = `900 ${size}px sans-serif`;
  }
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 256, 76);

  ctx.fillStyle = borderHex;
  ctx.font = '800 24px sans-serif';
  ctx.fillText(subtitle, 256, 134);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export interface PlazaExpansionRig {
  group: THREE.Group;
  jumpRamps: { x: number; z: number }[];
  cameraOccluders: THREE.Mesh[];
  getGroundHeightAt: (x: number, z: number) => number;
  update: (params: {
    elapsed: number;
    delta: number;
    playerX: number;
    playerY: number;
    playerZ: number;
    isDriving: boolean;
    activeDeliveryId: string | null;
    onCollectCoin: () => void;
    onArriveDelivery: (dest: DeliveryDestination) => void;
  }) => number | null; // returns distance in meters to active delivery target, if any
  dispose: () => void;
}

export function buildPlazaExpansion(
  scene: THREE.Scene,
  maxAnisotropy: number,
  graphicsQuality: GraphicsQuality,
  addCollider: (x: number, y: number, z: number, w: number, h: number, d: number, blockPlayer?: boolean) => void,
  knockables?: KnockablePropSystem
): PlazaExpansionRig {
  const group = new THREE.Group();
  const ownedTextures: THREE.Texture[] = [];
  const ownedGeometries: THREE.BufferGeometry[] = [];
  const ownedMaterials: THREE.Material[] = [];
  const cameraOccluders: THREE.Mesh[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    ownedGeometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    ownedMaterials.push(m);
    return m;
  };

  // =========================================================================
  // 1. AVENIDAS ASFALTADAS + ROTATÓRIA + CALÇADÃO DA ORLA + RIO CAETÉ
  // =========================================================================
  const asphaltPbr = createTiledPbrTextures('asphalt', 12, 4, maxAnisotropy);
  const roadMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: asphaltPbr.map,
      bumpMap: asphaltPbr.bumpMap,
      bumpScale: asphaltPbr.bumpScale,
      roughness: 0.85,
      color: 0x334155,
    })
  );
  const laneYellowMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.45 })
  );
  const sidewalkPbr = createTiledPbrTextures('pavement', 14, 4, maxAnisotropy);
  const boardwalkMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: sidewalkPbr.map,
      bumpMap: sidewalkPbr.bumpMap,
      bumpScale: sidewalkPbr.bumpScale,
      roughness: 0.78,
      color: 0xcbd5e1,
    })
  );
  const woodMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.75 }));
  const whiteMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 }));
  const poleMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.35, metalness: 0.4 })
  );
  const lampGlowMat = trackMat(
    new THREE.MeshBasicMaterial({ color: 0xfef08a })
  );

  // Avenida Norte: conecta anel norte (z=-42) até Orla (z=-114)
  const northAve = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(14, 0.2, 74)), roadMat);
  northAve.position.set(0, -0.09, -78);
  northAve.receiveShadow = true;
  group.add(northAve);

  // Avenida Leste: conecta anel leste (x=42) até avenida do Mirante (x=103)
  const eastAve = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(64, 0.2, 14)), roadMat);
  eastAve.position.set(72, -0.09, 0);
  eastAve.receiveShadow = true;
  group.add(eastAve);

  // Avenida do Mirante (Norte-Sul em x = 96, de z = 7 até z = -114)
  const miranteAve = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(14, 0.2, 122)), roadMat);
  miranteAve.position.set(96, -0.09, -54);
  miranteAve.receiveShadow = true;
  group.add(miranteAve);

  // Avenida Transversal (conecta Rotatória x=0,z=-78 ao Mirante x=96,z=-78)
  const crossAve = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(96, 0.2, 12)), roadMat);
  crossAve.position.set(48, -0.09, -78);
  crossAve.receiveShadow = true;
  group.add(crossAve);

  // Avenida Beira-Rio da Orla (x = -48 até x = 104, z = -112)
  const orlaRoad = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(156, 0.2, 14)), roadMat);
  orlaRoad.position.set(28, -0.09, -112);
  orlaRoad.receiveShadow = true;
  group.add(orlaRoad);

  // Rotatória Urbana em (0, -78)
  const roundaboutOuter = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(16, 16, 0.21, 32)),
    roadMat
  );
  roundaboutOuter.position.set(0, -0.085, -78);
  roundaboutOuter.receiveShadow = true;
  const roundaboutIsland = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(6.8, 7.2, 0.55, 28)),
    trackMat(new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.78 }))
  );
  roundaboutIsland.position.set(0, 0.22, -78);
  const roundaboutCurb = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(7.0, 0.25, 10, 32)),
    whiteMat
  );
  roundaboutCurb.rotation.x = Math.PI / 2;
  roundaboutCurb.position.set(0, 0.35, -78);
  const monumentSculpture = new THREE.Mesh(
    trackGeo(new THREE.OctahedronGeometry(1.8, 0)),
    trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x0ea5e9,
        emissive: 0x0284c7,
        emissiveIntensity: 0.35,
        metalness: 0.65,
        roughness: 0.2,
      })
    )
  );
  monumentSculpture.position.set(0, 2.7, -78);
  const monumentPedestal = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(1.1, 1.5, 1.4, 16)),
    whiteMat
  );
  monumentPedestal.position.set(0, 0.9, -78);
  group.add(roundaboutOuter, roundaboutIsland, roundaboutCurb, monumentPedestal, monumentSculpture);
  addCollider(0, 1.4, -78, 5.2, 2.8, 5.2, true);

  // Faixas tracejadas amarelas das avenidas (InstancedMesh = 1 draw call)
  const dashCoords: { x: number; z: number; rotY: number }[] = [];
  for (let z = -45; z >= -62; z -= 5) dashCoords.push({ x: 0, z, rotY: Math.PI / 2 });
  for (let z = -95; z >= -106; z -= 5) dashCoords.push({ x: 0, z, rotY: Math.PI / 2 });
  for (let x = 46; x <= 90; x += 5.5) dashCoords.push({ x, z: 0, rotY: 0 });
  for (let x = 18; x <= 88; x += 5.5) dashCoords.push({ x, z: -78, rotY: 0 });
  for (let x = -40; x <= 96; x += 6) dashCoords.push({ x, z: -112, rotY: 0 });
  for (let z = -6; z >= -106; z -= 6) {
    if (z < -21 && z > -74) continue; // Área da rampa do Mirante
    dashCoords.push({ x: 96, z, rotY: Math.PI / 2 });
  }
  const dashGeo = trackGeo(new THREE.BoxGeometry(2.4, 0.03, 0.24));
  const dashInst = new THREE.InstancedMesh(dashGeo, laneYellowMat, dashCoords.length);
  const dummy = new THREE.Object3D();
  dashCoords.forEach((d, i) => {
    dummy.position.set(d.x, 0.02, d.z);
    dummy.rotation.set(0, d.rotY, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    dashInst.setMatrixAt(i, dummy.matrix);
  });
  dashInst.instanceMatrix.needsUpdate = true;
  group.add(dashInst);

  // =========================================================================
  // 2. PLACAS DE TRÂNSITO NAS 2 SAÍDAS DA PRAÇA DA BANDEIRA
  // =========================================================================
  const buildTrafficSign = (x: number, z: number, rotY: number, label: string, accent: string) => {
    const tex = createRoadSignTexture(label, accent);
    ownedTextures.push(tex);
    const sGroup = new THREE.Group();
    sGroup.position.set(x, 0, z);
    sGroup.rotation.y = rotY;
    const p = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.14, 0.16, 4.4, 10)), poleMat);
    p.position.y = 2.2;
    const board = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(5.2, 1.6, 0.18)),
      trackMat(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.3 }))
    );
    board.position.set(0, 4.6, 0);
    sGroup.add(p, board);
    group.add(sGroup);
    addCollider(x, 2.0, z, 0.7, 4.0, 0.7, true);
  };

  buildTrafficSign(-9.5, -43.5, 0, '↑ ORLA DO RIO CAETÉ', '#2dd4bf');
  buildTrafficSign(43.5, -9.5, -Math.PI / 2, '→ PISTA DE MANOBRAS & AVENIDA', '#facc15');

  // =========================================================================
  // 3. ORLA DO RIO CAETÉ: ÁGUA ESTUARINA, CALÇADÃO, TRAPICHE, QUIOSQUES & BARCOS
  // =========================================================================
  const riverPbr = createTiledPbrTextures('mangroveWater', 22, 8, maxAnisotropy);
  const riverMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: riverPbr.map,
      bumpMap: riverPbr.bumpMap,
      bumpScale: riverPbr.bumpScale,
      roughness: 0.28,
      metalness: 0.25,
      color: 0x3b7a68,
    })
  );
  const riverMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(260, 72)), riverMat);
  riverMesh.rotation.x = -Math.PI / 2;
  riverMesh.position.set(34, -0.32, -158);
  group.add(riverMesh);

  // Calçadão largo à beira-rio (z = -121)
  const orlaWalkway = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(170, 0.45, 7.5)), boardwalkMat);
  orlaWalkway.position.set(30, 0.05, -122.5);
  orlaWalkway.receiveShadow = true;
  group.add(orlaWalkway);

  // Mureta baixa da orla com abertura para o trapiche (x ∈ [-5.5, 5.5])
  for (const seg of [
    { x: -30, w: 49 },
    { x: 58, w: 105 },
  ]) {
    const rail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(seg.w, 0.75, 0.45)), whiteMat);
    rail.position.set(seg.x, 0.55, -126.1);
    group.add(rail);
    addCollider(seg.x, 0.6, -126.1, seg.w, 1.2, 0.6, true);
  }

  // Trapiche de Madeira avançando sobre o Rio Caeté (x ∈ [-4.5, 4.5], z ∈ [-126, -142])
  const pierDeck = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(9.0, 0.35, 16.5)), woodMat);
  pierDeck.position.set(0, 0.18, -134);
  pierDeck.receiveShadow = true;
  group.add(pierDeck);
  for (const px of [-4.1, 4.1]) {
    for (let pz = -127; pz >= -141; pz -= 4.5) {
      const piling = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.18, 0.22, 1.8, 8)), woodMat);
      piling.position.set(px, 0.35, pz);
      group.add(piling);
    }
  }
  // Barreira no final do trapiche para não cair na água
  addCollider(0, 0.9, -142.3, 9.4, 1.8, 0.5, true);
  addCollider(-4.7, 0.9, -134, 0.5, 1.8, 16.5, true);
  addCollider(4.7, 0.9, -134, 0.5, 1.8, 16.5, true);

  // Placa da Orla do Rio Caeté
  const orlaSignTex = createLandmarkSignTexture(
    'ORLA DO RIO CAETÉ',
    'Trapiche & Passeio Bragantino',
    '#14b8a6'
  );
  ownedTextures.push(orlaSignTex);
  const orlaArch = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(7.2, 2.2, 0.28)),
    trackMat(new THREE.MeshStandardMaterial({ map: orlaSignTex, roughness: 0.25 }))
  );
  orlaArch.position.set(0, 4.8, -125.6);
  group.add(orlaArch);
  for (const sx of [-3.4, 3.4]) {
    const col = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.18, 0.22, 4.8, 10)), poleMat);
    col.position.set(sx, 2.4, -125.6);
    group.add(col);
  }

  // Barcos / Voadeiras atracados junto ao trapiche e à margem
  const boatHullColors = [0x0284c7, 0xdc2626, 0x16a34a, 0xf59e0b];
  const boats: { group: THREE.Group; baseY: number; phase: number }[] = [];
  const boatPositions = [
    { x: -12, z: -134, rotY: 0.12 },
    { x: 11, z: -135, rotY: -0.18 },
    { x: 26, z: -132, rotY: 0.25 },
    { x: -28, z: -133, rotY: -0.1 },
  ];
  boatPositions.forEach((bp, idx) => {
    const bGroup = new THREE.Group();
    bGroup.position.set(bp.x, -0.15, bp.z);
    bGroup.rotation.y = bp.rotY;
    const hull = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(5.2, 0.65, 1.75)),
      trackMat(new THREE.MeshStandardMaterial({ color: boatHullColors[idx % boatHullColors.length], roughness: 0.45 }))
    );
    const deck = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.4, 0.16, 1.35)), whiteMat);
    deck.position.y = 0.34;
    const canopy = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.1, 0.12, 1.45)), whiteMat);
    canopy.position.set(-0.2, 1.35, 0);
    bGroup.add(hull, deck, canopy);
    group.add(bGroup);
    boats.push({ group: bGroup, baseY: -0.12, phase: idx * 1.4 });
  });

  // Quiosques da Orla (incluindo o Quiosque do Açaí)
  const kioskCoords = [
    { x: -24, z: -121.5, color: 0x0284c7 },
    { x: 52, z: -121.5, color: 0x7c3aed },
    { x: 76, z: -121.5, color: 0xea580c },
  ];
  for (const kc of kioskCoords) {
    const kGroup = new THREE.Group();
    kGroup.position.set(kc.x, 0.25, kc.z);
    const counter = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(2.1, 2.2, 1.15, 8)),
      whiteMat
    );
    counter.position.y = 0.58;
    const roof = new THREE.Mesh(
      trackGeo(new THREE.ConeGeometry(3.1, 1.5, 8)),
      trackMat(new THREE.MeshStandardMaterial({ color: kc.color, roughness: 0.5 }))
    );
    roof.position.y = 3.2;
    const post = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.18, 0.2, 2.5, 8)), woodMat);
    post.position.y = 1.6;
    kGroup.add(counter, post, roof);
    group.add(kGroup);
    cameraOccluders.push(counter, roof);
    addCollider(kc.x, 1.4, kc.z, 4.2, 2.8, 4.2, true);
  }

  // Área demarcada: Estacionamento da Orla (x = 38.5, z = -108)
  const parkingPad = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(16, 0.06, 7.5)), boardwalkMat);
  parkingPad.position.set(38.5, 0.01, -104.2);
  group.add(parkingPad);

  // =========================================================================
  // 4. VIADUTO PANORÂMICO COM RAMPAS PARA CARROS & MOTOS (x = 96, z = -48, y = 3.6)
  // =========================================================================
  const miranteDeckMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.55, side: THREE.DoubleSide })
  );
  const miranteBaseMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.8, side: THREE.DoubleSide })
  );
  const miranteDeck = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(20, 3.6, 20)), miranteBaseMat);
  miranteDeck.position.set(96, 1.8, -48);
  miranteDeck.receiveShadow = true;
  const miranteTopCap = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(20.4, 0.22, 20.4)), miranteDeckMat);
  miranteTopCap.position.set(96, 3.6, -48);
  miranteTopCap.receiveShadow = true;
  group.add(miranteDeck, miranteTopCap);
  cameraOccluders.push(miranteDeck, miranteTopCap);

  // Rampas suaves de acesso de carro e moto (Sul: z = -22 → -38; Norte: z = -74 → -58)
  const rampLen = 16.5;
  const rampAngle = Math.atan2(3.6, 16);
  const rampSouth = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(12, 0.35, rampLen)), roadMat);
  rampSouth.position.set(96, 1.8, -30);
  rampSouth.rotation.x = rampAngle;
  rampSouth.receiveShadow = true;
  const rampNorth = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(12, 0.35, rampLen)), roadMat);
  rampNorth.position.set(96, 1.8, -66);
  rampNorth.rotation.x = -rampAngle;
  rampNorth.receiveShadow = true;
  group.add(rampSouth, rampNorth);

  for (const mx of [86.2, 105.8]) {
    const rail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.4, 0.9, 19.6)), whiteMat);
    rail.position.set(mx, 4.15, -48);
    group.add(rail);
    addCollider(mx, 4.2, -48, 0.6, 1.6, 19.6, true);
  }

  // =========================================================================
  // 5. CASAS & PRÉDIOS HISTÓRICOS COLORIDOS ESTILO BRAGANÇA + RAMPAS DE SALTO
  // =========================================================================
  const houseColors = [0xfef08a, 0x93c5fd, 0xfda4af, 0x86efac, 0xfdba74, 0xc4b5fd, 0xfde68a];
  const roofMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.72 }));
  const windowMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.25, metalness: 0.3 }));

  const historicalBuildings = [
    { x: -16, z: -55, w: 9, h: 6.2, d: 8 },
    { x: 16, z: -55, w: 9, h: 7.4, d: 8 },
    { x: -24, z: -94, w: 10, h: 6.0, d: 8 },
    { x: 22, z: -94, w: 10, h: 6.8, d: 8 },
    { x: 56, z: -15, w: 9.5, h: 6.5, d: 8 },
    { x: 76, z: -15, w: 9.5, h: 7.2, d: 8 },
    // Prédios recuados para z = 42 para deixar o terreno [50..86] × [10..34] 100% livre para a Pista de Manobras & Mini-Halfpipe
    { x: 56, z: 42, w: 10, h: 6.0, d: 8 },
    { x: 76, z: 42, w: 10, h: 7.8, d: 8 },
    { x: 114, z: -12, w: 10, h: 7.0, d: 9 },
    { x: 114, z: -84, w: 10, h: 6.5, d: 9 },
    { x: 52, z: -64, w: 9, h: 6.2, d: 8 },
    { x: 72, z: -94, w: 9.5, h: 6.6, d: 8 },
  ];

  historicalBuildings.forEach((b, idx) => {
    const bGroup = new THREE.Group();
    bGroup.position.set(b.x, 0, b.z);
    const body = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(b.w, b.h, b.d)),
      trackMat(
        new THREE.MeshStandardMaterial({
          color: houseColors[idx % houseColors.length],
          roughness: 0.65,
          side: THREE.DoubleSide,
        })
      )
    );
    body.position.y = b.h / 2;
    const roof = new THREE.Mesh(
      trackGeo(new THREE.ConeGeometry(Math.max(b.w, b.d) * 0.72, 2.2, 4)),
      roofMat
    );
    roof.rotation.y = Math.PI / 4;
    roof.position.y = b.h + 1.1;
    // Janelas coloniais brancas + vidros escuros nas 2 fachadas principais
    for (const wx of [-b.w * 0.24, 0, b.w * 0.24]) {
      const winF = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.15, 1.7, 0.16)), windowMat);
      winF.position.set(wx, b.h * 0.56, b.d / 2 + 0.05);
      const winB = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.15, 1.7, 0.16)), windowMat);
      winB.position.set(wx, b.h * 0.56, -b.d / 2 - 0.05);
      bGroup.add(winF, winB);
    }
    bGroup.add(body, roof);
    group.add(bGroup);
    cameraOccluders.push(body, roof);
    addCollider(b.x, b.h / 2, b.z, b.w + 0.4, b.h, b.d + 0.4, true);
  });

  // Pequenos cones e caixotes empurráveis ao longo das avenidas e Orla (nunca travam o carro!)
  if (knockables) {
    const expConeMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.4 }));
    const expCrateMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.78 }));
    const expConeBaseGeo = trackGeo(new THREE.BoxGeometry(0.62, 0.08, 0.62));
    const expConeBodyGeo = trackGeo(new THREE.ConeGeometry(0.24, 0.74, 10));
    const expCrateGeo = trackGeo(new THREE.BoxGeometry(0.82, 0.72, 0.82));

    const roadsideCones = [
      { x: -6.2, z: -56 },
      { x: 6.2, z: -56 },
      { x: 56, z: -5.8 },
      { x: 78, z: 5.8 },
      { x: 24, z: -116.8 },
      { x: 46, z: -116.8 },
    ];
    for (const rc of roadsideCones) {
      const cGrp = new THREE.Group();
      const bMesh = new THREE.Mesh(expConeBaseGeo, expConeMat);
      bMesh.position.y = 0.04;
      const tMesh = new THREE.Mesh(expConeBodyGeo, expConeMat);
      tMesh.position.y = 0.4;
      cGrp.add(bMesh, tMesh);
      group.add(cGrp);
      knockables.register(cGrp, rc.x, 0, rc.z, 0, 0.52, 0);
    }

    const orlaCrates = [
      { x: -18, z: -119.5 },
      { x: 48, z: -119.5 },
      { x: 72, z: -119.5 },
    ];
    for (const oc of orlaCrates) {
      const crate = new THREE.Mesh(expCrateGeo, expCrateMat);
      group.add(crate);
      knockables.register(crate, oc.x, 0.64, oc.z, 0.25, 0.62, 0.36);
    }
  }

  // 2 Rampas Acrobáticas de Salto no Parque Urbano
  const rampYellowMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.35 })
  );
  const jumpRamps = [
    { x: 68, z: 0, rotY: Math.PI / 2 },
    { x: 96, z: -90, rotY: 0 },
  ];
  for (const jr of jumpRamps) {
    const rMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(5.6, 0.28, 5.2)), rampYellowMat);
    rMesh.position.set(jr.x, 0.65, jr.z);
    rMesh.rotation.y = jr.rotY;
    rMesh.rotation.x = -0.26;
    group.add(rMesh);
  }

  // =========================================================================
  // 6. PALMEIRAS & POSTES URBANOS VIA INSTANCEDMESH (MAX 4 DRAW CALLS)
  // =========================================================================
  const palmPositions: { x: number; z: number; scale: number }[] = [];
  for (let x = -44; x <= 104; x += 14) {
    if (Math.abs(x) < 7) continue;
    palmPositions.push({ x, z: -120.5, scale: 0.9 + ((Math.abs(x) % 5) * 0.08) });
  }
  for (let z = -48; z >= -100; z -= 14) {
    if (Math.abs(z + 78) < 12) continue;
    palmPositions.push({ x: -10.5, z, scale: 0.95 });
    palmPositions.push({ x: 10.5, z, scale: 1.0 });
  }
  for (let x = 48; x <= 86; x += 13) {
    palmPositions.push({ x, z: -9.5, scale: 0.92 });
  }
  for (let z = -12; z >= -98; z -= 16) {
    if (z < -26 && z > -68) continue;
    palmPositions.push({ x: 86.5, z, scale: 0.96 });
    palmPositions.push({ x: 105.5, z, scale: 1.02 });
  }

  const palmTrunkGeo = trackGeo(new THREE.CylinderGeometry(0.18, 0.34, 6.2, 7));
  const palmTrunkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.85 }));
  const palmCrownGeo = trackGeo(new THREE.DodecahedronGeometry(2.1, 0));
  const palmCrownMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.65 }));

  const trunkInst = new THREE.InstancedMesh(palmTrunkGeo, palmTrunkMat, palmPositions.length);
  const crownInst = new THREE.InstancedMesh(palmCrownGeo, palmCrownMat, palmPositions.length);
  palmPositions.forEach((p, idx) => {
    dummy.position.set(p.x, 3.1 * p.scale, p.z);
    dummy.rotation.set(0, idx * 0.7, 0);
    dummy.scale.set(p.scale, p.scale, p.scale);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(p.x, 6.4 * p.scale, p.z);
    dummy.scale.set(p.scale * 1.15, p.scale * 0.58, p.scale * 1.15);
    dummy.updateMatrix();
    crownInst.setMatrixAt(idx, dummy.matrix);
  });
  trunkInst.instanceMatrix.needsUpdate = true;
  crownInst.instanceMatrix.needsUpdate = true;
  group.add(trunkInst, crownInst);

  // Postes ao longo das avenidas via 2 InstancedMesh
  const lampPts = [
    { x: -8.5, z: -52 },
    { x: 8.5, z: -52 },
    { x: -8.5, z: -98 },
    { x: 8.5, z: -98 },
    { x: 54, z: -8.5 },
    { x: 80, z: 8.5 },
    { x: 40, z: -70 },
    { x: 70, z: -86 },
    { x: -20, z: -105 },
    { x: 24, z: -105 },
    { x: 64, z: -105 },
    { x: 104, z: -18 },
    { x: 104, z: -96 },
  ];
  const lPoleGeo = trackGeo(new THREE.CylinderGeometry(0.11, 0.16, 4.8, 8));
  const lGlobeGeo = trackGeo(new THREE.SphereGeometry(0.34, 10, 10));
  const lPoleInst = new THREE.InstancedMesh(lPoleGeo, poleMat, lampPts.length);
  const lGlobeInst = new THREE.InstancedMesh(lGlobeGeo, lampGlowMat, lampPts.length);
  lampPts.forEach((lp, idx) => {
    dummy.position.set(lp.x, 2.4, lp.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    lPoleInst.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(lp.x, 5.0, lp.z);
    dummy.updateMatrix();
    lGlobeInst.setMatrixAt(idx, dummy.matrix);
  });
  lPoleInst.instanceMatrix.needsUpdate = true;
  lGlobeInst.instanceMatrix.needsUpdate = true;
  group.add(lPoleInst, lGlobeInst);

  // =========================================================================
  // 7. 20 MOEDAS DOURADAS COLETÁVEIS (INSTANCEDMESH = 1 DRAW CALL) + PARTÍCULAS
  // =========================================================================
  const coins: CoinNode[] = COIN_POSITIONS.map((p, idx) => ({
    x: p.x,
    y: p.y,
    z: p.z,
    respawnAt: 0,
    phase: idx * 0.65,
  }));

  const coinGeo = trackGeo(new THREE.CylinderGeometry(0.66, 0.66, 0.16, 16));
  coinGeo.rotateX(Math.PI / 2);
  const coinMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xd97706,
      emissiveIntensity: 0.65,
      metalness: 0.82,
      roughness: 0.18,
    })
  );
  const coinInst = new THREE.InstancedMesh(coinGeo, coinMat, coins.length);
  coinInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  group.add(coinInst);

  const sparkPool = new ParticlePool(90, graphicsQuality);
  group.add(sparkPool.mesh);

  // =========================================================================
  // 8. MARCADOR VERDE DE ENTREGA EXPRESSA (FEIXE NO CÉU + CÍRCULO NO CHÃO + SETA 3D)
  // =========================================================================
  const deliveryBeaconGroup = new THREE.Group();
  deliveryBeaconGroup.visible = false;
  const beaconBeamMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x22c55e,
      transparent: true,
      opacity: 0.32,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  const beaconBeam = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(1.1, 2.2, 58, 18, 1, true)),
    beaconBeamMat
  );
  beaconBeam.position.y = 29;

  const beaconRingMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x4ade80,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
    })
  );
  const beaconRing = new THREE.Mesh(trackGeo(new THREE.RingGeometry(4.2, 5.4, 32)), beaconRingMat);
  beaconRing.rotation.x = -Math.PI / 2;
  beaconRing.position.y = 0.14;

  const beaconCoreRing = new THREE.Mesh(trackGeo(new THREE.RingGeometry(1.8, 2.6, 28)), beaconRingMat);
  beaconCoreRing.rotation.x = -Math.PI / 2;
  beaconCoreRing.position.y = 0.16;

  deliveryBeaconGroup.add(beaconBeam, beaconRing, beaconCoreRing);
  group.add(deliveryBeaconGroup);

  // Seta direcional 3D flutuante acima do carro apontando para o destino
  const navArrowGroup = new THREE.Group();
  navArrowGroup.visible = false;
  const navArrowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x4ade80,
      emissive: 0x16a34a,
      emissiveIntensity: 0.9,
      roughness: 0.25,
    })
  );
  const arrowShaft = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.32, 0.24, 1.35)), navArrowMat);
  arrowShaft.position.z = 0.45;
  const arrowHead = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.55, 1.0, 4)), navArrowMat);
  arrowHead.rotation.x = -Math.PI / 2;
  arrowHead.position.z = -0.62;
  navArrowGroup.add(arrowShaft, arrowHead);
  group.add(navArrowGroup);

  scene.add(group);

  // Função de elevação do terreno (Mirante de São Benedito + rampas suaves + trapiche)
  const getGroundHeightAt = (x: number, z: number): number => {
    // Plataforma superior do Mirante de São Benedito
    if (x >= 86 && x <= 106 && z <= -38 && z >= -58) {
      return 3.6;
    }
    // Rampa Sul do Mirante (z: -22 -> -38)
    if (x >= 90 && x <= 102 && z <= -22 && z >= -38) {
      const t = THREE.MathUtils.clamp((-22 - z) / 16, 0, 1);
      return t * 3.6;
    }
    // Rampa Norte do Mirante (z: -74 -> -58)
    if (x >= 90 && x <= 102 && z <= -58 && z >= -74) {
      const t = THREE.MathUtils.clamp((z - -74) / 16, 0, 1);
      return t * 3.6;
    }
    // Trapiche de madeira e calçadão da orla
    if (z <= -119 && z >= -142) {
      return 0.28;
    }
    return 0;
  };

  let deliveryTriggeredForId: string | null = null;

  return {
    group,
    jumpRamps: jumpRamps.map((r) => ({ x: r.x, z: r.z })),
    cameraOccluders,
    getGroundHeightAt,
    update: ({
      elapsed,
      delta,
      playerX,
      playerY,
      playerZ,
      isDriving,
      activeDeliveryId,
      onCollectCoin,
      onArriveDelivery,
    }) => {
      const now = Date.now();

      // Animação suave da água do Rio Caeté, escultura da rotatória e barcos atracados
      riverPbr.map.offset.x = (elapsed * 0.03) % 1;
      monumentSculpture.rotation.y = elapsed * 0.7;
      monumentSculpture.position.y = 2.7 + Math.sin(elapsed * 2.1) * 0.22;

      for (let i = 0; i < boats.length; i++) {
        const b = boats[i];
        b.group.position.y = b.baseY + Math.sin(elapsed * 2.0 + b.phase) * 0.08;
        b.group.rotation.z = Math.sin(elapsed * 1.6 + b.phase) * 0.04;
      }

      // Atualiza 20 moedas douradas giratórias + detecção de coleta (+3 BloxCoins, 90s respawn)
      const pickupRadius = isDriving ? 2.75 : 2.0;
      for (let i = 0; i < coins.length; i++) {
        const c = coins[i];
        const available = now >= c.respawnAt;
        if (!available) {
          dummy.position.set(0, -50, 0);
          dummy.scale.set(0.001, 0.001, 0.001);
          dummy.updateMatrix();
          coinInst.setMatrixAt(i, dummy.matrix);
          continue;
        }

        const dist = Math.hypot(playerX - c.x, playerZ - c.z);
        if (dist < pickupRadius && Math.abs(playerY - (c.y - 0.8)) < 3.2) {
          c.respawnAt = now + 90_000;
          sparkPool.emitBurst(c.x, c.y + 0.3, c.z, 14, 0xfacc15, 5.5, 0.2, 0.65);
          onCollectCoin();
          dummy.position.set(0, -50, 0);
          dummy.scale.set(0.001, 0.001, 0.001);
          dummy.updateMatrix();
          coinInst.setMatrixAt(i, dummy.matrix);
          continue;
        }

        dummy.position.set(c.x, c.y + Math.sin(elapsed * 3.4 + c.phase) * 0.24, c.z);
        dummy.rotation.set(0, elapsed * 2.8 + c.phase, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        coinInst.setMatrixAt(i, dummy.matrix);
      }
      coinInst.instanceMatrix.needsUpdate = true;

      sparkPool.update(delta);

      // Atualiza Entrega Expressa de Bragança (feixe verde no céu + seta 3D acima do carro)
      if (!activeDeliveryId) {
        deliveryBeaconGroup.visible = false;
        navArrowGroup.visible = false;
        deliveryTriggeredForId = null;
        return null;
      }

      const dest = DELIVERY_DESTINATIONS.find((d) => d.id === activeDeliveryId);
      if (!dest) {
        deliveryBeaconGroup.visible = false;
        navArrowGroup.visible = false;
        return null;
      }

      deliveryBeaconGroup.visible = true;
      deliveryBeaconGroup.position.set(dest.x, dest.y, dest.z);
      const pulse = 1 + Math.sin(elapsed * 4.5) * 0.09;
      beaconRing.scale.set(pulse, pulse, 1);
      beaconCoreRing.scale.set(1 / pulse, 1 / pulse, 1);
      beaconBeam.rotation.y = elapsed * 0.8;

      const dx = dest.x - playerX;
      const dz = dest.z - playerZ;
      const distToDest = Math.hypot(dx, dz);

      navArrowGroup.visible = isDriving;
      if (isDriving) {
        navArrowGroup.position.set(playerX, playerY + 3.25 + Math.sin(elapsed * 5) * 0.14, playerZ);
        // Seta aponta localmente para -Z, então atan2(-dx, -dz) alinha -Z com (dx, dz)
        navArrowGroup.rotation.y = Math.atan2(-dx, -dz);
      }

      if (distToDest < 6.4 && Math.abs(playerY - dest.y) < 2.5 && deliveryTriggeredForId !== dest.id) {
        deliveryTriggeredForId = dest.id;
        onArriveDelivery(dest);
      }

      return Math.round(distToDest);
    },
    dispose: () => {
      scene.remove(group);
      sparkPool.mesh.geometry.dispose();
      (sparkPool.mesh.material as THREE.Material).dispose();
      for (const g of ownedGeometries) g.dispose();
      for (const m of ownedMaterials) m.dispose();
      for (const t of ownedTextures) t.dispose();
      ownedGeometries.length = 0;
      ownedMaterials.length = 0;
      ownedTextures.length = 0;
    },
  };
}
