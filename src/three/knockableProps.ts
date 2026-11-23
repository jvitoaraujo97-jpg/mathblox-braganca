import * as THREE from 'three';

export interface KnockablePropEntry {
  object: THREE.Object3D;
  homeX: number;
  homeY: number;
  homeZ: number;
  homeRotY: number;
  radius: number;
  baseHeightOffset: number;
  vx: number;
  vy: number;
  vz: number;
  rotVx: number;
  rotVy: number;
  rotVz: number;
  displaced: boolean;
  settledAt: number;
  returning: boolean;
  lastHitAt: number;
}

export interface KnockableUpdateResult {
  bumped: boolean;
  hitIntensity: number;
}

const GRAVITY = -26;
const RESET_IDLE_SECONDS = 18.0;

/**
 * Modular lightweight physics system for small urban props (traffic cones,
 * slalom barriers, plastic stools/tables, trash bins, small crates).
 * Vehicles & sprinting avatars launch props smoothly with bounce & tumble
 * instead of getting stuck, and props automatically return home after 18s.
 */
export class KnockablePropSystem {
  private props: KnockablePropEntry[] = [];

  public register(
    object: THREE.Object3D,
    homeX: number,
    homeY: number,
    homeZ: number,
    homeRotY = 0,
    radius = 0.65,
    baseHeightOffset = 0
  ): void {
    object.position.set(homeX, homeY, homeZ);
    object.rotation.set(0, homeRotY, 0);
    this.props.push({
      object,
      homeX,
      homeY,
      homeZ,
      homeRotY,
      radius,
      baseHeightOffset,
      vx: 0,
      vy: 0,
      vz: 0,
      rotVx: 0,
      rotVy: 0,
      rotVz: 0,
      displaced: false,
      settledAt: 0,
      returning: false,
      lastHitAt: -10,
    });
  }

  public update(
    dt: number,
    elapsed: number,
    moverX: number,
    moverY: number,
    moverZ: number,
    moverVx: number,
    moverVz: number,
    moverRadius: number,
    isVehicle: boolean,
    getGroundHeightAt?: (x: number, z: number) => number
  ): KnockableUpdateResult {
    const moverSpeed = Math.hypot(moverVx, moverVz);
    let bumped = false;
    let maxIntensity = 0;

    for (let i = 0; i < this.props.length; i++) {
      const p = this.props[i];
      const obj = p.object;

      // 1. Check collision with player or vehicle
      if (moverSpeed > 0.7 && elapsed - p.lastHitAt > 0.22) {
        const dx = obj.position.x - moverX;
        const dz = obj.position.z - moverZ;
        const dy = Math.abs(obj.position.y - moverY);
        const hitDist = p.radius + moverRadius;

        if (dy < 2.2 && dx * dx + dz * dz < hitDist * hitDist) {
          const dist = Math.max(0.05, Math.hypot(dx, dz));
          const nx = dx / dist;
          const nz = dz / dist;

          // Combine forward vehicle/player velocity with slight outward radial deflection
          const fwdScale = isVehicle ? 1.15 : 0.85;
          const kickBase = isVehicle ? Math.max(6.5, moverSpeed * 1.1) : Math.max(4.5, moverSpeed * 0.9);
          const sideJitter = (Math.random() - 0.5) * 3.2;

          p.vx = moverVx * fwdScale + nx * kickBase * 0.62 - nz * sideJitter;
          p.vz = moverVz * fwdScale + nz * kickBase * 0.62 + nx * sideJitter;
          p.vy = Math.min(9.5, (isVehicle ? 4.4 : 3.1) + moverSpeed * 0.22);

          // Spin & tumble torque
          const spinScale = isVehicle ? 8.5 : 5.5;
          p.rotVx = (Math.random() - 0.5) * spinScale + nz * 4.5;
          p.rotVy = (Math.random() - 0.5) * spinScale * 1.2;
          p.rotVz = (Math.random() - 0.5) * spinScale - nx * 4.5;

          // Push slightly outside overlap immediately so it never ghosts through the hood
          obj.position.x = moverX + nx * (hitDist + 0.14);
          obj.position.z = moverZ + nz * (hitDist + 0.14);

          p.displaced = true;
          p.returning = false;
          p.settledAt = 0;
          p.lastHitAt = elapsed;

          bumped = true;
          const intensity = Math.min(1.2, 0.5 + moverSpeed / 18);
          if (intensity > maxIntensity) maxIntensity = intensity;
        }
      }

      if (!p.displaced) continue;

      // 2. Smooth reset back to home position after 18s idle
      if (p.returning) {
        const lerpRate = Math.min(1, dt * 4.5);
        obj.position.x = THREE.MathUtils.lerp(obj.position.x, p.homeX, lerpRate);
        obj.position.y = THREE.MathUtils.lerp(obj.position.y, p.homeY, lerpRate);
        obj.position.z = THREE.MathUtils.lerp(obj.position.z, p.homeZ, lerpRate);
        obj.rotation.x = THREE.MathUtils.lerp(obj.rotation.x, 0, lerpRate);
        obj.rotation.z = THREE.MathUtils.lerp(obj.rotation.z, 0, lerpRate);

        let rDiff = p.homeRotY - obj.rotation.y;
        while (rDiff > Math.PI) rDiff -= Math.PI * 2;
        while (rDiff < -Math.PI) rDiff += Math.PI * 2;
        obj.rotation.y += rDiff * lerpRate;

        const homeDistSq =
          (obj.position.x - p.homeX) ** 2 +
          (obj.position.y - p.homeY) ** 2 +
          (obj.position.z - p.homeZ) ** 2;
        if (
          homeDistSq < 0.002 &&
          Math.abs(obj.rotation.x) < 0.02 &&
          Math.abs(obj.rotation.z) < 0.02
        ) {
          obj.position.set(p.homeX, p.homeY, p.homeZ);
          obj.rotation.set(0, p.homeRotY, 0);
          p.displaced = false;
          p.returning = false;
          p.settledAt = 0;
        }
        continue;
      }

      // 3. Ballistic flight, gravity, ground bounce & rolling friction
      p.vy += GRAVITY * dt;
      obj.position.x += p.vx * dt;
      obj.position.y += p.vy * dt;
      obj.position.z += p.vz * dt;

      obj.rotation.x += p.rotVx * dt;
      obj.rotation.y += p.rotVy * dt;
      obj.rotation.z += p.rotVz * dt;

      const groundY = (getGroundHeightAt ? getGroundHeightAt(obj.position.x, obj.position.z) : 0) + p.baseHeightOffset;
      if (obj.position.y <= groundY) {
        obj.position.y = groundY;
        if (Math.abs(p.vy) > 1.4) {
          p.vy = -p.vy * 0.36;
          p.vx *= 0.78;
          p.vz *= 0.78;
          p.rotVx *= 0.72;
          p.rotVy *= 0.72;
          p.rotVz *= 0.72;
        } else {
          p.vy = 0;
          const groundDrag = Math.exp(-5.5 * dt);
          p.vx *= groundDrag;
          p.vz *= groundDrag;
          p.rotVx *= groundDrag;
          p.rotVy *= groundDrag;
          p.rotVz *= groundDrag;
        }
      }

      // 4. Detect when settled & start 18-second auto-reset countdown
      const totalVel = Math.hypot(p.vx, p.vy, p.vz) + Math.hypot(p.rotVx, p.rotVy, p.rotVz);
      if (totalVel < 0.14 && obj.position.y <= groundY + 0.05) {
        p.vx = 0;
        p.vy = 0;
        p.vz = 0;
        p.rotVx = 0;
        p.rotVy = 0;
        p.rotVz = 0;
        if (p.settledAt === 0) {
          p.settledAt = elapsed;
        } else if (elapsed - p.settledAt >= RESET_IDLE_SECONDS) {
          p.returning = true;
        }
      } else {
        p.settledAt = 0;
      }
    }

    return { bumped, hitIntensity: maxIntensity };
  }

  public clear(): void {
    this.props.length = 0;
  }
}
