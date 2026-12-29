import { useMemo, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  FlaskConical,
  Play,
  Search,
  Sparkles,
  TrendingUp,
  X,
} from "lucide-react";
import type { HiveColor, OptimizerObjective, OptimizerResult } from "@shared/types.ts";
import { apiPost, cellsToEntries, errorMessage } from "../lib/api.ts";
import { colorTone, fmtCompact, fmtNum } from "../lib/format.ts";
import { useHive } from "../state/HiveContext.tsx";
import { Badge, Card, ErrorBlock, Notice, PageHeader } from "../components/ui.tsx";

const COLORS: { id: HiveColor; label: string; hint: string }[] = [
  { id: "Blue", label: "Blue", hint: "Pollen bleu, Pine Tree Forest de référence" },
  { id: "Red", label: "Red", hint: "Pollen rouge, Pepper Patch de référence" },
  { id: "White", label: "White", hint: "Pollen blanc, Coconut de référence" },
  { id: "Mixed", label: "Mixed", hint: "Polyvalent, Clover de référence" },
];

const OBJECTIVES: { id: OptimizerObjective; label: string; hint: string }[] = [
  { id: "honey", label: "Miel (Honey)", hint: "Collecte + conversion + valeur du sac" },
  { id: "pollen", label: "Pollen", hint: "Collecte + capacité" },
  { id: "capacity", label: "Capacité", hint: "Capacité du sac avant tout" },
  { id: "attack", label: "Attaque", hint: "Dégâts par vague + Loot Luck" },
  { id: "balanced", label: "Équilibré", hint: "Collecte, conversion, capacité et attaque" },
];

const COMPONENT_LABELS: Record<string, string> = {
  gatherPerSecond: "Collecte / s",
  convertPerSecond: "Conversion / s",
  capacity: "Capacité",
  bagHoneyValue: "Valeur estimée du sac",
  expectedAttackWave: "Attaque / vague (espérée)",
  criticalChancePct: "Critical Chance %",
  criticalPowerPct: "Critical Power %",
  lootLuckPct: "Loot Luck %",
  activeCombos: "Combos actifs",
  giftedCount: "Abeilles Gifted",
};

function actionLabel(action: string): string {
  if (action === "add") return "Ajout";
  if (action === "replace") return "Remplacement";
  if (action === "remove") return "Retrait";
  return action;
}

export function OptimizerPage() {
  const {
    status,
    cells,
    slots: sharedSlots,
    loadout,
    bees,
    beeById,
    defaultLevel,
    defaultGifted,
    presets,
    referenceFields,
    applyBeeIds,
    setPage,
    notify,
  } = useHive();

  const populatedIds = useMemo(() => cells.filter((c) => c.beeId).map((c) => c.beeId as string), [cells]);

  const [color, setColor] = useState<HiveColor>("Blue");
  const [objective, setObjective] = useState<OptimizerObjective>("honey");
  const [slots, setSlots] = useState(sharedSlots);
  const [level, setLevel] = useState(defaultLevel);
  const [giftedAll, setGiftedAll] = useState(true);
  const [allowEvents, setAllowEvents] = useState(true);
  const [maxPerType, setMaxPerType] = useState(0);
  const [useCurrentHive, setUseCurrentHive] = useState(true);
  const [customCandidates, setCustomCandidates] = useState(false);
  const [candidateIds, setCandidateIds] = useState<string[]>([]);
  const [candidateSearch, setCandidateSearch] = useState("");
  const [usePresetLoadout, setUsePresetLoadout] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<OptimizerResult | null>(null);

  const presetForColor = useMemo(() => presets.find((p) => p.color === color) ?? presets[0] ?? null, [presets, color]);
  const referenceFieldId = referenceFields[color] ?? null;

  const run = async () => {
    setLoading(true);
    setError(null);
    try {
      const body: Record<string, unknown> = {
        color,
        objective,
        slots,
        level,
        giftedAll,
        allowEvents,
        loadout: usePresetLoadout ? undefined : loadout,
      };
      if (maxPerType > 0) body.maxPerType = maxPerType;
      if (useCurrentHive && populatedIds.length > 0) body.currentHive = populatedIds;
      if (customCandidates && candidateIds.length > 0) body.candidates = candidateIds;
      const res = await apiPost<OptimizerResult>("/api/optimize", body);
      setResult(res);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const applyResult = () => {
    if (!result) return;
    applyBeeIds(result.hiveAfter, { level, gifted: giftedAll });
    notify(`Ruche optimisée appliquée (${result.hiveAfter.length} abeilles, niveau ${level}${giftedAll ? ", Gifted" : ""}).`);
  };

  const searchFiltered = useMemo(() => {
    const q = candidateSearch.trim().toLowerCase();
    return bees
      .filter((b) => (allowEvents ? true : !b.event))
      .filter((b) => (q ? `${b.name} ${b.id} ${b.rarity} ${b.color}`.toLowerCase().includes(q) : true))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [bees, candidateSearch, allowEvents]);

  const toggleCandidate = (id: string) => {
    setCandidateIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const nameOf = (id: string | null): string => (id ? beeById.get(id)?.name ?? id : "—");
  const countRows = useMemo(() => {
    if (!result) return [];
    const ids = new Set([...Object.keys(result.countsBefore), ...Object.keys(result.countsAfter)]);
    return [...ids]
      .map((id) => ({ id, before: result.countsBefore[id] ?? 0, after: result.countsAfter[id] ?? 0 }))
      .sort((a, b) => b.after - b.before || nameOf(a.id).localeCompare(nameOf(b.id)));
  }, [result, beeById]);

  const evalComponents = result
    ? Object.entries(result.evaluation.components).filter(([k]) => k !== "giftedCount")
    : [];

  if (status !== "ready") return null;

  return (
    <div className="page">
      <PageHeader
        title="Build Optimizer"
        subtitle="Recherche locale multi-départ : montée gloutonne par emplacement (2 passes max), échanges de positions 2-opt (2 passes max) pour activer les Hive Combos, et amorces construites à partir des combos compatibles puis affinées. 6 500 évaluations max, score logarithmique multi-critères. C'est une estimation heuristique pour classer des compositions — pas un optimum mathématique global."
        icon={<Sparkles size={22} />}
      />

      <div className="optimizer-layout">
        <Card title="Paramètres de l'optimisation">
          <div className="stack">
            <div className="field">
              <span className="field-label">Couleur de ruche ciblée</span>
              <div className="choice-grid">
                {COLORS.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className={`choice-card${color === c.id ? " is-active" : ""}`}
                    onClick={() => setColor(c.id)}
                  >
                    <strong>
                      <span className={`dot dot-${colorTone(c.id === "Blue" ? "Blue" : c.id === "Red" ? "Red" : "Colorless")}`} /> {c.label}
                    </strong>
                    <span className="muted small">{c.hint}</span>
                  </button>
                ))}
              </div>
            </div>

            <label className="field">
              <span className="field-label">Objectif</span>
              <select className="input" value={objective} onChange={(e) => setObjective(e.target.value as OptimizerObjective)}>
                {OBJECTIVES.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.label} — {o.hint}
                  </option>
                ))}
              </select>
            </label>

            <div className="form-grid form-grid-3">
              <label className="field">
                <span className="field-label">Emplacements</span>
                <input
                  type="number"
                  className="input"
                  min={1}
                  max={50}
                  value={slots}
                  onChange={(e) => setSlots(Math.max(1, Math.min(50, Number(e.target.value) || 25)))}
                />
              </label>
              <label className="field">
                <span className="field-label">Niveau des abeilles</span>
                <input
                  type="number"
                  className="input"
                  min={1}
                  max={25}
                  value={level}
                  onChange={(e) => setLevel(Math.max(1, Math.min(25, Number(e.target.value) || 1)))}
                />
              </label>
              <label className="field">
                <span className="field-label">Max par type (0 = illimité)</span>
                <input
                  type="number"
                  className="input"
                  min={0}
                  max={50}
                  value={maxPerType}
                  onChange={(e) => setMaxPerType(Math.max(0, Math.min(50, Number(e.target.value) || 0)))}
                />
              </label>
            </div>

            <div className="stack stack-tight">
              <label className="checkbox-field">
                <input type="checkbox" checked={giftedAll} onChange={(e) => setGiftedAll(e.target.checked)} />
                <span>Toutes les abeilles Gifted (×1,5 collecte et conversion, bonus de ruche uniques)</span>
              </label>
              <label className="checkbox-field">
                <input type="checkbox" checked={allowEvents} onChange={(e) => setAllowEvents(e.target.checked)} />
                <span>Autoriser les abeilles Event comme candidates</span>
              </label>
              <label className="checkbox-field">
                <input type="checkbox" checked={usePresetLoadout} onChange={(e) => setUsePresetLoadout(e.target.checked)} />
                <span>
                  Stuff du preset {color}
                  {presetForColor ? ` (${presetForColor.name})` : ""}
                </span>
              </label>
              <label className="checkbox-field">
                <input
                  type="checkbox"
                  checked={useCurrentHive}
                  onChange={(e) => setUseCurrentHive(e.target.checked)}
                  disabled={populatedIds.length === 0}
                />
                <span>
                  Partir de la ruche actuelle ({populatedIds.length} abeille{populatedIds.length > 1 ? "s" : ""})
                  {populatedIds.length === 0 ? " — ruche vide, le preset sera utilisé" : ""}
                </span>
              </label>
              <label className="checkbox-field">
                <input
                  type="checkbox"
                  checked={customCandidates}
                  onChange={(e) => setCustomCandidates(e.target.checked)}
                />
                <span>Restreindre les candidates à une sélection manuelle ({candidateIds.length})</span>
              </label>
            </div>

            {customCandidates && (
              <div className="candidate-picker">
                <div className="search-box">
                  <Search size={15} />
                  <input
                    type="search"
                    className="input search-input"
                    placeholder="Rechercher une candidate…"
                    value={candidateSearch}
                    onChange={(e) => setCandidateSearch(e.target.value)}
                  />
                  {candidateSearch && (
                    <button type="button" className="icon-btn" onClick={() => setCandidateSearch("")} aria-label="Effacer">
                      <X size={14} />
                    </button>
                  )}
                </div>
                <div className="candidate-list">
                  {searchFiltered.map((b) => {
                    const active = candidateIds.includes(b.id);
                    return (
                      <button
                        key={b.id}
                        type="button"
                        className={`chip chip-clickable${active ? " chip-active" : ""}`}
                        onClick={() => toggleCandidate(b.id)}
                      >
                        <span className={`dot dot-${colorTone(b.color)}`} /> {b.name}
                      </button>
                    );
                  })}
                </div>
                <div className="row row-gap-sm">
                  <button
                    type="button"
                    className="link-btn"
                    onClick={() => setCandidateIds(searchFiltered.map((b) => b.id))}
                  >
                    Tout sélectionner (filtré)
                  </button>
                  <button type="button" className="link-btn" onClick={() => setCandidateIds([])}>
                    Vider
                  </button>
                </div>
              </div>
            )}

            <Notice tone="info" title="Méthode & limites">
              L'optimiseur alterne montée gloutonne par emplacement (2 passes), échanges de positions 2-opt (2 passes)
              et raffinement des meilleures ruches amorcées par un Hive Combo compatible (positions exactes, sans
              rotation ni miroir). Les mutations et les combos exigeant une mutation ne sont pas explorés ; le budget
              d'évaluations est borné et le score reste une estimation, pas un revenu réel.
            </Notice>

            <button type="button" className="btn btn-primary" onClick={() => void run()} disabled={loading}>
              {loading ? <span className="spinner spinner-sm" /> : <Play size={15} />}
              {loading ? "Optimisation en cours…" : "Lancer l'optimisation"}
            </button>
            {error && <ErrorBlock message={error} />}
          </div>
        </Card>

        <div className="stack">
          {!result && !loading && (
            <Card>
              <div className="state-block state-empty">
                <Sparkles size={26} />
                <p className="state-title">Aucun résultat pour le moment</p>
                <p className="state-body">
                  Choisissez une couleur, un objectif et lancez l'optimisation. Vous obtiendrez la liste des
                  remplacements proposés, les comptes d'abeilles avant/après et les composantes du score.
                </p>
              </div>
            </Card>
          )}

          {result && (
            <>
              <Card
                title={`Résultat — ruche ${result.color} orientée ${result.objective}`}
                subtitle={`${result.evaluated} évaluations · ${result.iterations} itération(s) · champ de référence : ${
                  referenceFields[result.color] ?? "—"
                }`}
                icon={<TrendingUp size={16} />}
                actions={
                  <button type="button" className="btn btn-primary btn-sm" onClick={applyResult}>
                    <CheckCircle2 size={14} /> Appliquer à ma ruche
                  </button>
                }
              >
                <div className="metrics-grid metrics-grid-4">
                  <div className="metric metric-neutral">
                    <div className="metric-label">Score avant</div>
                    <div className="metric-value">{fmtNum(result.scoreBefore, 4)}</div>
                    <div className="metric-hint">log-score multi-critères</div>
                  </div>
                  <div className="metric metric-green">
                    <div className="metric-label">Score après</div>
                    <div className="metric-value">{fmtNum(result.scoreAfter, 4)}</div>
                    <div className="metric-hint">
                      {result.scoreBefore > 0 ? `+${fmtNum(((result.scoreAfter - result.scoreBefore) / result.scoreBefore) * 100, 1)} %` : "—"}
                    </div>
                  </div>
                  <div className="metric metric-gold">
                    <div className="metric-label">Capacité (après)</div>
                    <div className="metric-value">{fmtCompact(result.evaluation.capacity)}</div>
                  </div>
                  <div className="metric metric-purple">
                    <div className="metric-label">Changements</div>
                    <div className="metric-value">{result.changes.length}</div>
                    <div className="metric-hint">{result.evaluation.activeCombos.length} combo(s) actif(s)</div>
                  </div>
                </div>

                <Notice tone="warn" title={result.meta.status}>
                  {result.meta.heuristic} Source du méta : {result.meta.source}. Les résultats ne sont pas testés en jeu.
                </Notice>

                <div className="row row-wrap row-gap-sm" style={{ marginTop: 10 }}>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPage("hive")}>
                    Ouvrir le Hive Builder
                  </button>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPage("calculator")}>
                    Voir les stats détaillées
                  </button>
                </div>
                {result.evaluation.stats.warnings.length > 0 && (
                  <ul className="plain-list muted small" style={{ marginTop: 8 }}>
                    {result.evaluation.stats.warnings.map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                )}
              </Card>

              <Card title="Changements proposés" subtitle="Emplacements numérotés de 1 à N (lecture ligne par ligne sur la grille 5 colonnes).">
                {result.changes.length === 0 ? (
                  <p className="muted">
                    Aucun changement améliorant n'a été trouvé : la ruche de départ est déjà un optimum local pour cet
                    objectif et ces contraintes.
                  </p>
                ) : (
                  <div className="table-wrap">
                    <table className="table">
                      <thead>
                        <tr>
                          <th className="num">Emplacement</th>
                          <th>Action</th>
                          <th>Avant</th>
                          <th />
                          <th>Après</th>
                          <th className="num">Gain de score</th>
                        </tr>
                      </thead>
                      <tbody>
                        {result.changes.map((c, i) => (
                          <tr key={i}>
                            <td className="num">{c.slot}</td>
                            <td>
                              <Badge tone={c.action === "add" ? "good" : c.action === "remove" ? "bad" : "warn"}>
                                {actionLabel(c.action)}
                              </Badge>
                            </td>
                            <td>
                              {c.from ? (
                                <span>
                                  <span className={`dot dot-${colorTone(beeById.get(c.from)?.color ?? "")}`} /> {nameOf(c.from)}
                                </span>
                              ) : (
                                <span className="muted">libre</span>
                              )}
                            </td>
                            <td>
                              <ArrowRight size={14} className="muted" />
                            </td>
                            <td>
                              {c.to ? (
                                <strong>
                                  <span className={`dot dot-${colorTone(beeById.get(c.to)?.color ?? "")}`} /> {nameOf(c.to)}
                                </strong>
                              ) : (
                                <span className="muted">—</span>
                              )}
                            </td>
                            <td className="num text-good">+{fmtNum(c.gain, 4)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>

              <div className="detail-grid">
                <Card title="Composition avant / après">
                  <div className="table-wrap">
                    <table className="table">
                      <thead>
                        <tr>
                          <th>Abeille</th>
                          <th className="num">Avant</th>
                          <th className="num">Après</th>
                          <th className="num">Écart</th>
                        </tr>
                      </thead>
                      <tbody>
                        {countRows.map((r) => (
                          <tr key={r.id}>
                            <td>
                              <span className={`dot dot-${colorTone(beeById.get(r.id)?.color ?? "")}`} /> {nameOf(r.id)}
                            </td>
                            <td className="num">{r.before}</td>
                            <td className="num">{r.after}</td>
                            <td className={`num ${r.after > r.before ? "text-good" : r.after < r.before ? "text-bad" : "muted"}`}>
                              {r.after === r.before ? "=" : `${r.after > r.before ? "+" : ""}${r.after - r.before}`}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <p className="muted small" style={{ marginTop: 8 }}>
                    Total avant : {result.hiveBefore.length} abeille(s) · après : {result.hiveAfter.length} abeille(s).
                  </p>
                </Card>

                <Card title="Composantes évaluées (après)" icon={<FlaskConical size={15} />}>
                  <div className="stat-grid">
                    {evalComponents.map(([k, v]) => (
                      <div key={k} className="stat-line">
                        <span className="stat-line-label">{COMPONENT_LABELS[k] ?? k}</span>
                        <span className="stat-line-value">
                          {k.endsWith("PerSecond") || k === "expectedAttackWave"
                            ? fmtNum(v, 2)
                            : k === "activeCombos"
                              ? fmtNum(v, 0)
                              : k === "capacity" || k === "bagHoneyValue"
                                ? fmtCompact(v)
                                : k.endsWith("Pct")
                                  ? `${fmtNum(v, 1)} %`
                                  : fmtNum(v, 4)}
                        </span>
                      </div>
                    ))}
                  </div>
                  {result.evaluation.activeCombos.length > 0 && (
                    <div className="row row-wrap row-gap-xs" style={{ marginTop: 10 }}>
                      <span className="muted small">Combos actifs :</span>
                      {result.evaluation.activeCombos.map((n) => (
                        <Badge key={n} tone="purple">
                          {n}
                        </Badge>
                      ))}
                    </div>
                  )}
                </Card>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
