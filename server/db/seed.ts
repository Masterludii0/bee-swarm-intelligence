import { getConfig } from "../config.ts";
import { loadSeeds } from "../seeds.ts";
import { openDatabase, seedDatabase } from "./database.ts";

const cfg = getConfig();
const db = openDatabase(cfg.dbPath);
const seeds = loadSeeds(cfg.seedDir);
const summary = seedDatabase(db, seeds);
db.close();
console.log(`Base SQLite ensemencée : ${cfg.dbPath}`);
console.table(summary);
