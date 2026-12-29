import { getConfig } from "./config.ts";
import { getDb } from "./db/database.ts";
import { createServices } from "./services.ts";
import { createApp } from "./app.ts";

const config = getConfig();
const { db, seeds } = getDb();
const services = createServices(db, seeds);
const app = createApp(services, config);

const server = app.listen(config.port, () => {
  const o = services.overview();
  console.log(`Bee Swarm Intelligence — serveur prêt sur http://localhost:${config.port}`);
  console.log(`Base : ${o.counts.knowledge} fiches, ${o.counts.sources} sources, ${o.counts.bees} abeilles, ${o.counts.equipment} équipements, ${o.counts.combos} combos, ${o.counts.quests} quêtes.`);
  console.log(`Agent : ${config.llm.apiKey ? `LLM ${config.llm.model} (${config.llm.baseUrl}) + repli déterministe` : "mode déterministe (aucune clé LLM configurée)"}.`);
});

function shutdown(signal: string): void {
  console.log(`\n${signal} reçu : arrêt du serveur...`);
  server.close(() => {
    try {
      db.close();
    } catch {
      /* ignore */
    }
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 3000).unref();
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
