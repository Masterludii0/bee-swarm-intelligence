// Types partagés entre le moteur de calcul, l'API et l'interface.

export type EffectMode = "flat" | "pct" | "mul" | "text";

export interface Effect {
  stat: string;
  mode: EffectMode;
  value: number | string;
  raw?: string;
  label?: string;
  name?: string;
  requirement?: string | null;
}

export interface Passive {
  name: string;
  requirement?: string | null;
}

export interface BeeAbility {
  name: string;
  description: string;
  gifted: boolean;
}

export interface Bee {
  id: string;
  name: string;
  slug: string;
  rarity: "Common" | "Rare" | "Epic" | "Legendary" | "Mythic" | "Event" | string;
  color: "Colorless" | "Red" | "Blue" | string;
  event: boolean;
  description: string;
  energy: number;
  energyUnlimited: boolean;
  speed: number;
  attack: number;
  gatherAmount: number;
  gatherSeconds: number;
  convertAmount: number;
  convertSeconds: number;
  giftedHiveBonus: string;
  ownedStatModifiers: string;
  abilities: BeeAbility[];
  favoriteTreat: string;
  likes: string[];
  dislikes: string[];
  obtain: string;
  wikiUpdated: string;
  source: string;
  dataset?: Record<string, unknown>;
  notes?: string;
}

export interface MutationType {
  id: string;
  name: string;
  effect: string;
  percent: boolean;
  min: number;
  maxByLevel: number[];
}

export type EquipmentKind = "tool" | "bag" | "mask" | "guard" | "belt" | "boots";

export interface Ingredient {
  item: string;
  quantity: number;
}

export interface Equipment {
  id: string;
  name: string;
  kind: EquipmentKind;
  category: string;
  slotDetail: string | null;
  stats: string[];
  passives: Passive[];
  effects: Effect[];
  costRaw: string[];
  honey: number | null;
  ingredients: Ingredient[];
  requirements: string[];
  source: string;
  url: string;
  verifiedAt: string;
}

export interface HiveSlotPrice {
  slot: number;
  price: number;
  total: number;
}

export interface Field {
  id: string;
  name: string;
  colorShares: { white: number; red: number; blue: number };
  size: { label: string; cols: number | null; rows: number | null; flowers: number | null };
  beesRequired: number;
  requirementLabel: string;
  hiveFit: string | null;
  access: "normal" | "special" | string;
  source: string;
  verifiedAt: string;
}

export interface Petal {
  color: string;
  effect: string;
  fields: string;
}

export interface AmuletLine {
  stat: string;
  range: string;
}

export interface Amulet {
  id: string;
  name: string;
  shortName: string;
  type: string;
  description: string;
  obtain: string;
  reviewedFor: string[];
  targets: Record<string, string[]>;
  communityTip: string | null;
  exampleTier: string | null;
  possibleLines: AmuletLine[];
  source: string;
  verifiedAt: string;
}

export interface BeequipPoolLine {
  scope: "bee" | "hive" | string;
  stat: string;
  range: string;
  max: string;
}

export interface BeequipBuild {
  tier: string;
  count?: number;
  runOn?: string;
  targets?: string[];
  notes?: string;
  sourceKeys?: string[];
}

export interface Beequip {
  id: string;
  name: string;
  beesmas: boolean;
  pool: BeequipPoolLine[];
  builds: Record<string, BeequipBuild | string | number | null | undefined>;
  source: string;
  verifiedAt: string;
}

export interface ComboSlot {
  c: number;
  r: number;
  bee: string;
  gifted: boolean;
}

export interface HiveCombo {
  id: string;
  name: string;
  group: string;
  effects: string[];
  mutation: string | null;
  reward: { item: string; amount: number } | null;
  slots: ComboSlot[];
  size: number;
  shape: { cols: number; rows: number };
  needsGifted: boolean;
  source: string;
  secondarySource: string;
  verifiedAt: string;
  status: string;
  note: string;
}

export interface MobDrop {
  item: string;
  icon: string | null;
  amount: string | null;
  chance: string;
}

export interface Mob {
  name: string;
  image: string | null;
  type: string;
  locations: string;
  level: string;
  health: string;
  respawn: string;
  giftedVicious: string;
  drops: MobDrop[];
}

export interface Quest {
  n: number | string | null;
  name: string;
  tasks: string[];
  reward: string[];
  flag: string | null;
}

export interface QuestGroup {
  stage: number | null;
  title: string;
  quests: Quest[];
}

export interface Npc {
  id: string;
  name: string;
  questCount: number;
  groups: QuestGroup[];
}

export interface ItemEntry {
  name: string;
  href: string;
  category: string;
  icon: string | null;
  text: string;
  where: string;
  verified: boolean;
}

export interface Recipe {
  ingredients: Record<string, number>;
  [key: string]: unknown;
}

export interface LevelingData {
  version: number;
  reviewed: string;
  sources: Record<string, string>;
  _note: string;
  bondToReach: Record<string, number>;
  treatPrice: { min: number; max: number; note: string };
  treats: { id: string; name: string; bond: number; honey?: boolean; icon?: string | null; note?: string }[];
  bonuses: { id: string; label: string; percent: number }[];
  moonAmuletMax: number;
}

export interface KnowledgeFormula {
  name: string;
  expression: string;
  note?: string | null;
}

export interface KnowledgeValue {
  label: string;
  value: string;
}

export interface KnowledgeSourceRef {
  key: string;
  title: string;
  url: string;
}

export type KnowledgeStatus = "confirmé" | "expérimental" | "dataminé" | "théorique" | "obsolète";

export interface KnowledgeEntry {
  id: string;
  name: string;
  category: string;
  summary: string;
  description: string;
  howItWorks: string;
  stats: string[];
  formulas: KnowledgeFormula[];
  values: KnowledgeValue[];
  multipliers: string[];
  conditions: string[];
  interactions: string[];
  synergies: string[];
  restrictions: string[];
  examples: string[];
  sources: KnowledgeSourceRef[];
  verifiedAt: string;
  ingestedAt: string;
  gameVersion: string;
  confidence: string;
  status: KnowledgeStatus | string;
  tags: string[];
  derived?: boolean;
}

export interface SourceEntry {
  id: string;
  title: string;
  url: string;
  publisher: string;
  type: string;
  updated: string;
  note?: string | null;
  checkedAt: string;
}

// ---------------------------------------------------------------------------
// Configuration de ruche et de stuff
// ---------------------------------------------------------------------------

export interface MutationSelection {
  id: string;
  value: number;
}

export interface HiveEntry {
  beeId: string;
  gifted?: boolean;
  level?: number;
  mutation?: MutationSelection | null;
  c?: number;
  r?: number;
}

export interface HiveCell {
  c: number;
  r: number;
  beeId: string | null;
  gifted?: boolean;
  level?: number;
  mutation?: MutationSelection | null;
}

export interface HiveConfig {
  slots: number;
  cells: HiveCell[];
}

export interface Loadout {
  tool?: string | null;
  bag?: string | null;
  mask?: string | null;
  leftGuard?: string | null;
  rightGuard?: string | null;
  belt?: string | null;
  boots?: string | null;
}

export type LoadoutSlot = keyof Loadout;

// ---------------------------------------------------------------------------
// Effets agrégés et stats de ruche
// ---------------------------------------------------------------------------

export interface EffectContribution {
  stat: string;
  mode: EffectMode;
  value: number | string;
  source: string;
  sourceType: "equipment" | "gifted" | "combo" | "custom";
  raw?: string;
}

export interface AggregatedEffects {
  flat: Record<string, number>;
  pct: Record<string, number>;
  mul: Record<string, number>;
  texts: { stat: string; value: string; source: string }[];
  passives: { name: string; requirement?: string | null; source: string }[];
  contributions: EffectContribution[];
}

export interface BeeStats {
  beeId: string;
  name: string;
  color: string;
  rarity: string;
  level: number;
  gifted: boolean;
  mutation: MutationSelection | null;
  gather: { amountPerGather: number; seconds: number; perSecond: number; levelFactor: number; giftedFactor: number; colorBonusFactor: number };
  convert: { amountPerCycle: number; seconds: number; perSecond: number; levelFactor: number; giftedFactor: number; convertRateFactor: number; atHiveFactor: number };
  energy: number;
  speed: number;
  attack: number;
  instantConversionPct: number;
  notes: string[];
}

export interface FieldCapacityResult {
  fieldId: string;
  baseCapacity: number;
  colorBonusPct: number;
  fieldBonusPct: number;
  effectiveCapacity: number;
}

export interface HiveStats {
  beeCount: number;
  slots: number;
  giftedCount: number;
  uniqueGiftedTypes: number;
  effects: AggregatedEffects;
  capacity: {
    base: number;
    flatBonus: number;
    pctBonus: number;
    mulFactor: number;
    multiplier: number;
    total: number;
  };
  pollen: {
    globalPct: number;
    globalFactor: number;
    whiteFactor: number;
    redFactor: number;
    blueFactor: number;
    beeGatherPollenPct: number;
    beeGatherPollenFactor: number;
    toolPollenPct: number;
    toolPollenFactor: number;
    fieldFactors: Record<string, number>;
    fieldCapacityFactors: Record<string, number>;
  };
  conversion: {
    convertRatePct: number;
    convertRateFactor: number;
    blueConvertRateFactor: number;
    redConvertRateFactor: number;
    atHiveMultiplier: number;
    instantConversionPct: number;
    whiteInstantConversionPct: number;
    redInstantConversionPct: number;
    blueInstantConversionPct: number;
    honeyPerPollenPct: number;
  };
  combat: {
    beeAttackFlat: number;
    attackMultiplier: number;
    criticalChancePct: number;
    criticalPowerPct: number;
    superCritChancePct: number;
    superCritPowerPct: number;
    defensePct: number;
    lootLuckPct: number;
  };
  utility: {
    beeMovespeedPct: number;
    playerMovespeedPct: number;
    playerMovespeedMultiplier: number;
    abilityRatePct: number;
    tokenLifespanPct: number;
    bondFromTreatsPct: number;
    gooPct: number;
    giftedBeePollenPct: number;
    giftedBeePollenFactor: number;
    gridWidth: number;
  };
  passives: { name: string; requirement?: string | null; source: string }[];
  activeCombos: DetectedCombo[];
  unparsedComboEffects: string[];
  warnings: string[];
}

export interface DetectedCombo {
  combo: HiveCombo;
  cells: { c: number; r: number; beeId: string }[];
}

export interface HiveCalculationInput {
  cells: HiveEntry[];
  slots?: number;
  loadout?: Loadout;
  fieldId?: string | null;
  fieldBoostStacks?: number;
  applyColorBonus?: boolean;
  beeIndex?: number | null; // index dans cells pour le détail d'une abeille
  extraEffects?: { stat: string; mode: EffectMode; value: number; label?: string }[];
}

export interface FieldContextEntry {
  beeId: string;
  name: string;
  color: string;
  level: number;
  gifted: boolean;
  mutation: MutationSelection | null;
  gatherPerGather: number;
  gatherPerSecond: number;
  effectiveGatherPerSecond: number;
  convertPerSecond: number;
  atHiveConvertPerSecond: number;
  attack: number;
  energy: number;
  speed: number;
  instantConversionPct: number;
}

export interface HiveCalculationResult {
  stats: HiveStats;
  loadout: Loadout;
  equipped: { slot: LoadoutSlot; item: Equipment | null }[];
  field: Field | null;
  fieldCapacity: FieldCapacityResult | null;
  fieldBoost: { stacks: number; factor: number; pollenFactor: number };
  fieldPollenFactor: number;
  bees: FieldContextEntry[];
  selectedBee?: BeeStats | null;
  warnings: string[];
  assumptions: string[];
}

// ---------------------------------------------------------------------------
// Optimiseur, planificateurs, agent
// ---------------------------------------------------------------------------

export type HiveColor = "Blue" | "Red" | "White" | "Mixed";
export type OptimizerObjective = "honey" | "pollen" | "capacity" | "attack" | "balanced";

export interface OptimizerRequest {
  color?: HiveColor;
  objective?: OptimizerObjective;
  slots?: number;
  level?: number;
  giftedAll?: boolean;
  currentHive?: string[];
  candidates?: string[];
  maxPerType?: number;
  allowEvents?: boolean;
  loadout?: Loadout;
}

export interface OptimizerChange {
  action: "add" | "replace" | "remove";
  slot: number;
  from: string | null;
  to: string | null;
  gain: number;
}

export interface OptimizerResult {
  color: HiveColor;
  objective: OptimizerObjective;
  scoreBefore: number;
  scoreAfter: number;
  hiveBefore: string[];
  hiveAfter: string[];
  changes: OptimizerChange[];
  countsBefore: Record<string, number>;
  countsAfter: Record<string, number>;
  evaluation: {
    score: number;
    components: Record<string, number>;
    capacity: number;
    activeCombos: string[];
    stats: HiveStats;
  };
  iterations: number;
  evaluated: number;
  meta: {
    heuristic: string;
    notGlobalOptimum: true;
    source: string;
    status: string;
    /** Méthode effectivement exécutée (ex. « glouton + échanges + amorces combos »). */
    method?: string;
    /** Nombre de ruches de départ (amorces) évaluées en plus de la ruche initiale. */
    seedsTried?: number;
    /** Nombre total de Hive Combos actifs dans la ruche finale. */
    activeCombos?: number;
  };
}

export interface PlanLevelingRequest {
  beeId?: string;
  fromLevel: number;
  toLevel: number;
  currentBond?: number;
  bondFromTreatsPct?: number;
  treatPrice?: number;
  useGiftedPuppy?: boolean;
  includeStarTreat?: boolean;
}

export interface PlanLevelingResult {
  beeId: string | null;
  beeName: string | null;
  fromLevel: number;
  toLevel: number;
  bondNeeded: number;
  levels: { level: number; bond: number; cumulative: number }[];
  treats: number;
  treatsPerLevel: { level: number; treats: number }[];
  honeys: number;
  treatPrice: number;
  bondFromTreatsPct: number;
  treatBond: number;
  notes: string[];
}

export interface PlanResourcesRequest {
  target: string; // nom ou id d'équipement / item / recette
  owned?: Record<string, number>;
  honey?: number;
  craftDepth?: number;
}

export interface PlanResourcesResult {
  target: string;
  targetType: "equipment" | "recipe";
  direct: Record<string, number>;
  missingDirect: Record<string, number>;
  raw: Record<string, number>;
  missingRaw: Record<string, number>;
  honeyNeeded: number;
  honeyMissing: number;
  owned: Record<string, number>;
  expansion: { item: string; quantity: number; recipe: Record<string, number> | null; crafted: boolean }[];
  notes: string[];
}

export interface PlanQuestsRequest {
  npc?: string;
  stage?: number | null;
  search?: string;
  field?: string;
  limit?: number;
}

export interface PlanQuestsResult {
  npc: string | null;
  npcName: string | null;
  totalMatched: number;
  groups: { title: string; stage: number | null; quests: { n: number | string | null; name: string; tasks: string[]; reward: string[]; flag: string | null }[] }[];
  notes: string[];
}

export interface PlanCombatRequest {
  mob: string;
  cells?: HiveEntry[];
  slots?: number;
  loadout?: Loadout;
  targetHealth?: number;
  fieldId?: string | null;
  /** Niveau du mob utilisé pour la précision (par défaut : le plus haut de la fiche du mob). */
  mobLevel?: number;
}

export interface PlanCombatResult {
  mob: Mob;
  targetHealth: number;
  healthOptions: number[];
  expectedWaveDamage: number;
  expectedAttacksNeeded: number;
  criticalChancePct: number;
  criticalPowerPct: number;
  superCritChancePct: number;
  superCritPowerPct: number;
  defensePct: number;
  mobLevel: number;
  /** Précision moyenne des abeilles de la ruche contre ce niveau (en %). */
  hitChancePct: number;
  rawAttackSum: number;
  effectiveAttackSum: number;
  giftedVicious: boolean;
  respawnEstimate: string;
  drops: MobDrop[];
  assumptions: string[];
  stats: HiveStats;
}

export interface NectarBuffResult {
  label: string;
  min: number;
  max: number;
  value: number;
  unit: "x" | "pct";
  formatted: string;
}

export interface NectarResult {
  nectar: string;
  seconds: number;
  hours: number;
  planter: string | null;
  planterMultiplier: number;
  buffs: NectarBuffResult[];
  honeyPerPollenPct: number;
  fields: string[];
  domain: string[];
  note: string;
}

export interface ComparisonConfig {
  name: string;
  cells: HiveEntry[];
  slots?: number;
  loadout?: Loadout;
  fieldId?: string | null;
}

export interface ComparisonResult {
  field: Field | null;
  configs: {
    name: string;
    totals: {
      capacity: number;
      fieldCapacity: number;
      capacityMultiplier: number;
      globalPollenFactor: number;
      convertRateFactor: number;
      atHiveMultiplier: number;
      instantConversionPct: number;
      honeyPerPollenPct: number;
      expectedAttackWave: number;
      criticalChancePct: number;
      criticalPowerPct: number;
      defensePct: number;
      lootLuckPct: number;
      gatherPerSecond: number;
      convertPerSecond: number;
      activeCombos: number;
    };
    activeCombos: string[];
    stats: HiveStats;
  }[];
  winners: Record<string, string>;
  assumptions: string[];
}

export interface RetrievedKnowledge {
  entry: KnowledgeEntry;
  score: number;
  ftsScore: number;
  vectorScore: number;
  matchedTerms: string[];
}

export interface ChatSource {
  id: string;
  title: string;
  url: string;
  knowledgeId?: string;
}

export interface ChatToolCall {
  tool: string;
  input: Record<string, unknown>;
  summary: string;
  data?: unknown;
}

export interface ChatResponse {
  answer: string;
  language: "fr" | "en";
  mode: "llm" | "deterministic";
  model: string | null;
  intent: string;
  sources: ChatSource[];
  retrieved: { id: string; name: string; score: number }[];
  toolCalls: ChatToolCall[];
  suggestions: string[];
  warnings: string[];
}

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

/** Ligne de stat structurée lue dans la System Page du jeu (menu Système → Character Stats). */
export interface SystemStatEntry {
  section: string;
  label: string;
  key: string;
  value: string;
}

/** Informations extraites d'un snapshot joueur collé (script Lua BSS Player Snapshot v1). */
export interface PlayerSnapshotInfo {
  playerName?: string | null;
  declaredSlots?: number | null;
  declaredBees?: number | null;
  fieldId?: string | null;
  fieldName?: string | null;
  currencies?: Record<string, number>;
  reportedStats?: string[];
  buffs?: string[];
  items?: string[];
  attributes?: string[];
  mutationFamilies?: { cell: string; family: string; value?: number }[];
  /** Beequips (équipements d'abeille) lus sur les cellules : listés, non modélisés par le calculateur. */
  beequips?: { cell: string; bee: string; name: string; known: boolean }[];
  /** Notes écrites par le script Lua (ex. menu Système vide). */
  notes?: string[];
  /** Stats structurées de la System Page en jeu (font foi : elles incluent amulettes, beequips, buffs…). */
  systemStats?: SystemStatEntry[];
  warnings?: string[];
}

export interface ChatRequest {
  message: string;
  history?: ChatMessage[];
  context?: {
    cells?: HiveEntry[];
    slots?: number;
    loadout?: Loadout;
    fieldId?: string | null;
  };
  /** Renseigné en interne par handleChat lorsqu'un bloc « BSS PLAYER SNAPSHOT » est collé. */
  playerSnapshot?: PlayerSnapshotInfo;
  /** Amulettes du joueur saisies manuellement (texte libre : nom + stats telles qu'affichées en jeu). */
  playerAmulets?: string;
}
