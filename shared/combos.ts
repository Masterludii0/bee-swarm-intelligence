import type { DetectedCombo, HiveCell, HiveCombo } from "./types.ts";

export const HIVE_GRID_WIDTH = 5;

const TOKEN_CACHE = new Map<string, string>();

/** "Hasty Bee" -> "hasty" ; "Hasty" -> "hasty". (Mis en cache : appelé des milliers de fois par l'optimiseur.) */
export function beeToken(name: string): string {
  const cached = TOKEN_CACHE.get(name);
  if (cached !== undefined) return cached;
  const token = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+bee$/, "")
    .replace(/[^a-z0-9]+/g, "");
  TOKEN_CACHE.set(name, token);
  return token;
}

function cellKey(c: number, r: number): string {
  return `${c},${r}`;
}

/**
 * Correspondance entre les libellés de mutation des combos BSSMeta (« Energy », « Attack »,
 * « Convert Amount »…) et les identifiants de mutation du moteur (« energy », « attack-flat »,
 * « attack-percent », « convert-flat »…).
 */
const COMBO_MUTATION_IDS: Record<string, string[]> = {
  energy: ["energy"],
  "instant conversion": ["instant"],
  movespeed: ["movespeed"],
  "critical chance": ["critical"],
  "ability rate": ["ability"],
  attack: ["attack-percent", "attack-flat"],
  "convert amount": ["convert-percent", "convert-flat"],
  "gather amount": ["gather-percent", "gather-flat"],
};

export function mutationMatchesCombo(comboMutation: string, mutationId: string): boolean {
  const key = comboMutation.trim().toLowerCase().replace(/\s+/g, " ");
  if (key === mutationId.toLowerCase()) return true;
  const ids = COMBO_MUTATION_IDS[key];
  return !!ids && ids.includes(mutationId.toLowerCase());
}

/**
 * Détecte les Hive Combos actifs dans une grille de largeur 5.
 * Les positions (c, r) des seeds sont des coordonnées relatives au coin haut-gauche
 * de la forme du combo (c = colonne, r = ligne). Aucun miroir ni rotation n'est appliqué.
 *
 * Règle de mutation : le combo exige qu'au moins une abeille du combo porte la mutation
 * indiquée (le seed BSSMeta ne précise pas l'emplacement).
 * Les combos sélectionnés ne se chevauchent jamais ; en cas de conflit, le plus grand
 * combo puis l'identifiant le plus petit sont retenus.
 */
export function detectCombos(
  cells: HiveCell[],
  combos: HiveCombo[],
  opts: { width?: number; rows?: number } = {},
): { active: DetectedCombo[]; candidates: DetectedCombo[]; conflicts: number } {
  const width = opts.width ?? HIVE_GRID_WIDTH;
  const rows = opts.rows ?? Math.max(5, ...cells.map((x) => x.r), 0);
  const index = new Map<string, HiveCell>();
  const tokens = new Map<string, string>();
  const presentTokens = new Set<string>();
  for (const cell of cells) {
    if (cell.beeId) {
      index.set(cellKey(cell.c, cell.r), cell);
      const tok = beeToken(cell.beeId);
      tokens.set(cellKey(cell.c, cell.r), tok);
      presentTokens.add(tok);
    }
  }
  if (presentTokens.size === 0) return { active: [], candidates: [], conflicts: 0 };

  const candidates: DetectedCombo[] = [];
  for (const combo of combos) {
    const { cols, rows: shapeRows } = combo.shape;
    if (cols > width || shapeRows > rows) continue;
    // Pré-filtre : tous les types d'abeilles du combo doivent être présents dans la ruche.
    let possible = true;
    for (const s of combo.slots) {
      if (!presentTokens.has(beeToken(s.bee))) {
        possible = false;
        break;
      }
    }
    if (!possible) continue;
    for (let anchorR = 0; anchorR <= rows - shapeRows; anchorR++) {
      for (let anchorC = 0; anchorC <= width - cols; anchorC++) {
        const matched: { c: number; r: number; beeId: string }[] = [];
        let mutated = false;
        let ok = true;
        for (const s of combo.slots) {
          const c = anchorC + s.c;
          const r = anchorR + s.r;
          const key = cellKey(c, r);
          const cell = index.get(key);
          if (!cell || !cell.beeId) {
            ok = false;
            break;
          }
          if (tokens.get(key) !== beeToken(s.bee)) {
            ok = false;
            break;
          }
          if ((s.gifted || combo.needsGifted) && !cell.gifted) {
            ok = false;
            break;
          }
          if (combo.mutation && cell.mutation && mutationMatchesCombo(combo.mutation, cell.mutation.id)) mutated = true;
          matched.push({ c, r, beeId: cell.beeId });
        }
        if (!ok) continue;
        if (combo.mutation && !mutated) continue;
        candidates.push({ combo, cells: matched });
      }
    }
  }

  // Le plus grand combo d'abord, puis ordre stable par id.
  const sorted = [...candidates].sort((a, b) => b.combo.size - a.combo.size || a.combo.id.localeCompare(b.combo.id));
  const occupied = new Set<string>();
  const active: DetectedCombo[] = [];
  for (const cand of sorted) {
    const keys = cand.cells.map((x) => cellKey(x.c, x.r));
    if (keys.some((k) => occupied.has(k))) continue;
    keys.forEach((k) => occupied.add(k));
    active.push(cand);
  }
  active.sort((a, b) => a.combo.id.localeCompare(b.combo.id));
  return { active, candidates, conflicts: candidates.length - active.length };
}

/**
 * Détection avec repli glouton pour l'optimiseur : on peut passer un sous-ensemble
 * de combos (ex. seulement les petites formes) pour limiter le coût de calcul.
 */
export function comboMatchesHive(
  cells: HiveCell[],
  combos: HiveCombo[],
  opts: { width?: number; rows?: number } = {},
): DetectedCombo[] {
  return detectCombos(cells, combos, opts).active;
}

/** Aligne le nombre de cellules sur `slots` (largeur 5, lignes = ceil(slots / 5)). */
export function resizeHiveCells(cells: HiveCell[], slots: number): HiveCell[] {
  const width = HIVE_GRID_WIDTH;
  const count = Math.max(1, Math.min(50, Math.round(slots)));
  const byPos = new Map(cells.map((c) => [cellKey(c.c, c.r), c]));
  const out: HiveCell[] = [];
  for (let r = 0; r < Math.ceil(count / width); r++) {
    for (let c = 1; c <= width; c++) {
      if (r * width + c > count) break;
      out.push(byPos.get(cellKey(c, r + 1)) ?? { c, r: r + 1, beeId: null, gifted: false, level: 1, mutation: null });
    }
  }
  return out;
}

export function hiveRows(slots: number): number {
  return Math.max(5, Math.ceil(Math.max(1, slots) / HIVE_GRID_WIDTH));
}

/** Index plat (0..slots-1) d'une cellule (c 1..5, r 1..n). */
export function cellIndex(c: number, r: number, width = HIVE_GRID_WIDTH): number {
  return (r - 1) * width + (c - 1);
}
