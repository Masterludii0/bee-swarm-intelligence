import { afterAll, describe, expect, it } from "vitest";
import { makeTestContext } from "./helpers.ts";
import {
  computeBeeStats,
  computeFieldCapacity,
  computeHiveStats,
} from "../shared/stats.ts";
import { planCombat } from "../shared/planner.ts";
import { expectedHitDamage, fieldCapacity } from "../shared/formulas.ts";
import { handleChat } from "../server/agent/agent.ts";
import type { ChatRequest, HiveEntry } from "../shared/types.ts";

const ctx = makeTestContext();
const { data, seeds } = ctx;
const bee = (id: string) => seeds.bees.find((b) => b.id === id)!;

afterAll(() => ctx.db.close());

const ask = (message: string, extra: Partial<ChatRequest> = {}) =>
  handleChat(ctx.services, { message, ...extra }, ctx.config);

describe("exemples documentés validés dans le moteur", () => {
  it("Basic Bee sans stuff : 80 miel / 4 s au niveau 1, Convert Rate et HCC neutres (×1)", () => {
    // Les exemples System Page chiffrés (+20 Convert Amount → 100/4 s ; 200 % Convert Rate → 160/4 s ;
    // 200 % HCC → 320/4 s à la ruche) sont vérifiés via productionFormula dans formulas.test.ts.
    const noStuff = computeHiveStats([], {}, data);
    const plain = computeBeeStats(bee("basic"), { level: 1, gifted: false }, noStuff, data);
    expect(plain.convert.amountPerCycle).toBeCloseTo(80, 10);
    expect(plain.convert.atHiveFactor).toBe(1);
    expect(noStuff.conversion.convertRateFactor).toBe(1);
  });

  it("Critical Power de base 200 %, Super-Crit Power de base 100 % (sans stuff ni abeilles)", () => {
    const s = computeHiveStats([], {}, data);
    expect(s.combat.criticalChancePct).toBe(0);
    expect(s.combat.criticalPowerPct).toBe(200);
    expect(s.combat.superCritChancePct).toBe(0);
    expect(s.combat.superCritPowerPct).toBe(100);
    // Tabby Gifted seul : +50 % Critical Power → 250 %.
    const tabby = computeHiveStats([{ beeId: "tabby", gifted: true }], {}, data);
    expect(tabby.combat.criticalPowerPct).toBeCloseTo(250, 10);
    // Looker Gifted (+25 %) et Tabby Gifted (+50 %) : les pourcentages s'additionnent → 275 %.
    const both = computeHiveStats(
      [
        { beeId: "tabby", gifted: true },
        { beeId: "looker", gifted: true },
      ],
      {},
      data,
    );
    expect(both.combat.criticalPowerPct).toBeCloseTo(275, 10);
  });

  it("Bond : +5 % de collecte par niveau confirmé (Tabby niveau 11 : 15 par collecte, 320 conversion)", () => {
    const hive = computeHiveStats([], {}, data);
    const s = computeBeeStats(bee("tabby"), { level: 11, gifted: false }, hive, data);
    expect(s.gather.amountPerGather).toBeCloseTo(15, 10); // 10 × (1 + 0,05 × 10)
    expect(s.gather.levelFactor).toBeCloseTo(1.5, 10);
    expect(s.convert.amountPerCycle).toBeCloseTo(320, 10); // 160 × (1 + 0,10 × 10) : la production reste à +10 %
    // L'ancien taux Stats (+10 %) aurait donné 20 par collecte : ce n'est plus la valeur par défaut.
    const legacy = computeBeeStats(bee("tabby"), { level: 11, gifted: false }, hive, data, { gatherPerLevel: 0.1 });
    expect(legacy.gather.amountPerGather).toBeCloseTo(20, 10);
  });

  it("Field Capacity : Gummy Mask (×1,5 → +50 %) + Exhausted Gifted (+20 %) = +70 % ; Spider Field 100 % blanc → capacité ×1,70", () => {
    const spider = seeds.fields.find((f) => f.id === "spider")!;
    expect(spider).toBeDefined();
    expect(spider.colorShares.white).toBeCloseTo(1, 10);
    const s = computeHiveStats(
      [{ beeId: "exhausted", gifted: true, level: 1, c: 1, r: 1 }],
      { mask: "gummy-mask" },
      data,
    );
    // Gummy Mask : x1.5 White Field Capacity (normalisé en +50 %), Exhausted Gifted : +20 %.
    expect(s.effects.pct.whiteFieldCapacity).toBeCloseTo(70, 10);
    const fc = computeFieldCapacity(s, spider);
    expect(fc.colorBonusPct).toBeCloseTo(70, 10);
    expect(fc.fieldBonusPct).toBe(0);
    expect(fc.effectiveCapacity).toBeCloseTo(s.capacity.total * 1.7, 6);
    // Exemple System Page « 180 % de White Field Capacity » = base 100 % + 80 % :
    const example = fieldCapacity(15_000_000, { white: 80, red: 0, blue: 0 }, spider.colorShares, 0);
    expect(example.effective).toBeCloseTo(27_000_000, 6);
  });

  it("Défense plafonnée à 60 % hors Emergency Coconut Shield (Gummy Mask +30 % + effet manuel +50 % → 60 %)", () => {
    const s = computeHiveStats([], { mask: "gummy-mask" }, data, {
      extraEffects: [{ stat: "defense", mode: "pct", value: 50, label: "Test défense" }],
    });
    expect(s.effects.pct.defense).toBeCloseTo(80, 10);
    expect(s.combat.defensePct).toBe(60);
  });

  it("Combat Planner : précision 1 / 2^(niveauMob − niveauAbeille) et espérance critiques + Super-Crits", () => {
    const mobs = { ...data, mobs: seeds.mobs };
    // Mantis : niveau 4–6 → 6 par défaut. Tabby niveau 1 non Gifted : 1 / 2^5 = 3,125 %.
    const weak = planCombat(
      { mob: "Mantis", cells: [{ beeId: "tabby", gifted: false, level: 1, c: 1, r: 1 }], loadout: {}, slots: 25 },
      mobs,
    );
    expect(weak.mobLevel).toBe(6);
    expect(weak.hitChancePct).toBeCloseTo(3.125, 6);
    expect(weak.effectiveAttackSum).toBeCloseTo(4 / 32, 6);
    expect(weak.expectedWaveDamage).toBeCloseTo(0.125, 6);

    // Tabby niveau 12 Gifted + stuff par défaut contre un mob de niveau 12 : 100 % de précision.
    const cells: HiveEntry[] = [{ beeId: "tabby", gifted: true, level: 12, c: 1, r: 1 }];
    const strong = planCombat({ mob: "Coconut Crab", cells, loadout: undefined, slots: 25 }, mobs);
    expect(strong.mobLevel).toBe(12);
    expect(strong.hitChancePct).toBe(100);
    expect(strong.criticalPowerPct).toBeGreaterThanOrEqual(250);
    // Cohérence : le résultat publié correspond à la formule d'espérance (critique + Super-Crit).
    const manual = expectedHitDamage(
      strong.effectiveAttackSum,
      strong.criticalChancePct,
      strong.criticalPowerPct,
      strong.superCritChancePct,
      strong.superCritPowerPct,
    );
    expect(strong.expectedWaveDamage).toBeCloseTo(manual, 2);
    // Le niveau 12 est le plus haut de la fiche Coconut Crab ; sans mobLevel explicite, la précision s'applique.
    const mismatch = planCombat(
      { mob: "Coconut Crab", cells: [{ beeId: "tabby", gifted: false, level: 1, c: 1, r: 1 }], loadout: {}, slots: 25 },
      mobs,
    );
    expect(mismatch.hitChancePct).toBeCloseTo(100 / 2048, 3);
    expect(mismatch.effectiveAttackSum).toBeCloseTo(4 / 2048, 4);
  });
});

describe("discipline de données du joueur (l'agent ne devine pas la ruche)", () => {
  it("sans ruche fournie, « calcule ma ruche » demande la composition au lieu d'inventer", async () => {
    const r = await ask("Calcule ma ruche dans le Clover Field");
    expect(r.intent).toBe("calculate");
    expect(r.answer).toContain("Il me manque la composition de la ruche");
    // Aucun résultat chiffré de ruche n'est fabriqué : seules les formules générales sont proposées.
    expect(r.answer).not.toContain("Calcul de la ruche");
    expect(r.answer).not.toContain("abeille(s), dont");
    expect(r.answer).not.toContain("Meilleures abeilles");
  });

  it("sans ruche fournie, l'optimisation annonce explicitement qu'elle part du preset (pas de la ruche du joueur)", async () => {
    const r = await ask("Optimise ma ruche Blue pour le miel en 5 emplacements niveau 15");
    expect(r.intent).toBe("optimize");
    expect(r.answer).toContain("Aucune ruche du joueur");
    expect(r.answer).toContain("preset");
    expect(r.answer).toContain("pas de votre ruche réelle");
  });

  it("avec une ruche fournie dans le contexte, l'optimisation ne présente pas d'avertissement « aucune ruche »", async () => {
    const cells: HiveEntry[] = [
      { beeId: "buoyant", gifted: true, level: 15, c: 1, r: 1 },
      { beeId: "tadpole", gifted: true, level: 15, c: 2, r: 1 },
      { beeId: "music", gifted: true, level: 15, c: 3, r: 1 },
      { beeId: "diamond", gifted: true, level: 15, c: 4, r: 1 },
      { beeId: "bubble", gifted: true, level: 15, c: 5, r: 1 },
    ];
    const r = await ask("Optimise ma ruche Blue pour le miel", { context: { cells, slots: 5 } });
    expect(r.intent).toBe("optimize");
    expect(r.answer).not.toContain("Aucune ruche du joueur");
    expect(r.answer).not.toContain("pas de votre ruche réelle");
    expect(r.toolCalls[0].tool).toBe("optimize_hive");
  });
});
