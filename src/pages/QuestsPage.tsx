import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckSquare,
  ClipboardList,
  Flag,
  Gift,
  ListFilter,
  Play,
  Search,
  Users,
} from "lucide-react";
import type { PlanQuestsResult } from "@shared/types.ts";
import { apiGet, apiPost, errorMessage, type QuestsOverviewResponse } from "../lib/api.ts";
import { fmtNum } from "../lib/format.ts";
import { useHive } from "../state/HiveContext.tsx";
import { Badge, Card, EmptyState, ErrorBlock, LoadingBlock, Notice, PageHeader } from "../components/ui.tsx";

const LIMIT_DEFAULT = 60;

export function QuestsPage() {
  const { status, fields } = useHive();
  const [npcData, setNpcData] = useState<QuestsOverviewResponse | null>(null);
  const [npcError, setNpcError] = useState<string | null>(null);
  const [npc, setNpc] = useState("");
  const [stage, setStage] = useState("");
  const [search, setSearch] = useState("");
  const [fieldFilter, setFieldFilter] = useState("");
  const [limit, setLimit] = useState(LIMIT_DEFAULT);
  const [searchDraft, setSearchDraft] = useState("");
  const [result, setResult] = useState<PlanQuestsResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    apiGet<QuestsOverviewResponse>("/api/quests")
      .then((res) => {
        if (!cancelled) setNpcData(res);
      })
      .catch((err: unknown) => {
        if (!cancelled) setNpcError(errorMessage(err));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const selectedNpcSummary = useMemo(
    () => npcData?.npcs.find((n) => n.id === npc) ?? null,
    [npcData, npc],
  );

  const runPlan = useCallback(
    async (overrides?: { npc?: string; stage?: string; search?: string; field?: string; limit?: number }) => {
      const useNpc = overrides?.npc ?? npc;
      const useStage = overrides?.stage ?? stage;
      const useSearch = overrides?.search ?? search;
      const useField = overrides?.field ?? fieldFilter;
      const useLimit = overrides?.limit ?? limit;
      setLoading(true);
      setError(null);
      try {
        const body: Record<string, unknown> = { limit: Math.max(1, Math.min(500, useLimit)) };
        if (useNpc) body.npc = useNpc;
        if (useStage !== "") body.stage = Number(useStage);
        if (useSearch.trim()) body.search = useSearch.trim();
        if (useField.trim()) body.field = useField.trim();
        const res = await apiPost<PlanQuestsResult>("/api/plan/quests", body);
        setResult(res);
      } catch (err) {
        setError(errorMessage(err));
      } finally {
        setLoading(false);
      }
    },
    [npc, stage, search, fieldFilter, limit],
  );

  // Premier chargement : plan par défaut.
  useEffect(() => {
    if (status !== "ready") return;
    void runPlan({ npc: "", stage: "", search: "", field: "", limit: LIMIT_DEFAULT });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  const totalQuests = npcData?.npcs.reduce((s, n) => s + n.questCount, 0) ?? 0;

  if (status !== "ready") return null;

  return (
    <div className="page">
      <PageHeader
        title="Quest Planner"
        subtitle="Parcourez les quêtes des 12 PNJ (480 entrées, base BSSMeta vérifiée le 1er déc. 2026), filtrez par PNJ, palier, champ ou mot-clé, et obtenez les tâches à accomplir avec leurs récompenses."
        icon={<ClipboardList size={22} />}
      />

      {npcError && <ErrorBlock message={npcError} />}

      <div className="planner-layout">
        <Card title="Filtres" icon={<ListFilter size={15} />}>
          <div className="stack">
            <label className="field">
              <span className="field-label">
                <Users size={12} /> PNJ
              </span>
              <select
                className="input"
                value={npc}
                onChange={(e) => {
                  setNpc(e.target.value);
                  setStage("");
                }}
              >
                <option value="">Tous les PNJ ({fmtNum(totalQuests)} quêtes)</option>
                {(npcData?.npcs ?? []).map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.name} — {n.questCount} quête{n.questCount > 1 ? "s" : ""}
                  </option>
                ))}
              </select>
            </label>

            {selectedNpcSummary && selectedNpcSummary.stages.some((s) => s.stage !== null) && (
              <label className="field">
                <span className="field-label">Palier (stage)</span>
                <select className="input" value={stage} onChange={(e) => setStage(e.target.value)}>
                  <option value="">Tous les paliers</option>
                  {selectedNpcSummary.stages
                    .filter((s) => s.stage !== null)
                    .map((s) => (
                      <option key={`${s.title}-${s.stage}`} value={String(s.stage)}>
                        {s.title} ({s.count} quête{s.count > 1 ? "s" : ""})
                      </option>
                    ))}
                </select>
              </label>
            )}

            <label className="field">
              <span className="field-label">
                <Search size={12} /> Recherche dans les quêtes, tâches et récompenses
              </span>
              <input
                type="search"
                className="input"
                placeholder="Ex. Sunflower, Strawberries, Star Jelly…"
                value={searchDraft}
                onChange={(e) => setSearchDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    setSearch(searchDraft);
                    void runPlan({ search: searchDraft });
                  }
                }}
              />
            </label>

            <label className="field">
              <span className="field-label">Champ concerné (filtre sur les tâches)</span>
              <input
                type="text"
                className="input"
                list="quest-fields"
                placeholder="Ex. Sunflower, Pine Tree Forest…"
                value={fieldFilter}
                onChange={(e) => setFieldFilter(e.target.value)}
              />
              <datalist id="quest-fields">
                {fields.map((f) => (
                  <option key={f.id} value={f.name} />
                ))}
              </datalist>
            </label>

            <label className="field">
              <span className="field-label">Limite d'affichage : {limit} quêtes</span>
              <input
                type="range"
                min={10}
                max={500}
                step={10}
                value={limit}
                onChange={(e) => setLimit(Number(e.target.value))}
              />
            </label>

            <div className="row row-gap-sm row-wrap">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  setSearch(searchDraft);
                  void runPlan({ search: searchDraft });
                }}
                disabled={loading}
              >
                {loading ? <span className="spinner spinner-sm" /> : <Play size={15} />}
                Afficher les quêtes
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  setNpc("");
                  setStage("");
                  setSearch("");
                  setSearchDraft("");
                  setFieldFilter("");
                  setLimit(LIMIT_DEFAULT);
                  void runPlan({ npc: "", stage: "", search: "", field: "", limit: LIMIT_DEFAULT });
                }}
              >
                Réinitialiser
              </button>
            </div>
            {error && <ErrorBlock message={error} />}

            {npcData && (
              <div className="npc-mini-list">
                <h4>PNJ suivis</h4>
                <div className="row row-wrap row-gap-xs">
                  {npcData.npcs.map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      className={`chip chip-clickable${npc === n.id ? " chip-active" : ""}`}
                      onClick={() => {
                        const next = npc === n.id ? "" : n.id;
                        setNpc(next);
                        setStage("");
                        void runPlan({ npc: next, stage: "" });
                      }}
                    >
                      {n.name} <span className="chip-count">{n.questCount}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <Notice tone="info">
              Les drapeaux signalent les quêtes non vérifiées ou ambiguës dans la source. Les filtres par champ
              recherchent le nom du champ dans le texte des tâches (ex. « Collect 500 Sunflower Pollen »).
            </Notice>
          </div>
        </Card>

        <div className="stack">
          {loading && !result && (
            <Card>
              <LoadingBlock label="Chargement des quêtes…" />
            </Card>
          )}
          {!result && !loading && !error && (
            <Card>
              <EmptyState title="Aucune quête chargée">
                <p>Lancez la recherche pour afficher les quêtes correspondant aux filtres.</p>
              </EmptyState>
            </Card>
          )}
          {result && (
            <>
              <Card
                title={result.npcName ? `Quêtes — ${result.npcName}` : "Quêtes correspondantes"}
                subtitle={`${fmtNum(result.totalMatched)} correspondance(s) · ${result.groups.length} groupe(s) affiché(s)${loading ? " · mise à jour…" : ""}`}
                icon={<CheckSquare size={16} />}
              >
                {result.notes.length > 0 && (
                  <ul className="plain-list muted small quest-notes">
                    {result.notes.map((n, i) => (
                      <li key={i}>{n}</li>
                    ))}
                  </ul>
                )}

                {result.groups.length === 0 ? (
                  <EmptyState title="Aucune quête ne correspond">
                    <p>Essayez un autre PNJ, un autre mot-clé ou retirez le filtre de champ.</p>
                  </EmptyState>
                ) : (
                  <div className="quest-groups">
                    {result.groups.map((g, gi) => (
                      <details key={`${g.title}-${gi}`} className="quest-group" open={gi < 2}>
                        <summary>
                          <span>{g.title}</span>
                          {g.stage !== null && <Badge tone="info">palier {g.stage}</Badge>}
                          <Badge tone="neutral">{g.quests.length} quête{g.quests.length > 1 ? "s" : ""}</Badge>
                        </summary>
                        <div className="quest-list">
                          {g.quests.map((q, qi) => (
                            <article key={`${q.n}-${q.name}-${qi}`} className="quest-item">
                              <header className="quest-head">
                                <strong>
                                  {q.n !== null && q.n !== undefined ? `#${q.n} · ` : ""}
                                  {q.name}
                                </strong>
                                {q.flag && (
                                  <Badge tone="warn" title={q.flag}>
                                    <Flag size={10} /> {q.flag}
                                  </Badge>
                                )}
                              </header>
                              <ul className="task-list">
                                {q.tasks.map((t, ti) => (
                                  <li key={ti}>{t}</li>
                                ))}
                              </ul>
                              {q.reward.length > 0 && (
                                <div className="quest-rewards">
                                  <span className="chat-meta-label">
                                    <Gift size={12} /> Récompenses
                                  </span>
                                  <div className="row row-wrap row-gap-xs">
                                    {q.reward.map((r, ri) => (
                                      <span key={ri} className="chip">
                                        {r}
                                      </span>
                                    ))}
                                  </div>
                                </div>
                              )}
                            </article>
                          ))}
                        </div>
                      </details>
                    ))}
                  </div>
                )}
              </Card>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
