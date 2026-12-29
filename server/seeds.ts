import fs from "node:fs";
import path from "node:path";
import type {
  Amulet,
  Bee,
  Beequip,
  Effect,
  Equipment,
  Field,
  HiveCombo,
  HiveSlotPrice,
  ItemEntry,
  KnowledgeEntry,
  LevelingData,
  Mob,
  MutationType,
  Npc,
  Petal,
  SourceEntry,
} from "../shared/types.ts";
import type { GameData } from "../shared/stats.ts";

export interface SupremeStarData {
  reviewed: string;
  about: string;
  quality: { minTypes: number; maxTypes: number; defaultTypes: number; note: string };
  capacity: string;
  extraPassiveNote: string;
  stats: { id: string; name: string; kind: string; min: number; max: number; step: number; aka?: string }[];
  passives: string[];
  builds: Record<string, unknown>;
  sources?: Record<string, string>;
}

export interface SeedBundle {
  bees: Bee[];
  mutations: MutationType[];
  equipment: Equipment[];
  hiveSlots: HiveSlotPrice[];
  fields: Field[];
  petals: Petal[];
  amulets: Amulet[];
  supremeStar: SupremeStarData;
  beequips: Beequip[];
  beequipGlossary: [string, string][];
  beequipSources: Record<string, { label: string; url: string }>;
  combos: HiveCombo[];
  mobs: Mob[];
  mobsNote?: string;
  npcs: Npc[];
  items: ItemEntry[];
  recipes: Record<string, Record<string, number>>;
  equipmentCosts: Record<string, { category?: string; ingredients: Record<string, number>; source?: string }>;
  recipesReviewed?: string;
  leveling: LevelingData;
  knowledge: KnowledgeEntry[];
  sources: SourceEntry[];
  knowledgeMeta: Record<string, unknown>;
  combosMeta: Record<string, unknown>;
}

function readJson<T>(file: string): T {
  return JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "")) as T;
}

export function loadSeeds(seedDir = path.resolve(process.cwd(), "data", "seed")): SeedBundle {
  const p = (name: string) => path.join(seedDir, `${name}.json`);
  const beesRaw = readJson<{ bees: Bee[]; mutations: MutationType[]; meta: Record<string, unknown> }>(p("bees"));
  const equipmentRaw = readJson<{ equipment: Equipment[]; hiveSlots: HiveSlotPrice[] }>(p("equipment"));
  const fieldsRaw = readJson<{ fields: Field[]; petals: Petal[] }>(p("fields"));
  const amuletsRaw = readJson<{ amulets: Amulet[]; supremeStar: SupremeStarData }>(p("amulets"));
  const beequipsRaw = readJson<{
    beequips: Beequip[];
    glossary: [string, string][];
    sources: Record<string, { label: string; url: string }>;
  }>(p("beequips"));
  const combosRaw = readJson<{ combos: HiveCombo[]; meta: Record<string, unknown> }>(p("combos"));
  const mobsRaw = readJson<{ mobs: Mob[]; note?: string }>(p("mobs"));
  const questsRaw = readJson<{ npcs: Npc[] }>(p("quests"));
  const itemsRaw = readJson<{ items: ItemEntry[] }>(p("items"));
  const recipesRaw = readJson<{
    recipes: Record<string, Record<string, number>>;
    equipmentCosts: Record<string, { category?: string; ingredients: Record<string, number>; source?: string }>;
    reviewed?: string;
  }>(p("recipes"));
  const levelingRaw = readJson<{ leveling: LevelingData }>(p("leveling"));
  const knowledgeRaw = readJson<{ entries: KnowledgeEntry[]; meta: Record<string, unknown> }>(p("knowledge"));
  const sourcesRaw = readJson<{ sources: SourceEntry[] }>(p("sources"));

  return {
    bees: beesRaw.bees,
    mutations: beesRaw.mutations,
    equipment: equipmentRaw.equipment,
    hiveSlots: equipmentRaw.hiveSlots,
    fields: fieldsRaw.fields,
    petals: fieldsRaw.petals,
    amulets: amuletsRaw.amulets,
    supremeStar: amuletsRaw.supremeStar,
    beequips: beequipsRaw.beequips,
    beequipGlossary: beequipsRaw.glossary,
    beequipSources: beequipsRaw.sources,
    combos: combosRaw.combos,
    mobs: mobsRaw.mobs,
    mobsNote: mobsRaw.note,
    npcs: questsRaw.npcs,
    items: itemsRaw.items,
    recipes: recipesRaw.recipes,
    equipmentCosts: recipesRaw.equipmentCosts,
    recipesReviewed: recipesRaw.reviewed,
    leveling: levelingRaw.leveling,
    knowledge: knowledgeRaw.entries,
    sources: sourcesRaw.sources,
    knowledgeMeta: knowledgeRaw.meta,
    combosMeta: combosRaw.meta,
  };
}

export function toGameData(seeds: SeedBundle): GameData {
  return {
    bees: seeds.bees,
    equipment: seeds.equipment,
    combos: seeds.combos,
    fields: seeds.fields,
    mutations: seeds.mutations,
  };
}

/** Effets synthétiques utilisés par l'UI pour documenter les objets manipulés (non persistés). */
export type SeedEffect = Effect;
