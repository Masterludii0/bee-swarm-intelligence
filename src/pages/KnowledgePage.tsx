import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BookOpen,
  ExternalLink,
  Filter,
  FlaskConical,
  Library,
  Search,
  Sigma,
  Tag,
  X,
} from "lucide-react";
import type { KnowledgeEntry, KnowledgeStatus } from "@shared/types.ts";
import {
  apiGet,
  errorMessage,
  type KnowledgeListResponse,
} from "../lib/api.ts";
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

const STATUS_ORDER: KnowledgeStatus[] = ["confirmé", "expérimental", "dataminé", "théorique", "obsolète"];

function TextSection({ title, items }: { title: string; items: string[] }) {
  if (!items || items.length === 0) return null;
  return (
    <section className="kd-section">
      <h4>{title}</h4>
      <ul className="plain-list">
        {items.map((it, i) => (
          <li key={i}>{it}</li>
        ))}
      </ul>
    </section>
  );
}

export function KnowledgeDetail({ entry }: { entry: KnowledgeEntry }) {
  return (
    <article className="knowledge-detail">
      <header className="kd-head">
        <div className="row row-wrap row-gap-sm">
          <Badge tone="info">{entry.category}</Badge>
          <StatusBadge status={entry.status} />
          <Badge tone="neutral">Confiance : {entry.confidence}</Badge>
          <Badge tone="neutral">Version du jeu : {entry.gameVersion}</Badge>
          <Badge tone="neutral">Vérifié le {fmtDate(entry.verifiedAt)}</Badge>
          {entry.derived && (
            <Badge tone="warn" title="Fiche dérivée automatiquement d'une source structurée">
              <FlaskConical size={11} /> dérivée
            </Badge>
          )}
        </div>
        <h2>{entry.name}</h2>
        <p className="kd-summary">{entry.summary}</p>
      </header>

      <section className="kd-section">
        <h4>Description</h4>
        <p>{entry.description}</p>
      </section>

      <section className="kd-section">
        <h4>Fonctionnement</h4>
        <p>{entry.howItWorks}</p>
      </section>

      {entry.formulas.length > 0 && (
        <section className="kd-section">
          <h4>
            <Sigma size={14} /> Formules
          </h4>
          <div className="formula-list">
            {entry.formulas.map((f, i) => (
              <div key={i} className="formula-item">
                <div className="formula-name">{f.name}</div>
                <code className="formula-expr">{f.expression}</code>
                {f.note && <div className="muted small">{f.note}</div>}
              </div>
            ))}
          </div>
        </section>
      )}

      <TextSection title="Statistiques concernées" items={entry.stats} />
      <TextSection title="Valeurs & paliers" items={entry.values.map((v) => `${v.label} : ${v.value}`)} />
      <TextSection title="Multiplicateurs & formules chiffrées" items={entry.multipliers} />
      <TextSection title="Conditions" items={entry.conditions} />
      <TextSection title="Interactions" items={entry.interactions} />
      <TextSection title="Synergies" items={entry.synergies} />
      <TextSection title="Restrictions & limites" items={entry.restrictions} />
      <TextSection title="Exemples" items={entry.examples} />

      {entry.tags.length > 0 && (
        <section className="kd-section">
          <h4>
            <Tag size={14} /> Tags
          </h4>
          <div className="row row-wrap row-gap-xs">
            {entry.tags.map((t) => (
              <span key={t} className="chip">
                {t}
              </span>
            ))}
          </div>
        </section>
      )}

      <section className="kd-section">
        <h4>
          <Library size={14} /> Sources ({entry.sources.length})
        </h4>
        <ul className="source-list">
          {entry.sources.map((s) => (
            <li key={s.key}>
              <a href={s.url} target="_blank" rel="noreferrer noopener">
                {s.title} <ExternalLink size={12} />
              </a>
              <span className="muted small"> — {s.url}</span>
            </li>
          ))}
        </ul>
      </section>
      <p className="muted small">
        ID : <code>{entry.id}</code> · ingéré le {fmtDate(entry.ingestedAt)}
      </p>
    </article>
  );
}

export function KnowledgePage() {
  const { overview, knowledgeFocusId } = useHive();
  const [input, setInput] = useState("");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState("");
  const [data, setData] = useState<KnowledgeListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<KnowledgeEntry | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);
  const focusHandled = useRef<string | null>(null);

  const categories = useMemo(() => Object.keys(overview?.knowledgeByCategory ?? {}).sort(), [overview]);
  const statuses = useMemo(() => {
    const found = Object.keys(overview?.knowledgeByStatus ?? {});
    return [...STATUS_ORDER.filter((s) => found.includes(s)), ...found.filter((s) => !STATUS_ORDER.includes(s as KnowledgeStatus))];
  }, [overview]);

  // Debounce de la recherche plein texte.
  useEffect(() => {
    const t = window.setTimeout(() => setQuery(input.trim()), 280);
    return () => window.clearTimeout(t);
  }, [input]);

  const fetchList = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      const params = new URLSearchParams();
      if (query) params.set("q", query);
      if (category) params.set("category", category);
      if (status) params.set("status", status);
      // La base étendue dépasse 100 fiches : on demande tout (plafond API : 250) pour les filtres et la recherche.
      params.set("limit", "250");
      try {
        const res = await apiGet<KnowledgeListResponse>(`/api/knowledge?${params.toString()}`, signal);
        setData(res);
        setSelected((prev) => {
          if (!prev) return null;
          return res.entries.find((e) => e.id === prev.id) ?? prev;
        });
      } catch (err) {
        if ((err as { name?: string })?.name === "AbortError") return;
        setError(errorMessage(err));
      } finally {
        setLoading(false);
      }
    },
    [query, category, status],
  );

  useEffect(() => {
    const controller = new AbortController();
    void fetchList(controller.signal);
    return () => controller.abort();
  }, [fetchList]);

  // Ouverture directe d'une fiche depuis le chat ou une autre page.
  useEffect(() => {
    if (!knowledgeFocusId) return;
    if (focusHandled.current === knowledgeFocusId && selected?.id === knowledgeFocusId) return;
    focusHandled.current = knowledgeFocusId;
    let cancelled = false;
    setDetailError(null);
    apiGet<KnowledgeEntry>(`/api/knowledge/${encodeURIComponent(knowledgeFocusId)}`)
      .then((entry) => {
        if (!cancelled) setSelected(entry);
      })
      .catch((err) => {
        if (!cancelled) setDetailError(errorMessage(err));
      });
    return () => {
      cancelled = true;
    };
  }, [knowledgeFocusId, selected?.id]);

  // Sélection par défaut : première fiche de la liste.
  useEffect(() => {
    if (selected || !data || data.entries.length === 0 || knowledgeFocusId) return;
    setSelected(data.entries[0]);
  }, [data, selected, knowledgeFocusId]);

  const entries = data?.entries ?? [];
  const searching = !!query;

  return (
    <div className="page">
      <PageHeader
        title="Knowledge Base"
        subtitle="Fiches structurées et sourcées : description, fonctionnement, statistiques, formules, conditions, synergies, exemples, statut, confiance et date de vérification. Recherche hybride BM25 (FTS5) + lexicale."
        icon={<BookOpen size={22} />}
      />

      <div className="knowledge-layout">
        <aside className="knowledge-list-pane">
          <Card className="sticky-filter">
            <div className="search-box">
              <Search size={16} />
              <input
                type="search"
                className="input search-input"
                placeholder="Rechercher (ex. field boost, nectar, critical…)"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                aria-label="Rechercher dans la base de connaissances"
              />
              {input && (
                <button type="button" className="icon-btn" onClick={() => setInput("")} aria-label="Effacer la recherche">
                  <X size={15} />
                </button>
              )}
            </div>
            <div className="form-grid form-grid-2" style={{ marginTop: 10 }}>
              <label className="field">
                <span className="field-label">
                  <Filter size={12} /> Catégorie
                </span>
                <select className="input" value={category} onChange={(e) => setCategory(e.target.value)}>
                  <option value="">Toutes</option>
                  {categories.map((c) => (
                    <option key={c} value={c}>
                      {c} ({overview?.knowledgeByCategory[c] ?? 0})
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span className="field-label">Statut</span>
                <select className="input" value={status} onChange={(e) => setStatus(e.target.value)}>
                  <option value="">Tous</option>
                  {statuses.map((s) => (
                    <option key={s} value={s}>
                      {s} ({overview?.knowledgeByStatus[s] ?? 0})
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="row row-between" style={{ marginTop: 10 }}>
              <span className="muted small">
                {loading ? "Recherche…" : `${fmtNum(data?.total ?? 0)} fiche(s)${searching ? " · pertinence hybride" : ""}`}
              </span>
              {(category || status || input) && (
                <button
                  type="button"
                  className="link-btn"
                  onClick={() => {
                    setInput("");
                    setCategory("");
                    setStatus("");
                  }}
                >
                  Réinitialiser
                </button>
              )}
            </div>
          </Card>

          <div className="knowledge-list">
            {loading && entries.length === 0 && <LoadingBlock label="Chargement des fiches…" />}
            {error && <ErrorBlock message={error} onRetry={() => void fetchList()} />}
            {!loading && !error && entries.length === 0 && (
              <EmptyState title="Aucune fiche trouvée">
                <p>Essayez une autre formulation, ou retirez les filtres de catégorie / statut.</p>
              </EmptyState>
            )}
            {entries.map((e) => (
              <button
                key={e.id}
                type="button"
                className={`knowledge-item${selected?.id === e.id ? " is-selected" : ""}`}
                onClick={() => {
                  focusHandled.current = e.id;
                  setSelected(e);
                  setDetailError(null);
                }}
              >
                <div className="knowledge-item-head">
                  <strong>{e.name}</strong>
                  <StatusBadge status={e.status} />
                </div>
                <div className="knowledge-item-meta">
                  <span>{e.category}</span>
                  {searching && typeof e.score === "number" && <span>score {fmtNum(e.score, 3)}</span>}
                </div>
                <p className="knowledge-item-summary">{e.summary}</p>
              </button>
            ))}
          </div>
        </aside>

        <div className="knowledge-detail-pane">
          {detailError && <ErrorBlock message={detailError} />}
          {selected ? (
            <Card>
              <KnowledgeDetail entry={selected} />
            </Card>
          ) : (
            <Card>
              <EmptyState title="Sélectionnez une fiche">
                <p>
                  Choisissez une entrée dans la liste ou lancez une recherche. Chaque fiche indique son statut
                  (confirmé, expérimental, dataminé, théorique, obsolète), son niveau de confiance et ses sources.
                </p>
              </EmptyState>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
