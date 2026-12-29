import type {
  AggregatedEffects,
  Effect,
  EffectContribution,
  EffectMode,
  HiveCombo,
} from "./types.ts";

const STAT_ALIASES: Record<string, string> = {
  "pollen": "pollen",
  "white pollen": "whitePollen",
  "red pollen": "redPollen",
  "blue pollen": "bluePollen",
  "capacity": "capacity",
  "convert rate": "convertRate",
  "convert rate at hive": "hiveConvertRate",
  "blue bee convert rate": "blueConvertRate",
  "red bee convert rate": "redConvertRate",
  "convert amount": "convertAmount",
  "instant conversion": "instantConversion",
  "instant white conversion": "instantWhiteConversion",
  "instant red conversion": "instantRedConversion",
  "instant blue conversion": "instantBlueConversion",
  "instant flame conversion": "instantFlameConversion",
  "instant bomb conversion": "instantBombConversion",
  "instant bubble conversion": "instantBubbleConversion",
  "honey per pollen": "honeyPerPollen",
  "honey at hive": "honeyAtHive",
  "honey from tokens": "honeyFromTokens",
  "bee attack": "beeAttack",
  "attack multiplier": "attackMult",
  "red bee attack": "redBeeAttack",
  "blue bee attack": "blueBeeAttack",
  "colorless bee attack": "colorlessBeeAttack",
  "defense": "defense",
  "bee ability rate": "abilityRate",
  "critical chance": "criticalChance",
  "critical power": "criticalPower",
  "super-crit chance": "superCritChance",
  "super-crit power": "superCritPower",
  "loot luck": "lootLuck",
  "bee gather pollen": "beeGatherPollen",
  "pollen from bees": "beeGatherPollen",
  "pollen from bee gathering": "beeGatherPollen",
  "tool pollen": "toolPollen",
  "pollen from tools": "toolPollen",
  "gifted bee pollen": "giftedBeePollen",
  "goo": "goo",
  "goo conversion": "gooConversion",
  "bomb pollen": "bombPollen",
  "bomb power": "bombPower",
  "buzz bomb pollen": "buzzBombPollen",
  "red bomb pollen": "redBombPollen",
  "blue bomb pollen": "blueBombPollen",
  "flame pollen": "flamePollen",
  "bubble pollen": "bubblePollen",
  "white field capacity": "whiteFieldCapacity",
  "red field capacity": "redFieldCapacity",
  "blue field capacity": "blueFieldCapacity",
  "move speed": "movespeed",
  "movespeed": "movespeed",
  "player movespeed": "playerMovespeed",
  "bee movespeed": "beeMovespeed",
  "jump power": "jumpPower",
  "movement collection": "movementCollection",
  "ability token lifespan": "tokenLifespan",
  "bubble duration": "bubbleDuration",
  "flame duration": "flameDuration",
  "mark duration": "markDuration",
  "bond from treats": "bondFromTreats",
  "bond from battle": "bondFromBattle",
  "ticket chance": "ticketChance",
  "monster respawn time": "mobRespawn",
  "mob respawn time": "mobRespawn",
  "event bee ability pollen": "eventAbilityPollen",
  "mark ability pollen": "markAbilityPollen",
  "bee ability pollen": "abilityPollen",
  "event bee pollen": "eventBeePollen",
  "ability duplication chance": "abilityDuplicationChance",
  "unique instant conversion": "uniqueInstantConversion",
  "boosts from clouds": "cloudBoosts",
  "nectar": "nectar",
  "pollen mark duration": "markDuration",
  "honey mark duration": "honeyMarkDuration",
  "petal pollen": "petalPollen",
};

const FIELD_SLUGS: Record<string, string> = {
  "pine tree": "pine-tree-forest",
  "pine tree forest": "pine-tree-forest",
  "pineapple": "pineapple-patch",
  "pineapple patch": "pineapple-patch",
  "pepper": "pepper-patch",
  "pepper patch": "pepper-patch",
  "pumpkin": "pumpkin-patch",
  "pumpkin patch": "pumpkin-patch",
  "mountain top": "mountain-top",
  "blue flower": "blue-flower",
  "sunflower": "sunflower",
  "dandelion": "dandelion",
  "mushroom": "mushroom",
  "clover": "clover",
  "spider": "spider",
  "bamboo": "bamboo",
  "strawberry": "strawberry",
  "stump": "stump",
  "cactus": "cactus",
  "rose": "rose",
  "coconut": "coconut",
  "ant": "ant",
  "hub": "hub",
  "mixed brick": "mixed-brick",
  "blue brick": "blue-brick",
  "red brick": "red-brick",
  "white brick": "white-brick",
};

export function slugify(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function fieldSlug(label: string): string | null {
  const base = label.trim().toLowerCase().replace(/\s+field$/, "").replace(/\s+/g, " ");
  return FIELD_SLUGS[base] ?? null;
}

/** Convertit un libellé (anglais, tel qu'affiché dans le jeu) en clé de stat interne. */
export function normalizeStatLabel(label: string): string {
  const raw = label.trim().toLowerCase().replace(/\s+/g, " ").replace(/\.$/, "");
  if (STAT_ALIASES[raw]) return STAT_ALIASES[raw];

  const beeAttack = raw.match(/^(.+?)\s+bee attack$/);
  if (beeAttack) return `beeAttack.${slugify(beeAttack[1])}`;

  const cap = raw.match(/^(.+?)\s+field capacity$/);
  if (cap) {
    const key = fieldSlug(cap[1]);
    if (key) return `fieldCapacity.${key}`;
  }

  const pol = raw.match(/^(.+?)(?:\s+field)?\s+pollen$/);
  if (pol) {
    const key = fieldSlug(pol[1]);
    if (key) return `fieldPollen.${key}`;
  }

  if (raw.startsWith("fieldpollen.") || raw.startsWith("fieldcapacity.")) {
    return raw.replace("fieldpollen.", "fieldPollen.").replace("fieldcapacity.", "fieldCapacity.");
  }
  return raw.replace(/[^a-z0-9.-]+/g, "_");
}

/**
 * Analyse une ligne d'effet du type « +25% Blue Pollen », « x1.1 Capacity »,
 * « +1 Bee Attack » ou « -15% Mob Respawn Time ».
 * Retourne un effet `mode: "text"` pour les descriptions non chiffrées
 * (les combos en contiennent beaucoup) et null uniquement pour une ligne vide.
 */
export function parseEffectLine(line: string): Effect | null {
  const raw = line.trim().replace(/\.$/, "");
  if (!raw) return null;

  let m = raw.match(/^[x×]\s*([\d.]+)\s+(.+)$/i);
  if (m) {
    const value = Number(m[1]);
    if (!Number.isFinite(value)) return null;
    const label = m[2].trim();
    const stat = normalizeStatLabel(label);
    return { stat: fieldAwareStat(stat, label), mode: "mul", value, raw, label };
  }

  m = raw.match(/^([+-])\s*([\d,.]+)\s*(%?)\s*(.+)$/);
  if (m) {
    const sign = m[1] === "-" ? -1 : 1;
    const value = sign * Number(m[2].replace(/,/g, ""));
    if (!Number.isFinite(value)) return null;
    const isPct = m[3] === "%";
    const label = m[4].trim();
    if (!label) return null;
    let stat = normalizeStatLabel(label);
    if (stat === "beeAttack" && isPct) stat = "attackMult";
    if (stat === "playerMovespeed" && isPct) stat = "playerMovespeedPct";
    return {
      stat: fieldAwareStat(stat, label),
      mode: isPct ? "pct" : "flat",
      value,
      raw,
      label,
    };
  }
  return { stat: "text", mode: "text", value: raw, raw };
}

function fieldAwareStat(stat: string, label: string): string {
  // « Coconut Field Pollen » -> normalizeStatLabel a déjà produit fieldPollen.coconut.
  // Pour les champs sans entrée dédiée, on garde la clé générique.
  if (label.toLowerCase().endsWith(" field pollen") && !stat.startsWith("fieldPollen.")) {
    const key = fieldSlug(label);
    if (key) return `fieldPollen.${key}`;
  }
  return stat;
}

/** Analyse le Gifted Hive Bonus d'une abeille (plusieurs effets séparés par des virgules). */
export function parseGiftedBonus(text: string): Effect[] {
  if (!text || !text.trim()) return [];
  const parts = text
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const effects: Effect[] = [];
  for (const part of parts) {
    const eff = parseEffectLine(part);
    if (eff) {
      effects.push(eff);
    } else {
      effects.push({ stat: "text", mode: "text", value: part, raw: part });
    }
  }
  return effects;
}

export function isNumericEffect(effect: Effect): effect is Effect & { mode: Exclude<EffectMode, "text">; value: number } {
  return effect.mode !== "text" && typeof effect.value === "number" && Number.isFinite(effect.value);
}

export function emptyAggregatedEffects(): AggregatedEffects {
  return { flat: {}, pct: {}, mul: {}, texts: [], passives: [], contributions: [] };
}

export interface EffectInput {
  effect: Effect;
  source: string;
  sourceType: EffectContribution["sourceType"];
}

/** Additionne / multiplie les effets selon leur mode. */
export function aggregateEffects(inputs: EffectInput[]): AggregatedEffects {
  const agg = emptyAggregatedEffects();
  for (const { effect, source, sourceType } of inputs) {
    if (effect.stat === "passive") {
      if (effect.name) {
        agg.passives.push({ name: effect.name, requirement: effect.requirement ?? null, source });
      }
      continue;
    }
    if (!isNumericEffect(effect)) {
      const value = String(effect.value ?? effect.raw ?? "");
      if (value) {
        agg.texts.push({ stat: effect.stat, value, source });
        agg.contributions.push({ stat: effect.stat, mode: "text", value, source, sourceType, raw: effect.raw });
      }
      continue;
    }

    let stat = effect.stat;
    let mode: "flat" | "pct" | "mul" = effect.mode;
    let value = effect.value;

    // Les équipements expriment la capacité de champ coloré en multiplicateur (x1.25)
    // alors que les bonus Gifted l'expriment en pourcentage (+20%). On normalise en %.
    if (/^(white|red|blue)FieldCapacity$/.test(stat) && mode === "mul") {
      mode = "pct";
      value = (value - 1) * 100;
    }

    agg.contributions.push({ stat, mode, value, source, sourceType, raw: effect.raw });
    if (mode === "flat") {
      agg.flat[stat] = (agg.flat[stat] ?? 0) + value;
    } else if (mode === "pct") {
      agg.pct[stat] = (agg.pct[stat] ?? 0) + value;
    } else {
      agg.mul[stat] = (agg.mul[stat] ?? 1) * value;
    }
  }
  return agg;
}

export function addPct(agg: AggregatedEffects, stat: string): number {
  return agg.pct[stat] ?? 0;
}

export function addFlat(agg: AggregatedEffects, stat: string): number {
  return agg.flat[stat] ?? 0;
}

export function addMul(agg: AggregatedEffects, stat: string): number {
  return agg.mul[stat] ?? 1;
}

/** Facteur = (1 + pourcentage/100) × multiplicateurs. */
export function statFactor(agg: AggregatedEffects, stat: string): number {
  return (1 + addPct(agg, stat) / 100) * addMul(agg, stat);
}

export function additiveFactor(pctValue: number, mulValue = 1): number {
  return (1 + pctValue / 100) * mulValue;
}

/**
 * Extrait les effets chiffrés et reconnus des Hive Combos.
 * Les effets descriptifs (ex. « Haste lobs Buzz Bomb ») ne sont pas transformés en stats :
 * ils sont conservés dans `unparsed` pour être affichés tels quels.
 */
export function effectsFromCombos(combos: HiveCombo[]): { effects: Effect[]; unparsed: string[] } {
  const effects: Effect[] = [];
  const unparsed: string[] = [];
  for (const combo of combos) {
    for (const line of combo.effects) {
      const parsed = parseEffectLine(line);
      if (parsed && parsed.mode !== "text" && !parsed.stat.startsWith("beeAttack.")) {
        effects.push({ ...parsed, raw: `${line} (${combo.name})` });
      } else {
        unparsed.push(`${combo.name}: ${line}`);
      }
    }
  }
  return { effects, unparsed };
}

export function formatEffect(effect: Effect): string {
  if (effect.mode === "text") return String(effect.value);
  const n = effect.value as number;
  const rounded = Number.isInteger(n) ? String(n) : String(Math.round(n * 1000) / 1000);
  if (effect.mode === "mul") return `×${rounded}`;
  if (effect.mode === "pct") return `${n >= 0 ? "+" : ""}${rounded}%`;
  return `${n >= 0 ? "+" : ""}${rounded}`;
}

export const STAT_LABELS_FR: Record<string, string> = {
  pollen: "Pollen",
  whitePollen: "Pollen blanc",
  redPollen: "Pollen rouge",
  bluePollen: "Pollen bleu",
  capacity: "Capacité",
  convertRate: "Convert Rate",
  hiveConvertRate: "Convert Rate at Hive",
  blueConvertRate: "Convert Rate (abeilles bleues)",
  redConvertRate: "Convert Rate (abeilles rouges)",
  convertAmount: "Convert Amount",
  instantConversion: "Conversion instantanée",
  instantWhiteConversion: "Conversion instantanée blanche",
  instantRedConversion: "Conversion instantanée rouge",
  instantBlueConversion: "Conversion instantanée bleue",
  instantFlameConversion: "Conversion instantanée des flammes",
  instantBombConversion: "Conversion instantanée des bombes",
  instantBubbleConversion: "Conversion instantanée des bulles",
  honeyPerPollen: "Honey Per Pollen",
  honeyAtHive: "Honey at Hive",
  honeyFromTokens: "Honey From Tokens",
  beeAttack: "Bee Attack",
  attackMult: "Attack Multiplier",
  redBeeAttack: "Red Bee Attack",
  blueBeeAttack: "Blue Bee Attack",
  colorlessBeeAttack: "Colorless Bee Attack",
  defense: "Défense",
  abilityRate: "Bee Ability Rate",
  criticalChance: "Critical Chance",
  criticalPower: "Critical Power",
  superCritChance: "Super-Crit Chance",
  superCritPower: "Super-Crit Power",
  lootLuck: "Loot Luck",
  beeGatherPollen: "Bee Gather Pollen",
  toolPollen: "Tool Pollen",
  giftedBeePollen: "Gifted Bee Pollen",
  goo: "Goo",
  gooConversion: "Goo Conversion",
  bombPollen: "Bomb Pollen",
  bombPower: "Bomb Power",
  buzzBombPollen: "Buzz Bomb Pollen",
  redBombPollen: "Red Bomb Pollen",
  blueBombPollen: "Blue Bomb Pollen",
  flamePollen: "Flame Pollen",
  bubblePollen: "Bubble Pollen",
  whiteFieldCapacity: "White Field Capacity",
  redFieldCapacity: "Red Field Capacity",
  blueFieldCapacity: "Blue Field Capacity",
  playerMovespeed: "Player Movespeed (multiplicateur)",
  playerMovespeedPct: "Player Movespeed (%)",
  beeMovespeed: "Bee Movespeed",
  jumpPower: "Jump Power",
  movementCollection: "Movement Collection",
  tokenLifespan: "Ability Token Lifespan",
  bubbleDuration: "Bubble Duration",
  flameDuration: "Flame Duration",
  markDuration: "Mark Duration",
  bondFromTreats: "Bond From Treats",
  bondFromBattle: "Bond From Battle",
  ticketChance: "Ticket Chance",
  mobRespawn: "Mob Respawn Time",
  abilityPollen: "Bee Ability Pollen",
  eventAbilityPollen: "Event Bee Ability Pollen",
  markAbilityPollen: "Mark Ability Pollen",
  eventBeePollen: "Event Bee Pollen",
  abilityDuplicationChance: "Ability Duplication Chance",
  uniqueInstantConversion: "Unique Instant Conversion",
  cloudBoosts: "Boosts From Clouds",
  nectar: "Nectar",
  toolRate: "Pollen par seconde (outil)",
  toolRateNote: "Note sur le taux de l'outil",
  text: "Description",
};

export function statLabel(stat: string): string {
  if (STAT_LABELS_FR[stat]) return STAT_LABELS_FR[stat];
  if (stat.startsWith("fieldPollen.")) return `Pollen du champ ${stat.slice(12)}`;
  if (stat.startsWith("fieldCapacity.")) return `Capacité du champ ${stat.slice(14)}`;
  if (stat.startsWith("beeAttack.")) return `Bee Attack (${stat.slice(10)})`;
  return stat;
}
