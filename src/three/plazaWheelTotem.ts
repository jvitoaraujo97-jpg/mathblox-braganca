import * as THREE from 'three';
import { WHEEL_PRIZES } from '../data/dailyWheel';

export interface PlazaWheelTotemRig {
  group: THREE.Group;
  x: number;
  z: number;
  interactRadius: number;
  update: (elapsed: number) => void;
  dispose: () => void;
}

function createWheelFaceTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;
  const r = size / 2 - 14;
  const count = WHEEL_PRIZES.length;
  const sliceAngle = (Math.PI * 2) / count;

  ctx.clearRect(0, 0, size, size);

  for (let i = 0; i < count; i++) {
    const start = i * sliceAngle - Math.PI / 2;
    const end = start + sliceAngle;
    const prize = WHEEL_PRIZES[i];

    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, r, start, end);
    ctx.closePath();
    ctx.fillStyle = prize.color;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#FFFFFF';
    ctx.stroke();

    // Label + emoji
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(start + sliceAngle / 2);
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = prize.textColor;
    ctx.font = 'bold 28px system-ui, sans-serif';
    ctx.fillText(prize.emoji, r - 18, -14);
    ctx.font = '900 19px system-ui, sans-serif';
    ctx.fillText(prize.shortLabel, r - 18, 12);
    ctx.restore();
  }

  // Outer golden border
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.lineWidth = 14;
  ctx.strokeStyle = '#FACC15';
  ctx.stroke();

  // Center cap
  ctx.beginPath();
  ctx.arc(cx, cy, 46, 0, Math.PI * 2);
  ctx.fillStyle = '#0F172A';
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#FACC15';
  ctx.stroke();

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '900 22px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('GIRAR', cx, cy);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createTotemBannerTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 768, 192);
  grad.addColorStop(0, '#4F46E5');
  grad.addColorStop(0.5, '#9333EA');
  grad.addColorStop(1, '#EC4899');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.roundRect(10, 10, 748, 172, 28);
  ctx.fill();

  ctx.lineWidth = 8;
  ctx.strokeStyle = '#FDE047';
  ctx.stroke();

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '900 46px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('🎡 ROLETA DIÁRIA GRÁTIS', 384, 72);

  ctx.fillStyle = '#FEF08A';
  ctx.font = '800 28px system-ui, sans-serif';
  ctx.fillText('TOQUE OU CHEGUE PERTO PARA GIRAR!', 384, 134);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Constrói o Totem Gigante da Roleta Diária (escala ~2.2x, ~5.5m com placa),
 * posicionado em área nobre e aberta na lateral frontal direita do calçadão (x = 11.5, z = 14.0),
 * longe de árvores e portais, com palco luminoso, postes coloridos e placa inclinada.
 */
export function buildPlazaWheelTotem(
  scene: THREE.Scene,
  addCollider?: (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    solid?: boolean
  ) => void
): PlazaWheelTotemRig {
  const x = 11.5;
  const z = 14.0;
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  // Aponta frontalmente para o corredor central/spawn (0, 0, 9)
  group.lookAt(0, 0, 9);

  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0xb45309,
    emissiveIntensity: 0.35,
    roughness: 0.22,
    metalness: 0.72,
  });
  const stageBaseMat = new THREE.MeshStandardMaterial({
    color: 0x1e1b4b,
    roughness: 0.35,
    metalness: 0.4,
  });
  const stageTopMat = new THREE.MeshStandardMaterial({
    color: 0x312e81,
    roughness: 0.3,
    metalness: 0.35,
  });
  const neonRingMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 1.3,
    roughness: 0.18,
  });
  const magentaRingMat = new THREE.MeshStandardMaterial({
    color: 0xf472b6,
    emissive: 0xec4899,
    emissiveIntensity: 1.2,
    roughness: 0.18,
  });

  // Palco circular luminoso em 2 níveis (3.4m de raio)
  const stageStep1 = new THREE.Mesh(
    new THREE.CylinderGeometry(3.35, 3.6, 0.26, 36),
    stageBaseMat
  );
  stageStep1.position.y = 0.13;
  stageStep1.receiveShadow = true;
  group.add(stageStep1);

  const stageStep2 = new THREE.Mesh(
    new THREE.CylinderGeometry(2.55, 2.75, 0.22, 32),
    stageTopMat
  );
  stageStep2.position.y = 0.37;
  stageStep2.receiveShadow = true;
  group.add(stageStep2);

  const outerNeonRing = new THREE.Mesh(
    new THREE.TorusGeometry(3.45, 0.09, 12, 40),
    neonRingMat
  );
  outerNeonRing.rotation.x = Math.PI / 2;
  outerNeonRing.position.y = 0.27;
  group.add(outerNeonRing);

  const innerNeonRing = new THREE.Mesh(
    new THREE.TorusGeometry(2.62, 0.08, 12, 36),
    magentaRingMat
  );
  innerNeonRing.rotation.x = Math.PI / 2;
  innerNeonRing.position.y = 0.49;
  group.add(innerNeonRing);

  // 4 Postes de luzes coloridas ao redor do palco
  const bulbColors = [0x38bdf8, 0xfacc15, 0xf43f5e, 0x22c55e];
  const bulbMats: THREE.MeshStandardMaterial[] = [];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const px = Math.cos(a) * 3.05;
    const pz = Math.sin(a) * 3.05;
    const post = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.11, 2.15, 10),
      goldMat
    );
    post.position.set(px, 1.25, pz);
    const bMat = new THREE.MeshStandardMaterial({
      color: bulbColors[i],
      emissive: bulbColors[i],
      emissiveIntensity: 1.4,
      roughness: 0.2,
    });
    bulbMats.push(bMat);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 12), bMat);
    bulb.position.set(px, 2.42, pz);
    group.add(post, bulb);
  }

  // Pedestal central robusto (~2.2x maior)
  const pillar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.45, 0.68, 3.1, 16),
    stageBaseMat
  );
  pillar.position.y = 1.95;
  pillar.castShadow = true;
  group.add(pillar);

  const collar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.62, 0.62, 0.34, 16),
    goldMat
  );
  collar.position.y = 3.38;
  group.add(collar);

  // Aro dourado gigante envolvendo o disco
  const WHEEL_CENTER_Y = 3.35;
  const WHEEL_RADIUS = 2.05;
  const housingRing = new THREE.Mesh(
    new THREE.TorusGeometry(WHEEL_RADIUS + 0.14, 0.18, 14, 36),
    goldMat
  );
  housingRing.position.set(0, WHEEL_CENTER_Y, 0.14);
  housingRing.castShadow = true;
  group.add(housingRing);

  // Disco giratório contínuo bem visível de longe
  const wheelTex = createWheelFaceTexture();
  const sideMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    roughness: 0.28,
    metalness: 0.55,
  });
  const faceMat = new THREE.MeshStandardMaterial({
    map: wheelTex,
    roughness: 0.28,
    metalness: 0.08,
  });

  const wheelSpinner = new THREE.Group();
  wheelSpinner.position.set(0, WHEEL_CENTER_Y, 0.26);

  const wheelDisc = new THREE.Mesh(
    new THREE.CylinderGeometry(WHEEL_RADIUS, WHEEL_RADIUS, 0.22, 36),
    [sideMat, faceMat, faceMat]
  );
  wheelDisc.rotation.x = Math.PI / 2;
  wheelDisc.castShadow = true;
  wheelSpinner.add(wheelDisc);

  // 12 pinos dourados luminosos na borda do disco
  const pegGeo = new THREE.SphereGeometry(0.095, 10, 10);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const peg = new THREE.Mesh(pegGeo, goldMat);
    peg.position.set(Math.cos(a) * (WHEEL_RADIUS - 0.1), Math.sin(a) * (WHEEL_RADIUS - 0.1), 0.14);
    wheelSpinner.add(peg);
  }
  group.add(wheelSpinner);

  // Seta indicadora dourada gigante no topo do disco
  const pointerGroup = new THREE.Group();
  pointerGroup.position.set(0, WHEEL_CENTER_Y + WHEEL_RADIUS + 0.45, 0.36);
  const pointerCone = new THREE.Mesh(new THREE.ConeGeometry(0.38, 0.85, 4), goldMat);
  pointerCone.rotation.z = Math.PI;
  const pointerGem = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.24, 0),
    new THREE.MeshStandardMaterial({
      color: 0xf43f5e,
      emissive: 0xe11d48,
      emissiveIntensity: 1.1,
    })
  );
  pointerGem.position.y = 0.35;
  pointerGroup.add(pointerCone, pointerGem);
  group.add(pointerGroup);

  // Placa flutuante inclinada para o jogador: "🎡 ROLETA DIÁRIA GRÁTIS"
  const bannerTex = createTotemBannerTexture();
  const bannerBoard = new THREE.Mesh(
    new THREE.BoxGeometry(5.6, 1.45, 0.24),
    new THREE.MeshStandardMaterial({
      map: bannerTex,
      roughness: 0.22,
      emissive: 0x312e81,
      emissiveIntensity: 0.28,
    })
  );
  bannerBoard.position.set(0, 6.75, 0.3);
  bannerBoard.rotation.x = THREE.MathUtils.degToRad(14);
  group.add(bannerBoard);

  scene.add(group);

  if (addCollider) {
    // Degraus baixos pisáveis + coluna central sólida
    addCollider(x, 0.13, z, 6.2, 0.26, 6.2, true);
    addCollider(x, 2.2, z, 2.2, 4.4, 2.2, true);
  }

  return {
    group,
    x,
    z,
    interactRadius: 5.8,
    update(elapsed: number) {
      wheelSpinner.rotation.z = -elapsed * 0.92;
      bannerBoard.position.y = 6.75 + Math.sin(elapsed * 2.4) * 0.16;
      neonRingMat.emissiveIntensity = 1.0 + Math.sin(elapsed * 4.2) * 0.45;
      magentaRingMat.emissiveIntensity = 1.0 + Math.cos(elapsed * 4.2) * 0.45;
      pointerGroup.rotation.z = Math.sin(elapsed * 8.2) * 0.13;
      for (let i = 0; i < bulbMats.length; i++) {
        bulbMats[i].emissiveIntensity = 0.8 + Math.sin(elapsed * 5.0 + i * 1.55) * 0.65;
      }
    },
    dispose() {
      scene.remove(group);
      wheelTex.dispose();
      bannerTex.dispose();
    },
  };
}
