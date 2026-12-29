import type { Db } from "../db/database.ts";
import type { KnowledgeEntry, RetrievedKnowledge } from "../../shared/types.ts";

const STOPWORDS = new Set([
  // français
  "le", "la", "les", "un", "une", "des", "de", "du", "au", "aux", "et", "ou", "en", "sur", "pour", "par",
  "avec", "sans", "dans", "que", "qui", "quoi", "est", "sont", "ce", "cet", "cette", "ces", "mon", "ma",
  "mes", "ton", "ta", "tes", "son", "sa", "ses", "je", "tu", "il", "elle", "on", "nous", "vous", "ils",
  "elles", "me", "te", "se", "ne", "pas", "plus", "moins", "tres", "trop", "comment", "combien", "quel",
  "quelle", "quels", "quelles", "pourquoi", "quand", "ou", "a", "d", "l", "s", "n", "y", "il", "faut",
  "faire", "fait", "peut", "peux", "suis", "es", "sommes", "etes", "ai", "as", "avons", "avez", "ont",
  "au", "aux", "dans", "sur", "par", "pour", "avec", "est", "son", "sa", "ses", "leur", "leurs", "tout",
  "tous", "toute", "toutes", "aussi", "mais", "donc", "car", "si", "alors", "quand", "oui", "non",
  "meilleur", "meilleurs", "meilleure", "meilleures", "fonctionne", "marche", "explique", "expliquer",
  "donne", "donner", "besoin", "sert", "utilise", "utiliser", "obtenir", "gagne", "gagner",
  // anglais
  "the", "a", "an", "of", "to", "in", "on", "for", "with", "and", "or", "is", "are", "was", "were",
  "be", "been", "what", "which", "who", "how", "why", "when", "where", "does", "do", "did", "can",
  "could", "should", "would", "i", "you", "he", "she", "it", "we", "they", "my", "your", "his", "her",
  "its", "our", "their", "this", "that", "these", "those", "from", "by", "at", "as", "about", "into",
  "best", "good", "vs", "versus", "please", "tell", "me", "give", "explain", "work", "works", "working",
  "mean", "means", "used", "use",
]);

const SYNONYMS: Record<string, string[]> = {
  miel: ["honey"],
  miels: ["honey"],
  ruche: ["hive"],
  ruches: ["hive"],
  abeille: ["bee"],
  abeilles: ["bee"],
  degats: ["attack"],
  degat: ["attack"],
  attaque: ["attack"],
  attaques: ["attack"],
  critique: ["critical"],
  critiques: ["critical"],
  vitesse: ["movespeed", "speed"],
  niveau: ["leveling", "level", "bond"],
  niveaux: ["leveling", "level", "bond"],
  boost: ["field", "boost"],
  boosts: ["field", "boost"],
  combos: ["combo"],
  quete: ["quests"],
  quetes: ["quests"],
  monstre: ["mob", "combat"],
  monnaie: ["honey"],
  recolte: ["gather", "pollen"],
  recolter: ["gather", "pollen"],
  cout: ["cost", "crafting", "resources"],
  crafting: ["craft", "recipe", "resources"],
  recette: ["recipe", "craft"],
  oeuf: ["egg", "gifted"],
  oeufs: ["egg", "gifted"],
  butin: ["loot", "drops"],
  rouge: ["red"],
  rouges: ["red"],
  bleu: ["blue"],
  bleus: ["blue"],
  bleue: ["blue"],
  bleues: ["blue"],
  blanc: ["white"],
  blancs: ["white"],
  blanche: ["white"],
  blanches: ["white"],
  couleur: ["color"],
  couleurs: ["color"],
  etoile: ["star"],
  etoiles: ["star"],
};

export function normalizeText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

export function tokenize(text: string, keepStopwords = false): string[] {
  const raw = normalizeText(text)
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 2 || /^\d+$/.test(t));
  return raw.filter((t) => keepStopwords || (!STOPWORDS.has(t) && t.length >= 2));
}

export function expandQueryTokens(text: string): string[] {
  const base = tokenize(text);
  const out = new Set<string>();
  for (const t of base) {
    out.add(t);
    for (const syn of SYNONYMS[t] ?? []) out.add(syn);
  }
  return [...out];
}

export function entrySearchText(entry: KnowledgeEntry): string {
  return [
    entry.name,
    entry.name,
    entry.category,
    entry.summary,
    entry.description,
    entry.howItWorks,
    ...(entry.stats ?? []),
    ...(entry.multipliers ?? []),
    ...(entry.formulas ?? []).flatMap((f) => [f.name, f.expression, f.note ?? ""]),
    ...(entry.values ?? []).flatMap((v) => [v.label, v.value]),
    ...(entry.conditions ?? []),
    ...(entry.restrictions ?? []),
    ...(entry.examples ?? []),
    ...(entry.interactions ?? []),
    ...(entry.synergies ?? []),
    ...(entry.tags ?? []),
    entry.tags.join(" "),
    entry.tags.join(" "),
  ].join(" \n ");
}

interface LexicalIndex {
  docs: { id: string; tf: Map<string, number>; norm: number }[];
  idf: Map<string, number>;
}

function buildLexicalIndex(entries: KnowledgeEntry[]): LexicalIndex {
  const docsTokens = entries.map((e) => tokenize(entrySearchText(e), false));
  const df = new Map<string, number>();
  for (const tokens of docsTokens) {
    for (const t of new Set(tokens)) df.set(t, (df.get(t) ?? 0) + 1);
  }
  const N = entries.length;
  const idf = new Map<string, number>();
  for (const [t, d] of df) idf.set(t, Math.log(1 + N / (1 + d)));
  const docs = entries.map((e, i) => {
    const tokens = docsTokens[i];
    const tf = new Map<string, number>();
    for (const t of tokens) tf.set(t, (tf.get(t) ?? 0) + 1);
    let norm = 0;
    for (const [t, count] of tf) {
      const w = (1 + Math.log(count)) * (idf.get(t) ?? 0);
      norm += w * w;
    }
    return { id: e.id, tf, norm: Math.sqrt(norm) || 1 };
  });
  return { docs, idf };
}

function lexicalScore(queryTokens: string[], index: LexicalIndex, entryId: string): number {
  const doc = index.docs.find((d) => d.id === entryId);
  if (!doc) return 0;
  let dot = 0;
  let qnorm = 0;
  for (const t of new Set(queryTokens)) {
    const w = (index.idf.get(t) ?? 0) * (1 + Math.log(queryTokens.filter((x) => x === t).length));
    if (w === 0) continue;
    qnorm += w * w;
    const dw = doc.tf.has(t) ? (1 + Math.log(doc.tf.get(t)!)) * (index.idf.get(t) ?? 0) : 0;
    dot += w * dw;
  }
  if (qnorm === 0) return 0;
  return dot / (Math.sqrt(qnorm) * doc.norm);
}

export function allKnowledge(db: Db): KnowledgeEntry[] {
  const rows = db.prepare("SELECT json FROM knowledge ORDER BY id").all() as { json: string }[];
  return rows.map((r) => JSON.parse(r.json) as KnowledgeEntry);
}

export function getKnowledgeById(db: Db, id: string): KnowledgeEntry | null {
  const row = db.prepare("SELECT json FROM knowledge WHERE id = ?").get(id) as { json: string } | undefined;
  return row ? (JSON.parse(row.json) as KnowledgeEntry) : null;
}

/**
 * Recherche hybride : BM25 (SQLite FTS5) + similarité lexicale TF-IDF.
 * Aucun appel réseau n'est nécessaire ; les embeddings distants sont optionnels
 * et ne remplacent pas ce socle déterministe.
 */
export function retrieveKnowledge(db: Db, query: string, limit = 5): RetrievedKnowledge[] {
  const entries = allKnowledge(db);
  if (entries.length === 0) return [];
  const entryById = new Map(entries.map((e) => [e.id, e]));
  const baseTokens = tokenize(query);
  if (baseTokens.length === 0) return [];
  const queryTokens = expandQueryTokens(query);
  const index = buildLexicalIndex(entries);

  // 1. BM25 via FTS5.
  const ftsScores = new Map<string, number>();
  try {
    const ftsQuery = [...new Set(queryTokens.map((t) => `${t.replace(/["*]/g, "")}*`))].join(" OR ");
    if (ftsQuery) {
      // 11 colonnes indexées : name, category, summary, description, how_it_works, stats, formulas,
      // values_text, conditions, examples, tags (id est UNINDEXED).
      const rows = db
        .prepare(
          `SELECT id, bm25(knowledge_fts, 8.0, 3.0, 2.5, 1.5, 1.2, 1.2, 1.0, 0.8, 0.8, 0.6, 3.0) AS rank
           FROM knowledge_fts WHERE knowledge_fts MATCH ? ORDER BY rank LIMIT 40`,
        )
        .all(ftsQuery) as { id: string; rank: number }[];
      for (const r of rows) {
        const rank = Number(r.rank);
        if (Number.isFinite(rank)) ftsScores.set(r.id, Math.max(0, -rank));
      }
    }
  } catch (err) {
    if (process.env.BSS_DEBUG_RAG) console.warn("[rag] FTS indisponible :", err);
  }

  // 2. Combinaison des scores.
  const normalizedQuery = normalizeText(query);
  const queryWordSet = new Set(normalizedQuery.split(/[^a-z0-9]+/).filter(Boolean));
  const expandedSet = new Set(queryTokens);
  // bm25() renvoie des valeurs négatives dont l'échelle dépend fortement de la rareté des termes
  // (de ~1e-6 pour un terme présent partout à ~10 pour un terme rare) : on normalise par le meilleur score.
  const maxFts = Math.max(0, ...ftsScores.values());
  const scored: RetrievedKnowledge[] = [];
  for (const entry of entries) {
    const rawFts = ftsScores.get(entry.id) ?? 0;
    const ftsNorm = maxFts > 0 && rawFts > 0 ? Math.sqrt(rawFts / maxFts) : 0;
    const vec = lexicalScore(queryTokens, index, entry.id);
    const nameNorm = normalizeText(entry.name);
    let boost = 0;
    // Phrase exacte : le nom normalisé (ou l'id lisible) apparaît tel quel dans la requête.
    const nameWords = nameNorm.split(/[^a-z0-9]+/).filter((t) => t.length >= 3 && !STOPWORDS.has(t));
    const idPhrase = entry.id.replace(/-/g, " ");
    if (normalizedQuery.includes(nameNorm) || (nameNorm.length >= 4 && queryWordSet.has(nameNorm))) {
      boost += 0.4;
    } else if (nameWords.length >= 2 && nameWords.every((w) => queryWordSet.has(w))) {
      boost += 0.4;
    } else if (nameWords.length >= 2 && normalizedQuery.includes(nameWords.join(" "))) {
      boost += 0.35;
    } else {
      // Recouvrement entre les mots du nom / de l'identifiant et la requête.
      const nameTokens = new Set(
        `${idPhrase} ${nameNorm}`
          .split(/[^a-z0-9]+/)
          .filter((t) => t.length >= 3 && !STOPWORDS.has(t)),
      );
      let overlap = 0;
      for (const t of nameTokens) {
        if (expandedSet.has(t)) overlap++;
        else if (
          t.length >= 5 &&
          baseTokens.some(
            (b) =>
              b.startsWith(t.slice(0, Math.max(4, t.length - 2))) ||
              t.startsWith(b.slice(0, Math.max(4, b.length - 2))),
          )
        ) {
          overlap++;
        }
      }
      if (overlap > 0) boost += Math.min(0.5, 0.2 * overlap);
    }
    let tagHits = 0;
    for (const tag of entry.tags) {
      const tagTokens = normalizeText(tag).split(/[^a-z0-9]+/).filter(Boolean);
      if (tagTokens.some((t) => expandedSet.has(t))) tagHits++;
    }
    boost += Math.min(0.36, 0.12 * tagHits);
    // Les mots-clés du titre, du résumé et des tags pèsent plus que le corps de la fiche.
    const headText = normalizeText(`${entry.name} ${entry.summary} ${entry.tags.join(" ")}`);
    const headHits = baseTokens.filter((t) => headText.includes(t)).length;
    if (baseTokens.length > 0) boost += 0.16 * (headHits / baseTokens.length);
    // Léger avantage aux entrées de référence courtes et bien ciblées (pénalise les fiches fourre-tout).
    const searchText = normalizeText(entrySearchText(entry));
    const matchedTerms = baseTokens.filter((t) => searchText.includes(t));
    if (matchedTerms.length === baseTokens.length && baseTokens.length > 0) boost += 0.06;
    // Les fiches générées (bee-*, equipment-*, amulet-*, combos-*) ne doivent pas capter les
    // questions de mécanique générale : on les pénalise sauf si la requête cite leur entité.
    const slugTokens = entry.id
      .replace(/^(bee|equipment|combos|amulet|fields)-/, "")
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length >= 3);
    const derivedRelevant = slugTokens.some((t) => expandedSet.has(t));
    let score = 0.58 * ftsNorm + 0.36 * Math.min(1, vec * 1.35) + boost;
    if (entry.derived && !derivedRelevant) score *= 0.84;
    if (score <= 0.01) continue;
    scored.push({ entry: entryById.get(entry.id)!, score: Number(score.toFixed(4)), ftsScore: Number(rawFts.toFixed(4)), vectorScore: Number(vec.toFixed(4)), matchedTerms });
  }
  scored.sort((a, b) => b.score - a.score || a.entry.id.localeCompare(b.entry.id));
  return scored.slice(0, Math.max(1, limit));
}
