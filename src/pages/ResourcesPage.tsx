import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Coins,
  Hammer,
  Layers,
  ListTree,
  PackageOpen,
  Play,
  Search,
  ShoppingBasket,
} from "lucide-react";
import type { PlanResourcesResult } from "@shared/types.ts";
import { apiGet, apiPost, errorMessage, type ItemsResponse, type RecipesResponse } from "../lib/api.ts";
import { fmtCompact, fmtNum } from "../lib/format.ts";
import { useHive } from "../state/HiveContext.tsx";
import { Badge, Card, EmptyState, ErrorBlock, LoadingBlock, Notice, PageHeader } from "../components/ui.tsx";

function sumValues(obj: Record<string, number>): number {
  return Object.values(obj).reduce((a, b) => a + b, 0);
}

function IngredientTable({
  title,
  quantities,
  missing,
  owned,
  onOwnedChange,
  highlightMissing,
}: {
  title: string;
  quantities: Record<string, number>;
  missing?: Record<string, number>;
  owned?: Record<string, number>;
  onOwnedChange?: (item: string, value: number) => void;
  highlightMissing?: boolean;
}) {
  const rows = useMemo(() => Object.entries(quantities).sort(([a], [b]) => a.localeCompare(b)), [quantities]);
  if (rows.length === 0) {
    return (
      <div className="ingredient-block">
        <h4>{title}</h4>
        <p className="muted small">Aucun ingrédient.</p>
      </div>
    );
  }
  return (
    <div className="ingredient-block">
      <h4>{title}</h4>
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Ingrédient</th>
              <th className="num">Quantité</th>
              {missing && <th className="num">Manquant</th>}
              {onOwnedChange && <th className="num">Possédé</th>}
            </tr>
          </thead>
          <tbody>
            {rows.map(([item, qty]) => {
              const miss = missing?.[item] ?? 0;
              return (
                <tr key={item}>
                  <td>{item}</td>
                  <td className="num">{fmtNum(qty)}</td>
                  {missing && (
                    <td className={`num${highlightMissing && miss > 0 ? " text-bad" : ""}`}>
                      {miss > 0 ? fmtNum(miss) : <span className="text-good">OK</span>}
                    </td>
                  )}
                  {onOwnedChange && (
                    <td className="num">
                      <input
                        type="number"
                        className="input input-sm input-num"
                        min={0}
                        step="any"
                        placeholder="0"
                        aria-label={`Quantité possédée de ${item}`}
                        value={owned?.[item] ?? ""}
                        onChange={(e) => {
                          const v = e.target.value === "" ? 0 : Math.max(0, Number(e.target.value) || 0);
                          onOwnedChange(item, v);
                        }}
                      />
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function ResourcesPage() {
  const { status, equipment, notify } = useHive();
  const [recipesData, setRecipesData] = useState<RecipesResponse | null>(null);
  const [itemsData, setItemsData] = useState<ItemsResponse | null>(null);
  const [refError, setRefError] = useState<string | null>(null);
  const [target, setTarget] = useState("");
  const [honey, setHoney] = useState("");
  const [craftDepth, setCraftDepth] = useState(8);
  const [owned, setOwned] = useState<Record<string, number>>({});
  const [result, setResult] = useState<PlanResourcesResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      apiGet<RecipesResponse>("/api/recipes"),
      apiGet<ItemsResponse>("/api/items"),
    ])
      .then(([r, i]) => {
        if (cancelled) return;
        setRecipesData(r);
        setItemsData(i);
      })
      .catch((err: unknown) => {
        if (!cancelled) setRefError(errorMessage(err));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const recipeKeys = useMemo(() => Object.keys(recipesData?.recipes ?? {}).sort(), [recipesData]);
  const equipmentNames = useMemo(() => equipment.map((e) => e.name).sort((a, b) => a.localeCompare(b)), [equipment]);
  const itemNames = useMemo(() => (itemsData?.items ?? []).map((i) => i.name).sort((a, b) => a.localeCompare(b)), [itemsData]);

  const runPlan = useCallback(
    async (opts?: { silent?: boolean }) => {
      const t = target.trim();
      if (!t) {
        setError("Choisissez ou saisissez d'abord un équipement ou une recette cible.");
        return;
      }
      const mySeq = ++seq.current;
      setLoading(true);
      setError(null);
      try {
        const cleanedOwned: Record<string, number> = {};
        for (const [k, v] of Object.entries(owned)) if (v > 0) cleanedOwned[k] = v;
        const honeyNum = honey.trim() === "" ? undefined : Math.max(0, Number(honey) || 0);
        const res = await apiPost<PlanResourcesResult>("/api/plan/resources", {
          target: t,
          owned: cleanedOwned,
          honey: honeyNum,
          craftDepth,
        });
        if (mySeq !== seq.current) return;
        setResult(res);
        if (!opts?.silent) {
          // Rien à signaler : le résultat s'affiche directement.
        }
      } catch (err) {
        if (mySeq !== seq.current) return;
        setError(errorMessage(err));
      } finally {
        if (mySeq === seq.current) setLoading(false);
      }
    },
    [target, owned, honey, craftDepth],
  );

  // Re-planification automatique quand les quantités possédées ou la profondeur changent après un premier calcul.
  useEffect(() => {
    if (!result) return;
    const timer = window.setTimeout(() => {
      void runPlan({ silent: true });
    }, 260);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [owned, honey, craftDepth]);

  const setOwnedQty = (item: string, value: number) => {
    setOwned((prev) => ({ ...prev, [item]: value }));
  };

  const directItems = result ? Object.keys(result.direct).sort((a, b) => a.localeCompare(b)) : [];
  const rawItems = result ? Object.keys(result.raw).sort((a, b) => a.localeCompare(b)) : [];

  const pickTarget = (value: string) => {
    setTarget(value);
    setResult(null);
    setOwned({});
    setHoney("");
  };

  const missingCount = result ? Object.keys(result.missingDirect).length + Object.keys(result.missingRaw).length : 0;

  if (status !== "ready") return null;

  return (
    <div className="page">
      <PageHeader
        title="Resource Planner"
        subtitle="Calculez le coût complet d'un équipement ou d'une recette : ingrédients directs, expansion récursive en ingrédients bruts (profondeur configurable), miel nécessaire et manques en fonction de votre inventaire."
        icon={<PackageOpen size={22} />}
      />

      {refError && <ErrorBlock message={refError} />}

      <div className="planner-layout">
        <Card title="Cible & inventaire" icon={<ShoppingBasket size={15} />}>
          <div className="stack">
            <label className="field">
              <span className="field-label">
                <Search size={12} /> Équipement ou recette à obtenir
              </span>
              <input
                type="text"
                className="input"
                list="resource-targets"
                placeholder="Ex. Dark Scythe, Coconut Canister, Glue…"
                value={target}
                onChange={(e) => setTarget(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void runPlan();
                }}
              />
              <datalist id="resource-targets">
                {equipmentNames.map((n) => (
                  <option key={`eq-${n}`} value={n} />
                ))}
                {recipeKeys.map((n) => (
                  <option key={`rec-${n}`} value={n} />
                ))}
              </datalist>
            </label>

            <div className="row row-wrap row-gap-xs">
              <span className="muted small">Raccourcis :</span>
              {["Dark Scythe", "Coconut Canister", "Gummy Mask", "Star Jelly", "Super Smoothie"].map((name) => (
                <button key={name} type="button" className="chip chip-clickable" onClick={() => pickTarget(name)}>
                  {name}
                </button>
              ))}
            </div>

            <div className="row row-wrap row-gap-xs">
              <span className="muted small">Recettes :</span>
              {recipeKeys.map((name) => (
                <button key={name} type="button" className="chip chip-clickable" onClick={() => pickTarget(name)}>
                  {name}
                </button>
              ))}
            </div>

            <div className="form-grid form-grid-2">
              <label className="field">
                <span className="field-label">
                  <Coins size={12} /> Miel possédé (optionnel)
                </span>
                <input
                  type="number"
                  className="input"
                  min={0}
                  step="any"
                  placeholder="0"
                  value={honey}
                  onChange={(e) => setHoney(e.target.value)}
                />
              </label>
              <label className="field">
                <span className="field-label">Profondeur de craft : {craftDepth}</span>
                <input
                  type="range"
                  min={0}
                  max={12}
                  step={1}
                  value={craftDepth}
                  onChange={(e) => setCraftDepth(Number(e.target.value))}
                />
              </label>
            </div>
            <p className="muted small">
              Profondeur 0 = ingrédients directs sans décomposition ; 8 par défaut ; 12 maximum. Les recettes
              proviennent de BSSMeta (revues le 20 nov. 2026) : certaines peuvent avoir changé depuis.
            </p>

            <div className="row row-gap-sm row-wrap">
              <button type="button" className="btn btn-primary" onClick={() => void runPlan()} disabled={loading || !target.trim()}>
                {loading ? <span className="spinner spinner-sm" /> : <Play size={15} />}
                {result ? "Recalculer" : "Calculer les ressources"}
              </button>
              {(Object.keys(owned).length > 0 || honey || result) && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => {
                    setOwned({});
                    setHoney("");
                    setResult(null);
                  }}
                >
                  Réinitialiser
                </button>
              )}
            </div>
            {error && <ErrorBlock message={error} />}

            <Notice tone="info" title="Comment lire le résultat">
              Les lignes « directes » sont ce que demande la cible ; les lignes « brutes » sont le résultat de la
              décomposition récursive. Saisissez vos quantités possédées : les manques se recalculent automatiquement.
            </Notice>
          </div>
        </Card>

        <div className="stack">
          {!result && !loading && (
            <Card>
              <EmptyState title="Aucun plan de ressources">
                <p>
                  Choisissez un équipement ou une recette (Dark Scythe, Coconut Canister, Star Jelly…) puis lancez le
                  calcul. Vous pourrez ensuite saisir votre inventaire pour voir ce qu'il vous manque réellement.
                </p>
              </EmptyState>
            </Card>
          )}
          {loading && !result && (
            <Card>
              <LoadingBlock label="Décomposition des recettes…" />
            </Card>
          )}

          {result && (
            <>
              <Card
                title={`Plan pour : ${result.target}`}
                subtitle={
                  result.targetType === "equipment"
                    ? "Cible identifiée comme équipement (coût direct BSSMeta / wiki)."
                    : "Cible traitée comme recette de craft (rendement supposé de 1 par fabrication)."
                }
                icon={<Hammer size={16} />}
                actions={
                  <Badge tone={missingCount === 0 ? "good" : "warn"}>
                    {missingCount === 0 ? "Inventaire suffisant" : `${missingCount} manque(s)`}
                  </Badge>
                }
              >
                <div className="metrics-grid metrics-grid-4">
                  <div className="metric metric-gold">
                    <div className="metric-label">Miel nécessaire</div>
                    <div className="metric-value">{fmtCompact(result.honeyNeeded)}</div>
                    <div className="metric-hint">
                      Manque : <strong className={result.honeyMissing > 0 ? "text-bad" : "text-good"}>{fmtCompact(result.honeyMissing)}</strong>
                    </div>
                  </div>
                  <div className="metric metric-blue">
                    <div className="metric-label">Ingrédients directs</div>
                    <div className="metric-value">{directItems.length}</div>
                    <div className="metric-hint">
                      {sumValues(result.missingDirect)} unité(s) manquante(s)
                    </div>
                  </div>
                  <div className="metric metric-green">
                    <div className="metric-label">Ingrédients bruts</div>
                    <div className="metric-value">{rawItems.length}</div>
                    <div className="metric-hint">
                      {sumValues(result.missingRaw)} unité(s) manquante(s)
                    </div>
                  </div>
                  <div className="metric metric-purple">
                    <div className="metric-label">Étapes de craft</div>
                    <div className="metric-value">{result.expansion.length}</div>
                    <div className="metric-hint">Profondeur {craftDepth}</div>
                  </div>
                </div>

                <div className="detail-grid" style={{ marginTop: 12 }}>
                  <IngredientTable
                    title="Ingrédients directs"
                    quantities={result.direct}
                    missing={result.missingDirect}
                    owned={owned}
                    onOwnedChange={setOwnedQty}
                    highlightMissing
                  />
                  <IngredientTable
                    title="Ingrédients bruts (expansion récursive)"
                    quantities={result.raw}
                    missing={result.missingRaw}
                    owned={owned}
                    onOwnedChange={setOwnedQty}
                    highlightMissing
                  />
                </div>
              </Card>

              <Card
                title="Décomposition des crafts"
                subtitle="Chaque ingrédient craftable rencontré, la quantité requise et sa recette unitaire."
                icon={<ListTree size={16} />}
              >
                {result.expansion.length === 0 ? (
                  <p className="muted">
                    Aucun craft intermédiaire nécessaire (cible directe ou profondeur 0). Les ingrédients directs sont déjà
                    dans le panier brut.
                  </p>
                ) : (
                  <div className="table-wrap">
                    <table className="table">
                      <thead>
                        <tr>
                          <th>Ingrédient crafté</th>
                          <th className="num">Quantité</th>
                          <th>Recette unitaire</th>
                        </tr>
                      </thead>
                      <tbody>
                        {result.expansion.map((e, i) => (
                          <tr key={`${e.item}-${i}`}>
                            <td>
                              <strong>{e.item}</strong>{" "}
                              {e.crafted && (
                                <Badge tone="info">
                                  <Layers size={10} /> crafté
                                </Badge>
                              )}
                            </td>
                            <td className="num">{fmtNum(e.quantity)}</td>
                            <td>
                              {e.recipe
                                ? Object.entries(e.recipe)
                                    .map(([k, v]) => `${fmtNum(v)} × ${k}`)
                                    .join(" · ")
                                : "—"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>

              <Card title="Notes & sources">
                <ul className="plain-list">
                  {result.notes.map((n, i) => (
                    <li key={i}>{n}</li>
                  ))}
                </ul>
                {result.expansion.some((e) => e.crafted) && (
                  <div className="row row-wrap row-gap-xs" style={{ marginTop: 10 }}>
                    <span className="muted small">Recettes affichées :</span>
                    {recipeKeys.slice(0, 20).map((k) => (
                      <button key={k} type="button" className="chip chip-clickable" onClick={() => pickTarget(k)}>
                        {k}
                      </button>
                    ))}
                  </div>
                )}
                <div className="row row-wrap row-gap-sm" style={{ marginTop: 10 }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      const lines = [
                        `Plan de ressources — ${result.target}`,
                        `Miel nécessaire : ${fmtNum(result.honeyNeeded)} (manque ${fmtNum(result.honeyMissing)})`,
                        "",
                        "Ingrédients directs :",
                        ...Object.entries(result.direct).map(([k, v]) => `- ${k} : ${fmtNum(v)} (manque ${fmtNum(result.missingDirect[k] ?? 0)})`),
                        "",
                        "Ingrédients bruts :",
                        ...Object.entries(result.raw).map(([k, v]) => `- ${k} : ${fmtNum(v)} (manque ${fmtNum(result.missingRaw[k] ?? 0)})`),
                      ].join("\n");
                      void navigator.clipboard?.writeText(lines).then(
                        () => notify("Plan copié dans le presse-papiers."),
                        () => notify("Copie impossible dans cet environnement."),
                      );
                    }}
                  >
                    Copier le plan
                  </button>
                </div>
              </Card>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
