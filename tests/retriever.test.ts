import { afterAll, describe, expect, it } from "vitest";
import { makeTestContext } from "./helpers.ts";
import { allKnowledge, expandQueryTokens, normalizeText, retrieveKnowledge, tokenize } from "../server/rag/retriever.ts";

const ctx = makeTestContext();
afterAll(() => ctx.db.close());

describe("RAG — recherche hybride BM25 (FTS5) + lexicale", () => {
  it("tokenize et normalise le français et l'anglais", () => {
    expect(normalizeText("Équipement d'Éthan")).toBe("equipement d'ethan");
    // « comment » et « fonctionne » sont des mots vides : ils ne polluent plus le classement.
    expect(tokenize("Comment fonctionne le Field Boost ?")).toEqual(["field", "boost"]);
    expect(expandQueryTokens("miel")).toContain("honey");
    expect(expandQueryTokens("ruche")).toContain("hive");
    expect(expandQueryTokens("ruche rouge")).toEqual(expect.arrayContaining(["ruche", "rouge", "hive", "red"]));
    expect(expandQueryTokens("ruche bleue")).toEqual(expect.arrayContaining(["blue"]));
    expect(expandQueryTokens("ruche blanche")).toEqual(expect.arrayContaining(["white"]));
  });

  it("retrouve l'entrée Field Boost en français", () => {
    const res = retrieveKnowledge(ctx.db, "comment fonctionne le field boost", 4);
    expect(res[0].entry.id).toBe("field-boost");
    expect(res[0].ftsScore).toBeGreaterThan(0);
    expect(res[0].entry.sources.length).toBeGreaterThan(0);
    expect(res[0].matchedTerms.length).toBeGreaterThan(0);
  });

  it("retrouve Critical Hits pour une question anglaise", () => {
    const res = retrieveKnowledge(ctx.db, "How does critical chance work?", 3);
    expect(res[0].entry.id).toBe("critical-hits");
    expect(res[0].entry.status).toBeTruthy();
  });

  it("retrouve les entrées de méta par couleur", () => {
    expect(retrieveKnowledge(ctx.db, "blue hive meta", 3)[0].entry.id).toBe("meta-blue");
    expect(retrieveKnowledge(ctx.db, "meilleure ruche rouge", 5).map((r) => r.entry.id)).toContain("meta-red");
    expect(retrieveKnowledge(ctx.db, "quête black bear", 3)[0].entry.id).toBe("quests");
  });

  it("retourne un classement décroissant et respecte la limite", () => {
    const res = retrieveKnowledge(ctx.db, "planters nectar", 5);
    expect(res.length).toBeLessThanOrEqual(5);
    for (let i = 1; i < res.length; i++) expect(res[i - 1].score).toBeGreaterThanOrEqual(res[i].score);
    expect(res.every((r) => r.entry.id !== undefined)).toBe(true);
  });

  it("gère les requêtes vides ou sans correspondance sans lever d'erreur", () => {
    expect(retrieveKnowledge(ctx.db, "", 5)).toEqual([]);
    expect(retrieveKnowledge(ctx.db, "le la les", 5)).toEqual([]);
    const nonsense = retrieveKnowledge(ctx.db, "xylophone quantique", 3);
    expect(Array.isArray(nonsense)).toBe(true);
  });

  it("la base contient 147 fiches avec tous les champs obligatoires", () => {
    const entries = allKnowledge(ctx.db);
    expect(entries).toHaveLength(147);
    const statuses = new Set(["confirmé", "expérimental", "dataminé", "théorique", "obsolète"]);
    for (const e of entries) {
      expect(e.id, e.id).toBeTruthy();
      expect(e.name, e.id).toBeTruthy();
      expect(e.category, e.id).toBeTruthy();
      expect(e.summary, e.id).toBeTruthy();
      expect(e.description, e.id).toBeTruthy();
      expect(e.howItWorks, e.id).toBeTruthy();
      expect(Array.isArray(e.stats), e.id).toBe(true);
      expect(Array.isArray(e.formulas), e.id).toBe(true);
      expect(Array.isArray(e.values), e.id).toBe(true);
      expect(Array.isArray(e.interactions), e.id).toBe(true);
      expect(Array.isArray(e.synergies), e.id).toBe(true);
      expect(Array.isArray(e.restrictions), e.id).toBe(true);
      expect(Array.isArray(e.examples), e.id).toBe(true);
      expect(e.sources.length, e.id).toBeGreaterThan(0);
      for (const s of e.sources) {
        expect(s.url, `${e.id} source ${s.key}`).toMatch(/^https?:\/\//);
        expect(s.title, `${e.id} source ${s.key}`).toBeTruthy();
      }
      expect(e.verifiedAt, e.id).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(e.gameVersion, e.id).toBeTruthy();
      expect(e.confidence, e.id).toBeTruthy();
      expect(statuses.has(e.status), `${e.id}: ${e.status}`).toBe(true);
      expect(e.tags.length, e.id).toBeGreaterThan(0);
    }
  });

  it("la fiche Field Boost est cohérente avec le moteur (×4 atteint dès 3 stacks, plafonné à 4)", () => {
    const entry = allKnowledge(ctx.db).find((e) => e.id === "field-boost")!;
    const text = [...entry.multipliers, ...entry.examples].join(" ");
    expect(text).toContain("1 stack = ×2");
    expect(text).toContain("3 stacks = ×4");
    expect(entry.restrictions.join(" ")).toContain("plafonné");
  });
});
