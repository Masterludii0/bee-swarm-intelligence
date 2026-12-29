import type { IncomingMessage, ServerResponse } from "node:http";
import { getConfig } from "../server/config.ts";
import { getDb } from "../server/db/database.ts";
import { createServices } from "../server/services.ts";
import { createApp } from "../server/app.ts";

/**
 * Point d'entrée Vercel (fonction serverless unique).
 * Toutes les routes /api/* sont réécrites vers cette fonction par vercel.json.
 * La base SQLite tourne en mémoire (BSS_DB_PATH=:memory:) et est ensemencée depuis
 * data/seed au démarrage à froid : aucune écriture disque n'est nécessaire.
 */
let cached: ReturnType<typeof createApp> | null = null;

function getApp() {
  if (cached) return cached;
  const config = getConfig();
  const { db, seeds } = getDb();
  const services = createServices(db, seeds);
  cached = createApp(services, config);
  return cached;
}

export default function handler(req: IncomingMessage, res: ServerResponse) {
  return getApp()(req, res);
}
