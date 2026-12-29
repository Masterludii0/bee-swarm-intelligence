import path from "node:path";
import { openDatabase, seedDatabase, type Db } from "../server/db/database.ts";
import { loadSeeds, type SeedBundle } from "../server/seeds.ts";
import { createServices, type AppServices } from "../server/services.ts";
import { getConfig, type AppConfig } from "../server/config.ts";
import type { GameData } from "../shared/stats.ts";

export interface TestContext {
  db: Db;
  seeds: SeedBundle;
  services: AppServices;
  data: GameData;
  config: AppConfig;
}

export function makeTestContext(): TestContext {
  const seeds = loadSeeds(path.resolve(process.cwd(), "data", "seed"));
  const db = openDatabase(":memory:");
  const summary = seedDatabase(db, seeds);
  if (summary.quests < 400) throw new Error("Seeds de test incomplets");
  const services = createServices(db, seeds);
  const base = getConfig();
  const config: AppConfig = {
    ...base,
    port: 0,
    dbPath: ":memory:",
    llm: { ...base.llm, apiKey: "", baseUrl: "http://127.0.0.1:9", model: "test-model", timeoutMs: 500 },
  };
  return { db, seeds, services, data: services.data, config };
}
