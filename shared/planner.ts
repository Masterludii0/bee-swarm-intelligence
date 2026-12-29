import type {
  ComparisonConfig,
  ComparisonResult,
  Equipment,
  Field,
  HiveEntry,
  HiveStats,
  Loadout,
  Mob,
  Npc,
  NectarBuffResult,
  NectarResult,
  PlanCombatRequest,
  PlanCombatResult,
  PlanLevelingRequest,
  PlanLevelingResult,
  PlanQuestsRequest,
  PlanQuestsResult,
  PlanResourcesRequest,
  PlanResourcesResult,
  Recipe,
  LevelingData,
} from "./types.ts";
import {
  DEFAULT_LOADOUT,
  LOADOUT_SLOTS,
  calculateHive,
  computeBeeStats,
  computeFieldCapacity,
  computeHiveStats,
  equipmentFitsSlot,
  fieldPollenFactor,
  type GameData,
} from "./stats.ts";
import {
  MAX_BEE_LEVEL,
  clamp,
  defenseMitigation,
  expectedHitDamage,
  hitChance,
  nectarMultiplier,
  round,
} from "./formulas.ts";
import { slugify } from "./effects.ts";

export interface PlannerContext {
  recipes: Record<string, Record<string, number>>;
  equipmentCosts: Record<string, { category?: string; ingredients: Record<string, number>; source?: string }>;
}

// ---------------------------------------------------------------------------
// Leveling / bond
// ---------------------------------------------------------------------------

export function planLeveling(req: PlanLevelingRequest, leveling: LevelingData): PlanLevelingResult {
  const fromLevel = clamp(Math.floor(req.fromLevel ?? 1), 1, MAX_BEE_LEVEL);
  const toLevel = clamp(Math.floor(req.toLevel ?? 25), 1, MAX_BEE_LEVEL);
  const start = Math.min(fromLevel, toLevel);
  const end = Math.max(fromLevel, toLevel);
  const levels: PlanLevelingResult["levels"] = [];
  let total = 0;
  for (let lvl = start + 1; lvl <= end; lvl++) {
    const bond = leveling.bondToReach[String(lvl)] ?? 0;
    total += bond;
    levels.push({ level: lvl, bond, cumulative: total });
  }
  const currentBond = Math.max(0, req.currentBond ?? 0);
  const bondNeeded = Math.max(0, total - currentBond);
  const notes: string[] = [];
  let bondPct = Math.max(0, req.bondFromTreatsPct ?? 0);
  if (req.useGiftedPuppy) {
    const puppy = leveling.bonuses.find((b) => b.id === "puppy");
    bondPct += puppy?.percent ?? 20;
    notes.push(`Bonus Gifted Puppy Bee inclus : +${puppy?.percent ?? 20} % Bond From Treats.`);
  }
  const treatBond = (leveling.treats.find((t) => t.id === "treat")?.bond ?? 10) * (1 + bondPct / 100);
  const treats = bondNeeded > 0 ? Math.ceil(bondNeeded / treatBond - 1e-9) : 0;
  const treatPrice = clamp(req.treatPrice ?? 1000, 0, 1e9);
  if (treatPrice < leveling.treatPrice.min || treatPrice > leveling.treatPrice.max) {
    notes.push(`Prix unitaire hors de la plage du magasin (${leveling.treatPrice.min}–${leveling.treatPrice.max} miel) : calcul théorique.`);
  }
  const treatsPerLevel: PlanLevelingResult["treatsPerLevel"] = [];
  let remainingBond = bondNeeded;
  for (const l of levels) {
    const usable = Math.min(remainingBond, l.bond);
    treatsPerLevel.push({ level: l.level, treats: usable > 0 ? Math.ceil(usable / treatBond - 1e-9) : 0 });
    remainingBond = Math.max(0, remainingBond - usable);
  }
  if (levels.length === 0) notes.push("Les niveaux de départ et d'arrivée sont identiques.");
  notes.push(
    "Bond : les valeurs par niveau viennent de leveling.json (wiki Bond). Un Treat donne 10 bond de base, doublé si c'est la friandise préférée de l'abeille (non inclus ici).",
  );
  if (req.fromLevel > req.toLevel) notes.push("Niveaux inversés : le calcul va du niveau le plus bas au plus haut.");
  notes.push("Le coût en miel suppose des Treats achetés au prix indiqué ; les autres friandises (Star Treat, etc.) ne sont pas comptées.");

  return {
    beeId: req.beeId ?? null,
    beeName: null,
    fromLevel,
    toLevel,
    bondNeeded,
    levels,
    treats,
    treatsPerLevel,
    honeys: Math.ceil(treats * treatPrice),
    treatPrice,
    bondFromTreatsPct: bondPct,
    treatBond: round(treatBond, 3),
    notes,
  };
}

// ---------------------------------------------------------------------------
// Ressources / crafting
// ---------------------------------------------------------------------------

function pluralizeRecipeName(key: string): string {
  if (/[^aeiou]y$/i.test(key)) return key.slice(0, -1) + "ies";
  if (/(x|ch|sh|s)$/i.test(key)) return key + "es";
  return key + "s";
}

function buildRecipeAlias(recipes: Record<string, Record<string, number>>): Map<string, string> {
  const map = new Map<string, string>();
  for (const key of Object.keys(recipes)) {
    map.set(key.toLowerCase(), key);
    map.set(pluralizeRecipeName(key).toLowerCase(), key);
    map.set(slugify(key), key);
  }
  // Quelques pluriels irréguliers présents dans les coûts d'équipement.
  const extra: Record<string, string> = {
    "smoothies": "Super Smoothie",
    "super smoothies": "Super Smoothie",
    "dice": "Field Dice",
    "star jelly": "Star Jelly",
    "star jellies": "Star Jelly",
  };
  for (const [alias, key] of Object.entries(extra)) {
    if (recipes[key]) map.set(alias, key);
  }
  return map;
}

function canonicalIngredient(name: string, aliasMap: Map<string, string>): string {
  const low = name.trim().toLowerCase();
  return aliasMap.get(low) ?? aliasMap.get(slugify(name)) ?? name.trim();
}

function getOwned(owned: Record<string, number> | undefined, name: string): number {
  if (!owned) return 0;
  if (owned[name] !== undefined) return owned[name];
  const low = name.toLowerCase();
  for (const [k, v] of Object.entries(owned)) {
    if (k.toLowerCase() === low) return v;
  }
  return 0;
}

export function planResources(req: PlanResourcesRequest, ctx: PlannerContext, equipment: Equipment[] = []): PlanResourcesResult {
  const aliasMap = buildRecipeAlias(ctx.recipes);
  const owned = req.owned ?? {};
  const craftDepth = clamp(req.craftDepth ?? 8, 0, 12);
  const targetRaw = (req.target ?? "").trim();
  const notes: string[] = [];

  // 1. Identifier la cible : équipement ou recette.
  const targetSlug = slugify(targetRaw);
  let equipmentMatch = equipment.find((e) => e.name.toLowerCase() === targetRaw.toLowerCase() || e.id === targetSlug);
  let costEntryKey: string | null = null;
  for (const key of Object.keys(ctx.equipmentCosts)) {
    if (key.toLowerCase() === targetRaw.toLowerCase() || slugify(key) === targetSlug) {
      costEntryKey = key;
      break;
    }
  }
  if (!equipmentMatch && costEntryKey) {
    equipmentMatch = equipment.find((e) => e.name.toLowerCase() === costEntryKey!.toLowerCase() || slugify(e.name) === slugify(costEntryKey!));
  }
  const recipeKey = aliasMap.get(targetRaw.toLowerCase()) ?? aliasMap.get(targetSlug) ?? null;

  let targetType: "equipment" | "recipe";
  const directMap = new Map<string, number>();
  const addDirect = (item: string, qty: number) => {
    const name = canonicalIngredient(item, aliasMap);
    directMap.set(name, (directMap.get(name) ?? 0) + qty);
  };

  let targetDisplay = targetRaw;
  if (equipmentMatch || costEntryKey) {
    targetType = "equipment";
    if (equipmentMatch) targetDisplay = equipmentMatch.name;
    else targetDisplay = costEntryKey!;
    const cost = costEntryKey ? ctx.equipmentCosts[costEntryKey] : null;
    if (cost) {
      for (const [item, qty] of Object.entries(cost.ingredients)) addDirect(item, qty);
    } else if (equipmentMatch) {
      if (equipmentMatch.honey) addDirect("Honey", equipmentMatch.honey);
      for (const ing of equipmentMatch.ingredients) addDirect(ing.item, ing.quantity);
    }
    notes.push("Coût direct : table des coûts d'équipement BSSMeta / wiki (recettes incluses dans le calcul récursif).");
  } else if (recipeKey) {
    targetType = "recipe";
    targetDisplay = recipeKey;
    for (const [item, qty] of Object.entries(ctx.recipes[recipeKey])) addDirect(item, qty);
    notes.push("Cible = recette du Blender / de l'inventaire ; les quantités supposent un rendement de 1 par fabrication.");
  } else {
    // Cible inconnue : on la traite comme un ingrédient brut.
    targetType = "recipe";
    addDirect(targetRaw, 1);
    notes.push("Cible non reconnue dans les recettes ni l'équipement : traitée comme un ingrédient brut à réunir (quantité 1).");
  }

  const direct: Record<string, number> = {};
  const missingDirect: Record<string, number> = {};
  for (const [item, qty] of directMap) {
    direct[item] = qty;
    if (item !== "Honey") {
      const miss = Math.max(0, qty - getOwned(owned, item));
      if (miss > 0) missingDirect[item] = miss;
    }
  }

  // 2. Expansion récursive en ingrédients bruts.
  const raw: Record<string, number> = {};
  let honeyNeeded = 0;
  const expansion: PlanResourcesResult["expansion"] = [];
  const expanded = new Set<string>();

  const expand = (item: string, qty: number, depth: number): void => {
    const canonical = canonicalIngredient(item, aliasMap);
    if (canonical === "Honey") {
      honeyNeeded += qty;
      return;
    }
    const recipe = ctx.recipes[canonical];
    if (recipe && depth < craftDepth) {
      expansion.push({ item: canonical, quantity: qty, recipe: { ...recipe }, crafted: true });
      for (const [sub, subQty] of Object.entries(recipe)) {
        expand(sub, subQty * qty, depth + 1);
      }
    } else {
      raw[canonical] = (raw[canonical] ?? 0) + qty;
      if (recipe && depth >= craftDepth) notes.push(`Profondeur maximale atteinte : ${canonical} laissé comme ingrédient brut.`);
    }
  };

  // La cible elle-même n'est pas craftée si c'est un équipement ; on développe ses ingrédients.
  for (const [item, qty] of directMap) expand(item, qty, 0);
  for (const key of Object.keys(raw)) {
    if (!expanded.has(key)) expanded.add(key);
  }

  const rawSorted: Record<string, number> = {};
  const missingRaw: Record<string, number> = {};
  for (const [item, qty] of Object.entries(raw).sort(([a], [b]) => a.localeCompare(b))) {
    rawSorted[item] = qty;
    const miss = Math.max(0, qty - getOwned(owned, item));
    if (miss > 0) missingRaw[item] = miss;
  }
  const honeyHave = Math.max(getOwned(owned, "Honey"), req.honey ?? 0);
  const honeyMissing = Math.max(0, honeyNeeded - honeyHave);

  notes.push(
    "Expansion récursive : chaque ingrédient craftable est remplacé par sa recette jusqu'à craftDepth. Les coûts en miel (Honey) sont isolés du panier brut.",
  );
  notes.push("Sources des recettes : BSSMeta recipes / equipment-costs (revus le 20 nov. 2026) ; certaines recettes peuvent avoir changé après cette date.");
  if (equipmentMatch?.requirements.length) {
    notes.push(`Exigences supplémentaires (non chiffrables) : ${equipmentMatch.requirements.join(" ; ")}.`);
  }

  return {
    target: targetDisplay,
    targetType,
    direct,
    missingDirect,
    raw: rawSorted,
    missingRaw,
    honeyNeeded,
    honeyMissing,
    owned,
    expansion,
    notes,
  };
}

// ---------------------------------------------------------------------------
// Quêtes
// ---------------------------------------------------------------------------

export function planQuests(req: PlanQuestsRequest, npcs: Npc[]): PlanQuestsResult {
  const notes: string[] = [];
  const limit = clamp(req.limit ?? 60, 1, 500);
  let selected = npcs;
  if (req.npc) {
    const q = req.npc.toLowerCase();
    selected = npcs.filter((n) => n.id === slugify(q) || n.name.toLowerCase().includes(q));
    if (selected.length === 0) notes.push(`PNJ inconnu : ${req.npc}.`);
  }
  const search = (req.search ?? "").toLowerCase().trim();
  const field = (req.field ?? "").toLowerCase().replace(/\s*field\s*$/i, "").trim();

  const groups: PlanQuestsResult["groups"] = [];
  let total = 0;
  for (const npc of selected) {
    for (const group of npc.groups) {
      if (req.stage !== undefined && req.stage !== null && group.stage !== req.stage) continue;
      const matched = [];
      for (const q of group.quests) {
        const haystack = [q.name, ...q.tasks, ...q.reward].join(" ").toLowerCase();
        if (search && !haystack.includes(search)) continue;
        if (field && !q.tasks.some((t) => t.toLowerCase().includes(field))) continue;
        total++;
        matched.push({ n: q.n, name: q.name, tasks: q.tasks, reward: q.reward, flag: q.flag });
      }
      if (matched.length > 0) {
        groups.push({ title: `${npc.name} — ${group.title}`, stage: group.stage, quests: matched });
      }
    }
  }
  let shown = 0;
  const filtered: PlanQuestsResult["groups"] = [];
  for (const g of groups) {
    if (shown >= limit) break;
    const room = limit - shown;
    const quests = g.quests.length > room ? g.quests.slice(0, room) : g.quests;
    if (quests.length === 0) continue;
    filtered.push({ ...g, quests });
    shown += quests.length;
  }
  if (total > shown) notes.push(`${shown} quête(s) affichée(s) sur ${total} correspondance(s).`);
  if (req.npc === undefined || req.npc === "") notes.push("Aucun PNJ précisé : toutes les quêtes suivies sont parcourues.");
  notes.push("Les drapeaux (flag) signalent les quêtes non vérifiées ou ambiguës ; les récompenses sont celles de la base BSSMeta (vérifiée le 1er déc. 2026).");
  if (req.stage !== undefined && req.stage !== null) notes.push("Le filtre stage ne s'applique qu'aux PNJ dont les quêtes sont découpées en paliers numérotés.");

  return {
    npc: selected.length === 1 ? selected[0].id : req.npc ?? null,
    npcName: selected.length === 1 ? selected[0].name : null,
    totalMatched: total,
    groups: filtered,
    notes,
  };
}

// ---------------------------------------------------------------------------
// Combat
// ---------------------------------------------------------------------------

export function parseHealthValues(health: string): number[] {
  const matches = health.match(/[\d,]+/g) ?? [];
  return matches
    .map((m) => Number(m.replace(/,/g, "")))
    .filter((n) => Number.isFinite(n) && n > 0);
}

export function planCombat(req: PlanCombatRequest, data: GameData & { mobs: Mob[] }): PlanCombatResult {
  const q = (req.mob ?? "").toLowerCase().trim();
  let mob = data.mobs.find((m) => m.name.toLowerCase() === q);
  if (!mob) mob = data.mobs.find((m) => m.name.toLowerCase().includes(q) || slugify(m.name).includes(slugify(q)));
  if (!mob) {
    throw new Error(`Mob inconnu : ${req.mob}`);
  }
  const healthOptions = parseHealthValues(mob.health);
  const defaultHealth = /up to/i.test(mob.health) ? healthOptions[0] : healthOptions[healthOptions.length - 1];
  const targetHealth = req.targetHealth && req.targetHealth > 0 ? req.targetHealth : defaultHealth ?? 0;

  const cells = req.cells ?? [];
  const loadout = req.loadout ?? DEFAULT_LOADOUT;
  const field = req.fieldId ? data.fields.find((f) => f.id === req.fieldId) ?? null : null;
  const stats = computeHiveStats(cells, loadout, data, {
    slots: req.slots,
    gridRows: Math.max(5, ...cells.map((c) => c.r ?? 0)),
  });
  const beeById = new Map(data.bees.map((b) => [b.id, b]));
  const statsLevels = parseLevelRange(mob.level);
  const mobLevel =
    req.mobLevel !== undefined && Number.isFinite(req.mobLevel) && req.mobLevel > 0
      ? Math.round(req.mobLevel)
      : statsLevels.length > 0
        ? statsLevels[statsLevels.length - 1]
        : 1;
  let attackSum = 0;
  let effectiveAttackSum = 0;
  let accuracyWeightedSum = 0;
  let counted = 0;
  for (const cell of cells) {
    if (!cell.beeId) continue;
    const bee = beeById.get(cell.beeId);
    if (!bee) continue;
    const bs = computeBeeStats(bee, cell, stats, data, { field });
    const accuracy = hitChance(bs.level, mobLevel);
    attackSum += bs.attack;
    effectiveAttackSum += bs.attack * accuracy;
    accuracyWeightedSum += accuracy;
    counted++;
  }
  const averageAccuracy = counted > 0 ? accuracyWeightedSum / counted : 1;
  const expectedWaveDamage = expectedHitDamage(
    effectiveAttackSum,
    stats.combat.criticalChancePct,
    stats.combat.criticalPowerPct,
    stats.combat.superCritChancePct,
    stats.combat.superCritPowerPct,
  );
  const volleys = expectedWaveDamage > 0 ? Math.ceil(targetHealth / expectedWaveDamage) : Infinity;
  const giftedVicious = cells.some((c) => c.beeId === "vicious" && c.gifted);
  const respawnEstimate = giftedVicious ? mob.giftedVicious : mob.respawn;
  const assumptions: string[] = [
    "Estimation : chaque abeille vivante porte une attaque par « vague », sans compter les capacités, invocations, dégâts de zone, soins ou régénération du mob.",
    `Précision : niveau du mob ${mobLevel} (le plus haut de « ${mob.level || "?"} ») ; chaque abeille touche avec la probabilité 1 / 2^(niveauMob − niveauAbeille), soit ${round(averageAccuracy * 100, 1)} % en moyenne dans cette ruche. Chance de toucher = 100 % si l'abeille est au niveau du mob ou au-dessus.`,
    `Dégâts par vague = Σ(attaque × précision) × espérance critique et Super-Crit : (1 − cc) + cc × (1 − sc) × (Critical Power / 100) + cc × sc × (Critical Power / 100) × (1 + 0,33 × Super-Crit Power / 100). Critical Power de base 200 %, Super-Crit Power de base 100 % ; le pollen critique et Super-Crit n'est pas compté ici.`,
    "Le nombre de vagues est arrondi au supérieur ; ce n'est pas une prévision de temps de kill (la cadence d'attaque des abeilles et l'énergie ne sont pas modélisées).",
    `Défense ${round(stats.combat.defensePct, 1)} % : les dégâts subis sont multipliés par ${round(defenseMitigation(stats.combat.defensePct), 3)}.`,
  ];
  if (stats.combat.criticalChancePct <= 0) {
    assumptions.push("Critical Chance = 0 % : aucun critique ni Super-Crit n'est compté (Tabby Bee Gifted, Focus, Melody, etc. peuvent l'augmenter).");
  }

  return {
    mob,
    targetHealth,
    healthOptions,
    expectedWaveDamage: round(expectedWaveDamage, 4),
    expectedAttacksNeeded: Number.isFinite(volleys) ? volleys : 0,
    criticalChancePct: stats.combat.criticalChancePct,
    criticalPowerPct: stats.combat.criticalPowerPct,
    superCritChancePct: stats.combat.superCritChancePct,
    superCritPowerPct: stats.combat.superCritPowerPct,
    defensePct: stats.combat.defensePct,
    mobLevel,
    hitChancePct: round(averageAccuracy * 100, 3),
    rawAttackSum: round(attackSum, 2),
    effectiveAttackSum: round(effectiveAttackSum, 4),
    giftedVicious,
    respawnEstimate,
    drops: mob.drops,
    assumptions,
    stats,
  };
}

/** Extrait les niveaux numériques d'un libellé de mob (« 1–3 », « 18 », « 25–30 »). */
export function parseLevelRange(level: string | undefined | null): number[] {
  if (!level) return [];
  const matches = level.match(/\d+/g) ?? [];
  return matches.map((m) => Number(m)).filter((n) => Number.isFinite(n) && n > 0);
}

// ---------------------------------------------------------------------------
// Nectar
// ---------------------------------------------------------------------------

interface NectarDef {
  fields: string[];
  buffs: { label: string; min: number; max: number; unit: "x" | "pct" }[];
  planters: Record<string, number>;
}

const NECTARS: Record<string, NectarDef> = {
  comforting: {
    fields: ["Dandelion Field", "Bamboo Field", "Pine Tree Forest"],
    buffs: [
      { label: "Colorless Bee Convert Rate", min: 1.2, max: 2, unit: "x" },
      { label: "Blue Pollen", min: 1.1, max: 1.5, unit: "x" },
      { label: "Convert Rate at Hive", min: 1.1, max: 2, unit: "x" },
    ],
    planters: { "Blue Clay Planter": 1.2, "Tacky Planter": 1.25, "Hydroponic Planter": 1.4, "Petal Planter": 1.5 },
  },
  motivating: {
    fields: ["Mushroom Field", "Spider Field", "Stump Field", "Rose Field"],
    buffs: [
      { label: "Convert Rate", min: 1.1, max: 1.5, unit: "x" },
      { label: "Blue Pollen", min: 1.1, max: 1.5, unit: "x" },
      { label: "Bee Ability Rate", min: 1, max: 5, unit: "pct" },
    ],
    planters: { "Candy Planter": 1.2, "Pesticide Planter": 1.3, "Heat-Treated Planter": 1.4 },
  },
  satisfying: {
    fields: ["Sunflower Field", "Pineapple Patch", "Pumpkin Patch"],
    buffs: [
      { label: "Red Convert Rate", min: 1.2, max: 2, unit: "x" },
      { label: "White Pollen", min: 1.2, max: 2, unit: "x" },
      { label: "Honey at Hive", min: 1.05, max: 1.5, unit: "x" },
    ],
    planters: { "Red Clay Planter": 1.2, "Tacky Planter": 1.25, "Pesticide Planter": 1.3, "Petal Planter": 1.5 },
  },
  refreshing: {
    fields: ["Blue Flower Field", "Strawberry Field", "Coconut Field"],
    buffs: [
      { label: "Blue Convert Rate", min: 1.2, max: 2, unit: "x" },
      { label: "Red Pollen", min: 1.1, max: 1.5, unit: "x" },
      { label: "Unique Instant Conversion", min: 5, max: 20, unit: "pct" },
    ],
    planters: { "Blue Clay Planter": 1.2, "Hydroponic Planter": 1.4 },
  },
  invigorating: {
    fields: ["Clover Field", "Cactus Field", "Mountain Top Field", "Pepper Patch"],
    buffs: [
      { label: "Convert Rate", min: 1.1, max: 1.5, unit: "x" },
      { label: "Red Pollen", min: 1.1, max: 1.5, unit: "x" },
      { label: "Bee Attack", min: 1.02, max: 1.1, unit: "x" },
    ],
    planters: { "Red Clay Planter": 1.2, "Heat-Treated Planter": 1.4 },
  },
};

const COMMON_NECTAR_PLANTERS: Record<string, number> = {
  "Paper Planter": 0.75,
  "The Planter Of Plenty": 1.5,
  "Ticket Planter": 2,
  "Sticker Planter": 2,
  "Festive Planter": 3,
};

export function listNectars(): { id: string; fields: string[]; buffs: NectarDef["buffs"]; planters: string[] }[] {
  return Object.entries(NECTARS).map(([id, n]) => ({
    id,
    fields: n.fields,
    buffs: n.buffs,
    planters: [...new Set([...Object.keys(n.planters), ...Object.keys(COMMON_NECTAR_PLANTERS)])],
  }));
}

export function calculateNectar(nectar: string, hours: number, planter?: string | null): NectarResult {
  const key = slugify(nectar);
  const def = NECTARS[key];
  if (!def) throw new Error(`Nectar inconnu : ${nectar}`);
  const clampedHours = clamp(hours, 0, 24);
  const seconds = clampedHours * 3600;
  let planterName: string | null = null;
  let planterMultiplier = 1;
  if (planter) {
    const pSlug = slugify(planter);
    for (const [name, mult] of Object.entries({ ...COMMON_NECTAR_PLANTERS, ...def.planters })) {
      if (slugify(name) === pSlug) {
        planterName = name;
        planterMultiplier = mult;
        break;
      }
    }
  }
  const buffs: NectarBuffResult[] = def.buffs.map((b) => {
    const v = nectarMultiplier(b.min, b.max, seconds);
    return {
      label: b.label,
      min: b.min,
      max: b.max,
      value: v,
      unit: b.unit,
      formatted: b.unit === "x" ? `×${v}` : `+${round(v, 3)} %`,
    };
  });
  const hpp = nectarMultiplier(1.01, 1.05, seconds);
  return {
    nectar: key.charAt(0).toUpperCase() + key.slice(1),
    seconds,
    hours: clampedHours,
    planter: planterName,
    planterMultiplier,
    buffs,
    honeyPerPollenPct: hpp * 100,
    fields: def.fields,
    domain: def.buffs.map((b) => b.label),
    note:
      "Formule wiki Nectar : min + (max − min) × (t / 86400)^0,7, arrondi au millième (datamined, 19 déc. 2024). Chaque nectar accorde aussi ×1,01 à ×1,05 de Honey Per Pollen. Le bonus de planter indiqué est un multiplicateur de nectar produit, pas un multiplicateur du buff.",
  };
}

// ---------------------------------------------------------------------------
// Comparaison de configurations
// ---------------------------------------------------------------------------

export function compareConfigurations(
  configs: ComparisonConfig[],
  data: GameData,
  defaultLoadout: Loadout = DEFAULT_LOADOUT,
): ComparisonResult {
  if (!configs.length) throw new Error("Aucune configuration à comparer.");
  const fieldId = configs.find((c) => c.fieldId)?.fieldId ?? null;
  const field: Field | null = fieldId ? data.fields.find((f) => f.id === fieldId) ?? null : null;

  const results = configs.map((cfg) => {
    const res = calculateHive(
      {
        cells: cfg.cells,
        slots: cfg.slots ?? Math.max(25, cfg.cells.length),
        loadout: cfg.loadout ?? defaultLoadout,
        fieldId: field?.id ?? null,
      },
      data,
    );
    const stats = res.stats;
    const attackSum = res.bees.reduce((s, b) => s + b.attack, 0);
    const expectedAttackWave = expectedHitDamage(
      attackSum,
      stats.combat.criticalChancePct,
      stats.combat.criticalPowerPct,
      stats.combat.superCritChancePct,
      stats.combat.superCritPowerPct,
    );
    return {
      name: cfg.name,
      totals: {
        capacity: stats.capacity.total,
        fieldCapacity: res.fieldCapacity?.effectiveCapacity ?? stats.capacity.total,
        capacityMultiplier: stats.capacity.multiplier,
        globalPollenFactor: fieldPollenFactor(stats, field),
        convertRateFactor: stats.conversion.convertRateFactor,
        atHiveMultiplier: stats.conversion.atHiveMultiplier,
        instantConversionPct: stats.conversion.instantConversionPct,
        honeyPerPollenPct: stats.conversion.honeyPerPollenPct,
        expectedAttackWave,
        criticalChancePct: stats.combat.criticalChancePct,
        criticalPowerPct: stats.combat.criticalPowerPct,
        defensePct: stats.combat.defensePct,
        lootLuckPct: stats.combat.lootLuckPct,
        gatherPerSecond: res.bees.reduce((s, b) => s + b.effectiveGatherPerSecond, 0),
        convertPerSecond: res.bees.reduce((s, b) => s + b.atHiveConvertPerSecond, 0),
        activeCombos: stats.activeCombos.length,
      },
      activeCombos: stats.activeCombos.map((c) => c.combo.name),
      stats,
    };
  });

  const metricKeys: (keyof ComparisonResult["configs"][number]["totals"])[] = [
    "capacity",
    "fieldCapacity",
    "globalPollenFactor",
    "convertRateFactor",
    "gatherPerSecond",
    "convertPerSecond",
    "expectedAttackWave",
    "lootLuckPct",
    "instantConversionPct",
    "activeCombos",
  ];
  const winners: Record<string, string> = {};
  for (const key of metricKeys) {
    let best = results[0];
    for (const r of results) {
      if ((r.totals[key] as number) > (best.totals[key] as number)) best = r;
    }
    winners[key] = best.name;
  }

  return {
    field,
    configs: results,
    winners,
    assumptions: [
      "Comparaison à stuff, niveau, champs et field boost identiques ; seules les ruches et les stuffs fournis varient.",
      "Gather/s et Convert/s sont des sommes théoriques par abeille (hors field boost, hors capacités et hors temps de trajet), utiles pour comparer des compositions, pas pour prédire un revenu réel.",
      "Les unités et la conversion à la ruche utilisent le Convert Rate at Hive ; le miel réel dépend aussi de la capacité, de la conversion instantanée et des buffs.",
    ],
  };
}

/** Petit utilitaire : trouve un stuff valide pour chaque emplacement (pour l'UI / les tests). */
export function pickableEquipment(data: Pick<GameData, "equipment">) {
  return LOADOUT_SLOTS.map((spec) => ({
    slot: spec.slot,
    label: spec.label,
    items: data.equipment.filter((e) => equipmentFitsSlot(e, spec)),
  }));
}
