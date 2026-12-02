import { useEffect, useMemo, useRef, useState } from 'react';
import {
  KeyRound,
  Lock,
  Play,
  RefreshCw,
  Search,
  ShieldAlert,
  UserCheck,
  UserPlus,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { soundEngine } from '../audio/soundEngine';
import { AVATAR_COLOR_PALETTE } from '../data/shopItems';
import { ORDERED_GRADES } from '../data/worlds';
import { GradeLevel, StudentProfile } from '../types/game';
import { BrandWordmark, InitialAvatar, PinBoxes } from './ui';

interface AuthPortalProps {
  students: StudentProfile[];
  storageMode: 'supabase' | 'local';
  onRefreshStudents: () => Promise<void>;
  onLoginStudent: (
    studentId: string,
    enteredPin: string,
  ) => Promise<{ ok: boolean; error?: string }>;
  onRegisterStudent: (input: {
    name: string;
    school: string;
    grade: GradeLevel;
    pin: string;
    avatarColor: string;
  }) => Promise<void>;
  onEnterAdmin: () => void;
}

const GRADE_OPTIONS: GradeLevel[] = ORDERED_GRADES;

const SCHOOL_SUGGESTIONS = [
  'CEJPII',
  'IST',
  'Escola Evolução',
  'Escola SESI Bragança',
  'Escola Lupama',
];

export function AuthPortal({
  students,
  storageMode,
  onRefreshStudents,
  onLoginStudent,
  onRegisterStudent,
  onEnterAdmin,
}: AuthPortalProps) {
  const [studentTab, setStudentTab] = useState<'login' | 'register'>('login');
  const [audioSettings, setAudioSettings] = useState(() => soundEngine.getSettings());
  const [refreshingList, setRefreshingList] = useState(false);

  useEffect(() => {
    soundEngine.startBgm('plaza');
    return soundEngine.subscribe((next) => setAudioSettings(next));
  }, []);

  // Always pull fresh students directly from Supabase when AuthPortal opens
  useEffect(() => {
    let active = true;
    setRefreshingList(true);
    void onRefreshStudents().finally(() => {
      if (active) setRefreshingList(false);
    });
    return () => {
      active = false;
    };
  }, [onRefreshStudents]);

  const isMusicActive = !audioSettings.muted && audioSettings.bgmEnabled;

  const handleToggleMusic = () => {
    soundEngine.startBgm('plaza');
    const restoreVolume = audioSettings.bgmVolume > 0 ? {} : { bgmVolume: 55 };
    if (audioSettings.muted) {
      soundEngine.updateSettings({ muted: false, bgmEnabled: true, ...restoreVolume });
    } else if (!audioSettings.bgmEnabled) {
      soundEngine.updateSettings({ bgmEnabled: true, ...restoreVolume });
    } else {
      soundEngine.updateSettings({ bgmEnabled: false });
    }
  };

  const handleMusicVolumeChange = (val: number) => {
    soundEngine.startBgm('plaza');
    soundEngine.updateSettings({
      muted: false,
      bgmEnabled: val > 0,
      bgmVolume: Math.max(0, Math.min(100, Math.round(val))),
    });
  };

  // Sub-tab 1: Login existing student (NEVER pre-selects any student or pre-fills any PIN)
  const [gradeFilter, setGradeFilter] = useState<'Todos' | GradeLevel>('Todos');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  const [loginPin, setLoginPin] = useState('');
  const [loginError, setLoginError] = useState('');
  const [submittingLogin, setSubmittingLogin] = useState(false);
  const pinPanelRef = useRef<HTMLElement>(null);

  // Sub-tab 2: Open Registration (Novo Aluno)
  const [regName, setRegName] = useState('');
  const [regSchool, setRegSchool] = useState('');
  const [regGrade, setRegGrade] = useState<GradeLevel>('6º Ano');
  const [regPin, setRegPin] = useState('');
  const [regColor, setRegColor] = useState<string>(AVATAR_COLOR_PALETTE[0].hex);
  const [regError, setRegError] = useState('');
  const [submittingReg, setSubmittingReg] = useState(false);

  // Mode B: Teacher Restricted Modal (PIN 2026)
  const [showTeacherModal, setShowTeacherModal] = useState(false);
  const [teacherPin, setTeacherPin] = useState('');
  const [teacherError, setTeacherError] = useState('');

  const filteredStudents = useMemo(() => {
    return students.filter((s) => {
      if (gradeFilter !== 'Todos' && s.grade !== gradeFilter) return false;
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return (
        s.name.toLowerCase().includes(q) ||
        s.school.toLowerCase().includes(q) ||
        s.grade.toLowerCase().includes(q)
      );
    });
  }, [students, gradeFilter, searchQuery]);

  // Only resolves when the user explicitly clicked a student card (never auto-selects index 0 or latest updated_at)
  const selectedStudent = useMemo(
    () => (selectedStudentId ? students.find((s) => s.id === selectedStudentId) || null : null),
    [students, selectedStudentId],
  );

  const handleStudentLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStudent || submittingLogin) return;
    const cleanPin = loginPin.replace(/\D/g, '').slice(0, 4);
    if (cleanPin.length !== 4) {
      setLoginError('PIN incorreto');
      return;
    }
    setSubmittingLogin(true);
    setLoginError('');
    try {
      const result = await onLoginStudent(selectedStudent.id, cleanPin);
      if (!result.ok) {
        setLoginError(result.error || 'PIN incorreto');
        setLoginPin('');
      }
    } catch {
      setLoginError('Erro ao conectar à nuvem. Verifique sua internet e tente novamente.');
    } finally {
      setSubmittingLogin(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setRegError('');

    const cleanName = regName.trim();
    const cleanSchool = regSchool.trim();
    const cleanPin = regPin.replace(/\D/g, '').slice(0, 4);

    if (!cleanName) {
      setRegError('Informe o Nome do Aluno.');
      return;
    }
    if (!cleanSchool) {
      setRegError('Informe o nome do Colégio / Instituição.');
      return;
    }
    if (cleanPin.length !== 4) {
      setRegError('O PIN de acesso deve conter exatamente 4 dígitos numéricos.');
      return;
    }

    setSubmittingReg(true);
    try {
      await onRegisterStudent({
        name: cleanName,
        school: cleanSchool,
        grade: regGrade,
        pin: cleanPin,
        avatarColor: regColor,
      });
    } catch (err) {
      setRegError(
        err instanceof Error
          ? err.message
          : 'Não foi possível salvar seu cadastro. Verifique sua internet e tente novamente.',
      );
    } finally {
      setSubmittingReg(false);
    }
  };

  const handleVerifyTeacherPin = (e: React.FormEvent) => {
    e.preventDefault();
    if (teacherPin.trim() === '2026') {
      setTeacherError('');
      setShowTeacherModal(false);
      setTeacherPin('');
      onEnterAdmin();
    } else {
      setTeacherError('PIN Administrativo inválido.');
    }
  };

  return (
    <div className="mb-sky flex min-h-[100dvh] flex-col text-slate-100">
      <header className="pt-safe">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <BrandWordmark />

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-900/80 p-1 pr-1 sm:pr-3">
              <button
                type="button"
                onClick={handleToggleMusic}
                className={`flex h-9 w-9 items-center justify-center rounded-lg transition-colors ${
                  isMusicActive
                    ? 'bg-emerald-400/15 text-emerald-300 hover:bg-emerald-400/25'
                    : 'bg-slate-800 text-slate-400 hover:text-white'
                }`}
                aria-label={isMusicActive ? 'Desligar música' : 'Ligar música'}
                aria-pressed={isMusicActive}
              >
                {isMusicActive ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
              </button>
              <input
                type="range"
                min={0}
                max={100}
                value={isMusicActive ? Math.round(audioSettings.bgmVolume) : 0}
                onChange={(e) => handleMusicVolumeChange(Number(e.target.value))}
                aria-label="Volume da música"
                className="hidden h-1.5 w-20 cursor-pointer accent-amber-300 sm:block"
              />
            </div>

            <button
              type="button"
              onClick={() => {
                setTeacherPin('');
                setTeacherError('');
                setShowTeacherModal(true);
              }}
              className="flex h-11 items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900/80 px-3 text-sm font-medium text-slate-300 transition-colors hover:border-slate-700 hover:text-white"
            >
              <Lock className="h-4 w-4" />
              <span>Professor</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 pb-10 pt-4 sm:px-6 sm:pt-8">
        <div className="max-w-xl">
          <h1 className="font-display text-[2.1rem] font-extrabold leading-[1.05] text-white sm:text-5xl">
            {studentTab === 'login' ? 'Quem vai jogar hoje?' : 'Crie seu jogador'}
          </h1>
          <p className="mt-2 text-[15px] leading-relaxed text-slate-300 sm:text-base">
            {studentTab === 'login'
              ? 'Toque no seu nome, digite seu PIN e entre na Praça da Bandeira.'
              : 'Leva menos de um minuto. Você começa com 50 BloxCoins para gastar no vestiário.'}
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Entrar ou criar conta"
          className="mt-5 grid w-full max-w-sm grid-cols-2 gap-1 rounded-2xl border border-slate-800 bg-slate-900/80 p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={studentTab === 'login'}
            onClick={() => setStudentTab('login')}
            className={`flex h-11 items-center justify-center gap-2 rounded-xl text-sm font-semibold transition-colors ${
              studentTab === 'login' ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            <UserCheck className="h-4 w-4" />
            Já tenho conta
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={studentTab === 'register'}
            onClick={() => setStudentTab('register')}
            className={`flex h-11 items-center justify-center gap-2 rounded-xl text-sm font-semibold transition-colors ${
              studentTab === 'register'
                ? 'bg-slate-700 text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <UserPlus className="h-4 w-4" />
            Criar conta
          </button>
        </div>

        {studentTab === 'login' && (
          <div className="mt-6 grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start lg:gap-6">
            <section className="mb-panel min-w-0 p-3.5 sm:p-5" aria-labelledby="lista-alunos">
              <div className="flex items-center justify-between gap-2">
                <h2 id="lista-alunos" className="font-display text-lg font-bold text-white">
                  Alunos{' '}
                  <span className="font-sans text-sm font-medium text-slate-400">
                    {filteredStudents.length}
                  </span>
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setRefreshingList(true);
                    void onRefreshStudents().finally(() => setRefreshingList(false));
                  }}
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-800 hover:text-white"
                  aria-label="Atualizar lista de alunos"
                >
                  <RefreshCw
                    className={`h-4 w-4 ${refreshingList ? 'animate-spin text-amber-300' : ''}`}
                  />
                </button>
              </div>

              <div className="relative mt-3">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  name="busca_nome_aluno"
                  autoComplete="off"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar pelo nome ou escola"
                  className="h-12 w-full rounded-xl border border-slate-800 bg-slate-950 pl-10 pr-3 text-white outline-none placeholder:text-slate-500 focus:border-amber-300"
                />
              </div>

              <div className="no-scrollbar -mx-3.5 mt-3 flex gap-1.5 overflow-x-auto px-3.5 sm:-mx-5 sm:px-5">
                {(['Todos', ...GRADE_OPTIONS] as const).map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setGradeFilter(g)}
                    aria-pressed={gradeFilter === g}
                    className={`h-9 shrink-0 rounded-full px-3.5 text-[13px] font-semibold whitespace-nowrap transition-colors ${
                      gradeFilter === g
                        ? 'bg-amber-300 text-amber-950'
                        : 'bg-slate-950 text-slate-300 hover:text-white'
                    }`}
                  >
                    {g}
                  </button>
                ))}
              </div>

              <div className="mt-3 grid max-h-[46dvh] gap-2 overflow-y-auto overscroll-contain pr-0.5 sm:grid-cols-2 lg:max-h-[440px]">
                {filteredStudents.length === 0 && (
                  <div className="col-span-full rounded-2xl border border-dashed border-slate-700 p-5 text-center">
                    <p className="text-sm font-semibold text-slate-200">Nenhum aluno encontrado</p>
                    <p className="mt-1 text-[13px] text-slate-400">
                      Confira a busca ou{' '}
                      <button
                        type="button"
                        onClick={() => setStudentTab('register')}
                        className="font-semibold text-amber-300 underline-offset-2 hover:underline"
                      >
                        crie sua conta
                      </button>
                      .
                    </p>
                  </div>
                )}
                {filteredStudents.map((stu) => {
                  const isSelected = selectedStudent?.id === stu.id;
                  return (
                    <button
                      key={stu.id}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => {
                        setSelectedStudentId(stu.id);
                        setLoginPin('');
                        setLoginError('');
                        if (window.matchMedia('(max-width: 1023px)').matches) {
                          window.setTimeout(() => {
                            pinPanelRef.current?.scrollIntoView({
                              behavior: 'smooth',
                              block: 'center',
                            });
                          }, 60);
                        }
                      }}
                      className={`flex min-h-[64px] items-center gap-3 rounded-2xl border-2 px-3 py-2 text-left transition-colors ${
                        isSelected
                          ? 'border-amber-300 bg-amber-300/10'
                          : 'border-transparent bg-slate-950/70 hover:border-slate-700'
                      }`}
                    >
                      <InitialAvatar name={stu.name} color={stu.avatarColor} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold text-white">{stu.name}</span>
                        <span className="block truncate text-[13px] text-slate-400">
                          {stu.grade}, {stu.school}
                        </span>
                      </span>
                      <span className="shrink-0 text-[13px] font-semibold tabular-nums text-amber-300">
                        {stu.xp} XP
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            <section
              ref={pinPanelRef}
              className="mb-panel scroll-mt-4 p-4 sm:p-5 lg:sticky lg:top-6"
            >
              <form onSubmit={handleStudentLogin} autoComplete="off">
                {selectedStudent ? (
                  <div className="flex items-center gap-3">
                    <InitialAvatar
                      name={selectedStudent.name}
                      color={selectedStudent.avatarColor}
                      size="lg"
                    />
                    <div className="min-w-0">
                      <p className="text-[13px] text-slate-400">Entrando como</p>
                      <h3 className="truncate font-display text-xl font-bold leading-tight text-white">
                        {selectedStudent.name}
                      </h3>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center gap-3">
                    <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border-2 border-dashed border-slate-700 text-slate-500">
                      <UserCheck className="h-6 w-6" />
                    </span>
                    <p className="text-[15px] text-slate-300">
                      Escolha seu nome na lista para digitar o PIN.
                    </p>
                  </div>
                )}

                <label
                  htmlFor="pin_acesso_aluno"
                  className="mt-5 flex items-center gap-1.5 text-sm font-medium text-slate-300"
                >
                  <KeyRound className="h-4 w-4 text-amber-300" />
                  Seu PIN de 4 números
                </label>
                <div className="mt-2">
                  <PinBoxes
                    id="pin_acesso_aluno"
                    name="pin_acesso_aluno"
                    label="PIN de 4 números"
                    value={loginPin}
                    disabled={!selectedStudent}
                    invalid={Boolean(loginError)}
                    onChange={(next) => {
                      setLoginError('');
                      setLoginPin(next);
                    }}
                  />
                </div>

                {loginError && (
                  <p role="alert" className="mt-2.5 text-sm font-medium text-rose-300">
                    {loginError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={!selectedStudent || loginPin.length !== 4 || submittingLogin}
                  className="mb-block mb-btn-manga mt-5 flex h-14 w-full items-center justify-center gap-2 rounded-2xl font-display text-lg font-extrabold"
                >
                  <Play className="h-5 w-5 fill-current" />
                  {submittingLogin ? 'Conferindo PIN...' : 'Jogar'}
                </button>

                <p className="mt-4 text-center text-[13px] text-slate-400">
                  Seu nome não está na lista?{' '}
                  <button
                    type="button"
                    onClick={() => setStudentTab('register')}
                    className="font-semibold text-amber-300 underline-offset-2 hover:underline"
                  >
                    Criar conta
                  </button>
                </p>
              </form>
            </section>
          </div>
        )}

        {studentTab === 'register' && (
          <form onSubmit={handleRegisterSubmit} className="mb-panel mt-6 max-w-xl p-4 sm:p-6">
            <div className="flex items-center gap-3 border-b border-slate-800 pb-4">
              <InitialAvatar name={regName || 'A'} color={regColor} size="lg" />
              <div className="min-w-0">
                <p className="truncate font-display text-xl font-bold text-white">
                  {regName.trim() || 'Seu nome aqui'}
                </p>
                <p className="truncate text-[13px] text-slate-400">
                  {regGrade}
                  {regSchool.trim() ? `, ${regSchool.trim()}` : ''}
                </p>
              </div>
            </div>

            <div className="mt-5 space-y-5">
              <div>
                <label htmlFor="reg_nome" className="block text-sm font-medium text-slate-200">
                  Nome ou apelido
                </label>
                <input
                  id="reg_nome"
                  type="text"
                  required
                  maxLength={40}
                  value={regName}
                  onChange={(e) => setRegName(e.target.value)}
                  placeholder="Como você quer aparecer no ranking"
                  className="mt-1.5 h-12 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 text-white outline-none placeholder:text-slate-500 focus:border-amber-300"
                />
              </div>

              <div>
                <label htmlFor="reg_escola" className="block text-sm font-medium text-slate-200">
                  Escola
                </label>
                <input
                  id="reg_escola"
                  type="text"
                  required
                  maxLength={60}
                  value={regSchool}
                  onChange={(e) => setRegSchool(e.target.value)}
                  placeholder="Digite ou escolha abaixo"
                  className="mt-1.5 h-12 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 text-white outline-none placeholder:text-slate-500 focus:border-amber-300"
                />
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {SCHOOL_SUGGESTIONS.map((sch) => (
                    <button
                      key={sch}
                      type="button"
                      onClick={() => setRegSchool(sch)}
                      aria-pressed={regSchool === sch}
                      className={`h-8 rounded-full px-3 text-[13px] transition-colors ${
                        regSchool === sch
                          ? 'bg-amber-300 font-semibold text-amber-950'
                          : 'bg-slate-950 text-slate-300 hover:text-white'
                      }`}
                    >
                      {sch}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label htmlFor="reg_serie" className="block text-sm font-medium text-slate-200">
                  Ano escolar
                </label>
                <select
                  id="reg_serie"
                  value={regGrade}
                  onChange={(e) => setRegGrade(e.target.value as GradeLevel)}
                  className="mt-1.5 h-12 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 text-white outline-none focus:border-amber-300"
                >
                  {GRADE_OPTIONS.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="pin_cadastro_aluno"
                  className="block text-sm font-medium text-slate-200"
                >
                  Crie um PIN de 4 números
                </label>
                <p className="text-[13px] text-slate-400">
                  Você vai usar sempre que entrar. Não conte para ninguém.
                </p>
                <div className="mt-2">
                  <PinBoxes
                    id="pin_cadastro_aluno"
                    name="pin_cadastro_aluno"
                    label="Crie um PIN de 4 números"
                    value={regPin}
                    onChange={setRegPin}
                  />
                </div>
              </div>

              <fieldset>
                <legend className="text-sm font-medium text-slate-200">Cor do avatar</legend>
                <div className="mt-2 grid grid-cols-8 gap-2">
                  {AVATAR_COLOR_PALETTE.map((color) => {
                    const active = regColor === color.hex;
                    return (
                      <button
                        key={color.hex}
                        type="button"
                        onClick={() => setRegColor(color.hex)}
                        aria-label={color.name}
                        aria-pressed={active}
                        className={`aspect-square w-full rounded-xl transition-transform ${
                          active
                            ? 'scale-110 ring-[3px] ring-white'
                            : 'opacity-85 hover:opacity-100'
                        }`}
                        style={{
                          backgroundColor: color.hex,
                          boxShadow: 'inset 0 -3px 0 rgba(0,0,0,0.22)',
                        }}
                      />
                    );
                  })}
                </div>
              </fieldset>

              {regError && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-400/40 bg-rose-500/10 px-3.5 py-2.5 text-sm font-medium text-rose-200"
                >
                  {regError}
                </div>
              )}

              <button
                type="submit"
                disabled={submittingReg}
                className="mb-block mb-btn-manga flex h-14 w-full items-center justify-center gap-2 rounded-2xl font-display text-lg font-extrabold"
              >
                <UserPlus className="h-5 w-5" />
                {submittingReg ? 'Criando conta...' : 'Criar conta e jogar'}
              </button>
            </div>
          </form>
        )}
      </main>

      <footer className="pb-safe">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2 px-4 py-4 text-[13px] text-slate-500 sm:px-6">
          <span>Progresso salvo {storageMode === 'supabase' ? 'na nuvem' : 'neste aparelho'}</span>
          <span>Feito em Bragança, PA</span>
        </div>
      </footer>

      {showTeacherModal && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/80 p-3 backdrop-blur-sm sm:items-center sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowTeacherModal(false);
          }}
        >
          <form
            onSubmit={handleVerifyTeacherPin}
            role="dialog"
            aria-modal="true"
            aria-labelledby="titulo-professor"
            className="mb-panel w-full max-w-sm p-5 shadow-2xl pb-[max(1.25rem,env(safe-area-inset-bottom))]"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldAlert className="h-5 w-5 text-amber-300" />
                <h3 id="titulo-professor" className="font-display text-xl font-bold text-white">
                  Área do professor
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowTeacherModal(false)}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white"
                aria-label="Fechar"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <p className="mt-2 text-sm text-slate-400">
              Digite o PIN administrativo para gerenciar alunos, turmas e pontuações.
            </p>

            <input
              name="pin_admin_professor"
              type="password"
              inputMode="numeric"
              maxLength={6}
              autoComplete="new-password"
              aria-label="PIN administrativo"
              value={teacherPin}
              onChange={(e) => {
                setTeacherError('');
                setTeacherPin(e.target.value.replace(/\D/g, ''));
              }}
              placeholder="••••"
              autoFocus
              className="mt-4 h-14 w-full rounded-xl border border-slate-700 bg-slate-950 px-4 text-center text-2xl font-bold tracking-[0.35em] text-white outline-none focus:border-amber-300"
            />

            {teacherError && (
              <p role="alert" className="mt-2 text-sm font-medium text-rose-300">
                {teacherError}
              </p>
            )}

            <div className="mt-5 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setShowTeacherModal(false)}
                className="h-12 rounded-xl border border-slate-700 bg-slate-800 text-sm font-semibold text-slate-200 hover:bg-slate-700"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="mb-block mb-btn-manga h-12 rounded-xl font-display text-base font-extrabold"
              >
                Abrir painel
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
