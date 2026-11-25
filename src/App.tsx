import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { soundEngine } from './audio/soundEngine';
import { AdminDashboard } from './components/AdminDashboard';
import { AuthPortal } from './components/AuthPortal';
import { GameHUD } from './components/GameHUD';
import { ModeLoadingSplash } from './components/LoadingSplash';
import { MobileControls, MobileInputState } from './components/MobileControls';
import { StudentHub } from './components/StudentHub';
import {
  grantStreakBonusSpin,
  isXpBoostActive,
} from './data/dailyWheel';
import {
  computeUnlockedTitles,
  recordActivityForMissions,
} from './data/missionsAndTitles';
import { generateWorldLevel } from './game/levelGenerator';
import {
  clearLegacySessionStorage,
  CloudDiagnostics,
  createNewStudent,
  deleteStudent,
  fetchStudentByIdFromCloud,
  fetchStudentsFromCloud,
  getCloudDiagnostics,
  getStorageMode,
  loadStudents,
  saveStudentProgress,
  subscribeCloudDiagnostics,
  subscribeStudentsRealtime,
} from './services/storageService';

// Code Splitting: heavy Three.js 3D modes load only when entered (fast mobile 4G/5G entry!)
const ObbyCanvas = lazy(() =>
  import('./components/ObbyCanvas').then((m) => ({ default: m.ObbyCanvas }))
);
const BattleRoyaleGame = lazy(() =>
  import('./three/BattleRoyaleGame').then((m) => ({ default: m.BattleRoyaleGame }))
);
const CaeteBoatGame = lazy(() =>
  import('./three/CaeteBoatGame').then((m) => ({ default: m.CaeteBoatGame }))
);
const MathDuel1v1Game = lazy(() =>
  import('./three/MathDuel1v1Game').then((m) => ({ default: m.MathDuel1v1Game }))
);
const MathPenaltyGame = lazy(() =>
  import('./three/MathPenaltyGame').then((m) => ({ default: m.MathPenaltyGame }))
);
const MathRunnerGame = lazy(() =>
  import('./three/MathRunnerGame').then((m) => ({ default: m.MathRunnerGame }))
);
const PropHuntGame = lazy(() =>
  import('./three/PropHuntGame').then((m) => ({ default: m.PropHuntGame }))
);
const RisingTideGame = lazy(() =>
  import('./three/RisingTideGame').then((m) => ({ default: m.RisingTideGame }))
);
const SurvivalArenaGame = lazy(() =>
  import('./three/SurvivalArenaGame').then((m) => ({ default: m.SurvivalArenaGame }))
);
const TreasureHuntGame = lazy(() =>
  import('./three/TreasureHuntGame').then((m) => ({ default: m.TreasureHuntGame }))
);
const TurboRaceGame = lazy(() =>
  import('./three/TurboRaceGame').then((m) => ({ default: m.TurboRaceGame }))
);
const VehicleRallyGame = lazy(() =>
  import('./three/VehicleRallyGame').then((m) => ({ default: m.VehicleRallyGame }))
);
import {
  GameHUDState,
  GameModeType,
  GradeLevel,
  MultiplayerSessionConfig,
  StudentProfile,
  TowerDifficulty,
  TrapFeedback,
} from './types/game';

function upsertAndSortStudents(
  list: StudentProfile[],
  incoming: StudentProfile
): StudentProfile[] {
  const idx = list.findIndex((s) => s.id === incoming.id);
  const next = idx >= 0 ? list.map((s) => (s.id === incoming.id ? incoming : s)) : [...list, incoming];
  return next.sort((a, b) => {
    if (b.xp !== a.xp) return b.xp - a.xp;
    if (b.questionsCorrect !== a.questionsCorrect) return b.questionsCorrect - a.questionsCorrect;
    return a.name.localeCompare(b.name, 'pt-BR');
  });
}

export default function App() {
  const [students, setStudents] = useState<StudentProfile[]>([]);
  const studentsRef = useRef<StudentProfile[]>([]);
  studentsRef.current = students;

  const [loading, setLoading] = useState(true);
  // Always starts null: no student session is ever auto-restored or pre-selected from cloud/cache
  const [activeStudentId, setActiveStudentId] = useState<string | null>(null);
  const [adminMode, setAdminMode] = useState(false);

  const [playingMode, setPlayingMode] = useState<GameModeType | null>(null);
  const [playingWorldId, setPlayingWorldId] = useState<number | null>(null);
  const [playingDifficulty, setPlayingDifficulty] = useState<TowerDifficulty>('gold');
  const [multiplayerSession, setMultiplayerSession] = useState<MultiplayerSessionConfig | null>(null);
  const [runSeed, setRunSeed] = useState(1);

  const [muted, setMuted] = useState(false);
  const [trapFeedback, setTrapFeedback] = useState<TrapFeedback | null>(null);
  const [rotateCameraSignal, setRotateCameraSignal] = useState(0);

  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);
  const [cloudDiagnostics, setCloudDiagnostics] = useState<CloudDiagnostics>(() =>
    getCloudDiagnostics()
  );

  const [hud, setHud] = useState<GameHUDState>({
    currentStage: 0,
    totalStages: 10,
    streak: 0,
    speedBoostLeft: 0,
    sessionXp: 0,
    sessionCoins: 0,
    sessionAnswered: 0,
    sessionCorrect: 0,
    activeQuestion: null,
    completedStages: [],
    victory: false,
  });

  const mobileInputRef = useRef<MobileInputState>({
    moveX: 0,
    moveY: 0,
    jumpPressed: false,
    cameraYawDelta: 0,
  });

  const storageMode = useMemo(() => getStorageMode(), []);

  // Subscribe to cloud save status & diagnostics for top indicator + Admin panel
  useEffect(() => {
    return subscribeCloudDiagnostics((next) => setCloudDiagnostics(next));
  }, []);

  const refreshStudentsFromCloud = useCallback(async () => {
    try {
      const fresh = await fetchStudentsFromCloud();
      setStudents(fresh);
      setLastSyncedAt(new Date());
    } catch {
      // Keep current list on transient network drop
    }
  }, []);

  // Initial load from Supabase (Single Source of Truth)
  useEffect(() => {
    let mounted = true;
    loadStudents().then((list) => {
      if (!mounted) return;
      setStudents(list);
      setLastSyncedAt(new Date());
      setLoading(false);
    });
    return () => {
      mounted = false;
    };
  }, []);

  // Real-time Postgres Changes subscription (`students-ranking-live`) -> <1s Ranking updates
  useEffect(() => {
    const unsubscribe = subscribeStudentsRealtime((ev) => {
      if (ev.type === 'DELETE' && ev.deletedId) {
        setStudents((prev) => prev.filter((s) => s.id !== ev.deletedId));
        setLastSyncedAt(new Date());
        return;
      }
      if (ev.student) {
        const incoming = ev.student;
        setStudents((prev) => upsertAndSortStudents(prev, incoming));
        setLastSyncedAt(new Date());
      }
    });
    return unsubscribe;
  }, []);

  const activeStudent = useMemo(
    () => students.find((s) => s.id === activeStudentId) || null,
    [students, activeStudentId]
  );

  const activeLevel = useMemo(() => {
    if (playingMode !== 'obby' || playingWorldId === null) return null;
    return generateWorldLevel(playingWorldId, playingDifficulty, activeStudent?.id);
  }, [playingMode, playingWorldId, playingDifficulty, runSeed, activeStudent?.id]);

  // Mandatory App-level PIN lock: impossible to authenticate without valid 4-digit PIN
  const handleLoginStudent = useCallback(
    async (
      studentId: string,
      enteredPin: string
    ): Promise<{ ok: boolean; error?: string }> => {
      const cleanId = String(studentId || '').trim();
      const cleanPin = String(enteredPin || '').trim();
      if (!cleanId || cleanPin.length !== 4) {
        return { ok: false, error: 'PIN incorreto' };
      }

      const freshCloud = await fetchStudentByIdFromCloud(cleanId);
      const localFallback = studentsRef.current.find((s) => s.id === cleanId) || null;
      const authoritative = freshCloud || localFallback;

      if (!authoritative) {
        return { ok: false, error: 'Conta de aluno não encontrada.' };
      }

      if (
        !authoritative.pin ||
        String(authoritative.pin).trim() !== cleanPin
      ) {
        return { ok: false, error: 'PIN incorreto' };
      }

      setStudents((prev) => upsertAndSortStudents(prev, authoritative));
      setActiveStudentId(authoritative.id);
      setLastSyncedAt(new Date());
      return { ok: true };
    },
    []
  );

  // Student progress / cosmetics / school / aura update (always saves to Supabase with merge protection)
  const handleUpdateStudent = useCallback(async (updated: StudentProfile) => {
    const existing = studentsRef.current.find((s) => s.id === updated.id);
    const mergedToSave: StudentProfile = existing
      ? {
          ...existing,
          ...updated,
          xp: Math.max(existing.xp, updated.xp),
          weeklyXp: Math.max(existing.weeklyXp || 0, updated.weeklyXp || 0),
          questionsAnswered: Math.max(existing.questionsAnswered, updated.questionsAnswered),
          questionsCorrect: Math.max(existing.questionsCorrect, updated.questionsCorrect),
          bestStreak: Math.max(existing.bestStreak, updated.bestStreak),
          auraPower: Math.max(existing.auraPower || 0, updated.auraPower || 0),
          unlockedItems: Array.from(
            new Set([...(existing.unlockedItems || []), ...(updated.unlockedItems || [])])
          ),
          unlockedTitles: Array.from(
            new Set([
              ...(existing.unlockedTitles || []),
              ...(updated.unlockedTitles || []),
            ])
          ),
          updatedAt: new Date().toISOString(),
        }
      : { ...updated, updatedAt: new Date().toISOString() };

    studentsRef.current = upsertAndSortStudents(studentsRef.current, mergedToSave);
    setStudents(studentsRef.current);

    const result = await saveStudentProgress(mergedToSave);
    if (result.synced) {
      setStudents((prev) => upsertAndSortStudents(prev, result.student));
      setLastSyncedAt(new Date());
    }
  }, []);

  // Teacher Admin explicit overwrite (allows teacher to directly adjust XP/coins/PIN/grade)
  const handleAdminSaveStudent = useCallback(async (updated: StudentProfile) => {
    studentsRef.current = upsertAndSortStudents(studentsRef.current, updated);
    setStudents(studentsRef.current);
    const result = await saveStudentProgress(updated);
    if (result.synced) {
      setStudents((prev) => upsertAndSortStudents(prev, result.student));
      setLastSyncedAt(new Date());
    }
  }, []);

  // Confirmed cloud registration (throws if Supabase write fails)
  const handleRegisterStudent = useCallback(
    async (input: {
      name: string;
      school: string;
      grade: GradeLevel;
      pin: string;
      avatarColor: string;
    }) => {
      const { student } = await createNewStudent(input);
      studentsRef.current = upsertAndSortStudents(studentsRef.current, student);
      setStudents(studentsRef.current);
      setAdminMode(false);
      setActiveStudentId(student.id);
      setLastSyncedAt(new Date());
    },
    []
  );

  const handleAdminCreateStudent = useCallback(
    async (input: {
      name: string;
      school: string;
      grade: GradeLevel;
      pin: string;
      avatarColor: string;
    }) => {
      const { student } = await createNewStudent(input);
      studentsRef.current = upsertAndSortStudents(studentsRef.current, student);
      setStudents(studentsRef.current);
      setLastSyncedAt(new Date());
    },
    []
  );

  const handleDeleteStudent = useCallback(async (studentId: string) => {
    studentsRef.current = studentsRef.current.filter((s) => s.id !== studentId);
    setStudents(studentsRef.current);
    setActiveStudentId((curr) => (curr === studentId ? null : curr));
    await deleteStudent(studentId);
  }, []);

  // Guaranteed save on EVERY answered question & match completion (immune to React batching)
  const handleProgressEvent = useCallback(
    (delta: {
      xpGain: number;
      coinsGain: number;
      answeredDelta: number;
      correctDelta: number;
      streak: number;
    }) => {
      if (!activeStudentId) return;
      const current = studentsRef.current.find((s) => s.id === activeStudentId);
      if (!current) return;

      if (delta.correctDelta > 0) {
        recordActivityForMissions(activeStudentId, 'correct_answer', delta.correctDelta);
        // Unlock +1 bonus Daily Wheel spin every 5 consecutive correct answers (capped at 3/day)
        if (delta.streak >= 5 && delta.streak % 5 === 0) {
          grantStreakBonusSpin(activeStudentId);
        }
      }

      // Apply active 2x XP boost from Daily Wheel (10 min duration)
      const effectiveXpGain =
        delta.xpGain > 0 && isXpBoostActive(activeStudentId)
          ? delta.xpGain * 2
          : delta.xpGain;

      const candidateStudent: StudentProfile = {
        ...current,
        xp: current.xp + effectiveXpGain,
        weeklyXp: (current.weeklyXp || 0) + effectiveXpGain,
        coins: current.coins + delta.coinsGain,
        questionsAnswered: current.questionsAnswered + delta.answeredDelta,
        questionsCorrect: current.questionsCorrect + delta.correctDelta,
        bestStreak: Math.max(current.bestStreak, delta.streak),
        updatedAt: new Date().toISOString(),
      };

      const updatedStudent: StudentProfile = {
        ...candidateStudent,
        unlockedTitles: computeUnlockedTitles(candidateStudent).unlockedTitles,
      };

      studentsRef.current = upsertAndSortStudents(studentsRef.current, updatedStudent);
      setStudents(studentsRef.current);

      void saveStudentProgress(updatedStudent).then((res) => {
        if (res.synced) {
          setLastSyncedAt(new Date());
        }
      });
    },
    [activeStudentId]
  );

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      soundEngine.muted = next;
      return next;
    });
  }, []);

  const handleStartMode = useCallback(
    (mode: GameModeType, worldId: number, difficulty: TowerDifficulty = 'gold') => {
      setTrapFeedback(null);
      setMultiplayerSession(null);
      setPlayingMode(mode);
      setPlayingDifficulty(difficulty);
      setPlayingWorldId(worldId);
      setRunSeed((r) => r + 1);
    },
    []
  );

  const handleStartMultiplayer = useCallback(
    (session: MultiplayerSessionConfig) => {
      setTrapFeedback(null);
      setMultiplayerSession(session);
      setPlayingMode(session.mode === 'kart' ? 'vehicle_rally' : null);
      setPlayingDifficulty('gold');
      setPlayingWorldId(activeStudent?.worldId ?? 1);
      setRunSeed((r) => r + 1);
    },
    [activeStudent?.worldId]
  );

  const handleExitGame = useCallback(() => {
    setTrapFeedback(null);
    setMultiplayerSession(null);
    setPlayingMode(null);
    setPlayingWorldId(null);
    mobileInputRef.current.moveX = 0;
    mobileInputRef.current.moveY = 0;
    mobileInputRef.current.jumpPressed = false;
    // Active silent sync upon exiting any game match to ensure 100% leaderboard freshness
    void refreshStudentsFromCloud();
  }, [refreshStudentsFromCloud]);

  const handleLogout = useCallback(() => {
    setActiveStudentId(null);
    setPlayingMode(null);
    setPlayingWorldId(null);
    setMultiplayerSession(null);
    setTrapFeedback(null);
    setAdminMode(false);
    clearLegacySessionStorage();
    if (typeof window !== 'undefined' && window.history?.replaceState) {
      window.history.replaceState({}, '', '/');
    }
    void refreshStudentsFromCloud();
  }, [refreshStudentsFromCloud]);

  // Discreet Top Cloud Save Status Badge (never blocks gameplay or clicks)
  const renderSaveIndicator = () => {
    if (cloudDiagnostics.syncState === 'offline_retry' || cloudDiagnostics.pendingCount > 0) {
      return (
        <div className="pointer-events-none fixed left-1/2 top-2 z-[80] -translate-x-1/2 rounded-xl border border-amber-400/50 bg-amber-950/95 px-3 py-1 text-[11px] font-bold text-amber-200 shadow-lg whitespace-nowrap">
          ⚠️ Sem internet — tentando salvar...
        </div>
      );
    }
    if (cloudDiagnostics.syncState === 'saved') {
      return (
        <div className="pointer-events-none fixed left-1/2 top-2 z-[80] -translate-x-1/2 rounded-xl border border-emerald-400/50 bg-emerald-950/95 px-3 py-1 text-[11px] font-bold text-emerald-200 shadow-lg whitespace-nowrap">
          ☁️ Progresso salvo
        </div>
      );
    }
    return null;
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 text-slate-300">
        <p className="font-display text-lg font-bold">Conectando à nuvem MathBlox...</p>
      </div>
    );
  }

  // Restricted Teacher Admin View (Only after verifying PIN 2026)
  if (adminMode) {
    return (
      <>
        {renderSaveIndicator()}
        <AdminDashboard
          students={students}
          diagnostics={cloudDiagnostics}
          onRefreshStudents={refreshStudentsFromCloud}
          onSaveStudent={handleAdminSaveStudent}
          onCreateStudent={handleAdminCreateStudent}
          onDeleteStudent={handleDeleteStudent}
          onExitAdmin={() => setAdminMode(false)}
        />
      </>
    );
  }

  // Screen 1: Initial Portal (Student Login / Open Registration vs Teacher Access)
  if (!activeStudent) {
    return (
      <>
        {renderSaveIndicator()}
        <AuthPortal
          students={students}
          storageMode={storageMode}
          onRefreshStudents={refreshStudentsFromCloud}
          onLoginStudent={handleLoginStudent}
          onRegisterStudent={handleRegisterStudent}
          onEnterAdmin={() => setAdminMode(true)}
        />
      </>
    );
  }

  // Screen 3A: Modalidade 1 — Torre Obby (Parkour 3D Clássico)
  if (playingMode === 'obby' && activeLevel && playingWorldId !== null) {
    return (
      <div className="fixed inset-0 h-[100dvh] w-screen overflow-hidden bg-slate-950">
        {renderSaveIndicator()}
        <Suspense fallback={<ModeLoadingSplash label="Carregando Torre Obby 3D..." />}>
          <ObbyCanvas
            key={`obby-${playingWorldId}-${playingDifficulty}-${runSeed}`}
            level={activeLevel}
            student={activeStudent}
            mobileInputRef={mobileInputRef}
            rotateCameraSignal={rotateCameraSignal}
            paused={Boolean(trapFeedback) || hud.victory}
            onHudUpdate={setHud}
            onTrapTriggered={(trap) => setTrapFeedback(trap)}
            onProgressEvent={handleProgressEvent}
            onVictory={() => {
              void refreshStudentsFromCloud();
            }}
          />
        </Suspense>

        <GameHUD
          student={activeStudent}
          world={activeLevel.world}
          hud={hud}
          trapFeedback={trapFeedback}
          muted={muted}
          onToggleMute={handleToggleMute}
          onExitGame={handleExitGame}
          onDismissTrap={() => setTrapFeedback(null)}
          onReplayWorld={() => handleStartMode('obby', playingWorldId, playingDifficulty)}
        />

        {!trapFeedback && !hud.victory && (
          <MobileControls
            inputRef={mobileInputRef}
            onRotateCameraStep={() => setRotateCameraSignal((n) => n + 1)}
          />
        )}
      </div>
    );
  }

  // Screen 3B: Modalidade 2 — Arena Sobrevivência ("Piso que Cai")
  if (playingMode === 'survival' && playingWorldId !== null) {
    return (
      <>
        {renderSaveIndicator()}
        <Suspense fallback={<ModeLoadingSplash label="Carregando Arena Sobrevivência..." />}>
          <SurvivalArenaGame
            student={activeStudent}
            worldId={playingWorldId}
            difficulty={playingDifficulty}
            muted={muted}
            onToggleMute={handleToggleMute}
            onProgressEvent={handleProgressEvent}
            onExit={handleExitGame}
          />
        </Suspense>
      </>
    );
  }

  // Screen 3C: Modalidade 3 — Corrida Turbo ("Contra o Relógio")
  if (playingMode === 'turbo_race' && playingWorldId !== null) {
    return (
      <>
        {renderSaveIndicator()}
        <Suspense fallback={<ModeLoadingSplash label="Carregando Corrida Turbo..." />}>
          <TurboRaceGame
            student={activeStudent}
            worldId={playingWorldId}
            difficulty={playingDifficulty}
            muted={muted}
            onToggleMute={handleToggleMute}
            onProgressEvent={handleProgressEvent}
            onExit={handleExitGame}
          />
        </Suspense>
      </>
    );
  }

  // Screen 3D: Modalidade 4 — Rali Matemático (Solo ou Multiplayer 2-6 Jogadores)
  if (playingMode === 'vehicle_rally' && playingWorldId !== null) {
    return (
      <>
        {renderSaveIndicator()}
        <Suspense fallback={<ModeLoadingSplash label="Carregando Corrida de Kart PA-458..." />}>
          <VehicleRallyGame
            student={activeStudent}
            worldId={playingWorldId}
            difficulty={playingDifficulty}
            multiplayerSession={multiplayerSession?.mode === 'kart' ? multiplayerSession : undefined}
            muted={muted}
            onToggleMute={handleToggleMute}
            onProgressEvent={handleProgressEvent}
            onExit={handleExitGame}
          />
        </Suspense>
      </>
    );
  }

  // Screen 3E: Modalidade 5 — Pênaltis da Matemática (Estádio do Caeté)
  if (playingMode === 'penalty' && playingWorldId !== null) {
    return (
      <>
        {renderSaveIndicator()}
        <Suspense fallback={<ModeLoadingSplash label="Carregando Estádio do Caeté..." />}>
          <MathPenaltyGame
            student={activeStudent}
            worldId={playingWorldId}
            difficulty={playingDifficulty}
            muted={muted}
            onToggleMute={handleToggleMute}
            onProgressEvent={handleProgressEvent}
            onExit={handleExitGame}
          />
        </Suspense>
      </>
    );
  }

  // Screen 3F: Modalidade 6 — Regata de Voadeira no Rio Caeté
  if (playingMode === 'caete_boat' && playingWorldId !== null) {
    return (
      <>
        {renderSaveIndicator()}
        <Suspense fallback={<ModeLoadingSplash label="Carregando Rio Caeté..." />}>
          <CaeteBoatGame
            student={activeStudent}
            worldId={playingWorldId}
            difficulty={playingDifficulty}
            muted={muted}
            onToggleMute={handleToggleMute}
            onProgressEvent={handleProgressEvent}
            onExit={handleExitGame}
          />
        </Suspense>
      </>
    );
  }

  // Screen 3F-2: Modalidade 7 — A Maré Subiu! (Ajuruteua)
  if (playingMode === 'rising_tide' && playingWorldId !== null) {
    return (
      <>
        {renderSaveIndicator()}
        <Suspense fallback={<ModeLoadingSplash label="Carregando Praia de Ajuruteua..." />}>
          <RisingTideGame
            student={activeStudent}
            worldId={playingWorldId}
            difficulty={playingDifficulty}
            muted={muted}
            onToggleMute={handleToggleMute}
            onProgressEvent={handleProgressEvent}
            onExit={handleExitGame}
          />
        </Suspense>
      </>
    );
  }

  // Screen 3F-3: Modalidade 8 — Corredor de Portões Multiplicadores (Math Runner)
  if (playingMode === 'math_runner' && playingWorldId !== null) {
    return (
      <>
        {renderSaveIndicator()}
        <Suspense fallback={<ModeLoadingSplash label="Carregando Corredor Multiplicador..." />}>
          <MathRunnerGame
            student={activeStudent}
            worldId={playingWorldId}
            difficulty={playingDifficulty}
            muted={muted}
            onToggleMute={handleToggleMute}
            onProgressEvent={handleProgressEvent}
            onExit={handleExitGame}
          />
        </Suspense>
      </>
    );
  }

  // Screen 3F-4: Modalidade 9 — Esconde-Esconde Disfarçado (Prop Hunt)
  if (playingMode === 'prop_hunt' && playingWorldId !== null) {
    return (
      <>
        {renderSaveIndicator()}
        <Suspense fallback={<ModeLoadingSplash label="Carregando Esconde-Esconde..." />}>
          <PropHuntGame
            student={activeStudent}
            worldId={playingWorldId}
            difficulty={playingDifficulty}
            muted={muted}
            onToggleMute={handleToggleMute}
            onProgressEvent={handleProgressEvent}
            onExit={handleExitGame}
          />
        </Suspense>
      </>
    );
  }

  // Screen 3F-5: Modalidade 10 — Caça ao Tesouro com Cadeado Numérico
  if (playingMode === 'treasure_hunt' && playingWorldId !== null) {
    return (
      <>
        {renderSaveIndicator()}
        <Suspense fallback={<ModeLoadingSplash label="Carregando Caça ao Tesouro..." />}>
          <TreasureHuntGame
            student={activeStudent}
            worldId={playingWorldId}
            difficulty={playingDifficulty}
            muted={muted}
            onToggleMute={handleToggleMute}
            onProgressEvent={handleProgressEvent}
            onExit={handleExitGame}
          />
        </Suspense>
      </>
    );
  }

  // Screen 3F-6: Modalidade 11 — Batalha Royale Edu (Arena Laser 10 Jogadores)
  if (playingMode === 'battle_royale' && playingWorldId !== null) {
    return (
      <>
        {renderSaveIndicator()}
        <Suspense fallback={<ModeLoadingSplash label="Carregando Batalha Royale Edu..." />}>
          <BattleRoyaleGame
            student={activeStudent}
            worldId={playingWorldId}
            difficulty={playingDifficulty}
            muted={muted}
            onToggleMute={handleToggleMute}
            onProgressEvent={handleProgressEvent}
            onExit={handleExitGame}
          />
        </Suspense>
      </>
    );
  }

  // Screen 3G: Arena Multiplayer — Duelo Matemático 1v1
  if (multiplayerSession?.mode === 'duel') {
    return (
      <>
        {renderSaveIndicator()}
        <Suspense fallback={<ModeLoadingSplash label="Carregando Duelo Matemático 1v1..." />}>
          <MathDuel1v1Game
            student={activeStudent}
            session={multiplayerSession}
            muted={muted}
            onToggleMute={handleToggleMute}
            onProgressEvent={(ev) =>
              handleProgressEvent({
                xpGain: ev.xpDelta,
                coinsGain: ev.coinsDelta,
                answeredDelta: ev.isCorrect !== undefined ? 1 : 0,
                correctDelta: ev.isCorrect ? 1 : 0,
                streak: ev.streakCount ?? 0,
              })
            }
            onExit={handleExitGame}
          />
        </Suspense>
      </>
    );
  }

  // Screen 2: Exclusive Student Hub (Praça Social 3D, 6 Modalidades, Multiplayer, Missões, Loja, Ranking)
  return (
    <>
      {renderSaveIndicator()}
      <StudentHub
        student={activeStudent}
        allStudents={students}
        lastSyncedAt={lastSyncedAt}
        onRefreshStudents={refreshStudentsFromCloud}
        onStartMode={handleStartMode}
        onStartMultiplayer={handleStartMultiplayer}
        onUpdateStudent={handleUpdateStudent}
        onLogout={handleLogout}
      />
    </>
  );
}
