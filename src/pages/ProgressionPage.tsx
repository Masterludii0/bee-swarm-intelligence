import { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  BookOpen,
  Calculator,
  Candy,
  Coins,
  Compass,
  Flag,
  Layers,
  Play,
  TrendingUp,
} from "lucide-react";
import type { LevelingData, PlanLevelingResult } from "@shared/types.ts";
import { apiGet, apiPost, errorMessage } from "../lib/api.ts";
import { fmtCompact, fmtDate, fmtNum } from "../lib/format.ts";
import { useHive, type PageId } from "../state/HiveContext.tsx";
import { Badge, Card, EmptyState, ErrorBlock, LoadingBlock, Notice, PageHeader } from "../components/ui.tsx";

const ROADMAP: { title: string; description: string; page: PageId; cta: string }[] = [
  {
    title: "1. Structurer sa ruche",
    description:
      "Composez votre ruche (25 emplacements au départ), réglez les niveaux, Gifted et mutations, et chargez un preset Mixed early / mid game comme cible de progression.",
    page: "hive",
    cta: "Hive Builder",
  },
  {
    title: "2. Vérifier ses statistiques",
    description:
      "Contrôlez capacité, pollen, conversion et combat de votre configuration actuelle avec les hypothèses du moteur explicitées (ordre de calcul de capacité, +5 % de collecte par niveau confirmé, +10 % de conversion).",
    page: "calculator",
    cta: "Stats Calculator",
  },
  {
    title: "3. Financer les emplacements & le stuff",
    description:
      "Prix des emplacements 26 à 50, coût complet d'un équipement ou d'une recette avec expansion récursive et suivi de votre inventaire.",
    page: "resources",
    cta: "Resource Planner",
  },
  {
    title: "4. Monter en niveau",
    description:
      "Calculez le bond nécessaire, les Treats et le miel pour passer une abeille d'un niveau à un autre, avec bonus Gifted Puppy Bee.",
    page: "progression",
    cta: "Ce calculateur",
  },
  {
    title: "5. Comparer et optimiser",
    description:
      "Comparez plusieurs configurations (instantanés) sur les mêmes hypothèses, puis testez l'optimiseur heuristique par couleur et objectif.",
    page: "compare",
    cta: "Comparateur",
  },
  {
    title: "6. Suivre quêtes et combats",
    description:
      "Filtrez les quêtes des PNJ par palier ou champ, estimez les vagues nécessaires contre les monstres et préparez vos butins.",
    page: "quests",
    cta: "Quest Planner",
  },
];

export function ProgressionPage() {
  const { status, bees, defaultLevel, openKnowledge, setPage } = useHive();
  const [leveling, setLeveling] = useState<LevelingData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [beeId, setBeeId] = useState("");
  const [fromLevel, setFromLevel] = useState(Math.max(1, defaultLevel));
  const [toLevel, setToLevel] = useState(25);
  const [currentBond, setCurrentBond] = useState("");
  const [treatPrice, setTreatPrice] = useState("1000");
  const [bondPct, setBondPct] = useState("");
  const [usePuppy, setUsePuppy] = useState(true);
  const [result, setResult] = useState<PlanLevelingResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    apiGet<LevelingData>("/api/leveling")
      .then((res) => {
        if (!cancelled) setLeveling(res);
      })
      .catch((err: unknown) => {
        if (!cancelled) setLoadError(errorMessage(err));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const run = async () => {
    setLoading(true);
    setError(null);
    try {
      const body: Record<string, unknown> = {
        fromLevel,
        toLevel,
        treatPrice: treatPrice.trim() === "" ? undefined : Number(treatPrice),
        useGiftedPuppy: usePuppy,
      };
      if (beeId) body.beeId = beeId;
      if (currentBond.trim() !== "") body.currentBond = Math.max(0, Number(currentBond) || 0);
      if (bondPct.trim() !== "") body.bondFromTreatsPct = Number(bondPct) || 0;
      const res = await apiPost<PlanLevelingResult>("/api/plan/leveling", body);
      setResult(res);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  // Calcul initial dès que les données de leveling sont prêtes.
  useEffect(() => {
    if (leveling && !result) void run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leveling]);

  const bondTable = useMemo(() => {
    if (!leveling) return [];
    const rows: { level: number; bond: number; cumulative: number }[] = [];
    let cum = 0;
    for (let lvl = 2; lvl <= 25; lvl++) {
      const bond = leveling.bondToReach[String(lvl)] ?? 0;
      cum += bond;
      rows.push({ level: lvl, bond, cumulative: cum });
    }
    return rows;
  }, [leveling]);

  if (status !== "ready") return null;

  return (
    <div className="page">
      <PageHeader
        title="Progression"
        subtitle="Planifiez le leveling d'une abeille (bond, Treats, miel), consultez les tables de référence (bond par niveau, friandises, bonus) et suivez une feuille de route d'optimisation étape par étape."
        icon={<TrendingUp size={22} />}
      />

      {loadError && <ErrorBlock message={loadError} />}

      <div className="planner-layout">
        <Card title="Calculateur de leveling" icon={<Calculator size={15} />}>
          <div className="stack">
            <label className="field">
              <span className="field-label">Abeille (optionnel)</span>
              <select className="input" value={beeId} onChange={(e) => setBeeId(e.target.value)}>
                <option value="">Générique (sans abeille précise)</option>
                {[...bees]
                  .sort((a, b) => a.name.localeCompare(b.name))
                  .map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
              </select>
            </label>

            <div className="form-grid form-grid-2">
              <label className="field">
                <span className="field-label">Niveau de départ : {fromLevel}</span>
                <input type="range" min={1} max={25} value={fromLevel} onChange={(e) => setFromLevel(Number(e.target.value))} />
              </label>
              <label className="field">
                <span className="field-label">Niveau cible : {toLevel}</span>
                <input type="range" min={1} max={25} value={toLevel} onChange={(e) => setToLevel(Number(e.target.value))} />
              </label>
            </div>

            <div className="form-grid form-grid-2">
              <label className="field">
                <span className="field-label">Bond déjà accumulé (optionnel)</span>
                <input
                  type="number"
                  className="input"
                  min={0}
                  step="any"
                  placeholder="0"
                  value={currentBond}
                  onChange={(e) => setCurrentBond(e.target.value)}
                />
              </label>
              <label className="field">
                <span className="field-label">
                  <Coins size={12} /> Prix d'un Treat (miel) — 100 à 10 000
                </span>
                <input
                  type="number"
                  className="input"
                  min={0}
                  step="any"
                  value={treatPrice}
                  onChange={(e) => setTreatPrice(e.target.value)}
                />
              </label>
            </div>

            <label className="field">
              <span className="field-label">Bond From Treats déjà possédé (%) — ex. 0, 10, 25…</span>
              <input
                type="number"
                className="input"
                min={-100}
                max={1000}
                step="any"
                placeholder="0"
                value={bondPct}
                onChange={(e) => setBondPct(e.target.value)}
              />
            </label>

            <label className="checkbox-field">
              <input type="checkbox" checked={usePuppy} onChange={(e) => setUsePuppy(e.target.checked)} />
              <span>Gifted Puppy Bee dans la ruche (+20 % Bond From Treats)</span>
            </label>

            <button type="button" className="btn btn-primary" onClick={() => void run()} disabled={loading || !leveling}>
              {loading ? <span className="spinner spinner-sm" /> : <Play size={15} />}
              Calculer le leveling
            </button>
            {error && <ErrorBlock message={error} />}

            <Notice tone="info" title="Méthode">
              Bond nécessaire = somme des bonds des niveaux traversés (table wiki Bond, revue le 20 nov. 2026). Un Treat
              donne 10 bond de base, majoré par Bond From Treats et le bonus Gifted Puppy (+20 %). Le bonus de friandise
              préférée (×2) et les autres friandises ne sont pas inclus. Les valeurs de bond par niveau proviennent de la
              page Bond. Le taux de collecte par niveau est désormais +5 % (confirmé par Bond le 17 déc. 2026 et BSSwiki
              le 28 déc. 2026 ; la page Stats qui indique +10 % est obsolète) ; la production reste à +10 %.
            </Notice>
          </div>
        </Card>

        <div className="stack">
          {result && (
            <>
              <Card
                title={result.beeName ? `Plan de leveling — ${result.beeName}` : "Plan de leveling (générique)"}
                subtitle={`Niveau ${result.fromLevel} → ${result.toLevel}${result.bondFromTreatsPct > 0 ? ` · Bond From Treats +${fmtNum(result.bondFromTreatsPct, 1)} %` : ""}`}
                icon={<Flag size={16} />}
              >
                <div className="metrics-grid metrics-grid-4">
                  <div className="metric metric-purple">
                    <div className="metric-label">Bond nécessaire</div>
                    <div className="metric-value">{fmtCompact(result.bondNeeded)}</div>
                    <div className="metric-hint">après bond déjà accumulé</div>
                  </div>
                  <div className="metric metric-gold">
                    <div className="metric-label">
                      <Candy size={13} /> Treats nécessaires
                    </div>
                    <div className="metric-value">{fmtNum(result.treats)}</div>
                    <div className="metric-hint">{fmtNum(result.treatBond, 2)} bond par Treat</div>
                  </div>
                  <div className="metric metric-green">
                    <div className="metric-label">Miel nécessaire</div>
                    <div className="metric-value">{fmtCompact(result.honeys)}</div>
                    <div className="metric-hint">à {fmtNum(result.treatPrice)} miel / Treat</div>
                  </div>
                  <div className="metric metric-blue">
                    <div className="metric-label">Paliers traversés</div>
                    <div className="metric-value">{result.levels.length}</div>
                    <div className="metric-hint">niveaux {result.fromLevel} → {result.toLevel}</div>
                  </div>
                </div>

                {result.levels.length === 0 ? (
                  <p className="muted" style={{ marginTop: 10 }}>
                    Les niveaux de départ et d'arrivée sont identiques : aucun bond à fournir.
                  </p>
                ) : (
                  <div className="table-wrap" style={{ marginTop: 12 }}>
                    <table className="table">
                      <thead>
                        <tr>
                          <th className="num">Niveau atteint</th>
                          <th className="num">Bond du palier</th>
                          <th className="num">Bond cumulé</th>
                          <th className="num">Treats pour ce palier</th>
                        </tr>
                      </thead>
                      <tbody>
                        {result.levels
                          .slice()
                          .reverse()
                          .map((l) => {
                            const tpl = result.treatsPerLevel.find((t) => t.level === l.level);
                            return (
                              <tr key={l.level}>
                                <td className="num">
                                  <strong>{l.level}</strong>
                                </td>
                                <td className="num">{fmtCompact(l.bond)}</td>
                                <td className="num">{fmtCompact(l.cumulative)}</td>
                                <td className="num">{tpl ? fmtNum(tpl.treats) : "—"}</td>
                              </tr>
                            );
                          })}
                      </tbody>
                    </table>
                  </div>
                )}

                <ul className="plain-list muted small" style={{ marginTop: 10 }}>
                  {result.notes.map((n, i) => (
                    <li key={i}>{n}</li>
                  ))}
                </ul>
              </Card>
            </>
          )}
          {!result && loading && (
            <Card>
              <LoadingBlock label="Chargement des données de leveling…" />
            </Card>
          )}
        </div>
      </div>

      <div className="detail-grid" style={{ marginTop: 4 }}>
        <Card
          title="Feuille de route d'optimisation"
          subtitle="Chaque étape renvoie vers l'outil correspondant, alimenté par la ruche partagée."
          icon={<Compass size={16} />}
        >
          <ol className="roadmap-list">
            {ROADMAP.map((step) => (
              <li key={step.title}>
                <div>
                  <strong>{step.title}</strong>
                  <p className="muted small">{step.description}</p>
                </div>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPage(step.page)}>
                  {step.cta} <ArrowRight size={13} />
                </button>
              </li>
            ))}
          </ol>
          <div className="row row-wrap row-gap-sm" style={{ marginTop: 10 }}>
            {["progression", "leveling-bond-treats", "hive-slots", "boosting", "meta-mixed-early"].map((id) => (
              <button key={id} type="button" className="chip chip-clickable" onClick={() => openKnowledge(id)}>
                <BookOpen size={11} /> {id}
              </button>
            ))}
          </div>
        </Card>

        <div className="stack">
          {leveling && (
            <Card
              title="Tables de référence"
              subtitle={`Version ${leveling.version} · revu le ${fmtDate(leveling.reviewed)}`}
              icon={<Layers size={16} />}
            >
              <details className="details-block" open>
                <summary>Friandises et bond apporté</summary>
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Friandise</th>
                        <th className="num">Bond</th>
                        <th>Note</th>
                      </tr>
                    </thead>
                    <tbody>
                      {leveling.treats.map((t) => (
                        <tr key={t.id}>
                          <td>
                            <strong>{t.name}</strong>
                          </td>
                          <td className="num">{fmtNum(t.bond)}</td>
                          <td className="muted small">{t.note ?? "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="muted small" style={{ marginTop: 6 }}>
                  {leveling.treatPrice.note}
                </p>
              </details>

              <details className="details-block">
                <summary>Bonus de Bond From Treats</summary>
                <ul className="plain-list">
                  {leveling.bonuses.map((b) => (
                    <li key={b.id}>
                      <strong>{b.label}</strong> : +{fmtNum(b.percent)} %
                    </li>
                  ))}
                  <li>
                    <strong>Moon Amulet (max)</strong> : +{fmtNum(leveling.moonAmuletMax)} %
                  </li>
                </ul>
              </details>

              <details className="details-block">
                <summary>Bond par niveau (niveau 2 à 25)</summary>
                <div className="table-wrap bond-table">
                  <table className="table">
                    <thead>
                      <tr>
                        <th className="num">Niv.</th>
                        <th className="num">Bond</th>
                        <th className="num">Cumulé</th>
                      </tr>
                    </thead>
                    <tbody>
                      {bondTable.map((r) => (
                        <tr key={r.level}>
                          <td className="num">{r.level}</td>
                          <td className="num">{fmtCompact(r.bond)}</td>
                          <td className="num">{fmtCompact(r.cumulative)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>

              <p className="muted small" style={{ marginTop: 8 }}>
                {leveling._note}
              </p>
            </Card>
          )}

          {!leveling && !loadError && (
            <Card>
              <LoadingBlock label="Chargement des tables de leveling…" />
            </Card>
          )}

          {leveling && (
            <Card title="Liens utiles">
              <div className="row row-wrap row-gap-xs">
                <Badge tone="info">Tables sourcées wiki / BSSMeta</Badge>
                <button type="button" className="chip chip-clickable" onClick={() => setPage("hive")}>
                  <BookOpen size={11} /> Ouvrir le Hive Builder
                </button>
                <button type="button" className="chip chip-clickable" onClick={() => setPage("resources")}>
                  <BookOpen size={11} /> Coût des emplacements et équipements
                </button>
              </div>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
