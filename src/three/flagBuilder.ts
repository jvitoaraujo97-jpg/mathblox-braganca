import * as THREE from 'three';

export interface FlagpoleMonumentRig {
  group: THREE.Group;
  animate: (elapsed: number) => void;
  dispose: () => void;
}

function createBrazilFlagFallbackTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 320;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#16a34a';
  ctx.fillRect(0, 0, 512, 320);

  ctx.fillStyle = '#facc15';
  ctx.beginPath();
  ctx.moveTo(256, 36);
  ctx.lineTo(468, 160);
  ctx.lineTo(256, 284);
  ctx.lineTo(44, 160);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#1d4ed8';
  ctx.beginPath();
  ctx.arc(256, 160, 80, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.arc(244, 184, 88, -Math.PI * 0.72, -Math.PI * 0.18);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createParaFlagFallbackTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 320;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#dc2626';
  ctx.fillRect(0, 0, 512, 320);

  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 92;
  ctx.beginPath();
  ctx.moveTo(-40, -20);
  ctx.lineTo(552, 340);
  ctx.stroke();

  ctx.fillStyle = '#2563eb';
  ctx.beginPath();
  const cx = 256;
  const cy = 160;
  const spikes = 5;
  const outerR = 44;
  const innerR = 18;
  for (let i = 0; i < spikes * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (i * Math.PI) / spikes - Math.PI / 2;
    const x = cx + Math.cos(angle) * r;
    const y = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createBragancaFlagFallbackTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 320;
  const ctx = canvas.getContext('2d')!;

  // Fallback nítido em Azul Royal (#0047AB) e Branco (#FFFFFF) com Brasão estilizado
  ctx.fillStyle = '#0047AB';
  ctx.fillRect(0, 0, 512, 320);

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 74, 512, 172);

  ctx.strokeStyle = '#0047AB';
  ctx.lineWidth = 4;
  ctx.strokeRect(10, 82, 492, 156);

  const cx = 256;
  const cy = 152;

  ctx.fillStyle = '#facc15';
  ctx.strokeStyle = '#854d0e';
  ctx.lineWidth = 3;
  ctx.fillRect(cx - 46, cy - 86, 92, 20);
  ctx.strokeRect(cx - 46, cy - 86, 92, 20);
  for (let t = -2; t <= 2; t++) {
    ctx.fillRect(cx + t * 20 - 7, cy - 98, 14, 14);
    ctx.strokeRect(cx + t * 20 - 7, cy - 98, 14, 14);
  }

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(cx - 54, cy - 64);
  ctx.lineTo(cx + 54, cy - 64);
  ctx.lineTo(cx + 54, cy + 8);
  ctx.quadraticCurveTo(cx + 54, cy + 58, cx, cy + 72);
  ctx.quadraticCurveTo(cx - 54, cy + 58, cx - 54, cy + 8);
  ctx.closePath();
  ctx.clip();

  ctx.fillStyle = '#0284c7';
  ctx.fillRect(cx - 60, cy - 66, 120, 72);
  ctx.fillStyle = '#fde047';
  ctx.beginPath();
  ctx.arc(cx - 22, cy - 34, 13, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#16a34a';
  ctx.fillRect(cx - 60, cy + 2, 120, 22);
  ctx.fillStyle = '#0047AB';
  ctx.fillRect(cx - 60, cy + 22, 120, 56);
  ctx.restore();

  ctx.beginPath();
  ctx.moveTo(cx - 54, cy - 64);
  ctx.lineTo(cx + 54, cy - 64);
  ctx.lineTo(cx + 54, cy + 8);
  ctx.quadraticCurveTo(cx + 54, cy + 58, cx, cy + 72);
  ctx.quadraticCurveTo(cx - 54, cy + 58, cx - 54, cy + 8);
  ctx.closePath();
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#eab308';
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#0047AB';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(cx - 98, cy + 78, 196, 32, 10);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#0047AB';
  ctx.font = '900 19px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('BRAGANÇA - PA', cx, cy + 95);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Carrega uma bandeira real de `public/` via THREE.TextureLoader,
 * mantendo o fallback procedural nítido caso o arquivo ainda não exista.
 */
function loadRealFlagTexture(
  url: string,
  material: THREE.MeshStandardMaterial,
  trackedTextures: THREE.Texture[],
  isDisposed: () => boolean,
  missingWarning?: string
): void {
  const loader = new THREE.TextureLoader();
  loader.load(
    url,
    (loadedTex) => {
      if (isDisposed()) {
        loadedTex.dispose();
        return;
      }
      loadedTex.colorSpace = THREE.SRGBColorSpace;
      loadedTex.anisotropy = 4;
      loadedTex.needsUpdate = true;
      trackedTextures.push(loadedTex);

      const prev = material.map;
      material.map = loadedTex;
      material.needsUpdate = true;
      if (prev && prev !== loadedTex) {
        prev.dispose();
      }
    },
    undefined,
    () => {
      if (missingWarning) {
        console.warn(missingWarning);
      }
    }
  );
}

/**
 * Constrói o Monumento Imponente dos Três Mastros na Praça da Bandeira (x = 0, z = 0):
 * - Pedestal escalonado em mármore/concreto claro (3 degraus, 11m × 6.5m) + guarda-corpo baixo + uplights
 * - Mastro Central (15.5m): Bandeira Oficial de Bragança-PA (/bandeira-braganca.png) em 5.4m × 3.5m
 * - Mastro Esquerdo (13.5m): Bandeira do Brasil (/bandeira-brasil.png) em 5.4m × 3.5m
 * - Mastro Direito (13.5m): Bandeira do Pará (/bandeira-para.png) em 5.4m × 3.5m
 */
export function buildFlagpoleMonument(curbWhiteMat: THREE.Material): FlagpoleMonumentRig {
  const group = new THREE.Group();
  group.position.set(0, 0, 0);

  let disposed = false;
  const ownedTextures: THREE.Texture[] = [];

  const marbleLightMat = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    roughness: 0.35,
    metalness: 0.08,
  });
  const marbleMidMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.42,
    metalness: 0.1,
  });
  const accentBlueMat = new THREE.MeshStandardMaterial({
    color: 0x1d4ed8,
    roughness: 0.35,
    metalness: 0.25,
  });
  const railSteelMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.28,
    metalness: 0.78,
  });
  const poleMetalMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.22,
    metalness: 0.72,
  });
  const finialGoldMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0xca8a04,
    emissiveIntensity: 0.75,
    metalness: 0.85,
    roughness: 0.18,
  });
  const uplightGlowMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xf59e0b,
    emissiveIntensity: 1.5,
    roughness: 0.2,
  });
  const uplightConeMat = new THREE.MeshBasicMaterial({
    color: 0xfef08a,
    transparent: true,
    opacity: 0.16,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  // =========================================================================
  // 1. PEDESTAL MONUMENTAL ESCALONADO DE 3 DEGRAUS (11.0m × 6.5m)
  // =========================================================================
  const step1 = new THREE.Mesh(new THREE.BoxGeometry(11.0, 0.38, 6.5), marbleMidMat);
  step1.position.y = 0.19;
  step1.receiveShadow = true;

  const step1Trim = new THREE.Mesh(new THREE.BoxGeometry(11.12, 0.06, 6.62), accentBlueMat);
  step1Trim.position.y = 0.39;

  const step2 = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.38, 5.1), marbleLightMat);
  step2.position.y = 0.59;
  step2.receiveShadow = true;

  const step2Trim = new THREE.Mesh(new THREE.BoxGeometry(9.32, 0.06, 5.22), curbWhiteMat);
  step2Trim.position.y = 0.79;

  const step3 = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.42, 3.8), marbleLightMat);
  step3.position.y = 1.01;
  step3.receiveShadow = true;

  const PEDESTAL_TOP_Y = 1.22;

  group.add(step1, step1Trim, step2, step2Trim, step3);

  // Guarda-corpo baixo decorativo ao redor do 1º degrau (com abertura frontal central para subir)
  const addRailSegment = (x: number, z: number, len: number, rotY = 0) => {
    const segGroup = new THREE.Group();
    segGroup.position.set(x, 0.42, z);
    segGroup.rotation.y = rotY;
    const topBar = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, len, 10), railSteelMat);
    topBar.rotation.z = Math.PI / 2;
    topBar.position.y = 0.76;
    const midBar = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, len, 8), railSteelMat);
    midBar.rotation.z = Math.PI / 2;
    midBar.position.y = 0.42;
    segGroup.add(topBar, midBar);

    const postCount = Math.max(2, Math.round(len / 2.2) + 1);
    for (let i = 0; i < postCount; i++) {
      const px = -len / 2 + (len / (postCount - 1)) * i;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.8, 8), railSteelMat);
      post.position.set(px, 0.4, 0);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 8), finialGoldMat);
      cap.position.set(px, 0.82, 0);
      segGroup.add(post, cap);
    }
    group.add(segGroup);
  };

  // Traseira (Norte) e laterais (Oeste/Leste) + frente dividida com escada central aberta
  addRailSegment(0, -3.12, 10.6, 0);
  addRailSegment(-5.36, 0, 6.1, Math.PI / 2);
  addRailSegment(5.36, 0, 6.1, Math.PI / 2);
  addRailSegment(-3.45, 3.12, 3.7, 0);
  addRailSegment(3.45, 3.12, 3.7, 0);

  // =========================================================================
  // 2. MASTROS METÁLICOS GIGANTES (15.5m CENTRAL / 13.5m LATERAIS) + UPLIGHTS
  // =========================================================================
  const mastConfigs = [
    { id: 'braganca', x: 0, z: -0.35, height: 15.5, baseR: 0.24, topR: 0.14, finialR: 0.34 },
    { id: 'brasil', x: -3.1, z: 0.35, height: 13.5, baseR: 0.2, topR: 0.12, finialR: 0.28 },
    { id: 'para', x: 3.1, z: 0.35, height: 13.5, baseR: 0.2, topR: 0.12, finialR: 0.28 },
  ];

  const uplightCones: THREE.Mesh[] = [];
  for (const mc of mastConfigs) {
    // Base metálica reforçada do mastro
    const plinth = new THREE.Mesh(
      new THREE.CylinderGeometry(mc.baseR * 1.9, mc.baseR * 2.4, 0.45, 16),
      accentBlueMat
    );
    plinth.position.set(mc.x, PEDESTAL_TOP_Y + 0.22, mc.z);
    group.add(plinth);

    // Mastro principal
    const mast = new THREE.Mesh(
      new THREE.CylinderGeometry(mc.topR, mc.baseR, mc.height, 16),
      poleMetalMat
    );
    mast.position.set(mc.x, PEDESTAL_TOP_Y + mc.height / 2, mc.z);
    mast.castShadow = true;
    group.add(mast);

    // Esfera dourada imponente no topo
    const finial = new THREE.Mesh(new THREE.SphereGeometry(mc.finialR, 14, 14), finialGoldMat);
    finial.position.set(mc.x, PEDESTAL_TOP_Y + mc.height + mc.finialR * 0.72, mc.z);
    group.add(finial);

    // Anel luminoso + holofote suave voltado para cima na base de cada mastro
    const lightRing = new THREE.Mesh(
      new THREE.TorusGeometry(mc.baseR * 2.55, 0.06, 8, 20),
      uplightGlowMat
    );
    lightRing.rotation.x = Math.PI / 2;
    lightRing.position.set(mc.x, PEDESTAL_TOP_Y + 0.06, mc.z);
    group.add(lightRing);

    const lightCone = new THREE.Mesh(
      new THREE.CylinderGeometry(1.15, 0.35, 3.6, 14, 1, true),
      uplightConeMat
    );
    lightCone.position.set(mc.x, PEDESTAL_TOP_Y + 1.8, mc.z);
    group.add(lightCone);
    uplightCones.push(lightCone);
  }

  // =========================================================================
  // 3. BANDEIRAS EM GRANDE FORMATO (5.4m × 3.5m) COM ONDULAÇÃO CONTÍNUA
  // =========================================================================
  const FLAG_W = 5.4;
  const FLAG_H = 3.5;

  // Mastro Central (15.5m): Bandeira Oficial de Bragança-PA (/bandeira-braganca.png)
  const bragancaFallback = createBragancaFlagFallbackTexture();
  ownedTextures.push(bragancaFallback);
  const bragancaFlagGeo = new THREE.PlaneGeometry(FLAG_W, FLAG_H, 24, 14);
  const bragancaFlagMat = new THREE.MeshStandardMaterial({
    map: bragancaFallback,
    roughness: 0.6,
    side: THREE.DoubleSide,
  });
  const bragancaFlagMesh = new THREE.Mesh(bragancaFlagGeo, bragancaFlagMat);
  bragancaFlagMesh.position.set(FLAG_W / 2 + 0.14, PEDESTAL_TOP_Y + 15.5 - FLAG_H / 2 - 0.25, -0.35);

  // Mastro Esquerdo (13.5m): Bandeira do Brasil (/bandeira-brasil.png) — flutuando para a esquerda (-X)
  const brazilFallback = createBrazilFlagFallbackTexture();
  ownedTextures.push(brazilFallback);
  const brazilFlagGeo = new THREE.PlaneGeometry(FLAG_W, FLAG_H, 22, 12);
  const brazilFlagMat = new THREE.MeshStandardMaterial({
    map: brazilFallback,
    roughness: 0.6,
    side: THREE.DoubleSide,
  });
  const brazilFlagMesh = new THREE.Mesh(brazilFlagGeo, brazilFlagMat);
  brazilFlagMesh.position.set(-3.1 - (FLAG_W / 2 + 0.12), PEDESTAL_TOP_Y + 13.5 - FLAG_H / 2 - 0.25, 0.35);

  // Mastro Direito (13.5m): Bandeira do Pará (/bandeira-para.png) — flutuando para a direita (+X)
  const paraFallback = createParaFlagFallbackTexture();
  ownedTextures.push(paraFallback);
  const paraFlagGeo = new THREE.PlaneGeometry(FLAG_W, FLAG_H, 22, 12);
  const paraFlagMat = new THREE.MeshStandardMaterial({
    map: paraFallback,
    roughness: 0.6,
    side: THREE.DoubleSide,
  });
  const paraFlagMesh = new THREE.Mesh(paraFlagGeo, paraFlagMat);
  paraFlagMesh.position.set(3.1 + (FLAG_W / 2 + 0.12), PEDESTAL_TOP_Y + 13.5 - FLAG_H / 2 - 0.25, 0.35);

  loadRealFlagTexture(
    '/bandeira-braganca.png',
    bragancaFlagMat,
    ownedTextures,
    () => disposed,
    'Adicione a imagem oficial em public/bandeira-braganca.png'
  );
  loadRealFlagTexture('/bandeira-brasil.png', brazilFlagMat, ownedTextures, () => disposed);
  loadRealFlagTexture('/bandeira-para.png', paraFlagMat, ownedTextures, () => disposed);

  group.add(bragancaFlagMesh, brazilFlagMesh, paraFlagMesh);

  const waveCloth = (
    geo: THREE.PlaneGeometry,
    elapsed: number,
    phaseOffset: number,
    dir: number,
    halfWidth: number,
    amp: number
  ) => {
    const posAttr = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < posAttr.count; i++) {
      const vx = posAttr.getX(i);
      const vy = posAttr.getY(i);
      // 0 no mastro, 1 na ponta livre do tecido
      const distFromMast = Math.max(0, (vx * dir + halfWidth) / (halfWidth * 2));
      const waveZ =
        Math.sin(vx * dir * 1.45 - elapsed * 3.8 + phaseOffset + vy * 0.34) * amp * distFromMast;
      posAttr.setZ(i, waveZ);
    }
    posAttr.needsUpdate = true;
  };

  return {
    group,
    animate: (elapsed: number) => {
      waveCloth(bragancaFlagGeo, elapsed, 0.0, 1, FLAG_W / 2, 0.42);
      waveCloth(brazilFlagGeo, elapsed, 1.35, -1, FLAG_W / 2, 0.38);
      waveCloth(paraFlagGeo, elapsed, 2.6, 1, FLAG_W / 2, 0.38);
      uplightGlowMat.emissiveIntensity = 1.35 + Math.sin(elapsed * 2.6) * 0.28;
      uplightConeMat.opacity = 0.14 + Math.sin(elapsed * 2.6) * 0.04;
      for (let i = 0; i < uplightCones.length; i++) {
        uplightCones[i].rotation.y = elapsed * 0.4 + i;
      }
    },
    dispose: () => {
      disposed = true;
      for (const tex of ownedTextures) {
        tex.dispose();
      }
      ownedTextures.length = 0;
    },
  };
}
