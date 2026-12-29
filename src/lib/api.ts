import type {
  Amulet,
  Bee,
  Beequip,
  Effect,
  Equipment,
  Field,
  HiveCell,
  HiveCombo,
  HiveColor,
  HiveEntry,
  HiveSlotPrice,
  ItemEntry,
  KnowledgeEntry,
  KnowledgeStatus,
  LevelingData,
  Loadout,
  LoadoutSlot,
  Mob,
  MobDrop,
  MutationType,
  NectarResult,
  OptimizerResult,
  Petal,
  PlanCombatResult,
  PlanLevelingResult,
  PlanQuestsResult,
  PlanResourcesResult,
  Recipe,
  SourceEntry,
  SystemStatEntry,
} from "@shared/types.ts";
import type { HivePreset } from "@shared/presets.ts";
import type { LoadoutSlotSpec } from "@shared/stats.ts";

// ---------------------------------------------------------------------------
// Client HTTP
// ---------------------------------------------------------------------------

export class ApiError extends Error {
  status: number;
  issues?: string[];
  constructor(message: string, status: number, issues?: string[]) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.issues = issues;
  }
}

async function parseResponse<T>(res: Response): Promise<T> {
  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }
  if (!res.ok) {
    const obj = (data ?? {}) as { error?: string; issues?: string[] };
    throw new ApiError(obj.error || `Erreur HTTP ${res.status}`, res.status, obj.issues);
  }
  return data as T;
}

export async function apiGet<T>(path: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(path, { signal, headers: { Accept: "application/json" } });
  return parseResponse<T>(res);
}

export async function apiPost<T>(path: string, body: unknown, signal?: AbortSignal): Promise<T> {
  const res = await fetch(path, {
    method: "POST",
    signal,
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(body),
  });
  return parseResponse<T>(res);
}

export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) {
    return err.issues && err.issues.length > 0 ? `${err.message} (${err.issues.join(" ; ")})` : err.message;
  }
  if (err instanceof Error) {
    if (err.name === "AbortError") return "Requête annulée.";
    return err.message;
  }
  return String(err);
}

// ---------------------------------------------------------------------------
// Formes des réponses API
// ---------------------------------------------------------------------------

export interface MutationInfo extends MutationType {
  highAt25: number;
}

export interface NectarInfo {
  id: string;
  fields: string[];
  buffs: { label: string; min: number; max: number; unit: "x" | "pct" }[];
  planters: string[];
}

export interface OverviewCounts {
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
}

export interface OverviewResponse {
  counts: OverviewCounts;
  knowledgeByStatus: Record<string, number>;
  knowledgeByCategory: Record<string, number>;
  equipmentByKind: Record<string, number>;
  generatedAt: string;
  gameVersion: string;
  checkedAt: string;
  presets: HivePreset[];
  referenceFields: Record<HiveColor, string>;
  defaultLoadout: Loadout;
  loadoutSlots: LoadoutSlotSpec[];
  grid: { width: number };
  mutations: MutationInfo[];
  nectars: NectarInfo[];
  llm: { configured: boolean; model: string | null };
}

export interface BeesResponse {
  total: number;
  counts: { color: Record<string, number>; rarity: Record<string, number> };
  mutations: MutationType[];
  bees: Bee[];
}

export interface FieldsResponse {
  total: number;
  fields: Field[];
  petals: Petal[];
}

export interface EquipmentResponse {
  total: number;
  equipment: Equipment[];
  hiveSlots: HiveSlotPrice[];
}

export interface KnowledgeListResponse {
  total: number;
  entries: (KnowledgeEntry & { score?: number; matchedTerms?: string[] })[];
  categories?: string[];
  statuses?: KnowledgeStatus[];
  query: string;
  mode: string;
}

export interface SourcesResponse {
  total: number;
  types: string[];
  sources: SourceEntry[];
}

export interface CombosResponse {
  total: number;
  groups: Record<string, number>;
  meta: Record<string, unknown>;
  combos: HiveCombo[];
}

export interface MobWithHealth extends Mob {
  healthOptions: number[];
}

export interface MobsResponse {
  total: number;
  note: string | null;
  mobs: MobWithHealth[];
}

export interface NpcSummary {
  id: string;
  name: string;
  questCount: number;
  groupCount: number;
  stages: { title: string; stage: number | null; count: number }[];
}

export interface QuestsOverviewResponse {
  total: number;
  npcs: NpcSummary[];
  quests: unknown[];
}

export interface ItemsResponse {
  total: number;
  categories: string[];
  items: ItemEntry[];
}

export interface RecipesResponse {
  recipes: Record<string, Record<string, number>>;
  equipmentCosts: Record<string, { category?: string; ingredients: Record<string, number>; source?: string }>;
  reviewed: string | null;
}

export interface AmuletsResponse {
  total: number;
  amulets: Amulet[];
  supremeStar: {
    reviewed: string;
    about: string;
    quality: { minTypes: number; maxTypes: number; defaultTypes: number; note: string };
    capacity: string;
    extraPassiveNote: string;
    stats: { id: string; name: string; kind: string; min: number; max: number; step: number; aka?: string }[];
    passives: string[];
    builds: Record<string, unknown>;
  };
}

export interface BeequipsResponse {
  total: number;
  beequips: Beequip[];
  glossary: [string, string][];
  sources: Record<string, { label: string; url: string }>;
}

export interface EffectModeInfo {
  modes: string[];
  sample: Effect;
  gridWidth: number;
}

export type RecipeAlias = Recipe;

// ---------------------------------------------------------------------------
// Utilitaires de conversion
// ---------------------------------------------------------------------------

/** Convertit les cellules de la grille (beeId nullable) en entrées de calcul (abeilles non vides). */
export function cellsToEntries(cells: HiveCell[]): HiveEntry[] {
  const out: HiveEntry[] = [];
  for (const c of cells) {
    if (!c.beeId) continue;
    out.push({
      beeId: c.beeId,
      gifted: !!c.gifted,
      level: c.level ?? 1,
      mutation: c.mutation ?? null,
      c: c.c,
      r: c.r,
    });
  }
  return out;
}

export type ChatContextPayload = {
  cells: HiveEntry[];
  slots: number;
  loadout: Loadout;
  fieldId: string | null;
};

export function slotToLoadoutKey(slot: string): LoadoutSlot {
  return slot as LoadoutSlot;
}

export type {
  Amulet,
  Bee,
  Beequip,
  Equipment,
  Field,
  HiveCombo,
  HiveSlotPrice,
  ItemEntry,
  KnowledgeEntry,
  LevelingData,
  Mob,
  MobDrop,
  NectarResult,
  OptimizerResult,
  PlanCombatResult,
  PlanLevelingResult,
  PlanQuestsResult,
  PlanResourcesResult,
  SourceEntry,
};

// ---------------------------------------------------------------------------
// Snapshot joueur (BSS Player Snapshot v1)
// ---------------------------------------------------------------------------

export interface SnapshotParseResponse {
  playerName: string | null;
  generatedAt: string | null;
  slots: number;
  declaredBees: number | null;
  fieldId: string | null;
  fieldName: string | null;
  cells: HiveCell[];
  loadout: Loadout;
  currencies: Record<string, number>;
  systemStats: SystemStatEntry[];
  beequips: { cell: string; bee: string; raw: string; name: string; known: boolean }[];
  mutationFamilies: { cell: string; family: string; value?: number }[];
  warnings: string[];
  notes: string[];
  summary: string;
  rawBlock: string;
  stats: {
    beeCount: number;
    giftedCount: number;
    uniqueGiftedTypes: number;
    minLevel: number | null;
    maxLevel: number | null;
    beequipCount: number;
    mutationWithoutValueCount: number;
  };
}

export function parseSnapshot(text: string, signal?: AbortSignal): Promise<SnapshotParseResponse> {
  return apiPost<SnapshotParseResponse>("/api/snapshot/parse", { text }, signal);
}
