import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Coins,
  Gamepad2,
  LogOut,
  Pencil,
  ShoppingBag,
  Swords,
  Target,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { countClaimableDailyMissions, subscribeDailyMissions } from '../data/missionsAndTitles';
import { updatePresenceAppearance } from '../services/presenceService';
import { getJerseyConfig } from '../three/jerseyBuilder';
import {
  GameModeType,
  MultiplayerSessionConfig,
  StudentProfile,
  TowerDifficulty,
} from '../types/game';
import { AudioSettingsButton } from './AudioSettingsModal';
import { DailyMissionsModal } from './DailyMissionsModal';
import { DailyWheelModal } from './DailyWheelModal';
import { GameModeSelector } from './GameModeSelector';
import { LeaderboardPanel } from './LeaderboardModal';
import { ModeLoadingSplash } from './LoadingSplash';
import { MultiplayerLobbyModal } from './MultiplayerLobbyModal';
import { BrandWordmark, InitialAvatar } from './ui';

const SocialPlaza3D = lazy(() =>
  import('../three/SocialPlaza3D').then((m) => ({ default: m.SocialPlaza3D })),
);
const AvatarShop3D = lazy(() =>
  import('./AvatarShop3D').then((m) => ({ default: m.AvatarShop3D })),
);

interface StudentHubProps {
  student: StudentProfile;
  allStudents: StudentProfile[];
  lastSyncedAt: Date | null;
  onRefreshStudents: () => Promise<void>;
  onStartMode: (mode: GameModeType, worldId: number, difficulty: TowerDifficulty) => void;
  onStartMultiplayer: (session: MultiplayerSessionConfig) => void;
  onUpdateStudent: (updated: StudentProfile) => Promise<void> | void;
  onLogout: () => void;
}

type StudentTab = 'praca' | 'modalidades' | 'loja' | 'ranking';

export function StudentHub({
  student,
  allStudents,
  lastSyncedAt,
  onRefreshStudents,
  onStartMode,
  onStartMultiplayer,
  onUpdateStudent,
  onLogout,
}: StudentHubProps) {
  const [activeTab, setActiveTab] = useState<StudentTab>('praca');
  const [refreshingRanking, setRefreshingRanking] = useState(false);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [multiplayerOpen, setMultiplayerOpen] = useState(false);
  const [missionsOpen, setMissionsOpen] = useState(false);
  const [wheelOpen, setWheelOpen] = useState(false);
  const [claimableMissions, setClaimableMissions] = useState(() =>
    countClaimableDailyMissions(student.id),
  );

  useEffect(
    () =>
      subscribeDailyMissions(() => {
        setClaimableMissions(countClaimableDailyMissions(student.id));
      }),
    [student.id],
  );

  // Inline School Editing State
  const [editingSchool, setEditingSchool] = useState(false);
  const [schoolInput, setSchoolInput] = useState(student.school);

  // Trigger silent cloud refresh whenever Ranking tab is opened
  useEffect(() => {
    if (activeTab !== 'ranking') return;
    let mounted = true;
    setRefreshingRanking(true);
    void onRefreshStudents().finally(() => {
      if (mounted) setRefreshingRanking(false);
    });
    const timer = window.setInterval(() => setNowTick(Date.now()), 5000);
    return () => {
      mounted = false;
      window.clearInterval(timer);
    };
  }, [activeTab, onRefreshStudents]);

  const handleManualRefreshRanking = () => {
    if (refreshingRanking) return;
    setRefreshingRanking(true);
    void onRefreshStudents().finally(() => {
      setRefreshingRanking(false);
      setNowTick(Date.now());
    });
  };

  const syncTimestampLabel = useMemo(() => {
    if (!lastSyncedAt) return 'Sincronizando...';
    const diffSec = Math.max(0, Math.floor((nowTick - lastSyncedAt.getTime()) / 1000));
    if (diffSec < 15) return 'Atualizado agora';
    if (diffSec < 60) return `Atualizado há ${diffSec}s`;
    const hh = String(lastSyncedAt.getHours()).padStart(2, '0');
    const mm = String(lastSyncedAt.getMinutes()).padStart(2, '0');
    return `Atualizado às ${hh}:${mm}`;
  }, [lastSyncedAt, nowTick]);

  const equippedClub = useMemo(
    () => getJerseyConfig(student.equippedJersey),
    [student.equippedJersey],
  );

  const accuracy =
    student.questionsAnswered > 0
      ? Math.round((student.questionsCorrect / student.questionsAnswered) * 100)
      : 0;

  const handleUpdateStudentWithPresence = async (updated: StudentProfile) => {
    updatePresenceAppearance(updated);
    await onUpdateStudent(updated);
  };

  const handleSaveSchool = () => {
    const trimmed = schoolInput.trim();
    if (!trimmed) return;
    void handleUpdateStudentWithPresence({
      ...student,
      school: trimmed,
    });
    setEditingSchool(false);
  };

  if (activeTab === 'praca') {
    return (
      <>
        <Suspense
          fallback={
            <ModeLoadingSplash
              label="Carregando Praça da Bandeira..."
              subtitle="Preparando cenário 3D de Bragança-PA"
            />
          }
        >
          <SocialPlaza3D
            student={student}
            allStudents={allStudents}
            onUpdateStudent={handleUpdateStudentWithPresence}
            onEnterGameMode={(mode) => onStartMode(mode, student.worldId, 'gold')}
            onOpenModes={() => setActiveTab('modalidades')}
            onOpenShop={() => setActiveTab('loja')}
            onOpenRanking={() => setActiveTab('ranking')}
            onOpenMultiplayer={() => setMultiplayerOpen(true)}
            onOpenMissions={() => setMissionsOpen(true)}
            onOpenWheel={() => setWheelOpen(true)}
            onLogout={onLogout}
          />
        </Suspense>

        {/* Modais: Roleta Diária, Missões Diárias & Títulos + Arena Multiplayer */}
        {wheelOpen && (
          <DailyWheelModal
            student={student}
            onUpdateStudent={async (updated) => {
              await handleUpdateStudentWithPresence(updated);
            }}
            onClose={() => setWheelOpen(false)}
          />
        )}

        <DailyMissionsModal
          isOpen={missionsOpen}
          student={student}
          onClose={() => setMissionsOpen(false)}
          onUpdateStudent={async (updated) => {
            await handleUpdateStudentWithPresence(updated);
          }}
        />

        <MultiplayerLobbyModal
          isOpen={multiplayerOpen}
          student={student}
          onClose={() => setMultiplayerOpen(false)}
          onStartMultiplayer={(session) => {
            setMultiplayerOpen(false);
            onStartMultiplayer(session);
          }}
        />
      </>
    );
  }

  const tabs: { id: StudentTab; label: string; short: string; icon: typeof Users }[] = [
    { id: 'praca', label: 'Praça 3D', short: 'Praça', icon: Users },
    { id: 'modalidades', label: 'Jogar', short: 'Jogar', icon: Gamepad2 },
    { id: 'loja', label: 'Vestiário', short: 'Vestiário', icon: ShoppingBag },
    { id: 'ranking', label: 'Ranking', short: 'Ranking', icon: Trophy },
  ];
  const auraLevel = Math.max(1, Math.floor((student.auraPower || 0) / 10) + 1);

  return (
    <div className="min-h-[100dvh] bg-slate-950 pb-[calc(76px+env(safe-area-inset-bottom))] text-slate-100 sm:pb-12">
      <header className="pt-safe sticky top-0 z-30 border-b border-slate-800/80 bg-slate-950/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          <BrandWordmark size="sm" />

          <nav
            aria-label="Seções"
            className="hidden items-center gap-1 rounded-2xl bg-slate-900 p-1 sm:flex"
          >
            {tabs.map((t) => {
              const Icon = t.icon;
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`flex h-10 items-center gap-2 rounded-xl px-3.5 text-sm font-semibold transition-colors ${
                    active ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {t.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2">
            <AudioSettingsButton
              compact
              className="flex h-10 items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900 px-3 text-slate-200 transition-colors hover:bg-slate-800"
            />
            <button
              type="button"
              onClick={onLogout}
              className="flex h-10 items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900 px-3 text-sm font-medium text-slate-200 transition-colors hover:bg-slate-800"
              aria-label="Sair ou trocar de conta"
            >
              <LogOut className="h-4 w-4 text-rose-300" />
              <span className="hidden md:inline">Trocar conta</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pt-4 sm:px-6 sm:pt-6">
        {activeTab === 'modalidades' && (
          <section className="mb-panel p-4 sm:p-5" aria-label="Seu perfil">
            <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
              <div className="flex min-w-0 items-center gap-3.5">
                <InitialAvatar
                  name={student.name}
                  size="lg"
                  color={equippedClub ? equippedClub.primary : student.avatarColor}
                  label={equippedClub ? equippedClub.shortTag : undefined}
                />
                <div className="min-w-0 flex-1">
                  <h1 className="truncate font-display text-2xl font-bold leading-tight text-white">
                    {student.name}
                  </h1>

                  {!editingSchool ? (
                    <div className="flex min-w-0 items-center gap-1 text-sm text-slate-300">
                      <span className="truncate">
                        {student.grade}, {student.school}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setSchoolInput(student.school);
                          setEditingSchool(true);
                        }}
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-800 hover:text-white"
                        aria-label="Editar escola"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : (
                    <div className="mt-1.5 flex items-center gap-1.5">
                      <input
                        type="text"
                        value={schoolInput}
                        onChange={(e) => setSchoolInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleSaveSchool();
                          if (e.key === 'Escape') setEditingSchool(false);
                        }}
                        maxLength={60}
                        aria-label="Nome da escola"
                        className="h-10 min-w-0 flex-1 rounded-xl border border-amber-300 bg-slate-950 px-3 text-white outline-none sm:max-w-64"
                        autoFocus
                      />
                      <button
                        type="button"
                        onClick={handleSaveSchool}
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-400 text-emerald-950 hover:bg-emerald-300"
                        aria-label="Salvar escola"
                      >
                        <Check className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingSchool(false)}
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700"
                        aria-label="Cancelar edição"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  )}

                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {student.equippedTitle && (
                      <span className="rounded-full bg-amber-300/15 px-2.5 py-0.5 text-xs font-semibold text-amber-200">
                        {student.equippedTitle}
                      </span>
                    )}
                    <span className="rounded-full bg-violet-400/15 px-2.5 py-0.5 text-xs font-semibold text-violet-200">
                      Aura nível {auraLevel}
                    </span>
                    {equippedClub && (
                      <span className="rounded-full bg-emerald-400/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-200">
                        Camisa {equippedClub.clubName}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <dl className="grid grid-cols-3 divide-x divide-slate-800 rounded-2xl bg-slate-950/70 py-2.5 md:min-w-[340px]">
                <div className="px-3 text-center">
                  <dt className="text-xs text-slate-400">XP</dt>
                  <dd className="font-display text-2xl font-bold tabular-nums text-emerald-300">
                    {student.xp}
                  </dd>
                </div>
                <div className="px-3 text-center">
                  <dt className="text-xs text-slate-400">BloxCoins</dt>
                  <dd className="flex items-center justify-center gap-1 font-display text-2xl font-bold tabular-nums text-amber-300">
                    <Coins className="h-4 w-4" />
                    {student.coins}
                  </dd>
                </div>
                <div className="px-3 text-center">
                  <dt className="text-xs text-slate-400">Acertos</dt>
                  <dd className="font-display text-2xl font-bold tabular-nums text-sky-300">
                    {accuracy}%
                  </dd>
                </div>
              </dl>
            </div>

            <div className="no-scrollbar -mx-4 mt-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0">
              <button
                type="button"
                onClick={() => setMultiplayerOpen(true)}
                className="mb-block mb-btn-acai flex h-11 shrink-0 items-center gap-2 rounded-xl px-4 text-sm font-semibold"
              >
                <Swords className="h-4 w-4" />
                Jogar com amigos
              </button>
              <button
                type="button"
                onClick={() => setMissionsOpen(true)}
                className="mb-block mb-btn-ghost flex h-11 shrink-0 items-center gap-2 rounded-xl px-4 text-sm font-semibold"
              >
                <Target className="h-4 w-4 text-amber-300" />
                Missões do dia
                {claimableMissions > 0 && (
                  <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-emerald-400 px-1.5 text-[11px] font-bold text-emerald-950">
                    {claimableMissions}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setWheelOpen(true)}
                className="mb-block mb-btn-ghost flex h-11 shrink-0 items-center gap-2 rounded-xl px-4 text-sm font-semibold"
              >
                <span aria-hidden="true">🎡</span>
                Roleta diária
              </button>
            </div>
          </section>
        )}

        {activeTab === 'modalidades' && (
          <div className="mt-5">
            <GameModeSelector
              student={student}
              onStartMode={onStartMode}
              onOpenMultiplayer={() => setMultiplayerOpen(true)}
            />
          </div>
        )}

        {activeTab === 'loja' && (
          <div>
            <Suspense
              fallback={
                <div className="mb-panel flex min-h-[360px] flex-col items-center justify-center gap-3 p-8 text-center">
                  <div className="h-10 w-10 animate-spin rounded-full border-4 border-slate-700 border-t-amber-300" />
                  <p className="font-display text-base font-bold text-white">
                    Abrindo o vestiário...
                  </p>
                </div>
              }
            >
              <AvatarShop3D student={student} onUpdateStudent={handleUpdateStudentWithPresence} />
            </Suspense>
          </div>
        )}

        {activeTab === 'ranking' && (
          <div>
            <LeaderboardPanel
              student={student}
              allStudents={allStudents}
              syncTimestampLabel={syncTimestampLabel}
              refreshing={refreshingRanking}
              onManualRefresh={handleManualRefreshRanking}
            />
          </div>
        )}
      </main>

      <nav
        aria-label="Seções"
        className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-slate-800 bg-slate-950/95 backdrop-blur-md sm:hidden"
      >
        <div className="grid grid-cols-4">
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                aria-current={active ? 'page' : undefined}
                className={`relative flex h-16 flex-col items-center justify-center gap-1 text-xs font-semibold transition-colors ${
                  active ? 'text-amber-300' : 'text-slate-400'
                }`}
              >
                {active && <span className="absolute top-0 h-1 w-10 rounded-b-full bg-amber-300" />}
                <Icon className="h-[22px] w-[22px]" />
                {t.short}
              </button>
            );
          })}
        </div>
      </nav>

      {wheelOpen && (
        <DailyWheelModal
          student={student}
          onUpdateStudent={async (updated) => {
            await handleUpdateStudentWithPresence(updated);
          }}
          onClose={() => setWheelOpen(false)}
        />
      )}

      <DailyMissionsModal
        isOpen={missionsOpen}
        student={student}
        onClose={() => setMissionsOpen(false)}
        onUpdateStudent={async (updated) => {
          await handleUpdateStudentWithPresence(updated);
        }}
      />

      <MultiplayerLobbyModal
        isOpen={multiplayerOpen}
        student={student}
        onClose={() => setMultiplayerOpen(false)}
        onStartMultiplayer={(session) => {
          setMultiplayerOpen(false);
          onStartMultiplayer(session);
        }}
      />
    </div>
  );
}
