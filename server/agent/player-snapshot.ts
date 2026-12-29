import { LOADOUT_SLOTS, equipmentFitsSlot } from "../../shared/stats.ts";
import type { Bee, Beequip, Equipment, Field, HiveEntry, Loadout, LoadoutSlot, MutationSelection } from "../../shared/types.ts";
import type { PlayerSnapshotInfo, SystemStatEntry } from "../../shared/types.ts";

/**
 * Analyse du bloc « BSS PLAYER SNAPSHOT v1 » produit par scripts/roblox/collect_player_stats.lua.
 *
 * Le bloc est un format texte clé=valeur, volontairement lisible par l'IA et analysable ici :
 *   === BSS PLAYER SNAPSHOT v1 ===
 *   player=Masterludii0
 *   currency_honey=...
 *   HIVE_CELL c=1 r=1 bee=tadpole name=Tadpole_Bee level=12 gifted=1 mutation=- beequip=-
 *   STUFF tool=dark-scythe bag=coconut-canister ...
 *   RAW_STATS ...
 *   === END BSS PLAYER SNAPSHOT ===
 */

export const SNAPSHOT_START = "=== BSS PLAYER SNAPSHOT v1 ===";
export const SNAPSHOT_END = "=== END BSS PLAYER SNAPSHOT ===";

export interface SnapshotMutationNote {
  cell: string;
  family: string;
  value?: number;
}

export interface SnapshotBeequipNote {
  cell: string;
  bee: string;
  raw: string;
  name: string;
  known: boolean;
}

export interface ParsedPlayerSnapshot extends PlayerSnapshotInfo {
  found: boolean;
  playerName: string | null;
  slots: number | null;
  declaredBees: number | null;
  fieldId: string | null;
  fieldName: string | null;
  currencies: Record<string, number>;
  cells: HiveEntry[];
  unknownBees: string[];
  loadout: Loadout;
  loadoutUnmatched: string[];
  reportedStats: string[];
  systemStats: SystemStatEntry[];
  buffs: string[];
  items: string[];
  attributes: string[];
  rawPopup: string[];
  notes: string[];
  mutationFamilies: SnapshotMutationNote[];
  beequips: SnapshotBeequipNote[];
  unknownBeequips: string[];
  warnings: string[];
}

export interface ParsedMutationContext {
  cells: HiveEntry[];
  mutationFamilies: SnapshotMutationNote[];
  warnings: string[];
  unknownBees: string[];
  playerName: string | null;
  slots: number | null;
  declaredBees: number | null;
  currencies: Record<string, number>;
  reportedStats: string[];
  buffs: string[];
  items: string[];
  attributes: string[];
  rawPopup: string[];
  notes: string[];
}

const MUTATION_IDS = new Set<string>([
  "energy",
  "instant",
  "movespeed",
  "critical",
  "ability",
  "attack-flat",
  "attack-percent",
  "convert-flat",
  "convert-percent",
  "gather-flat",
  "gather-percent",
]);

const AMBIGUOUS_FAMILIES: Record<string, { flat: string; pct: string }> = {
  attack: { flat: "attack-flat", pct: "attack-percent" },
  convert: { flat: "convert-flat", pct: "convert-percent" },
  gather: { flat: "gather-flat", pct: "gather-percent" },
};

const DIRECT_FAMILIES = new Set(["energy", "instant", "movespeed", "critical", "ability"]);

function normalizeName(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

/** Sépare un bloc snapshot du message et renvoie la question restante. */
export function extractSnapshotBlock(text: string): { found: boolean; block: string; rest: string } {
  const raw = text ?? "";
  const start = raw.indexOf(SNAPSHOT_START);
  if (start < 0) return { found: false, block: "", rest: raw.trim() };
  const endIdx = raw.indexOf(SNAPSHOT_END, start);
  if (endIdx < 0) {
    return { found: true, block: raw.slice(start).trim(), rest: raw.slice(0, start).trim() };
  }
  const end = endIdx + SNAPSHOT_END.length;
  const block = raw.slice(start, end).trim();
  const rest = [raw.slice(0, start).trim(), raw.slice(end).trim()].filter(Boolean).join("\n");
  return { found: true, block, rest };
}

function parseKv(rest: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const pair of rest.trim().split(/\s+/)) {
    const eq = pair.indexOf("=");
    if (eq <= 0) continue;
    out[pair.slice(0, eq).toLowerCase()] = pair.slice(eq + 1);
  }
  return out;
}

function toNumber(raw: string | undefined): number | undefined {
  if (raw === undefined || raw === "" || raw === "-") return undefined;
  const n = Number(raw.replace(/,/g, ""));
  return Number.isFinite(n) ? n : undefined;
}

function buildBeeResolver(bees: Bee[]): (token: string) => Bee | null {
  const map = new Map<string, Bee>();
  for (const bee of bees) {
    const keys = [bee.id, bee.name, bee.name.replace(/\s+bee$/i, "")];
    for (const k of keys) {
      const norm = normalizeName(k);
      if (norm && !map.has(norm)) map.set(norm, bee);
    }
  }
  return (token: string) => map.get(normalizeName(token)) ?? null;
}

function buildEquipmentResolver(equipment: Equipment[]): (token: string) => Equipment | null {
  const map = new Map<string, Equipment>();
  for (const item of equipment) {
    for (const k of [item.id, item.name]) {
      const norm = normalizeName(k);
      if (norm && !map.has(norm)) map.set(norm, item);
      // Les bottes apparaissent souvent au singulier dans le personnage (« Gummy Boot »).
      if (item.kind === "boots" && norm.endsWith("s") && !map.has(norm.slice(0, -1))) {
        map.set(norm.slice(0, -1), item);
      }
    }
  }
  return (token: string) => {
    let n = normalizeName(token.replace(/-/g, " "));
    n = n.replace(/^(left|right)/, "");
    return map.get(n) ?? (n.endsWith("s") ? map.get(n.slice(0, -1)) ?? null : map.get(n) ?? null);
  };
}

/**
 * Convertit un jeton de mutation du snapshot en sélection de mutation du moteur.
 * - id complet (`attack-flat`, `energy`…) + valeur → sélection appliquée ;
 * - famille ambiguë (`attack`, `convert`, `gather`, issues de la couleur seule) sans valeur → non appliquée (signalée) ;
 * - famille ambiguë + valeur → variante devinée par ordre de grandeur, avec avertissement.
 */
function resolveMutation(
  mutRaw: string,
  valueRaw: string | undefined,
  cellLabel: string,
  families: SnapshotMutationNote[],
  warnings: string[],
): MutationSelection | null {
  const mut = mutRaw.trim().toLowerCase();
  if (!mut || mut === "-" || mut === "none") return null;
  const value = toNumber(valueRaw);
  if (MUTATION_IDS.has(mut)) {
    if (value !== undefined && value > 0) return { id: mut, value };
    families.push({ cell: cellLabel, family: mut, value });
    return null;
  }
  const ambiguous = AMBIGUOUS_FAMILIES[mut];
  if (ambiguous) {
    if (value !== undefined && value > 0) {
      let id: string;
      if (mut === "attack") id = value <= 2 ? ambiguous.flat : ambiguous.pct;
      else if (mut === "gather") id = value <= 9 ? ambiguous.flat : ambiguous.pct;
      else id = value <= 30 ? ambiguous.pct : ambiguous.flat;
      warnings.push(
        `Mutation « ${mut} » de ${cellLabel} : la couleur seule ne distingue pas +% et +flat ; avec la valeur ${value}, le moteur utilise ${id} (heuristique d'ordre de grandeur).`,
      );
      return { id, value };
    }
    families.push({ cell: cellLabel, family: mut, value });
    return null;
  }
  if (DIRECT_FAMILIES.has(mut)) {
    if (value !== undefined && value > 0) return { id: mut, value };
    families.push({ cell: cellLabel, family: mut, value });
    return null;
  }
  warnings.push(`Mutation inconnue dans le snapshot pour ${cellLabel} : « ${mutRaw} » (ignorée).`);
  return null;
}

const SYSTEM_SECTIONS = new Set(
  [
    "Conversion",
    "Criticals",
    "Abilities",
    "Pollen By Color",
    "Pollen By Source",
    "Instant Conversion",
    "Honey",
    "Player",
    "Bees",
    "Attack",
    "Goo",
    "Capacity",
    "Hive Totals",
  ].map(normalizeName),
);

/**
 * Analyse la System Page du jeu (bloc RAW_STATS) : les lignes « Label: » suivies de leur valeur
 * sont regroupées par section (Conversion, Criticals, Pollen By Color, Capacity…).
 * Les options ON/OFF et les textes hors « Character Stats: » sont ignorés.
 * Retourne [] si le format n'est pas reconnu (le texte brut reste alors affiché).
 */
export function parseSystemStats(rawLines: string[]): SystemStatEntry[] {
  const out: SystemStatEntry[] = [];
  let inStats = false;
  let section = "";
  for (let i = 0; i < rawLines.length; i++) {
    const line = rawLines[i].trim();
    if (!inStats) {
      if (/^character stats:?$/i.test(line) || /^stats du personnage:?$/i.test(line)) inStats = true;
      continue;
    }
    if (!line) continue;
    if (line.endsWith(":")) {
      const label = line.slice(0, -1).trim();
      const next = (rawLines[i + 1] ?? "").trim();
      if (label && next && !next.endsWith(":") && !SYSTEM_SECTIONS.has(normalizeName(next))) {
        out.push({ section: section || "Stats", label, key: normalizeName(label), value: next });
        i++;
      }
      continue;
    }
    if (SYSTEM_SECTIONS.has(normalizeName(line))) section = line;
  }
  return out;
}

/** Regroupe les stats System Page par section, en lignes compactes lisibles. */
export function formatSystemStatsLines(stats: SystemStatEntry[]): string[] {
  const bySection = new Map<string, SystemStatEntry[]>();
  for (const s of stats) {
    const list = bySection.get(s.section) ?? [];
    list.push(s);
    bySection.set(s.section, list);
  }
  return [...bySection.entries()].map(([sec, items]) => `${sec} : ${items.map((i) => `${i.label} ${i.value}`).join(" · ")}`);
}

/** Corrige un texte UTF-8 lu en Latin-1 (accents cassés « SystÃ¨me » → « Système »). */
function fixMojibake(s: string): string {
  if (!/[ÃÂ]/.test(s)) return s;
  try {
    const bytes = Uint8Array.from(s, (ch) => ch.charCodeAt(0) & 0xff);
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return s;
  }
}

export function parsePlayerSnapshot(
  block: string,
  seeds: { bees: Bee[]; equipment: Equipment[]; fields?: Field[]; beequips?: Beequip[] },
): ParsedPlayerSnapshot {
  const resolveBee = buildBeeResolver(seeds.bees);
  const resolveEquipment = buildEquipmentResolver(seeds.equipment);
  const fieldByNorm = new Map<string, Field>();
  for (const f of seeds.fields ?? []) {
    fieldByNorm.set(normalizeName(f.name), f);
    fieldByNorm.set(normalizeName(f.id), f);
  }
  const beequipByNorm = new Map<string, Beequip>();
  for (const b of seeds.beequips ?? []) {
    beequipByNorm.set(normalizeName(b.id), b);
    beequipByNorm.set(normalizeName(b.name), b);
  }

  const result: ParsedPlayerSnapshot = {
    found: false,
    playerName: null,
    slots: null,
    declaredBees: null,
    fieldId: null,
    fieldName: null,
    currencies: {},
    cells: [],
    unknownBees: [],
    loadout: {},
    loadoutUnmatched: [],
    reportedStats: [],
    systemStats: [],
    buffs: [],
    items: [],
    attributes: [],
    rawPopup: [],
    notes: [],
    mutationFamilies: [],
    beequips: [],
    unknownBeequips: [],
    warnings: [],
  };

  const lines = block.replace(/\r\n/g, "\n").split("\n");
  let inside = false;
  let sawCell = false;
  let zoneRaw: string | null = null;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    if (line === SNAPSHOT_START) {
      inside = true;
      result.found = true;
      continue;
    }
    if (line === SNAPSHOT_END) {
      inside = false;
      continue;
    }
    if (!inside && result.found) continue;

    if (line.startsWith("HIVE_CELL ")) {
      sawCell = true;
      const kv = parseKv(line.slice("HIVE_CELL ".length));
      const c = toNumber(kv.c);
      const r = toNumber(kv.r);
      if (c === undefined || r === undefined) continue;
      const bee = resolveBee(kv.bee ?? "");
      const cellLabel = `(${c},${r})`;
      if (!bee) {
        result.unknownBees.push(`${cellLabel} : ${kv.bee ?? "?"}`);
        continue;
      }
      const gifted = kv.gifted === "1" || kv.gifted === "true";
      const level = toNumber(kv.level);
      const mutation = resolveMutation(kv.mutation ?? "-", kv.mutation_value, cellLabel, result.mutationFamilies, result.warnings);
      const bqRaw = (kv.beequip ?? "").trim();
      if (bqRaw && bqRaw !== "-" && bqRaw.toLowerCase() !== "none" && bqRaw.toLowerCase() !== "nil") {
        const known = beequipByNorm.get(normalizeName(bqRaw));
        const name = known ? known.name : bqRaw.replace(/_/g, " ");
        result.beequips.push({ cell: cellLabel, bee: bee.name, raw: bqRaw, name, known: !!known });
        if (!known) result.unknownBeequips.push(`${cellLabel} ${name}`);
      }
      result.cells.push({
        c,
        r,
        beeId: bee.id,
        gifted,
        level: level !== undefined ? Math.max(1, Math.min(25, Math.round(level))) : undefined,
        mutation,
      });
      continue;
    }

    if (line.startsWith("STUFF ")) {
      const kv = parseKv(line.slice("STUFF ".length));
      for (const spec of LOADOUT_SLOTS) {
        const token = kv[spec.slot.toLowerCase()];
        if (!token) continue;
        const item = resolveEquipment(token);
        if (!item) {
          result.loadoutUnmatched.push(`${spec.slot}=${token}`);
          continue;
        }
        if (!equipmentFitsSlot(item, spec)) {
          result.loadoutUnmatched.push(`${spec.slot}=${token} (emplacement incompatible)`);
          continue;
        }
        result.loadout[spec.slot as LoadoutSlot] = item.id;
      }
      continue;
    }

    if (line.startsWith("RAW_STATS ")) {
      const t = line.slice("RAW_STATS ".length).trim();
      if (t) result.reportedStats.push(t);
      continue;
    }
    if (line.startsWith("BUFF ")) {
      result.buffs.push(line.slice("BUFF ".length).trim());
      continue;
    }
    if (line.startsWith("RAW_ITEMS ")) {
      result.items.push(line.slice("RAW_ITEMS ".length).trim());
      continue;
    }
    if (line.startsWith("ATTR ")) {
      const body = line.slice("ATTR ".length).trim();
      result.attributes.push(body);
      // Attribut de zone du joueur (ex. « player.CurrentZone=Pepper_Patch ») → champ courant.
      const zoneMatch = /^(?:player\.)?(?:currentzone|current_zone|zone|field|currentfield|current_field)=(.+)$/i.exec(body);
      if (zoneMatch && !zoneRaw) zoneRaw = zoneMatch[1].trim();
      continue;
    }
    if (line.startsWith("RAW_BEE_POPUP ")) {
      result.rawPopup.push(line.slice("RAW_BEE_POPUP ".length).trim());
      continue;
    }
    if (line.startsWith("NOTE ")) {
      result.notes.push(fixMojibake(line.slice("NOTE ".length).trim()));
      continue;
    }

    const eq = line.indexOf("=");
    if (eq > 0) {
      const key = line.slice(0, eq).trim();
      const value = line.slice(eq + 1).trim();
      if (key === "player") result.playerName = value || null;
      else if (key === "hive_slots") {
        const n = Number(value);
        if (Number.isFinite(n) && n >= 1 && n <= 50) result.slots = Math.round(n);
      } else if (key === "hive_bees") {
        const n = Number(value);
        if (Number.isFinite(n)) result.declaredBees = Math.round(n);
      } else if (key.startsWith("currency_")) {
        const n = Number(value);
        if (Number.isFinite(n)) result.currencies[key.slice("currency_".length)] = n;
      }
    }
  }

  // Stats structurées de la System Page (menu Système → Character Stats).
  result.systemStats = parseSystemStats(result.reportedStats);

  // Champ courant depuis la zone du joueur (attribut CurrentZone du script Lua).
  if (zoneRaw) {
    const field = fieldByNorm.get(normalizeName(zoneRaw));
    if (field) {
      result.fieldId = field.id;
      result.fieldName = field.name;
    } else {
      result.warnings.push(`Zone du joueur « ${zoneRaw} » non reconnue comme champ (ignorée).`);
    }
  }

  // Repli : nombre d'emplacements déduit de la grille si absent.
  if (result.slots === null && sawCell && result.cells.length > 0) {
    const maxIndex = Math.max(...result.cells.map((c) => ((c.r ?? 1) - 1) * 5 + (c.c ?? 1)));
    result.slots = Math.max(25, Math.min(50, maxIndex));
  }

  if (result.mutationFamilies.length > 0) {
    result.warnings.unshift(
      `${result.mutationFamilies.length} mutation(s) détectée(s) par la couleur du niveau mais sans valeur exploitable (${result.mutationFamilies
        .map((m) => `${m.cell} ${m.family}`)
        .join(", ")}) : elles sont signalées mais pas injectées dans le calcul du moteur.`,
    );
  }
  if (result.beequips.length > 0) {
    result.warnings.push(
      `Beequips détectés (${result.beequips.length}) : ${result.beequips
        .map((b) => `${b.cell} ${b.bee} ${b.name}`)
        .join(", ")} — le calculateur ne modélise pas les statistiques des équipements d'abeille : ils sont listés mais pas inclus dans les chiffres.`,
    );
  }
  if (result.unknownBeequips.length > 0) {
    result.warnings.push(
      `Beequip(s) hors du référentiel de l'application (nom conservé tel quel) : ${result.unknownBeequips.join(", ")}.`,
    );
  }
  if (result.unknownBees.length > 0) {
    result.warnings.push(`Abeilles non reconnues dans le snapshot (ignorées) : ${result.unknownBees.join(", ")}.`);
  }
  if (result.loadoutUnmatched.length > 0) {
    result.warnings.push(`Équipements du snapshot non reconnus : ${result.loadoutUnmatched.join(", ")}.`);
  }
  if (Object.keys(result.loadout).length === 0 && sawCell) {
    result.warnings.push(
      "Aucun équipement détecté sur le personnage : le stuff n'est pas fourni dans le snapshot (aucun stuff par défaut n'est supposé dans les calculs).",
    );
  }
  return result;
}

function fmtInt(n: number): string {
  return Math.round(n).toLocaleString("fr-FR").replace(/\u202f|\u00a0/g, " ");
}

/** Résumé lisible du snapshot, ajouté aux réponses déterministes et au prompt LLM. */
export function formatPlayerSnapshotSummary(parsed: ParsedPlayerSnapshot, lang: "fr" | "en"): string {
  const fr = lang === "fr";
  const lines: string[] = [];
  lines.push(fr ? "**Données du joueur lues dans le snapshot (script Lua)**" : "**Player data read from the snapshot (Lua script)**");
  if (parsed.playerName) lines.push(fr ? `- Joueur : ${parsed.playerName}` : `- Player: ${parsed.playerName}`);
  const hiveBits: string[] = [];
  hiveBits.push(fr ? `${parsed.cells.length} abeille(s) lisible(s)` : `${parsed.cells.length} readable bee(s)`);
  if (parsed.slots !== null) hiveBits.push(fr ? `${parsed.slots} emplacement(s)` : `${parsed.slots} slot(s)`);
  if (parsed.declaredBees !== null && parsed.declaredBees !== parsed.cells.length) {
    hiveBits.push(fr ? `le script en annonce ${parsed.declaredBees}` : `script reports ${parsed.declaredBees}`);
  }
  lines.push(`- ${fr ? "Ruche" : "Hive"} : ${hiveBits.join(" · ")}`);
  if (parsed.fieldName) {
    lines.push(`- ${fr ? "Champ détecté (CurrentZone)" : "Detected field (CurrentZone)"} : ${parsed.fieldName}`);
  }
  const cur = Object.entries(parsed.currencies);
  if (cur.length > 0) {
    lines.push(`- ${fr ? "Monnaie / sac" : "Currency / bag"} : ${cur.map(([k, v]) => `${k}=${fmtInt(v)}`).join(" · ")}`);
  }
  const equipped = Object.entries(parsed.loadout);
  if (equipped.length > 0) {
    lines.push(`- ${fr ? "Stuff détecté" : "Detected gear"} : ${equipped.map(([k, v]) => `${k}=${v}`).join(", ")}`);
  }
  if (parsed.mutationFamilies.length > 0) {
    lines.push(
      `- ${fr ? "Mutations sans valeur (non appliquées)" : "Mutations without value (not applied)"} : ${parsed.mutationFamilies
        .map((m) => `${m.cell} ${m.family}${m.value !== undefined ? ` (valeur ${m.value})` : ""}`)
        .join(", ")}`,
    );
  }
  if (parsed.beequips.length > 0) {
    lines.push(
      `- ${fr ? "Beequips détectés (listés, non chiffrés par le calculateur)" : "Beequips detected (listed, not modelled by the calculator)"} : ${parsed.beequips
        .map((b) => `${b.cell} ${b.bee} ${b.name}`)
        .join(" · ")}`,
    );
  }
  if (parsed.systemStats.length > 0) {
    for (const l of formatSystemStatsLines(parsed.systemStats)) {
      lines.push(`- ${fr ? "Stats en jeu (System Page)" : "In-game stats (System Page)"} — ${l}`);
    }
  } else if (parsed.reportedStats.length > 0) {
    const stats = parsed.reportedStats.slice(0, 120).join(" · ");
    lines.push(`- ${fr ? "Menu Système (texte brut)" : "System menu (raw text)"} : ${stats}`);
  }
  if (parsed.buffs.length > 0) {
    lines.push(`- ${fr ? "Buffs actifs" : "Active buffs"} : ${parsed.buffs.slice(0, 30).join(" · ")}`);
  }
  if (parsed.items.length > 0) {
    lines.push(`- ${fr ? "Inventaire (Backpack)" : "Inventory (Backpack)"} : ${parsed.items.slice(0, 40).join(" · ")}`);
  }
  if (parsed.notes.length > 0) {
    lines.push(`- ${fr ? "Notes du script" : "Script notes"} : ${parsed.notes.join(" · ")}`);
  }
  return `\n\n${lines.join("\n")}`;
}
