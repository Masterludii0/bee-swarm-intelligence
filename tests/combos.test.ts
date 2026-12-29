import { describe, expect, it } from "vitest";
import { makeTestContext } from "./helpers.ts";
import { beeToken, detectCombos, hiveRows, resizeHiveCells } from "../shared/combos.ts";
import type { HiveCell } from "../shared/types.ts";

const ctx = makeTestContext();
const combos = ctx.seeds.combos;
const empty = (): HiveCell[] => resizeHiveCells([], 25);

function place(cells: HiveCell[], c: number, r: number, beeId: string, extra: Partial<HiveCell> = {}): void {
  const target = cells.find((x) => x.c === c && x.r === r);
  if (!target) throw new Error(`Cellule absente ${c},${r}`);
  Object.assign(target, { beeId, gifted: false, level: 1, mutation: null, ...extra });
}

describe("beeToken", () => {
  it("normalise les noms d'abeilles", () => {
    expect(beeToken("Hasty Bee")).toBe("hasty");
    expect(beeToken("Hasty")).toBe("hasty");
    expect(beeToken("Gifted Riley Bee")).toBe("giftedriley");
  });
});

describe("détection des Hive Combos", () => {
  it("détecte Battle Momentum (colonne Hasty / Ninja / Lion)", () => {
    const cells = empty();
    place(cells, 1, 1, "hasty");
    place(cells, 1, 2, "ninja");
    place(cells, 1, 3, "lion");
    const res = detectCombos(cells, combos, { rows: 5 });
    expect(res.active.map((a) => a.combo.id)).toContain("combo-001");
    expect(res.active[0].cells).toHaveLength(3);
  });

  it("ne détecte pas un combo si une abeille manque ou est mal placée", () => {
    const cells = empty();
    place(cells, 1, 1, "hasty");
    place(cells, 1, 2, "ninja");
    place(cells, 2, 3, "lion"); // décalé
    const res = detectCombos(cells, combos, { rows: 5 });
    expect(res.active.map((a) => a.combo.id)).not.toContain("combo-001");
  });

  it("aucun miroir ni rotation : une colonne inversée ne déclenche pas le combo", () => {
    const cells = empty();
    place(cells, 1, 1, "lion");
    place(cells, 1, 2, "ninja");
    place(cells, 1, 3, "hasty");
    const res = detectCombos(cells, combos, { rows: 5 });
    expect(res.active.map((a) => a.combo.id)).not.toContain("combo-001");
  });

  it("détecte un combo décalé dans la grille", () => {
    const cells = empty();
    place(cells, 5, 3, "hasty");
    place(cells, 5, 4, "ninja");
    place(cells, 5, 5, "lion");
    const res = detectCombos(cells, combos, { rows: 5 });
    expect(res.active.map((a) => a.combo.id)).toContain("combo-001");
  });

  it("exige Gifted quand le combo le requiert", () => {
    // combo-011 : Music, Commander, Looker Gifted + mutation "Energy"
    const target = combos.find((c) => c.id === "combo-011")!;
    expect(target.needsGifted).toBe(true);
    expect(target.mutation).toBe("Energy");
    const cells = empty();
    place(cells, 1, 2, "music", { gifted: false });
    place(cells, 2, 1, "commander", { gifted: true });
    place(cells, 3, 1, "looker", { gifted: true });
    expect(detectCombos(cells, combos, { rows: 5 }).active.map((a) => a.combo.id)).not.toContain("combo-011");
    // Sans mutation, toujours refusé même si Gifted.
    cells.find((x) => x.c === 1 && x.r === 2)!.gifted = true;
    expect(detectCombos(cells, combos, { rows: 5 }).active.map((a) => a.combo.id)).not.toContain("combo-011");
    // Une autre mutation (Ability Rate) ne suffit pas.
    cells.find((x) => x.c === 3 && x.r === 1)!.mutation = { id: "ability", value: 10 };
    expect(detectCombos(cells, combos, { rows: 5 }).active.map((a) => a.combo.id)).not.toContain("combo-011");
    // Avec la mutation Energy sur un emplacement du combo, il est détecté
    // (le seed combo écrit « Energy », le moteur utilise l'identifiant « energy »).
    cells.find((x) => x.c === 3 && x.r === 1)!.mutation = { id: "energy", value: 10 };
    const active = detectCombos(cells, combos, { rows: 5 }).active.map((a) => a.combo.id);
    expect(active).toContain("combo-011");
  });

  it("ne superpose jamais deux combos actifs", () => {
    const cells = empty();
    // Battle Momentum vertical en colonne 1, + un combo 2×2 qui chevaucherait (1,2)
    place(cells, 1, 1, "hasty");
    place(cells, 1, 2, "ninja");
    place(cells, 1, 3, "lion");
    place(cells, 2, 1, "commander");
    place(cells, 2, 2, "demo");
    place(cells, 3, 2, "bomber");
    const res = detectCombos(cells, combos, { rows: 5 });
    const used = new Map<string, number>();
    for (const a of res.active) {
      for (const c of a.cells) {
        const key = `${c.c},${c.r}`;
        expect(used.has(key), `case ${key} utilisée deux fois`).toBe(false);
        used.set(key, 1);
      }
    }
    // Battle Momentum (3) est prioritaire sur tout combo plus petit qui le chevaucherait.
    const battle = res.active.find((a) => a.combo.id === "combo-001");
    if (battle && res.active.length > 1) {
      for (const other of res.active) {
        if (other === battle) continue;
        for (const c of other.cells) {
          expect(battle.cells.some((b) => b.c === c.c && b.r === c.r)).toBe(false);
        }
      }
    }
  });

  it("resizeHiveCells crée 5 colonnes et le bon nombre de lignes", () => {
    const cells = resizeHiveCells([], 27);
    expect(cells).toHaveLength(27);
    expect(cells[0]).toMatchObject({ c: 1, r: 1 });
    expect(cells[4]).toMatchObject({ c: 5, r: 1 });
    expect(cells[5]).toMatchObject({ c: 1, r: 2 });
    expect(cells[26]).toMatchObject({ c: 2, r: 6 });
    expect(hiveRows(25)).toBe(5);
    expect(hiveRows(27)).toBe(6);
    const resized = resizeHiveCells([{ c: 2, r: 2, beeId: "tabby", gifted: true, level: 5, mutation: null }], 25);
    expect(resized.find((c) => c.c === 2 && c.r === 2)?.beeId).toBe("tabby");
  });

  it("les seeds contiennent 204 combos aux noms uniques, marqués expérimentaux", () => {
    expect(combos).toHaveLength(204);
    expect(new Set(combos.map((c) => c.name)).size).toBe(204);
    expect(combos.every((c) => c.status === "expérimental")).toBe(true);
  });
});
