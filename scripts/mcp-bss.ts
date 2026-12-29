/**
 * Serveur MCP local « bss » — Bee Swarm Intelligence pour OpenCode (usage personnel sur ce PC).
 *
 * Expose le moteur déterministe, la base de connaissances sourcée et le profil joueur local
 * (data/player/snapshot.txt + data/player/amulets.txt) à un agent OpenCode, sans réseau.
 * Base SQLite en mémoire : toujours à jour avec data/seed, aucune écriture disque hors profil.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

// Racine du projet : scripts/mcp/bss-mcp.mjs (bundle) → remonter de 2 dossiers.
const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = process.env.BSS_PROJECT_ROOT || path.resolve(SCRIPT_DIR, "..", "..");
if (fs.existsSync(path.join(PROJECT_ROOT, "data", "seed"))) {
  process.chdir(PROJECT_ROOT);
}
const SNAPSHOT_FILE = process.env.BSS_SNAPSHOT_FILE || path.join(PROJECT_ROOT, "data", "player", "snapshot.txt");
const AMULETS_FILE = process.env.BSS_AMULETS_FILE || path.join(PROJECT_ROOT, "data", "player", "amulets.txt");
// Base en mémoire ensemencée depuis data/seed (pas de dépendance à data/bss.db).
process.env.BSS_DB_PATH = ":memory:";

const { getDb } = await import("../server/db/database.ts");
const { createServices } = await import("../server/services.ts");
const { retrieveKnowledge } = await import("../server/rag/retriever.ts");
const { extractSnapshotBlock, parsePlayerSnapshot, formatPlayerSnapshotSummary } = await import("../server/agent/player-snapshot.ts");
const { DEFAULT_LOADOUT } = await import("../shared/stats.ts");
const { REFERENCE_FIELDS } = await import("../shared/presets.ts");

type Services = ReturnType<typeof createServices>;
type Seeds = ReturnType<typeof getDb>["seeds"];
type ParsedSnapshot = ReturnType<typeof parsePlayerSnapshot>;

const { db, seeds } = getDb();
const services = createServices(db, seeds);

// ---------------------------------------------------------------------------
// Profil joueur local
// ---------------------------------------------------------------------------
function readSnapshotProfile(): { parsed: ParsedSnapshot | null; raw: string; error: string | null; updatedAt: string | null } {
  try {
    if (!fs.existsSync(SNAPSHOT_FILE)) {
      return { parsed: null, raw: "", error: `Aucun snapshot dans ${SNAPSHOT_FILE}`, updatedAt: null };
    }
    const raw = fs.readFileSync(SNAPSHOT_FILE, "utf8").replace(/^\uFEFF/, "").trim();
    const ex = extractSnapshotBlock(raw);
    const parsed = parsePlayerSnapshot(ex.found ? ex.block : raw, {
      bees: seeds.bees,
      equipment: seeds.equipment,
      fields: seeds.fields,
      beequips: seeds.beequips,
    });
    if (!parsed.found || parsed.cells.length === 0) {
      return { parsed: null, raw, error: "Snapshot illisible ou sans cellule.", updatedAt: null };
    }
    const mtime = fs.statSync(SNAPSHOT_FILE).mtime.toISOString();
    return { parsed, raw, error: null, updatedAt: mtime };
  } catch (err) {
    return { parsed: null, raw: "", error: err instanceof Error ? err.message : String(err), updatedAt: null };
  }
}

function readAmulets(): string {
  try {
    if (!fs.existsSync(AMULETS_FILE)) return "";
    return fs
      .readFileSync(AMULETS_FILE, "utf8")
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith("#"))
      .join("\n");
  } catch {
    return "";
  }
}

function profileSummaryText(parsed: ParsedSnapshot, updatedAt: string | null, amulets: string): string {
  const lines: string[] = [];
  lines.push(`Joueur : ${parsed.playerName ?? "inconnu"}${updatedAt ? ` · snapshot du ${updatedAt}` : ""}`);
  lines.push(`Ruche : ${parsed.cells.length} abeille(s) / ${parsed.slots ?? "?"} emplacements · ${parsed.cells.filter((c) => c.gifted).length} Gifted`);
  if (parsed.fieldName || parsed.fieldId) lines.push(`Champ détecté : ${parsed.fieldName ?? parsed.fieldId}`);
  if (Object.keys(parsed.currencies).length > 0) {
    lines.push(`Monnaie : ${Object.entries(parsed.currencies).map(([k, v]) => `${k}=${Math.round(v)}`).join(" · ")}`);
  }
  const loadout = Object.entries(parsed.loadout).filter(([, v]) => v);
  lines.push(`Stuff : ${loadout.length ? loadout.map(([k, v]) => `${k}=${v}`).join(", ") : "non détecté"}`);
  if (parsed.systemStats.length > 0) lines.push(`Stats en jeu (System Page) : ${parsed.systemStats.length} valeurs structurées (fait foi).`);
  else lines.push("Stats en jeu (System Page) : absentes du snapshot.");
  if (parsed.beequips.length > 0) lines.push(`Beequips (listés, non modélisés) : ${parsed.beequips.map((b) => `${b.name} (${b.bee})`).join(", ")}`);
  if (parsed.mutationFamilies.length > 0) {
    lines.push(`Mutations sans valeur (non injectées) : ${parsed.mutationFamilies.map((m) => `${m.cell} ${m.family}`).join(", ")}`);
  }
  lines.push(amulets ? `Amulettes (saisie manuelle) :\n${amulets}` : "Amulettes : aucune saisie (data/player/amulets.txt vide).");
  if (parsed.warnings.length > 0) lines.push(`Avertissements : ${parsed.warnings.join(" ; ")}`);
  if (parsed.notes.length > 0) lines.push(`Notes du script : ${parsed.notes.join(" · ")}`);
  return lines.join("\n");
}

function profileStructured(parsed: ParsedSnapshot, raw: string): Record<string, unknown> {
  return {
    playerName: parsed.playerName,
    slots: parsed.slots,
    declaredBees: parsed.declaredBees,
    fieldId: parsed.fieldId,
    fieldName: parsed.fieldName,
    currencies: parsed.currencies,
    loadout: parsed.loadout,
    systemStats: parsed.systemStats.map((s) => ({ section: s.section, label: s.label, value: s.value })),
    beequips: parsed.beequips,
    mutationFamilies: parsed.mutationFamilies,
    cells: parsed.cells.map((c, i) => ({
      c: c.c ?? ((i % 5) + 1),
      r: c.r ?? (Math.floor(i / 5) + 1),
      bee: c.beeId,
      gifted: !!c.gifted,
      level: c.level ?? 10,
      ...(c.mutation ? { mutation: c.mutation.id, mutationValue: c.mutation.value } : {}),
    })),
    warnings: parsed.warnings,
    notes: parsed.notes,
    rawCharacters: raw.length,
  };
}

function profileCellsAsEntries(parsed: ParsedSnapshot) {
  return parsed.cells.map((c, i) => ({
    beeId: c.beeId as string,
    gifted: !!c.gifted,
    level: c.level ?? 10,
    mutation: c.mutation ?? null,
    c: c.c ?? ((i % 5) + 1),
    r: c.r ?? (Math.floor(i / 5) + 1),
  }));
}

function profileDefaultLevel(parsed: ParsedSnapshot | null): number {
  const levels = (parsed?.cells ?? []).map((c) => c.level).filter((x): x is number => typeof x === "number" && x >= 1);
  return levels.length ? Math.round(levels.reduce((a, b) => a + b, 0) / levels.length) : 15;
}

/** Grille 5 colonnes : tableau d'ids par index d'emplacement (vide = ""). */
function profileCurrentHive(parsed: ParsedSnapshot, slots: number): string[] {
  const out: string[] = new Array(slots).fill("");
  for (const [i, c] of parsed.cells.entries()) {
    const cc = c.c ?? ((i % 5) + 1);
    const rr = c.r ?? (Math.floor(i / 5) + 1);
    const idx = (rr - 1) * 5 + (cc - 1);
    if (idx >= 0 && idx < slots && c.beeId) out[idx] = c.beeId;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Mise en forme
// ---------------------------------------------------------------------------
function fmt(n: number, decimals = 2): string {
  return new Intl.NumberFormat("fr-FR", { maximumFractionDigits: decimals }).format(n);
}

function round(n: number, d = 2): number {
  const m = 10 ** d;
  return Math.round(n * m) / m;
}

function findEntity(type: string, query: string): { found: boolean; label: string; data?: unknown } {
  const q = query.toLowerCase().trim();
  const match = (s: string | undefined | null) => (s ?? "").toLowerCase().includes(q);
  if (type === "bee") {
    const bee = seeds.bees.find((b) => b.id === q || match(b.name) || b.id.includes(q));
    return bee ? { found: true, label: bee.name, data: bee } : { found: false, label: "abeille" };
  }
  if (type === "equipment") {
    const e = seeds.equipment.find((x) => x.id === q || match(x.name) || x.id.includes(q));
    return e ? { found: true, label: e.name, data: e } : { found: false, label: "équipement" };
  }
  if (type === "combo") {
    const c = seeds.combos.find((x) => x.id === q || match(x.name) || x.id.includes(q));
    return c ? { found: true, label: c.name, data: c } : { found: false, label: "combo" };
  }
  if (type === "field") {
    const f = seeds.fields.find((x) => x.id === q || match(x.name) || x.id.includes(q));
    return f ? { found: true, label: f.name, data: f } : { found: false, label: "champ" };
  }
  if (type === "mob") {
    const m = seeds.mobs.find((x) => match(x.name) || match(x.type));
    return m ? { found: true, label: m.name, data: m } : { found: false, label: "mob" };
  }
  if (type === "amulet") {
    const a = seeds.amulets.find((x) => x.id === q || match(x.name) || match(x.shortName) || x.id.includes(q));
    return a ? { found: true, label: a.name, data: a } : { found: false, label: "amulette" };
  }
  if (type === "beequip") {
    const b = seeds.beequips.find((x) => x.id === q || match(x.name) || x.id.includes(q));
    return b ? { found: true, label: b.name, data: b } : { found: false, label: "beequip" };
  }
  return { found: false, label: type };
}

function knowledgeToMarkdown(items: ReturnType<typeof retrieveKnowledge>): string {
  if (items.length === 0) return "Aucune fiche trouvée dans la base de connaissances.";
  return items
    .map((hit, idx) => {
      const e = hit.entry;
      const lines: string[] = [];
      lines.push(`### ${idx + 1}. ${e.name} (id: ${e.id})`);
      lines.push(`Statut : ${e.status ?? "?"} · confiance : ${e.confidence ?? "?"} · vérifié : ${e.verifiedAt ?? "?"}`);
      if (e.summary) lines.push(e.summary);
      if (e.howItWorks) lines.push(`Fonctionnement : ${e.howItWorks}`);
      if (e.stats?.length) lines.push(`Stats : ${e.stats.slice(0, 12).join(" · ")}`);
      if (e.formulas?.length) lines.push(`Formules : ${e.formulas.slice(0, 8).map((f) => `${f.name} = ${f.expression}`).join(" ; ")}`);
      if (e.values?.length) lines.push(`Valeurs : ${e.values.slice(0, 12).map((v) => `${v.label} : ${v.value}`).join(" ; ")}`);
      if (e.conditions?.length) lines.push(`Conditions : ${e.conditions.slice(0, 8).join(" · ")}`);
      if (e.restrictions?.length) lines.push(`Restrictions : ${e.restrictions.slice(0, 8).join(" · ")}`);
      if (e.examples?.length) lines.push(`Exemples : ${e.examples.slice(0, 5).join(" · ")}`);
      if (e.sources?.length) lines.push(`Sources : ${e.sources.slice(0, 8).map((s) => `${s.title} (${s.url})`).join(" · ")}`);
      return lines.join("\n");
    })
    .join("\n\n");
}

function statsMarkdown(stats: Record<string, any>, result?: Record<string, any>): string {
  const cap = stats.capacity ?? {};
  const pollen = stats.pollen ?? {};
  const conv = stats.conversion ?? {};
  const combat = stats.combat ?? {};
  const utility = stats.utility ?? {};
  const lines: string[] = [];
  lines.push(`- Capacité : ${fmt(Number(cap.total), 0)} (multiplicateur ×${round(Number(cap.multiplier), 3)}${Number(cap.base) > 0 ? `, base ${fmt(Number(cap.base), 0)}` : ""})`);
  if (result?.field && result?.fieldCapacity) {
    lines.push(`- Capacité dans ${result.field.name} : ${fmt(Number(result.fieldCapacity.effectiveCapacity), 0)} (bonus couleur +${round(Number(result.fieldCapacity.colorBonusPct), 1)} %, bonus champ +${round(Number(result.fieldCapacity.fieldBonusPct), 1)} %)`);
  }
  if (result?.fieldBoost) lines.push(`- Field Boost : ${result.fieldBoost.stacks} stack(s) → pollen ×${round(Number(result.fieldBoost.factor), 2)}`);
  lines.push(`- Pollen : global ×${round(Number(pollen.globalFactor), 3)} · blanc ×${round(Number(pollen.whiteFactor), 3)} · rouge ×${round(Number(pollen.redFactor), 3)} · bleu ×${round(Number(pollen.blueFactor), 3)}${result?.field ? ` · champ ×${round(Number(result.fieldPollenFactor), 3)}` : ""}`);
  lines.push(`- Conversion : Convert Rate ×${round(Number(conv.convertRateFactor), 3)} (bleu ×${round(Number(conv.blueConvertRateFactor), 3)}, rouge ×${round(Number(conv.redConvertRateFactor), 3)}) · à la ruche ×${round(Number(conv.atHiveMultiplier), 3)} · instantanée ${round(Number(conv.instantConversionPct), 1)} % · HPP ${round(Number(conv.honeyPerPollenPct), 1)} %`);
  lines.push(`- Combat : attaque ×${round(Number(combat.attackMultiplier), 3)} · +${fmt(Number(combat.beeAttackFlat))} plat · Critique ${round(Number(combat.criticalChancePct), 1)} % / ${round(Number(combat.criticalPowerPct), 1)} % · Super-Crit ${round(Number(combat.superCritChancePct), 1)} % / ${round(Number(combat.superCritPowerPct), 1)} % · Défense ${round(Number(combat.defensePct), 1)} % · Loot Luck ${round(Number(combat.lootLuckPct), 1)} %`);
  lines.push(`- Utilitaires : vitesse abeilles ${round(Number(utility.beeMovespeedPct), 1)} % · taux de capacités +${round(Number(utility.abilityRatePct), 1)} % · vitesse joueur ×${round(Number(utility.playerMovespeedMultiplier), 3)}${utility.gooPct !== undefined ? ` · Goo ${round(Number(utility.gooPct), 1)} %` : ""}`);
  const combos = (stats.activeCombos ?? []) as { combo: { name: string; effects?: string[] } }[];
  lines.push(`- Hive Combos (${combos.length}) : ${combos.map((c) => `${c.combo.name}${c.combo.effects?.length ? ` [${c.combo.effects.join(" ; ")}]` : ""}`).join(" · ") || "aucun"} (expérimentaux, BSSMeta)`);
  const unparsed = (stats.unparsedComboEffects ?? []) as string[];
  if (unparsed.length) lines.push(`- Effets de combos non chiffrés : ${unparsed.join(" · ")}`);
  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// Serveur MCP
// ---------------------------------------------------------------------------
const server = new McpServer(
  { name: "bss", version: "1.0.0" },
  {
    instructions:
      "Bee Swarm Intelligence local : base de connaissances sourcée (147 fiches, 138 sources), profil joueur (data/player/snapshot.txt) et moteur déterministe (calculs, optimiseur, planificateurs). Utilise toujours ces outils pour les faits et les chiffres ; n'invente jamais de nom d'abeille ni de statistique. Les abeilles Event sont uniques (max 1 par ruche).",
  },
);

const text = (t: string, isError = false) => ({ content: [{ type: "text" as const, text: t }], ...(isError ? { isError: true } : {}) });

// 1. Profil joueur
server.registerTool(
  "get_player_profile",
  {
    title: "Profil joueur (snapshot local)",
    description:
      "Lit le snapshot local (data/player/snapshot.txt + data/player/amulets.txt) : ruche complète (50 cellules, positions, niveaux, Gifted, mutations), stuff, champ, monnaie, stats en jeu de la System Page, beequips, amulettes. À appeler en premier pour toute question personnelle.",
    inputSchema: {},
  },
  async () => {
    const prof = readSnapshotProfile();
    if (!prof.parsed) return text(`Profil indisponible : ${prof.error}. Demande au joueur de fournir un snapshot BSS PLAYER SNAPSHOT v1 (ou d'utiliser bss_parse_player_snapshot).`, true);
    const amulets = readAmulets();
    return text(
      `# Profil joueur — ${prof.parsed.playerName ?? "joueur"}\n\n${profileSummaryText(prof.parsed, prof.updatedAt, amulets)}\n\n## Résumé complet\n${formatPlayerSnapshotSummary(prof.parsed, "fr")}\n\n## Données structurées (JSON)\n${JSON.stringify(profileStructured(prof.parsed, prof.raw))}`,
    );
  },
);

// 2. Parser / enregistrer un snapshot
server.registerTool(
  "parse_player_snapshot",
  {
    title: "Analyser (et enregistrer) un snapshot joueur",
    description:
      "Analyse un bloc BSS PLAYER SNAPSHOT v1 collé (ou tout le message) et, par défaut, l'enregistre comme profil local (data/player/snapshot.txt). Retourne le résumé, les cellules et les statistiques structurées.",
    inputSchema: {
      text: z.string().describe("Bloc BSS PLAYER SNAPSHOT v1 complet (=== BSS PLAYER SNAPSHOT v1 === ... === END BSS PLAYER SNAPSHOT ===)."),
      save: z.boolean().optional().describe("Enregistrer dans data/player/snapshot.txt (défaut : true)."),
    },
  },
  async ({ text: rawText, save }) => {
    const ex = extractSnapshotBlock(rawText);
    if (!ex.found) return text("Aucun bloc « === BSS PLAYER SNAPSHOT v1 === » trouvé dans le texte.", true);
    const parsed = parsePlayerSnapshot(ex.block, {
      bees: seeds.bees,
      equipment: seeds.equipment,
      fields: seeds.fields,
      beequips: seeds.beequips,
    });
    if (!parsed.found || parsed.cells.length === 0) return text("Bloc snapshot illisible ou sans cellule.", true);
    let saved = "";
    if (save !== false) {
      fs.mkdirSync(path.dirname(SNAPSHOT_FILE), { recursive: true });
      fs.writeFileSync(SNAPSHOT_FILE, `${ex.block}\n`, "utf8");
      saved = `\n\nSnapshot enregistré dans ${SNAPSHOT_FILE}.`;
    }
    return text(
      `# Snapshot analysé — ${parsed.playerName ?? "joueur"}${saved}\n\n${profileSummaryText(parsed, new Date().toISOString(), readAmulets())}\n\n## Résumé complet\n${formatPlayerSnapshotSummary(parsed, "fr")}\n\n## Données structurées (JSON)\n${JSON.stringify(profileStructured(parsed, ex.block))}`,
    );
  },
);

// 3. Recherche dans la base de connaissances
server.registerTool(
  "search_knowledge",
  {
    title: "Recherche dans la base de connaissances BSS",
    description:
      "Recherche hybride (BM25 + lexical) dans la base sourcée Bee Swarm (147 fiches : mécaniques, formules, abeilles, équipements, amulettes, Hive Combos, méta Blue/Red/White, champs, mutations, quêtes…). Retourne les fiches avec statut, valeurs, formules et sources (URL).",
    inputSchema: {
      query: z.string().describe("Requête (français ou anglais), ex. « red hive meta », « hive combos red pollen », « gifted hive bonus »."),
      limit: z.number().int().min(1).max(10).optional().describe("Nombre de fiches (défaut 5)."),
    },
  },
  async ({ query, limit }) => {
    const hits = retrieveKnowledge(db, query, limit ?? 5);
    return text(`# Recherche : « ${query} » (${hits.length} fiche(s))\n\n${knowledgeToMarkdown(hits)}`);
  },
);

// 4. Fiche d'entité
server.registerTool(
  "lookup_entity",
  {
    title: "Fiche exacte d'une entité BSS",
    description: "Fiche structurée d'une abeille, d'un équipement, d'un Hive Combo, d'un champ, d'un mob, d'une amulette ou d'un beequip. À utiliser pour vérifier un nom, un effet ou un combo avant de le citer.",
    inputSchema: {
      type: z.enum(["bee", "equipment", "combo", "field", "mob", "amulet", "beequip"]),
      name: z.string().describe("Nom ou id (ex. « festive », « Festive Bee », « The Observed », « Pepper Patch »)."),
    },
  },
  async ({ type, name }) => {
    const res = findEntity(type, name);
    if (!res.found) return text(`${type} introuvable : « ${name} ». Utilise bss_list_valid_bees ou search_knowledge pour les noms valides.`, true);
    return text(`# ${res.label} (${type})\n\n\`\`\`json\n${JSON.stringify(res.data, null, 1)}\n\`\`\``);
  },
);

// 5. Liste des abeilles valides
server.registerTool(
  "list_valid_bees",
  {
    title: "Liste des 46 abeilles valides",
    description: "Liste exhaustive des abeilles existantes (id, nom, rareté, couleur, Event, bonus Gifted). À consulter pour ne jamais inventer de nom d'abeille ; les abeilles Event sont uniques (1 max par ruche).",
    inputSchema: {
      eventOnly: z.boolean().optional().describe("Ne lister que les abeilles Event (uniques)."),
      color: z.enum(["Red", "Blue", "Colorless"]).optional().describe("Filtrer par couleur."),
    },
  },
  async ({ eventOnly, color }) => {
    const bees = seeds.bees.filter((b) => (!eventOnly || b.event) && (!color || b.color === color));
    const lines = bees.map(
      (b) => `- ${b.id} — ${b.name} · ${b.rarity} · ${b.color}${b.event ? " · EVENT (unique, max 1/ruche)" : ""} · Gifted : ${b.giftedHiveBonus ?? "—"}`,
    );
    return text(`# Abeilles valides (${bees.length})\n\n${lines.join("\n")}\n\nTotal dans le jeu : ${seeds.bees.length} abeilles. N'invente JAMAIS d'autre nom (Annie, Petal, « Gifted Bee » n'existent pas : Gifted est un statut).`);
  },
);

// 6. Calcul de ruche
server.registerTool(
  "calculate_hive",
  {
    title: "Calculer les stats d'une ruche (déterministe)",
    description:
      "Calcule les statistiques complètes d'une ruche avec le moteur documenté (capacité, pollen, conversion, critiques, combos actifs, défense, utilitaires). Sans « bees », calcule automatiquement la ruche du snapshot joueur avec son stuff et son champ. Les stats en jeu (System Page) restent la référence : le calcul ne modélise pas amulettes/beequips/mutations non chiffrées.",
    inputSchema: {
      bees: z
        .array(
          z.object({
            bee: z.string().describe("Id ou nom d'abeille (ex. spicy, Festive Bee)"),
            gifted: z.boolean().optional(),
            level: z.number().int().min(1).max(25).optional(),
            mutation: z.string().optional().describe("Id de mutation (attack-flat, energy…)"),
            mutationValue: z.number().optional(),
            c: z.number().int().min(1).max(5).optional(),
            r: z.number().int().min(1).max(10).optional(),
          }),
        )
        .optional()
        .describe("Composition de la ruche (ordre de la grille). Omettre pour utiliser le snapshot local."),
      fieldId: z.string().nullable().optional().describe("Champ (défaut : champ du snapshot ou aucun)."),
      fieldBoostStacks: z.number().min(0).max(10).optional(),
      loadout: z.record(z.string(), z.string().nullable()).optional().describe("Stuff (défaut : stuff du snapshot)."),
    },
  },
  async ({ bees: rawBees, fieldId, fieldBoostStacks, loadout }) => {
    const prof = readSnapshotProfile();
    const parsed = prof.parsed;
    const unknown: string[] = [];
    let cells: { beeId: string; gifted: boolean; level: number; mutation: { id: string; value: number } | null; c: number; r: number }[];
    let usedSource: string;
    if (rawBees && rawBees.length > 0) {
      cells = [];
      for (const [i, b] of rawBees.entries()) {
        const id = services.resolveBeeId(String(b.bee));
        if (!id) {
          unknown.push(String(b.bee));
          continue;
        }
        const level = b.level ?? profileDefaultLevel(parsed);
        const mutation = b.mutation && typeof b.mutationValue === "number" ? { id: b.mutation, value: b.mutationValue } : null;
        cells.push({
          beeId: id,
          gifted: b.gifted ?? false,
          level,
          mutation,
          c: b.c ?? ((i % 5) + 1),
          r: b.r ?? (Math.floor(i / 5) + 1),
        });
      }
      usedSource = "composition fournie";
    } else if (parsed) {
      cells = profileCellsAsEntries(parsed);
      usedSource = "ruche du snapshot local";
    } else {
      return text("Aucune composition fournie et aucun snapshot local. Passe « bees » ou importe un snapshot.", true);
    }
    const slots = Math.max(parsed && rawBees === undefined ? parsed.slots ?? 25 : 25, cells.length, ...cells.map((c) => ((c.r - 1) * 5 + c.c)));
    const field = fieldId === undefined ? parsed?.fieldId ?? null : fieldId;
    const effectiveLoadout = (loadout as Record<string, string | null> | undefined) ?? (parsed && Object.keys(parsed.loadout).length > 0 ? parsed.loadout : DEFAULT_LOADOUT);
    const res = services.calculate({
      cells,
      slots: Math.min(50, Math.max(25, slots)),
      loadout: effectiveLoadout as never,
      fieldId: field,
      fieldBoostStacks: fieldBoostStacks ?? 0,
    });
    const ev = { stats: res.stats, field: res.field, fieldCapacity: res.fieldCapacity, fieldPollenFactor: res.fieldPollenFactor, fieldBoost: res.fieldBoost };
    const topBees = [...res.bees].sort((a, b) => b.effectiveGatherPerSecond - a.effectiveGatherPerSecond).slice(0, 5);
    return text(
      `# Calcul de ruche (${usedSource}) : ${res.stats.beeCount} abeille(s), ${res.stats.giftedCount} Gifted (${res.stats.uniqueGiftedTypes} types uniques)\n\n` +
        `${statsMarkdown(res.stats as never, ev as never)}\n\n` +
        `**Meilleures collectrices (collecte effective/s) :** ${topBees.map((b) => `${b.name}${b.gifted ? " Gifted" : ""} ${fmt(b.effectiveGatherPerSecond)}/s`).join(" · ")}\n\n` +
        (res.warnings.length ? `**Avertissements :**\n${res.warnings.map((w) => `- ${w}`).join("\n")}\n\n` : "") +
        (res.assumptions.length ? `**Hypothèses :**\n${res.assumptions.slice(0, 8).map((a) => `- ${a}`).join("\n")}\n\n` : "") +
        (unknown.length ? `Abeilles inconnues ignorées : ${unknown.join(", ")}.\n\n` : "") +
        `Note : le calcul ne couvre que la ruche + le stuff (sans amulettes, beequips, mutations non chiffrées ni buffs) ; les stats en jeu de la System Page font foi.`,
    );
  },
);

// 7. Optimiseur
server.registerTool(
  "optimize_hive",
  {
    title: "Optimiser une ruche (heuristique multi-départ)",
    description:
      "Propose une ruche améliorée par recherche locale multi-départ (glouton + échanges 2-opt + amorces Hive Combos). Estimation heuristique, pas un optimum global. Par défaut : part de la ruche du snapshot, stuff du snapshot, niveau réel, 50 emplacements, maxPerType 4, abeilles Event limitées à 1 exemplaire. Retourne composition finale, changements, combos actifs et stats de la ruche proposée.",
    inputSchema: {
      color: z.enum(["Blue", "Red", "White", "Mixed"]).optional(),
      objective: z.enum(["honey", "pollen", "capacity", "attack", "balanced"]).optional(),
      slots: z.number().int().min(1).max(50).optional(),
      level: z.number().int().min(1).max(25).optional(),
      giftedAll: z.boolean().optional().describe("Supposer toutes les abeilles Gifted (défaut true)."),
      maxPerType: z.number().int().min(0).max(50).optional().describe("Max d'exemplaires par type non-Event (défaut 4 ; 0 = illimité). Les Event restent limitées à 1."),
      allowEvents: z.boolean().optional().describe("Autoriser les abeilles Event (défaut true)."),
      currentHive: z.array(z.string()).optional().describe("Ruche de départ (ids dans l'ordre des emplacements). Défaut : snapshot local."),
      candidates: z.array(z.string()).optional().describe("Restreindre les abeilles candidates à ces ids."),
    },
  },
  async ({ color, objective, slots, level, giftedAll, maxPerType, allowEvents, currentHive, candidates }) => {
    const prof = readSnapshotProfile();
    const parsed = prof.parsed;
    const col = color ?? "Mixed";
    const obj = objective ?? "honey";
    const slotCount = slots ?? (parsed?.slots ?? 50);
    const lvl = level ?? profileDefaultLevel(parsed);
    const startHive = currentHive && currentHive.length > 0 ? currentHive : parsed ? profileCurrentHive(parsed, slotCount) : undefined;
    const resolvedCandidates = candidates?.map((n) => services.resolveBeeId(String(n))).filter((x): x is string => !!x);
    const loadout = parsed && Object.keys(parsed.loadout).length > 0 ? parsed.loadout : DEFAULT_LOADOUT;
    const res = services.optimize({
      color: col,
      objective: obj,
      slots: slotCount,
      level: lvl,
      giftedAll: giftedAll !== false,
      currentHive: startHive,
      candidates: resolvedCandidates,
      maxPerType: maxPerType !== undefined ? maxPerType : 4,
      allowEvents: allowEvents !== false,
      loadout,
    });
    const names = new Map(seeds.bees.map((b) => [b.id, b.name]));
    const changes = res.changes.slice(0, 40).map((c) => {
      const from = c.from ? names.get(c.from) ?? c.from : "vide";
      const to = c.to ? names.get(c.to) ?? c.to : "vide";
      return `- Emplacement ${c.slot} : ${from} → ${to} (gain ${c.gain})`;
    });
    const counts = Object.entries(res.countsAfter).sort((a, b) => b[1] - a[1]).map(([id, n]) => `${n}× ${names.get(id) ?? id}`).join(", ");
    const countsShort = Object.fromEntries(Object.entries(res.countsAfter).map(([id, n]) => [names.get(id) ?? id, n]));
    const eventOver = seeds.bees.filter((b) => b.event && (res.countsAfter[b.id] ?? 0) > 1).map((b) => b.id);
    let statsTxt = "";
    try {
      statsTxt = statsMarkdown(res.evaluation.stats as never);
    } catch {
      /* ignore */
    }
    return text(
      `# Optimisation heuristique — ${col}, objectif ${obj}, ${slotCount} emplacements, niveau ${lvl}, ${giftedAll !== false ? "toutes Gifted (hypothèse)" : "non Gifted"}\n\n` +
        `Score heuristique : ${res.scoreBefore} → ${res.scoreAfter} (${res.changes.length} changement(s), ${res.evaluated} évaluations, ${res.iterations} passe(s)).\n\n` +
        `**Changements proposés (emplacements numérotés ligne par ligne, grille 5 colonnes) :**\n${changes.join("\n")}${res.changes.length > 40 ? `\n- … et ${res.changes.length - 40} autre(s).` : ""}\n\n` +
        `**Composition finale (${res.hiveAfter.length} abeilles) :**\n${counts}\n\n` +
        `**Stats de la ruche proposée (évaluées dans le champ de référence ${REFERENCE_FIELDS[col] ?? "?"}) :**\n${statsTxt}\n\n` +
        `**Combinaisons JSON (counts / hiveAfter dans l'ordre des emplacements) :**\n\`\`\`json\n${JSON.stringify({ counts: countsShort, hiveAfter: res.hiveAfter, level: lvl, giftedAll: giftedAll !== false })}\n\`\`\`\n\n` +
        `Rappels : recherche locale bornée (non globale) ; Hive Combos expérimentaux (BSSMeta) ; abeilles Event limitées à 1 par ruche${eventOver.length ? ` (ANOMALIE : ${eventOver.join(", ")})` : ""} ; mutations non modélisées. Pour un calcul détaillé, appelle bss_calculate_hive avec bees = hiveAfter (gifted = giftedAll, level).`,
    );
  },
);

// 8. Combat
server.registerTool(
  "plan_combat",
  {
    title: "Plan de combat (mob / boss)",
    description: "Estime les dégâts par vague, les critiques/Super-Crits, la précision et le nombre de vagues contre un mob avec la ruche du snapshot (ou une ruche fournie).",
    inputSchema: {
      mob: z.string(),
      targetHealth: z.number().optional(),
      mobLevel: z.number().int().min(1).max(100).optional(),
      fieldId: z.string().nullable().optional(),
      bees: z
        .array(z.object({ bee: z.string(), gifted: z.boolean().optional(), level: z.number().optional() }))
        .optional(),
    },
  },
  async ({ mob, targetHealth, mobLevel, fieldId, bees }) => {
    const prof = readSnapshotProfile();
    const parsed = prof.parsed;
    let rawBees: { beeId: string; gifted: boolean; level: number }[];
    if (bees && bees.length > 0) {
      rawBees = bees.map((b) => ({ beeId: services.resolveBeeId(b.bee) ?? b.bee, gifted: !!b.gifted, level: b.level ?? 10 }));
    } else if (parsed) {
      rawBees = profileCellsAsEntries(parsed).map((c) => ({ beeId: c.beeId, gifted: c.gifted, level: c.level }));
    } else {
      return text("Aucune ruche : fournis bees ou importe un snapshot.", true);
    }
    const res = services.planCombat({
      mob,
      bees: rawBees,
      targetHealth,
      mobLevel,
      fieldId: fieldId ?? parsed?.fieldId ?? null,
    });
    const pick = {
      mob: res.mob,
      waveDamage: res.waveDamage ?? res.averageHit ?? undefined,
      ...res,
    };
    return text(`# Plan de combat — ${mob}\n\n\`\`\`json\n${JSON.stringify(pick, null, 1).slice(0, 12000)}\n\`\`\``);
  },
);

// 9. Leveling
server.registerTool(
  "plan_leveling",
  {
    title: "Plan de leveling (bond, Treats, miel)",
    description: "Calcule le bond, le nombre de Treats et le miel nécessaires pour monter une abeille ou un niveau global.",
    inputSchema: {
      bee: z.string().optional().describe("Id ou nom d'abeille (optionnel)."),
      fromLevel: z.number().int().min(1).max(25),
      toLevel: z.number().int().min(1).max(25),
      currentBond: z.number().optional(),
      treatPrice: z.number().optional(),
      bondFromTreatsPct: z.number().optional(),
      useGiftedPuppy: z.boolean().optional(),
    },
  },
  async (args) => {
    const beeId = args.bee ? services.resolveBeeId(args.bee) ?? undefined : undefined;
    const res = services.planLeveling({
      beeId,
      fromLevel: args.fromLevel,
      toLevel: args.toLevel,
      currentBond: args.currentBond,
      treatPrice: args.treatPrice,
      bondFromTreatsPct: args.bondFromTreatsPct,
      useGiftedPuppy: args.useGiftedPuppy,
    });
    return text(`# Plan de leveling${res.beeName ? ` — ${res.beeName}` : ""}\n\n\`\`\`json\n${JSON.stringify(res, null, 1).slice(0, 12000)}\n\`\`\``);
  },
);

// 10. Ressources / craft
server.registerTool(
  "plan_resources",
  {
    title: "Plan de ressources / craft",
    description: "Coût en ingrédients et en miel d'un équipement ou d'une recette (expansion récursive), avec déficit si un inventaire/honey est fourni (défaut : miel du snapshot).",
    inputSchema: {
      target: z.string().describe("Équipement ou recette (ex. « Dark Scythe », « Coconut Canister », « Swirled Wax »)."),
      owned: z.record(z.string(), z.number()).optional(),
      honey: z.number().optional(),
      craftDepth: z.number().int().min(0).max(12).optional(),
    },
  },
  async ({ target, owned, honey, craftDepth }) => {
    const prof = readSnapshotProfile();
    const parsed = prof.parsed;
    const eqId = services.resolveEquipmentId(target);
    const resolved = eqId ? seeds.equipment.find((e) => e.id === eqId)!.name : target;
    const res = services.planResources({
      target: resolved,
      owned,
      honey: honey ?? (parsed?.currencies.honey ? parsed.currencies.honey : undefined),
      craftDepth,
    });
    return text(`# Plan de ressources — ${res.target}\n\n\`\`\`json\n${JSON.stringify(res, null, 1).slice(0, 12000)}\n\`\`\``);
  },
);

// 11. Quêtes
server.registerTool(
  "plan_quests",
  {
    title: "Recherche de quêtes (PNJ, champ, texte)",
    description: "Liste / filtre les quêtes des PNJ (480 quêtes) par PNJ, palier, champ ou texte.",
    inputSchema: {
      npc: z.string().optional(),
      stage: z.number().int().optional(),
      search: z.string().optional(),
      field: z.string().optional(),
      limit: z.number().int().min(1).max(60).optional(),
    },
  },
  async (args) => {
    const res = services.planQuests({
      npc: args.npc,
      stage: args.stage,
      search: args.search,
      field: args.field,
      limit: args.limit ?? 20,
    });
    return text(`# Quêtes\n\n\`\`\`json\n${JSON.stringify(res, null, 1).slice(0, 14000)}\n\`\`\``);
  },
);

// 12. Nectar
server.registerTool(
  "calculate_nectar",
  {
    title: "Calculateur de nectar",
    description: "Estime les buffs de nectar pour un planter et une durée donnés.",
    inputSchema: {
      nectar: z.string().describe("Id du nectar (ex. satisfying, motivating, invigorating, comforting, refreshing)."),
      hours: z.number().min(0).max(48),
      planter: z.string().nullable().optional(),
    },
  },
  async ({ nectar, hours, planter }) => {
    const res = services.nectar(nectar, hours, planter ?? null);
    return text(`# Nectar — ${nectar}\n\n\`\`\`json\n${JSON.stringify(res, null, 1).slice(0, 9000)}\n\`\`\``);
  },
);

// Démarrage stdio (aucun log sur stdout : réservé au protocole MCP).
await server.connect(new StdioServerTransport());
console.error(`[bss-mcp] prêt — base ${seeds.knowledge.length} fiches / ${seeds.sources.length} sources · snapshot ${SNAPSHOT_FILE}`);
