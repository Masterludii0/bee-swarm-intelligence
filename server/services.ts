import type { Db } from "./db/database.ts";
import type { SeedBundle } from "./seeds.ts";
import { toGameData } from "./seeds.ts";
import type { GameData } from "../shared/stats.ts";
import { DEFAULT_LOADOUT, calculateHive, computeHiveStats } from "../shared/stats.ts";
import { optimizeHive } from "../shared/optimizer.ts";
import {
  calculateNectar,
  compareConfigurations,
  planCombat,
  planLeveling,
  planQuests,
  planResources,
  type PlannerContext,
} from "../shared/planner.ts";
import { slugify } from "../shared/effects.ts";
import type {
  ChatRequest,
  ComparisonConfig,
  ComparisonResult,
  HiveCalculationInput,
  HiveCalculationResult,
  Loadout,
  NectarResult,
  OptimizerRequest,
  OptimizerResult,
  PlanCombatRequest,
  PlanCombatResult,
  PlanLevelingRequest,
  PlanLevelingResult,
  PlanQuestsRequest,
  PlanQuestsResult,
  PlanResourcesRequest,
  PlanResourcesResult,
} from "../shared/types.ts";

export interface Overview {
  counts: {
    bees: number;
    equipment: number;
    fields: number;
    combos: number;
    mobs: number;
    npcs: number;
    quests: number;
    knowledge: number;
    sources: number;
    items: number;
    recipes: number;
    amulets: number;
    beequips: number;
  };
  knowledgeByStatus: Record<string, number>;
  knowledgeByCategory: Record<string, number>;
  equipmentByKind: Record<string, number>;
  generatedAt: string;
  gameVersion: string;
  checkedAt: string;
}

export interface AppServices {
  db: Db;
  seeds: SeedBundle;
  data: GameData;
  plannerCtx: PlannerContext;
  overview(): Overview;
  calculate(input: HiveCalculationInput): HiveCalculationResult;
  optimize(req: OptimizerRequest): OptimizerResult;
  planLeveling(req: PlanLevelingRequest): PlanLevelingResult;
  planResources(req: PlanResourcesRequest): PlanResourcesResult;
  planQuests(req: PlanQuestsRequest): PlanQuestsResult;
  planCombat(req: PlanCombatRequest): PlanCombatResult;
  nectar(nectar: string, hours: number, planter?: string | null): NectarResult;
  compare(configs: ComparisonConfig[], loadout?: Loadout): ComparisonResult;
  resolveBeeId(name: string): string | null;
  resolveEquipmentId(name: string): string | null;
  resolveFieldId(name: string): string | null;
}

function countBy<T>(items: T[], key: (item: T) => string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const item of items) {
    const k = key(item);
    out[k] = (out[k] ?? 0) + 1;
  }
  return out;
}

export function createServices(db: Db, seeds: SeedBundle): AppServices {
  const data = toGameData(seeds);
  const plannerCtx: PlannerContext = { recipes: seeds.recipes, equipmentCosts: seeds.equipmentCosts };
  const questCount = seeds.npcs.reduce((sum, n) => sum + n.groups.reduce((s, g) => s + g.quests.length, 0), 0);

  const services: AppServices = {
    db,
    seeds,
    data,
    plannerCtx,
    overview() {
      const first = seeds.knowledge[0];
      const questTotal = seeds.npcs.reduce((sum, n) => sum + n.groups.reduce((s, g) => s + g.quests.length, 0), 0);
      return {
        counts: {
          bees: seeds.bees.length,
          equipment: seeds.equipment.length,
          fields: seeds.fields.length,
          combos: seeds.combos.length,
          mobs: seeds.mobs.length,
          npcs: seeds.npcs.length,
          quests: questTotal,
          knowledge: seeds.knowledge.length,
          sources: seeds.sources.length,
          items: seeds.items.length,
          recipes: Object.keys(seeds.recipes).length,
          amulets: seeds.amulets.length,
          beequips: seeds.beequips.length,
        },
        knowledgeByStatus: countBy(seeds.knowledge, (k) => k.status),
        knowledgeByCategory: countBy(seeds.knowledge, (k) => k.category),
        equipmentByKind: countBy(seeds.equipment, (e) => e.kind),
        generatedAt: new Date().toISOString(),
        gameVersion: first?.gameVersion ?? "",
        checkedAt: seeds.sources[0]?.checkedAt ?? first?.verifiedAt ?? "",
      };
    },
    calculate(input) {
      return calculateHive(input, data);
    },
    optimize(req) {
      return optimizeHive(req, data);
    },
    planLeveling(req) {
      const result = planLeveling(req, seeds.leveling);
      const bee = req.beeId ? seeds.bees.find((b) => b.id === req.beeId) : null;
      result.beeName = bee?.name ?? null;
      return result;
    },
    planResources(req) {
      return planResources(req, plannerCtx, seeds.equipment);
    },
    planQuests(req) {
      return planQuests(req, seeds.npcs);
    },
    planCombat(req) {
      const slots = Math.max(req.slots ?? 25, req.cells?.length ?? 0);
      return planCombat({ ...req, slots, loadout: req.loadout ?? DEFAULT_LOADOUT }, { ...data, mobs: seeds.mobs });
    },
    nectar(nectar, hours, planter) {
      return calculateNectar(nectar, hours, planter);
    },
    compare(configs, loadout) {
      return compareConfigurations(configs, data, loadout ?? DEFAULT_LOADOUT);
    },
    resolveBeeId(name) {
      const q = (name ?? "").trim().toLowerCase();
      if (!q) return null;
      const exact = seeds.bees.find((b) => b.id === q || b.name.toLowerCase() === q || b.slug === slugify(q));
      if (exact) return exact.id;
      const token = slugify(q.replace(/\s+bee$/, ""));
      const byToken = seeds.bees.find((b) => b.id === token || slugify(b.name.replace(/\s+bee$/, "")) === token);
      if (byToken) return byToken.id;
      if (q.length >= 3) {
        const partial = seeds.bees.find((b) => b.name.toLowerCase().includes(q) || b.id.includes(token));
        if (partial) return partial.id;
      }
      return null;
    },
    resolveEquipmentId(name) {
      const q = (name ?? "").trim().toLowerCase();
      if (!q) return null;
      const exact = seeds.equipment.find((e) => e.id === slugify(q) || e.name.toLowerCase() === q);
      if (exact) return exact.id;
      if (q.length >= 3) {
        const partial = seeds.equipment.find((e) => e.name.toLowerCase().includes(q));
        if (partial) return partial.id;
      }
      return null;
    },
    resolveFieldId(name) {
      const q = (name ?? "").trim().toLowerCase();
      if (!q) return null;
      const exact = seeds.fields.find(
        (f) => f.id === slugify(q) || f.name.toLowerCase() === q || f.name.toLowerCase() === `${q} field`,
      );
      if (exact) return exact.id;
      const token = slugify(q.replace(/\s+field$/, ""));
      const byToken = seeds.fields.find((f) => f.id === token || slugify(f.name.replace(/\s+field$/, "")) === token);
      if (byToken) return byToken.id;
      if (q.length >= 3) {
        const partial = seeds.fields.find((f) => f.name.toLowerCase().includes(q));
        if (partial) return partial.id;
      }
      return null;
    },
  };
  void questCount;
  return services;
}

/** Aide au chat : calcule les stats de la ruche de contexte sans champ. */
export function contextHiveSummary(services: AppServices, req: ChatRequest) {
  const cells = req.context?.cells ?? [];
  const stats = computeHiveStats(cells, req.context?.loadout ?? DEFAULT_LOADOUT, services.data, {
    slots: req.context?.slots,
    gridRows: Math.max(5, ...cells.map((c) => c.r ?? 0)),
  });
  return stats;
}
