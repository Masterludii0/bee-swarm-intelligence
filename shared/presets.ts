import type { HiveCell, HiveColor, Loadout } from "./types.ts";
import { HIVE_GRID_WIDTH, resizeHiveCells } from "./combos.ts";

export interface HivePreset {
  id: string;
  name: string;
  color: HiveColor;
  summary: string;
  slots: number;
  status: string;
  source: string;
  gifted: boolean;
  level: number;
  bees: { id: string; count: number }[];
  loadout: Loadout;
}

/**
 * Presets de démonstration dérivés des recommandations communautaires BSSMeta 2026
 * (guides/hive-meta, vérifiés le 20 nov. 2026, non testés en jeu).
 * Ce sont des cibles de progression, pas des optimums garantis.
 */
export const HIVE_PRESETS: HivePreset[] = [
  {
    id: "mixed-early",
    name: "Mixed early / mid game",
    color: "Mixed",
    summary: "Base polyvalente : Music, Carpenter, Commander, Tabby et utilitaires pour les quêtes et les premières couleurs.",
    slots: 25,
    status: "expérimental",
    source: "https://bssmeta.org/guides/hive-meta",
    gifted: true,
    level: 10,
    bees: [
      { id: "music", count: 3 },
      { id: "carpenter", count: 3 },
      { id: "commander", count: 1 },
      { id: "tabby", count: 2 },
      { id: "baby", count: 2 },
      { id: "shocked", count: 2 },
      { id: "looker", count: 1 },
      { id: "rad", count: 1 },
      { id: "shy", count: 1 },
      { id: "frosty", count: 1 },
      { id: "bucko", count: 1 },
      { id: "riley", count: 1 },
      { id: "bomber", count: 1 },
      { id: "demo", count: 1 },
      { id: "lion", count: 1 },
      { id: "rage", count: 1 },
      { id: "precise", count: 1 },
      { id: "spicy", count: 1 },
    ],
    loadout: {
      tool: "petal-wand",
      bag: "porcelain-port-o-hive",
      mask: "diamond-mask",
      leftGuard: "crimson-guard",
      rightGuard: "cobalt-guard",
      belt: "petal-belt",
      boots: "coconut-clogs",
    },
  },
  {
    id: "blue-25",
    name: "Blue — cible 25 emplacements",
    color: "Blue",
    summary: "Buoyant + Tadpole + Diamond + Music. Version 25 slots de la méta Blue (Pop Star / Pop Shower en fin de parcours).",
    slots: 25,
    status: "expérimental",
    source: "https://bssmeta.org/guides/hive-meta",
    gifted: true,
    level: 15,
    bees: [
      { id: "buoyant", count: 7 },
      { id: "tadpole", count: 4 },
      { id: "music", count: 3 },
      { id: "diamond", count: 3 },
      { id: "ninja", count: 1 },
      { id: "bubble", count: 1 },
      { id: "bucko", count: 1 },
      { id: "commander", count: 1 },
      { id: "frosty", count: 1 },
      { id: "cool", count: 1 },
      { id: "bumble", count: 1 },
      { id: "cobalt", count: 1 },
    ],
    loadout: {
      tool: "tide-popper",
      bag: "coconut-canister",
      mask: "diamond-mask",
      leftGuard: "crimson-guard",
      rightGuard: "cobalt-guard",
      belt: "coconut-belt",
      boots: "coconut-clogs",
    },
  },
  {
    id: "red-25",
    name: "Red — cible 25 emplacements",
    color: "Red",
    summary: "Precise + Spicy + Vector, supports Carpenter, Tadpole, Baby, Riley, Crimson, Photon, Tabby, Demon, Rage. Ruche active et coûteuse.",
    slots: 25,
    status: "expérimental",
    source: "https://bssmeta.org/guides/hive-meta",
    gifted: true,
    level: 15,
    bees: [
      { id: "precise", count: 5 },
      { id: "spicy", count: 5 },
      { id: "vector", count: 5 },
      { id: "carpenter", count: 2 },
      { id: "tadpole", count: 1 },
      { id: "baby", count: 1 },
      { id: "riley", count: 1 },
      { id: "crimson", count: 1 },
      { id: "photon", count: 1 },
      { id: "tabby", count: 1 },
      { id: "demon", count: 1 },
      { id: "rage", count: 1 },
    ],
    loadout: {
      tool: "dark-scythe",
      bag: "coconut-canister",
      mask: "demon-mask",
      leftGuard: "crimson-guard",
      rightGuard: "cobalt-guard",
      belt: "coconut-belt",
      boots: "gummy-boots",
    },
  },
  {
    id: "white-25",
    name: "White — cible 25 emplacements",
    color: "White",
    summary: "Vector + Precise + Baby et supports uniques (Honey, Carpenter, Digital, Photon, Gummy, Tabby, Bear, Diamond, Windy, Bucko). Fin de jeu uniquement.",
    slots: 25,
    status: "expérimental",
    source: "https://bssmeta.org/guides/hive-meta",
    gifted: true,
    level: 15,
    bees: [
      { id: "vector", count: 8 },
      { id: "precise", count: 4 },
      { id: "baby", count: 3 },
      { id: "honey", count: 1 },
      { id: "carpenter", count: 1 },
      { id: "digital", count: 1 },
      { id: "photon", count: 1 },
      { id: "gummy", count: 1 },
      { id: "tabby", count: 1 },
      { id: "bear", count: 1 },
      { id: "diamond", count: 1 },
      { id: "windy", count: 1 },
      { id: "bucko", count: 1 },
    ],
    loadout: {
      tool: "gummyballer",
      bag: "coconut-canister",
      mask: "gummy-mask",
      leftGuard: "crimson-guard",
      rightGuard: "cobalt-guard",
      belt: "coconut-belt",
      boots: "gummy-boots",
    },
  },
];

export function presetToCells(
  preset: Pick<HivePreset, "slots" | "bees" | "gifted" | "level">,
  opts: { gifted?: boolean; level?: number } = {},
): HiveCell[] {
  const ids: string[] = [];
  for (const b of preset.bees) {
    for (let i = 0; i < b.count; i++) ids.push(b.id);
  }
  const slots = Math.max(preset.slots, ids.length);
  const cells: HiveCell[] = [];
  for (let i = 0; i < slots; i++) {
    const r = Math.floor(i / HIVE_GRID_WIDTH) + 1;
    const c = (i % HIVE_GRID_WIDTH) + 1;
    cells.push({
      c,
      r,
      beeId: ids[i] ?? null,
      gifted: ids[i] ? (opts.gifted ?? preset.gifted) : false,
      level: opts.level ?? preset.level,
      mutation: null,
    });
  }
  return resizeHiveCells(cells, slots);
}

export function presetCounts(preset: HivePreset): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const b of preset.bees) counts[b.id] = (counts[b.id] ?? 0) + b.count;
  return counts;
}

/** Champs de référence pour évaluer chaque couleur (parts de couleur issues de fields.json). */
export const REFERENCE_FIELDS: Record<HiveColor, string> = {
  Blue: "pine-tree-forest",
  Red: "pepper-patch",
  White: "coconut",
  Mixed: "clover",
};
