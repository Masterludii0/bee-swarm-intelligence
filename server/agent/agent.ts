import { randomUUID } from "node:crypto";
import type { AppConfig } from "../config.ts";
import type { AppServices } from "../services.ts";
import type {
  ChatRequest,
  ChatResponse,
  ChatSource,
  ChatToolCall,
  HiveColor,
  HiveEntry,
  KnowledgeEntry,
  Loadout,
  OptimizerObjective,
  RetrievedKnowledge,
} from "../../shared/types.ts";
import { normalizeText, retrieveKnowledge, tokenize } from "../rag/retriever.ts";
import { AGENT_TOOLS, entriesToCells, executeTool, fmtNum } from "./tools.ts";
import { buildSystemPrompt, compactToolDataForLlm } from "./prompt.ts";
import { chatCompletion, isLlmConfigured, type LlmMessage } from "./llm.ts";
import { HIVE_PRESETS, presetToCells } from "../../shared/presets.ts";
import { DEFAULT_LOADOUT } from "../../shared/stats.ts";
import { round } from "../../shared/formulas.ts";
import { extractSnapshotBlock, formatPlayerSnapshotSummary, parsePlayerSnapshot } from "./player-snapshot.ts";
import type { PlayerSnapshotInfo } from "../../shared/types.ts";

// ---------------------------------------------------------------------------
// Détection de langue
// ---------------------------------------------------------------------------

export function detectLanguage(message: string): "fr" | "en" {
  const norm = normalizeText(message);
  if (/[àâçéèêëîïôûùüÿœ]/i.test(message)) return "fr";
  const frWords = [
    "le", "la", "les", "des", "du", "de", "un", "une", "et", "est", "sont", "pour", "avec", "dans", "sur",
    "comment", "combien", "quel", "quelle", "quels", "quelles", "pourquoi", "quand", "ma", "mon", "mes", "ruche",
    "abeille", "abeilles", "miel", "quete", "quetes", "niveau", "niveaux", "optimise", "optimiser", "calcule",
    "calculer", "compare", "comparer", "cout", "coute", "faut", "je", "tu", "peux", "donne", "explique", "meilleur",
    "meilleure", "meilleures", "quels", "sont", "avec", "sans", "mais", "donc", "tres", "plus", "moins", "entre",
    "pour", "faire", "sur", "dans", "champ", "combos", "combat", "degats", "attaque", "plan", "planteur", "planteurs",
    "a", "au", "aux", "ce", "cette", "ces", "il", "elle", "on", "nous", "vous", "ils", "elles", "oui", "non",
  ];
  const words = norm.split(/[^a-z0-9]+/).filter(Boolean);
  let fr = 0;
  let en = 0;
  const frSet = new Set(frWords);
  const enSet = new Set([
    "the", "is", "are", "what", "how", "which", "best", "my", "hive", "with", "for", "and", "of", "to", "in", "on",
    "does", "do", "can", "should", "compare", "calculate", "optimize", "quest", "quests", "field", "should",
    "i", "you", "we", "this", "that", "from", "about", "much", "many", "cost", "craft", "damage", "attack", "nectar",
    "work", "works", "leveling", "treats", "treat", "gain", "need", "needed", "when", "where", "why",
  ]);
  for (const w of words) {
    if (frSet.has(w)) fr++;
    if (enSet.has(w)) en++;
  }
  return fr >= en ? "fr" : "en";
}

// ---------------------------------------------------------------------------
// Utilitaires
// ---------------------------------------------------------------------------

type Lang = "fr" | "en";

const UI = {
  fr: {
    sources: "Sources",
    status: "statut",
    confidence: "confiance",
    verified: "vérifié le",
    hypothesis: "Hypothèse / estimation",
    caveats: "Points de vigilance",
    suggestions: "Vous pouvez aussi demander",
    retrievedFrom: "Connaissances consultées",
    assumptions: "Hypothèses de calcul",
    warnings: "Avertissements",
  },
  en: {
    sources: "Sources",
    status: "status",
    confidence: "confidence",
    verified: "verified",
    hypothesis: "Hypothesis / estimate",
    caveats: "Caveats",
    suggestions: "You can also ask",
    retrievedFrom: "Knowledge consulted",
    assumptions: "Calculation assumptions",
    warnings: "Warnings",
  },
} as const;

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function norm(s: string): string {
  return normalizeText(s);
}

function record(v: unknown): Record<string, unknown> {
  return v && typeof v === "object" ? (v as Record<string, unknown>) : {};
}

function sourcesFromKnowledge(entry: KnowledgeEntry): ChatSource[] {
  return (entry.sources ?? []).map((s) => ({ id: s.key, title: s.title, url: s.url, knowledgeId: entry.id }));
}

function dedupeSources(sources: ChatSource[]): ChatSource[] {
  const seen = new Set<string>();
  const out: ChatSource[] = [];
  for (const s of sources) {
    const key = `${s.url}|${s.title}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(s);
  }
  return out;
}

function collectSources(services: AppServices, toolCalls: ChatToolCall[], retrieved: RetrievedKnowledge[]): ChatSource[] {
  const sources: ChatSource[] = [];
  for (const r of retrieved) sources.push(...sourcesFromKnowledge(r.entry));
  for (const call of toolCalls) {
    const data = call.data;
    if (call.tool === "search_knowledge" && Array.isArray(data)) {
      for (const item of data as { id?: string; sources?: KnowledgeEntry["sources"] }[]) {
        for (const s of item.sources ?? []) sources.push({ id: s.key, title: s.title, url: s.url, knowledgeId: item.id });
      }
    }
    if (call.tool === "lookup_entity") {
      const d = record(data);
      const url = typeof d.url === "string" ? d.url : typeof d.source === "string" ? d.source : null;
      const name = typeof d.name === "string" ? d.name : String(record(call.input).name ?? "");
      if (url && /^https?:\/\//.test(url)) sources.push({ id: call.tool, title: name, url });
      if (typeof d.source === "string" && d.source !== url && /^https?:\/\//.test(d.source)) {
        sources.push({ id: call.tool, title: name, url: d.source });
      }
    }
  }
  // Compléter par les sources des entrées de connaissance liées aux abeilles/équipements.
  for (const call of toolCalls) {
    if (call.tool === "calculate_hive" || call.tool === "optimize_hive" || call.tool === "plan_combat") {
      const kb = retrieveKnowledge(services.db, "formules stats capacité pollen conversion critique", 3);
      for (const r of kb) sources.push(...sourcesFromKnowledge(r.entry));
    }
  }
  return dedupeSources(sources).slice(0, 14);
}

function entryLabel(entry: KnowledgeEntry, lang: Lang): string {
  const ui = UI[lang];
  return `${entry.name} — ${ui.status} : ${entry.status} · ${ui.confidence} : ${entry.confidence} · ${ui.verified} ${entry.verifiedAt}`;
}

// ---------------------------------------------------------------------------
// Recherche dans les entités du message (abeilles, champs, stuff, PNJ, mobs)
// ---------------------------------------------------------------------------

interface BeeMatch {
  id: string;
  index: number;
  count: number;
}

function findBeesInMessage(services: AppServices, message: string): BeeMatch[] {
  const text = norm(message);
  const matches: BeeMatch[] = [];
  const occupied: [number, number][] = [];
  const sorted = [...services.seeds.bees].sort((a, b) => b.id.length - a.id.length);
  for (const bee of sorted) {
    const token = bee.id;
    const name = norm(bee.name);
    const patterns = [name, token.replace(/-/g, " "), token];
    for (const p of patterns) {
      if (p.length < 3) continue;
      const re = new RegExp(`(?:(\\d+)\\s*(?:x\\s*)?)?\\b${escapeRegex(p)}\\b`, "g");
      let m: RegExpExecArray | null;
      while ((m = re.exec(text)) !== null) {
        const start = m.index;
        const end = start + m[0].length;
        if (occupied.some(([s, e]) => start < e && end > s)) continue;
        const count = m[1] ? Math.max(1, Math.min(50, Number(m[1]))) : 1;
        occupied.push([start, end]);
        matches.push({ id: bee.id, index: start, count });
        break;
      }
    }
  }
  return matches.sort((a, b) => a.index - b.index);
}

function findFieldInMessage(services: AppServices, message: string): string | null {
  const text = norm(message);
  let best: { id: string; index: number } | null = null;
  for (const field of services.seeds.fields) {
    const candidates = [norm(field.name), norm(field.id.replace(/-/g, " "))];
    for (const c of candidates) {
      if (c.length < 4) continue;
      const idx = text.indexOf(c);
      if (idx >= 0 && (!best || idx < best.index)) best = { id: field.id, index: idx };
    }
  }
  return best?.id ?? null;
}

function findNpcInMessage(services: AppServices, message: string): string | null {
  const text = norm(message);
  const sorted = [...services.seeds.npcs].sort((a, b) => b.name.length - a.name.length);
  for (const npc of sorted) {
    if (text.includes(norm(npc.name)) || (npc.id === "onett" && /\bonett\b/.test(text))) return npc.id;
  }
  return null;
}

function findMobInMessage(services: AppServices, message: string): string | null {
  const text = norm(message);
  const sorted = [...services.seeds.mobs].sort((a, b) => b.name.length - a.name.length);
  for (const mob of sorted) {
    if (text.includes(norm(mob.name))) return mob.name;
  }
  return null;
}

function findEquipmentInMessage(services: AppServices, message: string): string | null {
  const text = norm(message);
  const sorted = [...services.seeds.equipment].sort((a, b) => b.name.length - a.name.length);
  for (const item of sorted) {
    if (norm(item.name).length >= 5 && text.includes(norm(item.name))) return item.id;
  }
  return null;
}

function findAmuletInMessage(services: AppServices, message: string): string | null {
  const text = norm(message);
  const sorted = [...services.seeds.amulets].sort((a, b) => b.name.length - a.name.length);
  for (const a of sorted) {
    if (text.includes(norm(a.name))) return a.id;
  }
  return null;
}

function findComboInMessage(services: AppServices, message: string): string | null {
  const text = norm(message);
  const sorted = [...services.seeds.combos].sort((a, b) => b.name.length - a.name.length);
  for (const c of sorted) {
    if (norm(c.name).length >= 6 && text.includes(norm(c.name))) return c.id;
  }
  return null;
}

function parseLevel(message: string, fallback = 10): number {
  const m = norm(message).match(/(?:niveau|level|lvl)\s*(\d{1,2})/);
  if (!m) return fallback;
  return Math.max(1, Math.min(25, Number(m[1])));
}

function parseColor(message: string): HiveColor | null {
  const t = norm(message);
  if (/\b(blue|bleu|bleue)\b/.test(t)) return "Blue";
  if (/\b(red|rouge)\b/.test(t)) return "Red";
  if (/\b(white|blanc|blanche)\b/.test(t)) return "White";
  if (/\b(mixed|mixte|hybride|polyvalent\w*)\b/.test(t)) return "Mixed";
  return null;
}

function parseObjective(message: string): OptimizerObjective | null {
  const t = norm(message);
  if (/\b(miel|honey)\b/.test(t)) return "honey";
  if (/\b(pollen|collecte|gather)\b/.test(t)) return "pollen";
  if (/\b(capacite|capacity|sac|bag)\b/.test(t)) return "capacity";
  if (/\b(attaque|attack|combat|degats|damage)\b/.test(t)) return "attack";
  if (/\b(equilibre|balanced|polyvalent|mixte|balanced)\b/.test(t)) return "balanced";
  return null;
}

function contextEntries(services: AppServices, req: ChatRequest): HiveEntry[] {
  return (req.context?.cells ?? []).filter((c) => c.beeId && services.seeds.bees.some((b) => b.id === c.beeId));
}

function contextToRawBees(entries: HiveEntry[]): Record<string, unknown>[] {
  return entries.map((c) => ({
    bee: c.beeId,
    gifted: !!c.gifted,
    level: c.level ?? 1,
    ...(typeof c.c === "number" && typeof c.r === "number" ? { c: c.c, r: c.r } : {}),
    ...(c.mutation ? { mutation: c.mutation.id, mutationValue: c.mutation.value } : {}),
  }));
}

// ---------------------------------------------------------------------------
// Mise en forme des connaissances (mode déterministe)
// ---------------------------------------------------------------------------

export function formatKnowledgeEntries(entries: RetrievedKnowledge[], lang: Lang, max = 3): string {
  const ui = UI[lang];
  if (entries.length === 0) return "";
  const top = entries[0].score;
  const chosen = entries.filter((e, i) => i === 0 || (i < max && e.score >= top * 0.5)).slice(0, max);
  const blocks: string[] = [];
  for (const r of chosen) {
    const e = r.entry;
    const lines: string[] = [];
    lines.push(`### ${e.name}`);
    lines.push(`*${ui.status} : ${e.status} · ${ui.confidence} : ${e.confidence} · ${ui.verified} ${e.verifiedAt}*`);
    if (e.summary) lines.push(e.summary);
    if (e.description && e.description !== e.summary) lines.push(e.description);
    if (e.howItWorks) lines.push(e.howItWorks);
    if (e.formulas?.length) {
      for (const f of e.formulas) lines.push(`- **${f.name}** : \`${f.expression}\`${f.note ? ` — ${f.note}` : ""}`);
    }
    if (e.stats?.length) lines.push(`- ${lang === "fr" ? "Statistiques" : "Stats"} : ${e.stats.slice(0, 5).join(" · ")}`);
    if (e.multipliers?.length) lines.push(`- ${lang === "fr" ? "Multiplicateurs" : "Multipliers"} : ${e.multipliers.slice(0, 4).join(" · ")}`);
    if (e.values?.length) {
      lines.push(
        `- ${lang === "fr" ? "Valeurs" : "Values"} : ${e.values.slice(0, 5).map((v) => `${v.label} : ${v.value}`).join(" · ")}`,
      );
    }
    if (e.conditions?.length) lines.push(`- ${lang === "fr" ? "Conditions" : "Conditions"} : ${e.conditions.slice(0, 3).join(" · ")}`);
    if (e.restrictions?.length) lines.push(`- ${lang === "fr" ? "Restrictions" : "Limits"} : ${e.restrictions.slice(0, 3).join(" · ")}`);
    if (e.interactions?.length) lines.push(`- ${lang === "fr" ? "Interactions" : "Interactions"} : ${e.interactions.slice(0, 3).join(" · ")}`);
    if (e.synergies?.length) lines.push(`- ${lang === "fr" ? "Synergies" : "Synergies"} : ${e.synergies.slice(0, 3).join(" · ")}`);
    if (e.examples?.length) lines.push(`- ${lang === "fr" ? "Exemples" : "Examples"} : ${e.examples.slice(0, 2).join(" · ")}`);
    if (e.sources?.length) {
      lines.push(`- ${ui.sources} : ${e.sources.slice(0, 4).map((s) => `[${s.title}](${s.url})`).join(" · ")}`);
    }
    blocks.push(lines.join("\n"));
  }
  return blocks.join("\n\n");
}

// ---------------------------------------------------------------------------
// Routeur déterministe
// ---------------------------------------------------------------------------

interface DeterministicResult {
  intent: string;
  answer: string;
  toolCalls: ChatToolCall[];
  retrieved: RetrievedKnowledge[];
  suggestions: string[];
  warnings: string[];
}

function suggestionsFor(intent: string, lang: Lang): string[] {
  const fr: Record<string, string[]> = {
    optimize: ["Calcule les stats de cette ruche dans le Pepper Patch", "Quels sont les meilleurs Hive Combos pour une ruche Red ?", "Combien de Treats pour monter une abeille niveau 15 ?"],
    calculate: ["Optimise ma ruche pour le miel", "Quelle est la formule de capacité de champ ?", "Compare les presets Blue et Red"],
    leveling: ["Combien coûte le craft du Coconut Canister ?", "Quelles quêtes donne Spirit Bear ?", "Calcule mes dégâts contre Coconut Crab"],
    resources: ["Combien de Treats pour le niveau 25 ?", "Quelles sont les recettes des parfums ?", "Planifie une ruche Blue"],
    quests: ["Quelles quêtes demandent le Pine Tree Forest ?", "Quelles récompenses donne Black Bear ?", "Aide-moi à battre Stump Snail"],
    combat: ["Optimise ma ruche pour l'attaque", "Quelles amulettes pour le combat ?", "Quelles quêtes donne Black Bear ?"],
    nectar: ["Comment fonctionnent les planters ?", "Quelle est la formule des nectars ?", "Optimise ma ruche pour le miel"],
    compare: ["Optimise une ruche Blue pour le miel", "Quelle ruche pour débuter ?", "Explique le Supreme Star Amulet"],
    lookup: ["Calcule les stats de ma ruche", "Optimise ma ruche", "Quels Hive Combos existent ?"],
    help: ["Calcule les stats de ma ruche", "Optimise ma ruche pour le miel en Blue", "Combien de Treats pour le niveau 25 ?", "Quelles quêtes donne Black Bear ?"],
    knowledge: ["Calcule les stats de ma ruche", "Optimise ma ruche", "Quels sont les meilleurs planters ?"],
  };
  const en: Record<string, string[]> = {
    optimize: ["Calculate this hive's stats in Pepper Patch", "What are the best Hive Combos for a Red hive?", "How many Treats to level a bee to 15?"],
    calculate: ["Optimize my hive for honey", "What is the field capacity formula?", "Compare Blue and Red presets"],
    leveling: ["How much does the Coconut Canister cost to craft?", "Which quests does Spirit Bear give?", "Estimate my damage against Coconut Crab"],
    resources: ["How many Treats for level 25?", "What are the extract recipes?", "Plan a Blue hive"],
    quests: ["Which quests need Pine Tree Forest?", "What rewards does Black Bear give?", "Help me beat Stump Snail"],
    combat: ["Optimize my hive for attack", "Which amulets are good for combat?", "Which quests does Black Bear give?"],
    nectar: ["How do planters work?", "What is the nectar formula?", "Optimize my hive for honey"],
    compare: ["Optimize a Blue hive for honey", "Which hive should a beginner build?", "Explain the Supreme Star Amulet"],
    lookup: ["Calculate my hive stats", "Optimize my hive", "Which Hive Combos exist?"],
    help: ["Calculate my hive stats", "Optimize my hive for honey as Blue", "How many Treats for level 25?", "Which quests does Black Bear give?"],
    knowledge: ["Calculate my hive stats", "Optimize my hive", "What are the best planters?"],
  };
  return (lang === "fr" ? fr : en)[intent] ?? (lang === "fr" ? fr.knowledge : en.knowledge);
}

function helpAnswer(lang: Lang): string {
  if (lang === "fr") {
    return [
      "Je suis Bee Swarm Intelligence, votre assistant Bee Swarm Simulator. Je m'appuie sur une base de connaissances sourcée (wiki et BSSMeta) et un moteur de calcul déterministe.",
      "",
      "Je peux notamment :",
      "- **Calculer une ruche** : capacité, capacité de champ, pollen, conversion, attaque, combos actifs, stats par abeille. Exemple : « calcule ma ruche dans le Pine Tree Forest avec 3 stacks de field boost ».",
      "- **Optimiser une ruche** (recherche locale multi-départ : glouton + échanges 2-opt + amorces combos ; estimation heuristique) : « optimise ma ruche Blue pour le miel en 35 emplacements ».",
      "- **Planifier le leveling** : « combien de Treats pour passer du niveau 10 au niveau 20 ? ».",
      "- **Planifier les ressources et le craft** : « combien coûte le Dark Scythe ? », « ingrédients pour un Swirled Wax ».",
      "- **Chercher des quêtes** : « quêtes de Black Bear », « quêtes qui demandent le champ Coconut ».",
      "- **Estimer un combat** : « mes dégâts contre Coconut Crab ».",
      "- **Calculer un nectar** : « nectar Comforting 12 h avec Petal Planter ».",
      "- **Comparer des presets** : « compare Blue et Red ».",
      "- **Expliquer une mécanique, une abeille, un équipement ou un combo** avec statut, confiance, date de vérification et sources.",
      "",
      "Chaque réponse distingue les faits sourcés, les hypothèses de calcul et les estimations. Il me manque parfois des données (niveau, Gifted, stuff, champ) : je vous les demande alors, ou j'annonce les valeurs par défaut utilisées.",
    ].join("\n");
  }
  return [
    "I am Bee Swarm Intelligence, your Bee Swarm Simulator assistant. I rely on a sourced knowledge base (wiki and BSSMeta) and a deterministic calculation engine.",
    "",
    "I can:",
    "- **Calculate a hive**: capacity, field capacity, pollen, conversion, attack, active combos, per-bee stats. Example: \"calculate my hive in Pine Tree Forest with 3 field boost stacks\".",
    "- **Optimize a hive** (greedy heuristic): \"optimize my Blue hive for honey with 35 slots\".",
    "- **Plan leveling**: \"how many Treats from level 10 to level 20?\".",
    "- **Plan resources and crafting**: \"how much does Dark Scythe cost?\", \"ingredients for Swirled Wax\".",
    "- **Search quests**: \"Black Bear quests\", \"quests that need Coconut Field\".",
    "- **Estimate combat**: \"my damage against Coconut Crab\".",
    "- **Calculate nectar**: \"Comforting nectar 12 h with Petal Tank\".",
    "- **Compare presets**: \"compare Blue and Red\".",
    "- **Explain a mechanic, bee, item or combo** with status, confidence, verification date and sources.",
    "",
    "Every answer separates sourced facts, calculation assumptions and estimates. When data is missing (level, Gifted, gear, field), I ask for it or state the defaults I used.",
  ].join("\n");
}

function routeDeterministic(services: AppServices, req: ChatRequest, lang: Lang): DeterministicResult {
  const message = req.message.trim();
  const text = norm(message);
  const toolCalls: ChatToolCall[] = [];
  const warnings: string[] = [];
  const retrieved: RetrievedKnowledge[] = [];
  const ui = UI[lang];
  const fr = lang === "fr";

  const done = (intent: string, answer: string): DeterministicResult => ({
    intent,
    answer,
    toolCalls,
    retrieved,
    suggestions: suggestionsFor(intent, lang),
    warnings,
  });

  // 0. Aide / salutation
  if (
    /^(salut|bonjour|hello|hi|hey|coucou|yo|bonsoir|good (morning|evening)|aide|help|que peux[- ]tu faire|what can you do)[\s!.?]*$/i.test(
      text,
    ) ||
    /\b(que peux[- ]tu faire|what can you do|comment ca marche|how does this work|aide[- ]moi a utiliser|help me use)\b/.test(text)
  ) {
    return done("help", helpAnswer(lang));
  }

  const ctxEntries = contextEntries(services, req);
  const ctxField = req.context?.fieldId ?? null;
  const ctxLoadout: Loadout = req.context?.loadout ?? DEFAULT_LOADOUT;

  // 1. Optimisation
  if (
    /\b(optimis\w*|optimize\w*|optimizing|meilleure ruche|best hive|ameliore\w* (?:ma|my) (?:ruche|hive)|upgrade (?:my )?hive|(?:vraie|true|best|meilleure)\s+(?:ruche|hive)\s+meta|(?:ruche|hive)\s+meta|meta\s+(?:ruche|hive|rouge|red|bleue|blue|blanche|white|mixte|mixed))\b/.test(
      text,
    )
  ) {
    const color = parseColor(message) ?? "Mixed";
    const objective = parseObjective(message) ?? "honey";
    const slotsMatch = text.match(/(\d{1,2})\s*(?:emplacements?|slots?|abeilles?|bees?)/);
    const contextSlots = req.context?.slots && req.context.slots >= 1 ? req.context.slots : 0;
    const slots = slotsMatch ? Number(slotsMatch[1]) : Math.max(25, contextSlots || 0, ctxEntries.length || 0);
    // Niveau réel de la ruche fournie (snapshot / Hive Builder) quand le joueur ne précise rien.
    const ctxLevels = ctxEntries.map((c) => c.level).filter((x): x is number => typeof x === "number" && x >= 1);
    const fallbackLevel = ctxLevels.length > 0 ? Math.round(ctxLevels.reduce((a, b) => a + b, 0) / ctxLevels.length) : 15;
    const level = parseLevel(message, fallbackLevel);
    const gifted = !(
      /\b(non[- ]?gifted|not gifted|sans gifted|sans etre gifted)\b/.test(text) ||
      /\bpas (?:encore )?debloque[^.]{0,40}\bgifted\b/.test(text)
    );
    const currentRaw = ctxEntries.length > 0 ? contextToRawBees(ctxEntries) : undefined;
    const currentHive = ctxEntries.length > 0 ? ctxEntries.map((c) => c.beeId) : undefined;
    // Demande de « vraie ruche méta » : on plafonne les doublons par type (sinon l'optimiseur
    // empile un seul type d'abeille, ex. 36× Festive) sauf si le joueur fixe lui-même la limite.
    const isMetaRequest = /\b(meta|vraie ruche|true hive|realiste|realistic)\b/.test(text);
    const maxPerTypeMatch = text.match(/(\d{1,2})\s*(?:max(?:imum)?\s*)?(?:par type|per type|exemplaires?\s*max)/);
    const maxPerType = maxPerTypeMatch ? Math.max(1, Math.min(50, Number(maxPerTypeMatch[1]))) : isMetaRequest ? 4 : undefined;
    const noEvents = /\b(?:pas|sans|no)\s*(?:de\s+|d[' ]?|des?\s+)?(?:abeilles?\s+)?events?\b|\bpas debloque[^\n]{0,30}\bevents?\b/.test(text);
    const args = {
      color,
      objective,
      slots: Math.max(1, Math.min(50, slots)),
      level,
      giftedAll: gifted,
      ...(maxPerType !== undefined ? { maxPerType } : {}),
      ...(noEvents ? { allowEvents: false } : {}),
      ...(Array.isArray(currentHive) && currentHive.length > 0 ? { currentHive } : {}),
    };
    void currentRaw;
    const call = executeTool("optimize_hive", args, services, {
      ...req,
      context: { ...req.context, ...(req.context?.loadout !== undefined ? { loadout: ctxLoadout } : {}) },
    });
    toolCalls.push(call);
    if (call.data && typeof call.data === "object" && "error" in (call.data as object)) {
      return done("optimize", `${fr ? "L'optimisation a échoué" : "Optimization failed"} : ${call.summary}`);
    }
    const d = record(call.data);
    const changes = (Array.isArray(d.changes) ? d.changes : []) as { action: string; slot: number; from: string | null; to: string | null; gain: number }[];
    const names = new Map(services.seeds.bees.map((b) => [b.id, b.name]));
    const countsAfter = record(d.countsAfter);
    const evaluation = record(d.evaluation);
    const components = record(evaluation.components);
    const lines: string[] = [];
    lines.push(
      fr
        ? `**Optimisation heuristique — ruche ${color}, objectif ${objective}, ${args.slots} emplacements, niveau ${level}, ${gifted ? "toutes Gifted" : "non Gifted"}.**`
        : `**Heuristic optimization — ${color} hive, ${objective} objective, ${args.slots} slots, level ${level}, ${gifted ? "all Gifted" : "not Gifted"}.**`,
    );
    lines.push(
      fr
        ? `Score heuristique : ${d.scoreBefore} → ${d.scoreAfter} (${changes.length} changement(s), ${d.evaluated} évaluations, ${d.iterations} passe(s)).`
        : `Heuristic score: ${d.scoreBefore} → ${d.scoreAfter} (${changes.length} change(s), ${d.evaluated} evaluations, ${d.iterations} pass(es)).`,
    );
    if (ctxEntries.length === 0) {
      const presetName = HIVE_PRESETS.find((p) => p.color === color)?.name ?? color;
      lines.push(
        "",
        fr
          ? `⚠️ **Aucune ruche du joueur n'était fournie** (ni chargée dans le Hive Builder, ni listée dans le message) : l'optimisation part du **preset « ${presetName} »**, pas de votre ruche réelle. Chargez votre composition dans le Hive Builder pour obtenir un résultat personnalisé.`
          : `⚠️ **No player hive was provided** (neither loaded in the Hive Builder nor listed in the message): this optimization starts from the **"${presetName}" preset**, not from your actual hive. Load your composition in the Hive Builder for a personalised result.`,
      );
    }
    lines.push("");
    if (changes.length === 0) {
      lines.push(fr ? "Aucun remplacement n'améliore le score : la ruche de départ est conservée." : "No replacement improves the score: the starting hive is kept as is.");
    } else {
      lines.push(fr ? "**Changements proposés (emplacements numérotés de gauche à droite, ligne par ligne) :**" : "**Proposed changes (slots numbered left to right, row by row):**");
      for (const ch of changes.slice(0, 18)) {
        const from = ch.from ? names.get(ch.from) ?? ch.from : fr ? "vide" : "empty";
        const to = ch.to ? names.get(ch.to) ?? ch.to : fr ? "vide" : "empty";
        lines.push(`- ${fr ? "Emplacement" : "Slot"} ${ch.slot} : ${from} → **${to}** (${fr ? "gain de score" : "score gain"} ${ch.gain})`);
      }
      if (changes.length > 18) lines.push(fr ? `- … et ${changes.length - 18} autre(s) changement(s).` : `- … and ${changes.length - 18} more change(s).`);
    }
    lines.push("", fr ? "**Composition finale :**" : "**Final composition:**");
    const counts = Object.entries(countsAfter).sort((a, b) => Number(b[1]) - Number(a[1]));
    lines.push(counts.map(([id, n]) => `${n}× ${names.get(id) ?? id}`).join(", "));
    lines.push("");
    lines.push(
      `${fr ? "Capacité" : "Capacity"} : ${fmtNum(Number(evaluation.capacity), 0)} · ${fr ? "collecte/s" : "gather/s"} ${fmtNum(Number(components.gatherPerSecond))} · ${fr ? "conversion/s" : "convert/s"} ${fmtNum(Number(components.convertPerSecond))} · ${fr ? "dégâts/vague" : "damage/wave"} ${fmtNum(Number(components.expectedAttackWave))}`,
    );
    const combos = Array.isArray(evaluation.activeCombos) ? (evaluation.activeCombos as string[]) : [];
    lines.push(`${fr ? "Hive Combos actifs" : "Active Hive Combos"} : ${combos.join(", ") || (fr ? "aucun" : "none")}`);
    lines.push("");
    lines.push(`${ui.caveats} :`);
    const meta = record(d.meta);
    lines.push(
      fr
        ? `- ${meta.heuristic ?? "Recherche locale gloutonne."} Il ne s'agit **pas d'un optimum global** : c'est une estimation pour classer des compositions.`
        : `- ${meta.heuristic ?? "Greedy local search."} This is **not a global optimum**: it is an estimate to rank compositions.`,
    );
    lines.push(
      fr
        ? `- Ruche de référence évaluée dans le champ ${services.seeds.fields.find((f) => f.id === REFERENCE_FIELD_ID(color))?.name ?? "de référence"} ; les combos et les recommandations de méta sont expérimentaux (non testés en jeu).`
        : `- Reference hive evaluated in ${services.seeds.fields.find((f) => f.id === REFERENCE_FIELD_ID(color))?.name ?? "the reference field"}; combos and meta recommendations are experimental (not tested in game).`,
    );
    lines.push(
      fr
        ? "- Le score est logarithmique et multi-critères ; utilisez le Hive Builder et le comparateur pour vérifier les chiffres exacts."
        : "- The score is logarithmic and multi-criteria; use the Hive Builder and comparator to check exact figures.",
    );
    return done("optimize", lines.join("\n"));
  }

  // 2. Comparaison de presets
  if (/\b(compar\w*|versus|vs\.?|mieux entre|meilleur entre|which is better|better than)\b/.test(text)) {
    const colors: HiveColor[] = [];
    for (const c of ["Blue", "Red", "White", "Mixed"] as HiveColor[]) {
      const tokenFr = c === "Blue" ? "bleu" : c === "Red" ? "rouge" : c === "White" ? "blanc" : "mixte";
      const re = new RegExp(`\\b(${c.toLowerCase()}|${tokenFr}\\w*)\\b`);
      if (re.test(text)) colors.push(c);
    }
    if (colors.length >= 2) {
      const presets = colors.map((c) => HIVE_PRESETS.find((p) => p.color === c)!).filter(Boolean);
      if (presets.length >= 2) {
        const configs = presets.map((p) => ({
          name: p.name,
          cells: presetToCells(p)
            .filter((c) => !!c.beeId)
            .map((c) => ({ beeId: c.beeId as string, gifted: c.gifted, level: c.level, mutation: c.mutation, c: c.c, r: c.r })),
          slots: p.slots,
          loadout: p.loadout,
          fieldId: REFERENCE_FIELD_ID(p.color),
        }));
        const result = services.compare(configs, ctxLoadout);
        const lines: string[] = [];
        lines.push(
          fr
            ? `**Comparaison des presets (${presets.map((p) => p.name).join(" vs ")}), évalués dans des champs de référence distincts (Blue → Pine Tree Forest, Red → Pepper Patch, White → Coconut, Mixed → Clover).**`
            : `**Preset comparison (${presets.map((p) => p.name).join(" vs ")}), each evaluated in its own reference field (Blue → Pine Tree Forest, Red → Pepper Patch, White → Coconut, Mixed → Clover).**`,
        );
        const metricLabels: [keyof (typeof result.configs)[number]["totals"], string][] = [
          ["capacity", fr ? "Capacité de base" : "Base capacity"],
          ["fieldCapacity", fr ? "Capacité dans le champ de référence" : "Capacity in reference field"],
          ["globalPollenFactor", fr ? "Facteur pollen (champ de référence)" : "Pollen factor (reference field)"],
          ["convertRateFactor", fr ? "Convert Rate" : "Convert Rate"],
          ["gatherPerSecond", fr ? "Collecte/s théorique" : "Theoretical gather/s"],
          ["convertPerSecond", fr ? "Conversion/s à la ruche" : "Convert/s at hive"],
          ["expectedAttackWave", fr ? "Dégâts moyens par vague" : "Expected damage per wave"],
          ["lootLuckPct", "Loot Luck %"],
          ["activeCombos", fr ? "Hive Combos actifs" : "Active Hive Combos"],
        ];
        for (const cfg of result.configs) {
          lines.push("", `**${cfg.name}** — ${cfg.activeCombos.length} combo(s) : ${cfg.activeCombos.join(", ") || "—"}`);
          for (const [key, label] of metricLabels) {
            const v = cfg.totals[key] as number;
            const winner = result.winners[key] === cfg.name ? " ✓" : "";
            lines.push(`- ${label} : ${key === "globalPollenFactor" || key === "convertRateFactor" ? `×${round(v, 3)}` : fmtNum(v, key === "activeCombos" ? 0 : 2)}${winner}`);
          }
        }
        lines.push("", `${ui.caveats} :`);
        for (const a of result.assumptions) lines.push(`- ${a}`);
        lines.push(
          fr
            ? "- Les presets sont des cibles de progression issues des guides BSSMeta 2026 (statut expérimental, non testés en jeu) ; ce ne sont pas des optimums garantis. Les champs de référence diffèrent selon la couleur : la comparaison sert à situer chaque ruche dans son contexte, pas à désigner un gagnant absolu."
            : "- Presets are progression targets from the 2026 BSSMeta guides (experimental status, not tested in game); they are not guaranteed optima. Reference fields differ by color: this comparison positions each hive in its context rather than crowning an absolute winner.",
        );
        return done("compare", lines.join("\n"));
      }
    }
    warnings.push(
      fr
        ? "Pour une comparaison chiffrée, précisez deux couleurs de presets (Blue, Red, White, Mixed)."
        : "For a numeric comparison, specify two preset colors (Blue, Red, White, Mixed).",
    );
  }

  // 3. Leveling / bond
  const levelPair = text.match(/(?:niveau|level|lvl)\s*(\d{1,2})\s*(?:a|au|aux|->|→|to|-|jusqu'a|vers)\s*(?:niveau|level|lvl)?\s*(\d{1,2})/);
  if (levelPair || /\b(bond|treats?|friandises?|leveling|level up|monter (?:une abeille|au niveau)|combien de niveaux)\b/.test(text)) {
    const fromLevel = levelPair ? Number(levelPair[1]) : 1;
    const toLevel = levelPair ? Number(levelPair[2]) : 25;
    const beeMatches = findBeesInMessage(services, message);
    const beeId = beeMatches[0]?.id;
    const priceMatch = text.match(/(?:prix|price|a|at)\s*(\d[\d\s,.]*)\s*(?:miel|honey)?/);
    const args: Record<string, unknown> = {
      fromLevel,
      toLevel,
      ...(beeId ? { bee: beeId } : {}),
      ...(priceMatch ? { treatPrice: Number(priceMatch[1].replace(/[\s,]/g, "")) } : {}),
      ...(/\bpuppy\b/.test(text) ? { useGiftedPuppy: true } : {}),
    };
    const call = executeTool("plan_leveling", args, services, req);
    toolCalls.push(call);
    const d = record(call.data);
    const levels = (Array.isArray(d.levels) ? d.levels : []) as { level: number; bond: number; cumulative: number }[];
    const lines: string[] = [];
    const beeLabel = d.beeName ? ` — ${d.beeName}` : "";
    lines.push(
      fr
        ? `**Leveling${beeLabel} : niveau ${d.fromLevel} → ${d.toLevel}.**`
        : `**Leveling${beeLabel}: level ${d.fromLevel} → ${d.toLevel}.**`,
    );
    lines.push(`- ${fr ? "Bond nécessaire" : "Bond needed"} : ${fmtNum(Number(d.bondNeeded), 0)}${Number(d.currentBond ?? 0) > 0 ? "" : ""}`);
    lines.push(
      `- ${fr ? "Treats" : "Treats"} : ${fmtNum(Number(d.treats), 0)} (${fr ? "chaque Treat donne" : "each Treat gives"} ${d.treatBond} bond, ${fr ? "avec" : "with"} +${round(Number(d.bondFromTreatsPct), 1)} % Bond From Treats).`,
    );
    lines.push(`- ${fr ? "Miel" : "Honey"} : ${fmtNum(Number(d.honeys), 0)} ${fr ? "à" : "at"} ${fmtNum(Number(d.treatPrice), 0)} ${fr ? "miel / Treat" : "honey / Treat"}.`);
    if (levels.length > 0) {
      lines.push("", fr ? "**Détail par palier :**" : "**Per-level breakdown:**");
      for (const l of levels) lines.push(`- ${fr ? "Niveau" : "Level"} ${l.level} : ${fmtNum(l.bond, 0)} bond (${fr ? "cumulé" : "cumulative"} ${fmtNum(l.cumulative, 0)})`);
    }
    const notes = Array.isArray(d.notes) ? (d.notes as string[]) : [];
    if (notes.length) {
      lines.push("", `${ui.caveats} :`);
      for (const n of notes) lines.push(`- ${n}`);
    }
    lines.push(
      "",
      fr
        ? "- Données manquantes possibles : bond déjà accumulé, friandise préférée (×2), Star Treats, prix réel du marché. Donnez-les pour un calcul exact."
        : "- Possibly missing data: current bond, favorite treat (×2), Star Treats, actual market price. Provide them for an exact calculation.",
    );
    return done("leveling", lines.join("\n"));
  }

  // 4. Nectar
  const nectarNames = ["comforting", "motivating", "satisfying", "refreshing", "invigorating"];
  const nectarFound = /\bnectars?\b/.test(text) ? nectarNames.find((n) => text.includes(n)) : undefined;
  if (nectarFound || (/\bnectars?\b/.test(text) && /\d+(?:[.,]\d+)?\s*(?:h\b|heures?|hours?)/.test(text))) {
    const nectar = nectarFound;
    if (!nectar) {
      return done(
        "nectar",
        fr
          ? "Les cinq nectars sont : **Comforting** (Dandelion, Bamboo, Pine Tree Forest), **Motivating** (Mushroom, Spider, Stump, Rose), **Satisfying** (Sunflower, Pineapple Patch, Pumpkin Patch), **Refreshing** (Blue Flower, Strawberry, Coconut) et **Invigorating** (Clover, Cactus, Mountain Top, Pepper Patch). Précisez le nectar et la durée restante (en heures), et éventuellement le planter, pour calculer les buffs."
          : "The five nectars are: **Comforting** (Dandelion, Bamboo, Pine Tree Forest), **Motivating** (Mushroom, Spider, Stump, Rose), **Satisfying** (Sunflower, Pineapple Patch, Pumpkin Patch), **Refreshing** (Blue Flower, Strawberry, Coconut) and **Invigorating** (Clover, Cactus, Mountain Top, Pepper Patch). Specify the nectar and remaining time (hours), and optionally the planter, to calculate the buffs.",
      );
    }
    const hoursMatch = text.match(/(\d+(?:[.,]\d+)?)\s*(?:h\b|heures?|hours?)/);
    const hours = hoursMatch ? Number(hoursMatch[1].replace(",", ".")) : 24;
    const planterNames = [
      "Petal Planter", "Pesticide Planter", "Heat-Treated Planter", "Hydroponic Planter", "The Planter Of Plenty",
      "Ticket Planter", "Sticker Planter", "Festive Planter", "Paper Planter", "Blue Clay Planter", "Red Clay Planter",
      "Tacky Planter", "Candy Planter", "Clay Planter",
    ];
    const planter = planterNames.find((p) => text.includes(norm(p)));
    const call = executeTool("calculate_nectar", { nectar, hours, ...(planter ? { planter } : {}) }, services, req);
    toolCalls.push(call);
    const d = record(call.data);
    const buffs = (Array.isArray(d.buffs) ? d.buffs : []) as { label: string; formatted: string; min: number; max: number }[];
    const lines: string[] = [];
    lines.push(`**${fr ? "Nectar" : "Nectar"} ${d.nectar} — ${d.hours} h${d.planter ? ` — ${d.planter}` : ""}.**`);
    lines.push("");
    for (const b of buffs) lines.push(`- ${b.label} : **${b.formatted}** (${fr ? "plage" : "range"} ${b.min}–${b.max})`);
    lines.push(`- Honey Per Pollen : **×${round(Number(d.honeyPerPollenPct) / 100, 3)}** (${fr ? "plage" : "range"} ×1,01–×1,05)`);
    if (d.planter) lines.push(`- ${fr ? "Multiplicateur de nectar produit par" : "Nectar produced multiplier from"} ${d.planter} : ×${d.planterMultiplier} (${fr ? "il multiplie la production de nectar, pas le buff" : "multiplies nectar production, not the buff"}).`);
    lines.push("", `${fr ? "Champs" : "Fields"} : ${(d.fields as string[])?.join(", ")}`);
    lines.push("", `${ui.caveats} :`);
    lines.push(`- ${d.note}`);
    if (!hoursMatch) {
      warnings.push(fr ? "Durée non précisée : calcul effectué pour 24 h (durée maximale)." : "Duration not specified: calculated for 24 h (maximum duration).");
    }
    return done("nectar", lines.join("\n"));
  }

  // 5. Combat
  const mobName = findMobInMessage(services, message);
  if (mobName || /\b(combat|degats?|damage|vaincre|battre|beat|kill|boss|mobs?|vagues?|waves?)\b/.test(text)) {
    if (!mobName) {
      const k = retrieveKnowledge(services.db, "combat mobs dégâts critique", 3);
      retrieved.push(...k);
      const lines: string[] = [fr ? "Précisez le mob visé (par exemple Ladybug, Mantis, King Beetle, Tunnel Bear, Coconut Crab, Stump Snail, Mondo Chick) pour estimer les dégâts." : "Specify the target mob (e.g. Ladybug, Mantis, King Beetle, Tunnel Bear, Coconut Crab, Stump Snail, Mondo Chick) to estimate damage.", ""];
      const formatted = formatKnowledgeEntries(k, lang, 2);
      if (formatted) lines.push(formatted);
      return done("combat", lines.join("\n"));
    }
    const beeMatches = findBeesInMessage(services, message).filter((b) => !mobName.toLowerCase().includes(b.id));
    let rawBees: Record<string, unknown>[] | undefined;
    let usedContext = false;
    if (beeMatches.length > 0) {
      rawBees = [];
      for (const m of beeMatches) for (let i = 0; i < m.count; i++) rawBees.push({ bee: m.id, gifted: /\bgifted?\b/.test(text), level: parseLevel(message, 10) });
    } else if (ctxEntries.length > 0) {
      rawBees = contextToRawBees(ctxEntries);
      usedContext = true;
    }
    const healthMatch = text.match(/(\d[\d\s,.]*)\s*(?:pv|hp|health|vie)\b/) ?? text.match(/(?:pv|hp|health)\s*(?:de|of)?\s*(\d[\d\s,.]*)/);
    const args: Record<string, unknown> = {
      mob: mobName,
      ...(rawBees ? { bees: rawBees } : {}),
      ...(healthMatch ? { targetHealth: Number(healthMatch[1].replace(/[\s,]/g, "")) } : {}),
      ...(findFieldInMessage(services, message) ?? ctxField ? { fieldId: findFieldInMessage(services, message) ?? ctxField } : {}),
    };
    const call = executeTool("plan_combat", args, services, req);
    toolCalls.push(call);
    const d = record(call.data);
    if (d.error) return done("combat", `${fr ? "Erreur" : "Error"} : ${d.error}`);
    const mob = record(d.mob);
    const healthOptions = (Array.isArray(d.healthOptions) ? d.healthOptions : []) as number[];
    const lines: string[] = [];
    lines.push(`**${fr ? "Combat estimé contre" : "Estimated combat against"} ${mob.name} (${mob.type}) — ${fmtNum(Number(d.targetHealth), 0)} PV.**`);
    lines.push("");
    if (!rawBees || (usedContext && ctxEntries.length === 0)) {
      lines.push(fr ? "Aucune abeille fournie ni chargée dans l'interface : les dégâts ne peuvent pas être estimés. Donnez votre ruche ou chargez-la dans le Hive Builder." : "No bees provided or loaded from the UI: damage cannot be estimated. Provide your hive or load it in the Hive Builder.");
    } else {
      lines.push(`- ${fr ? "Dégâts moyens par vague" : "Expected damage per wave"} : **${fmtNum(Number(d.expectedWaveDamage))}**`);
      lines.push(`- ${fr ? "Vagues estimées pour tuer la cible" : "Estimated waves to defeat the target"} : **${d.expectedAttacksNeeded || "∞"}**`);
      lines.push(`- Critical Chance ${round(Number(d.criticalChancePct), 2)} % · Critical Power ${round(Number(d.criticalPowerPct), 2)} % · Super-Crit Chance ${round(Number(d.superCritChancePct), 2)} % · ${fr ? "Défense" : "Defense"} ${round(Number(d.defensePct), 1)} %`);
      lines.push(`- Respawn : ${d.respawnEstimate}${d.giftedVicious ? " (Gifted Vicious)" : ""}`);
      if (usedContext) lines.push(`- ${fr ? "Ruche utilisée : celle chargée dans l'interface" : "Hive used: the one loaded in the UI"} (${ctxEntries.length} ${fr ? "abeilles" : "bees"}).`);
    }
    if (healthOptions.length > 0) lines.push(`- PV possibles dans la fiche : ${healthOptions.map((n) => fmtNum(n, 0)).join(" / ")}`);
    const drops = (Array.isArray(mob.drops) ? mob.drops : []) as unknown[];
    if (drops.length) {
      const dropText = drops
        .slice(0, 8)
        .map((drop) => {
          if (typeof drop === "string") return drop;
          const o = record(drop);
          const item = String(o.item ?? o.name ?? "");
          const amount = o.amount ? ` ×${o.amount}` : "";
          const chance = o.chance ? ` (${o.chance})` : "";
          return `${item}${amount}${chance}`.trim();
        })
        .filter(Boolean)
        .join(", ");
      if (dropText) lines.push(`- ${fr ? "Butin" : "Drops"} : ${dropText}`);
    }
    const assumptions = Array.isArray(d.assumptions) ? (d.assumptions as string[]) : [];
    if (assumptions.length) {
      lines.push("", `${ui.caveats} :`);
      for (const a of assumptions) lines.push(`- ${a}`);
    }
    if ((!healthMatch && (healthOptions.length === 0 || healthOptions.length > 1)) || String(mob.health).toLowerCase().includes("scales") || String(mob.health).toLowerCase().includes("varies")) {
      warnings.push(fr ? "Les PV de ce mob dépendent du niveau ou de la variante : précisez « X PV » pour un ciblage exact." : "This mob's HP depends on level or variant: specify \"X HP\" for an exact target.");
    }
    return done("combat", lines.join("\n"));
  }

  // 6. Quêtes
  const npcId = findNpcInMessage(services, message);
  if (npcId || /\b(quete|quetes|quest|quests|mission|missions|npc)\b/.test(text)) {
    const fieldId = findFieldInMessage(services, message);
    const stageMatch = text.match(/(?:stage|palier|etape)\s*(\d+)/);
    const args: Record<string, unknown> = {
      ...(npcId ? { npc: npcId } : {}),
      ...(fieldId ? { field: services.seeds.fields.find((f) => f.id === fieldId)!.name.replace(/\s+Field$/i, "") } : {}),
      ...(stageMatch ? { stage: Number(stageMatch[1]) } : {}),
      limit: 40,
    };
    const call = executeTool("find_quests", args, services, req);
    toolCalls.push(call);
    const d = record(call.data);
    const groups = (Array.isArray(d.groups) ? d.groups : []) as { title: string; stage: number; quests: { n: number; name: string; tasks: string[]; reward: string[]; flag?: string | null }[] }[];
    const lines: string[] = [];
    lines.push(
      fr
        ? `**Quêtes${d.npcName ? ` — ${d.npcName}` : ""}${fieldId ? ` — filtre champ : ${services.seeds.fields.find((f) => f.id === fieldId)!.name}` : ""} : ${d.totalMatched} correspondance(s).**`
        : `**Quests${d.npcName ? ` — ${d.npcName}` : ""}${fieldId ? ` — field filter: ${services.seeds.fields.find((f) => f.id === fieldId)!.name}` : ""}: ${d.totalMatched} match(es).**`,
    );
    let shown = 0;
    for (const g of groups) {
      if (shown >= 10) break;
      lines.push("", `#### ${g.title}`);
      for (const q of g.quests) {
        if (shown >= 10) break;
        shown++;
        const tasks = q.tasks.slice(0, 3).join(" ; ");
        const rewards = q.reward.slice(0, 3).join(" ; ");
        lines.push(`- **#${q.n} ${q.name}**${q.flag ? ` *(${q.flag})*` : ""}`);
        lines.push(`  - ${fr ? "Objectifs" : "Tasks"} : ${tasks}${q.tasks.length > 3 ? " …" : ""}`);
        if (rewards) lines.push(`  - ${fr ? "Récompenses" : "Rewards"} : ${rewards}`);
      }
    }
    if (groups.length === 0) lines.push("", fr ? "Aucune quête ne correspond à ces critères." : "No quest matches these criteria.");
    const notes = (Array.isArray(d.notes) ? d.notes : []) as string[];
    lines.push("", `${ui.caveats} :`);
    for (const n of notes.slice(0, 3)) lines.push(`- ${n}`);
    lines.push(fr ? "- Les quêtes sont suivies pour information : vérifiez les objectifs exacts en jeu, la base pouvant avoir un retard sur une mise à jour." : "- Quests are tracked for information: check exact objectives in game, as the database may lag behind an update.");
    return done("quests", lines.join("\n"));
  }

  // 7. Ressources / craft
  const eqInMsg = findEquipmentInMessage(services, message);
  if (eqInMsg || /\b(cout|cout\w*|craft\w*|fabriquer|fabrication|ingredients?|ressources?|resources?|recettes?|recipes?|combien (?:de|d')\s*\w+ (?:pour|to)|how much.*(?:for|to))\b/.test(text)) {
    let target: string | null = null;
    if (eqInMsg) {
      target = services.seeds.equipment.find((e) => e.id === eqInMsg)!.name;
    } else {
      const recipeNames = Object.keys(services.seeds.recipes).sort((a, b) => b.length - a.length);
      for (const r of recipeNames) {
        const base = norm(r);
        if (text.includes(base) || text.includes(base + "s") || text.includes(base.replace(/y$/, "ies"))) {
          target = r;
          break;
        }
      }
      if (!target) {
        const recipes = services.seeds.recipes;
        const aliases: [RegExp, string][] = [
          [/\b(rouge|red)\s*(?:extrait|extract)\b/, "Red Extract"],
          [/\b(bleu|blue)\s*(?:extrait|extract)\b/, "Blue Extract"],
          [/\b(parfum|extract|extrait)s? (?:rouge|red)\b/, "Red Extract"],
          [/\b(parfum|extract|extrait)s? (?:bleu|blue)\b/, "Blue Extract"],
          [/\benzymes?\b/, "Enzymes"],
          [/\bhuiles?\b|\boils?\b/, "Oil"],
          [/\bcolle(s)?\b|\bglue(s)?\b/, "Glue"],
          [/\bboisson tropicale\b|\btropical drinks?\b/, "Tropical Drink"],
          [/\bbonbons? gomme\b|\bgumdrops?\b/, "Gumdrops"],
          [/\bcharme lunaire\b|\bmoon charms?\b/, "Moon Charm"],
          [/\bpaillettes?\b|\bglitter\b/, "Glitter"],
          [/\bstar jelly\b|\bgelees? etoilee?s?\b/, "Star Jelly"],
          [/\bpotion pourpre\b|\bpurple potions?\b/, "Purple Potion"],
          [/\bcire (douce|molle)\b|\bsoft wax\b/, "Soft Wax"],
          [/\bcire dure\b|\bhard wax\b/, "Hard Wax"],
          [/\bcire tourbillonnee?\b|\bswirled wax\b/, "Swirled Wax"],
          [/\bcire caustique\b|\bcaustic wax\b/, "Caustic Wax"],
          [/\bdes? (de )?champ\b|\bfield dice\b/, "Field Dice"],
          [/\bdes? lisse\b|\bsmooth dice\b/, "Smooth Dice"],
          [/\bdes? charge\w*\b|\bloaded dice\b/, "Loaded Dice"],
          [/\bsuper smoothies?\b|\bsmoothies?\b/, "Super Smoothie"],
        ];
        for (const [re, name] of aliases) {
          if (re.test(text)) {
            target = name;
            break;
          }
        }
      }
      if (!target) {
        const eqNames = services.seeds.equipment.filter((e) => norm(e.name).length >= 5).find((e) => text.includes(norm(e.name)));
        if (eqNames) target = eqNames.name;
      }
    }
    if (!target) {
      const k = retrieveKnowledge(services.db, `${message} recettes crafting coût`, 3);
      retrieved.push(...k);
      const formatted = formatKnowledgeEntries(k, lang, 2);
      const lines = [fr ? "Précisez l'équipement ou la recette visée (ex. Coconut Canister, Dark Scythe, Swirled Wax, Super Smoothie, Tropical Drink, Star Jelly)." : "Specify the target equipment or recipe (e.g. Coconut Canister, Dark Scythe, Swirled Wax, Super Smoothie, Tropical Drink, Star Jelly).", ""];
      if (formatted) lines.push(formatted);
      return done("resources", lines.join("\n"));
    }
    const call = executeTool("plan_resources", { target }, services, req);
    toolCalls.push(call);
    const d = record(call.data);
    const direct = record(d.direct);
    const raw = record(d.raw);
    const missingRaw = record(d.missingRaw);
    const lines: string[] = [];
    lines.push(`**${fr ? "Plan de ressources" : "Resource plan"} — ${d.target} (${d.targetType === "equipment" ? (fr ? "équipement" : "equipment") : fr ? "recette" : "recipe"}).**`);
    lines.push("");
    lines.push(fr ? "**Coût direct :**" : "**Direct cost:**");
    for (const [k, v] of Object.entries(direct)) lines.push(`- ${k} : ${fmtNum(Number(v), 0)}`);
    lines.push("", fr ? "**Ingrédients bruts (expansion récursive) :**" : "**Raw ingredients (recursive expansion):**");
    for (const [k, v] of Object.entries(raw)) lines.push(`- ${k} : ${fmtNum(Number(v), 0)}`);
    lines.push("", `- ${fr ? "Miel" : "Honey"} : **${fmtNum(Number(d.honeyNeeded), 0)}**${Number(d.honeyMissing) > 0 ? ` (${fr ? "manque" : "missing"} ${fmtNum(Number(d.honeyMissing), 0)} ${fr ? "sans inventaire fourni" : "with no inventory given"})` : ""}`);
    const missEntries = Object.entries(missingRaw);
    if (missEntries.length > 0) {
      lines.push("", fr ? `**À réunir (aucun inventaire fourni) :** ${missEntries.map(([k, v]) => `${fmtNum(Number(v), 0)} ${k}`).join(", ")}` : `**To gather (no inventory provided):** ${missEntries.map(([k, v]) => `${fmtNum(Number(v), 0)} ${k}`).join(", ")}`);
    }
    const notes = (Array.isArray(d.notes) ? d.notes : []) as string[];
    lines.push("", `${ui.caveats} :`);
    for (const n of notes) lines.push(`- ${n}`);
    lines.push(fr ? "- Donnez votre inventaire (« j'ai 50 Royal Jelly, 12 Glue… ») pour calculer le déficit exact ; rendement supposé de 1 par fabrication." : "- Provide your inventory (\"I have 50 Royal Jelly, 12 Glue…\") to compute the exact deficit; yield assumed to be 1 per craft.");
    return done("resources", lines.join("\n"));
  }

  // 7 bis. Analyse de la ruche du snapshot collé (forces / faiblesses / prochaines étapes)
  const wantsSnapshotAnalysis =
    !!req.playerSnapshot &&
    /\b(analyse\w*|analy\w*|forces?|faiblesses?|weakness\w*|strengths?|avis|que penses[- ]tu|what do you think|review|ameliore\w*|ameliorer|improve\w*|prochaines? etapes?|next steps?|conseils?|advice|evalue\w*|evaluate)\b/.test(
      text,
    );
  if (wantsSnapshotAnalysis && ctxEntries.length > 0) {
    const fieldId = findFieldInMessage(services, message) ?? ctxField;
    const call = executeTool(
      "calculate_hive",
      { bees: contextToRawBees(ctxEntries), ...(fieldId ? { fieldId } : {}), fieldBoostStacks: 0 },
      services,
      { ...req, context: { ...req.context, loadout: ctxLoadout, fieldId: ctxField } },
    );
    toolCalls.push(call);
    const d = record(call.data);
    if (d.error) return done("calculate", `${fr ? "Erreur" : "Error"} : ${d.error}`);
    const s = record(d.stats);
    const cap = record(s.capacity);
    const pollen = record(s.pollen);
    const conv = record(s.conversion);
    const combat = record(s.combat);
    const utility = record(s.utility);
    // Stats structurées de la System Page (in-game) : elles font foi et incluent amulettes,
    // beequips, mutations, buffs… que le snapshot ne transmet pas.
    const sysList = req.playerSnapshot?.systemStats ?? [];
    const sys = (key: string): string | undefined => sysList.find((x) => x.key === key)?.value;
    const sysPct = (key: string): number | undefined => {
      const v = sys(key);
      if (!v) return undefined;
      const m = /^(-?[\d.,]+)\s*%?$/.exec(v.trim());
      return m ? Number(m[1].replace(/,/g, "")) : undefined;
    };
    const field = d.field ? record(d.field) : null;
    const fcap = d.fieldCapacity ? record(d.fieldCapacity) : null;
    const combos = (Array.isArray(s.activeCombos) ? s.activeCombos : []) as { combo: { name: string; effects?: string[] } }[];
    const beesInfo = (Array.isArray(d.bees) ? d.bees : []) as Record<string, unknown>[];
    const beeById = new Map(services.seeds.bees.map((b) => [b.id, b]));
    const typeStats = new Map<string, { total: number; gifted: number; color: string; name: string }>();
    const colorCounts: Record<string, number> = {};
    for (const e of ctxEntries) {
      const bee = beeById.get(e.beeId);
      if (!bee) continue;
      const cur = typeStats.get(bee.id) ?? { total: 0, gifted: 0, color: bee.color, name: bee.name };
      cur.total += 1;
      if (e.gifted) cur.gifted += 1;
      typeStats.set(bee.id, cur);
      colorCounts[bee.color] = (colorCounts[bee.color] ?? 0) + 1;
    }
    // Accords français : « pollen bleu », « abeilles bleues », « champs bleus ».
    const abeilleColor: Record<string, string> = { Red: "rouges", Blue: "bleues", Colorless: "incolores", White: "blanches" };
    const pollenColor: Record<string, string> = { Red: "rouge", Blue: "bleu", Colorless: "incolore", White: "blanc" };
    const champColor: Record<string, string> = { Red: "rouges", Blue: "bleus", Colorless: "incolores", White: "blancs" };
    const colorLabel = (c: string, plural: boolean) =>
      fr ? (plural ? abeilleColor[c] ?? c : pollenColor[c] ?? c) : c.toLowerCase();
    const lines: string[] = [];
    lines.push(
      fr
        ? `**Analyse de la ruche (instantané du joueur — snapshot collé) : ${s.beeCount} abeille(s), ${s.giftedCount} Gifted (${s.uniqueGiftedTypes} type(s) Gifted unique(s)).**`
        : `**Hive analysis (player snapshot — pasted Lua data): ${s.beeCount} bee(s), ${s.giftedCount} Gifted (${s.uniqueGiftedTypes} unique Gifted type(s)).**`,
    );
    lines.push("");
    lines.push(`- **${fr ? "Composition" : "Composition"}** : ${typeStats.size} ${fr ? "type(s)" : "type(s)"} · ${Object.entries(colorCounts).map(([c, n]) => `${n} ${colorLabel(c, true)}`).join(" · ")}`);
    const topTypes = [...typeStats.values()].sort((a, b) => b.total - a.total).slice(0, 6);
    lines.push(`- **${fr ? "Effectifs" : "Counts"}** : ${topTypes.map((t) => `${t.total}× ${t.name}${t.gifted ? ` (${t.gifted} Gifted)` : ""}`).join(", ")}${typeStats.size > topTypes.length ? " …" : ""}`);
    lines.push(`- **${fr ? "Pollen" : "Pollen"}** : ${fr ? "global" : "global"} ×${round(Number(pollen.globalFactor), 3)} · ${fr ? "blanc" : "white"} ×${round(Number(pollen.whiteFactor), 3)} · ${fr ? "rouge" : "red"} ×${round(Number(pollen.redFactor), 3)} · ${fr ? "bleu" : "blue"} ×${round(Number(pollen.blueFactor), 3)}${field ? ` · ${fr ? "dans" : "in"} ${field.name} ×${round(Number(d.fieldPollenFactor), 3)}` : ""}`);
    lines.push(`- **${fr ? "Capacité" : "Capacity"}** : ${fmtNum(Number(cap.total), 0)}${field && fcap ? ` → ${fmtNum(Number(fcap.effectiveCapacity), 0)} ${fr ? "dans" : "in"} ${field.name} (+${round(Number(fcap.colorBonusPct), 1)} %)` : ""}`);
    lines.push(`- **${fr ? "Conversion" : "Conversion"}** : Convert Rate ×${round(Number(conv.convertRateFactor), 3)} · ${fr ? "à la ruche" : "at hive"} ×${round(Number(conv.atHiveMultiplier), 3)} · ${fr ? "instantanée" : "instant"} ${round(Number(conv.instantConversionPct), 1)} % · Honey Per Pollen ${round(Number(conv.honeyPerPollenPct), 1)} %`);
    lines.push(`- **Combat** : ${fr ? "attaque" : "attack"} ×${round(Number(combat.attackMultiplier), 3)} · Critical Chance ${round(Number(combat.criticalChancePct), 1)} % · Critical Power ${round(Number(combat.criticalPowerPct), 1)} % · ${fr ? "Défense" : "Defense"} ${round(Number(combat.defensePct), 1)} %`);
    lines.push(`- **${fr ? "Utilitaires" : "Utility"}** : ${fr ? "vitesse abeilles" : "bee movespeed"} ${round(Number(utility.beeMovespeedPct), 1)} % · ${fr ? "taux de capacités" : "ability rate"} +${round(Number(utility.abilityRatePct), 1)} % · ${fr ? "vitesse joueur" : "player movespeed"} ×${round(Number(utility.playerMovespeedMultiplier), 3)}`);
    lines.push(`- **Hive Combos (${combos.length})** : ${combos.map((c) => `${c.combo.name}${c.combo.effects?.length ? ` (${c.combo.effects.join(" ; ")})` : ""}`).join(" · ") || (fr ? "aucun" : "none")}`);

    // Confrontation aux stats en jeu (System Page), quand le snapshot en contient.
    if (sysList.length > 0) {
      const cmp: string[] = [];
      const curCap = Number(req.playerSnapshot?.currencies?.capacity);
      const capBase = sysPct("basecapacity");
      const capMul = sysPct("capacitymultiplier");
      const capInGame = capBase !== undefined && capMul !== undefined ? (capBase * capMul) / 100 : undefined;
      if (capInGame !== undefined) {
        cmp.push(
          fr
            ? `Capacité en jeu : ${sys("basecapacity")} × ${sys("capacitymultiplier")} = ${fmtNum(capInGame, 0)}${Number.isFinite(curCap) && curCap > 0 ? ` (CoreStats : ${fmtNum(curCap, 0)})` : ""} · calcul ruche + stuff : ${fmtNum(Number(cap.total), 0)}${field && fcap ? ` → ${fmtNum(Number(fcap.effectiveCapacity), 0)} dans ${field.name}` : ""}.`
            : `In-game capacity: ${sys("basecapacity")} × ${sys("capacitymultiplier")} = ${fmtNum(capInGame, 0)}${Number.isFinite(curCap) && curCap > 0 ? ` (CoreStats: ${fmtNum(curCap, 0)})` : ""} · hive + gear calculation: ${fmtNum(Number(cap.total), 0)}${field && fcap ? ` → ${fmtNum(Number(fcap.effectiveCapacity), 0)} in ${field.name}` : ""}.`,
        );
      }
      if (sys("pollen") || sys("redpollen")) {
        cmp.push(
          fr
            ? `Pollen en jeu : ${[sys("pollen") && `global ${sys("pollen")}`, sys("whitepollen") && `blanc ${sys("whitepollen")}`, sys("redpollen") && `rouge ${sys("redpollen")}`, sys("bluepollen") && `bleu ${sys("bluepollen")}`].filter(Boolean).join(" · ")} · calcul : global ×${round(Number(pollen.globalFactor), 3)}, blanc ×${round(Number(pollen.whiteFactor), 3)}, rouge ×${round(Number(pollen.redFactor), 3)}, bleu ×${round(Number(pollen.blueFactor), 3)}${sys("beegatherpollen") ? ` · Bee Gather Pollen en jeu ${sys("beegatherpollen")} (calcul ×${round(Number(pollen.beeGatherPollenFactor), 3)})` : ""}.`
            : `In-game pollen: ${[sys("pollen") && `global ${sys("pollen")}`, sys("whitepollen") && `white ${sys("whitepollen")}`, sys("redpollen") && `red ${sys("redpollen")}`, sys("bluepollen") && `blue ${sys("bluepollen")}`].filter(Boolean).join(" · ")} · calculation: global ×${round(Number(pollen.globalFactor), 3)}, white ×${round(Number(pollen.whiteFactor), 3)}, red ×${round(Number(pollen.redFactor), 3)}, blue ×${round(Number(pollen.blueFactor), 3)}.`,
        );
      }
      if (sys("convertrate") || sys("honeyperpollen")) {
        cmp.push(
          fr
            ? `Conversion en jeu : Convert Rate ${sys("convertrate") ?? "?"} · à la ruche ${sys("convertrateathive") ?? "?"} · instantanée ${sys("instantconversion") ?? "?"}${sys("effectiveinstantconv") ? ` (effective ${sys("effectiveinstantconv")})` : ""} · HPP ${sys("honeyperpollen") ?? "?"}${sys("honeyathive") ? ` · Honey at Hive ${sys("honeyathive")}` : ""} · calcul : Convert Rate ×${round(Number(conv.convertRateFactor), 3)}, à la ruche ×${round(Number(conv.atHiveMultiplier), 3)}, instantanée ${round(Number(conv.instantConversionPct), 1)} %, HPP ${round(Number(conv.honeyPerPollenPct), 1)} %.`
            : `In-game conversion: Convert Rate ${sys("convertrate") ?? "?"} · at hive ${sys("convertrateathive") ?? "?"} · instant ${sys("instantconversion") ?? "?"}${sys("effectiveinstantconv") ? ` (effective ${sys("effectiveinstantconv")})` : ""} · HPP ${sys("honeyperpollen") ?? "?"} · calculation: Convert Rate ×${round(Number(conv.convertRateFactor), 3)}, at hive ×${round(Number(conv.atHiveMultiplier), 3)}, instant ${round(Number(conv.instantConversionPct), 1)} %, HPP ${round(Number(conv.honeyPerPollenPct), 1)} %.`,
        );
      }
      if (sys("criticalchance") || sys("criticalpower")) {
        cmp.push(
          fr
            ? `Critiques en jeu : chance ${sys("criticalchance") ?? "?"} · puissance ${sys("criticalpower") ?? "?"} · Super-Crit ${sys("supercritchance") ?? "?"} / ${sys("supercritpower") ?? "?"} · calcul : ${round(Number(combat.criticalChancePct), 1)} % / ${round(Number(combat.criticalPowerPct), 1)} % (Super-Crit ${round(Number(combat.superCritChancePct), 1)} % / ${round(Number(combat.superCritPowerPct), 1)} %).`
            : `In-game criticals: chance ${sys("criticalchance") ?? "?"} · power ${sys("criticalpower") ?? "?"} · Super-Crit ${sys("supercritchance") ?? "?"} / ${sys("supercritpower") ?? "?"} · calculation: ${round(Number(combat.criticalChancePct), 1)} % / ${round(Number(combat.criticalPowerPct), 1)} % (Super-Crit ${round(Number(combat.superCritChancePct), 1)} % / ${round(Number(combat.superCritPowerPct), 1)} %).`,
        );
      }
      if (sys("beemovespeed") || sys("beeabilityrate") || sys("lootluck") || sys("goo") || sys("attackmultiplier") || sys("defense")) {
        cmp.push(
          fr
            ? `Autres en jeu : vitesse abeilles ${sys("beemovespeed") ?? "?"} · taux de capacités ${sys("beeabilityrate") ?? "?"} · Loot Luck ${sys("lootluck") ?? "?"} · Goo ${sys("goo") ?? "?"} · Attack Multiplier ${sys("attackmultiplier") ?? "?"} · Défense ${sys("defense") ?? "?"} · calcul : vitesse abeilles ${round(Number(utility.beeMovespeedPct), 1)} %, taux de capacités +${round(Number(utility.abilityRatePct), 1)} %, Loot Luck ${round(Number(combat.lootLuckPct), 1)} %, Goo ${round(Number(utility.gooPct), 1)} %, attaque ×${round(Number(combat.attackMultiplier), 3)}, défense ${round(Number(combat.defensePct), 1)} %.`
            : `Other stats in game: bee movespeed ${sys("beemovespeed") ?? "?"} · ability rate ${sys("beeabilityrate") ?? "?"} · Loot Luck ${sys("lootluck") ?? "?"} · Goo ${sys("goo") ?? "?"} · Attack Multiplier ${sys("attackmultiplier") ?? "?"} · Defense ${sys("defense") ?? "?"} · calculation: bee movespeed ${round(Number(utility.beeMovespeedPct), 1)} %, ability rate +${round(Number(utility.abilityRatePct), 1)} %, Loot Luck ${round(Number(combat.lootLuckPct), 1)} %, Goo ${round(Number(utility.gooPct), 1)} %, attack ×${round(Number(combat.attackMultiplier), 3)}, defense ${round(Number(combat.defensePct), 1)} %.`,
        );
      }
      if (cmp.length > 0) {
        lines.push("", fr ? "**Stats en jeu (System Page, font foi) vs calcul ruche + stuff :**" : "**In-game stats (System Page, authoritative) vs hive + gear calculation:**");
        for (const c of cmp) lines.push(`- ${c}`);
        lines.push(
          fr
            ? "- La System Page inclut toutes les sources (amulettes, beequips, mutations, buffs, badges) ; le calcul ne couvre que la ruche + le stuff du snapshot : les écarts sont attendus, les valeurs en jeu font foi."
            : "- The System Page includes every source (amulets, beequips, mutations, buffs, badges); the calculation only covers the hive + gear from the snapshot: differences are expected, in-game values are authoritative.",
        );
      }
    }

    // Forces
    const strengths: string[] = [];
    const sysMove = sysPct("beemovespeed");
    const sysAbility = sysPct("beeabilityrate");
    const colorFactors: { key: string; factor: number; count: number }[] = [
      { key: "Red", factor: Number(pollen.redFactor), count: colorCounts.Red ?? 0 },
      { key: "White", factor: Number(pollen.whiteFactor), count: colorCounts.White ?? 0 },
      { key: "Blue", factor: Number(pollen.blueFactor), count: colorCounts.Blue ?? 0 },
    ];
    const withBees = colorFactors.filter((c) => c.count > 0);
    const bestColor = [...withBees].sort((a, b) => b.factor - a.factor)[0];
    const worstColor = [...withBees].sort((a, b) => a.factor - b.factor)[0];
    if (bestColor) {
      const dominant = colorCounts.Red !== undefined && bestColor.key === "Red";
      strengths.push(
        fr
          ? `Pollen ${pollenColor[bestColor.key] ?? colorLabel(bestColor.key, false)} ×${round(bestColor.factor, 3)} (${bestColor.count} abeille(s) ${colorLabel(bestColor.key, true)})${dominant ? " — couleur dominante et la plus boostée" : ""}.`
          : `${colorLabel(bestColor.key, false)} pollen ×${round(bestColor.factor, 3)} (${bestColor.count} ${colorLabel(bestColor.key, true)} bee(s)).`,
      );
    }
    if (Number(conv.convertRateFactor) >= 3 || Number(conv.instantConversionPct) >= 10) {
      strengths.push(
        fr
          ? `Conversion solide : Convert Rate ×${round(Number(conv.convertRateFactor), 3)}, ${round(Number(conv.instantConversionPct), 1)} % d'instantanée, Honey Per Pollen ${round(Number(conv.honeyPerPollenPct), 1)} %.`
          : `Solid conversion: Convert Rate ×${round(Number(conv.convertRateFactor), 3)}, ${round(Number(conv.instantConversionPct), 1)} % instant, Honey Per Pollen ${round(Number(conv.honeyPerPollenPct), 1)} %.`,
      );
    }
    if (Number(combat.criticalPowerPct) >= 250 || Number(combat.defensePct) >= 40) {
      strengths.push(
        fr
          ? `Combat : Critical Power ${round(Number(combat.criticalPowerPct), 1)} %, Critical Chance ${round(Number(combat.criticalChancePct), 1)} %, Défense ${round(Number(combat.defensePct), 1)} %.`
          : `Combat: Critical Power ${round(Number(combat.criticalPowerPct), 1)} %, Critical Chance ${round(Number(combat.criticalChancePct), 1)} %, Defense ${round(Number(combat.defensePct), 1)} %.`,
      );
    }
    if ((sysMove ?? 0) >= 100 || (sysAbility ?? 0) >= 100) {
      strengths.push(
        fr
          ? `En jeu (System Page) : vitesse des abeilles ${sys("beemovespeed") ?? "?"}${sysAbility !== undefined ? `, taux de capacités ${sys("beeabilityrate")}` : ""}.`
          : `In game (System Page): bee movespeed ${sys("beemovespeed") ?? "?"}${sysAbility !== undefined ? `, ability rate ${sys("beeabilityrate")}` : ""}.`,
      );
    }
    if (combos.length > 0) {
      strengths.push(
        fr
          ? `${combos.length} Hive Combos actifs : ${combos.map((c) => c.combo.name).join(", ")}.`
          : `${combos.length} active Hive Combos: ${combos.map((c) => c.combo.name).join(", ")}.`,
      );
    }
    const topBees = [...beesInfo].sort((a, b) => Number(b.effectiveGatherPerSecond) - Number(a.effectiveGatherPerSecond)).slice(0, 3);
    if (topBees.length > 0) {
      strengths.push(
        fr
          ? `Meilleures collectrices dans le champ : ${topBees.map((b) => `${b.name}${b.gifted ? " Gifted" : ""} ${fmtNum(Number(b.effectiveGatherPerSecond))}/s`).join(", ")}.`
          : `Top gatherers in the field: ${topBees.map((b) => `${b.name}${b.gifted ? " Gifted" : ""} ${fmtNum(Number(b.effectiveGatherPerSecond))}/s`).join(", ")}.`,
      );
    }
    lines.push("", fr ? "**Points forts :**" : "**Strengths:**");
    for (const x of strengths) lines.push(`- ${x}`);

    // Faiblesses
    const weaknesses: string[] = [];
    if (worstColor && bestColor && worstColor.factor > 0 && worstColor.factor < bestColor.factor * 0.6) {
      weaknesses.push(
        fr
          ? `Pollen ${pollenColor[worstColor.key] ?? colorLabel(worstColor.key, false)} ×${round(worstColor.factor, 3)} seulement (${worstColor.count} abeille(s) ${colorLabel(worstColor.key, true)}) : les champs ${champColor[worstColor.key] ?? colorLabel(worstColor.key, true)} ne sont pas votre cible.`
          : `${colorLabel(worstColor.key, false)} pollen only ×${round(worstColor.factor, 3)} (${worstColor.count} ${colorLabel(worstColor.key, true)} bee(s)): ${colorLabel(worstColor.key, false)} fields are not your target.`,
      );
    }
    const negativeEffects = combos.flatMap((c) => (c.combo.effects ?? []).filter((e) => /^\s*-\s*\d/.test(e)).map((e) => `${c.combo.name} : ${e}`));
    if (negativeEffects.length > 0) {
      weaknesses.push(`${fr ? "Effets négatifs des combos actifs" : "Negative active combo effects"} : ${negativeEffects.join(" · ")}.`);
    }
    if (Number(utility.beeMovespeedPct) <= 0 && Number(utility.abilityRatePct) <= 0 && sysMove === undefined && sysAbility === undefined) {
      weaknesses.push(
        fr
          ? "Vitesse des abeilles 0 % et taux de capacités +0 % dans la ruche calculée : aucun bonus de ces deux stats."
          : "Bee movespeed 0 % and ability rate +0 % in the calculated hive: no bonus on either stat.",
      );
    }
    const nonGifted = [...typeStats.values()].reduce((a, t) => a + (t.total - t.gifted), 0);
    const noGiftedTypes = [...typeStats.values()].filter((t) => t.gifted === 0).map((t) => t.name);
    const giftedDuplicates = [...typeStats.values()].filter((t) => t.gifted > 1).map((t) => `${t.name} ×${t.gifted}`);
    if (nonGifted > 0) {
      weaknesses.push(
        fr
          ? `${nonGifted} abeille(s) non Gifted${noGiftedTypes.length ? ` — type(s) sans aucun Gifted : ${noGiftedTypes.join(", ")}` : ""}.`
          : `${nonGifted} non-Gifted bee(s)${noGiftedTypes.length ? ` — type(s) with no Gifted copy: ${noGiftedTypes.join(", ")}` : ""}.`,
      );
    }
    if (giftedDuplicates.length > 0) {
      weaknesses.push(
        fr
          ? `Bonus Gifted en double (compté une seule fois par type) : ${giftedDuplicates.join(", ")}.`
          : `Duplicate Gifted bonuses (only counted once per type): ${giftedDuplicates.join(", ")}.`,
      );
    }
    lines.push("", fr ? "**Points faibles :**" : "**Weaknesses:**");
    for (const x of weaknesses) lines.push(`- ${x}`);

    // Prochaines étapes : uniquement des manques de données réels ou des constats ci-dessus
    const next: string[] = [];
    const snapInfo = req.playerSnapshot!;
    if ((snapInfo.notes ?? []).some((n) => /syst[eè]me|system/i.test(n))) {
      next.push(
        fr
          ? "Le menu Système était vide : ouvrez l'onglet System (engrenage), puis relancez le script pour capturer les stats détaillées du jeu et vérifier les chiffres."
          : "The System menu was empty: open the System tab (gear icon) and run the script again to capture the in-game detailed stats and cross-check the figures.",
      );
    }
    if ((snapInfo.mutationFamilies ?? []).length > 0) {
      next.push(
        fr
          ? `${snapInfo.mutationFamilies!.length} mutation(s) sont détectées par la couleur mais sans valeur : elles ne sont pas dans le calcul. Donnez leur valeur (ex. « Fuzzy (3,1) attack +2 ») pour les injecter.`
          : `${snapInfo.mutationFamilies!.length} mutation(s) were detected by colour but without a value: they are not in the calculation. Give their values (e.g. "Fuzzy (3,1) attack +2") to include them.`,
      );
    }
    if ((snapInfo.beequips ?? []).length > 0) {
      next.push(
        fr
          ? `${snapInfo.beequips!.length} beequip(s) sont listés (${snapInfo.beequips!.map((b) => b.name).join(", ")}) mais le calculateur ne modélise pas leurs statistiques : ils ne sont pas dans les chiffres.`
          : `${snapInfo.beequips!.length} beequip(s) are listed (${snapInfo.beequips!.map((b) => b.name).join(", ")}) but the calculator does not model their stats: they are not in the figures.`,
      );
    }
    if (noGiftedTypes.length > 0) {
      next.push(
        fr
          ? `Gifted en priorité (bonus de ruche encore absent) : ${noGiftedTypes.join(", ")}.`
          : `Gift priority (hive bonus still missing): ${noGiftedTypes.join(", ")}.`,
      );
    }
    if (!field && sysList.length > 0) {
      next.push(
        fr
          ? "Aucun champ détecté dans ce snapshot (CurrentZone absent) : le calcul est fait hors champ ; précise le champ dans ta question (ex. « dans Pepper Patch ») ou relance le script en jeu pour le capter."
          : "No field detected in this snapshot (CurrentZone missing): the calculation is done without a field; name the field in your question (e.g. \"in Pepper Patch\") or run the script again in game.",
      );
    }
    if (next.length > 0) {
      lines.push("", fr ? "**Prochaines étapes :**" : "**Next steps:**");
      for (const x of next) lines.push(`- ${x}`);
    }
    const assumptions = (Array.isArray(d.assumptions) ? d.assumptions : []) as string[];
    const warn = (Array.isArray(d.warnings) ? d.warnings : []) as string[];
    if (warn.length || assumptions.length) {
      lines.push("", `${ui.caveats} :`);
      for (const w of warn.slice(0, 6)) lines.push(`- ${w}`);
      for (const a of assumptions.slice(0, 3)) lines.push(`- ${a}`);
    }
    return done("calculate", lines.join("\n"));
  }

  // 7 ter. Amulettes du joueur (« et de mes amulettes ? »)
  const asksMyAmulets =
    /\bamulettes?\b/.test(text) &&
    /\b(mes|mon|ma|my|de mes|de mon)\b/.test(text) &&
    !findAmuletInMessage(services, message);
  if (asksMyAmulets) {
    const declared = req.playerAmulets?.trim();
    const amuletLines: string[] = [];
    if (declared) {
      amuletLines.push(fr ? "**Tes amulettes (déclarées dans ton profil) :**" : "**Your amulets (declared in your profile):**");
      amuletLines.push("");
      for (const l of declared.split(/\r?\n/).map((x) => x.trim()).filter(Boolean).slice(0, 30)) {
        amuletLines.push(`- ${l}`);
      }
      amuletLines.push("", fr
        ? "- Leurs bonus sont déjà comptés dans les totaux en jeu de la System Page ; le calcul ruche + stuff ne les modélise pas."
        : "- Their bonuses are already included in the in-game System Page totals; the hive + gear calculation does not model them.");
      amuletLines.push(fr
        ? "- Pour la fiche d'un type d'amulette (Moon, Ant, King Beetle, Shell, Stick Bug, Cog, Star…), nomme-la dans ta question."
        : "- For an amulet type sheet (Moon, Ant, King Beetle, Shell, Stick Bug, Cog, Star…), name it in your question.");
      return done("knowledge", amuletLines.join("\n"));
    }
    if (req.playerSnapshot) {
      const hasSystem = (req.playerSnapshot.systemStats ?? []).length > 0;
      amuletLines.push(
        fr
          ? "**Amulettes — non incluses dans le snapshot**"
          : "**Amulets — not included in the snapshot**",
      );
      amuletLines.push("", fr
        ? "Le script Lua lit la ruche, le stuff, le champ et la System Page, mais **pas tes amulettes** : elles ne sont pas exposées côté client dans une forme exploitable, et je ne vais pas inventer lesquelles tu possèdes."
        : "The Lua script reads the hive, gear, field and System Page, but **not your amulets**: they are not exposed client-side in a usable form, and I will not guess which ones you own.");
      amuletLines.push("", fr ? "**Ce que tu peux faire :**" : "**What you can do:**");
      amuletLines.push(fr
        ? "- Clique sur **Importer un snapshot** (barre du haut) → renseigne le champ **Amulettes** (nom exact + stats telles qu'affichées en jeu, ex. « Moon Amulet : +6% Honey Per Pollen, +180 000 Capacity ») → enregistre. Le chat les joindra automatiquement."
        : "- Click **Importer un snapshot** (top bar) → fill the **Amulets** field (exact name + stats as shown in game, e.g. \"Moon Amulet: +6% Honey Per Pollen, +180,000 Capacity\") → save. The chat attaches them automatically.");
      if (hasSystem) {
        amuletLines.push(fr
          ? "- En attendant : tes stats en jeu de la System Page **incluent déjà** les bonus de tes amulettes (capacité, HPP, pollen…) — ce sont les valeurs de référence."
          : "- Meanwhile: your in-game System Page stats **already include** your amulet bonuses (capacity, HPP, pollen…) — those are the reference values.");
      }
      return done("knowledge", amuletLines.join("\n"));
    }
    return done(
      "knowledge",
      fr
        ? "Je n'ai pas la liste de tes amulettes. Donne-moi leur nom exact et leurs stats telles qu'affichées en jeu (ou importe ton snapshot et renseigne le champ **Amulettes** de ton profil)."
        : "I don't have your amulet list. Give me their exact names and stats as shown in game (or import your snapshot and fill the **Amulets** field of your profile).",
    );
  }

  // 8. Calcul de ruche
  const beeMatchesAll = findBeesInMessage(services, message);
  const wantsCalc =
    /\b(calcule|calculer|calcul|compute|calculate|stats? (?:de|of|for)?\s*(?:ma|my|la|the)?\s*(?:ruche|hive)|capacite (?:de|of) (?:ma|la|my|the) (?:ruche|hive)|hive stats|my hive)\b/.test(text) ||
    (beeMatchesAll.length >= 2 && /\b(ruche|hive|pollen|capacite|capacity|stats?|field boost|boost)\b/.test(text));
  if (wantsCalc) {
    const fieldId = findFieldInMessage(services, message) ?? ctxField;
    const stacksMatch = text.match(/(\d)\s*(?:stacks?|stacks? de field boost|field boost)/) ?? text.match(/field boost\s*(?:x|×|\*)\s*(\d)/);
    const stacks = stacksMatch ? Number(stacksMatch[1]) : 0;
    let rawBees: Record<string, unknown>[];
    let sourceLabel: string;
    if (beeMatchesAll.length > 0) {
      rawBees = [];
      const globalLevel = parseLevel(message, 10);
      const globalGifted = /\bgifted?\b/.test(text);
      for (const m of beeMatchesAll) {
        for (let i = 0; i < m.count; i++) rawBees.push({ bee: m.id, gifted: globalGifted, level: globalLevel });
      }
      sourceLabel = fr ? "abeilles extraites du message" : "bees extracted from the message";
    } else {
      rawBees = contextToRawBees(ctxEntries);
      sourceLabel = fr ? "ruche chargée dans l'interface" : "hive loaded in the UI";
      if (req.playerSnapshot) {
        sourceLabel = fr ? "instantané du joueur — snapshot collé" : "player snapshot — pasted Lua data";
      }
    }
    if (rawBees.length === 0) {
      const k = retrieveKnowledge(services.db, "capacité capacité champ formules pollen", 2);
      retrieved.push(...k);
      const formatted = formatKnowledgeEntries(k, fr ? "fr" : "en" as Lang, 2);
      const lines = [
        fr
          ? "Il me manque la composition de la ruche : chargez-la dans le Hive Builder ou listez les abeilles (ex. « 3 music, 2 carpenter, 1 tabby gifted niveau 12 »). Je peux aussi vous donner les formules générales :"
          : "I am missing the hive composition: load it in the Hive Builder or list the bees (e.g. \"3 music, 2 carpenter, 1 tabby gifted level 12\"). I can also give the general formulas:",
        "",
      ];
      if (formatted) lines.push(formatted);
      return done("calculate", lines.join("\n"));
    }
    const call = executeTool(
      "calculate_hive",
      { bees: rawBees, ...(fieldId ? { fieldId } : {}), fieldBoostStacks: stacks },
      services,
      { ...req, context: { ...req.context, loadout: ctxLoadout, fieldId: ctxField } },
    );
    toolCalls.push(call);
    const d = record(call.data);
    if (d.error) return done("calculate", `${fr ? "Erreur" : "Error"} : ${d.error}`);
    const s = record(d.stats);
    const cap = record(s.capacity);
    const pollen = record(s.pollen);
    const conv = record(s.conversion);
    const combat = record(s.combat);
    const utility = record(s.utility);
    const field = d.field ? record(d.field) : null;
    const fcap = d.fieldCapacity ? record(d.fieldCapacity) : null;
    const boost = record(d.fieldBoost);
    const combos = (Array.isArray(s.activeCombos) ? s.activeCombos : []) as { combo: { name: string } }[];
    const bees = (Array.isArray(d.bees) ? d.bees : []) as Record<string, unknown>[];
    const lines: string[] = [];
    lines.push(
      fr
        ? `**Calcul de la ruche (${sourceLabel}) : ${s.beeCount} abeille(s), dont ${s.giftedCount} Gifted (${s.uniqueGiftedTypes} type(s) Gifted unique(s)).**`
        : `**Hive calculation (${sourceLabel}): ${s.beeCount} bee(s), ${s.giftedCount} Gifted (${s.uniqueGiftedTypes} unique Gifted type(s)).**`,
    );
    lines.push("");
    lines.push(`- **${fr ? "Capacité de base" : "Base capacity"}** : ${fmtNum(Number(cap.total), 0)} (${fr ? "multiplicateur" : "multiplier"} ×${round(Number(cap.multiplier), 3)}${Number(cap.base) > 0 ? `; ${fr ? "base sac" : "bag base"} ${fmtNum(Number(cap.base), 0)}` : ""})`);
    if (field && fcap) {
      lines.push(`- **${fr ? "Capacité dans" : "Capacity in"} ${field.name}** : ${fmtNum(Number(fcap.effectiveCapacity), 0)} (${fr ? "bonus couleur" : "color bonus"} +${round(Number(fcap.colorBonusPct), 1)} %, ${fr ? "bonus champ" : "field bonus"} +${round(Number(fcap.fieldBonusPct), 1)} %)`);
      lines.push(`- **${fr ? "Field Boost" : "Field Boost"}** : ${boost.stacks} stack(s) → pollen ×${round(Number(boost.factor), 2)}`);
    }
    lines.push(`- **${fr ? "Pollen" : "Pollen"}** : ${fr ? "global" : "global"} ×${round(Number(pollen.globalFactor), 3)} · ${fr ? "blanc" : "white"} ×${round(Number(pollen.whiteFactor), 3)} · ${fr ? "rouge" : "red"} ×${round(Number(pollen.redFactor), 3)} · ${fr ? "bleu" : "blue"} ×${round(Number(pollen.blueFactor), 3)}${field ? ` · ${fr ? "dans le champ" : "in field"} ×${round(Number(d.fieldPollenFactor), 3)}` : ""}`);
    lines.push(`- **${fr ? "Conversion" : "Conversion"}** : Convert Rate ×${round(Number(conv.convertRateFactor), 3)} (${fr ? "bleu" : "blue"} ×${round(Number(conv.blueConvertRateFactor), 3)}, ${fr ? "rouge" : "red"} ×${round(Number(conv.redConvertRateFactor), 3)}) · ${fr ? "à la ruche" : "at hive"} ×${round(Number(conv.atHiveMultiplier), 3)} · ${fr ? "instantanée" : "instant"} ${round(Number(conv.instantConversionPct), 1)} % · Honey Per Pollen ${round(Number(conv.honeyPerPollenPct), 1)} %`);
    lines.push(`- **${fr ? "Combat" : "Combat"}** : ${fr ? "multiplicateur d'attaque" : "attack multiplier"} ×${round(Number(combat.attackMultiplier), 3)} · ${fr ? "attaque plate" : "flat bee attack"} +${fmtNum(Number(combat.beeAttackFlat))} · Critical Chance ${round(Number(combat.criticalChancePct), 1)} % · Critical Power ${round(Number(combat.criticalPowerPct), 1)} % · ${fr ? "Défense" : "Defense"} ${round(Number(combat.defensePct), 1)} %`);
    lines.push(`- **${fr ? "Utilitaires" : "Utility"}** : ${fr ? "vitesse abeilles" : "bee movespeed"} ${round(Number(utility.beeMovespeedPct), 1)} % · ${fr ? "vitesse joueur" : "player movespeed"} ×${round(Number(utility.playerMovespeedMultiplier), 3)} · ${fr ? "taux de capacités" : "ability rate"} +${round(Number(utility.abilityRatePct), 1)} %`);
    lines.push(`- **Hive Combos (${combos.length})** : ${combos.map((c) => c.combo.name).join(", ") || (fr ? "aucun" : "none")}`);
    if (bees.length > 0) {
      lines.push("", fr ? "**Meilleures abeilles (collecte effective/s dans le champ) :**" : "**Top bees (effective gather/s in the field):**");
      const top = [...bees].sort((a, b) => Number(b.effectiveGatherPerSecond) - Number(a.effectiveGatherPerSecond)).slice(0, 5);
      for (const b of top) {
        lines.push(`- ${b.name} (${fr ? "niv." : "lvl"} ${b.level}${b.gifted ? ", Gifted" : ""}) : ${fmtNum(Number(b.effectiveGatherPerSecond))}/s · ${fr ? "conversion/s" : "convert/s"} ${fmtNum(Number(b.convertPerSecond))} · ${fr ? "attaque" : "attack"} ${fmtNum(Number(b.attack))}`);
      }
    }
    const warn = (Array.isArray(d.warnings) ? d.warnings : []) as string[];
    if (warn.length) {
      lines.push("", `${ui.warnings} :`);
      for (const w of warn) lines.push(`- ${w}`);
    }
    const assumptions = (Array.isArray(d.assumptions) ? d.assumptions : []) as string[];
    if (assumptions.length) {
      lines.push("", `${ui.assumptions} :`);
      for (const a of assumptions.slice(0, 6)) lines.push(`- ${a}`);
    }
    if (beeMatchesAll.length === 0 && ctxEntries.length > 0) {
      const levels = new Set(ctxEntries.map((c) => c.level ?? 1));
      const levelsOrigin = req.playerSnapshot ? (fr ? "issus du snapshot" : "from the snapshot") : fr ? "issus du Hive Builder" : "from the Hive Builder";
      if (levels.size > 0) lines.push("", fr ? `- Niveaux utilisés : ${[...levels].join(", ")} (${levelsOrigin}).` : `- Levels used: ${[...levels].join(", ")} (${levelsOrigin}).`);
    }
    return done("calculate", lines.join("\n"));
  }

  // 9. Fiche d'entité précise
  const amuletId = findAmuletInMessage(services, message);
  const comboId = findComboInMessage(services, message);
  const equipmentId = eqInMsg;
  const beeMatch = findBeesInMessage(services, message)[0];
  const fieldIdInMsg = findFieldInMessage(services, message);
  if (amuletId || comboId || equipmentId || (beeMatch && !/\b(comment|how|pourquoi|why|quand|when|formule|formula)\b/.test(text)) || (fieldIdInMsg && /\b(champ|field)\b/.test(text) && !/\b(quete|quest|optimis|optimize|calcule|calculate)\b/.test(text))) {
    const lookupArgs: Record<string, unknown> | null = amuletId
      ? { type: "amulet", name: amuletId }
      : comboId
        ? { type: "combo", name: comboId }
        : equipmentId
          ? { type: "equipment", name: equipmentId }
          : beeMatch
            ? { type: "bee", name: beeMatch.id }
            : fieldIdInMsg
              ? { type: "field", name: fieldIdInMsg }
              : null;
    if (lookupArgs) {
      const call = executeTool("lookup_entity", lookupArgs, services, req);
      toolCalls.push(call);
      const d = record(call.data);
      if (d.error) return done("lookup", `${fr ? "Recherche" : "Lookup"} : ${call.summary}`);
      const type = String(lookupArgs.type);
      const lines: string[] = [];
      if (type === "bee") {
        const name = String(d.name);
        const gift = String(d.giftedHiveBonus ?? "");
        lines.push(`**${name} — ${d.rarity}, ${d.color}${d.event ? " (Event)" : ""}.**`);
        lines.push("");
        lines.push(`- ${fr ? "Niveau 1" : "Level 1"} : ${fr ? "collecte" : "gather"} ${d.gatherAmount}/${d.gatherSeconds}s · ${fr ? "conversion" : "convert"} ${d.convertAmount}/${d.convertSeconds}s · ${fr ? "énergie" : "energy"} ${d.energy} · ${fr ? "vitesse" : "speed"} ${d.speed} · ${fr ? "attaque" : "attack"} ${d.attack}`);
        lines.push(`- Gifted Hive Bonus : ${gift || (fr ? "aucun" : "none")}`);
        const abilities = (Array.isArray(d.abilities) ? d.abilities : []) as (string | { name?: string; description?: string })[];
        if (abilities.length) {
          lines.push(`- ${fr ? "Capacités" : "Abilities"} :`);
          for (const a of abilities.slice(0, 4)) {
            if (typeof a === "string") lines.push(`  - ${a}`);
            else lines.push(`  - ${a.name ?? ""}${a.description ? ` — ${a.description}` : ""}`);
          }
        }
        if (d.favoriteTreat) lines.push(`- ${fr ? "Friandise préférée" : "Favorite treat"} : ${Array.isArray(d.favoriteTreat) ? d.favoriteTreat.join(", ") : d.favoriteTreat}`);
        if (Array.isArray(d.likes) && d.likes.length) lines.push(`- ${fr ? "Aime" : "Likes"} : ${d.likes.join(", ")}`);
        if (Array.isArray(d.dislikes) && d.dislikes.length) lines.push(`- ${fr ? "Déteste" : "Dislikes"} : ${d.dislikes.join(", ")}`);
        if (d.obtain) lines.push(`- ${fr ? "Obtention" : "Obtaining"} : ${String(Array.isArray(d.obtain) ? d.obtain.join(" ; ") : d.obtain).slice(0, 280)}${String(d.obtain).length > 280 ? "…" : ""}`);
        lines.push(`- ${fr ? "Vérifié le" : "Verified"} : ${d.wikiUpdated ?? "—"} · ${fr ? "source" : "source"} : ${d.source}`);
        lines.push("", fr ? "Pour ses statistiques à un niveau précis dans votre ruche, demandez « calcule ma ruche » ou utilisez le Stats Calculator." : "For its stats at a specific level in your hive, ask \"calculate my hive\" or use the Stats Calculator.");
      } else if (type === "equipment") {
        lines.push(`**${d.name} — ${d.category}${d.slotDetail ? ` (${d.slotDetail})` : ""}.**`);
        lines.push("");
        const stats = (Array.isArray(d.stats) ? d.stats : []) as string[];
        for (const st of stats.slice(0, 12)) lines.push(`- ${st}`);
        const passives = (Array.isArray(d.passives) ? d.passives : []) as { name?: string; description?: string }[];
        for (const p of passives.slice(0, 4)) lines.push(`- ${fr ? "Passif" : "Passive"} : ${p.name ?? ""}${p.description ? ` — ${p.description}` : ""}`);
        if (Array.isArray(d.costRaw) && d.costRaw.length) lines.push(`- ${fr ? "Coût affiché" : "Listed cost"} : ${d.costRaw.join(" ; ")}`);
        if (Array.isArray(d.requirements) && d.requirements.length) lines.push(`- ${fr ? "Exigences" : "Requirements"} : ${d.requirements.join(" ; ")}`);
        lines.push(`- ${fr ? "Vérifié le" : "Verified"} : ${d.verifiedAt ?? "—"} · ${fr ? "source" : "source"} : ${d.url ?? d.source}`);
        lines.push("", fr ? "Demandez « combien coûte " + d.name + " ? » pour le plan de ressources complet." : "Ask \"how much does " + d.name + " cost?\" for the full resource plan.");
      } else if (type === "combo") {
        lines.push(`**${d.name} — ${fr ? "groupe" : "group"} ${d.group}, ${d.size} ${fr ? "abeilles" : "bees"}, ${fr ? "forme" : "shape"} ${record(d.shape).cols}×${record(d.shape).rows}${d.needsGifted ? ", Gifted " + (fr ? "requis" : "required") : ""}${d.mutation ? `, mutation ${d.mutation}` : ""}.**`);
        lines.push("");
        const fx = (Array.isArray(d.effects) ? d.effects : []) as string[];
        for (const e of fx) lines.push(`- ${e}`);
        const slots = (Array.isArray(d.slots) ? d.slots : []) as { c: number; r: number; bee: string; gifted?: boolean }[];
        if (slots.length) lines.push(`- ${fr ? "Disposition (c = colonne, r = ligne)" : "Layout (c = column, r = row)"} : ${slots.map((s) => `${s.bee}${s.gifted ? " (G)" : ""} @ ${s.c},${s.r}`).join(" · ")}`);
        const reward = d.reward ? record(d.reward) : null;
        if (reward) lines.push(`- ${fr ? "Récompense" : "Reward"} : ${reward.amount} ${reward.item}`);
        lines.push(`- ${fr ? "Statut" : "Status"} : ${d.status ?? "expérimental"} · ${fr ? "source" : "source"} : ${d.source ?? "BSSMeta"}`);
        lines.push("", fr ? "Les Hive Combos BSSMeta ne sont pas testés en jeu (statut expérimental) ; la détection utilise les positions exactes sans miroir." : "BSSMeta Hive Combos are not tested in game (experimental); detection uses exact positions without mirroring.");
      } else if (type === "field") {
        const shares = record(d.colorShares);
        lines.push(`**${d.name} — ${d.access === "special" ? (fr ? "champ spécial" : "special field") : (fr ? "champ normal" : "normal field")}.**`);
        lines.push("");
        lines.push(`- ${fr ? "Couleurs" : "Colors"} : ${fr ? "blanc" : "white"} ${Math.round(Number(shares.white) * 100)} % · ${fr ? "rouge" : "red"} ${Math.round(Number(shares.red) * 100)} % · ${fr ? "bleu" : "blue"} ${Math.round(Number(shares.blue) * 100)} %`);
        lines.push(`- ${fr ? "Abeilles requises" : "Bees required"} : ${d.beesRequired} (${d.requirementLabel})`);
        if (d.hiveFit) lines.push(`- ${fr ? "Orientation" : "Hive fit"} : ${d.hiveFit}`);
        lines.push(`- ${fr ? "Vérifié le" : "Verified"} : ${d.verifiedAt} · ${fr ? "source" : "source"} : ${d.source}`);
        lines.push("", fr ? "Pour la capacité et le pollen dans ce champ, chargez-le dans le Hive Builder puis demandez « calcule ma ruche »." : "For capacity and pollen in this field, load it in the Hive Builder then ask \"calculate my hive\".");
      } else if (type === "amulet") {
        lines.push(`**${d.name}.**`);
        lines.push("");
        if (d.description) lines.push(String(d.description));
        if (Array.isArray(d.lines)) {
          for (const l of d.lines as { stat?: string; range?: string }[]) lines.push(`- ${l.stat} : ${l.range}`);
        }
        if (d.quality) lines.push(`- ${fr ? "Qualité" : "Quality"} : ${typeof d.quality === "string" ? d.quality : JSON.stringify(d.quality)}`);
        if (d.obtain) lines.push(`- ${fr ? "Obtention" : "Obtaining"} : ${typeof d.obtain === "string" ? d.obtain : Array.isArray(d.obtain) ? d.obtain.join(" ; ") : ""}`);
        if (d.communityTip) lines.push(`- ${fr ? "Conseil communautaire (expérimental)" : "Community tip (experimental)"} : ${d.communityTip}`);
        lines.push(`- ${fr ? "Vérifié le" : "Verified"} : ${d.reviewedFor ?? d.verifiedAt ?? "—"}`);
      } else {
        lines.push(`**${d.name}.**`);
        if (Array.isArray(d.tiers)) for (const t of (d.tiers as { name: string }[]).slice(0, 6)) lines.push(`- ${t.name}`);
      }
      return done("lookup", lines.join("\n"));
    }
  }

  // 10. Base de connaissances (RAG)
  let query = message;
  const history = req.history ?? [];
  const lastUser = [...history].reverse().find((m) => m.role === "user");
  if (lastUser && tokenize(message).length <= 2) query = `${lastUser.content} ${message}`;
  const kb = retrieveKnowledge(services.db, query, 4);
  retrieved.push(...kb);
  const lines: string[] = [];
  if (kb.length === 0) {
    lines.push(
      fr
        ? "Je n'ai trouvé aucune entrée correspondante dans la base de connaissances. Reformulez avec un terme du jeu (abeille, équipement, champ, mécanique) ou précisez votre question ; je préfère ne rien inventer plutôt que de donner une valeur non sourcée."
        : "I could not find a matching entry in the knowledge base. Rephrase using an in-game term (bee, item, field, mechanic) or clarify your question; I would rather not invent a value than give an unsourced one.",
    );
    return done("knowledge", lines.join("\n"));
  }
  const top = kb[0].score;
  const selected = kb.filter((r, i) => i === 0 || (i < 3 && r.score >= top * 0.55)).slice(0, 3);
  lines.push(formatKnowledgeEntries(selected, lang, 3));
  const risky = selected.filter((r) => r.entry.status !== "confirmé" || r.entry.confidence !== "élevée");
  const caveat: string[] = [];
  if (risky.length) {
    caveat.push(
      fr
        ? `Attention : ${risky.map((r) => `${r.entry.name} (${r.entry.status}, confiance ${r.entry.confidence})`).join(" ; ")} — ces éléments ne sont pas des faits confirmés à confiance élevée.`
        : `Caution: ${risky.map((r) => `${r.entry.name} (${r.entry.status}, confidence ${r.entry.confidence})`).join("; ")} — these are not confirmed high-confidence facts.`,
    );
  }
  if (selected.some((r) => /niveau|level/.test(`${r.entry.id} ${r.entry.tags.join(" ")}`))) {
    caveat.push(
      fr
        ? "Collecte par niveau : +5 % confirmé (page Bond du 17 déc. 2026 ; BSSwiki Bond du 28 déc. 2026 : valeur réduite de +10 % à +5 % le 5 avril 2019). La page Stats du 5 déc. 2026 indique encore +10 % : c'est l'ancienne valeur, non suivie par le moteur."
        : "Gather per level: +5% confirmed (Bond page, Dec 17, 2026; BSSwiki Bond, Dec 28, 2026: reduced from +10% to +5% on April 5, 2019). The Dec 5, 2026 Stats page still says +10%: that is the outdated value and the engine does not follow it.",
    );
  }
  if (caveat.length) {
    lines.push("", `${ui.caveats} :`);
    for (const c of caveat) lines.push(`- ${c}`);
  }
  if (kb.length > selected.length) {
    const others = kb.slice(selected.length).map((r) => r.entry.name);
    lines.push("", fr ? `Autres entrées liées : ${others.join(", ")}.` : `Other related entries: ${others.join(", ")}.`);
  }
  if (/\b(comment|how|pourquoi|why|formule|formula|quand|when|which|quel|quelle)\b/.test(text) && selected.length === 1 && selected[0].entry.howItWorks === "") {
    warnings.push(fr ? "L'entrée ne détaille pas le fonctionnement : la réponse peut être incomplète." : "The entry does not detail how it works: the answer may be incomplete.");
  }
  return done("knowledge", lines.join("\n"));
}

function REFERENCE_FIELD_ID(color: HiveColor): string {
  switch (color) {
    case "Blue":
      return "pine-tree-forest";
    case "Red":
      return "pepper-patch";
    case "White":
      return "coconut";
    default:
      return "clover";
  }
}

// ---------------------------------------------------------------------------
// Agent LLM (tool calling, compatible OpenAI)
// ---------------------------------------------------------------------------

async function runLlmAgent(services: AppServices, req: ChatRequest, config: AppConfig, lang: Lang): Promise<ChatResponse> {
  const messages: LlmMessage[] = [
    { role: "system", content: buildSystemPrompt(services, req, lang) },
  ];
  for (const m of (req.history ?? []).slice(-8)) {
    messages.push({ role: m.role, content: m.content });
  }
  messages.push({ role: "user", content: req.message });

  const toolCalls: ChatToolCall[] = [];
  let finalContent: string | null = null;
  const maxSteps = Math.max(2, config.llm.maxSteps ?? 12);
  const deadline = Date.now() + (config.llm.loopTimeoutMs ?? 45000);
  let steps = 0;

  for (let i = 0; i < maxSteps; i++) {
    const remaining = deadline - Date.now();
    if (remaining < 3500) break;
    // Dernier tour ou peu de temps restant : on retire les outils pour forcer une réponse en texte.
    const lastChance = i === maxSteps - 1 || remaining < 12000;
    const reply = await chatCompletion(config.llm, messages, lastChance ? undefined : AGENT_TOOLS, {
      timeoutMs: Math.min(config.llm.timeoutMs, remaining),
    });
    steps++;
    if (!lastChance && reply.tool_calls && reply.tool_calls.length > 0) {
      messages.push({ role: "assistant", content: reply.content ?? null, tool_calls: reply.tool_calls });
      for (const tc of reply.tool_calls) {
        const name = tc.function.name;
        const call = executeTool(name, tc.function.arguments, services, req);
        toolCalls.push(call);
        messages.push({
          role: "tool",
          tool_call_id: tc.id,
          name,
          content: JSON.stringify({ summary: call.summary, data: compactToolDataForLlm(name, call.data) }),
        });
      }
      continue;
    }
    finalContent = reply.content ?? "";
    if (finalContent.trim()) break;
    messages.push({
      role: "user",
      content: lang === "fr" ? "Réponds maintenant en texte, sans appel d'outil." : "Now answer in text, without calling tools.",
    });
  }

  // Budget épuisé ou réponse vide : on force une dernière conclusion en texte sans outils.
  if ((!finalContent || !finalContent.trim()) && Date.now() < deadline - 2500) {
    try {
      const reply = await chatCompletion(config.llm, messages, undefined, {
        timeoutMs: Math.min(config.llm.timeoutMs, deadline - Date.now()),
      });
      if (reply.content && reply.content.trim()) finalContent = reply.content;
    } catch {
      /* le repli déterministe prendra le relais */
    }
  }
  if (!finalContent || !finalContent.trim()) {
    throw new Error(
      lang === "fr"
        ? `le modèle n'a pas conclu dans le budget imparti (${steps} étape(s), ${toolCalls.length} outil(s))`
        : `the model did not conclude within the budget (${steps} step(s), ${toolCalls.length} tool(s))`,
    );
  }

  // Récupération de connaissances pour la traçabilité des sources, même si le LLM n'a pas appelé search_knowledge.
  const retrieved = toolCalls.some((c) => c.tool === "search_knowledge")
    ? []
    : retrieveKnowledge(services.db, req.message, 4).slice(0, 4);
  const sources = collectSources(services, toolCalls, retrieved);
  const answer = finalContent.trim();
  const intent = guessIntentFromCalls(toolCalls);
  const warnings: string[] = [];
  const known = toolCalls.some((c) => c.tool === "search_knowledge" && Array.isArray(c.data) && c.data.length > 0);
  if (!known && sources.length === 0) {
    warnings.push(
      lang === "fr"
        ? "Aucune connaissance de la base n'a été consultée par le modèle : vérifiez la réponse ou activez le mode déterministe."
        : "The model did not consult the knowledge base: verify the answer or use deterministic mode.",
    );
  }
  return {
    answer,
    language: lang,
    mode: "llm",
    model: config.llm.model,
    intent,
    sources,
    retrieved: retrieved.map((r) => ({ id: r.entry.id, name: r.entry.name, score: r.score })),
    toolCalls,
    suggestions: suggestionsFor(intent, lang),
    warnings,
  };
}

function guessIntentFromCalls(calls: ChatToolCall[]): string {
  const last = calls[calls.length - 1];
  if (!last) return "knowledge";
  switch (last.tool) {
    case "calculate_hive":
      return "calculate";
    case "optimize_hive":
      return "optimize";
    case "plan_leveling":
      return "leveling";
    case "plan_resources":
      return "resources";
    case "find_quests":
      return "quests";
    case "plan_combat":
      return "combat";
    case "calculate_nectar":
      return "nectar";
    case "lookup_entity":
      return "lookup";
    default:
      return "knowledge";
  }
}

// ---------------------------------------------------------------------------
// Point d'entrée
// ---------------------------------------------------------------------------

export async function handleChat(services: AppServices, req: ChatRequest, config: AppConfig): Promise<ChatResponse> {
  const rawMessage = (req.message ?? "").trim();
  if (!rawMessage) {
    throw new Error("Message vide.");
  }

  // Un bloc « BSS PLAYER SNAPSHOT v1 » collé par le joueur est analysé et fusionné dans le
  // contexte (ruche, stuff) : c'est une donnée explicite du joueur, elle prime sur le contexte vide.
  const snap = extractSnapshotBlock(rawMessage);
  let workingReq: ChatRequest = { ...req, message: rawMessage };
  let parsedSnap: ReturnType<typeof parsePlayerSnapshot> | null = null;
  if (snap.found) {
    const parsed = parsePlayerSnapshot(snap.block, services.seeds);
    if (parsed.found) {
      parsedSnap = parsed;
      const baseCtx = req.context ?? {};
      const cells = parsed.cells.length > 0 ? parsed.cells : baseCtx.cells ?? [];
      // Le stuff du snapshot (Accessoires réellement portés) remplace le stuff de l'interface ;
      // s'il est illisible, on ne suppose AUCUN stuff par défaut (objet vide) plutôt que le stuff démo.
      const snapshotHasStuff = Object.keys(parsed.loadout).length > 0;
      const loadout: Loadout = snapshotHasStuff ? parsed.loadout : baseCtx.loadout ?? {};
      const context = {
        ...baseCtx,
        cells,
        slots: parsed.slots ?? baseCtx.slots ?? Math.max(25, cells.length),
        loadout,
        fieldId: parsed.fieldId ?? baseCtx.fieldId ?? null,
      };
      const rest = snap.rest.trim();
      const question = rest || (cells.length > 0 ? "calcule ma ruche" : "que contient mon snapshot ?");
      const info: PlayerSnapshotInfo = {
        playerName: parsed.playerName,
        declaredSlots: parsed.slots,
        declaredBees: parsed.declaredBees,
        fieldId: parsed.fieldId,
        fieldName: parsed.fieldName,
        currencies: parsed.currencies,
        reportedStats: parsed.reportedStats,
        buffs: parsed.buffs,
        items: parsed.items,
        attributes: parsed.attributes,
        mutationFamilies: parsed.mutationFamilies,
        beequips: parsed.beequips.map((b) => ({ cell: b.cell, bee: b.bee, name: b.name, known: b.known })),
        notes: parsed.notes,
        systemStats: parsed.systemStats,
        warnings: parsed.warnings,
      };
      workingReq = { ...req, message: question, context, playerSnapshot: info };
    } else {
      workingReq = { ...req, message: snap.rest || rawMessage };
    }
  }

  const message = workingReq.message;
  const lang = detectLanguage(message);
  const snapshotWarnings = parsedSnap ? parsedSnap.warnings : [];
  const appendSnapshot = (answer: string): string =>
    parsedSnap ? answer + formatPlayerSnapshotSummary(parsedSnap, lang) : answer;

  if (isLlmConfigured(config.llm)) {
    try {
      const res = await runLlmAgent(services, workingReq, config, lang);
      return {
        ...res,
        answer: appendSnapshot(res.answer),
        warnings: [...snapshotWarnings, ...res.warnings],
      };
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      const det = routeDeterministic(services, workingReq, lang);
      const sources = collectSources(services, det.toolCalls, det.retrieved);
      return {
        answer: appendSnapshot(det.answer),
        language: lang,
        mode: "deterministic",
        model: null,
        intent: det.intent,
        sources,
        retrieved: det.retrieved.map((r) => ({ id: r.entry.id, name: r.entry.name, score: r.score })),
        toolCalls: det.toolCalls,
        suggestions: det.suggestions,
        warnings: [
          lang === "fr"
            ? `LLM indisponible (${reason.slice(0, 160)}) : réponse générée en mode déterministe.`
            : `LLM unavailable (${reason.slice(0, 160)}): answer generated in deterministic mode.`,
          ...snapshotWarnings,
          ...det.warnings,
        ],
      };
    }
  }

  const det = routeDeterministic(services, workingReq, lang);
  const sources = collectSources(services, det.toolCalls, det.retrieved);
  return {
    answer: appendSnapshot(det.answer),
    language: lang,
    mode: "deterministic",
    model: null,
    intent: det.intent,
    sources,
    retrieved: det.retrieved.map((r) => ({ id: r.entry.id, name: r.entry.name, score: r.score })),
    toolCalls: det.toolCalls,
    suggestions: det.suggestions,
    warnings: [...snapshotWarnings, ...det.warnings],
  };
}

export { randomUUID as _uuid };
