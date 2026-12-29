import { describe, expect, it } from "vitest";
import { makeTestContext } from "./helpers.ts";
import { optimizeHive } from "../shared/optimizer.ts";

const ctx = makeTestContext();
const { data, seeds } = ctx;

describe("optimizeHive (recherche locale multi-départ)", () => {
  it("découvre un Hive Combo compatible via les amorces (The Observed : Basic + 2 Looker → +10 % Critical Power)", () => {
    const res = optimizeHive(
      {
        color: "Mixed",
        objective: "attack",
        slots: 7,
        level: 10,
        giftedAll: true,
        allowEvents: false,
        currentHive: ["basic", "basic", "basic", "basic", "basic", "basic", "basic"],
        candidates: ["basic", "looker"],
      },
      data,
    );
    // Les positions exactes (1,1) Basic, (1,2) Looker, (2,1) Looker doivent être occupées.
    expect(res.evaluation.activeCombos).toContain("The Observed");
    expect(res.hiveAfter[0]).toBe("basic");
    expect(res.hiveAfter[5]).toBe("looker");
    expect(res.hiveAfter[1]).toBe("looker");
    expect(res.scoreAfter).toBeGreaterThan(res.scoreBefore);
    expect(res.meta.seedsTried).toBeGreaterThan(0);
    expect(res.meta.method).toContain("combo-seeded");
    expect(res.meta.notGlobalOptimum).toBe(true);
    // Les changements finaux sont correctement attribués (gain marginal positif ou nul, jamais aberrant).
    expect(res.changes.length).toBeGreaterThan(0);
    for (const c of res.changes) {
      expect(c.slot).toBeGreaterThanOrEqual(1);
      expect(c.slot).toBeLessThanOrEqual(7);
      expect(c.from).not.toBe(c.to);
      expect(Number.isFinite(c.gain)).toBe(true);
    }
  });

  it("renvoie une ruche complète et ne dégrade pas le score", () => {
    const res = optimizeHive({ color: "Blue", objective: "honey", slots: 25, level: 15, giftedAll: true }, data);
    expect(res.color).toBe("Blue");
    expect(res.objective).toBe("honey");
    expect(res.hiveAfter).toHaveLength(25);
    expect(res.scoreAfter).toBeGreaterThanOrEqual(res.scoreBefore);
    expect(res.evaluated).toBeGreaterThan(1);
    expect(res.changes.every((c) => c.slot >= 1 && c.slot <= 25)).toBe(true);
    const sum = Object.values(res.countsAfter).reduce((a, b) => a + b, 0);
    expect(sum).toBe(25);
    for (const id of res.hiveAfter) expect(seeds.bees.some((b) => b.id === id)).toBe(true);
    expect(res.meta.notGlobalOptimum).toBe(true);
    expect(res.evaluation.components.gatherPerSecond).toBeGreaterThan(0);
  });

  it("respecte maxPerType et allowEvents", () => {
    const res = optimizeHive(
      { color: "Mixed", objective: "balanced", slots: 10, maxPerType: 1, allowEvents: false, level: 10 },
      data,
    );
    expect(res.hiveAfter).toHaveLength(10);
    expect(new Set(res.hiveAfter).size).toBe(10);
    for (const id of res.hiveAfter) {
      const bee = seeds.bees.find((b) => b.id === id)!;
      expect(bee.event).toBe(false);
    }
  });

  it("plafonne chaque abeille Event à 1 exemplaire par ruche, même sans maxPerType", () => {
    const eventIds = seeds.bees.filter((b) => b.event).map((b) => b.id);
    // Cas général : ruche Red 50 emplacements, events autorisées, aucune limite par type.
    const res = optimizeHive({ color: "Red", objective: "honey", slots: 50, level: 18, allowEvents: true }, data);
    for (const id of eventIds) expect(res.countsAfter[id] ?? 0, `event ${id}`).toBeLessThanOrEqual(1);
    // Festive Bee reste le meilleur candidat pour le miel mais ne peut apparaître qu'une fois.
    const res2 = optimizeHive(
      { color: "Red", objective: "honey", slots: 12, level: 18, allowEvents: true, candidates: ["festive", "basic", "spicy"] },
      data,
    );
    expect(res2.countsAfter.festive ?? 0).toBeLessThanOrEqual(1);
    expect(res2.countsAfter.festive).toBe(1);
    // Sans limite par type (maxPerType=0), les autres types peuvent se répéter mais pas les Event.
    const res3 = optimizeHive(
      { color: "Mixed", objective: "pollen", slots: 20, level: 15, allowEvents: true, maxPerType: 0, currentHive: ["festive", null as unknown as string] },
      data,
    );
    for (const id of eventIds) expect(res3.countsAfter[id] ?? 0).toBeLessThanOrEqual(1);
  });

  it("part de la ruche fournie et la conserve si aucun changement n'améliore le score", () => {
    const currentHive = ["tabby", "tabby", "basic"];
    const res = optimizeHive(
      { color: "Mixed", objective: "honey", slots: 3, level: 15, currentHive, candidates: ["tabby"] },
      data,
    );
    expect(res.hiveAfter).toEqual(currentHive);
    expect(res.changes).toHaveLength(0);
    expect(res.scoreAfter).toBeCloseTo(res.scoreBefore, 6);
  });

  it("les candidats restreints sont les seuls utilisés", () => {
    const res = optimizeHive(
      { color: "Blue", objective: "pollen", slots: 5, level: 12, candidates: ["buoyant", "tadpole", "diamond"] },
      data,
    );
    for (const id of res.hiveAfter) expect(["buoyant", "tadpole", "diamond"]).toContain(id);
  });

  it("les objectifs produisent des scores et composantes cohérents", () => {
    for (const objective of ["honey", "pollen", "capacity", "attack", "balanced"] as const) {
      const res = optimizeHive({ color: "Red", objective, slots: 8, level: 10, candidates: ["precise", "spicy", "vector", "carpenter"] }, data);
      expect(res.scoreAfter, objective).toBeGreaterThanOrEqual(res.scoreBefore);
      expect(Number.isFinite(res.scoreAfter)).toBe(true);
      expect(res.evaluation.components.capacity, objective).toBeGreaterThan(0);
    }
  });
});
