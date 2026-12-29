import { useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  CheckCircle2,
  Database,
  ExternalLink,
  Globe,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";
import { apiGet, errorMessage, type SourcesResponse } from "../lib/api.ts";
import { fmtDate, fmtNum } from "../lib/format.ts";
import { useHive } from "../state/HiveContext.tsx";
import {
  Badge,
  Card,
  EmptyState,
  ErrorBlock,
  LoadingBlock,
  PageHeader,
  StatusBadge,
} from "../components/ui.tsx";

const STATUS_LEGEND: { status: string; meaning: string }[] = [
  { status: "confirmé", meaning: "Vérifié sur au moins une source de référence à jour (wiki Stats, pages système, données de jeu dataminées cohérentes)." },
  { status: "expérimental", meaning: "Donnée communautaire non testée en jeu ou susceptible d'être rééquilibrée (ex. Hive Combos BSSMeta, presets de ruche)." },
  { status: "dataminé", meaning: "Extrait des données du jeu ; fiable pour la version dataminée, à re-vérifier après mise à jour." },
  { status: "théorique", meaning: "Interprétation ou formule dérivée non confirmée directement par une source de jeu (hypothèse explicitée)." },
  { status: "obsolète", meaning: "Information remplacée ou périmée : conservée pour historique, à ne plus utiliser pour décider." },
];

export function SourcesPage() {
  const { overview, openKnowledge } = useHive();
  const [data, setData] = useState<SourcesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [query, setQuery] = useState("");
  const [type, setType] = useState("");

  useEffect(() => {
    const t = window.setTimeout(() => setQuery(input.trim()), 250);
    return () => window.clearTimeout(t);
  }, [input]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    const params = new URLSearchParams();
    if (query) params.set("q", query);
    if (type) params.set("type", type);
    apiGet<SourcesResponse>(`/api/sources${params.toString() ? `?${params.toString()}` : ""}`, controller.signal)
      .then((res) => {
        setData(res);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if ((err as { name?: string })?.name === "AbortError") return;
        setError(errorMessage(err));
        setLoading(false);
      });
    return () => controller.abort();
  }, [query, type]);

  const sources = data?.sources ?? [];
  const types = useMemo(() => data?.types ?? [], [data]);

  return (
    <div className="page">
      <PageHeader
        title="Sources"
        subtitle="Toutes les sources utilisées par la base de connaissances : wiki Beeswarmsimulatorwiki.com (fiches abeilles, équipement, mécaniques), BSSwiki.org (wiki secondaire édité le 28 déc. 2026, utilisé pour trancher les divergences), BSSMeta (données JSON et guides 2026), guides communautaires et documents de référence. Chaque fiche de connaissance cite ses sources."
        icon={<Database size={22} />}
      />

      {overview && (
        <div className="metrics-grid metrics-grid-4">
          <div className="metric metric-blue">
            <div className="metric-label">
              <BookOpen size={13} /> Fiches de connaissance
            </div>
            <div className="metric-value">{fmtNum(overview.counts.knowledge)}</div>
            <div className="metric-hint">{Object.keys(overview.knowledgeByCategory).length} catégories</div>
          </div>
          <div className="metric metric-green">
            <div className="metric-label">
              <Globe size={13} /> Sources référencées
            </div>
            <div className="metric-value">{fmtNum(overview.counts.sources)}</div>
            <div className="metric-hint">collecte vérifiée le {fmtDate(overview.checkedAt)}</div>
          </div>
          <div className="metric metric-gold">
            <div className="metric-label">Version du jeu</div>
            <div className="metric-value metric-value-sm">{overview.gameVersion || "—"}</div>
            <div className="metric-hint">données générées le {fmtDate(overview.generatedAt)}</div>
          </div>
          <div className="metric metric-purple">
            <div className="metric-label">
              <ShieldCheck size={13} /> Statuts
            </div>
            <div className="metric-hint metric-hint-block">
              {Object.entries(overview.knowledgeByStatus).map(([s, n]) => (
                <span key={s} className="status-count">
                  <StatusBadge status={s} /> {n}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}

      <Card
        title="Légende des statuts"
        subtitle="Chaque fiche porte un statut, un niveau de confiance, une date de vérification et une version de jeu."
        icon={<ShieldCheck size={16} />}
      >
        <div className="legend-grid">
          {STATUS_LEGEND.map((l) => (
            <div key={l.status} className="legend-row">
              <StatusBadge status={l.status} />
              <span>{l.meaning}</span>
            </div>
          ))}
        </div>
        <p className="muted small" style={{ marginTop: 10 }}>
          Les fiches dérivées automatiquement (amulettes, abeilles, équipements à passifs, groupes de combos, champs)
          portent le badge « dérivée ». Les hypothèses restantes du moteur (ordre de calcul de capacité, interpolation
          linéaire des champs mixtes, plafond du 4e stack de Field Boost) sont signalées dans chaque résultat de calcul ;
          les faits vérifiés le 29 déc. 2026 (+5 % de collecte par niveau, Critical Power de base 200 %, Super-Crit ×2 pollen
          / ×1,33 dégâts, précision 1/2^écart, Loot Luck) sont documentés avec leurs sources.
        </p>
      </Card>

      <Card>
        <div className="filter-bar">
          <div className="search-box">
            <Search size={16} />
            <input
              type="search"
              className="input search-input"
              placeholder="Rechercher une source, un éditeur, une URL…"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              aria-label="Rechercher une source"
            />
            {input && (
              <button type="button" className="icon-btn" onClick={() => setInput("")} aria-label="Effacer">
                <X size={15} />
              </button>
            )}
          </div>
          <div className="row row-wrap row-gap-xs">
            <button type="button" className={`chip chip-clickable${type === "" ? " chip-active" : ""}`} onClick={() => setType("")}>
              Tous
            </button>
            {types.map((t) => (
              <button key={t} type="button" className={`chip chip-clickable${type === t ? " chip-active" : ""}`} onClick={() => setType(t)}>
                {t}
              </button>
            ))}
          </div>
        </div>
        <p className="muted small" style={{ marginTop: 8 }}>
          {loading ? "Chargement…" : `${fmtNum(sources.length)} source(s) affichée(s)`}
        </p>
      </Card>

      {error && <ErrorBlock message={error} onRetry={() => setQuery((q) => `${q} `.trim())} />}
      {loading && sources.length === 0 && (
        <Card>
          <LoadingBlock label="Chargement des sources…" />
        </Card>
      )}
      {!loading && !error && sources.length === 0 && (
        <Card>
          <EmptyState title="Aucune source trouvée">
            <p>Essayez un autre mot-clé ou retirez le filtre de type.</p>
          </EmptyState>
        </Card>
      )}

      <div className="sources-grid">
        {sources.map((s) => (
          <article key={s.id} className="source-card">
            <div className="row row-between row-gap-sm">
              <Badge tone={s.type === "wiki" ? "blue" : s.type === "guide" ? "purple" : "gold"}>{s.type}</Badge>
              <span className="muted small">vérifiée le {fmtDate(s.checkedAt)}</span>
            </div>
            <h3>
              <a href={s.url} target="_blank" rel="noreferrer noopener">
                {s.title} <ExternalLink size={13} />
              </a>
            </h3>
            <p className="muted small source-meta">
              {s.publisher} · mise à jour source : {fmtDate(s.updated)}
            </p>
            {s.note && <p className="small">{s.note}</p>}
            <code className="source-url">{s.url}</code>
          </article>
        ))}
      </div>

      <Card title="Garanties & limites">
        <div className="stack">
          <p className="row row-gap-sm row-start">
            <CheckCircle2 size={16} className="text-good" />
            <span>
              <strong>Ce que l'agent fait :</strong> citer ses sources, distinguer faits et hypothèses, demander les
              données manquantes, signaler les incertitudes et l'obsolescence, refuser d'inventer une formule ou une
              statistique absente de la base.
            </span>
          </p>
          <p className="row row-gap-sm row-start">
            <CheckCircle2 size={16} className="text-good" />
            <span>
              <strong>Fraîcheur :</strong> collecte du 29 décembre 2026 ; pages wiki à jour au 28–29 décembre 2026 ;
              données BSSMeta vérifiées du 20 au 25 décembre 2026. Les guides communautaires sont marqués « expérimental »
              ou « recommandation communautaire ».
            </span>
          </p>
          <p className="row row-gap-sm row-start">
            <CheckCircle2 size={16} className="text-good" />
            <span>
              <strong>Distinction des natures :</strong> optimisation mathématique (formules du moteur), théorique
              (interprétations marquées), empirique / communautaire (guides, combos, presets) et estimation
              (optimiseur heuristique, comparaisons).
            </span>
          </p>
          <div className="row row-wrap row-gap-xs">
            {["bee-overview", "progression", "meta-blue", "field-boost", "star-amulet"].map((id) => (
              <button key={id} type="button" className="chip chip-clickable" onClick={() => openKnowledge(id)}>
                <BookOpen size={11} /> {id}
              </button>
            ))}
          </div>
        </div>
      </Card>
    </div>
  );
}
