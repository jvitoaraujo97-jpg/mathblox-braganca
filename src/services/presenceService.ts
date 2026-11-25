import { RealtimeChannel } from '@supabase/supabase-js';
import {
  AvatarEmote,
  GradeLevel,
  MovementStyle,
  OnlinePlayerPresence,
  StudentProfile,
} from '../types/game';
import { getSupabaseClient } from './storageService';

const CHANNEL_NAME = 'mathblox_social_plaza_v5';
const SHARED_STORAGE_KEY = 'mathblox_plaza_presence_v5';
const STALE_TIMEOUT_MS = 10000; // Auto-remove peers silent for > 10s
const BROADCAST_MIN_INTERVAL_MS = 200; // Optimized 5 Hz rate (every 200ms) for large classrooms
const HEARTBEAT_INTERVAL_MS = 4000; // Keep idle players alive within 10s window

/**
 * Full Presence & 'avatar_appearance' cosmetic payload (all 4 slots + color + title + auraLevel)
 */
export interface PresenceProfileMeta {
  id: string;
  name: string;
  grade: GradeLevel;
  school: string;
  avatarColor: string;
  equippedJersey: string | null;
  equippedHat: string | null;
  equippedBack: string | null;
  equippedAura: string | null;
  equippedTitle: string | null;
  auraLevel: number;
  auraPower: number;
}

/**
 * Optimized 5 Hz Broadcast kinematic payload ('player_state')
 */
interface PlayerStateBroadcast {
  id: string;
  x: number;
  y: number;
  z: number;
  rotY: number;
  isDriving: boolean;
  isWheelie: boolean;
  isJumping: boolean;
  vehicleType: string | null;
  drivingVehicleId: string | null;
  isFarmingAura: boolean;
  movementStyle: MovementStyle;
  emote: AvatarEmote;
  emoteTimestamp: number;
  chatMessage: string | null;
  chatTimestamp: number;
  auraPower: number;
  auraLevel: number;
  equippedTitle: string | null;
}

export function computeAuraLevel(auraPower?: number): number {
  return Math.max(1, Math.floor((auraPower || 0) / 100) + 1);
}

export function computeAppearanceHash(p: {
  equippedJersey?: string | null;
  equippedHat?: string | null;
  equippedBack?: string | null;
  equippedAura?: string | null;
  avatarColor?: string | null;
}): string {
  return `${p.equippedJersey || ''}|${p.equippedHat || ''}|${p.equippedBack || ''}|${p.equippedAura || ''}|${p.avatarColor || ''}`;
}

type PresenceCallback = (players: OnlinePlayerPresence[]) => void;

let activePresenceManager: PlazaPresenceManager | null = null;

/**
 * Global helper so StudentHub / AvatarShop3D can immediately broadcast cosmetic updates
 * to all connected peers in the Social Plaza.
 */
export function updatePresenceAppearance(updatedStudent: StudentProfile): void {
  if (activePresenceManager) {
    activePresenceManager.updateAppearance(updatedStudent);
    return;
  }
  // Even if PlazaPresenceManager is temporarily unmounted (e.g. inside Wardrobe tab),
  // broadcast the appearance update over cross-tab BroadcastChannel for immediate local sync.
  if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
    try {
      const bc = new BroadcastChannel(CHANNEL_NAME);
      const meta: PresenceProfileMeta = {
        id: updatedStudent.id,
        name: updatedStudent.name,
        grade: updatedStudent.grade,
        school: updatedStudent.school,
        avatarColor: updatedStudent.avatarColor,
        equippedJersey: updatedStudent.equippedJersey ?? null,
        equippedHat: updatedStudent.equippedHat ?? null,
        equippedBack: updatedStudent.equippedBack ?? null,
        equippedAura: updatedStudent.equippedAura ?? null,
        equippedTitle: updatedStudent.equippedTitle ?? null,
        auraLevel: computeAuraLevel(updatedStudent.auraPower),
        auraPower: updatedStudent.auraPower ?? 0,
      };
      bc.postMessage({ type: 'avatar_appearance', meta });
      bc.close();
    } catch {
      // Ignore closed/sandbox channel
    }
  }
}

export class PlazaPresenceManager {
  private localPlayer: OnlinePlayerPresence;
  private onUpdate: PresenceCallback;
  private peers = new Map<string, OnlinePlayerPresence>();
  private bc: BroadcastChannel | null = null;
  private supaChannel: RealtimeChannel | null = null;
  private cleanupTimer: number | null = null;
  private onStorageBound: ((e: StorageEvent) => void) | null = null;

  private lastBroadcastAt = 0;
  private lastSentState: PlayerStateBroadcast | null = null;
  private lastMetaHash = '';
  private isSubscribed = false;

  constructor(initialPlayer: OnlinePlayerPresence, onUpdate: PresenceCallback) {
    this.localPlayer = {
      ...initialPlayer,
      auraLevel: initialPlayer.auraLevel ?? computeAuraLevel(initialPlayer.auraPower),
      updatedAt: Date.now(),
    };
    this.onUpdate = onUpdate;
  }

  private buildProfileMeta(): PresenceProfileMeta {
    const auraPower = this.localPlayer.auraPower ?? 0;
    return {
      id: this.localPlayer.id,
      name: this.localPlayer.name,
      grade: this.localPlayer.grade,
      school: this.localPlayer.school,
      avatarColor: this.localPlayer.avatarColor,
      equippedJersey: this.localPlayer.equippedJersey ?? null,
      equippedHat: this.localPlayer.equippedHat ?? null,
      equippedBack: this.localPlayer.equippedBack ?? null,
      equippedAura: this.localPlayer.equippedAura ?? null,
      equippedTitle: this.localPlayer.equippedTitle ?? null,
      auraLevel: this.localPlayer.auraLevel ?? computeAuraLevel(auraPower),
      auraPower,
    };
  }

  private buildStatePayload(): PlayerStateBroadcast {
    const auraPower = this.localPlayer.auraPower ?? 0;
    return {
      id: this.localPlayer.id,
      x: Number(this.localPlayer.x.toFixed(3)),
      y: Number(this.localPlayer.y.toFixed(3)),
      z: Number(this.localPlayer.z.toFixed(3)),
      rotY: Number(this.localPlayer.rotY.toFixed(3)),
      isDriving: Boolean(this.localPlayer.isDriving || this.localPlayer.drivingVehicleId),
      isWheelie: Boolean(this.localPlayer.isWheelie),
      isJumping: Boolean(this.localPlayer.isJumping || this.localPlayer.y > 0.15),
      vehicleType: this.localPlayer.vehicleType ?? null,
      drivingVehicleId: this.localPlayer.drivingVehicleId ?? null,
      isFarmingAura: Boolean(this.localPlayer.isFarmingAura),
      movementStyle: this.localPlayer.movementStyle || 'classic',
      emote: this.localPlayer.emote ?? null,
      emoteTimestamp: this.localPlayer.emoteTimestamp || 0,
      chatMessage: this.localPlayer.chatMessage ?? null,
      chatTimestamp: this.localPlayer.chatTimestamp || 0,
      auraPower,
      auraLevel: this.localPlayer.auraLevel ?? computeAuraLevel(auraPower),
      equippedTitle: this.localPlayer.equippedTitle ?? null,
    };
  }

  private hasMovementOrStateChanged(next: PlayerStateBroadcast): {
    moved: boolean;
    stateChanged: boolean;
  } {
    const prev = this.lastSentState;
    if (!prev) return { moved: true, stateChanged: true };
    const posDelta = Math.hypot(next.x - prev.x, next.y - prev.y, next.z - prev.z);
    const moved = posDelta > 0.05 || Math.abs(next.rotY - prev.rotY) > 0.05;
    const stateChanged =
      next.isDriving !== prev.isDriving ||
      next.isWheelie !== prev.isWheelie ||
      next.isJumping !== prev.isJumping ||
      next.vehicleType !== prev.vehicleType ||
      next.drivingVehicleId !== prev.drivingVehicleId ||
      next.isFarmingAura !== prev.isFarmingAura ||
      next.movementStyle !== prev.movementStyle ||
      next.emote !== prev.emote ||
      next.chatMessage !== prev.chatMessage ||
      next.chatTimestamp !== prev.chatTimestamp ||
      next.auraPower !== prev.auraPower ||
      next.equippedTitle !== prev.equippedTitle;
    return { moved, stateChanged };
  }

  /**
   * Explicitly updates Presence metadata AND immediately broadcasts 'avatar_appearance'
   * whenever the local student changes any wardrobe item / costume / aura / color.
   */
  public updateAppearance(updatedStudent: StudentProfile): void {
    this.localPlayer = {
      ...this.localPlayer,
      name: updatedStudent.name,
      grade: updatedStudent.grade,
      school: updatedStudent.school,
      avatarColor: updatedStudent.avatarColor,
      equippedJersey: updatedStudent.equippedJersey ?? null,
      equippedHat: updatedStudent.equippedHat ?? null,
      equippedBack: updatedStudent.equippedBack ?? null,
      equippedAura: updatedStudent.equippedAura ?? null,
      equippedTitle: updatedStudent.equippedTitle ?? null,
      auraPower: updatedStudent.auraPower ?? this.localPlayer.auraPower ?? 0,
      auraLevel: computeAuraLevel(updatedStudent.auraPower ?? this.localPlayer.auraPower),
      movementStyle: updatedStudent.movementStyle ?? this.localPlayer.movementStyle ?? 'classic',
      updatedAt: Date.now(),
    };
    const meta = this.buildProfileMeta();
    this.lastMetaHash = JSON.stringify(meta);
    this.sendAppearanceMeta(meta);
    this.writeSharedStorage();
  }

  private sendAppearanceMeta(meta: PresenceProfileMeta): void {
    if (this.bc) {
      try {
        this.bc.postMessage({ type: 'avatar_appearance', meta });
      } catch {
        // Ignore closed channel
      }
    }
    if (this.supaChannel && this.isSubscribed) {
      void this.supaChannel.track(meta).catch(() => {});
      void this.supaChannel
        .send({
          type: 'broadcast',
          event: 'avatar_appearance',
          payload: meta,
        })
        .catch(() => {});
    }
  }

  public start(): void {
    activePresenceManager = this;
    this.readSharedStorage();

    // Instant cross-tab sync for local multi-tab testing
    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      this.bc = new BroadcastChannel(CHANNEL_NAME);
      this.bc.onmessage = (ev) => {
        const msg = ev.data as {
          type: string;
          meta?: PresenceProfileMeta;
          state?: PlayerStateBroadcast;
          player?: OnlinePlayerPresence;
          id?: string;
        };
        if (!msg) return;
        if (
          (msg.type === 'avatar_appearance' || msg.type === 'presence:meta') &&
          msg.meta &&
          msg.meta.id !== this.localPlayer.id
        ) {
          this.mergePeerMeta(msg.meta);
          this.emit();
        } else if (
          msg.type === 'player_state' &&
          msg.state &&
          msg.state.id !== this.localPlayer.id
        ) {
          this.mergePeerState(msg.state);
          this.emit();
        } else if (
          msg.type === 'presence:update' &&
          msg.player &&
          msg.player.id !== this.localPlayer.id
        ) {
          this.peers.set(msg.player.id, { ...msg.player, updatedAt: Date.now() });
          this.emit();
        } else if (msg.type === 'presence:leave' && msg.id) {
          this.peers.delete(msg.id);
          this.emit();
        } else if (msg.type === 'presence:request') {
          this.broadcastFullMetaAndState(true);
        }
      };
      this.bc.postMessage({ type: 'presence:request' });
    }

    if (typeof window !== 'undefined') {
      this.onStorageBound = (e: StorageEvent) => {
        if (e.key === SHARED_STORAGE_KEY) {
          this.readSharedStorage();
          this.emit();
        }
      };
      window.addEventListener('storage', this.onStorageBound);
    }

    // Supabase Realtime: Full Cosmetic Presence + 'avatar_appearance' + 5 Hz 'player_state'
    const supabase = getSupabaseClient();
    if (supabase) {
      this.supaChannel = supabase.channel(CHANNEL_NAME, {
        config: {
          presence: { key: this.localPlayer.id },
          broadcast: { self: false },
        },
      });

      this.supaChannel
        .on('presence', { event: 'sync' }, () => {
          if (!this.supaChannel) return;
          const state = this.supaChannel.presenceState<PresenceProfileMeta>();
          const presentIds = new Set<string>();

          Object.values(state).forEach((presences) => {
            for (const meta of presences) {
              if (meta && meta.id && meta.id !== this.localPlayer.id) {
                presentIds.add(meta.id);
                this.mergePeerMeta(meta);
              }
            }
          });

          // Remove any peer that explicitly left Presence
          for (const [id] of this.peers.entries()) {
            if (!presentIds.has(id) && Date.now() - (this.peers.get(id)?.updatedAt || 0) > 2500) {
              this.peers.delete(id);
            }
          }
          this.emit();
        })
        .on('presence', { event: 'join' }, ({ newPresences }) => {
          // When a new classmate enters the Plaza, proactively share our full appearance & position
          const hasRemoteJoin = Array.isArray(newPresences)
            ? newPresences.some((p) => (p as Partial<PresenceProfileMeta>)?.id !== this.localPlayer.id)
            : false;
          if (hasRemoteJoin) {
            this.broadcastFullMetaAndState(false);
          }
        })
        .on('presence', { event: 'leave' }, ({ key }) => {
          if (key && key !== this.localPlayer.id) {
            this.peers.delete(key);
            this.emit();
          }
        })
        .on('broadcast', { event: 'avatar_appearance' }, ({ payload }) => {
          const meta = payload as PresenceProfileMeta;
          if (meta && meta.id && meta.id !== this.localPlayer.id) {
            this.mergePeerMeta(meta);
            this.emit();
          }
        })
        .on('broadcast', { event: 'player_state' }, ({ payload }) => {
          const st = payload as PlayerStateBroadcast;
          if (st && st.id && st.id !== this.localPlayer.id) {
            this.mergePeerState(st);
            this.emit();
          }
        })
        .subscribe(async (status) => {
          if (status === 'SUBSCRIBED' && this.supaChannel) {
            this.isSubscribed = true;
            const meta = this.buildProfileMeta();
            this.lastMetaHash = JSON.stringify(meta);
            await this.supaChannel.track(meta);
            this.sendAppearanceMeta(meta);
            this.broadcastFullMetaAndState(true);
          }
        });
    }

    this.broadcastFullMetaAndState(true);
    this.emit();

    // Auto-remove stale peers (> 10s without updates)
    if (typeof window !== 'undefined') {
      this.cleanupTimer = window.setInterval(() => {
        const now = Date.now();
        let changed = false;
        for (const [id, p] of this.peers.entries()) {
          if (now - p.updatedAt > STALE_TIMEOUT_MS) {
            this.peers.delete(id);
            changed = true;
          }
        }
        this.writeSharedStorage();
        if (changed) this.emit();
      }, 1500);
    }
  }

  private mergePeerMeta(meta: PresenceProfileMeta): void {
    const existing = this.peers.get(meta.id);
    const now = Date.now();
    const auraPower = meta.auraPower ?? existing?.auraPower ?? 0;
    const auraLevel = meta.auraLevel ?? computeAuraLevel(auraPower);
    if (existing) {
      this.peers.set(meta.id, {
        ...existing,
        name: meta.name || existing.name,
        grade: meta.grade || existing.grade,
        school: meta.school || existing.school,
        avatarColor: meta.avatarColor || existing.avatarColor,
        equippedHat: meta.equippedHat ?? null,
        equippedJersey: meta.equippedJersey ?? null,
        equippedBack: meta.equippedBack ?? null,
        equippedAura: meta.equippedAura ?? null,
        equippedTitle: meta.equippedTitle ?? null,
        auraPower,
        auraLevel,
        updatedAt: now,
      });
    } else {
      this.peers.set(meta.id, {
        id: meta.id,
        name: meta.name || 'Aluno',
        grade: meta.grade || '5º Ano',
        school: meta.school || 'Escola',
        avatarColor: meta.avatarColor || '#3B82F6',
        equippedHat: meta.equippedHat ?? null,
        equippedJersey: meta.equippedJersey ?? null,
        equippedBack: meta.equippedBack ?? null,
        equippedAura: meta.equippedAura ?? null,
        equippedTitle: meta.equippedTitle ?? null,
        auraPower,
        auraLevel,
        movementStyle: 'classic',
        isFarmingAura: false,
        isDriving: false,
        isWheelie: false,
        isJumping: false,
        vehicleType: null,
        drivingVehicleId: null,
        x: 0,
        y: 0,
        z: 9,
        rotY: 0,
        isMoving: false,
        emote: null,
        emoteTimestamp: 0,
        chatMessage: null,
        chatTimestamp: 0,
        updatedAt: now,
      });
    }
  }

  private mergePeerState(st: PlayerStateBroadcast): void {
    const existing = this.peers.get(st.id);
    const now = Date.now();
    if (existing) {
      const moved = Math.hypot(st.x - existing.x, st.z - existing.z) > 0.04;
      this.peers.set(st.id, {
        ...existing,
        x: st.x,
        y: st.y,
        z: st.z,
        rotY: st.rotY,
        isDriving: st.isDriving,
        isWheelie: Boolean(st.isWheelie),
        isJumping: Boolean(st.isJumping),
        vehicleType: st.vehicleType,
        drivingVehicleId: st.drivingVehicleId,
        isFarmingAura: st.isFarmingAura,
        movementStyle: st.movementStyle || 'classic',
        emote: st.emote,
        emoteTimestamp: st.emoteTimestamp || existing.emoteTimestamp,
        chatMessage: st.chatMessage,
        chatTimestamp: st.chatTimestamp || existing.chatTimestamp,
        auraPower: st.auraPower ?? existing.auraPower,
        auraLevel: st.auraLevel ?? existing.auraLevel ?? computeAuraLevel(st.auraPower),
        equippedTitle: st.equippedTitle ?? existing.equippedTitle,
        isMoving: moved,
        updatedAt: now,
      });
    } else {
      this.peers.set(st.id, {
        id: st.id,
        name: 'Colega Online',
        grade: '5º Ano',
        school: 'Bragança-PA',
        avatarColor: '#38bdf8',
        equippedHat: null,
        equippedJersey: null,
        equippedBack: null,
        equippedAura: null,
        equippedTitle: st.equippedTitle ?? null,
        auraPower: st.auraPower ?? 0,
        auraLevel: st.auraLevel ?? computeAuraLevel(st.auraPower),
        movementStyle: st.movementStyle || 'classic',
        isFarmingAura: st.isFarmingAura,
        isDriving: st.isDriving,
        isWheelie: Boolean(st.isWheelie),
        isJumping: Boolean(st.isJumping),
        vehicleType: st.vehicleType,
        drivingVehicleId: st.drivingVehicleId,
        x: st.x,
        y: st.y,
        z: st.z,
        rotY: st.rotY,
        isMoving: false,
        emote: st.emote,
        emoteTimestamp: st.emoteTimestamp || 0,
        chatMessage: st.chatMessage,
        chatTimestamp: st.chatTimestamp || 0,
        updatedAt: now,
      });
    }
  }

  /**
   * Throttles kinematic Broadcast to 5 Hz (200ms) and only sends when movement > 0.05
   * or an explicit state change (jump / wheelie / vehicle / emote / chat) occurs.
   * Any cosmetic/profile change immediately updates Presence + broadcasts 'avatar_appearance'.
   */
  public updateLocal(patch: Partial<OnlinePlayerPresence>, forceImmediate = false): void {
    const now = Date.now();
    this.localPlayer = {
      ...this.localPlayer,
      ...patch,
      auraLevel:
        patch.auraLevel ??
        computeAuraLevel(patch.auraPower ?? this.localPlayer.auraPower),
      updatedAt: now,
    };

    // 1. Update Presence metadata + broadcast 'avatar_appearance' immediately when cosmetics change
    const meta = this.buildProfileMeta();
    const metaHash = JSON.stringify(meta);
    if (metaHash !== this.lastMetaHash) {
      this.lastMetaHash = metaHash;
      this.sendAppearanceMeta(meta);
    }

    // 2. Optimized 5 Hz (200ms) Broadcast for kinematic state ('player_state')
    const nextState = this.buildStatePayload();
    const { moved, stateChanged } = this.hasMovementOrStateChanged(nextState);
    const elapsedSinceLast = now - this.lastBroadcastAt;
    const needsHeartbeat = elapsedSinceLast >= HEARTBEAT_INTERVAL_MS;

    // Allow immediate send on discrete state changes (jump/wheelie/vehicle/emote/chat)
    if (!forceImmediate && !stateChanged && elapsedSinceLast < BROADCAST_MIN_INTERVAL_MS) {
      return;
    }

    if (!forceImmediate && !moved && !stateChanged && !needsHeartbeat) {
      return;
    }

    this.lastBroadcastAt = now;
    this.lastSentState = nextState;
    this.sendStateBroadcast(nextState);
  }

  private broadcastFullMetaAndState(includeStorage: boolean): void {
    const meta = this.buildProfileMeta();
    const state = this.buildStatePayload();
    this.lastBroadcastAt = Date.now();
    this.lastSentState = state;

    if (includeStorage) {
      this.writeSharedStorage();
    }
    this.sendAppearanceMeta(meta);
    this.sendStateBroadcast(state);
  }

  private sendStateBroadcast(state: PlayerStateBroadcast): void {
    if (this.bc) {
      try {
        this.bc.postMessage({ type: 'player_state', state });
      } catch {
        // Ignore closed channel
      }
    }
    if (this.supaChannel && this.isSubscribed) {
      this.supaChannel
        .send({
          type: 'broadcast',
          event: 'player_state',
          payload: state,
        })
        .catch(() => {});
    }
  }

  private readSharedStorage(): void {
    try {
      const raw = localStorage.getItem(SHARED_STORAGE_KEY);
      if (!raw) return;
      const mapObj = JSON.parse(raw) as Record<string, OnlinePlayerPresence>;
      const now = Date.now();
      Object.values(mapObj).forEach((p) => {
        if (p && p.id && p.id !== this.localPlayer.id && now - p.updatedAt < STALE_TIMEOUT_MS) {
          this.peers.set(p.id, p);
        }
      });
    } catch {
      // Ignore parse errors
    }
  }

  private writeSharedStorage(): void {
    try {
      const raw = localStorage.getItem(SHARED_STORAGE_KEY);
      const mapObj: Record<string, OnlinePlayerPresence> = raw ? JSON.parse(raw) : {};
      const now = Date.now();
      mapObj[this.localPlayer.id] = this.localPlayer;
      for (const k of Object.keys(mapObj)) {
        if (now - mapObj[k].updatedAt > STALE_TIMEOUT_MS) {
          delete mapObj[k];
        }
      }
      localStorage.setItem(SHARED_STORAGE_KEY, JSON.stringify(mapObj));
    } catch {
      // Ignore quota errors
    }
  }

  private emit(): void {
    const list: OnlinePlayerPresence[] = [
      this.localPlayer,
      ...Array.from(this.peers.values()),
    ];
    this.onUpdate(list);
  }

  public stop(): void {
    if (activePresenceManager === this) {
      activePresenceManager = null;
    }
    if (this.cleanupTimer !== null) {
      clearInterval(this.cleanupTimer);
      this.cleanupTimer = null;
    }
    if (this.onStorageBound && typeof window !== 'undefined') {
      window.removeEventListener('storage', this.onStorageBound);
    }
    if (this.bc) {
      try {
        this.bc.postMessage({ type: 'presence:leave', id: this.localPlayer.id });
        this.bc.close();
      } catch {
        // Ignore
      }
      this.bc = null;
    }
    try {
      const raw = localStorage.getItem(SHARED_STORAGE_KEY);
      if (raw) {
        const mapObj = JSON.parse(raw) as Record<string, OnlinePlayerPresence>;
        delete mapObj[this.localPlayer.id];
        localStorage.setItem(SHARED_STORAGE_KEY, JSON.stringify(mapObj));
      }
    } catch {
      // Ignore
    }
    if (this.supaChannel) {
      const supabase = getSupabaseClient();
      this.supaChannel.untrack().catch(() => {});
      if (supabase) supabase.removeChannel(this.supaChannel);
      this.supaChannel = null;
    }
  }
}
