import type { AppServices } from "../services.ts";
import type { LlmToolDef } from "./llm.ts";
import { retrieveKnowledge } from "../rag/retriever.ts";
import { formatEffect, parseGiftedBonus } from "../../shared/effects.ts";
import { HIVE_GRID_WIDTH } from "../../shared/combos.ts";
import { mutationHighAtLevel, round } from "../../shared/formulas.ts";
import { listNectars } from "../../shared/planner.ts";
import type {
  ChatRequest,
  ChatToolCall,
  HiveCell,
  HiveColor,
  HiveEntry,
  Loadout,
  MutationSelection,
  OptimizerObjective,
} from "../../shared/types.ts";

export function fmtNum(n: number, decimals = 2): string {
  return new Intl.NumberFormat("fr-FR", { maximumFractionDigits: decimals }).format(n);
}

function resolveMutation(services: AppServices, name: string | undefined, level: number, value?: number): MutationSelection | null {
  if (!name) return null;
  const q = name.toLowerCase();
  const type = services.data.mutations.find((m) => m.id === q || m.name.toLowerCase() === q || m.name.toLowerCase().includes(q));
  if (!type) return null;
  return { id: type.id, value: typeof value === "number" ? value : mutationHighAtLevel(type, level) };
}

interface RawEntry {
  bee?: string;
  beeId?: string;
  name?: string;
  gifted?: boolean;
  level?: number;
  mutation?: string | null;
  mutationValue?: number;
  /** Coordonnées de grille optionnelles (1..5 pour c, 1..10 pour r) pour préserver les Hive Combos. */
  c?: number;
  r?: number;
}

export function entriesToCells(
  services: AppServices,
  rawEntries: (RawEntry | string)[],
  defaults: { gifted?: boolean; level?: number } = {},
): { cells: (HiveCell & { beeId: string })[]; unknown: string[] } {
  const cells: (HiveCell & { beeId: string })[] = [];
  const unknown: string[] = [];
  rawEntries.forEach((raw, i) => {
    const entry: RawEntry = typeof raw === "string" ? { bee: raw } : raw ?? {};
    const name = entry.bee ?? entry.beeId ?? entry.name ?? "";
    const beeId = services.resolveBeeId(name);
    if (!beeId) {
      if (name) unknown.push(name);
      return;
    }
    const level = Math.max(1, Math.min(25, Math.round(entry.level ?? defaults.level ?? 10)));
    const mutation = resolveMutation(services, entry.mutation ?? undefined, level, entry.mutationValue);
    const hasCoords =
      typeof entry.c === "number" && Number.isFinite(entry.c) && typeof entry.r === "number" && Number.isFinite(entry.r);
    cells.push({
      c: hasCoords ? Math.max(1, Math.min(HIVE_GRID_WIDTH, Math.round(entry.c as number))) : (i % HIVE_GRID_WIDTH) + 1,
      r: hasCoords ? Math.max(1, Math.min(10, Math.round(entry.r as number))) : Math.floor(i / HIVE_GRID_WIDTH) + 1,
      beeId,
      gifted: entry.gifted ?? defaults.gifted ?? true,
      level,
      mutation,
    });
  });
  return { cells, unknown };
}

function resolveLoadout(services: AppServices, raw: Record<string, unknown> | undefined, base?: Loadout): Loadout {
  const out: Loadout = { ...(base ?? {}) };
  if (!raw) return out;
  const map: [keyof Loadout, string][] = [
    ["tool", "tool"], ["bag", "bag"], ["mask", "mask"], ["leftGuard", "leftGuard"], ["rightGuard", "rightGuard"],
    ["belt", "belt"], ["boots", "boots"],
  ];
  for (const [slot, key] of map) {
    const val = raw[key] ?? raw[slot];
    if (typeof val === "string") {
      if (!val || val.toLowerCase() === "none" || val.toLowerCase() === "null") out[slot] = null;
      else out[slot] = services.resolveEquipmentId(val) ?? base?.[slot] ?? null;
    }
  }
  return out;
}

export const AGENT_TOOLS: LlmToolDef[] = [
  {
    type: "function",
    function: {
      name: "search_knowledge",
      description: "Recherche hybride (BM25 + lexical) dans la base de connaissances Bee Swarm Simulator. À utiliser pour toute question de mécanique, formule, statut ou méta.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "Requête en français ou en anglais" },
          limit: { type: "integer", description: "Nombre de résultats (1-8)", default: 4 },
        },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "lookup_entity",
      description: "Fiche exacte d'une abeille, d'un équipement, d'un combo, d'un champ, d'un mob, d'une amulette ou des nectars.",
      parameters: {
        type: "object",
        properties: {
          type: { type: "string", enum: ["bee", "equipment", "combo", "field", "mob", "amulet", "nectar"] },
          name: { type: "string", description: "Nom (approximatif) de l'entité" },
        },
        required: ["type", "name"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "calculate_hive",
      description: "Calcule les statistiques déterministes d'une ruche : capacité, pollen, conversion, attaque, abeilles, combos actifs. Utiliser les stats exactes renvoyées, ne jamais les inventer.",
      parameters: {
        type: "object",
        properties: {
          bees: {
            type: "array",
            description: "Liste d'abeilles de la ruche, dans l'ordre de la grille (5 colonnes)",
            items: {
              type: "object",
              properties: {
                bee: { type: "string" },
                gifted: { type: "boolean", default: false },
                level: { type: "integer", default: 10 },
                mutation: { type: "string", description: "id de mutation : gather-percent, gather-flat, convert-percent, convert-flat, attack-percent, attack-flat, energy, instant, movespeed, critical, ability" },
                mutationValue: { type: "number" },
                c: { type: "integer", description: "Colonne 1-5 (optionnel : préserve les positions exactes pour les Hive Combos)" },
                r: { type: "integer", description: "Rangée 1-10 (optionnel)" },
              },
              required: ["bee"],
            },
          },
          fieldId: { type: "string", description: "Champ (ex. pine-tree-forest, pepper-patch, coconut)" },
          fieldBoostStacks: { type: "integer", default: 0 },
          loadout: { type: "object", description: "Stuff : tool, bag, mask, leftGuard, rightGuard, belt, boots (noms ou ids)" },
        },
        required: ["bees"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "optimize_hive",
      description:
      "Propose une ruche améliorée par recherche locale multi-départ (montée gloutonne, échanges de positions 2-opt, amorces par Hive Combos compatibles ; estimation heuristique, pas un optimum global). Pour une ruche méta réaliste : passe currentHive (ids de la ruche du joueur), level réel, slots 50, maxPerType 4 à 6 (sinon le modèle empile un seul type d'abeille) et allowEvents=false si le joueur n'a pas les abeilles event. Les abeilles Event (Festive, Tabby, Gummy, Bear…) sont automatiquement limitées à 1 exemplaire par type.",
      parameters: {
        type: "object",
        properties: {
          color: { type: "string", enum: ["Blue", "Red", "White", "Mixed"], default: "Mixed" },
          objective: { type: "string", enum: ["honey", "pollen", "capacity", "attack", "balanced"], default: "honey" },
          slots: { type: "integer", description: "Nombre d'emplacements (1-50)" },
          level: { type: "integer", default: 15 },
          giftedAll: { type: "boolean", default: true },
          currentHive: { type: "array", items: { type: "string" }, description: "Abeilles actuelles (noms ou ids)" },
          maxPerType: { type: "integer", description: "Nombre maximal d'exemplaires par type (0 = illimité)" },
          allowEvents: { type: "boolean", default: true },
        },
        required: [],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "plan_leveling",
      description: "Calcule le bond, le nombre de Treats et le miel nécessaires pour monter une abeille d'un niveau à un autre.",
      parameters: {
        type: "object",
        properties: {
          bee: { type: "string" },
          fromLevel: { type: "integer" },
          toLevel: { type: "integer" },
          currentBond: { type: "number", description: "Bond déjà accumulé vers le niveau suivant" },
          treatPrice: { type: "number", description: "Prix d'un Treat en miel" },
          bondFromTreatsPct: { type: "number" },
          useGiftedPuppy: { type: "boolean" },
        },
        required: ["fromLevel", "toLevel"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "plan_resources",
      description: "Calcule les ingrédients et le miel nécessaires pour fabriquer un équipement ou une recette, avec expansion récursive des recettes et déficit par rapport à l'inventaire.",
      parameters: {
        type: "object",
        properties: {
          target: { type: "string", description: "Nom de l'équipement ou de la recette" },
          owned: { type: "object", description: "Inventaire possédé : { 'Nom': quantité }" },
          honey: { type: "number" },
        },
        required: ["target"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "find_quests",
      description: "Recherche des quêtes par PNJ, champ, texte ou palier.",
      parameters: {
        type: "object",
        properties: {
          npc: { type: "string" },
          stage: { type: "integer" },
          search: { type: "string" },
          field: { type: "string" },
          limit: { type: "integer", default: 30 },
        },
        required: [],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "plan_combat",
      description: "Estime les dégâts par vague et le nombre de vagues nécessaires contre un mob, avec la ruche fournie ou celle du contexte.",
      parameters: {
        type: "object",
        properties: {
          mob: { type: "string" },
          bees: {
            type: "array",
            items: {
              type: "object",
              properties: { bee: { type: "string" }, gifted: { type: "boolean" }, level: { type: "integer" } },
              required: ["bee"],
            },
          },
          targetHealth: { type: "number" },
          fieldId: { type: "string" },
          mobLevel: { type: "integer", minimum: 1, maximum: 100, description: "Niveau du mob pour la précision (défaut : niveau le plus haut de sa fiche)" },
        },
        required: ["mob"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "calculate_nectar",
      description: "Calcule la puissance des buffs d'un nectar selon le temps restant (heures) et le planter utilisé.",
      parameters: {
        type: "object",
        properties: {
          nectar: { type: "string", enum: ["Comforting", "Motivating", "Satisfying", "Refreshing", "Invigorating"] },
          hours: { type: "number" },
          planter: { type: "string" },
        },
        required: ["nectar", "hours"],
      },
    },
  },
];

function toolResultError(tool: string, input: Record<string, unknown>, message: string): ChatToolCall {
  return { tool, input, summary: `Erreur : ${message}`, data: { error: message } };
}

/** Exécute un outil de l'agent (commun au mode LLM et au mode déterministe). */
export function executeTool(
  name: string,
  rawArgs: unknown,
  services: AppServices,
  req: ChatRequest,
): ChatToolCall {
  const args: Record<string, unknown> =
    typeof rawArgs === "string"
      ? (() => {
          try {
            return JSON.parse(rawArgs) as Record<string, unknown>;
          } catch {
            return {};
          }
        })()
      : ((rawArgs ?? {}) as Record<string, unknown>);

  try {
    switch (name) {
      case "search_knowledge": {
        const query = String(args.query ?? "");
        const limit = Math.max(1, Math.min(8, Number(args.limit ?? 4) || 4));
        const results = retrieveKnowledge(services.db, query, limit);
        return {
          tool: name,
          input: { query, limit },
          summary: `${results.length} entrée(s) trouvée(s) pour « ${query} » : ${results.map((r) => r.entry.name).join(", ") || "aucune"}.`,
          data: results.map((r) => ({
            id: r.entry.id,
            name: r.entry.name,
            category: r.entry.category,
            status: r.entry.status,
            confidence: r.entry.confidence,
            summary: r.entry.summary,
            score: r.score,
            sources: r.entry.sources,
            verifiedAt: r.entry.verifiedAt,
          })),
        };
      }
      case "lookup_entity": {
        const type = String(args.type ?? "").toLowerCase();
        const q = String(args.name ?? "").trim().toLowerCase();
        if (type === "bee") {
          const id = services.resolveBeeId(q);
          const bee = services.seeds.bees.find((b) => b.id === id);
          if (!bee) return toolResultError(name, args, `abeille introuvable : ${args.name}`);
          const gift = parseGiftedBonus(bee.giftedHiveBonus).map((e) => formatEffect(e)).join(", ");
          return {
            tool: name,
            input: { type, name: q },
            summary: `${bee.name} (${bee.rarity}, ${bee.color}) : gather ${bee.gatherAmount}/${bee.gatherSeconds}s, conversion ${bee.convertAmount}/${bee.convertSeconds}s, énergie ${bee.energy}, vitesse ${bee.speed}, attaque ${bee.attack}, Gifted : ${gift}.`,
            data: {
              id: bee.id, name: bee.name, rarity: bee.rarity, color: bee.color, event: bee.event,
              energy: bee.energy, speed: bee.speed, attack: bee.attack,
              gatherAmount: bee.gatherAmount, gatherSeconds: bee.gatherSeconds,
              convertAmount: bee.convertAmount, convertSeconds: bee.convertSeconds,
              giftedHiveBonus: bee.giftedHiveBonus, abilities: bee.abilities,
              favoriteTreat: bee.favoriteTreat, likes: bee.likes, dislikes: bee.dislikes,
              obtain: bee.obtain, source: bee.source, wikiUpdated: bee.wikiUpdated,
            },
          };
        }
        if (type === "equipment") {
          const id = services.resolveEquipmentId(q);
          const item = services.seeds.equipment.find((e) => e.id === id);
          if (!item) return toolResultError(name, args, `équipement introuvable : ${args.name}`);
          const effects = item.effects.filter((e) => e.mode !== "text").map((e) => formatEffect(e));
          return {
            tool: name,
            input: { type, name: q },
            summary: `${item.name} (${item.category}) : ${[...effects, ...item.stats.filter((s) => s.startsWith("+") || s.startsWith("x") || /pollen|Passive/i.test(s))].slice(0, 8).join(", ") || item.stats.slice(0, 3).join(", ")}. Coût : ${item.costRaw.join(", ")}.`,
            data: item,
          };
        }
        if (type === "combo") {
          const combo = services.seeds.combos.find((c) => c.id === q || c.name.toLowerCase() === q || c.name.toLowerCase().includes(q));
          if (!combo) return toolResultError(name, args, `combo introuvable : ${args.name}`);
          return {
            tool: name,
            input: { type, name: q },
            summary: `${combo.name} (${combo.group}, ${combo.size} abeilles${combo.mutation ? `, mutation ${combo.mutation}` : ""}${combo.needsGifted ? ", Gifted requis" : ""}) : ${combo.effects.join(" ; ")}. Récompense : ${combo.reward ? `${combo.reward.amount} ${combo.reward.item}` : "aucune"}.`,
            data: combo,
          };
        }
        if (type === "field") {
          const id = services.resolveFieldId(q);
          const field = services.seeds.fields.find((f) => f.id === id);
          if (!field) return toolResultError(name, args, `champ introuvable : ${args.name}`);
          return {
            tool: name,
            input: { type, name: q },
            summary: `${field.name} : blanc ${Math.round(field.colorShares.white * 100)} %, rouge ${Math.round(field.colorShares.red * 100)} %, bleu ${Math.round(field.colorShares.blue * 100)} % ; ${field.beesRequired} abeilles requises ; orienté ${field.hiveFit ?? "spécial"}.`,
            data: field,
          };
        }
        if (type === "mob") {
          const mob = services.seeds.mobs.find((m) => m.name.toLowerCase().includes(q));
          if (!mob) return toolResultError(name, args, `mob introuvable : ${args.name}`);
          return {
            tool: name,
            input: { type, name: q },
            summary: `${mob.name} (${mob.type}) : PV ${mob.health}, niveau ${mob.level}, respawn ${mob.respawn}, avec Gifted Vicious ${mob.giftedVicious}.`,
            data: mob,
          };
        }
        if (type === "amulet") {
          const amulet = services.seeds.amulets.find((a) => a.id === q || a.shortName.toLowerCase() === q || a.name.toLowerCase().includes(q));
          if (!amulet) return toolResultError(name, args, `amulette introuvable : ${args.name}`);
          return {
            tool: name,
            input: { type, name: q },
            summary: `${amulet.name} : ${amulet.description} Obtention : ${amulet.obtain}`,
            data: amulet,
          };
        }
        if (type === "nectar") {
          const nectars = listNectars();
          const found = nectars.find((n) => n.id === q) ?? null;
          return {
            tool: name,
            input: { type, name: q },
            summary: found
              ? `${found.id} : champs ${found.fields.join(", ")} ; buffs ${found.buffs.map((b) => b.label).join(", ")}.`
              : `Nectars disponibles : ${nectars.map((n) => n.id).join(", ")}.`,
            data: found ?? nectars,
          };
        }
        return toolResultError(name, args, `type inconnu : ${type}`);
      }
      case "calculate_hive": {
        const rawEntries = Array.isArray(args.bees) ? (args.bees as (RawEntry | string)[]) : [];
        const rawLoadout = args.loadout && typeof args.loadout === "object" ? (args.loadout as Record<string, unknown>) : undefined;
        const { cells, unknown } = entriesToCells(services, rawEntries, { gifted: false, level: 10 });
        const loadout = resolveLoadout(services, rawLoadout, req.context?.loadout);
        const fieldId = args.fieldId ? services.resolveFieldId(String(args.fieldId)) : req.context?.fieldId ?? null;
        const fieldBoostStacks = Number(args.fieldBoostStacks ?? 0) || 0;
        const res = services.calculate({ cells, slots: Math.max(25, cells.length), loadout, fieldId, fieldBoostStacks });
        const s = res.stats;
        const parts = [
          `${s.beeCount} abeille(s)`,
          `capacité ${fmtNum(s.capacity.total, 0)}${res.fieldCapacity ? ` (${fmtNum(res.fieldCapacity.effectiveCapacity, 0)} dans ${res.field?.name ?? fieldId})` : ""}`,
          `facteur pollen global ×${round(s.pollen.globalFactor, 3)}`,
          `Convert Rate ×${round(s.conversion.convertRateFactor, 3)}`,
          `attaque ×${round(s.combat.attackMultiplier, 3)} / +${fmtNum(s.combat.beeAttackFlat)} plat`,
          `${s.activeCombos.length} combo(s) actif(s)`,
        ];
        return {
          tool: name,
          input: { ...args, bees: rawEntries.length, fieldId, fieldBoostStacks, unknown },
          summary: parts.join(", ") + (unknown.length ? `. Abeilles ignorées : ${unknown.join(", ")}.` : "."),
          data: {
            stats: s,
            field: res.field,
            fieldCapacity: res.fieldCapacity,
            fieldPollenFactor: res.fieldPollenFactor,
            fieldBoost: res.fieldBoost,
            bees: res.bees,
            warnings: res.warnings,
            assumptions: res.assumptions,
            unknown,
          },
        };
      }
      case "optimize_hive": {
        const color = (["Blue", "Red", "White", "Mixed"].includes(String(args.color)) ? String(args.color) : "Mixed") as HiveColor;
        const objective = (["honey", "pollen", "capacity", "attack", "balanced"].includes(String(args.objective)) ? String(args.objective) : "honey") as OptimizerObjective;
        const currentRaw = Array.isArray(args.currentHive) ? (args.currentHive as string[]) : [];
        const currentHive = currentRaw.map((n) => services.resolveBeeId(String(n))).filter((x): x is string => !!x);
        const candidatesRaw = Array.isArray(args.candidates) ? (args.candidates as string[]) : undefined;
        const candidates = candidatesRaw?.map((n) => services.resolveBeeId(String(n))).filter((x): x is string => !!x);
        const res = services.optimize({
          color,
          objective,
          slots: args.slots !== undefined ? Number(args.slots) : undefined,
          level: args.level !== undefined ? Number(args.level) : 15,
          giftedAll: args.giftedAll !== undefined ? Boolean(args.giftedAll) : true,
          currentHive: currentHive.length ? currentHive : undefined,
          candidates,
          maxPerType: args.maxPerType !== undefined ? Number(args.maxPerType) : undefined,
          allowEvents: args.allowEvents !== undefined ? Boolean(args.allowEvents) : true,
          ...(req.context?.loadout !== undefined ? { loadout: req.context.loadout } : {}),
        });
        const summary = `Score heuristique ${res.scoreBefore} → ${res.scoreAfter} ; ${res.changes.length} changement(s) ; combos actifs : ${res.evaluation.activeCombos.join(", ") || "aucun"}.`;
        return {
          tool: name,
          input: { color, objective, slots: args.slots, level: args.level, currentHive: currentHive.length },
          summary,
          data: {
            color: res.color, objective: res.objective, scoreBefore: res.scoreBefore, scoreAfter: res.scoreAfter,
            hiveAfter: res.hiveAfter, changes: res.changes, countsAfter: res.countsAfter,
            evaluation: { score: res.evaluation.score, components: res.evaluation.components, capacity: res.evaluation.capacity, activeCombos: res.evaluation.activeCombos },
            iterations: res.iterations, evaluated: res.evaluated, meta: res.meta,
          },
        };
      }
      case "plan_leveling": {
        const beeId = args.bee ? services.resolveBeeId(String(args.bee)) ?? undefined : undefined;
        const res = services.planLeveling({
          beeId,
          fromLevel: Number(args.fromLevel ?? 1),
          toLevel: Number(args.toLevel ?? 25),
          currentBond: args.currentBond !== undefined ? Number(args.currentBond) : 0,
          treatPrice: args.treatPrice !== undefined ? Number(args.treatPrice) : 1000,
          bondFromTreatsPct: args.bondFromTreatsPct !== undefined ? Number(args.bondFromTreatsPct) : 0,
          useGiftedPuppy: Boolean(args.useGiftedPuppy),
        });
        const summary = `Niveau ${res.fromLevel} → ${res.toLevel}${res.beeName ? ` (${res.beeName})` : ""} : ${fmtNum(res.bondNeeded, 0)} bond, ${fmtNum(res.treats, 0)} Treats, ${fmtNum(res.honeys, 0)} miel (à ${fmtNum(res.treatPrice, 0)} miel/Treat, +${round(res.bondFromTreatsPct, 1)} % Bond From Treats).`;
        return { tool: name, input: args, summary, data: res };
      }
      case "plan_resources": {
        let target = String(args.target ?? "").trim();
        const eqId = services.resolveEquipmentId(target);
        if (eqId) target = services.seeds.equipment.find((e) => e.id === eqId)!.name;
        const res = services.planResources({
          target,
          owned: args.owned && typeof args.owned === "object" ? (args.owned as Record<string, number>) : undefined,
          honey: args.honey !== undefined ? Number(args.honey) : undefined,
          craftDepth: args.craftDepth !== undefined ? Number(args.craftDepth) : undefined,
        });
        const missing = Object.entries(res.missingRaw).map(([k, v]) => `${fmtNum(v, 0)} ${k}`).join(", ");
        const summary = `${res.target} : miel ${fmtNum(res.honeyNeeded, 0)}${res.honeyMissing > 0 ? ` (manque ${fmtNum(res.honeyMissing, 0)})` : ""} ; ${Object.keys(res.raw).length} ingrédient(s) brut(s)${missing ? ` ; manque : ${missing}` : " ; tout est couvert"}.`;
        return { tool: name, input: args, summary, data: res };
      }
      case "find_quests": {
        const res = services.planQuests({
          npc: args.npc !== undefined ? String(args.npc) : undefined,
          stage: args.stage !== undefined ? Number(args.stage) : undefined,
          search: args.search !== undefined ? String(args.search) : undefined,
          field: args.field !== undefined ? String(args.field) : undefined,
          limit: args.limit !== undefined ? Number(args.limit) : 30,
        });
        return {
          tool: name,
          input: args,
          summary: `${res.totalMatched} quête(s) correspondante(s)${res.npcName ? ` pour ${res.npcName}` : ""}.`,
          data: res,
        };
      }
      case "plan_combat": {
        let cells: HiveEntry[];
        let unknown: string[] = [];
        if (Array.isArray(args.bees) && args.bees.length > 0) {
          const mapped = entriesToCells(services, args.bees as (RawEntry | string)[], { gifted: false, level: 10 });
          cells = mapped.cells;
          unknown = mapped.unknown;
        } else {
          cells = req.context?.cells ?? [];
        }
        const fieldId = args.fieldId ? services.resolveFieldId(String(args.fieldId)) : req.context?.fieldId ?? null;
        const res = services.planCombat({
          mob: String(args.mob ?? ""),
          cells,
          slots: req.context?.slots,
          loadout: req.context?.loadout,
          targetHealth: args.targetHealth !== undefined ? Number(args.targetHealth) : undefined,
          fieldId,
          mobLevel: args.mobLevel !== undefined && Number.isFinite(Number(args.mobLevel)) ? Number(args.mobLevel) : undefined,
        });
        const summary = `${res.mob.name} (${fmtNum(res.targetHealth, 0)} PV) : ${fmtNum(res.expectedWaveDamage)} dégâts attendus par vague, ${res.expectedAttacksNeeded} vague(s) estimée(s), respawn ${res.respawnEstimate}${res.giftedVicious ? " (Gifted Vicious)" : ""}.`;
        return { tool: name, input: { ...args, fieldId, unknown }, summary, data: res };
      }
      case "calculate_nectar": {
        const res = services.nectar(String(args.nectar ?? ""), Number(args.hours ?? 0), args.planter ? String(args.planter) : null);
        const summary = `${res.nectar} ${res.hours} h : ${res.buffs.map((b) => `${b.label} ${b.formatted}`).join(", ")} ; HPP ×${round(res.honeyPerPollenPct / 100, 3)}.`;
        return { tool: name, input: args, summary, data: res };
      }
      default:
        return toolResultError(name, args, `outil inconnu : ${name}`);
    }
  } catch (err) {
    return toolResultError(name, args, err instanceof Error ? err.message : String(err));
  }
}
