import { afterAll, describe, expect, it } from "vitest";
import { makeTestContext } from "./helpers.ts";
import { detectLanguage, handleChat } from "../server/agent/agent.ts";
import type { ChatRequest, HiveEntry } from "../shared/types.ts";

const ctx = makeTestContext();
afterAll(() => ctx.db.close());

const ask = (message: string, extra: Partial<ChatRequest> = {}) =>
  handleChat(ctx.services, { message, ...extra }, ctx.config);

describe("détection de langue", () => {
  it("distingue français et anglais", () => {
    expect(detectLanguage("Comment fonctionne le Field Boost ?")).toBe("fr");
    expect(detectLanguage("fiche Tabby Bee")).toBe("fr");
    expect(detectLanguage("How does critical chance work?")).toBe("en");
    expect(detectLanguage("what is the best hive for a beginner?")).toBe("en");
  });
});

describe("agent déterministe (sans clé LLM)", () => {
  it("répond à une question de mécanique avec la fiche sourcée", async () => {
    const r = await ask("Comment fonctionne le Field Boost ?");
    expect(r.mode).toBe("deterministic");
    expect(r.language).toBe("fr");
    expect(r.intent).toBe("knowledge");
    expect(r.answer).toContain("Field Boost");
    expect(r.answer).toContain("statut : confirmé");
    expect(r.answer).toMatch(/https?:\/\//);
    expect(r.sources.length).toBeGreaterThan(0);
    expect(r.retrieved[0].id).toBe("field-boost");
    expect(r.suggestions.length).toBeGreaterThan(0);
  });

  it("répond en anglais à une question anglaise", async () => {
    const r = await ask("How does critical chance work?");
    expect(r.language).toBe("en");
    expect(r.intent).toBe("knowledge");
    expect(r.answer).toContain("Critical Hits");
    expect(r.answer).toContain("status");
  });

  it("calcule une ruche décrite dans le message", async () => {
    const r = await ask("calcule une ruche avec 3 music, 2 carpenter et 1 tabby gifted niveau 12 dans le Pine Tree Forest avec 2 stacks");
    expect(r.intent).toBe("calculate");
    expect(r.toolCalls[0].tool).toBe("calculate_hive");
    expect(r.answer).toContain("Pine Tree Forest");
    expect(r.answer).toContain("×3");
    expect(r.answer).toContain("6 abeille(s)");
    expect(r.answer).toContain("Hypothèses de calcul");
    expect(r.sources.length).toBeGreaterThan(0);
  });

  it("utilise la ruche du contexte de l'interface", async () => {
    const cells: HiveEntry[] = [
      { beeId: "diamond", gifted: true, level: 15, c: 1, r: 1 },
      { beeId: "buoyant", gifted: true, level: 15, c: 2, r: 1 },
      { beeId: "music", gifted: false, level: 12, c: 3, r: 1 },
    ];
    const r = await ask("calcule ma ruche dans le Pepper Patch", { context: { cells, slots: 25, fieldId: "pepper-patch" } });
    expect(r.intent).toBe("calculate");
    expect(r.answer).toContain("3 abeille(s)");
    expect(r.answer).toContain("Pepper Patch");
    expect(r.answer).toContain("ruche chargée dans l'interface");
  });

  it("demande les données manquantes quand la ruche est vide", async () => {
    const r = await ask("calcule ma ruche");
    expect(r.intent).toBe("calculate");
    expect(r.answer).toContain("Il me manque la composition de la ruche");
    expect(r.toolCalls).toHaveLength(0);
  });

  it("optimise une ruche (heuristique annoncée comme telle)", async () => {
    const r = await ask("optimise ma ruche Blue pour le miel en 25 emplacements niveau 15");
    expect(r.intent).toBe("optimize");
    expect(r.toolCalls[0].tool).toBe("optimize_hive");
    expect(r.answer).toContain("Optimisation heuristique");
    expect(r.answer).toContain("pas d'un optimum global");
    expect(r.answer).toContain("Composition finale");
  });

  it("planifie le leveling", async () => {
    const r = await ask("combien de Treats pour passer du niveau 10 au niveau 20 ?");
    expect(r.intent).toBe("leveling");
    expect(r.toolCalls[0].tool).toBe("plan_leveling");
    expect(r.answer).toContain("niveau 10 → 20");
    expect(r.answer).toContain("Bond nécessaire");
    expect(r.answer).toContain("Treats");
  });

  it("planifie les ressources d'un équipement", async () => {
    const r = await ask("combien coûte le Dark Scythe ?");
    expect(r.intent).toBe("resources");
    expect(r.toolCalls[0].tool).toBe("plan_resources");
    expect(r.answer).toContain("Dark Scythe");
    expect(r.answer).toContain("Pineapples");
    expect(r.answer).toContain("Ingrédients bruts");
  });

  it("recherche les quêtes d'un PNJ", async () => {
    const r = await ask("quelles quêtes donne Black Bear ?");
    expect(r.intent).toBe("quests");
    expect(r.toolCalls[0].tool).toBe("find_quests");
    expect(r.answer).toContain("Black Bear");
    expect(r.answer).toContain("93 correspondance");
  });

  it("estime les dégâts contre un mob avec la ruche fournie", async () => {
    const r = await ask("mes dégâts contre Coconut Crab avec 3 music, 2 carpenter et 1 tabby gifted niveau 12");
    expect(r.intent).toBe("combat");
    expect(r.toolCalls[0].tool).toBe("plan_combat");
    expect(r.answer).toContain("Coconut Crab");
    expect(r.answer).toContain("Dégâts moyens par vague");
    expect(r.answer).not.toContain("[object Object]");
    expect(r.answer).toContain("Butin");
  });

  it("demande une ruche pour un combat sans contexte", async () => {
    const r = await ask("combien de dégâts contre Stump Snail ?");
    expect(r.intent).toBe("combat");
    expect(r.answer).toContain("Aucune abeille fournie");
  });

  it("calcule un nectar avec planter et durée", async () => {
    const r = await ask("nectar Comforting 12 h avec Petal Planter");
    expect(r.intent).toBe("nectar");
    expect(r.toolCalls[0].tool).toBe("calculate_nectar");
    expect(r.answer).toContain("Comforting");
    expect(r.answer).toContain("Petal Planter");
    expect(r.answer).toContain("×1.5");
    expect(r.answer).toContain("12 h");
  });

  it("compare deux presets", async () => {
    const r = await ask("compare Blue et Red");
    expect(r.intent).toBe("compare");
    expect(r.answer).toContain("Blue");
    expect(r.answer).toContain("Red");
    expect(r.answer).toContain("Points de vigilance");
    expect(r.answer).toContain("expérimental");
  });

  it("affiche la fiche d'une abeille", async () => {
    const r = await ask("fiche Tabby Bee");
    expect(r.intent).toBe("lookup");
    expect(r.language).toBe("fr");
    expect(r.toolCalls[0].tool).toBe("lookup_entity");
    expect(r.answer).toContain("Tabby Bee");
    expect(r.answer).toContain("+50% Critical Power");
    expect(r.sources.length).toBeGreaterThan(0);
  });

  it("reconnaît une question d'optimisation en anglais", async () => {
    const r = await ask("what is the best hive for a beginner?");
    expect(r.language).toBe("en");
    expect(r.intent).toBe("optimize");
    expect(r.answer).toContain("Heuristic optimization");
    expect(r.answer).toContain("not a global optimum");
  });

  it("présente l'aide quand on salue", async () => {
    const r = await ask("bonjour");
    expect(r.intent).toBe("help");
    expect(r.answer).toContain("Bee Swarm Intelligence");
    expect(r.answer).toMatch(/optimiser/i);
  });

  it("signale les incertitudes des fiches non confirmées", async () => {
    const r = await ask("Quels sont les meilleurs Hive Combos ?");
    expect(r.retrieved.map((x) => x.id)).toContain("hive-combo");
    expect(r.answer.toLowerCase()).toContain("expérimental");
    expect(r.answer).toContain("Points de vigilance");
  });

  it("refuse un message vide", async () => {
    await expect(ask("   ")).rejects.toThrow(/vide/i);
  });
});

describe("repli quand le LLM est configuré mais indisponible", () => {
  it("bascule en mode déterministe avec un avertissement", async () => {
    const config = {
      ...ctx.config,
      llm: { ...ctx.config.llm, apiKey: "sk-test-invalide", baseUrl: "http://127.0.0.1:9/v1", timeoutMs: 800 },
    };
    const r = await handleChat(ctx.services, { message: "Comment fonctionne le Field Boost ?" }, config);
    expect(r.mode).toBe("deterministic");
    expect(r.intent).toBe("knowledge");
    expect(r.answer).toContain("Field Boost");
    expect(r.warnings.join(" ")).toContain("LLM indisponible");
  });
});
