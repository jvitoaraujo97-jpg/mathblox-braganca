import * as THREE from 'three';
import { createFaceTexture } from '../game/textures';

export interface PlazaVendorsRig {
  group: THREE.Group;
  update: (elapsed: number, delta: number, playerX: number, playerZ: number) => void;
  dispose: () => void;
}

interface VendorConfig {
  id: string;
  name: string;
  x: number;
  y: number;
  z: number;
  baseRotY: number;
  skinHex: number;
  shirtHex: number;
  apronHex: number;
  pantsHex: number;
  headwear: 'straw_hat' | 'bun' | 'cap' | 'sunglasses' | 'headband';
  headwearHex: number;
  stripedShirt?: boolean;
  phrases: string[];
}

interface VendorEntity {
  cfg: VendorConfig;
  root: THREE.Group;
  bodyGroup: THREE.Group;
  headPivot: THREE.Group;
  leftArmPivot: THREE.Group;
  rightArmPivot: THREE.Group;
  bubbleSprite: THREE.Sprite;
  bubbleMat: THREE.SpriteMaterial;
  bubbleTextures: THREE.CanvasTexture[];
  activePhraseIdx: number;
  nextPhraseAt: number;
  phase: number;
}

const VENDOR_CONFIGS: VendorConfig[] = [
  {
    id: 'chico_acai',
    name: 'Seu Chico do Açaí',
    x: 26.8,
    y: 0,
    z: 13.5,
    baseRotY: -Math.PI / 2,
    skinHex: 0xd99b66,
    shirtHex: 0xf8fafc,
    apronHex: 0x7e22ce,
    pantsHex: 0x1e293b,
    headwear: 'straw_hat',
    headwearHex: 0xebb752,
    phrases: [
      'Açaí grossinho com farinha de Bragança!',
      'Dica: dê grau de moto na pista de manobras!',
      'Passe na Orla do Rio Caeté e pegue moedas!',
    ],
  },
  {
    id: 'nazare_tacaca',
    name: 'Dona Nazaré do Tacacá',
    x: -3.5,
    y: 0,
    z: 28.75,
    baseRotY: Math.PI,
    skinHex: 0xc68642,
    shirtHex: 0xfef08a,
    apronHex: 0xdc2626,
    pantsHex: 0x334155,
    headwear: 'bun',
    headwearHex: 0x1f2937,
    phrases: [
      'Tacacá quentinho com bastante jambu!',
      'Já tentou a Regata no Rio Caeté hoje?',
      'Acertando entregas você ganha +25 BloxCoins!',
    ],
  },
  {
    id: 'beto_pipoca',
    name: 'Beto da Pipoca',
    x: -10.5,
    y: 0,
    z: 28.75,
    baseRotY: Math.PI,
    skinHex: 0xf1c27d,
    shirtHex: 0xdc2626,
    apronHex: 0xffffff,
    pantsHex: 0x1d4ed8,
    headwear: 'cap',
    headwearHex: 0xdc2626,
    stripedShirt: true,
    phrases: [
      'Pipoca doce e salgada na hora!',
      'Experimente os trampolins e o escorregador!',
      'Que tal uma partida de Pênaltis da Matemática?',
    ],
  },
  {
    id: 'junior_coco',
    name: 'Júnior da Água de Coco',
    x: 52.0,
    y: 0.26,
    z: -119.2,
    baseRotY: 0,
    skinHex: 0xd6935a,
    shirtHex: 0x16a34a,
    apronHex: 0xfacc15,
    pantsHex: 0x0f172a,
    headwear: 'sunglasses',
    headwearHex: 0x0ea5e9,
    phrases: [
      'Água de coco trincando na Orla!',
      'Tem uma Moto Azul Neon estacionada ali perto!',
      'Curta o Trapiche do Caeté e pegue as moedas!',
    ],
  },
  {
    id: 'tio_churrasquinho',
    name: 'Tio do Lanche',
    x: 3.5,
    y: 0,
    z: 28.75,
    baseRotY: Math.PI,
    skinHex: 0xb97a45,
    shirtHex: 0xe2e8f0,
    apronHex: 0x2563eb,
    pantsHex: 0x1e293b,
    headwear: 'headband',
    headwearHex: 0xef4444,
    phrases: [
      'Bora estudar pra ganhar moedas, campeão!',
      'Dica: segure o grau por 3s para ganhar bônus!',
      'Suba na Torre Obby e ajude sua escola no Ranking!',
    ],
  },
];

function createVendorBubbleTexture(vendorName: string, phrase: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 176;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, 512, 176);

  // Rounded speech bubble card
  ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.roundRect(14, 10, 484, 134, 24);
  ctx.fill();
  ctx.stroke();

  // Bottom pointer triangle
  ctx.beginPath();
  ctx.moveTo(234, 142);
  ctx.lineTo(256, 170);
  ctx.lineTo(278, 142);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Vendor name header pill
  ctx.fillStyle = '#0284c7';
  ctx.font = '900 22px Outfit, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(vendorName, 256, 40);

  // Wrap phrase nicely into max 2 lines
  ctx.fillStyle = '#0f172a';
  ctx.font = '800 23px Outfit, sans-serif';
  const words = phrase.split(' ');
  const lines: string[] = [];
  let curLine = '';
  for (const w of words) {
    const test = curLine ? `${curLine} ${w}` : w;
    if (ctx.measureText(test).width > 436 && curLine) {
      lines.push(curLine);
      curLine = w;
    } else {
      curLine = test;
    }
  }
  if (curLine) lines.push(curLine);

  if (lines.length === 1) {
    ctx.fillText(lines[0], 256, 94);
  } else {
    ctx.fillText(lines[0], 256, 80);
    ctx.fillText(lines.slice(1).join(' '), 256, 112);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createVendorNameTagTexture(name: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 72;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(10, 8, 364, 56, 16);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 24px Outfit, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(name, 192, 36);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function buildPlazaVendors(scene: THREE.Scene): PlazaVendorsRig {
  const group = new THREE.Group();
  const ownedGeos: THREE.BufferGeometry[] = [];
  const ownedMats: THREE.Material[] = [];
  const ownedTextures: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    ownedGeos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    ownedMats.push(m);
    return m;
  };

  // Shared geometries across all 5 NPC vendors for ultra-low memory & draw efficiency
  const legGeo = trackGeo(new THREE.BoxGeometry(0.32, 0.72, 0.34));
  const torsoGeo = trackGeo(new THREE.BoxGeometry(0.78, 0.84, 0.42));
  const apronGeo = trackGeo(new THREE.BoxGeometry(0.68, 0.68, 0.06));
  const armGeo = trackGeo(new THREE.BoxGeometry(0.26, 0.68, 0.28));
  const headGeo = trackGeo(new THREE.BoxGeometry(0.58, 0.56, 0.56));
  const shoeMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.7 }));

  // Reuse shared face texture (already cached globally)
  const sharedFaceTex = createFaceTexture();
  const faceMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: sharedFaceTex,
      roughness: 0.45,
      metalness: 0.05,
    })
  );

  const vendors: VendorEntity[] = [];

  VENDOR_CONFIGS.forEach((cfg, idx) => {
    const root = new THREE.Group();
    root.position.set(cfg.x, cfg.y, cfg.z);
    root.rotation.y = cfg.baseRotY;

    const bodyGroup = new THREE.Group();
    root.add(bodyGroup);

    const skinMat = trackMat(new THREE.MeshStandardMaterial({ color: cfg.skinHex, roughness: 0.55 }));
    const shirtMat = trackMat(new THREE.MeshStandardMaterial({ color: cfg.shirtHex, roughness: 0.5 }));
    const apronMat = trackMat(new THREE.MeshStandardMaterial({ color: cfg.apronHex, roughness: 0.55 }));
    const pantsMat = trackMat(new THREE.MeshStandardMaterial({ color: cfg.pantsHex, roughness: 0.7 }));
    const hatMat = trackMat(new THREE.MeshStandardMaterial({ color: cfg.headwearHex, roughness: 0.48 }));

    // Legs
    for (const side of [-0.19, 0.19]) {
      const leg = new THREE.Mesh(legGeo, pantsMat);
      leg.position.set(side, 0.42, 0);
      const shoe = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.34, 0.14, 0.4)), shoeMat);
      shoe.position.set(side, 0.07, 0.03);
      bodyGroup.add(leg, shoe);
    }

    // Torso + Apron (or striped shirt accent)
    const torso = new THREE.Mesh(torsoGeo, shirtMat);
    torso.position.set(0, 1.2, 0);
    bodyGroup.add(torso);

    const apron = new THREE.Mesh(apronGeo, apronMat);
    apron.position.set(0, 1.12, 0.22);
    bodyGroup.add(apron);

    if (cfg.stripedShirt) {
      for (const sx of [-0.22, 0, 0.22]) {
        const stripe = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.1, 0.85, 0.44)), apronMat);
        stripe.position.set(sx, 1.2, 0);
        bodyGroup.add(stripe);
      }
    }

    // Arms (pivoted at shoulder)
    const makeArm = (sideX: number) => {
      const pivot = new THREE.Group();
      pivot.position.set(sideX, 1.54, 0);
      const armMesh = new THREE.Mesh(armGeo, shirtMat);
      armMesh.position.y = -0.26;
      const hand = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 0.2, 0.24)), skinMat);
      hand.position.y = -0.64;
      pivot.add(armMesh, hand);
      return pivot;
    };
    const leftArmPivot = makeArm(-0.54);
    const rightArmPivot = makeArm(0.54);
    bodyGroup.add(leftArmPivot, rightArmPivot);

    // Head (pivoted at neck so it smoothly looks at the player)
    const headPivot = new THREE.Group();
    headPivot.position.set(0, 1.66, 0);
    const headMesh = new THREE.Mesh(headGeo, [
      skinMat,
      skinMat,
      skinMat,
      skinMat,
      faceMat,
      skinMat,
    ]);
    headMesh.position.y = 0.29;
    headPivot.add(headMesh);

    // Character Headwear
    if (cfg.headwear === 'straw_hat') {
      const brim = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.66, 0.7, 0.06, 18)), hatMat);
      brim.position.y = 0.58;
      const crown = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.32, 0.42, 0.26, 16)), hatMat);
      crown.position.y = 0.72;
      const ribbon = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.41, 0.43, 0.07, 16)),
        trackMat(new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.45 }))
      );
      ribbon.position.y = 0.62;
      headPivot.add(brim, crown, ribbon);
    } else if (cfg.headwear === 'bun') {
      const hairCap = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.62, 0.22, 0.6)), hatMat);
      hairCap.position.set(0, 0.54, -0.02);
      const bun = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.2, 12, 10)), hatMat);
      bun.position.set(0, 0.66, -0.26);
      headPivot.add(hairCap, bun);
    } else if (cfg.headwear === 'cap') {
      const capTop = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.62, 0.2, 0.62)), hatMat);
      capTop.position.set(0, 0.56, 0);
      const visor = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.56, 0.06, 0.34)), hatMat);
      visor.position.set(0, 0.48, 0.38);
      headPivot.add(capTop, visor);
    } else if (cfg.headwear === 'sunglasses') {
      const glassMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: cfg.headwearHex,
          emissive: cfg.headwearHex,
          emissiveIntensity: 0.35,
          roughness: 0.12,
          metalness: 0.85,
        })
      );
      const frame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.6, 0.15, 0.08)), glassMat);
      frame.position.set(0, 0.34, 0.3);
      const hair = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.6, 0.16, 0.58)),
        trackMat(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6 }))
      );
      hair.position.set(0, 0.58, 0);
      headPivot.add(frame, hair);
    } else if (cfg.headwear === 'headband') {
      const band = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.63, 0.12, 0.61)), hatMat);
      band.position.set(0, 0.48, 0);
      headPivot.add(band);
    }

    bodyGroup.add(headPivot);

    // Compact Name Tag always visible above vendor
    const nameTex = createVendorNameTagTexture(cfg.name);
    ownedTextures.push(nameTex);
    const nameMat = trackMat(
      new THREE.SpriteMaterial({ map: nameTex, transparent: true, depthWrite: false })
    );
    const nameSprite = new THREE.Sprite(nameMat);
    nameSprite.scale.set(2.5, 0.48, 1);
    nameSprite.position.set(0, 2.75, 0);
    root.add(nameSprite);

    // Proximity Speech Bubble (fades in smoothly when player is within 9u)
    const bubbleTextures = cfg.phrases.map((p) => {
      const t = createVendorBubbleTexture(cfg.name, p);
      ownedTextures.push(t);
      return t;
    });
    const bubbleMat = trackMat(
      new THREE.SpriteMaterial({
        map: bubbleTextures[0],
        transparent: true,
        opacity: 0,
        depthWrite: false,
      })
    );
    const bubbleSprite = new THREE.Sprite(bubbleMat);
    bubbleSprite.scale.set(3.9, 1.34, 1);
    bubbleSprite.position.set(0, 3.72, 0);
    bubbleSprite.visible = false;
    root.add(bubbleSprite);

    group.add(root);

    vendors.push({
      cfg,
      root,
      bodyGroup,
      headPivot,
      leftArmPivot,
      rightArmPivot,
      bubbleSprite,
      bubbleMat,
      bubbleTextures,
      activePhraseIdx: 0,
      nextPhraseAt: Date.now() + 5000 + idx * 1300,
      phase: idx * 1.4,
    });
  });

  scene.add(group);

  return {
    group,
    update: (elapsed: number, delta: number, playerX: number, playerZ: number) => {
      const now = Date.now();
      for (let i = 0; i < vendors.length; i++) {
        const v = vendors[i];
        const dx = playerX - v.cfg.x;
        const dz = playerZ - v.cfg.z;
        const dist = Math.hypot(dx, dz);

        // Gentle breathing bob
        v.bodyGroup.position.y = Math.sin(elapsed * 2.4 + v.phase) * 0.035;

        const isNear = dist < 9.0;
        const shouldLook = dist < 8.0;

        // Right arm waves warmly when player approaches; otherwise stirs/prepares snack
        if (isNear) {
          v.rightArmPivot.rotation.x = THREE.MathUtils.damp(v.rightArmPivot.rotation.x, -2.5, 10, delta);
          v.rightArmPivot.rotation.z = Math.sin(elapsed * 7.5 + v.phase) * 0.35;
          v.leftArmPivot.rotation.x = THREE.MathUtils.damp(v.leftArmPivot.rotation.x, -0.3, 8, delta);
        } else {
          v.rightArmPivot.rotation.x = -0.75 + Math.sin(elapsed * 3.8 + v.phase) * 0.25;
          v.rightArmPivot.rotation.z = Math.cos(elapsed * 3.8 + v.phase) * 0.14;
          v.leftArmPivot.rotation.x = -0.65 + Math.cos(elapsed * 3.2 + v.phase) * 0.18;
        }

        // Smooth head tracking toward the player within 8u
        let targetHeadYaw = 0;
        if (shouldLook) {
          const worldAngleToPlayer = Math.atan2(dx, dz);
          let rel = worldAngleToPlayer - v.cfg.baseRotY;
          while (rel > Math.PI) rel -= Math.PI * 2;
          while (rel < -Math.PI) rel += Math.PI * 2;
          targetHeadYaw = THREE.MathUtils.clamp(rel, -1.05, 1.05);
        }
        v.headPivot.rotation.y = THREE.MathUtils.damp(v.headPivot.rotation.y, targetHeadYaw, 7, delta);

        // Speech bubble fade + automatic phrase cycling while nearby
        const targetOpacity = isNear ? 1 : 0;
        v.bubbleMat.opacity = THREE.MathUtils.damp(v.bubbleMat.opacity, targetOpacity, 8, delta);
        v.bubbleSprite.visible = v.bubbleMat.opacity > 0.04;
        if (v.bubbleSprite.visible) {
          v.bubbleSprite.position.y = 3.72 + Math.sin(elapsed * 3.2 + v.phase) * 0.07;
          if (now >= v.nextPhraseAt) {
            v.activePhraseIdx = (v.activePhraseIdx + 1) % v.bubbleTextures.length;
            v.bubbleMat.map = v.bubbleTextures[v.activePhraseIdx];
            v.bubbleMat.needsUpdate = true;
            v.nextPhraseAt = now + 5200;
          }
        }
      }
    },
    dispose: () => {
      scene.remove(group);
      for (const g of ownedGeos) g.dispose();
      for (const m of ownedMats) m.dispose();
      for (const t of ownedTextures) t.dispose();
      ownedGeos.length = 0;
      ownedMats.length = 0;
      ownedTextures.length = 0;
    },
  };
}
