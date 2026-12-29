import { afterAll, describe, expect, it } from "vitest";
import { makeTestContext } from "./helpers.ts";
import {
  extractSnapshotBlock,
  formatPlayerSnapshotSummary,
  parsePlayerSnapshot,
  SNAPSHOT_END,
  SNAPSHOT_START,
} from "../server/agent/player-snapshot.ts";
import { handleChat } from "../server/agent/agent.ts";
import { buildSystemPrompt } from "../server/agent/prompt.ts";
import type { ChatRequest } from "../shared/types.ts";

const ctx = makeTestContext();
afterAll(() => ctx.db.close());

function makeBlock(lines: string[]): string {
  return [SNAPSHOT_START, ...lines, SNAPSHOT_END].join("\n");
}

const SAMPLE_LINES = [
  "player=Masterludii0",
  "generated=2026-12-29T19:20:00Z",
  "place_id=1537690962",
  "currency_honey=123456789012",
  "currency_pollen=4500000",
  "currency_capacity=15000000",
  "player_pos=10.0,50.0,20.0",
  "STUFF tool=dark-scythe bag=coconut-canister mask=demon-mask leftGuard=crimson-guard rightGuard=cobalt-guard belt=coconut-belt boots=gummy-boots",
  "hive_model=Hive6",
  "hive_id=6",
  "hive_slots=50",
  "hive_bees=5",
  "HIVE_CELL c=1 r=1 bee=tadpole name=Tadpole level=12 gifted=1 mutation=- mutation_value=- beequip=- radioactive=0",
  "HIVE_CELL c=2 r=1 bee=buoyant name=Buoyant level=12 gifted=1 mutation=energy mutation_value=30 beequip=Pinecone radioactive=0",
  "HIVE_CELL c=3 r=1 bee=music name=Music level=12 gifted=1 mutation=- mutation_value=- beequip=- radioactive=0",
  "HIVE_CELL c=4 r=1 bee=tabby name=Tabby level=12 gifted=1 mutation=gather mutation_value=- beequip=- radioactive=0",
  "HIVE_CELL c=1 r=2 bee=fuzzy name=Fuzzy level=12 gifted=0 mutation=- mutation_value=- beequip=- radioactive=1",
  "RAW_STATS System Menu",
  "RAW_STATS Options:",
  "RAW_STATS Music",
  "RAW_STATS ON",
  "RAW_STATS OFF",
  "RAW_STATS Character Stats:",
  "RAW_STATS Conversion",
  "RAW_STATS Convert Rate:",
  "RAW_STATS 5634%",
  "RAW_STATS Convert Rate At Hive:",
  "RAW_STATS 600%",
  "RAW_STATS Criticals",
  "RAW_STATS Critical Chance:",
  "RAW_STATS 15%",
  "RAW_STATS Critical Power:",
  "RAW_STATS 425%",
  "RAW_STATS Pollen By Color",
  "RAW_STATS Pollen:",
  "RAW_STATS 531%",
  "RAW_STATS White Pollen:",
  "RAW_STATS 353%",
  "RAW_STATS Red Pollen:",
  "RAW_STATS 756%",
  "RAW_STATS Blue Pollen:",
  "RAW_STATS 276%",
  "RAW_STATS Capacity",
  "RAW_STATS Base Capacity:",
  "RAW_STATS 2,647,500",
  "RAW_STATS Capacity Multiplier:",
  "RAW_STATS 3207%",
  "RAW_STATS Hive Totals",
  "RAW_STATS Attack Total:",
  "RAW_STATS 1,278",
  "BUFF Rage | 3 | 42s",
  "RAW_ITEMS Treat | x120",
  "ATTR player.CalledPlayerAdded=1",
  "ATTR player.CurrentZone=Pepper_Patch",
  "NOTE Menu Système vide : ouvre l'onglet System (engrenage) puis relance le script.",
];

const ask = (message: string, extra: Partial<ChatRequest> = {}) =>
  handleChat(ctx.services, { message, ...extra }, ctx.config);

describe("BSS Player Snapshot v1 — extraction du bloc collé", () => {
  it("sépare le bloc snapshot de la question qui l'entoure", () => {
    const block = makeBlock(SAMPLE_LINES);
    const message = `Voici mes données :\n${block}\nOptimise ma ruche pour le miel, stp.`;
    const ex = extractSnapshotBlock(message);
    expect(ex.found).toBe(true);
    expect(ex.block).toBe(block);
    expect(ex.rest).toBe("Voici mes données :\nOptimise ma ruche pour le miel, stp.");
    const none = extractSnapshotBlock("Question sans snapshot");
    expect(none.found).toBe(false);
    expect(none.rest).toBe("Question sans snapshot");
  });

  it("parse les cellules, le stuff, la monnaie, les stats système et les mutations", () => {
    const parsed = parsePlayerSnapshot(makeBlock(SAMPLE_LINES), ctx.seeds);
    expect(parsed.found).toBe(true);
    expect(parsed.playerName).toBe("Masterludii0");
    expect(parsed.slots).toBe(50);
    expect(parsed.declaredBees).toBe(5);
    expect(parsed.cells).toHaveLength(5);
    expect(parsed.currencies).toEqual({ honey: 123456789012, pollen: 4500000, capacity: 15000000 });

    const byPos = new Map(parsed.cells.map((c) => [`${c.c},${c.r}`, c]));
    expect(byPos.get("1,1")).toMatchObject({ beeId: "tadpole", level: 12, gifted: true, mutation: null });
    // Mutation Energy avec valeur : injectée dans le moteur.
    expect(byPos.get("2,1")).toMatchObject({ beeId: "buoyant", mutation: { id: "energy", value: 30 } });
    // Mutation Gather détectée par la couleur mais sans valeur : signalée, non injectée.
    const tabby = byPos.get("4,1")!;
    expect(tabby.beeId).toBe("tabby");
    expect(tabby.mutation).toBeNull();
    expect(parsed.mutationFamilies).toEqual([{ cell: "(4,1)", family: "gather", value: undefined }]);
    expect(parsed.warnings.some((w) => w.includes("sans valeur exploitable"))).toBe(true);
    expect(parsed.warnings.some((w) => w.includes("pas injectées"))).toBe(true);
    expect(byPos.get("1,2")).toMatchObject({ beeId: "fuzzy", gifted: false });

    // Stuff : Accessoires du personnage -> identifiants d'équipement du moteur.
    expect(parsed.loadout).toEqual({
      tool: "dark-scythe",
      bag: "coconut-canister",
      mask: "demon-mask",
      leftGuard: "crimson-guard",
      rightGuard: "cobalt-guard",
      belt: "coconut-belt",
      boots: "gummy-boots",
    });
    expect(parsed.loadoutUnmatched).toEqual([]);

    expect(parsed.reportedStats).toContain("Convert Rate:");
    expect(parsed.reportedStats).toContain("5634%");
    // Stats structurées de la System Page : paires « Label: » / valeur, regroupées par section,
    // les options ON/OFF et les lignes hors « Character Stats: » sont ignorées.
    const sysMap = new Map(parsed.systemStats.map((x) => [x.key, x]));
    expect(sysMap.get("convertrate")).toMatchObject({ section: "Conversion", label: "Convert Rate", value: "5634%" });
    expect(sysMap.get("convertrateathive")?.value).toBe("600%");
    expect(sysMap.get("criticalchance")?.value).toBe("15%");
    expect(sysMap.get("redpollen")?.value).toBe("756%");
    expect(sysMap.get("basecapacity")).toMatchObject({ section: "Capacity", value: "2,647,500" });
    expect(sysMap.get("capacitymultiplier")?.value).toBe("3207%");
    expect(sysMap.get("attacktotal")?.value).toBe("1,278");
    expect(parsed.systemStats).toHaveLength(11);
    expect(parsed.systemStats.some((x) => x.value === "ON" || x.value === "OFF")).toBe(false);
    expect(parsed.buffs).toEqual(["Rage | 3 | 42s"]);
    expect(parsed.items).toEqual(["Treat | x120"]);
    expect(parsed.notes).toHaveLength(1);
    // Champ courant déduit de l'attribut joueur CurrentZone=Pepper_Patch.
    expect(parsed.fieldId).toBe("pepper-patch");
    expect(parsed.fieldName).toBe("Pepper Patch");
    // Beequip lu sur la cellule et résolu depuis le référentiel (listé, pas injecté dans les calculs).
    expect(parsed.beequips).toHaveLength(1);
    expect(parsed.beequips[0]).toMatchObject({ cell: "(2,1)", raw: "Pinecone", name: "Pinecone", known: true });
    expect(parsed.warnings.some((w) => w.includes("Beequips détectés"))).toBe(true);

    const summary = formatPlayerSnapshotSummary(parsed, "fr");
    expect(summary).toContain("Masterludii0");
    expect(summary).toContain("5 abeille(s) lisible(s)");
    expect(summary).toContain("White Pollen");
    expect(summary).toContain("gather");
    expect(summary).toContain("Pepper Patch");
    expect(summary).toContain("Pinecone");
    expect(summary).toContain("Stats en jeu (System Page)");
    expect(summary).toContain("Convert Rate 5634%");
    expect(summary).toContain("Base Capacity 2,647,500");
    expect(summary).not.toContain("Menu Système (texte brut)");
  });

  it("corrige un NOTE en mojibake et accepte un message de plus de 4 000 caractères (snapshot 50 abeilles)", async () => {
    const lines = [...SAMPLE_LINES.slice(0, 12)];
    lines.push("HIVE_CELL c=1 r=1 bee=tadpole name=Tadpole level=12 gifted=1 mutation=- mutation_value=- beequip=- radioactive=0");
    // NOTE encodé en Latin-1 (UTF-8 mal relu par l'exécuteur).
    lines.push("NOTE Menu SystÃ¨me vide : ouvre l'onglet System (engrenage) puis relance le script.");
    const parsed = parsePlayerSnapshot(makeBlock(lines), ctx.seeds);
    expect(parsed.notes[0]).toBe("Menu Système vide : ouvre l'onglet System (engrenage) puis relance le script.");

    // Un snapshot réel de 50 abeilles (~7 500 caractères) dépasse l'ancienne limite de 4 000.
    const big = makeBlock([
      ...SAMPLE_LINES,
      ...Array.from({ length: 47 }, (_, i) =>
        `HIVE_CELL c=${(i % 5) + 1} r=${Math.floor(i / 5) + 2} bee=basic name=Basic level=18 gifted=1 mutation=- mutation_value=- beequip=- radioactive=0`,
      ),
    ]);
    expect(big.length).toBeGreaterThan(4000);
    const schema = (await import("../server/routes/api.ts")).chatSchema;
    expect(schema.safeParse({ message: `${big}\nCalcule ma ruche` }).success).toBe(true);
  });

  it("signale les abeilles inconnues et les équipements non reconnus sans planter", () => {
    const parsed = parsePlayerSnapshot(
      makeBlock([
        "hive_slots=5",
        "STUFF tool=objet-inexistant bag=coconut-canister",
        "HIVE_CELL c=1 r=1 bee=unknownbee name=Unknown level=5 gifted=0 mutation=- beequip=-",
        "HIVE_CELL c=2 r=1 bee=basic name=Basic level=8 gifted=1 mutation=attack-flat mutation_value=2 beequip=-",
      ]),
      ctx.seeds,
    );
    expect(parsed.cells).toHaveLength(1);
    expect(parsed.cells[0]).toMatchObject({ beeId: "basic", level: 8, gifted: true, mutation: { id: "attack-flat", value: 2 } });
    expect(parsed.unknownBees).toEqual(["(1,1) : unknownbee"]);
    expect(parsed.loadout).toEqual({ bag: "coconut-canister" });
    expect(parsed.loadoutUnmatched).toEqual(["tool=objet-inexistant"]);
    expect(parsed.warnings.some((w) => w.includes("Abeilles non reconnues"))).toBe(true);
    expect(parsed.warnings.some((w) => w.includes("non reconnus"))).toBe(true);
  });

  it("déduit les emplacements de la grille si hive_slots est absent", () => {
    const parsed = parsePlayerSnapshot(
      makeBlock(["HIVE_CELL c=5 r=7 bee=basic name=Basic level=5 gifted=0 mutation=- beequip=-"]),
      ctx.seeds,
    );
    expect(parsed.slots).toBe(35);
  });

  it("interprète une mutation ambiguë avec valeur via un ordre de grandeur, avec avertissement", () => {
    const parsed = parsePlayerSnapshot(
      makeBlock([
        "HIVE_CELL c=1 r=1 bee=tabby name=Tabby level=20 gifted=1 mutation=convert mutation_value=45 beequip=-",
        "HIVE_CELL c=2 r=1 bee=looker name=Looker level=20 gifted=1 mutation=attack mutation_value=1 beequip=-",
      ]),
      ctx.seeds,
    );
    expect(parsed.cells[0].mutation).toEqual({ id: "convert-flat", value: 45 });
    expect(parsed.cells[1].mutation).toEqual({ id: "attack-flat", value: 1 });
    expect(parsed.warnings.filter((w) => w.includes("heuristique d'ordre de grandeur")).length).toBe(2);
  });
});

describe("BSS Player Snapshot — utilisation par l'agent", () => {
  it("calcule la ruche du snapshot avec ses positions exactes et détecte les Hive Combos", async () => {
    // The Observed : Basic (1,1), Looker (1,2), Looker (2,1) → +10 % Critical Power.
    const block = makeBlock([
      "player=Masterludii0",
      "hive_slots=10",
      "STUFF mask=demon-mask bag=coconut-canister",
      "HIVE_CELL c=1 r=1 bee=basic name=Basic level=12 gifted=1 mutation=- beequip=-",
      "HIVE_CELL c=1 r=2 bee=looker name=Looker level=12 gifted=1 mutation=- beequip=-",
      "HIVE_CELL c=2 r=1 bee=looker name=Looker level=12 gifted=1 mutation=- beequip=-",
      "HIVE_CELL c=2 r=2 bee=tabby name=Tabby level=12 gifted=1 mutation=energy mutation_value=20 beequip=-",
    ]);
    const r = await ask(`${block}\nCalcule ma ruche stp`);
    expect(r.intent).toBe("calculate");
    expect(r.toolCalls[0].tool).toBe("calculate_hive");
    expect(r.answer).toContain("4 abeille(s)");
    expect(r.answer).toContain("instantané du joueur — snapshot collé");
    // Combo détecté grâce aux coordonnées c/r conservées dans le snapshot.
    expect(r.answer).toContain("The Observed");
    // Le résumé des données du snapshot est ajouté à la réponse.
    expect(r.answer).toContain("Données du joueur lues dans le snapshot");
    expect(r.answer).toContain("Masterludii0");
    expect(r.answer).toContain("mask=demon-mask");
  });

  it("sans question, un snapshot seul déclenche le calcul de la ruche fournie", async () => {
    const r = await ask(makeBlock(SAMPLE_LINES));
    expect(r.intent).toBe("calculate");
    expect(r.answer).toContain("5 abeille(s)");
    expect(r.answer).toContain("instantané du joueur — snapshot collé");
    expect(r.answer).toContain("Pepper Patch"); // champ courant déduit de CurrentZone
    expect(r.answer).toContain("White Pollen");
    expect(r.answer).toContain("gather");
  });

  it("une optimisation avec snapshot n'affiche pas l'avertissement « aucune ruche du joueur »", async () => {
    const r = await ask(
      `${makeBlock(SAMPLE_LINES)}\nOptimise ma ruche pour le miel en 10 emplacements niveau 12`,
    );
    expect(r.intent).toBe("optimize");
    expect(r.toolCalls[0].tool).toBe("optimize_hive");
    expect(r.answer).not.toContain("Aucune ruche du joueur");
    expect(r.answer).toContain("Optimisation heuristique");
  });

  it("un snapshot tronqué (sans marqueur de fin) reste exploitable, et un texte normal reste inchangé", async () => {
    const truncated = [SNAPSHOT_START, ...SAMPLE_LINES].join("\n");
    const parsed = parsePlayerSnapshot(truncated, ctx.seeds);
    expect(parsed.found).toBe(true);
    expect(parsed.cells.length).toBe(5);
    const r = await ask("Comment fonctionne le Field Boost ?");
    expect(r.answer).not.toContain("Données du joueur lues dans le snapshot");
    expect(r.intent).toBe("knowledge");
  });

  it("répond à une demande d'analyse (forces, faiblesses, prochaines étapes) avec les données du snapshot", async () => {
    const r = await ask(`${makeBlock(SAMPLE_LINES)}\nAnalyse ma ruche : mes forces, mes faiblesses et mes prochaines étapes ?`);
    expect(r.intent).toBe("calculate");
    expect(r.toolCalls[0].tool).toBe("calculate_hive");
    expect(r.answer).toContain("Analyse de la ruche");
    expect(r.answer).toContain("instantané du joueur — snapshot collé");
    expect(r.answer).toContain("Points forts");
    expect(r.answer).toContain("Points faibles");
    expect(r.answer).toContain("Prochaines étapes");
    // Confrontation aux stats en jeu de la System Page (elles font foi).
    expect(r.answer).toContain("Stats en jeu (System Page, font foi) vs calcul ruche + stuff");
    // 2 647 500 × 32,07 = 84 905 325 (séparateur de milliers fr-FR : espace insécable étroite).
    expect(r.answer).toMatch(/84[\s\u202f\u00a0]*905[\s\u202f\u00a0]*325/);
    expect(r.answer).toContain("Convert Rate 5634%");
    expect(r.answer).toContain("font foi");
    // Manques de données réels signalés, pas inventés.
    expect(r.answer).toContain("menu Système");
    expect(r.answer).toContain("mutation(s)");
    expect(r.answer).toContain("beequip(s)");
    expect(r.answer).toContain("Pepper Patch");
  });

  it("gère les amulettes : non lues par le script, déclarées manuellement dans le profil", async () => {
    const block = makeBlock(SAMPLE_LINES);
    // Sans amulettes déclarées : l'agent explique que le snapshot ne les contient pas et demande de les saisir.
    const r1 = await ask(`${block}\net de mes amulettes`);
    expect(r1.intent).toBe("knowledge");
    expect(r1.answer).toContain("non incluses dans le snapshot");
    expect(r1.answer).toContain("Amulettes");
    expect(r1.answer).not.toContain("Tes amulettes (déclarées");
    // Avec amulettes déclarées : elles sont reprises telles quelles.
    const r2 = await ask(`${block}\net de mes amulettes`, {
      playerAmulets: "Moon Amulet : +6% Honey Per Pollen, +180 000 Capacity",
    });
    expect(r2.answer).toContain("Moon Amulet : +6% Honey Per Pollen, +180 000 Capacity");
    expect(r2.answer).toContain("System Page");
    // Prompt LLM : amulettes déclarées présentes, sinon règle explicite de ne pas les inventer.
    const parsed = parsePlayerSnapshot(block, ctx.seeds);
    const withAmulets = buildSystemPrompt(
      ctx.services,
      { message: "x", playerSnapshot: parsed, playerAmulets: "Moon Amulet : +6% HPP" },
      "fr",
    );
    expect(withAmulets).toContain("Amulettes DÉCLARÉES");
    expect(withAmulets).toContain("Moon Amulet : +6% HPP");
    const withoutAmulets = buildSystemPrompt(ctx.services, { message: "x", playerSnapshot: parsed }, "fr");
    expect(withoutAmulets).toContain("ne contient PAS les amulettes");
    expect(withoutAmulets).toContain("N'invente jamais");
  });

  it("une « vraie ruche meta rouge » déclenche l'optimiseur déterministe avec le niveau réel du snapshot", async () => {
    const r = await ask(`${makeBlock(SAMPLE_LINES)}\nDonne-moi une vraie ruche meta rouge avec tous les combos et toutes les stats`);
    expect(r.intent).toBe("optimize");
    expect(r.toolCalls[0].tool).toBe("optimize_hive");
    // Niveau moyen des cellules du snapshot (12) quand le joueur n'en précise pas.
    expect(r.answer).toContain("niveau 12");
    expect(r.answer).toContain("ruche Red");
    expect(r.answer).not.toContain("Aucune ruche du joueur");
  });

  it("le prompt LLM liste les abeilles valides et la procédure de recherche approfondie", () => {
    const prompt = buildSystemPrompt(ctx.services, { message: "x" }, "fr");
    expect(prompt).toContain("ABEILLES EXISTANTES");
    expect(prompt).toContain("tabby");
    expect(prompt).toContain("Recherche approfondie / ruche méta");
    expect(prompt).toContain("n'invente JAMAIS d'autre nom d'abeille");
    expect(prompt).toContain("Maximum ~8 appels d'outils");
  });

  it("le prompt système du mode LLM contient les données du snapshot", () => {
    const parsed = parsePlayerSnapshot(makeBlock(SAMPLE_LINES), ctx.seeds);
    const req: ChatRequest = {
      message: "Optimise ma ruche",
      context: { cells: parsed.cells, slots: parsed.slots ?? undefined, loadout: parsed.loadout },
      playerSnapshot: parsed,
    };
    const prompt = buildSystemPrompt(ctx.services, req, "fr");
    expect(prompt).toContain("SNAPSHOT JOUEUR COLLÉ");
    expect(prompt).toContain("Masterludii0");
    expect(prompt).toContain("White Pollen");
    expect(prompt).toContain("Mutations détectées sans valeur exploitable");
    expect(prompt).toContain("Beequips lus sur les abeilles");
    expect(prompt).toContain("Stats en jeu lues dans la System Page");
    expect(prompt).toContain("Conversion : Convert Rate 5634%");
    expect(prompt).toContain("ces données viennent du joueur");
  });
});
