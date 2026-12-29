import {
  addFlat,
  addMul,
  addPct,
  aggregateEffects,
  effectsFromCombos,
  emptyAggregatedEffects,
  parseGiftedBonus,
  statFactor,
  type EffectInput,
} from "./effects.ts";
import { detectCombos, resizeHiveCells } from "./combos.ts";
import {
  COLOR_MATCH_GATHER_BONUS,
  CRITICAL_POWER_BASE_PCT,
  GATHER_PER_LEVEL,
  GATHER_PER_LEVEL_BOND_PAGE,
  GATHER_PER_LEVEL_STATS_PAGE,
  MAX_BEE_LEVEL,
  MAX_DEFENSE_PCT,
  SUPER_CRIT_POWER_BASE_PCT,
  clamp,
  capacityTotal,
  energyAmount,
  fieldBoostFactor,
  fieldCapacity,
  gatherAmount,
  giftedFactor,
  levelFactor,
  movespeedAmount,
  productionAmount,
} from "./formulas.ts";
import type {
  Bee,
  BeeStats,
  DetectedCombo,
  Effect,
  Equipment,
  Field,
  FieldCapacityResult,
  FieldContextEntry,
  HiveCalculationInput,
  HiveCalculationResult,
  HiveCell,
  HiveCombo,
  HiveEntry,
  HiveStats,
  Loadout,
  LoadoutSlot,
  MutationType,
} from "./types.ts";

export interface GameData {
  bees: Bee[];
  equipment: Equipment[];
  combos: HiveCombo[];
  fields: Field[];
  mutations: MutationType[];
}

export const ORDER_ASSUMPTION =
  "Ordre de calcul : les ajouts plats de capacité sont additionnés avant le Capacity Multiplier (hypothèse : la wiki ne précise pas l'ordre) ; les mutations plates s'ajoutent avant les multiplicateurs et les mutations en % s'appliquent après tous les autres modificateurs (confirmé par BSSMeta, guide Mutations & Gifted).";

export interface LoadoutSlotSpec {
  slot: LoadoutSlot;
  label: string;
  kind: Equipment["kind"];
  side?: "Left Shoulder" | "Right Shoulder";
}

export const LOADOUT_SLOTS: LoadoutSlotSpec[] = [
  { slot: "tool", label: "Outil", kind: "tool" },
  { slot: "bag", label: "Sac", kind: "bag" },
  { slot: "mask", label: "Masque / chapeau", kind: "mask" },
  { slot: "leftGuard", label: "Épaule gauche", kind: "guard", side: "Left Shoulder" },
  { slot: "rightGuard", label: "Épaule droite", kind: "guard", side: "Right Shoulder" },
  { slot: "belt", label: "Ceinture", kind: "belt" },
  { slot: "boots", label: "Bottes", kind: "boots" },
];

export const DEFAULT_LOADOUT: Loadout = {
  tool: "petal-wand",
  bag: "coconut-canister",
  mask: "diamond-mask",
  leftGuard: "crimson-guard",
  rightGuard: "cobalt-guard",
  belt: "coconut-belt",
  boots: "gummy-boots",
};

export function equipmentFitsSlot(item: Equipment, spec: LoadoutSlotSpec): boolean {
  if (item.kind !== spec.kind) return false;
  if (spec.side) return item.slotDetail === spec.side;
  return true;
}

export function fieldAliases(fieldId: string): string[] {
  const out = [fieldId];
  if (fieldId.endsWith("-patch")) out.push(fieldId.slice(0, -"-patch".length));
  if (fieldId === "pine-tree-forest") out.push("pine-tree");
  return out;
}

function factorFromFieldMap(map: Record<string, number>, fieldId: string): number {
  for (const alias of fieldAliases(fieldId)) {
    if (map[alias] !== undefined) return map[alias];
  }
  return 1;
}

export interface ComputeHiveStatsOptions {
  slots?: number;
  extraEffects?: Effect[];
  includeCombos?: boolean;
  gridRows?: number;
}

/**
 * Calcule les statistiques agrégées d'une ruche : stuff + bonus Gifted (uniques par type)
 * + effets des Hive Combos actifs + effets manuels.
 */
export function computeHiveStats(
  cells: HiveEntry[],
  loadout: Loadout | undefined,
  data: GameData,
  opts: ComputeHiveStatsOptions = {},
): HiveStats {
  const warnings: string[] = [];
  const inputs: EffectInput[] = [];
  const passives: HiveStats["passives"] = [];
  const beeById = new Map(data.bees.map((b) => [b.id, b]));
  const equipmentById = new Map(data.equipment.map((e) => [e.id, e]));
  const validCells: HiveEntry[] = [];

  for (const cell of cells) {
    if (!cell.beeId) continue;
    if (!beeById.has(cell.beeId)) {
      warnings.push(`Abeille inconnue ignorée : ${cell.beeId}`);
      continue;
    }
    validCells.push(cell);
  }
  const beeCount = validCells.length;
  const giftedCount = validCells.filter((c) => c.gifted).length;

  // 1. Bonus Gifted de ruche : un seul par type d'abeille.
  const seenGifted = new Map<string, number>();
  for (const cell of validCells) {
    if (!cell.gifted || !cell.beeId) continue;
    seenGifted.set(cell.beeId, (seenGifted.get(cell.beeId) ?? 0) + 1);
  }
  const uniqueGiftedTypes = seenGifted.size;
  for (const [beeId, count] of seenGifted) {
    const bee = beeById.get(beeId)!;
    const effects = parseGiftedBonus(bee.giftedHiveBonus);
    for (const effect of effects) {
      inputs.push({ effect, source: `Gifted ${bee.name}`, sourceType: "gifted" });
    }
    if (count > 1) {
      warnings.push(`Gifted ${bee.name} ×${count} : le bonus de ruche ne se cumule pas (appliqué une fois).`);
    }
  }

  // 2. Équipement.
  const specBySlot = new Map(LOADOUT_SLOTS.map((s) => [s.slot, s]));
  for (const spec of LOADOUT_SLOTS) {
    const id = loadout?.[spec.slot];
    if (!id) continue;
    const item = equipmentById.get(id);
    if (!item) {
      warnings.push(`Équipement introuvable ignoré (${spec.label}) : ${id}`);
      continue;
    }
    if (!equipmentFitsSlot(item, spec)) {
      warnings.push(`${item.name} ne va pas dans l'emplacement « ${spec.label} » : ignoré.`);
      continue;
    }
    for (const effect of item.effects) {
      inputs.push({ effect, source: item.name, sourceType: "equipment" });
    }
    for (const p of item.passives) {
      passives.push({ name: p.name, requirement: p.requirement ?? null, source: item.name });
    }
  }

  // 3. Hive Combos.
  const withPos: HiveCell[] = validCells
    .filter((c) => typeof c.c === "number" && typeof c.r === "number")
    .map((c) => ({
      c: c.c as number,
      r: c.r as number,
      beeId: c.beeId,
      gifted: c.gifted,
      level: c.level,
      mutation: c.mutation,
    }));
  const rows = Math.max(opts.gridRows ?? 0, ...withPos.map((c) => c.r), 5);
  let activeCombos: DetectedCombo[] = [];
  let unparsedComboEffects: string[] = [];
  if (opts.includeCombos !== false && withPos.length > 0) {
    const detected = detectCombos(withPos, data.combos, { rows });
    activeCombos = detected.active;
    if (detected.conflicts > 0) {
      warnings.push(`${detected.conflicts} combo(s) potentiel(s) ignoré(s) pour cause de chevauchement.`);
    }
    const comboFx = effectsFromCombos(activeCombos.map((c) => c.combo));
    unparsedComboEffects = comboFx.unparsed;
    for (const effect of comboFx.effects) {
      inputs.push({ effect, source: "Hive Combo", sourceType: "combo" });
    }
  }

  // 4. Effets manuels (buffs, etc.).
  for (const effect of opts.extraEffects ?? []) {
    inputs.push({ effect, source: "Effet manuel", sourceType: "custom" });
  }

  const effects = aggregateEffects(inputs);

  // --- Capacité ---
  const capBase = addFlat(effects, "capacity");
  const capPct = addPct(effects, "capacity");
  const capMul = addMul(effects, "capacity");
  const capMultiplier = (1 + capPct / 100) * capMul;
  const capTotal = capacityTotal(capBase, 0, capPct, capMul);

  // --- Pollen ---
  const factorFor = (stat: string) => statFactor(effects, stat);
  const globalPct = addPct(effects, "pollen");
  const fieldFactors: Record<string, number> = {};
  const fieldCapacityFactors: Record<string, number> = {};
  for (const group of [effects.pct, effects.mul]) {
    for (const key of Object.keys(group)) {
      if (key.startsWith("fieldPollen.")) fieldFactors[key.slice("fieldPollen.".length)] = 1;
      if (key.startsWith("fieldCapacity.")) fieldCapacityFactors[key.slice("fieldCapacity.".length)] = 1;
    }
  }
  for (const key of Object.keys(fieldFactors)) {
    fieldFactors[key] = (1 + (effects.pct[`fieldPollen.${key}`] ?? 0) / 100) * (effects.mul[`fieldPollen.${key}`] ?? 1);
  }
  for (const key of Object.keys(fieldCapacityFactors)) {
    fieldCapacityFactors[key] = (1 + (effects.pct[`fieldCapacity.${key}`] ?? 0) / 100) * (effects.mul[`fieldCapacity.${key}`] ?? 1);
  }

  // --- Conversion ---
  const convertRatePct = 100 + addPct(effects, "convertRate");
  const convertRateFactor = factorFor("convertRate");
  const blueConvertRateFactor = convertRateFactor + addPct(effects, "blueConvertRate") / 100;
  const redConvertRateFactor = convertRateFactor + addPct(effects, "redConvertRate") / 100;
  const atHiveMultiplier = factorFor("hiveConvertRate");
  const instantConversionPct = addPct(effects, "instantConversion");
  const whiteInstant = instantConversionPct + addPct(effects, "instantWhiteConversion");
  const redInstant = instantConversionPct + addPct(effects, "instantRedConversion");
  const blueInstant = instantConversionPct + addPct(effects, "instantBlueConversion");
  const honeyPerPollenPct = (100 + addPct(effects, "honeyPerPollen")) * addMul(effects, "honeyPerPollen");

  // --- Combat ---
  const criticalChanceRaw = addPct(effects, "criticalChance");
  const defenseRaw = addPct(effects, "defense");

  // --- Utilité ---
  const beeMovespeedFactor = factorFor("beeMovespeed");
  const playerMovespeedMultiplier = factorFor("playerMovespeed") * (1 + addPct(effects, "playerMovespeedPct") / 100);

  if (beeCount === 0) warnings.push("Ruche vide : seuls les effets du stuff sont comptés.");

  return {
    beeCount,
    slots: opts.slots ?? Math.max(25, beeCount),
    giftedCount,
    uniqueGiftedTypes,
    effects,
    capacity: {
      base: capBase,
      flatBonus: 0,
      pctBonus: capPct,
      mulFactor: capMul,
      multiplier: capMultiplier,
      total: capTotal,
    },
    pollen: {
      globalPct,
      globalFactor: factorFor("pollen"),
      whiteFactor: factorFor("whitePollen"),
      redFactor: factorFor("redPollen"),
      blueFactor: factorFor("bluePollen"),
      beeGatherPollenPct: addPct(effects, "beeGatherPollen"),
      beeGatherPollenFactor: factorFor("beeGatherPollen"),
      toolPollenPct: addPct(effects, "toolPollen"),
      toolPollenFactor: factorFor("toolPollen"),
      fieldFactors,
      fieldCapacityFactors,
    },
    conversion: {
      convertRatePct,
      convertRateFactor,
      blueConvertRateFactor,
      redConvertRateFactor,
      atHiveMultiplier,
      instantConversionPct,
      whiteInstantConversionPct: whiteInstant,
      redInstantConversionPct: redInstant,
      blueInstantConversionPct: blueInstant,
      honeyPerPollenPct,
    },
    combat: {
      beeAttackFlat: addFlat(effects, "beeAttack"),
      attackMultiplier: factorFor("attackMult"),
      // Base Critical Power = 200 % (×2), cf. BSSwiki Critical Hits / Stats (28 déc. 2026).
      criticalChancePct: criticalChanceRaw,
      criticalPowerPct: CRITICAL_POWER_BASE_PCT + addPct(effects, "criticalPower"),
      superCritChancePct: addPct(effects, "superCritChance"),
      superCritPowerPct: SUPER_CRIT_POWER_BASE_PCT + addPct(effects, "superCritPower"),
      defensePct: clamp(defenseRaw, 0, MAX_DEFENSE_PCT),
      lootLuckPct: addPct(effects, "lootLuck"),
    },
    utility: {
      beeMovespeedPct: (beeMovespeedFactor - 1) * 100,
      playerMovespeedPct: (playerMovespeedMultiplier - 1) * 100,
      playerMovespeedMultiplier,
      abilityRatePct: addPct(effects, "abilityRate"),
      tokenLifespanPct: addPct(effects, "tokenLifespan"),
      bondFromTreatsPct: addPct(effects, "bondFromTreats"),
      gooPct: addPct(effects, "goo"),
      giftedBeePollenPct: addPct(effects, "giftedBeePollen"),
      giftedBeePollenFactor: factorFor("giftedBeePollen"),
      gridWidth: 5,
    },
    passives,
    activeCombos,
    unparsedComboEffects,
    warnings,
  };
}

export interface ComputeBeeOptions {
  field?: Field | null;
  applyColorBonus?: boolean;
  /** Taux de collecte par niveau (0,10 selon Stats ; 0,05 selon la page Bond). */
  gatherPerLevel?: number;
}

/**
 * Calcule les stats d'une abeille dans le contexte d'une ruche.
 * Les valeurs gatherAmount/convertAmount des seeds sont déjà celles du niveau 1
 * (modificateurs propres inclus) : ne pas ré-appliquer ownedStatModifiers.
 */
export function computeBeeStats(
  bee: Bee,
  entry: { gifted?: boolean; level?: number; mutation?: { id: string; value: number } | null },
  hive: HiveStats,
  data: Pick<GameData, "mutations">,
  opts: ComputeBeeOptions = {},
): BeeStats {
  const notes: string[] = [];
  const level = clamp(Math.round(entry.level ?? 1), 1, MAX_BEE_LEVEL);
  const gifted = !!entry.gifted;
  const gatherRate = opts.gatherPerLevel ?? GATHER_PER_LEVEL;
  const mutation = entry.mutation ?? null;
  const mutType: MutationType | undefined = mutation ? data.mutations.find((m) => m.id === mutation.id) : undefined;
  const mutValue = mutation && mutType ? mutation.value : 0;

  const gatherFlat = mutation?.id === "gather-flat" ? mutValue : 0;
  const gatherPct = mutation?.id === "gather-percent" ? mutValue : 0;
  const convertFlat = mutation?.id === "convert-flat" ? mutValue : 0;
  const convertPct = mutation?.id === "convert-percent" ? mutValue : 0;
  const attackFlat = mutation?.id === "attack-flat" ? mutValue : 0;
  const attackPct = mutation?.id === "attack-percent" ? mutValue : 0;
  const energyPct = mutation?.id === "energy" ? mutValue : 0;
  const instantPct = mutation?.id === "instant" ? mutValue : 0;
  const moveFlat = mutation?.id === "movespeed" ? mutValue : 0;

  const lfGather = levelFactor(level, gatherRate);
  const gf = giftedFactor(gifted);
  const color = bee.color;
  const field = opts.field ?? null;
  let colorBonus = 1;
  if (opts.applyColorBonus !== false && field && (color === "Blue" || color === "Red")) {
    const share = color === "Blue" ? field.colorShares.blue : field.colorShares.red;
    colorBonus = 1 + COLOR_MATCH_GATHER_BONUS * clamp(share, 0, 1);
  }

  const rawGather = gatherAmount(bee.gatherAmount, level, gifted, {
    perLevel: gatherRate,
    flatBonus: gatherFlat,
    pctBonus: gatherPct,
  });
  const effectiveGather = rawGather * hive.pollen.beeGatherPollenFactor * colorBonus;

  const colorConvertFactor =
    color === "Blue"
      ? hive.conversion.blueConvertRateFactor
      : color === "Red"
        ? hive.conversion.redConvertRateFactor
        : hive.conversion.convertRateFactor;
  const convertPerCycle = productionAmount(bee.convertAmount, level, gifted, colorConvertFactor * 100, {
    flatBonus: convertFlat,
    pctBonus: convertPct,
  });

  const energy = energyAmount(bee.energy, level, 1, 0, energyPct);
  const speed = movespeedAmount(bee.speed, level, hive.utility.beeMovespeedPct, moveFlat);

  let attackFlatBonus = hive.combat.beeAttackFlat;
  if (color === "Red") attackFlatBonus += addFlat(hive.effects, "redBeeAttack");
  if (color === "Blue") attackFlatBonus += addFlat(hive.effects, "blueBeeAttack");
  if (color === "Colorless") attackFlatBonus += addFlat(hive.effects, "colorlessBeeAttack");
  const attack = (bee.attack + attackFlatBonus + attackFlat) * hive.combat.attackMultiplier * gf * (1 + attackPct / 100);

  let instantConversionPct = hive.conversion.instantConversionPct;
  if (color === "Blue") instantConversionPct = hive.conversion.blueInstantConversionPct;
  if (color === "Red") instantConversionPct = hive.conversion.redInstantConversionPct;
  if (color === "Colorless") instantConversionPct = hive.conversion.whiteInstantConversionPct;
  instantConversionPct += instantPct;

  if (gatherRate !== GATHER_PER_LEVEL) {
    notes.push(`Taux de collecte par niveau personnalisé : +${Math.round(gatherRate * 1000) / 10} %.`);
  }

  const gatherSeconds = bee.gatherSeconds > 0 ? bee.gatherSeconds : 4;
  const convertSeconds = bee.convertSeconds > 0 ? bee.convertSeconds : 4;

  return {
    beeId: bee.id,
    name: bee.name,
    color,
    rarity: bee.rarity,
    level,
    gifted,
    mutation,
    gather: {
      amountPerGather: effectiveGather,
      seconds: gatherSeconds,
      perSecond: effectiveGather / gatherSeconds,
      levelFactor: lfGather,
      giftedFactor: gf,
      colorBonusFactor: colorBonus,
    },
    convert: {
      amountPerCycle: convertPerCycle,
      seconds: convertSeconds,
      perSecond: convertPerCycle / convertSeconds,
      levelFactor: lfGather,
      giftedFactor: gf,
      convertRateFactor: colorConvertFactor,
      atHiveFactor: hive.conversion.atHiveMultiplier,
    },
    energy,
    speed,
    attack,
    instantConversionPct,
    notes,
  };
}

function colorPollenFactor(hive: HiveStats, color: string): number {
  if (color === "Blue") return hive.pollen.blueFactor;
  if (color === "Red") return hive.pollen.redFactor;
  if (color === "Colorless") return hive.pollen.whiteFactor;
  return 1;
}

export function computeFieldCapacity(hive: HiveStats, field: Field): FieldCapacityResult {
  const colorPct = {
    white: addPct(hive.effects, "whiteFieldCapacity"),
    red: addPct(hive.effects, "redFieldCapacity"),
    blue: addPct(hive.effects, "blueFieldCapacity"),
  };
  const specificFactor = factorFromFieldMap(hive.pollen.fieldCapacityFactors, field.id);
  const specificPct = (specificFactor - 1) * 100;
  const res = fieldCapacity(hive.capacity.total, colorPct, field.colorShares, specificPct);
  return {
    fieldId: field.id,
    baseCapacity: hive.capacity.total,
    colorBonusPct: res.colorBonusPct,
    fieldBonusPct: res.fieldBonusPct,
    effectiveCapacity: res.effective,
  };
}

/** Facteur pollen global d'un champ (hors abeilles, outils, field boost et couleur d'abeille). */
export function fieldPollenFactor(hive: HiveStats, field: Field | null): number {
  if (!field) return hive.pollen.globalFactor;
  const colorMix =
    hive.pollen.whiteFactor * field.colorShares.white +
    hive.pollen.redFactor * field.colorShares.red +
    hive.pollen.blueFactor * field.colorShares.blue;
  const specific = factorFromFieldMap(hive.pollen.fieldFactors, field.id);
  return hive.pollen.globalFactor * colorMix * specific;
}

/** Calcul complet utilisé par l'API /calculate. */
export function calculateHive(input: HiveCalculationInput, data: GameData): HiveCalculationResult {
  const cells = input.cells ?? [];
  const slots = input.slots ?? Math.max(25, cells.length);
  const loadout = { ...(input.loadout ?? {}) };
  const warnings: string[] = [];
  const assumptions: string[] = [];

  const stats = computeHiveStats(cells, loadout, data, {
    slots,
    extraEffects: input.extraEffects as Effect[] | undefined,
    gridRows: Math.max(5, ...cells.map((c) => c.r ?? 0)),
  });
  warnings.push(...stats.warnings);

  const equipmentById = new Map(data.equipment.map((e) => [e.id, e]));
  const equipped = LOADOUT_SLOTS.map((spec) => {
    const id = loadout[spec.slot];
    const item = id ? equipmentById.get(id) ?? null : null;
    return { slot: spec.slot, item: item && equipmentFitsSlot(item, spec) ? item : null };
  });

  const field = input.fieldId ? data.fields.find((f) => f.id === input.fieldId) ?? null : null;
  if (input.fieldId && !field) warnings.push(`Champ inconnu : ${input.fieldId}`);
  const stacks = clamp(Math.floor(input.fieldBoostStacks ?? 0), 0, 4);
  const boostFactor = fieldBoostFactor(stacks);
  const fieldFactor = fieldPollenFactor(stats, field);
  const fcap = field ? computeFieldCapacity(stats, field) : null;

  const beeById = new Map(data.bees.map((b) => [b.id, b]));
  const boostPollen = boostFactor;
  const bees: FieldContextEntry[] = [];
  let selectedBee: BeeStats | null = null;

  cells.forEach((cell, index) => {
    if (!cell.beeId) return;
    const bee = beeById.get(cell.beeId);
    if (!bee) return;
    const colorBonus = input.applyColorBonus !== false;
    const bstats = computeBeeStats(bee, cell, stats, data, { field, applyColorBonus: colorBonus });
    const colorPol = colorPollenFactor(stats, bee.color);
    const specificFieldFactor = field ? factorFromFieldMap(stats.pollen.fieldFactors, field.id) : 1;
    const effectiveGather =
      bstats.gather.amountPerGather * stats.pollen.globalFactor * (field ? colorPol * specificFieldFactor : 1) * boostPollen;
    const gatherSeconds = bstats.gather.seconds;
    bees.push({
      beeId: bee.id,
      name: bee.name,
      color: bee.color,
      level: bstats.level,
      gifted: bstats.gifted,
      mutation: bstats.mutation,
      gatherPerGather: bstats.gather.amountPerGather,
      gatherPerSecond: bstats.gather.perSecond,
      effectiveGatherPerSecond: effectiveGather / gatherSeconds,
      convertPerSecond: bstats.convert.perSecond,
      atHiveConvertPerSecond: bstats.convert.perSecond * bstats.convert.atHiveFactor,
      attack: bstats.attack,
      energy: bstats.energy,
      speed: bstats.speed,
      instantConversionPct: bstats.instantConversionPct,
    });
    if (input.beeIndex === index) selectedBee = bstats;
  });

  assumptions.push(ORDER_ASSUMPTION);
  assumptions.push(
    "Collecte par niveau : +5 % (confirmé — page Bond du 17 déc. 2026 et BSSwiki Bond du 28 déc. 2026 : « Gather reduced from +10% on April 5, 2019 »). La page Stats du 5 déc. 2026 indique encore +10 % : c'est l'ancienne valeur, non retenue.",
  );
  assumptions.push(
    "Critiques : Critical Power de base = 200 % (×2), confirmé par BSSwiki (28 déc. 2026) et la page Critical Hits. Super-Crit : pollen × (1 + Super-Crit Power / 100), dégâts × (1 + 0,33 × Super-Crit Power / 100) — un Super-Crit de base vaut ×2 pollen et ×1,33 dégâts par rapport à un critique.",
  );
  assumptions.push(
    "Capacité de base = (sac + ajouts statiques) × multiplicateur ; le bonus de capacité de champ coloré est interpolé linéairement selon la part de la couleur dans le champ (hypothèse : la wiki ne donne que des exemples 100 % monochromes).",
  );
  assumptions.push(
    "Les lignes de Hive Combo non chiffrées ou non reconnues ne sont pas transformées en statistiques : elles restent listées comme effets descriptifs.",
  );
  if (stacks >= 3) {
    assumptions.push(
      "Field Boost : les sources indiquent +100 % par stack, un plafond ×4 et 4 stacks ; le facteur est plafonné à ×4 (un cumul additif de 4 stacks donnerait ×5).",
    );
  }
  if (field) {
    assumptions.push(
      "Le bonus de collecte de couleur (+50 %) est appliqué au prorata de la part de la couleur de l'abeille dans le champ (100 % pour un champ monochrome).",
    );
  }

  return {
    stats,
    loadout,
    equipped,
    field,
    fieldCapacity: fcap,
    fieldBoost: { stacks, factor: boostFactor, pollenFactor: boostPollen },
    fieldPollenFactor: fieldFactor,
    bees,
    selectedBee,
    warnings,
    assumptions,
  };
}

/** Ré-export pratique pour les tests et l'interface. */
export {
  GATHER_PER_LEVEL,
  GATHER_PER_LEVEL_BOND_PAGE,
  GATHER_PER_LEVEL_STATS_PAGE,
  resizeHiveCells,
};
