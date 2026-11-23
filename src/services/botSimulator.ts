import { GradeLevel, MultiplayerPlayerInfo } from '../types/game';

/**
 * Sistema Unificado de Bots Inteligentes de Bragança-PA (MathBlox Obby)
 *
 * Garante que nenhum aluno fique preso aguardando sala cheia em modos
 * competitivos/multiplayer (Kart PA-458, Duelo 1v1, Prop Hunt, Batalha Royale).
 * Se houver amigos humanos conectados, completa APENAS as vagas vazias.
 */

export const BRAGANCA_BOT_SCHOOLS: readonly string[] = [
  'IST',
  'Escola SESI Bragança',
  'CEJPII',
  'Escola Evolução',
  'Escola Lupama',
];

const BRAZILIAN_BOT_NAMES: readonly string[] = [
  'Lucas Silva',
  'Maria Clara',
  'Pedro Henrique',
  'Ana Luíza',
  'João Gabriel',
  'Sofia Mendes',
  'Mateus Costa',
  'Beatriz Rocha',
  'Enzo Oliveira',
  'Laura Ferreira',
  'Davi Souza',
  'Isabela Lima',
  'Cauã Pereira',
  'Manuela Alves',
  'Vitor Hugo',
  'Helena Castro',
  'Arthur Gomes',
  'Valentina Dias',
  'Bernardo Moraes',
  'Lívia Cardoso',
  'Heitor Barbosa',
  'Cecília Pinto',
  'Rafael Nunes',
  'Alice Monteiro',
];

const BOT_JERSEYS: readonly (string | null)[] = [
  'remo',
  'paysandu',
  'bragantino_pa',
  'flamengo',
  'corinthians',
  'palmeiras',
  'sao_paulo',
  'vasco',
  'bahia',
  'fortaleza',
  'fantasia_ninja',
  'fantasia_heroi',
  'fantasia_marujo',
  'fantasia_piloto_grau',
  'fantasia_cyber',
  'fantasia_skatista',
];

const BOT_HATS: readonly (string | null)[] = [
  'hat_capacete_grau',
  'hat_juliete',
  'hat_fone_gamer',
  'racer_helmet',
  'ninja_bandana',
  'crown',
  'cyber_glasses',
  'hat_marujada',
  'hat_palha',
  null,
  null,
];

const BOT_BACKS: readonly (string | null)[] = [
  'back_mochila_escolar',
  'back_asas_guara',
  'back_capa_heroi',
  'back_prancha_ajuruteua',
  'back_katana',
  null,
  null,
  null,
];

const BOT_AVATAR_COLORS: readonly string[] = [
  '#38bdf8',
  '#f43f5e',
  '#10b981',
  '#f59e0b',
  '#a855f7',
  '#06b6d4',
  '#ec4899',
  '#22c55e',
  '#6366f1',
  '#fb923c',
];

const GRADES_BY_WORLD: readonly GradeLevel[] = [
  '1º Ano',
  '2º Ano',
  '3º Ano',
  '4º Ano',
  '5º Ano',
  '6º Ano',
  '7º Ano',
  '8º Ano',
  '9º Ano',
];

function createSeededRng(seed: number): () => number {
  let s = (seed >>> 0) || 133791;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function isBotPlayer(player: Pick<MultiplayerPlayerInfo, 'id' | 'isBot'>): boolean {
  return Boolean(
    player.isBot ||
      player.id.startsWith('bot_') ||
      player.id === 'arena-bot-rival'
  );
}

/**
 * Gera perfis realistas de bots bragantinos com escolas reais, camisas de time,
 * chapéus e cores de avatar variadas.
 */
export function generateBragancaBots(
  count: number,
  referenceWorldId = 5,
  excludeNames: string[] = [],
  seed = Date.now()
): MultiplayerPlayerInfo[] {
  if (count <= 0) return [];
  const rand = createSeededRng(seed);
  const excludedSet = new Set(excludeNames.map((n) => n.trim().toLowerCase()));

  // Embaralha nomes de forma determinística
  const namePool = BRAZILIAN_BOT_NAMES.filter(
    (n) => !excludedSet.has(n.trim().toLowerCase())
  );
  for (let i = namePool.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [namePool[i], namePool[j]] = [namePool[j], namePool[i]];
  }

  const clampedRef = Math.max(1, Math.min(9, Math.round(referenceWorldId || 5)));
  const bots: MultiplayerPlayerInfo[] = [];
  const baseTs = Date.now();

  for (let i = 0; i < count; i++) {
    const name = namePool[i % namePool.length] || `Competidor ${i + 1}`;
    const worldOffset = Math.floor(rand() * 3) - 1; // -1, 0, +1 próximo da série do aluno
    const worldId = Math.max(1, Math.min(9, clampedRef + worldOffset));
    const grade = GRADES_BY_WORLD[worldId - 1] || '5º Ano';
    const school = BRAGANCA_BOT_SCHOOLS[Math.floor(rand() * BRAGANCA_BOT_SCHOOLS.length)];
    const avatarColor = BOT_AVATAR_COLORS[Math.floor(rand() * BOT_AVATAR_COLORS.length)];
    const equippedJersey = BOT_JERSEYS[Math.floor(rand() * BOT_JERSEYS.length)];
    const equippedHat = BOT_HATS[Math.floor(rand() * BOT_HATS.length)];
    const equippedBack = BOT_BACKS[Math.floor(rand() * BOT_BACKS.length)];

    bots.push({
      id: `bot_${seed}_${i}`,
      name,
      grade,
      worldId,
      school,
      avatarColor,
      equippedHat,
      equippedJersey,
      equippedBack,
      equippedAura: null,
      equippedTitle: null,
      isBot: true,
      ready: true,
      joinedAt: baseTs + 100 + i,
    });
  }

  return bots;
}

/**
 * Preserva todos os jogadores humanos conectados na sala e preenche APENAS
 * as vagas vazias restantes até `targetTotal` com bots realistas de Bragança.
 */
export function fillPlayersWithBots(
  existingPlayers: MultiplayerPlayerInfo[],
  targetTotal: number,
  referenceWorldId = 5,
  seed = Date.now()
): MultiplayerPlayerInfo[] {
  const humans = existingPlayers.filter((p) => !isBotPlayer(p)).slice(0, targetTotal);
  const missingCount = Math.max(0, targetTotal - humans.length);
  if (missingCount === 0) return humans;

  const bots = generateBragancaBots(
    missingCount,
    referenceWorldId,
    humans.map((h) => h.name),
    seed
  );
  return [...humans, ...bots];
}

// ============================================================================
// COMPORTAMENTO REALISTA POR MODO — 1. CORRIDA DE KART PA-458
// ============================================================================

export interface KartBotSimState {
  id: string;
  s: number;
  lateral: number;
  targetLateral: number;
  speed: number;
  basePace: number; // ~19.8..23.2 u/s (competitivo mas vencível!)
  nitroTimer: number;
  nextNitroIn: number;
  laneTimer: number;
  wobblePhase: number;
  finished: boolean;
  finishTime: number | null;
}

export function createKartBotSimState(
  id: string,
  slotIndex: number,
  startS: number,
  startLat: number,
  seed = 1337
): KartBotSimState {
  const rand = createSeededRng(seed + slotIndex * 971);
  // Diversifica ritmos: 1 bot rápido, intermediários e 1 mais tranquilo
  const paceSpread = [22.6, 21.7, 20.9, 20.3, 19.6];
  const basePace =
    (paceSpread[slotIndex % paceSpread.length] ?? 21.0) + (rand() - 0.5) * 0.9;

  return {
    id,
    s: startS,
    lateral: startLat,
    targetLateral: startLat,
    speed: 0,
    basePace,
    nitroTimer: 0,
    nextNitroIn: 5 + rand() * 7,
    laneTimer: 1.5 + rand() * 2.5,
    wobblePhase: rand() * Math.PI * 2,
    finished: false,
    finishTime: null,
  };
}

export function stepKartBot(
  sim: KartBotSimState,
  dt: number,
  elapsed: number,
  finishS: number,
  playerS: number,
  curvature: number,
  maxLateral = 6.2
): { s: number; lateral: number; speed: number; isNitro: boolean; finished: boolean } {
  if (sim.finished) {
    sim.speed = Math.max(0, sim.speed - dt * 14);
    sim.s += sim.speed * dt;
    return {
      s: sim.s,
      lateral: sim.lateral,
      speed: sim.speed,
      isNitro: false,
      finished: true,
    };
  }

  // Nitro ocasional (simula acerto nos portões matemáticos)
  if (sim.nitroTimer > 0) {
    sim.nitroTimer = Math.max(0, sim.nitroTimer - dt);
  } else {
    sim.nextNitroIn -= dt;
    if (sim.nextNitroIn <= 0) {
      sim.nitroTimer = 2.4 + Math.random() * 1.4;
      sim.nextNitroIn = 7.5 + Math.random() * 6.5;
    }
  }

  // Troca orgânica de faixas nas curvas e retas
  sim.laneTimer -= dt;
  if (sim.laneTimer <= 0) {
    sim.laneTimer = 2.0 + Math.random() * 2.8;
    const lanes = [-4.4, 0, 4.4];
    const apexBias = curvature > 0.002 ? -3.8 : curvature < -0.002 ? 3.8 : 0;
    const chosen = lanes[Math.floor(Math.random() * lanes.length)];
    sim.targetLateral = Math.max(
      -maxLateral,
      Math.min(maxLateral, chosen * 0.72 + apexBias * 0.28 + (Math.random() - 0.5) * 1.2)
    );
  }

  // Rubber-banding suave para manter disputas emocionantes mas vencíveis
  const gapToPlayer = playerS - sim.s; // >0 se o jogador estiver na frente
  let rubberFactor = 1.0;
  if (gapToPlayer > 48) {
    rubberFactor = 1.08; // acelera um pouco se ficar muito para trás
  } else if (gapToPlayer < -42) {
    rubberFactor = 0.89; // reduz um pouco se abrir vantagem grande demais
  }

  const organicWave = Math.sin(elapsed * 0.9 + sim.wobblePhase) * 1.15;
  const nitroBoost = sim.nitroTimer > 0 ? 1.28 : 1.0;
  const targetSpeed = Math.max(14.5, (sim.basePace + organicWave) * rubberFactor * nitroBoost);

  sim.speed += (targetSpeed - sim.speed) * Math.min(1, dt * 3.8);
  sim.s += sim.speed * dt;

  // Movimento lateral suave
  const latLerp = Math.min(1, dt * 2.4);
  sim.lateral += (sim.targetLateral - sim.lateral) * latLerp;

  if (sim.s >= finishS) {
    sim.s = finishS;
    sim.finished = true;
    sim.finishTime = elapsed;
  }

  return {
    s: sim.s,
    lateral: sim.lateral,
    speed: sim.speed,
    isNitro: sim.nitroTimer > 0,
    finished: sim.finished,
  };
}

// ============================================================================
// COMPORTAMENTO REALISTA POR MODO — 2. DUELO MATEMÁTICO 1v1
// ============================================================================

export interface DuelBotDecision {
  delayMs: number;
  willHit: boolean;
}

/**
 * Calibra tempo de resposta humano (3.5s a 8.5s) e taxa de acerto (65% a 80%)
 * conforme a série BNCC (`worldId`) do aluno.
 */
export function sampleDuelBotTurn(worldId: number): DuelBotDecision {
  const clampedWorld = Math.max(1, Math.min(9, Math.round(worldId || 5)));
  // Séries menores -> tempo um pouco mais gentil (5.0s–8.5s); séries maiores -> mais ágil (3.5s–7.4s)
  const minSec = clampedWorld <= 3 ? 5.0 : clampedWorld <= 6 ? 4.1 : 3.5;
  const maxSec = clampedWorld <= 3 ? 8.5 : clampedWorld <= 6 ? 7.9 : 7.3;
  const delayMs = Math.round((minSec + Math.random() * (maxSec - minSec)) * 1000);

  // Taxa de acerto equilibrada entre 65% e 80%
  const accuracy = 0.65 + ((clampedWorld - 1) / 8) * 0.15;
  const willHit = Math.random() < accuracy;

  return { delayMs, willHit };
}
