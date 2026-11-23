import * as THREE from 'three';
import { AvatarRig, createAvatarRig } from '../game/avatarBuilder';
import { animateEquippedAuras } from './cosmeticBuilder';
import { getJerseyConfig } from './jerseyBuilder';

export type VehicleModelStyle =
  | 'sport_kart'
  | 'beach_buggy'
  | 'urban_jeep'
  | 'turbo_kart'
  | 'moto_street'
  | 'moto_sport';

export function isMotorcycleStyle(style?: string | null): boolean {
  return style === 'moto_street' || style === 'moto_sport';
}

export interface KartRig {
  root: THREE.Group;
  chassisGroup: THREE.Group;
  wheeliePivot: THREE.Group;
  frontLeftSteerPivot: THREE.Group;
  frontRightSteerPivot: THREE.Group;
  wheels: THREE.Group[];
  steeringWheel: THREE.Group;
  nitroFlames: THREE.Mesh[];
  driverRig: AvatarRig;
  isMoto: boolean;
}

export function buildMotorcycleMesh(
  avatarColorHex: string,
  equippedHat: string | null,
  equippedJersey?: string | null,
  modelStyle: 'moto_street' | 'moto_sport' = 'moto_street',
  overrideBodyPrimary?: string,
  overrideBodySecondary?: string,
  equippedBack?: string | null,
  equippedAura?: string | null
): KartRig {
  const root = new THREE.Group();
  const isSport = modelStyle === 'moto_sport';

  // Rear-axle wheelie pivot at (0, 0.42, 0.96): pitching rotation.x > 0 lifts the front wheel around the rear axle!
  const wheeliePivot = new THREE.Group();
  wheeliePivot.position.set(0, 0.42, 0.96);
  root.add(wheeliePivot);

  // Chassis group sits inside wheeliePivot, offset back to local vehicle origin
  const chassisGroup = new THREE.Group();
  chassisGroup.position.set(0, -0.42, -0.96);
  wheeliePivot.add(chassisGroup);

  const clubCfg = getJerseyConfig(equippedJersey);
  const bodyPrimaryHex =
    overrideBodyPrimary || (isSport ? '#0284c7' : clubCfg ? clubCfg.primary : '#dc2626');
  const bodySecondaryHex =
    overrideBodySecondary || (isSport ? '#00f5d4' : '#0f172a');

  const fairingMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(bodyPrimaryHex),
    roughness: 0.22,
    metalness: 0.55,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(bodySecondaryHex),
    emissive: isSport ? new THREE.Color(bodySecondaryHex) : new THREE.Color(0x000000),
    emissiveIntensity: isSport ? 0.45 : 0,
    roughness: 0.28,
    metalness: 0.5,
  });
  const frameDarkMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.45,
    metalness: 0.72,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.16,
    metalness: 0.92,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x111827,
    roughness: 0.82,
    metalness: 0.08,
  });
  const seatMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.72,
  });
  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xfef9c3,
    emissive: 0xfef08a,
    emissiveIntensity: 2.0,
    roughness: 0.1,
  });
  const taillightMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0xdc2626,
    emissiveIntensity: 1.8,
    roughness: 0.15,
  });

  // 1. Rear & Front Wheels (radius = 0.42)
  const wheels: THREE.Group[] = [];
  const makeMotoWheel = (width: number): THREE.Group => {
    const wGroup = new THREE.Group();
    const tire = new THREE.Mesh(new THREE.TorusGeometry(0.32, width * 0.5, 12, 24), tireMat);
    tire.rotation.y = Math.PI / 2;
    tire.castShadow = true;

    const rim = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.24, width * 0.75, 16),
      chromeMat
    );
    rim.rotation.z = Math.PI / 2;

    const spokeA = new THREE.Mesh(new THREE.BoxGeometry(width * 0.8, 0.06, 0.44), accentMat);
    const spokeB = new THREE.Mesh(new THREE.BoxGeometry(width * 0.8, 0.44, 0.06), accentMat);
    wGroup.add(tire, rim, spokeA, spokeB);
    wheels.push(wGroup);
    return wGroup;
  };

  // Rear wheel sits right at the wheelie pivot (0, 0.42, 0.96)
  const rearWheel = makeMotoWheel(0.28);
  rearWheel.position.set(0, 0.42, 0.96);
  chassisGroup.add(rearWheel);

  // Front fork & steering assembly
  const frontLeftSteerPivot = new THREE.Group();
  frontLeftSteerPivot.position.set(0, 0.88, -0.78);
  const frontRightSteerPivot = new THREE.Group(); // dummy partner for KartRig compatibility

  const steeringWheel = new THREE.Group();
  frontLeftSteerPivot.add(steeringWheel);

  // Twin telescopic chrome fork tubes
  for (const side of [-0.14, 0.14]) {
    const forkTube = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04, 0.036, 0.96, 10),
      chromeMat
    );
    forkTube.position.set(side, -0.14, -0.14);
    forkTube.rotation.x = 0.32;
    steeringWheel.add(forkTube);
  }

  // Front wheel attached to fork bottom
  const frontWheel = makeMotoWheel(0.22);
  frontWheel.position.set(0, -0.46, -0.26);
  steeringWheel.add(frontWheel);

  // Front fender
  const frontFender = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.08, 0.54), fairingMat);
  frontFender.position.set(0, -0.05, -0.24);
  frontFender.rotation.x = 0.18;
  steeringWheel.add(frontFender);

  // Handlebars + Rubber Grips + Headlight Cowl
  const handlebar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.032, 0.032, 0.94, 10),
    chromeMat
  );
  handlebar.rotation.z = Math.PI / 2;
  handlebar.position.set(0, 0.34, 0.04);
  steeringWheel.add(handlebar);

  for (const side of [-0.42, 0.42]) {
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.22, 10), frameDarkMat);
    grip.rotation.z = Math.PI / 2;
    grip.position.set(side, 0.34, 0.04);
    steeringWheel.add(grip);
  }

  const headlightCowl = new THREE.Mesh(
    new THREE.BoxGeometry(isSport ? 0.44 : 0.32, isSport ? 0.38 : 0.28, 0.34),
    fairingMat
  );
  headlightCowl.position.set(0, 0.2, -0.14);
  headlightCowl.rotation.x = -0.22;
  steeringWheel.add(headlightCowl);

  const headlight = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.08, 14), headlightMat);
  headlight.rotation.x = Math.PI / 2;
  headlight.position.set(0, 0.2, -0.32);
  steeringWheel.add(headlight);

  if (isSport) {
    const windscreen = new THREE.Mesh(
      new THREE.BoxGeometry(0.36, 0.26, 0.05),
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.6,
        roughness: 0.1,
      })
    );
    windscreen.position.set(0, 0.42, -0.16);
    windscreen.rotation.x = -0.58;
    steeringWheel.add(windscreen);
  }

  chassisGroup.add(frontLeftSteerPivot);

  // 2. Main Motorcycle Frame, Engine Block, Sculpted Fuel Tank, Seat & Tail
  const engineBlock = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.46, 0.72), frameDarkMat);
  engineBlock.position.set(0, 0.56, 0.02);
  engineBlock.castShadow = true;
  chassisGroup.add(engineBlock);

  // Engine cooling fins / side metallic plates
  for (const side of [-0.23, 0.23]) {
    const crankCover = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.08, 12), chromeMat);
    crankCover.rotation.z = Math.PI / 2;
    crankCover.position.set(side, 0.48, 0.08);
    chassisGroup.add(crankCover);
  }

  // Rear swingarm connecting engine to rear axle
  for (const side of [-0.18, 0.18]) {
    const swingarm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.12, 0.92), frameDarkMat);
    swingarm.position.set(side, 0.44, 0.52);
    chassisGroup.add(swingarm);
  }

  // Sculpted Fuel Tank + Side Fairings
  const tank = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.34, 0.76), fairingMat);
  tank.position.set(0, 0.96, -0.22);
  tank.rotation.x = 0.12;
  tank.castShadow = true;
  const tankStripe = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.36, 0.78), accentMat);
  tankStripe.position.set(0, 0.97, -0.22);
  tankStripe.rotation.x = 0.12;
  chassisGroup.add(tank, tankStripe);

  if (isSport) {
    for (const side of [-0.26, 0.26]) {
      const sideFairing = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.46, 0.88), fairingMat);
      sideFairing.position.set(side, 0.72, -0.28);
      const neonTrim = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.09, 0.82), accentMat);
      neonTrim.position.set(side, 0.8, -0.28);
      chassisGroup.add(sideFairing, neonTrim);
    }
  }

  // Seat & Raised Tail Cowl + Red Taillight
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.16, 0.72), seatMat);
  seat.position.set(0, 0.9, 0.42);
  const tailCowl = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.2, 0.56), fairingMat);
  tailCowl.position.set(0, 0.98, 0.98);
  tailCowl.rotation.x = 0.16;
  const taillight = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.1, 0.08), taillightMat);
  taillight.position.set(0, 1.0, 1.28);
  chassisGroup.add(seat, tailCowl, taillight);

  // Chromed Side Exhaust Pipe + Subtle Exhaust Flame Cone (visible on wheelie/high speed)
  const exhaustPipe = new THREE.Mesh(
    new THREE.CylinderGeometry(0.065, 0.085, 0.95, 12),
    chromeMat
  );
  exhaustPipe.rotation.x = Math.PI / 2 - 0.16;
  exhaustPipe.position.set(0.28, 0.58, 0.84);
  chassisGroup.add(exhaustPipe);

  const nitroFlames: THREE.Mesh[] = [];
  const exhaustFlame = new THREE.Mesh(
    new THREE.ConeGeometry(0.1, 0.55, 10),
    new THREE.MeshStandardMaterial({
      color: 0xff6b00,
      emissive: 0xff5400,
      emissiveIntensity: 2.2,
      roughness: 0.1,
    })
  );
  exhaustFlame.rotation.x = Math.PI / 2 - 0.16;
  exhaustFlame.position.set(0.28, 0.64, 1.46);
  exhaustFlame.visible = false;
  chassisGroup.add(exhaustFlame);
  nitroFlames.push(exhaustFlame);

  // 3. Seated Rider Avatar (properly astride seat, hands reaching forward to handlebars)
  const driverRig = createAvatarRig(
    avatarColorHex,
    equippedHat,
    equippedJersey,
    equippedBack,
    equippedAura
  );
  driverRig.root.rotation.y = Math.PI;
  driverRig.root.position.set(0, 0.34, 0.36);
  driverRig.bodyGroup.rotation.x = isSport ? 0.28 : 0.18;
  driverRig.leftLegPivot.rotation.x = -0.92;
  driverRig.rightLegPivot.rotation.x = -0.92;
  driverRig.leftLegPivot.rotation.z = -0.22;
  driverRig.rightLegPivot.rotation.z = 0.22;
  driverRig.leftArmPivot.rotation.x = -1.18;
  driverRig.rightArmPivot.rotation.x = -1.18;
  driverRig.leftArmPivot.rotation.z = 0.14;
  driverRig.rightArmPivot.rotation.z = -0.14;
  chassisGroup.add(driverRig.root);

  return {
    root,
    chassisGroup,
    wheeliePivot,
    frontLeftSteerPivot,
    frontRightSteerPivot,
    wheels,
    steeringWheel,
    nitroFlames,
    driverRig,
    isMoto: true,
  };
}

export function createKartRig(
  avatarColorHex: string,
  equippedHat: string | null,
  equippedJersey?: string | null,
  modelStyle: VehicleModelStyle = 'sport_kart',
  overrideBodyPrimary?: string,
  overrideBodySecondary?: string,
  equippedBack?: string | null,
  equippedAura?: string | null
): KartRig {
  if (modelStyle === 'moto_street' || modelStyle === 'moto_sport') {
    return buildMotorcycleMesh(
      avatarColorHex,
      equippedHat,
      equippedJersey,
      modelStyle,
      overrideBodyPrimary,
      overrideBodySecondary,
      equippedBack,
      equippedAura
    );
  }
  const root = new THREE.Group();
  const wheeliePivot = new THREE.Group();
  root.add(wheeliePivot);
  const chassisGroup = new THREE.Group();
  wheeliePivot.add(chassisGroup);

  const clubCfg = getJerseyConfig(equippedJersey);
  const bodyPrimaryHex =
    overrideBodyPrimary || (clubCfg ? clubCfg.primary : avatarColorHex);
  const bodySecondaryHex =
    overrideBodySecondary || (clubCfg ? clubCfg.secondary : '#f8fafc');

  const bodyMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(bodyPrimaryHex),
    roughness: 0.28,
    metalness: 0.45,
  });

  const stripeMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#ffffff'),
    roughness: 0.25,
    metalness: 0.2,
  });

  const accentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(bodySecondaryHex),
    roughness: 0.35,
    metalness: 0.5,
  });

  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.4,
    metalness: 0.75,
  });

  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.18,
    metalness: 0.9,
  });

  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.78,
    metalness: 0.1,
  });

  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xfacc15,
    emissiveIntensity: 1.5,
    roughness: 0.1,
  });

  // 1. Main Blocky Chassis (facing -Z forward)
  const floorPan = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.28, 3.2), darkMetalMat);
  floorPan.position.set(0, 0.42, 0);
  floorPan.castShadow = true;
  chassisGroup.add(floorPan);

  // Front Hood / Nose Cone (customized by modelStyle)
  const isJeep = modelStyle === 'urban_jeep';
  const isBuggy = modelStyle === 'beach_buggy';

  const frontNose = new THREE.Mesh(
    new THREE.BoxGeometry(isJeep ? 1.65 : 1.45, isJeep ? 0.58 : 0.36, 1.15),
    bodyMat
  );
  frontNose.position.set(0, isJeep ? 0.74 : 0.64, -1.05);
  frontNose.rotation.x = isJeep ? 0.02 : 0.12;
  frontNose.castShadow = true;
  chassisGroup.add(frontNose);

  // White Center Racing Stripe along the hood
  const hoodStripe = new THREE.Mesh(
    new THREE.BoxGeometry(0.36, isJeep ? 0.6 : 0.38, 1.18),
    stripeMat
  );
  hoodStripe.position.set(0, isJeep ? 0.75 : 0.65, -1.05);
  hoodStripe.rotation.x = isJeep ? 0.02 : 0.12;
  chassisGroup.add(hoodStripe);

  // Side Bumpers / Side Pods
  for (const side of [-1, 1]) {
    const pod = new THREE.Mesh(
      new THREE.BoxGeometry(0.34, isJeep ? 0.54 : 0.38, 1.95),
      bodyMat
    );
    pod.position.set(side * 0.88, isJeep ? 0.62 : 0.54, 0.05);
    pod.castShadow = true;

    const sideStripe = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.1, 1.85), stripeMat);
    sideStripe.position.set(side * 0.88, isJeep ? 0.68 : 0.58, 0.05);

    chassisGroup.add(pod, sideStripe);
  }

  // Variant extras:
  if (isBuggy) {
    // Roll cage bars for Beach Buggy
    const cageGroup = new THREE.Group();
    for (const side of [-0.72, 0.72]) {
      const frontPillar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.05, 0.05, 1.25, 8),
        accentMat
      );
      frontPillar.position.set(side, 1.25, -0.35);
      frontPillar.rotation.x = 0.25;
      const rearPillar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.05, 0.05, 1.25, 8),
        accentMat
      );
      rearPillar.position.set(side, 1.25, 0.85);
      rearPillar.rotation.x = -0.2;
      cageGroup.add(frontPillar, rearPillar);
    }
    const roofCanopy = new THREE.Mesh(
      new THREE.BoxGeometry(1.52, 0.08, 1.25),
      accentMat
    );
    roofCanopy.position.set(0, 1.84, 0.25);
    cageGroup.add(roofCanopy);
    chassisGroup.add(cageGroup);
  } else if (isJeep) {
    // Windshield frame + spare tire on back for Mini-Jeep Urbano
    const windshieldFrame = new THREE.Mesh(
      new THREE.BoxGeometry(1.58, 0.65, 0.1),
      darkMetalMat
    );
    windshieldFrame.position.set(0, 1.28, -0.45);
    const glass = new THREE.Mesh(
      new THREE.BoxGeometry(1.4, 0.48, 0.12),
      new THREE.MeshStandardMaterial({
        color: 0xbae6fd,
        transparent: true,
        opacity: 0.55,
        roughness: 0.1,
      })
    );
    glass.position.set(0, 1.28, -0.45);
    const spareTire = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.42, 0.3, 16),
      tireMat
    );
    spareTire.rotation.x = Math.PI / 2;
    spareTire.position.set(0, 1.05, 1.62);
    chassisGroup.add(windshieldFrame, glass, spareTire);
  }

  // Front Bumper + Glowing Headlights
  const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.22, 0.28), accentMat);
  frontBumper.position.set(0, 0.42, -1.68);
  chassisGroup.add(frontBumper);

  for (const side of [-1, 1]) {
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.12, 14), headlightMat);
    lamp.rotation.x = Math.PI / 2;
    lamp.position.set(side * 0.52, 0.68, -1.62);
    chassisGroup.add(lamp);
  }

  // Driver Bucket Seat
  const seatBase = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.18, 0.9), darkMetalMat);
  seatBase.position.set(0, 0.6, 0.3);
  const seatBack = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.85, 0.2), darkMetalMat);
  seatBack.position.set(0, 1.0, 0.72);
  seatBack.rotation.x = -0.15;
  chassisGroup.add(seatBase, seatBack);

  // Steering Column + Steering Wheel
  const column = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.75, 10), darkMetalMat);
  column.position.set(0, 0.92, -0.46);
  column.rotation.x = -0.65;
  chassisGroup.add(column);

  const steeringWheel = new THREE.Group();
  steeringWheel.position.set(0, 1.15, -0.24);
  steeringWheel.rotation.x = -0.65;
  const wheelRim = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.038, 10, 20), darkMetalMat);
  const wheelHub = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.05, 12), accentMat);
  wheelHub.rotation.x = Math.PI / 2;
  steeringWheel.add(wheelRim, wheelHub);
  chassisGroup.add(steeringWheel);

  // Rear Engine Deck & Aerofólio (Rear Wing Spoiler)
  const engineBlock = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.45, 0.75), darkMetalMat);
  engineBlock.position.set(0, 0.72, 1.18);
  chassisGroup.add(engineBlock);

  if (!isJeep) {
    for (const side of [-1, 1]) {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.58, 0.24), darkMetalMat);
      strut.position.set(side * 0.55, 1.15, 1.42);
      strut.rotation.x = -0.2;
      chassisGroup.add(strut);
    }

    const wingBlade = new THREE.Mesh(
      new THREE.BoxGeometry(modelStyle === 'turbo_kart' ? 2.05 : 1.85, 0.1, 0.48),
      bodyMat
    );
    wingBlade.position.set(0, 1.44, 1.48);
    wingBlade.rotation.x = 0.18;
    const wingStripe = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.11, 0.49), stripeMat);
    wingStripe.position.set(0, 1.44, 1.48);
    wingStripe.rotation.x = 0.18;
    chassisGroup.add(wingBlade, wingStripe);
  }

  // Twin Rear Exhaust Pipes + Nitro Flames (blue/orange)
  const nitroFlames: THREE.Mesh[] = [];
  const nitroBlueMat = new THREE.MeshStandardMaterial({
    color: 0x00f5d4,
    emissive: 0x00f5d4,
    emissiveIntensity: 2.0,
    roughness: 0.1,
  });
  const nitroOrangeMat = new THREE.MeshStandardMaterial({
    color: 0xff5400,
    emissive: 0xff5400,
    emissiveIntensity: 1.9,
    roughness: 0.1,
  });

  for (const side of [-1, 1]) {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.55, 14), chromeMat);
    pipe.rotation.x = Math.PI / 2 + 0.18;
    pipe.position.set(side * 0.36, 0.68, 1.66);
    chassisGroup.add(pipe);

    const flameOuter = new THREE.Mesh(
      new THREE.ConeGeometry(0.16, 0.85, 12),
      side === -1 ? nitroBlueMat : nitroOrangeMat
    );
    flameOuter.rotation.x = Math.PI / 2;
    flameOuter.position.set(side * 0.36, 0.72, 2.15);
    flameOuter.visible = false;
    chassisGroup.add(flameOuter);
    nitroFlames.push(flameOuter);
  }

  // 2. Build 4 Cylindrical Wheels with Metallic Hubcaps
  const wheels: THREE.Group[] = [];
  const wheelRadius = isJeep || isBuggy ? 0.46 : 0.42;
  const makeWheel = (): THREE.Group => {
    const wGroup = new THREE.Group();
    const tire = new THREE.Mesh(
      new THREE.CylinderGeometry(wheelRadius, wheelRadius, 0.38, 20),
      tireMat
    );
    tire.rotation.z = Math.PI / 2;
    tire.castShadow = true;

    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.4, 14), chromeMat);
    rim.rotation.z = Math.PI / 2;

    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.08, 0.38), bodyMat);
    wGroup.add(tire, rim, spoke);
    wheels.push(wGroup);
    return wGroup;
  };

  const frontLeftSteerPivot = new THREE.Group();
  frontLeftSteerPivot.position.set(-1.02, wheelRadius, -1.08);
  frontLeftSteerPivot.add(makeWheel());

  const frontRightSteerPivot = new THREE.Group();
  frontRightSteerPivot.position.set(1.02, wheelRadius, -1.08);
  frontRightSteerPivot.add(makeWheel());

  const rearLeftWheel = makeWheel();
  rearLeftWheel.position.set(-1.05, wheelRadius, 1.08);

  const rearRightWheel = makeWheel();
  rearRightWheel.position.set(1.05, wheelRadius, 1.08);

  root.add(frontLeftSteerPivot, frontRightSteerPivot, rearLeftWheel, rearRightWheel);

  // 3. Seated Student Avatar at the Wheel (wearing their Jersey, Hat, Back & Animated Aura)
  const driverRig = createAvatarRig(
    avatarColorHex,
    equippedHat,
    equippedJersey,
    equippedBack,
    equippedAura
  );
  // Rotate avatar to face -Z (forward along the track) and position seated in the bucket seat
  driverRig.root.rotation.y = Math.PI;
  driverRig.root.position.set(0, 0.05, 0.26);
  // Seated pose: legs bent forward, arms reaching for steering wheel
  driverRig.leftLegPivot.rotation.x = -1.35;
  driverRig.rightLegPivot.rotation.x = -1.35;
  driverRig.leftArmPivot.rotation.x = -1.15;
  driverRig.rightArmPivot.rotation.x = -1.15;
  driverRig.leftArmPivot.rotation.z = 0.15;
  driverRig.rightArmPivot.rotation.z = -0.15;

  chassisGroup.add(driverRig.root);

  return {
    root,
    chassisGroup,
    wheeliePivot,
    frontLeftSteerPivot,
    frontRightSteerPivot,
    wheels,
    steeringWheel,
    nitroFlames,
    driverRig,
    isMoto: false,
  };
}

export function animateKartRig(
  kart: KartRig,
  forwardSpeed: number,
  steerInput: number, // -1 left to +1 right
  isNitroActive: boolean,
  spinAngle: number,
  elapsed: number,
  delta: number,
  wheeliePitchRad = 0,
  leanRollRad = 0
): void {
  // 1. Spin all wheels proportional to forward speed
  const wheelSpinDelta = -forwardSpeed * delta * (kart.isMoto ? 2.6 : 2.2);
  for (const w of kart.wheels) {
    w.rotation.x += wheelSpinDelta;
  }

  // 2. Steer front wheels/fork and steering wheel + subtle driver head look
  const targetSteerAngle = -steerInput * (kart.isMoto ? 0.36 : 0.42);
  kart.frontLeftSteerPivot.rotation.y = THREE.MathUtils.damp(
    kart.frontLeftSteerPivot.rotation.y,
    targetSteerAngle,
    14,
    delta
  );
  kart.frontRightSteerPivot.rotation.y = THREE.MathUtils.damp(
    kart.frontRightSteerPivot.rotation.y,
    targetSteerAngle,
    14,
    delta
  );
  if (!kart.isMoto) {
    kart.steeringWheel.rotation.z = targetSteerAngle * 1.6;
  }
  kart.driverRig.headPivot.rotation.y = targetSteerAngle * 0.55;

  // 3. Wheelie Pitch ("Dar Grau" around rear axle) + Lean Roll on Turns + Engine Vibration
  if (kart.isMoto) {
    const vibration =
      Math.abs(forwardSpeed) > 0.3 || wheeliePitchRad > 0.05
        ? Math.sin(elapsed * 42) * (0.012 + wheeliePitchRad * 0.02)
        : 0;
    kart.wheeliePivot.rotation.x = THREE.MathUtils.damp(
      kart.wheeliePivot.rotation.x,
      wheeliePitchRad + vibration,
      10,
      delta
    );
    kart.wheeliePivot.rotation.z = THREE.MathUtils.damp(
      kart.wheeliePivot.rotation.z,
      leanRollRad,
      10,
      delta
    );
    kart.chassisGroup.rotation.y = spinAngle;
    // Rider shifts weight slightly back during a wheelie
    kart.driverRig.bodyGroup.rotation.x = THREE.MathUtils.damp(
      kart.driverRig.bodyGroup.rotation.x,
      0.22 - wheeliePitchRad * 0.38,
      10,
      delta
    );
  } else {
    kart.chassisGroup.rotation.z = THREE.MathUtils.damp(
      kart.chassisGroup.rotation.z,
      steerInput * 0.08,
      12,
      delta
    );
    kart.chassisGroup.rotation.y = spinAngle;
    kart.chassisGroup.position.y =
      Math.abs(forwardSpeed) > 0.3 ? Math.sin(elapsed * 28) * 0.015 : 0;
  }

  // 4. Exhaust Nitro / Wheelie Flames
  kart.nitroFlames.forEach((flame, idx) => {
    flame.visible = isNitroActive;
    if (isNitroActive) {
      const pulse = 0.85 + Math.sin(elapsed * 36 + idx * 1.5) * 0.3;
      flame.scale.set(1, pulse, 1);
    }
  });

  // 5. Update driver's 3D Aura (electricity, fire, star orbit, shadow, rainbow, etc.)
  if (kart.driverRig.root.visible) {
    animateEquippedAuras(kart.driverRig.root, elapsed);
  }
}
