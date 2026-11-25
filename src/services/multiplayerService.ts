import { RealtimeChannel } from '@supabase/supabase-js';
import {
  MultiplayerGameType,
  MultiplayerPlayerInfo,
  MultiplayerSessionConfig,
  StudentProfile,
} from '../types/game';
import { isBotPlayer } from './botSimulator';
import { getSupabaseClient } from './storageService';

export interface KartPeerState {
  id: string;
  name: string;
  grade: string;
  avatarColor: string;
  equippedHat: string | null;
  equippedJersey: string | null;
  equippedBack?: string | null;
  equippedAura?: string | null;
  s: number;
  lateral: number;
  y: number;
  speed: number;
  rotY: number;
  finished: boolean;
  finishTime: number | null;
  updatedAt: number;
}

/** Host-authoritative bot snapshot broadcast at 5 Hz */
export interface BotRaceSnapshot {
  id: string;
  name: string;
  grade: string;
  progress: number;
  lateral: number;
  speed: number;
  rotY: number;
  finished: boolean;
  finishTimeMs: number | null;
}

export interface RaceBotsBroadcastPayload {
  hostId: string;
  bots: BotRaceSnapshot[];
  sentAt: number;
}

/** Event sent by any human racer immediately upon crossing the finish line */
export interface RacePlayerFinishedPayload {
  id: string;
  name: string;
  grade: string;
  finishTimeMs: number;
  correctCount: number;
}

export interface OfficialPodiumEntry {
  id: string;
  name: string;
  grade: string;
  isBot: boolean;
  progress: number;
  finished: boolean;
  finishTimeMs: number | null;
  correctCount?: number;
  rank: number;
}

/** Authoritative consolidated podium broadcast by Host so all clients display identical standings */
export interface RaceOfficialPodiumPayload {
  hostId: string;
  finalized: boolean;
  firstFinishElapsedMs: number | null;
  standings: OfficialPodiumEntry[];
}

export interface DuelActionPayload {
  type: 'round_hit' | 'round_wrong' | 'rematch';
  senderId: string;
  senderName: string;
  round: number;
  timestamp: number;
}

export interface LobbyCountdownPayload {
  startAtMs: number;
  seed: number;
  hostId: string;
  players: MultiplayerPlayerInfo[];
}

export function generatePrivateRoomCode(): string {
  return String(1000 + Math.floor(Math.random() * 9000));
}

export function buildRoomChannelName(mode: MultiplayerGameType, roomCode: string): string {
  const cleanCode = roomCode.trim().toUpperCase() || 'PUBLIC';
  return `mathblox_mp_${mode}_${cleanCode}`;
}

/**
 * Deterministic Host resolution:
 * 1. Explicit room creator (`preferredHostId` or player with `isHost === true`) if present among humans.
 * 2. Otherwise the human player with the lowest `id` sorted alphabetically (Public Queue deterministic tie-breaker).
 */
export function resolveMatchHostId(
  players: MultiplayerPlayerInfo[],
  preferredHostId?: string
): string {
  const humans = players.filter((p) => !isBotPlayer(p));
  if (humans.length === 0) return preferredHostId || players[0]?.id || '';
  if (preferredHostId && humans.some((h) => h.id === preferredHostId)) {
    return preferredHostId;
  }
  const explicitCreator = humans.find((h) => h.isHost);
  if (explicitCreator) return explicitCreator.id;
  return [...humans].sort((a, b) => a.id.localeCompare(b.id))[0].id;
}

export function studentToMultiplayerInfo(
  student: StudentProfile,
  ready = false,
  isHost = false
): MultiplayerPlayerInfo {
  return {
    id: student.id,
    name: student.name,
    grade: student.grade,
    worldId: student.worldId,
    school: student.school,
    avatarColor: student.avatarColor,
    equippedHat: student.equippedHat || null,
    equippedJersey: student.equippedJersey || null,
    equippedBack: student.equippedBack || null,
    equippedAura: student.equippedAura || null,
    equippedTitle: student.equippedTitle || null,
    isHost,
    ready,
    joinedAt: Date.now(),
  };
}

/**
 * Real-time Multiplayer Lobby Controller (Supabase Realtime Presence + Broadcast,
 * with BroadcastChannel cross-tab support for same-device multiplayer testing).
 * Supports Manual Host Start + Guest Ready toggle + Synchronized 3-2-1 Countdown!
 */
export class MultiplayerLobbyClient {
  private readonly mode: MultiplayerGameType;
  private readonly roomCode: string;
  private readonly channelName: string;
  private readonly isPublic: boolean;
  private localInfo: MultiplayerPlayerInfo;
  private readonly onPlayersChange: (players: MultiplayerPlayerInfo[]) => void;
  private readonly onStartSignal: (config: MultiplayerSessionConfig) => void;
  private readonly onCountdownSignal?: (payload: LobbyCountdownPayload) => void;

  private playersMap = new Map<string, MultiplayerPlayerInfo>();
  private supaChannel: RealtimeChannel | null = null;
  private bc: BroadcastChannel | null = null;
  private started = false;
  private countdownTimer: number | null = null;
  private maxPlayers: number;

  constructor(params: {
    mode: MultiplayerGameType;
    roomCode: string;
    isPublic: boolean;
    isRoomCreator?: boolean;
    student: StudentProfile;
    onPlayersChange: (players: MultiplayerPlayerInfo[]) => void;
    onStartSignal: (config: MultiplayerSessionConfig) => void;
    onCountdownSignal?: (payload: LobbyCountdownPayload) => void;
  }) {
    this.mode = params.mode;
    this.roomCode = params.roomCode.toUpperCase();
    this.isPublic = params.isPublic;
    this.channelName = buildRoomChannelName(this.mode, this.roomCode);
    const isCreator = Boolean(params.isRoomCreator);
    this.localInfo = studentToMultiplayerInfo(params.student, isCreator, isCreator);
    this.onPlayersChange = params.onPlayersChange;
    this.onStartSignal = params.onStartSignal;
    this.onCountdownSignal = params.onCountdownSignal;
    this.maxPlayers = this.mode === 'duel' ? 2 : 6;
    this.playersMap.set(this.localInfo.id, this.localInfo);
  }

  public connect(): void {
    // 1. Cross-tab BroadcastChannel for instant local/sandbox 2-tab multiplayer
    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      this.bc = new BroadcastChannel(this.channelName);
      this.bc.onmessage = (ev) => {
        const msg = ev.data as {
          type: string;
          player?: MultiplayerPlayerInfo;
          id?: string;
          seed?: number;
          hostId?: string;
          startAtMs?: number;
          players?: MultiplayerPlayerInfo[];
        };
        if (!msg) return;
        if ((msg.type === 'lobby:join' || msg.type === 'lobby:ready') && msg.player) {
          if (this.playersMap.size < this.maxPlayers || this.playersMap.has(msg.player.id)) {
            this.playersMap.set(msg.player.id, msg.player);
            this.emitPlayers();
          }
          if (msg.type === 'lobby:join' && msg.player.id !== this.localInfo.id) {
            this.bc?.postMessage({ type: 'lobby:ack', player: this.localInfo });
          }
        } else if (msg.type === 'lobby:ack' && msg.player) {
          if (this.playersMap.size < this.maxPlayers || this.playersMap.has(msg.player.id)) {
            this.playersMap.set(msg.player.id, msg.player);
            this.emitPlayers();
          }
        } else if (msg.type === 'lobby:leave' && msg.id) {
          this.playersMap.delete(msg.id);
          this.emitPlayers();
        } else if (msg.type === 'lobby:countdown' && msg.startAtMs && msg.seed && msg.players) {
          this.handleIncomingCountdown({
            startAtMs: msg.startAtMs,
            seed: msg.seed,
            hostId: msg.hostId || resolveMatchHostId(msg.players),
            players: msg.players,
          });
        } else if (msg.type === 'lobby:start' && msg.seed) {
          this.handleIncomingStart(msg.seed, msg.players, msg.hostId);
        }
      };
      this.bc.postMessage({ type: 'lobby:join', player: this.localInfo });
    }

    // 2. Supabase Realtime Presence + Broadcast
    const supabase = getSupabaseClient();
    if (supabase) {
      this.supaChannel = supabase.channel(this.channelName, {
        config: {
          presence: { key: this.localInfo.id },
          broadcast: { self: false },
        },
      });

      this.supaChannel
        .on('presence', { event: 'sync' }, () => {
          if (!this.supaChannel) return;
          const state = this.supaChannel.presenceState<MultiplayerPlayerInfo>();
          const nextMap = new Map<string, MultiplayerPlayerInfo>();
          nextMap.set(this.localInfo.id, this.localInfo);

          const allEntries: MultiplayerPlayerInfo[] = [];
          Object.values(state).forEach((list) => {
            for (const p of list) {
              if (p && p.id && p.id !== this.localInfo.id) {
                allEntries.push(p);
              }
            }
          });

          allEntries
            .sort((a, b) => a.joinedAt - b.joinedAt)
            .slice(0, this.maxPlayers - 1)
            .forEach((p) => nextMap.set(p.id, p));

          this.playersMap = nextMap;
          this.emitPlayers();
        })
        .on('broadcast', { event: 'match_countdown' }, ({ payload }) => {
          const p = payload as LobbyCountdownPayload;
          if (p && p.startAtMs && p.seed && p.players) {
            this.handleIncomingCountdown(p);
          }
        })
        .on('broadcast', { event: 'match_start' }, ({ payload }) => {
          const p = payload as { seed: number; hostId?: string; players?: MultiplayerPlayerInfo[] };
          if (p && p.seed) {
            this.handleIncomingStart(p.seed, p.players, p.hostId);
          }
        })
        .subscribe(async (status) => {
          if (status === 'SUBSCRIBED' && this.supaChannel) {
            await this.supaChannel.track(this.localInfo);
          }
        });
    }

    this.emitPlayers();
  }

  public setLocalReady(ready: boolean): void {
    this.localInfo = { ...this.localInfo, ready };
    this.playersMap.set(this.localInfo.id, this.localInfo);
    this.emitPlayers();
    if (this.bc) {
      try {
        this.bc.postMessage({ type: 'lobby:ready', player: this.localInfo });
      } catch {
        // Ignore
      }
    }
    if (this.supaChannel) {
      void this.supaChannel.track(this.localInfo).catch(() => {});
    }
  }

  /**
   * Host triggers a synchronized 3-second countdown ("3, 2, 1, VAI!") across all devices.
   */
  public triggerSynchronizedStart(customPlayers?: MultiplayerPlayerInfo[], countdownMs = 3000): void {
    if (this.started || this.countdownTimer !== null) return;
    const players =
      customPlayers && customPlayers.length > 0
        ? customPlayers.slice(0, this.maxPlayers)
        : this.getSortedPlayers();
    const seed = Date.now();
    const hostId = resolveMatchHostId(players, this.localInfo.id);
    const payload: LobbyCountdownPayload = {
      startAtMs: Date.now() + countdownMs,
      seed,
      hostId,
      players,
    };

    if (this.bc) {
      try {
        this.bc.postMessage({ type: 'lobby:countdown', ...payload });
      } catch {
        // Ignore
      }
    }
    if (this.supaChannel) {
      this.supaChannel
        .send({
          type: 'broadcast',
          event: 'match_countdown',
          payload,
        })
        .catch(() => {});
    }

    this.handleIncomingCountdown(payload);
  }

  private handleIncomingCountdown(payload: LobbyCountdownPayload): void {
    if (this.started || this.countdownTimer !== null) return;
    this.onCountdownSignal?.(payload);
    const remainingMs = Math.max(0, Math.min(3500, payload.startAtMs - Date.now()));
    this.countdownTimer = window.setTimeout(() => {
      this.countdownTimer = null;
      this.handleIncomingStart(payload.seed, payload.players, payload.hostId);
    }, remainingMs);
  }

  public triggerStartMatch(customPlayers?: MultiplayerPlayerInfo[]): void {
    if (this.started) return;
    const players =
      customPlayers && customPlayers.length > 0
        ? customPlayers.slice(0, this.maxPlayers)
        : this.getSortedPlayers();
    const seed = Date.now();
    const hostId = resolveMatchHostId(players, this.localInfo.id);

    if (this.bc) {
      try {
        this.bc.postMessage({ type: 'lobby:start', seed, hostId, players });
      } catch {
        // Ignore
      }
    }
    if (this.supaChannel) {
      this.supaChannel
        .send({
          type: 'broadcast',
          event: 'match_start',
          payload: { seed, hostId, players },
        })
        .catch(() => {});
    }
    this.handleIncomingStart(seed, players, hostId);
  }

  private handleIncomingStart(
    seed: number,
    playersFromPayload?: MultiplayerPlayerInfo[],
    hostIdFromPayload?: string
  ): void {
    if (this.started) return;
    this.started = true;
    const players =
      playersFromPayload && playersFromPayload.length >= 1
        ? playersFromPayload
        : this.getSortedPlayers();
    const hostId = resolveMatchHostId(players, hostIdFromPayload);

    this.onStartSignal({
      mode: this.mode,
      roomCode: this.roomCode,
      channelName: this.channelName,
      isPublic: this.isPublic,
      hostId,
      players,
      seed,
    });
  }

  public getSortedPlayers(): MultiplayerPlayerInfo[] {
    return Array.from(this.playersMap.values())
      .sort((a, b) => a.joinedAt - b.joinedAt)
      .slice(0, this.maxPlayers);
  }

  private emitPlayers(): void {
    this.onPlayersChange(this.getSortedPlayers());
  }

  public disconnect(): void {
    if (this.countdownTimer !== null) {
      window.clearTimeout(this.countdownTimer);
      this.countdownTimer = null;
    }
    if (this.bc) {
      try {
        this.bc.postMessage({ type: 'lobby:leave', id: this.localInfo.id });
        this.bc.close();
      } catch {
        // Ignore
      }
      this.bc = null;
    }
    if (this.supaChannel) {
      const supabase = getSupabaseClient();
      this.supaChannel.untrack().catch(() => {});
      if (supabase) supabase.removeChannel(this.supaChannel);
      this.supaChannel = null;
    }
  }
}

/**
 * Multi-event Realtime Match Channel for Kart Multiplayer & 1v1 Duel.
 * Supports primary event via `send(payload)` AND additional named events
 * (`race_bots_state`, `race_player_finished`, `race_official_podium`) over the same room socket!
 */
export class MultiplayerMatchChannel<TPayload extends object> {
  private readonly channelName: string;
  private readonly eventName: string;
  private readonly onMessage: (payload: TPayload) => void;
  private readonly extraHandlers = new Map<string, (payload: unknown) => void>();
  private supaChannel: RealtimeChannel | null = null;
  private bc: BroadcastChannel | null = null;
  private subscribed = false;

  constructor(
    channelName: string,
    eventName: string,
    onMessage: (payload: TPayload) => void
  ) {
    this.channelName = `${channelName}_live`;
    this.eventName = eventName;
    this.onMessage = onMessage;
  }

  public onEvent<T>(eventName: string, handler: (payload: T) => void): this {
    this.extraHandlers.set(eventName, handler as (payload: unknown) => void);
    return this;
  }

  public connect(): void {
    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      this.bc = new BroadcastChannel(this.channelName);
      this.bc.onmessage = (ev) => {
        const data = ev.data as { event?: string; payload?: unknown };
        if (!data || !data.event || data.payload === undefined) return;
        if (data.event === this.eventName) {
          this.onMessage(data.payload as TPayload);
        } else {
          const handler = this.extraHandlers.get(data.event);
          if (handler) handler(data.payload);
        }
      };
    }

    const supabase = getSupabaseClient();
    if (supabase) {
      const ch = supabase.channel(this.channelName, {
        config: { broadcast: { self: false } },
      });
      ch.on('broadcast', { event: this.eventName }, ({ payload }) => {
        if (payload) {
          this.onMessage(payload as TPayload);
        }
      });
      this.extraHandlers.forEach((handler, evName) => {
        ch.on('broadcast', { event: evName }, ({ payload }) => {
          if (payload !== undefined) {
            handler(payload);
          }
        });
      });
      ch.subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          this.subscribed = true;
        }
      });
      this.supaChannel = ch;
    }
  }

  public send(payload: TPayload): void {
    this.sendEvent(this.eventName, payload);
  }

  public sendEvent<T extends object>(eventName: string, payload: T): void {
    if (this.bc) {
      try {
        this.bc.postMessage({ event: eventName, payload });
      } catch {
        // Ignore
      }
    }
    if (this.supaChannel && this.subscribed) {
      this.supaChannel
        .send({
          type: 'broadcast',
          event: eventName,
          payload: payload as Record<string, unknown>,
        })
        .catch(() => {});
    }
  }

  public disconnect(): void {
    if (this.bc) {
      try {
        this.bc.close();
      } catch {
        // Ignore
      }
      this.bc = null;
    }
    if (this.supaChannel) {
      const supabase = getSupabaseClient();
      if (supabase) supabase.removeChannel(this.supaChannel);
      this.supaChannel = null;
    }
  }
}
