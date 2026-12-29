import type { MutationType } from "./types.ts";

/**
 * Moteur de formules déterministe.
 *
 * Sources vérifiées le 29 déc. 2026 :
 *  - beeswarmsimulatorwiki.com (Stats, Bond, Critical Hits, System Page, Hive, Field Boost) ;
 *  - bsswiki.org (Stats, Bond, Critical Hits, Bee Attack — éditées les 28 déc. 2026), utilisée
 *    pour trancher les divergences de la wiki principale ;
 *  - BSSMeta (guides 2026, données JSON).
 *
 * Les incertitudes restantes sont explicitement retournées ou documentées ici.
 */

/**
 * +5 % de collecte par niveau au-dessus de 1 (confirmé) :
 *  - page Bond de beeswarmsimulatorwiki (17 déc. 2026) : « +5% gather amount » ;
 *  - BSSwiki Bond (28 déc. 2026) : « Gather reduced from +10% on April 5, 2019 ».
 * La page Stats de beeswarmsimulatorwiki (5 déc. 2026) indique encore +10 % : c'est
 * l'ANCIENNE valeur, conservée ci-dessous pour documenter la divergence.
 */
export const GATHER_PER_LEVEL = 0.05;
export const GATHER_PER_LEVEL_BOND_PAGE = 0.05;
export const GATHER_PER_LEVEL_STATS_PAGE = 0.10;
export const PRODUCTION_PER_LEVEL = 0.10;
export const ENERGY_PER_LEVEL = 0.05;
export const MOVESPEED_PER_LEVEL = 0.03;
export const GIFTED_MULTIPLIER = 1.5;
export const MAX_BEE_LEVEL = 25;

/**
 * Power critique de base : 200 % (soit ×2 sur les coups critiques).
 * Sources : BSSwiki Critical Hits & Stats (28 déc. 2026) — « base 200% Critical Power
 * (×2 multiplier on Critical Hits) » ; « doubled at its base power ».
 * L'ancien moteur utilisait 100 % par erreur (un critique ne faisait alors que ×1).
 */
export const CRITICAL_POWER_BASE_PCT = 200;
/** Super-Crit Power de base : 100 % (le Super-Crit vaut ×2 pollen et ×1,33 dégâts d'un critique). */
export const SUPER_CRIT_POWER_BASE_PCT = 100;
/** Un Super-Crit augmente les dégâts de 33 % de son Super-Crit Power (contre 100 % pour le pollen). */
export const SUPER_CRIT_DAMAGE_EFFICIENCY = 0.33;

/**
 * Plafonds « observés » cités par la System Page (28 déc. 2026) : « the most ... outside of
 * challenges and seasonal events ». Ce ne sont PAS des plafonds de formule : la page Critical Hits
 * (27 déc. 2026) donne des cumuls supérieurs (>100 % de Critical Chance, 2 558 % de Critical
 * Power en Robo Bear Challenge) et BSSwiki liste des valeurs plus élevées encore. Le moteur ne
 * tronque donc PAS ces statistiques ; ces constantes restent documentaires.
 */
export const MAX_CRITICAL_CHANCE_PCT = 96;
export const MAX_CRITICAL_POWER_PCT = 2259;
export const MAX_SUPER_CRIT_CHANCE_PCT = 57;
export const MAX_SUPER_CRIT_POWER_PCT = 2190;
/** Défense maximale hors Emergency Coconut Shield (System Page, 28 déc. 2026). */
export const MAX_DEFENSE_PCT = 60;
export const COLOR_MATCH_GATHER_BONUS = 0.5;
export const MAX_FIELD_BOOST_STACKS = 4;
export const FIELD_BOOST_BONUS_PER_STACK = 1.0;
export const FIELD_BOOST_MAX_FACTOR = 4.0;

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function round(value: number, decimals = 2): number {
  const f = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * f) / f;
}

export function levelFactor(level: number, perLevel = GATHER_PER_LEVEL): number {
  return 1 + perLevel * (Math.max(1, level) - 1);
}

export function giftedFactor(gifted: boolean): number {
  return gifted ? GIFTED_MULTIPLIER : 1;
}

/** Gather Amount d'une abeille (hors bonus de ruche, mutation et bonus de couleur). */
export function gatherAmount(
  base: number,
  level: number,
  gifted: boolean,
  opts: { perLevel?: number; flatBonus?: number; pctBonus?: number } = {},
): number {
  const { perLevel = GATHER_PER_LEVEL, flatBonus = 0, pctBonus = 0 } = opts;
  return (base + flatBonus) * levelFactor(level, perLevel) * giftedFactor(gifted) * (1 + pctBonus / 100);
}

/** Production Amount d'une abeille (hors bonus de ruche, mutation, HPP et Honey at Hive). */
export function productionAmount(
  convertAmount: number,
  level: number,
  gifted: boolean,
  convertRatePct = 100,
  opts: { perLevel?: number; flatBonus?: number; pctBonus?: number } = {},
): number {
  const { perLevel = PRODUCTION_PER_LEVEL, flatBonus = 0, pctBonus = 0 } = opts;
  return (
    (convertAmount + flatBonus) *
    levelFactor(level, perLevel) *
    (convertRatePct / 100) *
    giftedFactor(gifted) *
    (1 + pctBonus / 100)
  );
}

export function energyAmount(base: number, level: number, polarPower = 1, flatBonus = 0, pctBonus = 0): number {
  return base * levelFactor(level, ENERGY_PER_LEVEL) * (1 + pctBonus / 100) * polarPower + flatBonus;
}

export function movespeedAmount(base: number, level: number, bonusPct = 0, flatBonus = 0): number {
  return (base + flatBonus) * levelFactor(level, MOVESPEED_PER_LEVEL) * (1 + bonusPct / 100);
}

export function attackAmount(base: number, flatBonus: number, attackMultiplier: number, gifted: boolean, pctBonus = 0): number {
  return (base + flatBonus) * attackMultiplier * giftedFactor(gifted) * (1 + pctBonus / 100);
}

/** Capacité de base = (sac + ajouts statiques) × multiplicateur. */
export function capacityTotal(base: number, flatBonus: number, pctBonus: number, mulFactor = 1): number {
  return (base + flatBonus) * (1 + pctBonus / 100) * mulFactor;
}

/** Capacité de champ coloré : application linéaire selon la part de la couleur dans le champ (hypothèse). */
export function fieldCapacity(
  capacity: number,
  colorFieldCapacityPct: { white: number; red: number; blue: number },
  colorShares: { white: number; red: number; blue: number },
  specificFieldCapacityPct = 0,
): { colorBonusPct: number; fieldBonusPct: number; effective: number } {
  const colorBonusPct =
    (colorFieldCapacityPct.white * colorShares.white +
      colorFieldCapacityPct.red * colorShares.red +
      colorFieldCapacityPct.blue * colorShares.blue) as number;
  const effective = capacity * (1 + colorBonusPct / 100 + specificFieldCapacityPct / 100);
  return { colorBonusPct, fieldBonusPct: specificFieldCapacityPct, effective };
}

/**
 * Field Boost : +100 % de pollen par stack, plafond ×4 (15 min).
 * Les sources mentionnent aussi « +400 % » et « 4 stacks » : le facteur est plafonné à ×4.
 */
export function fieldBoostFactor(stacks: number): number {
  const s = clamp(Math.floor(stacks), 0, MAX_FIELD_BOOST_STACKS);
  return Math.min(1 + FIELD_BOOST_BONUS_PER_STACK * s, FIELD_BOOST_MAX_FACTOR);
}

/** Qualité d'une Star Amulet : types Gifted découverts / 45 (ou /50 pour Supreme). */
export function starAmuletQuality(giftedTypes: number, supreme = false): number {
  return clamp(giftedTypes / (supreme ? 50 : 45), 0, 1);
}

/**
 * Nectar : buff = min + (max − min) × (t / 86400)^0,7, arrondi au millième.
 * t = secondes restantes.
 */
export function nectarMultiplier(min: number, max: number, seconds: number): number {
  const t = clamp(seconds, 0, 86400);
  return round(min + (max - min) * (t / 86400) ** 0.7, 3);
}

/** Borne haute d'une mutation au niveau donné (interpolation linéaire, wiki Mutation). */
export function mutationHighAtLevel(type: MutationType, level: number): number {
  const lvl = clamp(Math.round(level), 1, MAX_BEE_LEVEL);
  const lvlPct = (lvl - 1) / (MAX_BEE_LEVEL - 1);
  const max = type.maxByLevel[type.maxByLevel.length - 1] ?? type.min;
  return round(type.min + (max - type.min) * lvlPct, 2);
}

/**
 * Critiques et Super-Crits (vérifiés).
 *
 * - Critical Power s'exprime en % : 300 % => facteur ×3 ; base 200 % (×2).
 * - Super-Crit : d'abord un coup critique (il faut Critical Chance puis Super-Crit Chance).
 * - Pollen Super-Crit = pollen critique × (1 + Super-Crit Power / 100).
 *   À 100 % de Super-Crit Power : ×2 par rapport à un critique normal.
 * - Dégâts Super-Crit = dégâts critiques × (1 + 0,33 × Super-Crit Power / 100).
 *   À 100 % : +33 % par rapport à un critique normal ; « les Super-Crits n'augmentent
 *   les dégâts qu'à 33 % de l'effet du pollen » (System Page, BSSwiki).
 * - Le pollen d'un Super-Crit est converti instantanément (non modélisé dans le rendement).
 */
export function criticalPowerFactor(criticalPowerPct: number): number {
  return Math.max(0, criticalPowerPct) / 100;
}

export function superCritMultipliers(
  criticalPowerPct: number,
  superCritPowerPct: number,
): { pollen: number; damage: number } {
  const crit = criticalPowerFactor(criticalPowerPct);
  const superPower = Math.max(0, superCritPowerPct) / 100;
  return {
    pollen: crit * (1 + superPower),
    damage: crit * (1 + SUPER_CRIT_DAMAGE_EFFICIENCY * superPower),
  };
}

/**
 * Dégâts moyens par attaque : espère le critique puis le Super-Crit.
 * - sans Super-Crit (scChance = 0) : attack × (1 + cc × (critMul − 1)) ;
 * - avec Super-Crit : chaque critique a scChance de devenir Super-Crit et d'être
 *   multiplié par (1 + 0,33 × scPower / 100).
 */
export function expectedHitDamage(
  attack: number,
  criticalChancePct: number,
  criticalPowerPct: number,
  superCritChancePct = 0,
  superCritPowerPct: number = SUPER_CRIT_POWER_BASE_PCT,
): number {
  const critChance = clamp(criticalChancePct, 0, 100) / 100;
  const superChance = clamp(superCritChancePct, 0, 100) / 100;
  const critMul = criticalPowerFactor(criticalPowerPct);
  const superMul = 1 + SUPER_CRIT_DAMAGE_EFFICIENCY * (Math.max(0, superCritPowerPct) / 100);
  const nonCrit = Math.max(0, 1 - critChance);
  const critOnly = critChance * (1 - superChance);
  const superCrit = critChance * superChance;
  return attack * (nonCrit + critOnly * critMul + superCrit * critMul * superMul);
}

/**
 * Précision d'une attaque selon l'écart de niveau (Bond / Bee Attack, BSSwiki 28 déc. 2026) :
 * chance de toucher = 1 / 2^(niveauMob − niveauAbeille). 100 % si l'abeille est au niveau du mob
 * ou au-dessus ; 50 % à −1 niveau, 25 % à −2, 12,5 % à −3, etc.
 */
export function hitChance(beeLevel: number, mobLevel: number): number {
  const gap = Math.max(0, mobLevel - beeLevel);
  return 1 / 2 ** gap;
}

/**
 * Chance de butin après Loot Luck (wiki Loot Luck ; BSSwiki Stats 28 déc. 2026) :
 *   chanceFinale = 1 − (1 − chanceBase) ^ (1 + Loot Luck / 100)
 * Loot Luck s'exprime en % (100 % = une « roll » supplémentaire). Fonctionne en probabilité [0..1].
 */
export function lootChance(baseChance: number, lootLuckPct: number): number {
  const base = clamp(baseChance, 0, 1);
  const luckFactor = 1 + Math.max(0, lootLuckPct) / 100;
  return 1 - (1 - base) ** luckFactor;
}

/**
 * Conversion instantanée « unique » : chaque source s'applique séquentiellement au pollen restant.
 * Deux sources de 50 % laissent 1 × 0,5 × 0,5 = 0,25 (soit 75 % convertis), pas 100 %.
 */
export function uniqueInstantConversionPct(sourcesPct: number[]): number {
  const remaining = sourcesPct.reduce((acc, pct) => acc * (1 - clamp(pct, 0, 100) / 100), 1);
  return (1 - remaining) * 100;
}

export function defenseMitigation(defensePct: number): number {
  return 1 - clamp(defensePct, 0, MAX_DEFENSE_PCT) / 100;
}

/** Formule d'attaque complète (page Stats) : (base + bonus plats) × multiplicateur × 1,5 si Gifted. */
export function attackFormula(base: number, flatBonus: number, attackMultiplier: number, gifted: boolean): number {
  return (base + flatBonus) * attackMultiplier * giftedFactor(gifted);
}

/** Formule de vitesse complète (page Stats). */
export function movespeedFormula(base: number, level: number, ninjaGiftedPct: number, playtimeBadgePct: number): number {
  return base * levelFactor(level, MOVESPEED_PER_LEVEL) * (1 + ninjaGiftedPct / 100 + playtimeBadgePct / 100);
}

/** Formule d'énergie complète (page Stats). */
export function energyFormula(base: number, level: number, polarPower: number, energyMutationFlat: number): number {
  return base * levelFactor(level, ENERGY_PER_LEVEL) * polarPower + energyMutationFlat;
}

/** Formule de gather complète (page Stats), avant bonus de couleur. */
export function gatherFormula(base: number, level: number, gifted: boolean, beeGatherPollenPct = 0): number {
  return base * levelFactor(level, GATHER_PER_LEVEL) * giftedFactor(gifted) * (1 + beeGatherPollenPct / 100);
}

/** Formule de production complète (page Stats), avant HPP. */
export function productionFormula(
  convertAmount: number,
  convertAmountBonus: number,
  level: number,
  gifted: boolean,
  convertRatePct = 100,
): number {
  return (convertAmount + convertAmountBonus) * levelFactor(level, PRODUCTION_PER_LEVEL) * (convertRatePct / 100) * giftedFactor(gifted);
}
