import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Car,
  ChevronDown,
  Coins,
  Compass,
  Crosshair,
  Eye,
  Flame,
  Layers,
  type LucideIcon,
  Play,
  Ship,
  Swords,
  Target,
  Users,
  Waves,
  Zap,
} from 'lucide-react';
import { getWorldById, TOWER_DIFFICULTIES, WORLDS } from '../data/worlds';
import { GameModeType, StudentProfile, TowerDifficulty } from '../types/game';

interface GameModeSelectorProps {
  student: StudentProfile;
  initialMode?: GameModeType;
  onStartMode: (mode: GameModeType, worldId: number, difficulty: TowerDifficulty) => void;
  onOpenMultiplayer?: () => void;
}

interface ModeCard {
  id: GameModeType;
  title: string;
  topic: string;
  subtitle: string;
  mechanics: string[];
  color: string;
  ledge: string;
  ink: string;
  icon: LucideIcon;
  isNew?: boolean;
  /** Modos novos calculam moedas com regras próprias (não usam o valor por acerto do nível). */
  ownRewards?: boolean;
}

const MODE_CARDS: ModeCard[] = [
  {
    id: 'obby',
    title: 'Torre Obby',
    topic: 'Geometria, frações e equações',
    subtitle:
      'Suba a torre sobre a lava pulando de bloco em bloco e atravesse a ponte da resposta certa.',
    mechanics: [
      'Perguntas de geometria, frações, decimais e equações',
      'Checkpoint a cada andar e trampolins de impulso',
      'As perguntas não se repetem entre partidas',
    ],
    color: '#2bd47d',
    ledge: '#149152',
    ink: '#04281a',
    icon: Layers,
  },
  {
    id: 'survival',
    title: 'Arena Sobrevivência',
    topic: 'Porcentagem, proporção e médias',
    subtitle:
      'Nove pisos coloridos sobre a lava. Corra para o piso da resposta certa antes do tempo acabar.',
    mechanics: [
      'Problemas do dia a dia, regra de três, médias e potências',
      'Quando o tempo zera, os pisos errados caem',
      'Sobreviva às 8 ondas para ganhar o bônus máximo',
    ],
    color: '#ff9f43',
    ledge: '#c46a12',
    ink: '#2e1500',
    icon: Flame,
  },
  {
    id: 'turbo_race',
    title: 'Corrida da Tabuada',
    topic: 'Tabuada e cálculo mental',
    subtitle: 'Pista de 950 m com 8 portões. Escolha o portão certo rápido para ganhar turbo.',
    mechanics: [
      '1º ao 6º ano: contagem, as quatro operações e tabuada',
      '7º ao 9º ano: inteiros negativos, raízes e potências',
      'Cada acerto dá um turbo de 2,2×',
    ],
    color: '#4cc3ff',
    ledge: '#1a85bf',
    ink: '#00243a',
    icon: Zap,
  },
  {
    id: 'vehicle_rally',
    title: 'Rali de Kart',
    topic: 'Curvas e drift até Ajuruteua',
    subtitle: 'Corra pela PA-458 até a praia, com drift, rampas de salto e 8 portais de perguntas.',
    mechanics: [
      'Segure DRIFT nas curvas para carregar o mini-turbo',
      'Assistência de curva ligada para 1º ao 3º ano',
      'Desvie de lama e cones e salte nas rampas',
    ],
    color: '#ffc23d',
    ledge: '#c98a00',
    ink: '#2a1a00',
    icon: Car,
  },
  {
    id: 'penalty',
    title: 'Pênaltis da Matemática',
    topic: 'Futebol no Estádio do Caeté',
    subtitle: 'Vista a camisa do seu time e chute no alvo da resposta certa. Cada acerto é gol.',
    mechanics: [
      '8 cobranças contra um goleiro de verdade',
      'Toque no alvo do gol ou use os botões A, B e C',
      'Marque gols para ganhar o título Artilheiro do Caeté',
    ],
    color: '#34e0a1',
    ledge: '#16a06d',
    ink: '#02281a',
    icon: Target,
  },
  {
    id: 'caete_boat',
    title: 'Regata no Rio Caeté',
    topic: 'Cálculo mental no rio',
    subtitle: 'Pilote uma voadeira entre açaizeiros e manguezais até a orla de Bragança.',
    mechanics: [
      '8 trechos com boias A, B e C e 10 segundos para decidir',
      'Desvie de troncos e bancos de areia com o turbo de popa',
      'Complete a travessia para ganhar o título Comandante do Caeté',
    ],
    color: '#2ee6d0',
    ledge: '#13a393',
    ink: '#00302a',
    icon: Ship,
  },
  {
    id: 'rising_tide',
    title: 'A Maré Subiu!',
    topic: 'Múltiplos, frações e equações',
    subtitle:
      'A maré de Ajuruteua sobe em 7 segundos. Pule no trapiche da resposta certa antes da água chegar.',
    mechanics: [
      '6 ondas com 12 trapiches e placas de resposta',
      'Perguntas do seu ano escolar',
      '3 vidas. Ficar seco multiplica XP e BloxCoins',
    ],
    color: '#5fd4ff',
    ledge: '#2093c2',
    ink: '#00263a',
    icon: Waves,
    isNew: true,
    ownRewards: true,
  },
  {
    id: 'math_runner',
    title: 'Corredor Multiplicador',
    topic: 'Operações e estratégia',
    subtitle:
      'Lidere uma tropa de mini-robôs. Escolha o portão com a melhor conta e derrote o Golem Numérico.',
    mechanics: [
      '8 pares de portões com +, −, ×, ÷, % e potências',
      'Sua tropa cresce ou diminui a cada escolha',
      'Batalha final contra o Golem Numérico',
    ],
    color: '#b18cff',
    ledge: '#7a52d6',
    ink: '#1c0a40',
    icon: Zap,
    isNew: true,
    ownRewards: true,
  },
  {
    id: 'prop_hunt',
    title: 'Esconde-Esconde',
    topic: 'Contra robôs ou com amigos',
    subtitle:
      'Vire paneiro de açaí, cone ou banquinho na Vila de Bragança. Acerte perguntas para ganhar poderes.',
    mechanics: [
      'Jogue contra robôs ou crie uma sala com amigos',
      'Escondido: vire um objeto, fique parado e solte fumaça',
      'Pegador: investigue objetos e use o radar por 6 segundos',
    ],
    color: '#ff7ad9',
    ledge: '#c2409f',
    ink: '#3a0030',
    icon: Eye,
    isNew: true,
    ownRewards: true,
  },
  {
    id: 'treasure_hunt',
    title: 'Caça ao Tesouro',
    topic: 'Pistas e cadeados de 3 números',
    subtitle:
      'Use o detector de metais nas dunas de Ajuruteua, desenterre 5 baús e abra os cadeados.',
    mechanics: [
      'O detector muda de cor e apita mais perto do baú',
      'Cada cadeado tem 3 pistas de matemática',
      'Junte as 5 relíquias para o bônus máximo',
    ],
    color: '#ffb347',
    ledge: '#c47a12',
    ink: '#2e1800',
    icon: Compass,
    isNew: true,
    ownRewards: true,
  },
  {
    id: 'battle_royale',
    title: 'Batalha Royale',
    topic: 'Arena de laser com 10 jogadores',
    subtitle:
      'Paintball de energia na Ilha de Bragança. Acerte perguntas para ganhar escudo e disparo triplo.',
    mechanics: [
      '10 jogadores: amigos online e robôs completam a sala',
      'Mira automática e zona segura que encolhe a cada 25 s',
      'Cada acerto dá +50 de escudo e disparo triplo por 12 s',
    ],
    color: '#ff6b5b',
    ledge: '#c23a2c',
    ink: '#fff',
    icon: Crosshair,
    isNew: true,
    ownRewards: true,
  },
];

const DIFFICULTY_LABEL: Record<TowerDifficulty, string> = {
  bronze: 'Bronze',
  silver: 'Prata',
  gold: 'Ouro',
};

export function GameModeSelector({
  student,
  onStartMode,
  onOpenMultiplayer,
}: GameModeSelectorProps) {
  const [selectedWorldId, setSelectedWorldId] = useState<number>(student.worldId);
  const [selectedDifficulty, setSelectedDifficulty] = useState<TowerDifficulty>('gold');
  const [openDetails, setOpenDetails] = useState<GameModeType | null>(null);

  const selectedWorld = useMemo(() => getWorldById(selectedWorldId), [selectedWorldId]);
  const activeDiff = useMemo(
    () => TOWER_DIFFICULTIES.find((d) => d.id === selectedDifficulty) || TOWER_DIFFICULTIES[2],
    [selectedDifficulty],
  );
  const isOwnGrade = selectedWorld.id === student.worldId;
  const worldRowRef = useRef<HTMLDivElement>(null);

  // Mostra o ano do aluno na faixa de anos (no celular ele pode estar fora da tela)
  useEffect(() => {
    const row = worldRowRef.current;
    const active = row?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (row && active)
      row.scrollLeft = active.offsetLeft - row.clientWidth / 2 + active.clientWidth / 2;
  }, []);

  return (
    <div className="space-y-5">
      <section className="mb-panel p-4 sm:p-5" aria-labelledby="titulo-mundo">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <p className="text-sm text-slate-400">
            {isOwnGrade ? 'Seu ano escolar' : 'Revisão de outro ano'}
          </p>
          <p className="text-sm text-slate-400">{selectedWorld.grade}</p>
        </div>
        <h2
          id="titulo-mundo"
          className="mt-0.5 font-display text-2xl font-bold leading-tight text-white sm:text-3xl"
        >
          {selectedWorld.title}
        </h2>
        <p className="mt-1 max-w-2xl text-sm leading-relaxed text-slate-300">
          {selectedWorld.subtitle}
        </p>

        <div
          ref={worldRowRef}
          className="no-scrollbar relative -mx-4 mt-4 flex gap-1.5 overflow-x-auto px-4 sm:-mx-5 sm:px-5"
          role="group"
          aria-label="Ano das perguntas"
        >
          {WORLDS.map((w) => {
            const active = w.id === selectedWorldId;
            const own = w.id === student.worldId;
            return (
              <button
                key={w.id}
                type="button"
                onClick={() => setSelectedWorldId(w.id)}
                aria-pressed={active}
                className={`relative h-10 shrink-0 rounded-full px-4 text-sm font-semibold whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-amber-300 text-amber-950'
                    : 'bg-slate-950 text-slate-300 hover:text-white'
                }`}
              >
                {w.grade}
                {own && !active && (
                  <span
                    className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-amber-300"
                    aria-label="seu ano"
                  />
                )}
              </button>
            );
          })}
        </div>

        <div className="mt-4 border-t border-slate-800 pt-4">
          <p className="flex items-center gap-1.5 text-sm font-medium text-slate-200">
            <Coins className="h-4 w-4 text-amber-300" />
            Recompensa por acerto
          </p>
          <div
            className="mt-2 grid grid-cols-3 gap-2 sm:max-w-md"
            role="group"
            aria-label="Nível de recompensa"
          >
            {TOWER_DIFFICULTIES.map((diff) => {
              const active = diff.id === selectedDifficulty;
              return (
                <button
                  key={diff.id}
                  type="button"
                  onClick={() => setSelectedDifficulty(diff.id)}
                  aria-pressed={active}
                  className={`flex flex-col items-center justify-center rounded-2xl border-2 py-2 transition-colors ${
                    active
                      ? 'border-amber-300 bg-amber-300/10'
                      : 'border-slate-800 bg-slate-950 hover:border-slate-700'
                  }`}
                >
                  <span
                    className={`font-display text-base font-bold ${active ? 'text-white' : 'text-slate-300'}`}
                  >
                    {DIFFICULTY_LABEL[diff.id]}
                  </span>
                  <span className="text-xs font-semibold tabular-nums text-amber-300">
                    +{diff.coinsPerQuestion} moedas
                  </span>
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-[13px] text-slate-400">
            {activeDiff.stagesCount} etapas, mais {activeDiff.completionBonusCoins} moedas ao
            terminar.
          </p>
        </div>
      </section>

      {onOpenMultiplayer && (
        <section className="flex flex-col gap-3 rounded-[1.25rem] border border-violet-400/30 bg-violet-500/10 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div className="flex items-start gap-3">
            <span
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-violet-400 text-white"
              style={{ boxShadow: 'inset 0 -4px 0 rgba(0,0,0,0.2)' }}
            >
              <Users className="h-5 w-5" />
            </span>
            <div>
              <h3 className="font-display text-xl font-bold leading-tight text-white">
                Jogue com seus amigos
              </h3>
              <p className="mt-0.5 text-sm text-slate-300">
                Kart de 2 a 6 jogadores ou duelo 1 contra 1. Cada um responde perguntas do próprio
                ano.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenMultiplayer}
            className="mb-block mb-btn-acai flex h-12 shrink-0 items-center justify-center gap-2 rounded-xl px-5 font-display text-base font-bold"
          >
            <Swords className="h-4 w-4" />
            Criar ou entrar em sala
          </button>
        </section>
      )}

      <section aria-labelledby="titulo-modos">
        <h2 id="titulo-modos" className="font-display text-2xl font-bold text-white">
          Escolha o jogo
        </h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {MODE_CARDS.map((card) => {
            const Icon = card.icon;
            const open = openDetails === card.id;
            return (
              <article
                key={card.id}
                className="mb-panel flex flex-col p-4"
                style={{ boxShadow: `inset 0 4px 0 ${card.color}` }}
              >
                <div className="flex items-start gap-3">
                  <span
                    className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl"
                    style={{
                      background: card.color,
                      color: card.ink,
                      boxShadow: `inset 0 -4px 0 ${card.ledge}`,
                    }}
                  >
                    <Icon className="h-6 w-6" strokeWidth={2.4} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <h3 className="font-display text-xl font-bold leading-tight text-white">
                        {card.title}
                      </h3>
                      {card.isNew && (
                        <span className="rounded-full bg-emerald-400/15 px-2 py-0.5 text-[11px] font-bold text-emerald-300">
                          Novo
                        </span>
                      )}
                    </div>
                    <p className="text-[13px] text-slate-400">{card.topic}</p>
                  </div>
                </div>

                <p className="mt-3 text-sm leading-relaxed text-slate-300">{card.subtitle}</p>

                <button
                  type="button"
                  onClick={() => setOpenDetails(open ? null : card.id)}
                  aria-expanded={open}
                  className="mt-2 flex items-center gap-1 self-start rounded-lg py-1 text-[13px] font-semibold text-slate-300 hover:text-white"
                >
                  Como jogar
                  <ChevronDown
                    className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`}
                  />
                </button>
                {open && (
                  <ul className="mt-1 space-y-1.5 text-[13px] leading-snug text-slate-300">
                    {card.mechanics.map((m) => (
                      <li key={m} className="flex gap-2">
                        <span
                          className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full"
                          style={{ background: card.color }}
                        />
                        {m}
                      </li>
                    ))}
                  </ul>
                )}

                <div className="mt-auto flex items-center justify-between gap-3 pt-4">
                  {card.ownRewards ? (
                    <span className="text-[13px] text-slate-400">Moedas por desempenho</span>
                  ) : (
                    <span className="text-[13px] tabular-nums text-slate-400">
                      <span className="font-semibold text-amber-300">
                        +{activeDiff.coinsPerQuestion}
                      </span>{' '}
                      por acerto
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => onStartMode(card.id, selectedWorld.id, selectedDifficulty)}
                    className="mb-block flex h-12 items-center justify-center gap-2 rounded-xl px-6 font-display text-base font-bold"
                    style={
                      {
                        background: card.color,
                        color: card.ink,
                        '--ledge': card.ledge,
                      } as React.CSSProperties
                    }
                    aria-label={`Jogar ${card.title}`}
                  >
                    <Play className="h-4 w-4 fill-current" />
                    Jogar
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
