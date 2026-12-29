/**
 * Mise à jour de la base de connaissances (et des sources) dans la base SQLite.
 *
 * Usage :
 *   npm run update:knowledge            # valide puis ré-ingère knowledge.json + sources.json
 *   npm run update:knowledge -- --check # validation seule, aucune écriture
 *   npm run update:knowledge -- --full  # ré-ensemence entièrement la base (tous les seeds)
 *
 * Le script lit les seeds normalisés dans `data/seed/` (générés par
 * `scripts/research/build_seeds.py`), vérifie la structure des fiches et
 * signale les anomalies (identifiants dupliqués, sources inconnues, champs
 * manquants, statuts ou niveaux de confiance non reconnus) avant d'écrire.
 */
import path from "node:path";
import fs from "node:fs";
import { getConfig } from "../server/config.ts";
import { loadSeeds } from "../server/seeds.ts";
import { knowledgeToFtsBody, openDatabase, seedDatabase, type Db } from "../server/db/database.ts";
import type { KnowledgeEntry, SourceEntry } from "../shared/types.ts";

const KNOWN_STATUSES = new Set(["confirmé", "expérimental", "dataminé", "théorique", "obsolète"]);
const KNOWN_CONFIDENCES = new Set(["élevée", "moyenne", "faible", "haute", "high", "medium", "low"]);

const REQUIRED_FIELDS: (keyof KnowledgeEntry)[] = [
  "id",
  "name",
  "category",
  "summary",
  "description",
  "howItWorks",
  "stats",
  "formulas",
  "values",
  "multipliers",
  "conditions",
  "interactions",
  "synergies",
  "restrictions",
  "examples",
  "sources",
  "verifiedAt",
  "ingestedAt",
  "gameVersion",
  "confidence",
  "status",
  "tags",
];

interface Report {
  errors: string[];
  warnings: string[];
}

function isNonEmptyString(v: unknown): v is string {
  return typeof v === "string" && v.trim().length > 0;
}

function validateKnowledge(entries: KnowledgeEntry[], sources: SourceEntry[]): Report {
  const errors: string[] = [];
  const warnings: string[] = [];
  const sourceIds = new Set(sources.map((s) => s.id));
  const seenIds = new Set<string>();
  const seenNames = new Map<string, string>();

  for (const entry of entries) {
    const label = entry?.id || "(sans id)";
    if (!isNonEmptyString(entry?.id)) errors.push(`Fiche ${label} : identifiant manquant.`);
    else if (seenIds.has(entry.id)) errors.push(`Fiche ${label} : identifiant dupliqué.`);
    else seenIds.add(entry.id);

    for (const field of REQUIRED_FIELDS) {
      const value = entry?.[field];
      const present = Array.isArray(value) ? value !== undefined : isNonEmptyString(value);
      if (!present) {
        if (field === "summary" || field === "description" || field === "howItWorks") {
          warnings.push(`Fiche ${label} : champ « ${field} » vide.`);
        } else {
          errors.push(`Fiche ${label} : champ requis « ${field} » manquant ou vide.`);
        }
      }
    }

    if (isNonEmptyString(entry?.name)) {
      const key = entry.name.toLowerCase();
      const prev = seenNames.get(key);
      if (prev) warnings.push(`Fiche ${label} : nom « ${entry.name} » déjà utilisé par ${prev}.`);
      else seenNames.set(key, label);
    }

    if (isNonEmptyString(entry?.status) && !KNOWN_STATUSES.has(entry.status)) {
      warnings.push(`Fiche ${label} : statut inconnu « ${entry.status} ».`);
    }
    if (isNonEmptyString(entry?.confidence) && !KNOWN_CONFIDENCES.has(entry.confidence.toLowerCase())) {
      warnings.push(`Fiche ${label} : niveau de confiance inconnu « ${entry.confidence} ».`);
    }

    const refs = Array.isArray(entry?.sources) ? entry.sources : [];
    if (refs.length === 0) warnings.push(`Fiche ${label} : aucune source citée.`);
    for (const ref of refs) {
      if (!isNonEmptyString(ref?.url) || !/^https?:\/\//.test(ref.url)) {
        errors.push(`Fiche ${label} : source « ${ref?.key ?? ref?.title ?? "?"} » sans URL http(s) valide.`);
      }
      if (isNonEmptyString(ref?.key) && sourceIds.size > 0 && !sourceIds.has(ref.key)) {
        warnings.push(`Fiche ${label} : clé de source « ${ref.key} » absente de sources.json.`);
      }
    }

    for (const f of Array.isArray(entry?.formulas) ? entry.formulas : []) {
      if (!isNonEmptyString(f?.expression)) errors.push(`Fiche ${label} : formule sans expression.`);
    }
  }

  const seenSources = new Set<string>();
  for (const s of sources) {
    if (!isNonEmptyString(s?.id)) errors.push("Source sans identifiant.");
    else if (seenSources.has(s.id)) errors.push(`Source dupliquée : ${s.id}.`);
    else seenSources.add(s.id);
    if (!isNonEmptyString(s?.url) || !/^https?:\/\//.test(s.url)) {
      errors.push(`Source ${s?.id ?? "?"} : URL invalide.`);
    }
    if (!isNonEmptyString(s?.title)) warnings.push(`Source ${s?.id ?? "?"} : titre manquant.`);
  }

  return { errors, warnings };
}

/** Remplace uniquement les tables `knowledge`, `knowledge_fts` et `sources`. */
function replaceKnowledge(db: Db, entries: KnowledgeEntry[], sources: SourceEntry[]): void {
  db.exec("BEGIN");
  try {
    db.exec("DELETE FROM knowledge; DELETE FROM knowledge_fts; DELETE FROM sources;");
    const insKnowledge = db.prepare(
      "INSERT INTO knowledge(id, name, category, status, confidence, verified_at, json) VALUES (?, ?, ?, ?, ?, ?, ?)",
    );
    const insFts = db.prepare(
      "INSERT INTO knowledge_fts(id, name, category, summary, description, how_it_works, stats, formulas, values_text, conditions, examples, tags) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    );
    for (const k of entries) {
      insKnowledge.run(k.id, k.name, k.category, k.status, k.confidence, k.verifiedAt, JSON.stringify(k));
      const body = knowledgeToFtsBody(k);
      insFts.run(...(body as [string, string, string, string, string, string, string, string, string, string, string, string]));
    }
    const insSource = db.prepare(
      "INSERT INTO sources(id, title, url, publisher, type, updated, json) VALUES (?, ?, ?, ?, ?, ?, ?)",
    );
    for (const s of sources) insSource.run(s.id, s.title, s.url, s.publisher, s.type, s.updated, JSON.stringify(s));
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

function countBy<T>(items: T[], key: (item: T) => string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const item of items) {
    const k = key(item);
    out[k] = (out[k] ?? 0) + 1;
  }
  return out;
}

function main(): void {
  const args = new Set(process.argv.slice(2));
  const checkOnly = args.has("--check");
  const full = args.has("--full");
  const unknown = [...args].filter((a) => a !== "--check" && a !== "--full");
  if (unknown.length > 0) {
    console.error(`Option(s) inconnue(s) : ${unknown.join(", ")}. Options valides : --check, --full.`);
    process.exitCode = 2;
    return;
  }

  const cfg = getConfig();
  const seedDir = cfg.seedDir || path.resolve(process.cwd(), "data", "seed");
  const knowledgeFile = path.join(seedDir, "knowledge.json");
  const sourcesFile = path.join(seedDir, "sources.json");
  if (!fs.existsSync(knowledgeFile)) {
    console.error(`Fichier introuvable : ${knowledgeFile}. Lancez d'abord « python scripts/research/build_seeds.py ».`);
    process.exitCode = 1;
    return;
  }

  const seeds = loadSeeds(seedDir);
  const report = validateKnowledge(seeds.knowledge, seeds.sources);

  console.log(`Seeds : ${seeds.knowledge.length} fiches de connaissance, ${seeds.sources.length} sources.`);
  console.log("Répartition par statut :", countBy(seeds.knowledge, (k) => k.status));
  console.log("Répartition par catégorie :", countBy(seeds.knowledge, (k) => k.category));
  console.log("Niveaux de confiance :", countBy(seeds.knowledge, (k) => k.confidence));

  for (const w of report.warnings) console.warn(`AVERTISSEMENT — ${w}`);
  for (const e of report.errors) console.error(`ERREUR — ${e}`);

  if (report.errors.length > 0) {
    console.error(`\n${report.errors.length} erreur(s) bloquante(s) : aucune écriture effectuée.`);
    process.exitCode = 1;
    return;
  }
  if (report.warnings.length > 0) {
    console.log(`\n${report.warnings.length} avertissement(s) non bloquant(s).`);
  }

  if (checkOnly) {
    console.log("\nMode --check : validation seule, base non modifiée.");
    return;
  }

  const db = openDatabase(cfg.dbPath);
  try {
    if (full) {
      const summary = seedDatabase(db, seeds);
      console.log(`\nBase ré-ensemencée entièrement : ${cfg.dbPath}`);
      console.table(summary);
      return;
    }
    const row = db.prepare("SELECT COUNT(*) AS n FROM bees").get() as { n: number } | undefined;
    const alreadySeeded = (row?.n ?? 0) > 0;
    if (!alreadySeeded) {
      console.log("Base non initialisée : ensemencement complet à partir des seeds.");
      const summary = seedDatabase(db, seeds);
      console.table(summary);
    } else {
      replaceKnowledge(db, seeds.knowledge, seeds.sources);
      console.log(`\nBase de connaissances mise à jour : ${cfg.dbPath}`);
    }

    const counts = db
      .prepare(
        "SELECT (SELECT COUNT(*) FROM knowledge) AS knowledge, (SELECT COUNT(*) FROM knowledge_fts) AS fts, (SELECT COUNT(*) FROM sources) AS sources",
      )
      .get() as { knowledge: number; fts: number; sources: number };
    console.table(counts);
    if (counts.knowledge !== counts.fts) {
      console.warn(
        `Attention : ${counts.knowledge} fiches mais ${counts.fts} entrées FTS — vérifiez l'intégrité de knowledge_fts.`,
      );
    }
  } finally {
    db.close();
  }
}

main();
