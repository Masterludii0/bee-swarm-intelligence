import { Router, type Request, type Response } from "express";
import { z, type ZodType } from "zod";
import type { AppServices } from "../services.ts";
import type { AppConfig } from "../config.ts";
import { getConfig } from "../config.ts";
import { handleChat } from "../agent/agent.ts";
import { isLlmConfigured } from "../agent/llm.ts";
import { extractSnapshotBlock, formatPlayerSnapshotSummary, parsePlayerSnapshot } from "../agent/player-snapshot.ts";
import { retrieveKnowledge } from "../rag/retriever.ts";
import { listNectars, parseHealthValues } from "../../shared/planner.ts";
import { HIVE_PRESETS, REFERENCE_FIELDS } from "../../shared/presets.ts";
import { DEFAULT_LOADOUT, LOADOUT_SLOTS, computeBeeStats, computeFieldCapacity, computeHiveStats } from "../../shared/stats.ts";
import { HIVE_GRID_WIDTH, resizeHiveCells } from "../../shared/combos.ts";
import { mutationHighAtLevel } from "../../shared/formulas.ts";
import type {
  Bee,
  ComparisonConfig,
  Effect,
  EffectMode,
  HiveCell,
  HiveEntry,
  KnowledgeStatus,
  Loadout,
} from "../../shared/types.ts";

const mutationSchema = z.object({ id: z.string(), value: z.number() }).nullable().optional();

const entrySchema = z.object({
  beeId: z.string().nullable(),
  gifted: z.boolean().optional(),
  level: z.number().optional(),
  mutation: mutationSchema,
  c: z.number().optional(),
  r: z.number().optional(),
});

const cellSchema = z.object({
  c: z.number(),
  r: z.number(),
  beeId: z.string().nullable(),
  gifted: z.boolean().optional(),
  level: z.number().optional(),
  mutation: mutationSchema,
});

const loadoutSchema = z
  .object({
    tool: z.string().nullable().optional(),
    bag: z.string().nullable().optional(),
    mask: z.string().nullable().optional(),
    leftGuard: z.string().nullable().optional(),
    rightGuard: z.string().nullable().optional(),
    belt: z.string().nullable().optional(),
    boots: z.string().nullable().optional(),
  })
  .optional();

interface AnyCell {
  beeId?: string | null;
  gifted?: boolean;
  level?: number;
  mutation?: { id: string; value: number } | null;
  c?: number;
  r?: number;
}

function stripEmptyCells(cells: AnyCell[] | undefined): HiveEntry[] {
  const out: HiveEntry[] = [];
  for (const c of cells ?? []) {
    if (!c.beeId) continue;
    out.push({
      beeId: c.beeId,
      gifted: c.gifted,
      level: c.level,
      mutation: c.mutation ?? null,
      c: c.c,
      r: c.r,
    });
  }
  return out;
}

function parse<T>(schema: ZodType<T>, req: Request, res: Response): T | null {
  const result = schema.safeParse(req.body ?? {});
  if (!result.success) {
    const issues = result.error.issues.map((i) => `${i.path.join(".") || "(racine)"} : ${i.message}`);
    res.status(400).json({ error: "Données invalides.", issues });
    return null;
  }
  return result.data;
}

const calculateSchema = z.object({
  cells: z.array(entrySchema).optional().default([]),
  slots: z.number().int().min(1).max(50).optional(),
  loadout: loadoutSchema,
  fieldId: z.string().nullable().optional(),
  fieldBoostStacks: z.number().min(0).max(10).optional(),
  applyColorBonus: z.boolean().optional(),
  beeIndex: z.number().int().nullable().optional(),
  extraEffects: z
    .array(z.object({ stat: z.string(), mode: z.enum(["flat", "pct", "mul"]), value: z.number(), label: z.string().optional() }))
    .optional(),
});

const optimizeSchema = z.object({
  color: z.enum(["Blue", "Red", "White", "Mixed"]).optional().default("Mixed"),
  objective: z.enum(["honey", "pollen", "capacity", "attack", "balanced"]).optional().default("honey"),
  slots: z.number().int().min(1).max(50).optional(),
  level: z.number().int().min(1).max(25).optional(),
  giftedAll: z.boolean().optional(),
  currentHive: z.array(z.string()).optional(),
  candidates: z.array(z.string()).optional(),
  maxPerType: z.number().int().min(0).max(50).optional(),
  allowEvents: z.boolean().optional(),
  loadout: loadoutSchema,
});

const levelingSchema = z.object({
  beeId: z.string().optional(),
  fromLevel: z.number().int().min(1).max(25).optional().default(1),
  toLevel: z.number().int().min(1).max(25).optional().default(25),
  currentBond: z.number().min(0).optional(),
  treatPrice: z.number().min(0).optional(),
  bondFromTreatsPct: z.number().min(-100).max(1000).optional(),
  useGiftedPuppy: z.boolean().optional(),
});

const resourcesSchema = z.object({
  target: z.string().min(1),
  owned: z.record(z.string(), z.number().min(0)).optional(),
  honey: z.number().min(0).optional(),
  craftDepth: z.number().int().min(0).max(12).optional(),
});

const questsSchema = z.object({
  npc: z.string().optional(),
  stage: z.number().int().optional(),
  search: z.string().optional(),
  field: z.string().optional(),
  limit: z.number().int().min(1).max(500).optional(),
});

const combatSchema = z.object({
  mob: z.string().min(1),
  cells: z.array(entrySchema).optional().default([]),
  slots: z.number().int().min(1).max(50).optional(),
  loadout: loadoutSchema,
  targetHealth: z.number().min(0).optional(),
  fieldId: z.string().nullable().optional(),
  mobLevel: z.number().int().min(1).max(100).optional(),
});

const nectarSchema = z.object({
  nectar: z.string().min(1),
  hours: z.number().min(0).max(48),
  planter: z.string().nullable().optional(),
});

const compareSchema = z.object({
  configs: z
    .array(
      z.object({
        name: z.string().min(1),
        cells: z.array(cellSchema).optional().default([]),
        slots: z.number().int().min(1).max(50).optional(),
        loadout: loadoutSchema,
        fieldId: z.string().nullable().optional(),
      }),
    )
    .min(2)
    .max(8),
  loadout: loadoutSchema,
});

export const chatSchema = z.object({
  // Un bloc BSS PLAYER SNAPSHOT v1 (ruche 50 abeilles + stats brutes + objets + buffs) dépasse
  // facilement 4 000 caractères : on laisse la place au bloc collé et à la question.
  message: z.string().min(1).max(60000),
  /** Amulettes déclarées par le joueur (saisie manuelle dans son profil). */
  playerAmulets: z.string().max(4000).optional(),
  history: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string() }))
    .optional()
    .default([]),
  context: z
    .object({
      cells: z.array(entrySchema).optional(),
      slots: z.number().int().min(1).max(50).optional(),
      loadout: loadoutSchema,
      fieldId: z.string().nullable().optional(),
    })
    .optional(),
});

function filterList<T>(items: T[], q: string | undefined, haystack: (item: T) => string): T[] {
  if (!q || !q.trim()) return items;
  const terms = q
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .split(/\s+/)
    .filter(Boolean);
  return items.filter((item) => {
    const text = haystack(item)
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
    return terms.every((t) => text.includes(t));
  });
}

export function createApiRouter(services: AppServices, config: AppConfig = getConfig()): Router {
  const router = Router();
  const { seeds, data, db } = services;

  // -------------------------------------------------------------------------
  // Santé & vue d'ensemble
  // -------------------------------------------------------------------------
  const llmConfigured = isLlmConfigured(config.llm);

  router.get("/health", (_req, res) => {
    res.json({
      ok: true,
      llmConfigured,
      llmModel: llmConfigured ? config.llm.model : null,
      mode: llmConfigured ? "llm+deterministic" : "deterministic",
      counts: services.overview().counts,
    });
  });

  router.get("/overview", (_req, res) => {
    res.json({
      ...services.overview(),
      presets: HIVE_PRESETS,
      referenceFields: REFERENCE_FIELDS,
      defaultLoadout: DEFAULT_LOADOUT,
      loadoutSlots: LOADOUT_SLOTS,
      grid: { width: HIVE_GRID_WIDTH },
      mutations: seeds.mutations.map((m) => ({
        id: m.id,
        name: m.name,
        min: m.min,
        maxByLevel: m.maxByLevel,
        highAt25: mutationHighAtLevel(m, 25),
        effect: m.effect,
        percent: m.percent,
      })),
      nectars: listNectars(),
      llm: { configured: llmConfigured, model: llmConfigured ? config.llm.model : null },
    });
  });

  // -------------------------------------------------------------------------
  // Base de connaissances & sources
  // -------------------------------------------------------------------------
  router.get("/knowledge", (req, res) => {
    const q = typeof req.query.q === "string" ? req.query.q : "";
    const category = typeof req.query.category === "string" ? req.query.category : "";
    const status = typeof req.query.status === "string" ? req.query.status : "";
    const limit = Math.min(250, Math.max(1, Number(req.query.limit) || 250));
    if (q.trim()) {
      const results = retrieveKnowledge(db, q, limit);
      let entries = results.map((r) => ({ ...r.entry, score: r.score, matchedTerms: r.matchedTerms }));
      if (category) entries = entries.filter((e) => e.category === category);
      if (status) entries = entries.filter((e) => e.status === status);
      res.json({ total: entries.length, entries, query: q, mode: "hybrid-bm25-lexical" });
      return;
    }
    let entries = [...seeds.knowledge];
    if (category) entries = entries.filter((e) => e.category === category);
    if (status) entries = entries.filter((e) => e.status === status);
    entries.sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
    const categories = [...new Set(seeds.knowledge.map((e) => e.category))].sort();
    const statuses: KnowledgeStatus[] = ["confirmé", "expérimental", "dataminé", "théorique", "obsolète"];
    res.json({ total: entries.length, entries: entries.slice(0, limit), categories, statuses, query: "", mode: "list" });
  });

  router.get("/knowledge/:id", (req, res) => {
    const entry = seeds.knowledge.find((k) => k.id === req.params.id);
    if (!entry) {
      res.status(404).json({ error: `Entrée de connaissance introuvable : ${req.params.id}` });
      return;
    }
    res.json(entry);
  });

  router.get("/sources", (req, res) => {
    const q = typeof req.query.q === "string" ? req.query.q : undefined;
    const type = typeof req.query.type === "string" ? req.query.type : undefined;
    let sources = seeds.sources;
    if (type) sources = sources.filter((s) => s.type === type);
    sources = filterList(sources, q, (s) => `${s.title} ${s.publisher} ${s.url} ${s.type} ${s.note ?? ""}`);
    const types = [...new Set(seeds.sources.map((s) => s.type))];
    res.json({ total: sources.length, types, sources });
  });

  // -------------------------------------------------------------------------
  // Entités de jeu
  // -------------------------------------------------------------------------
  router.get("/bees", (req, res) => {
    const q = typeof req.query.q === "string" ? req.query.q : undefined;
    const color = typeof req.query.color === "string" ? req.query.color : "";
    const rarity = typeof req.query.rarity === "string" ? req.query.rarity : "";
    let bees = seeds.bees;
    if (color) bees = bees.filter((b) => b.color === color);
    if (rarity) bees = bees.filter((b) => b.rarity === rarity);
    bees = filterList(bees, q, (b) => {
      const abilities = b.abilities.map((a) => `${a.name} ${a.description}`).join(" ");
      return `${b.name} ${b.id} ${b.rarity} ${b.color} ${b.giftedHiveBonus} ${abilities} ${b.obtain}`;
    });
    const byColor: Record<string, number> = {};
    const byRarity: Record<string, number> = {};
    for (const b of seeds.bees) {
      byColor[b.color] = (byColor[b.color] ?? 0) + 1;
      byRarity[b.rarity] = (byRarity[b.rarity] ?? 0) + 1;
    }
    res.json({ total: bees.length, counts: { color: byColor, rarity: byRarity }, mutations: seeds.mutations, bees });
  });

  router.get("/bees/:id", (req, res) => {
    const id = services.resolveBeeId(req.params.id) ?? req.params.id;
    const bee = seeds.bees.find((b) => b.id === id);
    if (!bee) {
      res.status(404).json({ error: `Abeille introuvable : ${req.params.id}` });
      return;
    }
    const level = Math.min(25, Math.max(1, Number(req.query.level) || 1));
    const gifted = req.query.gifted === "1" || req.query.gifted === "true";
    const hive = computeHiveStats([], DEFAULT_LOADOUT, data, {});
    const stats = computeBeeStats(bee, { level, gifted }, hive, data, {});
    res.json({ bee, stats });
  });

  router.get("/fields", (req, res) => {
    res.json({ total: seeds.fields.length, fields: seeds.fields, petals: seeds.petals });
  });

  router.get("/equipment", (req, res) => {
    const q = typeof req.query.q === "string" ? req.query.q : undefined;
    const kind = typeof req.query.kind === "string" ? req.query.kind : "";
    let equipment = seeds.equipment;
    if (kind) equipment = equipment.filter((e) => e.kind === kind);
    equipment = filterList(equipment, q, (e) => `${e.name} ${e.id} ${e.kind} ${e.category} ${e.stats.join(" ")} ${e.passives.map((p) => p.name).join(" ")}`);
    res.json({ total: equipment.length, equipment, hiveSlots: seeds.hiveSlots });
  });

  router.get("/equipment/:id", (req, res) => {
    const id = services.resolveEquipmentId(req.params.id) ?? req.params.id;
    const item = seeds.equipment.find((e) => e.id === id);
    if (!item) {
      res.status(404).json({ error: `Équipement introuvable : ${req.params.id}` });
      return;
    }
    res.json(item);
  });

  router.get("/amulets", (_req, res) => {
    res.json({ total: seeds.amulets.length, amulets: seeds.amulets, supremeStar: seeds.supremeStar });
  });

  router.get("/amulets/:id", (req, res) => {
    const id = req.params.id.toLowerCase();
    const amulet = seeds.amulets.find((a) => a.id === id || a.name.toLowerCase() === id);
    if (!amulet) {
      res.status(404).json({ error: `Amulette introuvable : ${req.params.id}` });
      return;
    }
    res.json(amulet);
  });

  router.get("/beequips", (_req, res) => {
    res.json({
      total: seeds.beequips.length,
      beequips: seeds.beequips,
      glossary: seeds.beequipGlossary,
      sources: seeds.beequipSources,
    });
  });

  router.get("/combos", (req, res) => {
    const q = typeof req.query.q === "string" ? req.query.q : undefined;
    const group = typeof req.query.group === "string" ? req.query.group : "";
    const size = typeof req.query.size === "string" ? Number(req.query.size) : NaN;
    const gifted = req.query.gifted === "1" || req.query.gifted === "true";
    const mutation = req.query.mutation === "1" || req.query.mutation === "true";
    let combos = seeds.combos;
    if (group) combos = combos.filter((c) => c.group === group);
    if (Number.isFinite(size)) combos = combos.filter((c) => c.size === size);
    if (gifted) combos = combos.filter((c) => c.needsGifted);
    if (mutation) combos = combos.filter((c) => !!c.mutation);
    combos = filterList(combos, q, (c) => `${c.name} ${c.group} ${c.effects.join(" ")} ${c.slots.map((s) => s.bee).join(" ")} ${c.mutation ?? ""} ${c.reward?.item ?? ""}`);
    const groups: Record<string, number> = {};
    for (const c of seeds.combos) groups[c.group] = (groups[c.group] ?? 0) + 1;
    res.json({ total: combos.length, groups, meta: seeds.combosMeta, combos });
  });

  router.get("/combos/:id", (req, res) => {
    const q = req.params.id.toLowerCase();
    const combo = seeds.combos.find((c) => c.id === q || c.name.toLowerCase() === q);
    if (!combo) {
      res.status(404).json({ error: `Combo introuvable : ${req.params.id}` });
      return;
    }
    res.json(combo);
  });

  router.get("/mobs", (req, res) => {
    const q = typeof req.query.q === "string" ? req.query.q : undefined;
    const type = typeof req.query.type === "string" ? req.query.type : "";
    let mobs = seeds.mobs;
    if (type) mobs = mobs.filter((m) => m.type === type);
    mobs = filterList(mobs, q, (m) => `${m.name} ${m.type} ${m.health} ${m.drops.join(" ")}`);
    res.json({
      total: mobs.length,
      note: seeds.mobsNote ?? null,
      mobs: mobs.map((m) => ({ ...m, healthOptions: parseHealthValues(m.health) })),
    });
  });

  router.get("/quests", (req, res) => {
    const npcId = typeof req.query.npc === "string" ? req.query.npc : undefined;
    const q = typeof req.query.q === "string" ? req.query.q : undefined;
    let npcs = seeds.npcs;
    if (npcId) npcs = npcs.filter((n) => n.id === npcId);
    npcs = filterList(npcs, q, (n) => `${n.name} ${n.groups.flatMap((g) => g.quests.map((qq) => `${qq.name} ${qq.tasks.join(" ")} ${qq.reward.join(" ")}`)).join(" ")}`);
    res.json({
      total: npcs.length,
      npcs: npcs.map((n) => ({
        id: n.id,
        name: n.name,
        questCount: n.questCount,
        groupCount: n.groups.length,
        stages: n.groups.map((g) => ({ title: g.title, stage: g.stage ?? null, count: g.quests.length })),
      })),
      quests: npcs,
    });
  });

  router.get("/items", (req, res) => {
    const q = typeof req.query.q === "string" ? req.query.q : undefined;
    const category = typeof req.query.category === "string" ? req.query.category : "";
    let items = seeds.items;
    if (category) items = items.filter((i) => i.category === category);
    items = filterList(items, q, (i) => `${i.name} ${i.category} ${i.text} ${i.where}`);
    const categories = [...new Set(seeds.items.map((i) => i.category))];
    res.json({ total: items.length, categories, items });
  });

  router.get("/recipes", (_req, res) => {
    res.json({
      recipes: seeds.recipes,
      equipmentCosts: seeds.equipmentCosts,
      reviewed: seeds.recipesReviewed ?? null,
    });
  });

  router.get("/leveling", (_req, res) => {
    res.json(seeds.leveling);
  });

  router.get("/presets", (_req, res) => {
    res.json({ presets: HIVE_PRESETS, referenceFields: REFERENCE_FIELDS });
  });

  // -------------------------------------------------------------------------
  // Calculs déterministes
  // -------------------------------------------------------------------------
  router.post("/calculate", (req, res) => {
    const body = parse(calculateSchema, req, res);
    if (!body) return;
    const result = services.calculate({
      cells: stripEmptyCells(body.cells),
      slots: body.slots,
      loadout: body.loadout as Loadout | undefined,
      fieldId: body.fieldId,
      fieldBoostStacks: body.fieldBoostStacks,
      applyColorBonus: body.applyColorBonus,
      beeIndex: body.beeIndex,
      extraEffects: body.extraEffects,
    });
    res.json(result);
  });

  router.post("/calculate/nectar", (req, res) => {
    const body = parse(nectarSchema, req, res);
    if (!body) return;
    try {
      res.json(services.nectar(body.nectar, body.hours, body.planter ?? null));
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  router.post("/optimize", (req, res) => {
    const body = parse(optimizeSchema, req, res);
    if (!body) return;
    const currentHive = body.currentHive?.map((n) => services.resolveBeeId(n) ?? n).filter((id) => seeds.bees.some((b) => b.id === id));
    const candidates = body.candidates
      ?.map((n) => services.resolveBeeId(n) ?? n)
      .filter((id) => seeds.bees.some((b) => b.id === id));
    const result = services.optimize({
      color: body.color,
      objective: body.objective,
      slots: body.slots,
      level: body.level,
      giftedAll: body.giftedAll,
      currentHive: currentHive && currentHive.length > 0 ? currentHive : undefined,
      candidates: candidates && candidates.length > 0 ? candidates : undefined,
      maxPerType: body.maxPerType,
      allowEvents: body.allowEvents,
      loadout: body.loadout as Loadout | undefined,
    });
    res.json(result);
  });

  router.post("/plan/leveling", (req, res) => {
    const body = parse(levelingSchema, req, res);
    if (!body) return;
    res.json(services.planLeveling(body));
  });

  router.post("/plan/resources", (req, res) => {
    const body = parse(resourcesSchema, req, res);
    if (!body) return;
    let target = body.target;
    const eqId = services.resolveEquipmentId(target);
    if (eqId) target = seeds.equipment.find((e) => e.id === eqId)?.name ?? target;
    res.json(services.planResources({ ...body, target }));
  });

  router.post("/plan/quests", (req, res) => {
    const body = parse(questsSchema, req, res);
    if (!body) return;
    res.json(services.planQuests(body));
  });

  router.post("/plan/combat", (req, res) => {
    const body = parse(combatSchema, req, res);
    if (!body) return;
    try {
      const cells = stripEmptyCells(body.cells);
      const slots = Math.max(body.slots ?? 25, cells.length);
      res.json(
        services.planCombat({
          mob: body.mob,
          cells,
          slots,
          loadout: (body.loadout as Loadout | undefined) ?? DEFAULT_LOADOUT,
          targetHealth: body.targetHealth,
          fieldId: body.fieldId,
          mobLevel: body.mobLevel,
        }),
      );
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  router.post("/compare", (req, res) => {
    const body = parse(compareSchema, req, res);
    if (!body) return;
    const configs: ComparisonConfig[] = body.configs.map((c) => ({
      name: c.name,
      cells: stripEmptyCells(c.cells),
      slots: c.slots ?? Math.max(25, c.cells.length),
      loadout: c.loadout as Loadout | undefined,
      fieldId: c.fieldId ?? null,
    }));
    res.json(services.compare(configs, (body.loadout as Loadout | undefined) ?? DEFAULT_LOADOUT));
  });

  // -------------------------------------------------------------------------
  // Import d'un snapshot joueur (bloc BSS PLAYER SNAPSHOT v1 collé)
  // -------------------------------------------------------------------------
  const snapshotSchema = z.object({ text: z.string().min(1).max(200000) });

  router.post("/snapshot/parse", (req, res) => {
    const body = parse(snapshotSchema, req, res);
    if (!body) return;
    const ex = extractSnapshotBlock(body.text);
    if (!ex.found) {
      res.status(400).json({
        error: "Aucun bloc « === BSS PLAYER SNAPSHOT v1 === » trouvé. Collez le bloc complet produit par le script Lua.",
      });
      return;
    }
    const parsed = parsePlayerSnapshot(ex.block, seeds);
    if (!parsed.found) {
      res.status(400).json({ error: "Bloc snapshot illisible." });
      return;
    }
    const generated = /^generated=(.+)$/m.exec(ex.block)?.[1]?.trim() ?? null;
    const cells = parsed.cells.map((c, i) => ({
      c: c.c ?? ((i % HIVE_GRID_WIDTH) + 1),
      r: c.r ?? (Math.floor(i / HIVE_GRID_WIDTH) + 1),
      beeId: c.beeId ?? null,
      gifted: !!c.gifted,
      level: c.level ?? 10,
      mutation: c.mutation ?? null,
    }));
    const levels = cells.map((c) => c.level);
    const giftedCount = cells.filter((c) => c.gifted).length;
    res.json({
      playerName: parsed.playerName,
      generatedAt: generated,
      slots: parsed.slots ?? Math.max(25, cells.length),
      declaredBees: parsed.declaredBees,
      fieldId: parsed.fieldId,
      fieldName: parsed.fieldName,
      cells,
      loadout: parsed.loadout,
      currencies: parsed.currencies,
      systemStats: parsed.systemStats,
      beequips: parsed.beequips,
      mutationFamilies: parsed.mutationFamilies,
      warnings: parsed.warnings,
      notes: parsed.notes,
      summary: formatPlayerSnapshotSummary(parsed, "fr").trim(),
      rawBlock: ex.block,
      stats: {
        beeCount: cells.length,
        giftedCount,
        uniqueGiftedTypes: new Set(parsed.cells.filter((c) => c.gifted && c.beeId).map((c) => String(c.beeId))).size,
        minLevel: levels.length ? Math.min(...levels) : null,
        maxLevel: levels.length ? Math.max(...levels) : null,
        beequipCount: parsed.beequips.length,
        mutationWithoutValueCount: parsed.mutationFamilies.length,
      },
    });
  });

  // -------------------------------------------------------------------------
  // Chat IA
  // -------------------------------------------------------------------------
  router.post("/chat", async (req, res) => {
    const body = parse(chatSchema, req, res);
    if (!body) return;
    try {
      const response = await handleChat(
        services,
        {
          message: body.message,
          history: body.history,
          context: body.context
            ? {
                cells: stripEmptyCells(body.context.cells),
                slots: body.context.slots,
                loadout: body.context.loadout as Loadout | undefined,
                fieldId: body.context.fieldId,
              }
            : undefined,
          playerAmulets: body.playerAmulets,
        },
        config,
      );
      res.json(response);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  // -------------------------------------------------------------------------
  // Aide-mémoire des modes d'effets (pour l'UI)
  // -------------------------------------------------------------------------
  router.get("/meta/effect-modes", (_req, res) => {
    const modes: EffectMode[] = ["flat", "pct", "mul", "text"];
    const sample: Effect = { stat: "pollen", mode: "pct", value: 10 };
    // Expose aussi les rôles dérivés des abeilles (calculés à la demande).
    res.json({ modes, sample, gridWidth: HIVE_GRID_WIDTH, resizeExample: resizeHiveCells([], 25).length });
  });

  return router;
}
