import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { getConfig } from "../config.ts";
import { loadSeeds, type SeedBundle } from "../seeds.ts";
import type { KnowledgeEntry } from "../../shared/types.ts";

export type Db = DatabaseSync;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS bees (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, rarity TEXT, color TEXT, event INTEGER, json TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS mutations (id TEXT PRIMARY KEY, json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS equipment (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, kind TEXT, json TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS fields (id TEXT PRIMARY KEY, name TEXT, json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS amulets (id TEXT PRIMARY KEY, name TEXT, json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS beequips (id TEXT PRIMARY KEY, name TEXT, json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS combos (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, grp TEXT, size INTEGER, json TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS mobs (name TEXT PRIMARY KEY, type TEXT, json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS npcs (id TEXT PRIMARY KEY, name TEXT, quest_count INTEGER, json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS quests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  npc_id TEXT NOT NULL, npc_name TEXT, stage INTEGER, number TEXT, name TEXT NOT NULL,
  tasks TEXT NOT NULL, reward TEXT NOT NULL, flag TEXT, json TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_quests_npc ON quests(npc_id);
CREATE TABLE IF NOT EXISTS items (name TEXT PRIMARY KEY, category TEXT, json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS recipes (name TEXT PRIMARY KEY, ingredients TEXT NOT NULL, json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS equipment_costs (name TEXT PRIMARY KEY, ingredients TEXT NOT NULL, json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS leveling (id TEXT PRIMARY KEY, json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS hive_slots (slot INTEGER PRIMARY KEY, price REAL, total REAL);
CREATE TABLE IF NOT EXISTS knowledge (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, category TEXT, status TEXT, confidence TEXT,
  verified_at TEXT, json TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sources (
  id TEXT PRIMARY KEY, title TEXT, url TEXT, publisher TEXT, type TEXT, updated TEXT, json TEXT NOT NULL
);
CREATE VIRTUAL TABLE IF NOT EXISTS knowledge_fts USING fts5(
  id UNINDEXED, name, category, summary, description, how_it_works, stats, formulas,
  values_text, conditions, examples, tags,
  tokenize = 'unicode61 remove_diacritics 2'
);
`;

export function openDatabase(dbPath: string): Db {
  if (dbPath !== ":memory:") {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  const db = new DatabaseSync(dbPath);
  db.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON;");
  db.exec(SCHEMA);
  return db;
}

export function knowledgeToFtsBody(entry: KnowledgeEntry): string[] {
  return [
    entry.id,
    [entry.name, entry.name, entry.category].join(" "),
    [entry.category, entry.status].join(" "),
    entry.summary ?? "",
    entry.description ?? "",
    entry.howItWorks ?? "",
    [...(entry.stats ?? []), ...(entry.multipliers ?? [])].join(" \n "),
    (entry.formulas ?? []).map((f) => `${f.name}: ${f.expression} ${f.note ?? ""}`).join(" \n "),
    (entry.values ?? []).map((v) => `${v.label}: ${v.value}`).join(" \n "),
    [...(entry.conditions ?? []), ...(entry.restrictions ?? [])].join(" \n "),
    [...(entry.examples ?? []), ...(entry.synergies ?? []), ...(entry.interactions ?? [])].join(" \n "),
    (entry.tags ?? []).join(" "),
  ];
}

export interface SeedSummary {
  bees: number;
  equipment: number;
  fields: number;
  combos: number;
  mobs: number;
  npcs: number;
  quests: number;
  knowledge: number;
  sources: number;
  items: number;
  recipes: number;
}

/** Recharge complètement la base à partir des seeds JSON (idempotent). */
export function seedDatabase(db: Db, seeds: SeedBundle = loadSeeds()): SeedSummary {
  db.exec("BEGIN");
  try {
    const tables = [
      "meta", "bees", "mutations", "equipment", "fields", "amulets", "beequips", "combos", "mobs",
      "npcs", "quests", "items", "recipes", "equipment_costs", "leveling", "hive_slots", "knowledge", "sources",
    ];
    for (const t of tables) db.exec(`DELETE FROM ${t}`);
    db.exec("DELETE FROM knowledge_fts");

    const meta = db.prepare("INSERT INTO meta(key, value) VALUES (?, ?)");
    meta.run("seeded_at", new Date().toISOString());
    meta.run("recipes_reviewed", seeds.recipesReviewed ?? "");
    meta.run("knowledge_meta", JSON.stringify(seeds.knowledgeMeta ?? {}));
    meta.run("combos_meta", JSON.stringify(seeds.combosMeta ?? {}));

    const insBee = db.prepare("INSERT INTO bees(id, name, rarity, color, event, json) VALUES (?, ?, ?, ?, ?, ?)");
    for (const b of seeds.bees) insBee.run(b.id, b.name, b.rarity, b.color, b.event ? 1 : 0, JSON.stringify(b));

    const insMut = db.prepare("INSERT INTO mutations(id, json) VALUES (?, ?)");
    for (const m of seeds.mutations) insMut.run(m.id, JSON.stringify(m));

    const insEq = db.prepare("INSERT INTO equipment(id, name, kind, json) VALUES (?, ?, ?, ?)");
    for (const e of seeds.equipment) insEq.run(e.id, e.name, e.kind, JSON.stringify(e));

    const insField = db.prepare("INSERT INTO fields(id, name, json) VALUES (?, ?, ?)");
    for (const f of seeds.fields) insField.run(f.id, f.name, JSON.stringify(f));

    const insAmulet = db.prepare("INSERT INTO amulets(id, name, json) VALUES (?, ?, ?)");
    for (const a of seeds.amulets) insAmulet.run(a.id, a.name, JSON.stringify(a));

    const insBeequip = db.prepare("INSERT INTO beequips(id, name, json) VALUES (?, ?, ?)");
    for (const b of seeds.beequips) insBeequip.run(b.id, b.name, JSON.stringify(b));

    const insCombo = db.prepare("INSERT INTO combos(id, name, grp, size, json) VALUES (?, ?, ?, ?, ?)");
    for (const c of seeds.combos) insCombo.run(c.id, c.name, c.group, c.size, JSON.stringify(c));

    const insMob = db.prepare("INSERT INTO mobs(name, type, json) VALUES (?, ?, ?)");
    for (const m of seeds.mobs) insMob.run(m.name, m.type, JSON.stringify(m));

    const insNpc = db.prepare("INSERT INTO npcs(id, name, quest_count, json) VALUES (?, ?, ?, ?)");
    const insQuest = db.prepare(
      "INSERT INTO quests(npc_id, npc_name, stage, number, name, tasks, reward, flag, json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    );
    let questCount = 0;
    for (const npc of seeds.npcs) {
      insNpc.run(npc.id, npc.name, npc.questCount, JSON.stringify(npc));
      for (const group of npc.groups) {
        for (const q of group.quests) {
          insQuest.run(
            npc.id, npc.name, group.stage ?? -1, String(q.n ?? ""), q.name,
            JSON.stringify(q.tasks ?? []), JSON.stringify(q.reward ?? []), q.flag ?? null, JSON.stringify(q),
          );
          questCount++;
        }
      }
    }

    const insItem = db.prepare("INSERT INTO items(name, category, json) VALUES (?, ?, ?)");
    for (const it of seeds.items) insItem.run(it.name, it.category, JSON.stringify(it));

    const insRecipe = db.prepare("INSERT INTO recipes(name, ingredients, json) VALUES (?, ?, ?)");
    for (const [name, ing] of Object.entries(seeds.recipes)) insRecipe.run(name, JSON.stringify(ing), JSON.stringify(ing));

    const insCost = db.prepare("INSERT INTO equipment_costs(name, ingredients, json) VALUES (?, ?, ?)");
    for (const [name, cost] of Object.entries(seeds.equipmentCosts)) {
      insCost.run(name, JSON.stringify(cost.ingredients), JSON.stringify(cost));
    }

    const insLevel = db.prepare("INSERT INTO leveling(id, json) VALUES (?, ?)");
    insLevel.run("main", JSON.stringify(seeds.leveling));

    const insSlot = db.prepare("INSERT INTO hive_slots(slot, price, total) VALUES (?, ?, ?)");
    for (const s of seeds.hiveSlots) insSlot.run(s.slot, s.price, s.total);

    const insKnowledge = db.prepare(
      "INSERT INTO knowledge(id, name, category, status, confidence, verified_at, json) VALUES (?, ?, ?, ?, ?, ?, ?)",
    );
    const insFts = db.prepare(
      "INSERT INTO knowledge_fts(id, name, category, summary, description, how_it_works, stats, formulas, values_text, conditions, examples, tags) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    );
    for (const k of seeds.knowledge) {
      insKnowledge.run(k.id, k.name, k.category, k.status, k.confidence, k.verifiedAt, JSON.stringify(k));
      const body = knowledgeToFtsBody(k);
      insFts.run(...(body as [string, string, string, string, string, string, string, string, string, string, string, string]));
    }

    const insSource = db.prepare(
      "INSERT INTO sources(id, title, url, publisher, type, updated, json) VALUES (?, ?, ?, ?, ?, ?, ?)",
    );
    for (const s of seeds.sources) insSource.run(s.id, s.title, s.url, s.publisher, s.type, s.updated, JSON.stringify(s));

    db.exec("COMMIT");
    return {
      bees: seeds.bees.length,
      equipment: seeds.equipment.length,
      fields: seeds.fields.length,
      combos: seeds.combos.length,
      mobs: seeds.mobs.length,
      npcs: seeds.npcs.length,
      quests: questCount,
      knowledge: seeds.knowledge.length,
      sources: seeds.sources.length,
      items: seeds.items.length,
      recipes: Object.keys(seeds.recipes).length,
    };
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

let singleton: { db: Db; seeds: SeedBundle } | null = null;

/** Base applicative (singleton) ensemencée avec les seeds courants. */
export function getDb(): { db: Db; seeds: SeedBundle } {
  if (singleton) return singleton;
  const cfg = getConfig();
  const db = openDatabase(cfg.dbPath);
  const seeds = loadSeeds(cfg.seedDir);
  seedDatabase(db, seeds);
  singleton = { db, seeds };
  return singleton;
}

export function closeDb(): void {
  if (singleton) {
    try {
      singleton.db.close();
    } catch {
      /* ignore */
    }
    singleton = null;
  }
}
