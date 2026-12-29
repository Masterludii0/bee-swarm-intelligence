import type {
  Bee,
  HiveCell,
  HiveColor,
  HiveCombo,
  HiveEntry,
  HiveStats,
  Loadout,
  OptimizerChange,
  OptimizerObjective,
  OptimizerRequest,
  OptimizerResult,
} from "./types.ts";
import { HIVE_GRID_WIDTH } from "./combos.ts";
import { expectedHitDamage, round } from "./formulas.ts";
import { HIVE_PRESETS, REFERENCE_FIELDS } from "./presets.ts";
import {
  DEFAULT_LOADOUT,
  computeBeeStats,
  computeHiveStats,
  fieldPollenFactor,
  type GameData,
} from "./stats.ts";

/**
 * Budgets de recherche (déterministes).
 * Le budget total est volontairement borné pour que l'API reste interactive.
 */
const MAX_EVALUATIONS = 6500;
const MAX_GREEDY_PASSES = 2;
const MAX_SWAP_PASSES = 2;
const MAX_COMBO_SEEDS = 40;
const MAX_REFINED_SEEDS = 2;
const MAX_ATTRIBUTION_CHANGES = 40;

interface EvalOutput {
  score: number;
  components: Record<string, number>;
  stats: HiveStats;
}

interface SearchState {
  ids: (string | null)[];
  counts: Record<string, number>;
  ev: EvalOutput;
  score: number;
}

function cellsFromIds(ids: (string | null)[]): HiveCell[] {
  return ids.map((beeId, i) => ({
    c: (i % HIVE_GRID_WIDTH) + 1,
    r: Math.floor(i / HIVE_GRID_WIDTH) + 1,
    beeId,
    gifted: !!beeId,
    level: 1,
    mutation: null,
  }));
}

function countsOf(ids: (string | null)[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const id of ids) if (id) out[id] = (out[id] ?? 0) + 1;
  return out;
}

function scoreObjective(objective: OptimizerObjective, c: Record<string, number>): number {
  const g = Math.log1p(c.gatherPerSecond);
  const v = Math.log1p(c.convertPerSecond);
  const cap = Math.log1p(c.capacity);
  const atk = Math.log1p(c.expectedAttackWave);
  const combos = Math.log1p(c.activeCombos);
  const bagValue = Math.log1p(c.bagHoneyValue);
  switch (objective) {
    case "pollen":
      return 0.55 * g + 0.25 * cap + 0.15 * bagValue + 0.05 * combos;
    case "capacity":
      return 0.70 * cap + 0.20 * g + 0.10 * combos;
    case "attack":
      return 0.75 * atk + 0.15 * Math.log1p(c.lootLuckPct) + 0.10 * combos;
    case "balanced":
      return 0.28 * g + 0.22 * v + 0.2 * cap + 0.2 * atk + 0.1 * combos;
    case "honey":
    default:
      return 0.40 * g + 0.35 * v + 0.20 * bagValue + 0.05 * combos;
  }
}

function fieldSpecific(stats: HiveStats, fieldId: string): number {
  const map = stats.pollen.fieldFactors;
  if (map[fieldId] !== undefined) return map[fieldId];
  if (fieldId === "pine-tree-forest" && map["pine-tree"] !== undefined) return map["pine-tree"];
  if (fieldId.endsWith("-patch") && map[fieldId.slice(0, -"-patch".length)] !== undefined) return map[fieldId.slice(0, -"-patch".length)];
  return 1;
}

function beeIdentities(bee: Bee): string[] {
  const name = bee.name.toLowerCase();
  const bare = name.replace(/\s+bee$/, "");
  return [bee.id.toLowerCase(), name, bare, `${bare} bee`];
}

/**
 * Optimiseur par recherche locale multi-départ.
 *
 * 1. Montée gloutonne par emplacement (coordinate ascent) sur la ruche de départ ;
 * 2. Échanges de positions (2-opt par paires) : à composition constante, les échanges
 *    peuvent activer des Hive Combos ou en défaire de mauvais ;
 * 3. Amorces « combos » : pour chaque Hive Combo compatible avec la couleur, les candidats
 *    et les contraintes, on force les abeilles du combo aux positions exactes sur la
 *    meilleure ruche courante, puis on affine les meilleures amorces avec les étapes 1–2.
 *
 * Le résultat est le meilleur état rencontré (la ruche de départ est toujours incluse, le
 * score ne peut donc pas se dégrader). Ce n'est PAS un optimum global : la recherche reste
 * heuristique et bornée par un budget d'évaluations.
 */
export function optimizeHive(req: OptimizerRequest, data: GameData): OptimizerResult {
  const color: HiveColor = req.color ?? "Mixed";
  const objective: OptimizerObjective = req.objective ?? "honey";
  const preset = HIVE_PRESETS.find((p) => p.color === color) ?? HIVE_PRESETS[0];
  const slots = Math.max(1, Math.min(50, Math.round(req.slots ?? preset.slots)));
  const level = Math.max(1, Math.min(25, Math.round(req.level ?? 15)));
  const giftedAll = req.giftedAll !== false;
  // Un stuff explicitement fourni (UI, snapshot joueur, outil) est utilisé tel quel : on ne
  // complète pas silencieusement avec le stuff du preset. Sans stuff fourni, le preset s'applique.
  const loadout: Loadout = req.loadout !== undefined ? { ...req.loadout } : { ...(preset.loadout ?? DEFAULT_LOADOUT) };
  const allowEvents = req.allowEvents !== false;
  const maxPerType = Math.max(0, Math.floor(req.maxPerType ?? 0));
  const gridRows = Math.max(5, Math.ceil(slots / HIVE_GRID_WIDTH));
  const beeById = new Map(data.bees.map((b) => [b.id, b]));
  const eventBeeIds = new Set(data.bees.filter((b) => b.event).map((b) => b.id));
  const field = data.fields.find((f) => f.id === REFERENCE_FIELDS[color]) ?? null;
  /**
   * Contrainte de jeu : chaque abeille Event (Bear, Cobalt, Crimson, Digital, Festive, Gummy,
   * Photon, Puppy, Tabby, Vicious, Windy) est unique — une seule copie par ruche, quel que soit
   * maxPerType (BSSwiki Event Bees, 28 déc. 2026 : « Each hive may hold at most one copy of any
   * given Event bee »). Les autres types restent limités par maxPerType (0 = illimité).
   */
  const limitFor = (beeId: string): number => (eventBeeIds.has(beeId) ? 1 : maxPerType);

  // Candidats valides.
  let candidates: string[];
  if (req.candidates && req.candidates.length > 0) {
    candidates = [...new Set(req.candidates)].filter((id) => beeById.has(id));
  } else {
    candidates = data.bees.filter((b) => allowEvents || !b.event).map((b) => b.id);
  }
  if (candidates.length === 0) candidates = data.bees.map((b) => b.id);
  const candidateSet = new Set(candidates);

  // Ruche de départ : ruche fournie par le joueur, sinon preset de la couleur.
  const beforeIds: (string | null)[] = new Array(slots).fill(null);
  if (req.currentHive && req.currentHive.length > 0) {
    req.currentHive.slice(0, slots).forEach((id, i) => {
      if (beeById.has(id)) beforeIds[i] = id;
    });
  } else {
    const startList: string[] = [];
    for (const b of preset.bees) {
      for (let i = 0; i < b.count; i++) startList.push(b.id);
    }
    startList.slice(0, slots).forEach((id, i) => {
      if (beeById.has(id)) beforeIds[i] = id;
    });
  }

  let evaluations = 0;
  let iterations = 0;
  let budgetExhausted = false;

  const evaluateRaw = (ids: (string | null)[]): EvalOutput => {
    evaluations++;
    const baseCells = cellsFromIds(ids);
    const entries: HiveEntry[] = baseCells
      .filter((c) => c.beeId)
      .map((c) => ({ beeId: c.beeId!, gifted: giftedAll, level, mutation: null, c: c.c, r: c.r }));
    const stats = computeHiveStats(entries, loadout, data, { slots, gridRows });
    let gatherPerSecond = 0;
    let convertPerSecond = 0;
    let attackSum = 0;
    for (const e of entries) {
      const bee = beeById.get(e.beeId);
      if (!bee) continue;
      const bs = computeBeeStats(bee, e, stats, data, { field, applyColorBonus: true });
      const colorFactor =
        bee.color === "Blue" ? stats.pollen.blueFactor : bee.color === "Red" ? stats.pollen.redFactor : stats.pollen.whiteFactor;
      const fieldFactor = field ? fieldSpecific(stats, field.id) : 1;
      gatherPerSecond += bs.gather.perSecond * stats.pollen.globalFactor * colorFactor * fieldFactor;
      convertPerSecond += bs.convert.perSecond * bs.convert.atHiveFactor * (stats.conversion.honeyPerPollenPct / 100);
      attackSum += bs.attack;
    }
    const expectedAttackWave = expectedHitDamage(
      attackSum,
      stats.combat.criticalChancePct,
      stats.combat.criticalPowerPct,
      stats.combat.superCritChancePct,
      stats.combat.superCritPowerPct,
    );
    const bagHoneyValue =
      stats.capacity.total *
      (field ? fieldPollenFactor(stats, field) : stats.pollen.globalFactor) *
      (stats.conversion.honeyPerPollenPct / 100);
    const components: Record<string, number> = {
      gatherPerSecond,
      convertPerSecond,
      capacity: stats.capacity.total,
      bagHoneyValue,
      expectedAttackWave,
      criticalChancePct: stats.combat.criticalChancePct,
      criticalPowerPct: stats.combat.criticalPowerPct,
      lootLuckPct: stats.combat.lootLuckPct,
      activeCombos: stats.activeCombos.length,
      giftedCount: stats.giftedCount,
    };
    return { score: scoreObjective(objective, components), components, stats };
  };

  const makeState = (ids: (string | null)[]): SearchState => {
    const ev = evaluateRaw(ids);
    return { ids: [...ids], counts: countsOf(ids), ev, score: ev.score };
  };

  const budgetLeft = (reserve = 0): boolean => evaluations < MAX_EVALUATIONS - reserve;

  /** Montée gloutonne : pour chaque emplacement, essaie tous les candidats et garde le meilleur. */
  const greedyPasses = (st: SearchState, passes: number, reserve: number): number => {
    let performed = 0;
    for (let pass = 0; pass < passes; pass++) {
      if (!budgetLeft(reserve)) {
        budgetExhausted = true;
        break;
      }
      iterations++;
      performed++;
      let changed = false;
      for (let slot = 0; slot < slots; slot++) {
        if (!budgetLeft(reserve)) {
          budgetExhausted = true;
          break;
        }
        const currentBee = st.ids[slot];
        let bestBee = currentBee;
        let bestState: { score: number; ev: EvalOutput } | null = null;
        for (const candidate of candidates) {
          if (candidate === currentBee) continue;
          const limit = limitFor(candidate);
          if (limit > 0 && (st.counts[candidate] ?? 0) >= limit) continue;
          if (!budgetLeft(reserve)) {
            budgetExhausted = true;
            break;
          }
          st.ids[slot] = candidate;
          const ev = evaluateRaw(st.ids);
          st.ids[slot] = currentBee;
          if (ev.score > st.score + 1e-9 && (!bestState || ev.score > bestState.score)) {
            bestState = { score: ev.score, ev };
            bestBee = candidate;
          }
        }
        if (bestBee !== currentBee && bestState) {
          if (currentBee) st.counts[currentBee] = Math.max(0, (st.counts[currentBee] ?? 1) - 1);
          st.ids[slot] = bestBee;
          if (bestBee) st.counts[bestBee] = (st.counts[bestBee] ?? 0) + 1;
          st.ev = bestState.ev;
          st.score = bestState.score;
          changed = true;
        }
      }
      if (!changed) break;
    }
    return performed;
  };

  /** Échanges de positions (2-opt) : conserve la composition, change les positions pour les combos. */
  const swapPasses = (st: SearchState, passes: number, reserve: number): number => {
    let performed = 0;
    for (let pass = 0; pass < passes; pass++) {
      if (!budgetLeft(reserve)) {
        budgetExhausted = true;
        break;
      }
      iterations++;
      performed++;
      let bestI = -1;
      let bestJ = -1;
      let bestScore = st.score;
      let bestEv: EvalOutput | null = null;
      outer: for (let i = 0; i < slots; i++) {
        for (let j = i + 1; j < slots; j++) {
          if (st.ids[i] === st.ids[j]) continue;
          if (!budgetLeft(reserve)) {
            budgetExhausted = true;
            break outer;
          }
          const tmp = st.ids[i];
          st.ids[i] = st.ids[j];
          st.ids[j] = tmp;
          const ev = evaluateRaw(st.ids);
          st.ids[j] = st.ids[i];
          st.ids[i] = tmp;
          if (ev.score > bestScore + 1e-9) {
            bestScore = ev.score;
            bestI = i;
            bestJ = j;
            bestEv = ev;
          }
        }
      }
      if (bestI >= 0 && bestJ >= 0 && bestEv) {
        const tmp = st.ids[bestI];
        st.ids[bestI] = st.ids[bestJ];
        st.ids[bestJ] = tmp;
        st.ev = bestEv;
        st.score = bestScore;
      } else {
        break;
      }
    }
    return performed;
  };

  // --- 1. Point de départ : ruche fournie ou preset.
  const initialIds = [...beforeIds];
  const initial = makeState(initialIds);
  const startCounts = countsOf(initialIds);
  const baseline: SearchState = { ids: [...initial.ids], counts: { ...initial.counts }, ev: initial.ev, score: initial.score };

  // --- 2. Recherche locale sur la ruche de départ.
  greedyPasses(baseline, MAX_GREEDY_PASSES, 0);
  swapPasses(baseline, MAX_SWAP_PASSES, 0);
  let bestFinal: SearchState = baseline;

  // --- 3. Amorces « combos ».
  const candidateIdentity = new Map<string, string>();
  for (const id of candidates) {
    const bee = beeById.get(id);
    if (!bee) continue;
    for (const key of beeIdentities(bee)) {
      if (!candidateIdentity.has(key)) candidateIdentity.set(key, id);
    }
  }
  const compatibleComboSeeds = buildComboSeeds(data.combos, {
    candidates: candidateSet,
    candidateIdentity,
    maxPerType,
    eventBeeIds,
    giftedAll,
    slots,
    rows: gridRows,
  });
  const scoredSeeds: { ids: (string | null)[]; score: number }[] = [];
  for (const combo of compatibleComboSeeds) {
    if (scoredSeeds.length >= MAX_COMBO_SEEDS) break;
    if (!budgetLeft(0)) {
      budgetExhausted = true;
      break;
    }
    const seedIds = [...baseline.ids];
    for (const placement of combo.placements) seedIds[placement.index] = placement.beeId;
    // Si la composition imposée dépasse la limite (maxPerType ou 1 pour une abeille Event),
    // on retire les occurrences excédentaires hors emplacements du combo.
    {
      const forced = new Set(combo.placements.map((p) => p.index));
      const counts = countsOf(seedIds);
      for (const [beeId, count] of Object.entries(counts)) {
        const limit = limitFor(beeId);
        if (limit <= 0) continue;
        let excess = count - limit;
        if (excess <= 0) continue;
        for (let i = 0; i < slots && excess > 0; i++) {
          if (seedIds[i] === beeId && !forced.has(i)) {
            seedIds[i] = null;
            excess--;
          }
        }
      }
    }
    iterations++;
    const seedState = makeState(seedIds);
    scoredSeeds.push({ ids: seedState.ids, score: seedState.score });
  }
  scoredSeeds.sort((a, b) => b.score - a.score);

  let seedsTried = scoredSeeds.length;
  for (let s = 0; s < Math.min(MAX_REFINED_SEEDS, scoredSeeds.length); s++) {
    if (!budgetLeft(20)) {
      budgetExhausted = true;
      break;
    }
    const seed = scoredSeeds[s];
    const st = makeState(seed.ids);
    seedsTried++;
    greedyPasses(st, 1, 0);
    swapPasses(st, 1, 0);
    if (st.score > bestFinal.score + 1e-9) bestFinal = st;
  }

  // --- 4. Différence final / départ + attribution par retrait (leave-one-out).
  const reservedForAttribution = Math.min(slots, MAX_ATTRIBUTION_CHANGES);
  const diffSlots: number[] = [];
  for (let i = 0; i < slots; i++) {
    if ((initialIds[i] ?? null) !== (bestFinal.ids[i] ?? null)) diffSlots.push(i);
  }
  const changes: OptimizerChange[] = diffSlots.map((slot) => {
    const from = initialIds[slot] ?? null;
    const to = bestFinal.ids[slot] ?? null;
    let gain = 0;
    if (diffSlots.length <= reservedForAttribution && evaluations < MAX_EVALUATIONS + 16) {
      // Gain marginal : score final moins le score si cet emplacement revenait à sa valeur initiale.
      const reverted = [...bestFinal.ids];
      reverted[slot] = from;
      const ev = evaluateRaw(reverted);
      gain = round(bestFinal.score - ev.score, 6);
    }
    return {
      action: from ? (to ? "replace" : "remove") : "add",
      slot: slot + 1,
      from,
      to,
      gain,
    };
  });

  const hiveBefore = initialIds.filter((x): x is string => !!x);
  const hiveAfter = bestFinal.ids.filter((x): x is string => !!x);
  const finalStats = bestFinal.ev.stats;

  return {
    color,
    objective,
    scoreBefore: round(initial.score, 6),
    scoreAfter: round(bestFinal.score, 6),
    hiveBefore,
    hiveAfter,
    changes,
    countsBefore: startCounts,
    countsAfter: countsOf(bestFinal.ids),
    evaluation: {
      score: round(bestFinal.score, 6),
      components: Object.fromEntries(Object.entries(bestFinal.ev.components).map(([k, v]) => [k, round(v, 4)])),
      capacity: round(finalStats.capacity.total, 2),
      activeCombos: finalStats.activeCombos.map((c) => c.combo.name),
      stats: finalStats,
    },
    iterations,
    evaluated: evaluations,
    meta: {
      heuristic:
        "Recherche locale multi-départ : montée gloutonne par emplacement (2 passes max), échanges de positions 2-opt (2 passes max) pour activer les Hive Combos, amorces construites à partir des combos compatibles puis affinées. Budget 6 500 évaluations, score logarithmique multi-critères.",
      method: "greedy-coordinate-ascent + pairwise-swap 2-opt + combo-seeded local search",
      notGlobalOptimum: true,
      source: "https://bssmeta.org/guides/hive-meta",
      status: "estimation heuristique — non testée en jeu",
      seedsTried,
      activeCombos: finalStats.activeCombos.length,
    },
  };
}

interface ComboSeed {
  combo: HiveCombo;
  placements: { index: number; beeId: string }[];
}

/** Construit la liste des combos réalisables dans la grille (positions exactes, sans rotation ni miroir). */
function buildComboSeeds(
  combos: HiveCombo[],
  opts: {
    candidates: Set<string>;
    candidateIdentity: Map<string, string>;
    maxPerType: number;
    eventBeeIds: Set<string>;
    giftedAll: boolean;
    slots: number;
    rows: number;
  },
): ComboSeed[] {
  const out: ComboSeed[] = [];
  for (const combo of combos) {
    if (combo.mutation) continue; // mutations non modélisées par l'optimiseur
    if (combo.needsGifted && !opts.giftedAll) continue;
    if (combo.slots.length === 0) continue;
    const placements: { index: number; beeId: string }[] = [];
    let ok = true;
    const perBee: Record<string, number> = {};
    for (const s of combo.slots) {
      if (s.c > HIVE_GRID_WIDTH) {
        ok = false;
        break;
      }
      const index = (s.r - 1) * HIVE_GRID_WIDTH + (s.c - 1);
      if (s.r < 1 || index < 0 || index >= opts.slots || s.r > opts.rows) {
        ok = false;
        break;
      }
      const beeId = opts.candidateIdentity.get(String(s.bee).toLowerCase().trim());
      if (!beeId || !opts.candidates.has(beeId)) {
        ok = false;
        break;
      }
      placements.push({ index, beeId });
      perBee[beeId] = (perBee[beeId] ?? 0) + 1;
    }
    if (!ok || placements.length === 0) continue;
    const limitOf = (id: string) => (opts.eventBeeIds.has(id) ? 1 : opts.maxPerType);
    if (Object.entries(perBee).some(([id, n]) => limitOf(id) > 0 && n > limitOf(id))) continue;
    out.push({ combo, placements });
  }
  return out;
}
