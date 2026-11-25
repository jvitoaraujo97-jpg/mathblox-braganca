import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  Car,
  Check,
  CheckCircle2,
  Copy,
  Crown,
  Globe,
  KeyRound,
  Play,
  Swords,
  Users,
  X,
} from 'lucide-react';
import { soundEngine } from '../audio/soundEngine';
import {
  fillPlayersWithBots,
  generateBragancaBots,
  isBotPlayer,
} from '../services/botSimulator';
import {
  buildRoomChannelName,
  generatePrivateRoomCode,
  MultiplayerLobbyClient,
  resolveMatchHostId,
  studentToMultiplayerInfo,
} from '../services/multiplayerService';
import { getJerseyConfig } from '../three/jerseyBuilder';
import {
  MultiplayerGameType,
  MultiplayerPlayerInfo,
  MultiplayerSessionConfig,
  StudentProfile,
} from '../types/game';

interface MultiplayerLobbyModalProps {
  isOpen: boolean;
  student: StudentProfile;
  onStartMultiplayer: (config: MultiplayerSessionConfig) => void;
  onClose: () => void;
}

export function MultiplayerLobbyModal({
  isOpen,
  student,
  onStartMultiplayer,
  onClose,
}: MultiplayerLobbyModalProps) {
  const [selectedMode, setSelectedMode] = useState<MultiplayerGameType>('kart');
  const [roomCodeInput, setRoomCodeInput] = useState('');
  const [activeRoom, setActiveRoom] = useState<{
    mode: MultiplayerGameType;
    code: string;
    isPublic: boolean;
    isCreator: boolean;
    seed: number;
  } | null>(null);

  const [players, setPlayers] = useState<MultiplayerPlayerInfo[]>([]);
  const [fillWithBots, setFillWithBots] = useState(true);
  const [myReady, setMyReady] = useState(false);
  const [countdownTargetMs, setCountdownTargetMs] = useState<number | null>(null);
  const [countdownDisplay, setCountdownDisplay] = useState<'3' | '2' | '1' | 'VAI!' | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  const lobbyRef = useRef<MultiplayerLobbyClient | null>(null);
  const onStartRef = useRef(onStartMultiplayer);
  onStartRef.current = onStartMultiplayer;
  const lastBeepRef = useRef<string | null>(null);

  // Cleanup when modal closes
  useEffect(() => {
    if (!isOpen) {
      lobbyRef.current?.disconnect();
      lobbyRef.current = null;
      setActiveRoom(null);
      setPlayers([]);
      setFillWithBots(true);
      setMyReady(false);
      setCountdownTargetMs(null);
      setCountdownDisplay(null);
      lastBeepRef.current = null;
    }
  }, [isOpen]);

  // Connect to Realtime room whenever activeRoom changes (NO auto-start timer!)
  useEffect(() => {
    if (!isOpen || !activeRoom) return;

    setFillWithBots(true);
    setMyReady(activeRoom.isCreator);
    setCountdownTargetMs(null);
    setCountdownDisplay(null);
    lastBeepRef.current = null;

    const client = new MultiplayerLobbyClient({
      mode: activeRoom.mode,
      roomCode: activeRoom.code,
      isPublic: activeRoom.isPublic,
      isRoomCreator: activeRoom.isCreator,
      student,
      onPlayersChange: (list) => {
        setPlayers(list);
      },
      onCountdownSignal: (payload) => {
        setCountdownTargetMs(payload.startAtMs);
      },
      onStartSignal: (config) => {
        setCountdownTargetMs(null);
        setCountdownDisplay(null);
        soundEngine.playTurboBoost();
        onStartRef.current(config);
      },
    });
    lobbyRef.current = client;
    client.connect();

    return () => {
      client.disconnect();
      if (lobbyRef.current === client) {
        lobbyRef.current = null;
      }
    };
  }, [isOpen, activeRoom, student]);

  // Synchronized "3, 2, 1, VAI!" visual countdown ticker
  useEffect(() => {
    if (!countdownTargetMs) {
      setCountdownDisplay(null);
      lastBeepRef.current = null;
      return;
    }

    const updateDisplay = () => {
      const remaining = countdownTargetMs - Date.now();
      let label: '3' | '2' | '1' | 'VAI!';
      if (remaining > 2000) label = '3';
      else if (remaining > 1000) label = '2';
      else if (remaining > 220) label = '1';
      else label = 'VAI!';

      setCountdownDisplay(label);
      if (lastBeepRef.current !== label) {
        lastBeepRef.current = label;
        if (label === 'VAI!') {
          soundEngine.playTurboBoost();
        } else {
          soundEngine.playGateProximity();
        }
      }
    };

    updateDisplay();
    const iv = window.setInterval(updateDisplay, 90);
    return () => window.clearInterval(iv);
  }, [countdownTargetMs]);

  const maxSlots = activeRoom?.mode === 'duel' ? 2 : 6;

  const hostId = useMemo(() => {
    if (!activeRoom) return '';
    return resolveMatchHostId(players, activeRoom.isCreator ? student.id : undefined);
  }, [activeRoom, players, student.id]);

  const isHost = Boolean(activeRoom && hostId === student.id);

  // Preview of Bragantine bots that will fill empty slots if fillWithBots is enabled
  const previewBots = useMemo(() => {
    if (!activeRoom || !fillWithBots) return [];
    const missing = Math.max(0, maxSlots - players.length);
    if (missing === 0) return [];
    return generateBragancaBots(
      missing,
      student.worldId,
      players.map((p) => p.name),
      activeRoom.seed
    );
  }, [activeRoom, fillWithBots, maxSlots, players, student.worldId]);

  if (!isOpen) return null;

  // Separate instant solo quick-play vs Bots (outside waiting rooms)
  const handlePlaySoloVsBots = () => {
    soundEngine.playTurboBoost();
    const seed = Date.now();
    const targetSlots = selectedMode === 'duel' ? 2 : 6;
    const localInfo = studentToMultiplayerInfo(student, true, true);
    const filledRoster = fillPlayersWithBots([localInfo], targetSlots, student.worldId, seed);
    const code = `SOLO${String(seed).slice(-4)}`;
    onStartMultiplayer({
      mode: selectedMode,
      roomCode: code,
      channelName: buildRoomChannelName(selectedMode, code),
      isPublic: false,
      hostId: student.id,
      players: filledRoster,
      seed,
    });
  };

  const handleJoinPublic = () => {
    soundEngine.playCheckpoint();
    setActiveRoom({
      mode: selectedMode,
      code: 'PUBLIC',
      isPublic: true,
      isCreator: false,
      seed: Date.now(),
    });
  };

  const handleCreatePrivate = () => {
    soundEngine.playCheckpoint();
    const code = generatePrivateRoomCode();
    setActiveRoom({
      mode: selectedMode,
      code,
      isPublic: false,
      isCreator: true,
      seed: Date.now(),
    });
  };

  const handleJoinPrivate = () => {
    const clean = roomCodeInput.replace(/\D/g, '').slice(0, 4);
    if (clean.length !== 4) return;
    soundEngine.playCheckpoint();
    setActiveRoom({
      mode: selectedMode,
      code: clean,
      isPublic: false,
      isCreator: false,
      seed: Date.now(),
    });
  };

  const handleLeaveRoom = () => {
    lobbyRef.current?.disconnect();
    lobbyRef.current = null;
    setActiveRoom(null);
    setPlayers([]);
    setCountdownTargetMs(null);
    setCountdownDisplay(null);
  };

  const handleToggleReady = () => {
    const next = !myReady;
    setMyReady(next);
    soundEngine.playClick();
    lobbyRef.current?.setLocalReady(next);
  };

  const handleHostStartNow = () => {
    if (!activeRoom || !isHost || countdownTargetMs !== null) return;
    const roster = fillWithBots
      ? fillPlayersWithBots(players, maxSlots, student.worldId, activeRoom.seed)
      : players;
    if (activeRoom.mode === 'duel' && roster.length < 2) return;
    lobbyRef.current?.triggerSynchronizedStart(roster, 3000);
  };

  const handleCopyCode = () => {
    if (!activeRoom) return;
    try {
      void navigator.clipboard.writeText(activeRoom.code);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // Ignore clipboard restriction
    }
  };

  const missingSlots = Math.max(0, maxSlots - players.length);
  const duelNeedsOpponent =
    Boolean(activeRoom && activeRoom.mode === 'duel' && !fillWithBots && players.length < 2);

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/85 p-3 sm:p-5">
      <div className="relative flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-cyan-500/40 bg-slate-900 shadow-2xl">
        {/* Synchronized 3-2-1-VAI Countdown Overlay */}
        {countdownDisplay && (
          <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-slate-950/88 backdrop-blur-md">
            <p className="text-xs font-extrabold uppercase tracking-widest text-cyan-300">
              Partida Sincronizada · Todos Prontos!
            </p>
            <div
              key={countdownDisplay}
              className={`mt-3 font-display text-7xl sm:text-8xl font-black tracking-tight drop-shadow-[0_0_28px_rgba(34,211,238,0.65)] ${
                countdownDisplay === 'VAI!' ? 'text-emerald-400 scale-110' : 'text-amber-300'
              }`}
            >
              {countdownDisplay}
            </div>
            <p className="mt-3 text-xs font-semibold text-slate-300">
              Preparando a arena para todos os jogadores...
            </p>
          </div>
        )}

        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-cyan-400/40 bg-cyan-500/15 text-cyan-300">
              <Swords className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-lg sm:text-xl font-extrabold text-white truncate">
                Arena Multiplayer Online
              </h2>
              <p className="text-xs text-slate-400 truncate">
                Jogue com amigos ou contra Bots de Bragança · Fair Play multi-séries BNCC
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white"
            aria-label="Fechar arena multiplayer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {!activeRoom ? (
            <div className="space-y-5">
              {/* Step 1: Choose Multiplayer Mode */}
              <div>
                <p className="text-xs font-bold text-slate-400">1. Escolha a modalidade online</p>
                <div className="mt-2 grid gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => setSelectedMode('kart')}
                    className={`flex flex-col items-start rounded-2xl border p-4 text-left transition-all ${
                      selectedMode === 'kart'
                        ? 'border-cyan-400 bg-cyan-500/15 ring-2 ring-cyan-400/25'
                        : 'border-slate-800 bg-slate-950/70 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between">
                      <Car className="h-6 w-6 text-yellow-300" />
                      <span className="font-mono text-[11px] font-bold text-cyan-300">
                        6 Pilotos · Amigos + Bots
                      </span>
                    </div>
                    <h3 className="mt-2 font-display text-base font-extrabold text-white">
                      Corrida de Kart PA-458
                    </h3>
                    <p className="mt-1 text-xs text-slate-300">
                      Dispute lado a lado no manguezal até a Praia de Ajuruteua com drift, pódio
                      sincronizado e bônus (+80/+50/+30 Coins).
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setSelectedMode('duel')}
                    className={`flex flex-col items-start rounded-2xl border p-4 text-left transition-all ${
                      selectedMode === 'duel'
                        ? 'border-cyan-400 bg-cyan-500/15 ring-2 ring-cyan-400/25'
                        : 'border-slate-800 bg-slate-950/70 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between">
                      <Swords className="h-6 w-6 text-cyan-300" />
                      <span className="font-mono text-[11px] font-bold text-amber-300">
                        Duelo 1v1 · 5 Rodadas
                      </span>
                    </div>
                    <h3 className="mt-2 font-display text-base font-extrabold text-white">
                      Duelo Matemático 1v1
                    </h3>
                    <p className="mt-1 text-xs text-slate-300">
                      Frente a frente na arena 3D! Quem acertar primeiro dispara um raio energético
                      contra o escudo do adversário.
                    </p>
                  </button>
                </div>
              </div>

              {/* Separate Instant Solo Play vs Bots (outside rooms) */}
              <button
                type="button"
                onClick={handlePlaySoloVsBots}
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-400 via-teal-400 to-cyan-400 px-5 py-3 font-display text-sm font-black text-slate-950 shadow-lg hover:brightness-105 active:scale-[0.98]"
              >
                <Bot className="h-5 w-5" />
                <span>🤖 Jogar Agora (Contra Bots)</span>
              </button>

              {/* Step 2: Public Queue vs Private 4-Digit Room */}
              <div className="grid gap-3 sm:grid-cols-2 border-t border-slate-800 pt-5">
                {/* Fila Pública */}
                <div className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-slate-950/80 p-4">
                  <div>
                    <div className="flex items-center gap-2 text-emerald-300">
                      <Globe className="h-4 w-4" />
                      <span className="font-display text-sm font-extrabold">
                        Sala Pública Online
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs text-slate-400">
                      Entre com outros alunos online sem pressa — a partida só começa quando o
                      anfitrião apertar Iniciar!
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleJoinPublic}
                    className="mt-4 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 font-display text-xs font-black text-slate-950 hover:bg-emerald-400 active:scale-[0.98]"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    <span>Entrar na Sala Pública</span>
                  </button>
                </div>

                {/* Sala Privada por Código */}
                <div className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-slate-950/80 p-4">
                  <div>
                    <div className="flex items-center gap-2 text-sky-300">
                      <KeyRound className="h-4 w-4" />
                      <span className="font-display text-sm font-extrabold">
                        Sala Privada (4 Dígitos)
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs text-slate-400">
                      Crie um código para convidar amigos sem tempo limite até todos entrarem.
                    </p>

                    <div className="mt-3 flex items-center gap-2">
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={4}
                        value={roomCodeInput}
                        onChange={(e) =>
                          setRoomCodeInput(e.target.value.replace(/\D/g, '').slice(0, 4))
                        }
                        placeholder="Ex: 4829"
                        className="min-h-[40px] w-full rounded-xl border border-slate-700 bg-slate-900 px-3 font-mono text-sm font-bold tracking-widest text-white outline-none focus:border-sky-400"
                      />
                      <button
                        type="button"
                        disabled={roomCodeInput.length !== 4}
                        onClick={handleJoinPrivate}
                        className="min-h-[40px] shrink-0 rounded-xl bg-sky-500 px-3.5 text-xs font-extrabold text-slate-950 hover:bg-sky-400 disabled:opacity-45"
                      >
                        Entrar
                      </button>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleCreatePrivate}
                    className="mt-3 flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl border border-cyan-400/50 bg-cyan-500/15 px-4 py-2 text-xs font-extrabold text-cyan-200 hover:bg-cyan-400 hover:text-slate-950 transition-colors"
                  >
                    <span>Criar Nova Sala Privada</span>
                  </button>
                </div>
              </div>
            </div>
          ) : (
            /* Active Waiting Lobby Room — Stays open indefinitely until Host starts */
            <div className="space-y-4">
              <div className="flex flex-col gap-3 rounded-2xl border border-cyan-500/40 bg-slate-950/90 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-xs font-bold text-cyan-300">
                    {activeRoom.mode === 'kart'
                      ? 'Sala de Espera · Corrida de Kart PA-458'
                      : 'Sala de Espera · Duelo Matemático 1v1'}
                  </p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2.5">
                    {activeRoom.isPublic ? (
                      <span className="font-display text-lg font-extrabold text-white">
                        Sala Pública Aberta
                      </span>
                    ) : (
                      <>
                        <span className="rounded-xl border border-sky-400/50 bg-sky-500/15 px-3 py-1 font-mono text-2xl font-black tracking-[0.22em] text-white">
                          {activeRoom.code}
                        </span>
                        <button
                          type="button"
                          onClick={handleCopyCode}
                          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-sky-400/40 bg-slate-800 px-3 py-1.5 text-xs font-bold text-sky-300 hover:bg-slate-700"
                        >
                          {copiedCode ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-emerald-400" />
                              <span>Copiado!</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" />
                              <span>Copiar Código</span>
                            </>
                          )}
                        </button>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <div className="rounded-xl border border-slate-800 bg-slate-900 px-3.5 py-2 text-center">
                    <p className="text-[10px] font-semibold text-slate-400">Conectados</p>
                    <p className="font-mono text-base font-black text-emerald-400 tabular-nums">
                      {players.length}/{maxSlots}
                    </p>
                  </div>
                  <div className="rounded-xl border border-cyan-400/35 bg-cyan-500/10 px-3 py-2 text-center">
                    <p className="text-[10px] font-semibold text-cyan-200">Início</p>
                    <p className="text-xs font-black text-white">Manual</p>
                  </div>
                </div>
              </div>

              {/* Host Bot-Fill Toggle */}
              {isHost && (
                <label className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-950/75 px-4 py-3 hover:border-cyan-500/40">
                  <div className="flex items-center gap-2.5">
                    <Bot className="h-4 w-4 shrink-0 text-amber-300" />
                    <div>
                      <p className="text-xs font-extrabold text-white">
                        🤖 Completar vagas vazias com Bots
                      </p>
                      <p className="text-[11px] text-slate-400">
                        {fillWithBots
                          ? missingSlots > 0
                            ? `${missingSlots} ${missingSlots === 1 ? 'Bot de Bragança entrará' : 'Bots de Bragança entrarão'} ao iniciar.`
                            : 'Sala lotada com jogadores reais!'
                          : 'Apenas jogadores conectados participarão da partida.'}
                      </p>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={fillWithBots}
                    onChange={(e) => setFillWithBots(e.target.checked)}
                    className="h-5 w-5 rounded border-slate-600 accent-cyan-400"
                  />
                </label>
              )}

              {/* Connected Players + Optional Bot Preview Grid */}
              <div>
                <p className="flex items-center justify-between gap-1.5 text-xs font-bold text-slate-300">
                  <span className="inline-flex items-center gap-1.5">
                    <Users className="h-3.5 w-3.5 text-sky-400" />
                    <span>Jogadores Conectados na Sala</span>
                  </span>
                  {isHost && fillWithBots && missingSlots > 0 && (
                    <span className="text-[11px] font-semibold text-amber-300">
                      +{missingSlots} {missingSlots === 1 ? 'Bot' : 'Bots'} ao iniciar
                    </span>
                  )}
                </p>

                <div className="mt-2.5 grid gap-2.5 sm:grid-cols-2">
                  {players.map((p) => {
                    const club = getJerseyConfig(p.equippedJersey);
                    const isMe = p.id === student.id;
                    const isPlayerHost = p.id === hostId;
                    const botFlag = isBotPlayer(p);
                    return (
                      <div
                        key={p.id}
                        className={`flex items-center gap-3 rounded-2xl border p-3 ${
                          isMe
                            ? 'border-cyan-400/60 bg-cyan-950/30'
                            : 'border-slate-800 bg-slate-950/80'
                        }`}
                      >
                        <div
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/20 font-display text-sm font-black text-white"
                          style={{ backgroundColor: club ? club.primary : p.avatarColor }}
                        >
                          {club ? club.shortTag : p.name.charAt(0).toUpperCase()}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="flex items-center gap-1.5 truncate text-sm font-extrabold text-white">
                            <span className="truncate">
                              {p.name} {isMe ? '(Você)' : ''}
                            </span>
                            {botFlag && (
                              <span className="shrink-0 rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[9px] font-bold text-slate-300">
                                [BOT]
                              </span>
                            )}
                          </p>
                          <p className="truncate text-[11px] text-slate-400">
                            {p.grade} · {p.school}
                            {club ? ` · ${club.clubName}` : ''}
                          </p>
                        </div>
                        {isPlayerHost ? (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-black text-amber-300">
                            <Crown className="h-3 w-3" />
                            Anfitrião
                          </span>
                        ) : p.ready ? (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-black text-emerald-300">
                            <CheckCircle2 className="h-3 w-3" />
                            Pronto
                          </span>
                        ) : (
                          <span className="shrink-0 text-[10px] font-bold text-slate-400">
                            Na sala
                          </span>
                        )}
                      </div>
                    );
                  })}

                  {/* Preview of Bragantine Bots (only when Host has Bots ON) */}
                  {isHost &&
                    previewBots.map((bot) => {
                      const club = getJerseyConfig(bot.equippedJersey);
                      return (
                        <div
                          key={bot.id}
                          className="flex items-center gap-3 rounded-2xl border border-dashed border-slate-700/80 bg-slate-950/45 p-3 opacity-80"
                        >
                          <div
                            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/15 font-display text-sm font-black text-white"
                            style={{ backgroundColor: club ? club.primary : bot.avatarColor }}
                          >
                            {club ? club.shortTag : bot.name.charAt(0).toUpperCase()}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="flex items-center gap-1.5 truncate text-sm font-bold text-slate-200">
                              <span className="truncate">{bot.name}</span>
                              <span className="shrink-0 rounded border border-slate-700 bg-slate-800/90 px-1.5 py-0.5 font-mono text-[9px] font-bold text-amber-300">
                                [BOT]
                              </span>
                            </p>
                            <p className="truncate text-[11px] text-slate-400">
                              {bot.grade} · {bot.school}
                              {club ? ` · ${club.clubName}` : ''}
                            </p>
                          </div>
                          <span className="text-[10px] font-bold text-slate-400 shrink-0">
                            Vaga livre
                          </span>
                        </div>
                      );
                    })}
                </div>
              </div>

              {/* Guest Waiting Status */}
              {!isHost && (
                <div className="rounded-2xl border border-sky-400/30 bg-sky-500/10 px-4 py-3 text-center text-xs font-bold text-sky-200">
                  ⏳ Aguardando o anfitrião iniciar a partida...
                </div>
              )}

              {duelNeedsOpponent && isHost && (
                <p className="text-center text-xs font-semibold text-amber-300">
                  Convide 1 amigo com o código acima ou ative &ldquo;Completar vagas vazias com Bots&rdquo; para iniciar o Duelo 1v1.
                </p>
              )}

              {/* Action Buttons */}
              <div className="flex flex-col-reverse gap-2.5 border-t border-slate-800 pt-4 sm:flex-row sm:items-center sm:justify-between">
                <button
                  type="button"
                  onClick={handleLeaveRoom}
                  className="min-h-[42px] rounded-xl border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-bold text-slate-200 hover:bg-slate-700"
                >
                  Trocar Sala / Modo
                </button>

                {isHost ? (
                  <button
                    type="button"
                    disabled={duelNeedsOpponent || countdownTargetMs !== null}
                    onClick={handleHostStartNow}
                    className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-400 to-emerald-400 px-6 py-2.5 font-display text-xs sm:text-sm font-black text-slate-950 shadow-lg hover:brightness-110 active:scale-[0.98] disabled:opacity-45"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    <span>▶️ Iniciar Partida Agora</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleToggleReady}
                    className={`flex min-h-[46px] items-center justify-center gap-2 rounded-xl px-5 py-2.5 font-display text-xs sm:text-sm font-black shadow-lg active:scale-[0.98] ${
                      myReady
                        ? 'border border-emerald-400 bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30'
                        : 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                    }`}
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    <span>{myReady ? '✅ Pronto! (Cancelar)' : '✅ Estou Pronto'}</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

