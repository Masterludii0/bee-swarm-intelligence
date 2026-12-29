import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  Backpack,
  CheckCircle2,
  ExternalLink,
  Gem,
  Grid3X3,
  Search,
  Sparkles,
  Star,
  Wand2,
  X,
} from "lucide-react";
import type { Amulet, Beequip, Equipment } from "@shared/types.ts";
import { equipmentFitsSlot } from "@shared/stats.ts";
import { formatEffect } from "@shared/effects.ts";
import {
  apiGet,
  errorMessage,
  type AmuletsResponse,
  type BeequipsResponse,
} from "../lib/api.ts";
import { fmtCompact, fmtDate, fmtNum } from "../lib/format.ts";
import { useHive } from "../state/HiveContext.tsx";
import {
  Badge,
  Card,
  EmptyState,
  ErrorBlock,
  LoadingBlock,
  Notice,
  PageHeader,
  Tabs,
} from "../components/ui.tsx";

type EquipmentTab = "gear" | "amulets" | "beequips" | "slots";

const KIND_LABELS: Record<string, string> = {
  tool: "Outil",
  bag: "Sac",
  mask: "Masque / chapeau",
  guard: "Épaule",
  belt: "Ceinture",
  boots: "Bottes",
};

function GearTab() {
  const { equipment, equipmentById, loadout, loadoutSlots, setLoadoutSlot, notify } = useHive();
  const [search, setSearch] = useState("");
  const [kind, setKind] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const kinds = useMemo(() => [...new Set(equipment.map((e) => e.kind))], [equipment]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return equipment
      .filter((e) => (kind ? e.kind === kind : true))
      .filter((e) =>
        q
          ? `${e.name} ${e.id} ${e.category} ${e.stats.join(" ")} ${e.passives.map((p) => p.name).join(" ")}`.toLowerCase().includes(q)
          : true,
      )
      .sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name));
  }, [equipment, kind, search]);

  const selected: Equipment | null = selectedId ? equipmentById.get(selectedId) ?? null : filtered[0] ?? null;

  // Emplacements où l'objet sélectionné peut être équipé.
  const fittingSlots = selected ? loadoutSlots.filter((spec) => equipmentFitsSlot(selected, spec)) : [];
  const equippedIn = selected
    ? loadoutSlots.filter((spec) => loadout[spec.slot] === selected.id && equipmentFitsSlot(selected, spec))
    : [];

  return (
    <div className="equipment-layout">
      <div className="stack">
        <Card className="sticky-filter">
          <div className="search-box">
            <Search size={16} />
            <input
              type="search"
              className="input search-input"
              placeholder="Rechercher un équipement, un passif…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Rechercher un équipement"
            />
            {search && (
              <button type="button" className="icon-btn" onClick={() => setSearch("")} aria-label="Effacer">
                <X size={15} />
              </button>
            )}
          </div>
          <div className="row row-between row-wrap row-gap-sm" style={{ marginTop: 10 }}>
            <div className="row row-wrap row-gap-xs">
              <button type="button" className={`chip chip-clickable${kind === "" ? " chip-active" : ""}`} onClick={() => setKind("")}>
                Tous ({equipment.length})
              </button>
              {kinds.map((k) => (
                <button key={k} type="button" className={`chip chip-clickable${kind === k ? " chip-active" : ""}`} onClick={() => setKind(k)}>
                  {KIND_LABELS[k] ?? k} ({equipment.filter((e) => e.kind === k).length})
                </button>
              ))}
            </div>
            <span className="muted small">{filtered.length} objet(s)</span>
          </div>
        </Card>

        <div className="equipment-list">
          {filtered.length === 0 && (
            <EmptyState title="Aucun équipement trouvé">
              <p>Essayez un autre mot-clé ou retirez le filtre de catégorie.</p>
            </EmptyState>
          )}
          {filtered.map((item) => {
            const isEquipped = Object.values(loadout).includes(item.id);
            return (
              <button
                key={item.id}
                type="button"
                className={`equipment-item${selected?.id === item.id ? " is-selected" : ""}`}
                onClick={() => setSelectedId(item.id)}
              >
                <div className="row row-between row-gap-sm">
                  <strong>{item.name}</strong>
                  {isEquipped && (
                    <Badge tone="good">
                      <CheckCircle2 size={10} /> équipé
                    </Badge>
                  )}
                </div>
                <div className="row row-wrap row-gap-xs">
                  <Badge tone="neutral">{KIND_LABELS[item.kind] ?? item.kind}</Badge>
                  {item.slotDetail && <Badge tone="info">{item.slotDetail}</Badge>}
                  <span className="muted small">{item.category}</span>
                </div>
                <p className="muted small equipment-item-preview">{item.stats.slice(0, 2).join(" · ") || "—"}</p>
              </button>
            );
          })}
        </div>
      </div>

      <div className="stack">
        {!selected ? (
          <Card>
            <EmptyState title="Sélectionnez un équipement">
              <p>Choisissez un objet dans la liste pour voir ses statistiques, passifs, effets chiffrés et coût.</p>
            </EmptyState>
          </Card>
        ) : (
          <>
            <Card
              title={
                <span className="row row-gap-sm row-wrap">
                  {selected.name}
                  <Badge tone="neutral">{KIND_LABELS[selected.kind] ?? selected.kind}</Badge>
                  {selected.slotDetail && <Badge tone="info">{selected.slotDetail}</Badge>}
                </span>
              }
              subtitle={`${selected.category}${selected.verifiedAt ? ` · vérifié le ${fmtDate(selected.verifiedAt)}` : ""}`}
              icon={<Backpack size={16} />}
              actions={
                <a className="btn btn-ghost btn-sm" href={selected.url} target="_blank" rel="noreferrer noopener">
                  <ExternalLink size={14} /> Source
                </a>
              }
            >
              <div className="stack">
                <div className="row row-wrap row-gap-sm">
                  {fittingSlots.length === 0 ? (
                    <span className="muted small">Aucun emplacement compatible trouvé.</span>
                  ) : (
                    fittingSlots.map((spec) => {
                      const active = loadout[spec.slot] === selected.id;
                      return (
                        <button
                          key={spec.slot}
                          type="button"
                          className={`btn btn-sm ${active ? "btn-ghost" : "btn-secondary"}`}
                          disabled={active}
                          onClick={() => {
                            setLoadoutSlot(spec.slot, selected.id);
                            notify(`${selected.name} équipé (${spec.label}).`);
                          }}
                        >
                          {active ? <CheckCircle2 size={14} /> : <Wand2 size={14} />}
                          {active ? `Équipé : ${spec.label}` : `Équiper : ${spec.label}`}
                        </button>
                      );
                    })
                  )}
                </div>
                {equippedIn.length > 0 && (
                  <p className="muted small">
                    Emplacement(s) actuel(s) : {equippedIn.map((s) => s.label).join(", ")}.
                  </p>
                )}

                <section className="kd-section">
                  <h4>Statistiques & effets (lignes de la source)</h4>
                  {selected.stats.length === 0 ? (
                    <p className="muted">Aucune ligne de statistique.</p>
                  ) : (
                    <ul className="effect-lines">
                      {selected.stats.map((line, i) => (
                        <li key={i}>{line}</li>
                      ))}
                    </ul>
                  )}
                </section>

                {selected.passives.length > 0 && (
                  <section className="kd-section">
                    <h4>Passifs</h4>
                    <ul className="plain-list">
                      {selected.passives.map((p, i) => (
                        <li key={i}>
                          <strong>{p.name}</strong>
                          {p.requirement ? <span className="muted"> — {p.requirement}</span> : null}
                        </li>
                      ))}
                    </ul>
                  </section>
                )}

                <section className="kd-section">
                  <h4>Effets interprétés par le moteur</h4>
                  {selected.effects.length === 0 ? (
                    <p className="muted">Aucun effet chiffré reconnu (les lignes restent descriptives).</p>
                  ) : (
                    <ul className="plain-list">
                      {selected.effects.map((e, i) => (
                        <li key={i}>
                          <code>{e.stat}</code> → {formatEffect(e)}
                          {e.mode === "text" ? (
                            <Badge tone="warn">texte</Badge>
                          ) : (
                            <Badge tone="info">{e.mode}</Badge>
                          )}
                          {e.raw && <span className="muted small"> — « {e.raw} »</span>}
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                <div className="detail-grid">
                  <section className="kd-section">
                    <h4>Coût</h4>
                    {selected.honey !== null && (
                      <p>
                        Miel : <strong>{fmtNum(selected.honey)}</strong>
                      </p>
                    )}
                    {selected.ingredients.length > 0 && (
                      <ul className="plain-list">
                        {selected.ingredients.map((ing, i) => (
                          <li key={i}>
                            {fmtNum(ing.quantity)} × {ing.item}
                          </li>
                        ))}
                      </ul>
                    )}
                    {selected.honey === null && selected.ingredients.length === 0 && selected.costRaw.length === 0 && (
                      <p className="muted">Coût non renseigné.</p>
                    )}
                    {selected.costRaw.length > 0 && (
                      <p className="muted small">Source : {selected.costRaw.join(" · ")}</p>
                    )}
                  </section>
                  <section className="kd-section">
                    <h4>Exigences</h4>
                    {selected.requirements.length === 0 ? (
                      <p className="muted">Aucune exigence particulière renseignée.</p>
                    ) : (
                      <ul className="plain-list">
                        {selected.requirements.map((r, i) => (
                          <li key={i}>{r}</li>
                        ))}
                      </ul>
                    )}
                    <p className="muted small">Origine / obtention : {selected.source}</p>
                  </section>
                </div>
              </div>
            </Card>

            <Card title="Rappel : stuff actuellement équipé (partagé)">
              <div className="row row-wrap row-gap-sm">
                {loadoutSlots.map((spec) => {
                  const it = loadout[spec.slot] ? equipmentById.get(loadout[spec.slot] as string) : null;
                  return (
                    <span key={spec.slot} className="equipped-chip">
                      <span className="muted">{spec.label} :</span> {it ? it.name : "—"}
                    </span>
                  );
                })}
              </div>
              <p className="muted small" style={{ marginTop: 8 }}>
                Les modifications du stuff sont immédiatement prises en compte par le Stats Calculator, le Hive Builder, le
                Combat Planner et le Comparateur.
              </p>
            </Card>
          </>
        )}
      </div>
    </div>
  );
}

function AmuletsTab() {
  const [data, setData] = useState<AmuletsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string>("moon");

  useEffect(() => {
    let cancelled = false;
    apiGet<AmuletsResponse>("/api/amulets")
      .then((res) => {
        if (cancelled) return;
        setData(res);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(errorMessage(err));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const selected: Amulet | null = data?.amulets.find((a) => a.id === selectedId) ?? data?.amulets[0] ?? null;
  const supreme = data?.supremeStar ?? null;

  if (loading) return <LoadingBlock label="Chargement des amulettes…" />;
  if (error) return <ErrorBlock message={error} />;
  if (!data) return null;

  return (
    <div className="stack">
      <Notice tone="info" title="Amulettes & rôles">
        Les amulettes ne sont pas un stuff permanent : elles se génèrent (Moon Amulet) ou se gagnent en boss / défis, avec
        des lignes aléatoires. Cette page documente les lignes possibles, les cibles de stats par profil de ruche et les
        conseils communautaires ; l'amulette suprême (Supreme Star Amulet) est présentée séparément avec ses paliers de
        passifs.
      </Notice>

      <div className="amulets-layout">
        <div className="stack">
          <Card title="Amulettes" subtitle={`${data.total} amulettes — cliquez pour le détail`}>
            <div className="amulets-list">
              {data.amulets.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  className={`equipment-item${selected?.id === a.id ? " is-selected" : ""}`}
                  onClick={() => setSelectedId(a.id)}
                >
                  <div className="row row-between row-gap-sm">
                    <strong>{a.name}</strong>
                    <Badge tone={a.type === "star" ? "gold" : "neutral"}>{a.type}</Badge>
                  </div>
                  <p className="muted small">{a.description}</p>
                </button>
              ))}
            </div>
          </Card>
        </div>

        <div className="stack">
          {selected && (
            <Card
              title={
                <span className="row row-gap-sm row-wrap">
                  <Gem size={16} /> {selected.name}
                  <Badge tone={selected.type === "star" ? "gold" : "neutral"}>{selected.type}</Badge>
                  {selected.exampleTier && <Badge tone="info">exemple : {selected.exampleTier}</Badge>}
                </span>
              }
              subtitle={selected.description}
              actions={
                <a className="btn btn-ghost btn-sm" href={selected.source} target="_blank" rel="noreferrer noopener">
                  <ExternalLink size={14} /> Source
                </a>
              }
            >
              <div className="stack">
                <p>
                  <strong>Obtention :</strong> {selected.obtain}
                </p>
                <div className="detail-grid">
                  <section className="kd-section">
                    <h4>Lignes possibles ({selected.possibleLines.length})</h4>
                    <div className="table-wrap">
                      <table className="table">
                        <thead>
                          <tr>
                            <th>Statistique</th>
                            <th>Plage</th>
                          </tr>
                        </thead>
                        <tbody>
                          {selected.possibleLines.map((l, i) => (
                            <tr key={i}>
                              <td>{l.stat}</td>
                              <td>{l.range}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>
                  <section className="kd-section">
                    <h4>Cibles par profil de ruche</h4>
                    {Object.keys(selected.targets).length === 0 ? (
                      <p className="muted">
                        Pas de cibles spécifiques par couleur : amulette de progression / polyvalente.
                      </p>
                    ) : (
                      <ul className="plain-list">
                        {Object.entries(selected.targets).map(([color, stats]) => (
                          <li key={color}>
                            <Badge tone={color === "Blue" ? "blue" : color === "Red" ? "red" : "neutral"}>{color}</Badge>{" "}
                            {stats.join(", ")}
                          </li>
                        ))}
                      </ul>
                    )}
                    {selected.communityTip && (
                      <p className="muted small" style={{ marginTop: 8 }}>
                        Conseil communautaire : {selected.communityTip}
                      </p>
                    )}
                    <p className="muted small">Vérifié pour : {selected.reviewedFor.join(", ") || "—"} · le {fmtDate(selected.verifiedAt)}</p>
                  </section>
                </div>
              </div>
            </Card>
          )}

          {supreme && (
            <Card
              title="Supreme Star Amulet (SSA)"
              subtitle={`Vérifié le ${fmtDate(supreme.reviewed)} — données de jeu dataminées (19 déc. 2024) + conseils Meta Bee / NamuWiki 2026`}
              icon={<Star size={16} />}
            >
              <div className="stack">
                <p>{supreme.about}</p>
                <div className="metrics-grid metrics-grid-3">
                  <div className="metric metric-gold">
                    <div className="metric-label">Qualité (roll)</div>
                    <div className="metric-value">
                      {supreme.quality.minTypes}–{supreme.quality.maxTypes} types
                    </div>
                    <div className="metric-hint">{supreme.quality.note}</div>
                  </div>
                  <div className="metric metric-blue">
                    <div className="metric-label">Capacité</div>
                    <div className="metric-value">{supreme.capacity}</div>
                  </div>
                  <div className="metric metric-purple">
                    <div className="metric-label">Passifs</div>
                    <div className="metric-value">{supreme.passives.length}</div>
                    <div className="metric-hint">{supreme.passives.join(" · ")}</div>
                  </div>
                </div>
                <p className="muted small">{supreme.extraPassiveNote}</p>

                <section className="kd-section">
                  <h4>Statistiques et plages</h4>
                  <div className="table-wrap">
                    <table className="table">
                      <thead>
                        <tr>
                          <th>Stat</th>
                          <th>Type</th>
                          <th className="num">Min</th>
                          <th className="num">Max</th>
                          <th className="num">Pas</th>
                        </tr>
                      </thead>
                      <tbody>
                        {supreme.stats.map((s) => (
                          <tr key={s.id}>
                            <td>
                              <strong>{s.name}</strong> <span className="muted small">({s.id})</span>
                            </td>
                            <td>{s.kind === "mul" ? "multiplicatif" : s.kind}</td>
                            <td className="num">{fmtNum(s.min, 2)}</td>
                            <td className="num">{fmtNum(s.max, 2)}</td>
                            <td className="num">{fmtNum(s.step, 2)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>

                <section className="kd-section">
                  <h4>Recommandations par couleur</h4>
                  <div className="ssa-builds">
                    {Object.entries(supreme.builds).map(([color, raw]) => (
                      <div key={color} className="ssa-build">
                        <h5>
                          <Badge tone={color === "Blue" ? "blue" : color === "Red" ? "red" : color === "White" ? "gold" : "info"}>
                            {color}
                          </Badge>
                        </h5>
                        <BuildValue value={raw} />
                      </div>
                    ))}
                  </div>
                </section>
                <p className="muted small">
                  Les tier lists de passifs et les cibles de stats par couleur sont des recommandations communautaires
                  (Meta Bee, NamuWiki), pas des garanties mathématiques.
                </p>
              </div>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}

/** Rendu générique et sûr des objets de builds (Supreme Star, beequips). */
function BuildValue({ value }: { value: unknown }): ReactNode {
  if (value === null || value === undefined) return null;
  if (typeof value === "string") return <p className="small">{humanizeKey(value)}</p>;
  if (typeof value === "number" || typeof value === "boolean") return <p className="small">{String(value)}</p>;
  if (Array.isArray(value)) {
    return (
      <ul className="plain-list small">
        {value.map((item, i) => (
          <li key={i}>
            <BuildValue value={item} />
          </li>
        ))}
      </ul>
    );
  }
  if (typeof value === "object") {
    const obj = value as Record<string, unknown>;
    return (
      <div className="build-object">
        {Object.entries(obj).map(([k, v]) => {
          if (v === null || v === undefined) return null;
          if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") {
            return (
              <p key={k} className="small">
                <strong>{humanizeKey(k)} :</strong> {humanizeKey(String(v))}
              </p>
            );
          }
          if (Array.isArray(v) && v.every((x) => typeof x === "string" || typeof x === "number")) {
            return (
              <div key={k} className="small">
                <strong>{humanizeKey(k)} :</strong>{" "}
                <span className="row row-wrap row-gap-xs" style={{ display: "inline-flex", verticalAlign: "middle" }}>
                  {v.map((x, i) => (
                    <span key={i} className="chip">
                      {humanizeKey(String(x))}
                    </span>
                  ))}
                </span>
              </div>
            );
          }
          return (
            <div key={k} className="small">
              <strong>{humanizeKey(k)} :</strong>
              <BuildValue value={v} />
            </div>
          );
        })}
      </div>
    );
  }
  return null;
}

function humanizeKey(key: string): string {
  // Les clés et identifiants du seed sont en anglais ; on améliore juste la lisibilité.
  if (/^[a-z0-9]+(-[a-z0-9]+)+$/.test(key)) {
    return key
      .split("-")
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(" ");
  }
  return key;
}

function BeequipsTab() {
  const [data, setData] = useState<BeequipsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  useEffect(() => {
    let cancelled = false;
    apiGet<BeequipsResponse>("/api/beequips")
      .then((res) => {
        if (cancelled) return;
        setData(res);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(errorMessage(err));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data?.beequips ?? []).filter((b) =>
      q ? `${b.name} ${b.id} ${b.pool.map((p) => `${p.stat} ${p.scope}`).join(" ")} ${JSON.stringify(b.builds)}`.toLowerCase().includes(q) : true,
    );
  }, [data, search]);

  if (loading) return <LoadingBlock label="Chargement des beequips…" />;
  if (error) return <ErrorBlock message={error} />;
  if (!data) return null;

  return (
    <div className="stack">
      <Notice tone="info" title="Beequips — objets équipables sur les abeilles">
        {data.total} beequips Beesmas : chaque beequip porte 1 à 4 lignes (portée « abeille » ou « ruche ») avec une plage
        de roll et un maximum après waxing. Les builds recommandés par couleur proviennent des guides communautaires 2026
        (Blue / Red / White Hive Guides, Meta Bee) et sont marqués comme recommandations.
      </Notice>

      <Card title="Glossaire" icon={<Sparkles size={15} />}>
        <div className="glossary-grid">
          {data.glossary.map(([term, meaning]) => (
            <div key={term} className="glossary-item">
              <strong>{term}</strong>
              <span>{meaning}</span>
            </div>
          ))}
        </div>
      </Card>

      <Card>
        <div className="search-box">
          <Search size={16} />
          <input
            type="search"
            className="input search-input"
            placeholder="Rechercher un beequip, une stat (Pine Tree, Bubble…), un build…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Rechercher un beequip"
          />
          {search && (
            <button type="button" className="icon-btn" onClick={() => setSearch("")} aria-label="Effacer">
              <X size={15} />
            </button>
          )}
        </div>
        <p className="muted small" style={{ marginTop: 8 }}>
          {filtered.length} beequip(s) sur {data.total}
        </p>
      </Card>

      <div className="stack">
        {filtered.map((bq) => (
          <BeequipCard key={bq.id} beequip={bq} sources={data.sources} />
        ))}
      </div>

      <Card title="Sources des guides beequips">
        <ul className="source-list">
          {Object.entries(data.sources).map(([key, s]) => (
            <li key={key}>
              <a href={s.url} target="_blank" rel="noreferrer noopener">
                {s.label} <ExternalLink size={12} />
              </a>{" "}
              <span className="muted small">({key})</span>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

function BeequipCard({ beequip, sources }: { beequip: Beequip; sources: Record<string, { label: string; url: string }> }) {
  const buildEntries = Object.entries(beequip.builds).filter(([, v]) => v !== null && v !== undefined);
  return (
    <Card
      title={
        <span className="row row-gap-sm row-wrap">
          {beequip.name}
          {beequip.beesmas && <Badge tone="gold">Beesmas</Badge>}
          <Badge tone="neutral">{beequip.pool.length} ligne(s)</Badge>
        </span>
      }
      subtitle={`Vérifié le ${fmtDate(beequip.verifiedAt)} · source : ${beequip.source}`}
    >
      <div className="detail-grid">
        <section className="kd-section">
          <h4>Pool de statistiques</h4>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Portée</th>
                  <th>Stat</th>
                  <th>Plage</th>
                  <th>Max (wax)</th>
                </tr>
              </thead>
              <tbody>
                {beequip.pool.map((p, i) => (
                  <tr key={i}>
                    <td>
                      <Badge tone={p.scope === "hive" ? "purple" : "info"}>{p.scope === "hive" ? "ruche" : "abeille"}</Badge>
                    </td>
                    <td>{p.stat}</td>
                    <td>{p.range}</td>
                    <td>{p.max}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <section className="kd-section">
          <h4>Builds recommandés par couleur</h4>
          {buildEntries.length === 0 ? (
            <p className="muted small">Aucune recommandation de build renseignée pour ce beequip.</p>
          ) : (
            <div className="stack">
              {buildEntries.map(([color, raw]) => {
                const build = raw && typeof raw === "object" ? raw : null;
                return (
                <div key={color} className="beequip-build">
                  <div className="row row-wrap row-gap-xs" style={{ marginBottom: 4 }}>
                    <Badge tone={color === "Blue" ? "blue" : color === "Red" ? "red" : color === "White" ? "gold" : "info"}>{color}</Badge>
                    {build?.tier && (
                      <Badge tone={build.tier.toLowerCase().includes("mandatory") ? "good" : "neutral"}>
                        {build.tier}
                      </Badge>
                    )}
                    {build?.count != null && <Badge tone="neutral">×{build.count}</Badge>}
                  </div>
                  <BuildValue value={raw} />
                </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
      {buildEntries.some(([, raw]) => raw && typeof raw === "object" && Array.isArray(raw.sourceKeys)) && (
        <div className="row row-wrap row-gap-xs" style={{ marginTop: 8 }}>
          <span className="muted small">Sources des builds :</span>
          {[
            ...new Set(
              buildEntries.flatMap(([, raw]) =>
                raw && typeof raw === "object" && Array.isArray(raw.sourceKeys) ? raw.sourceKeys : [],
              ),
            ),
          ].map((k) =>
            sources[k] ? (
              <a key={k} href={sources[k].url} target="_blank" rel="noreferrer noopener" className="chip chip-clickable">
                {sources[k].label.split(" (")[0]} <ExternalLink size={10} />
              </a>
            ) : (
              <span key={k} className="chip">
                {k}
              </span>
            ),
          )}
        </div>
      )}
    </Card>
  );
}

function SlotsTab() {
  const { hiveSlots, slots, setSlots, notify, setPage } = useHive();
  const maxSlot = hiveSlots.length > 0 ? hiveSlots[hiveSlots.length - 1] : null;
  return (
    <Card
      title="Prix des emplacements de ruche"
      subtitle={`25 paliers (emplacements 26 à 50) — coût unitaire et coût cumulé. Votre ruche utilise actuellement ${slots} emplacements (${fmtCompact(hiveSlots.find((s) => s.slot === slots)?.total ?? 0)} de coût cumulé).`}
      icon={<Grid3X3 size={16} />}
      actions={
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPage("hive")}>
          Ouvrir le Hive Builder
        </button>
      }
    >
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th className="num">Emplacement</th>
              <th className="num">Prix unitaire</th>
              <th className="num">Coût cumulé</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {hiveSlots.map((s) => {
              const inHive = s.slot <= slots;
              return (
                <tr key={s.slot} className={s.slot === slots ? "is-selected" : ""}>
                  <td className="num">
                    <strong>{s.slot}</strong>
                    {s.slot === 25 && <span className="muted small"> (base)</span>}
                  </td>
                  <td className="num">{fmtCompact(s.price)}</td>
                  <td className="num">{fmtCompact(s.total)}</td>
                  <td>
                    {inHive ? (
                      <Badge tone="good">dans la ruche</Badge>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => {
                          setSlots(s.slot);
                          notify(`Ruche agrandie à ${s.slot} emplacements.`);
                        }}
                      >
                        Étendre à {s.slot}
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {maxSlot && (
        <p className="muted small" style={{ marginTop: 8 }}>
          Dernier palier : emplacement {maxSlot.slot}, coût cumulé {fmtCompact(maxSlot.total)} miel. Source : wiki Hive Slots /
          BSSMeta ; les prix sont ceux de la version vérifiée le 29 déc. 2026.
        </p>
      )}
    </Card>
  );
}

export function EquipmentPage() {
  const { status } = useHive();
  const [tab, setTab] = useState<EquipmentTab>("gear");
  if (status !== "ready") return null;
  return (
    <div className="page">
      <PageHeader
        title="Équipement"
        subtitle="65 objets (outils, sacs, masques, épaulières, ceintures, bottes), 11 amulettes et la Supreme Star Amulet, 27 beequips Beesmas et les 25 paliers d'emplacements de ruche."
        icon={<Backpack size={22} />}
      />
      <Tabs
        tabs={[
          { id: "gear", label: "Stuff (outils, sacs, masques…)" },
          { id: "amulets", label: "Amulettes & SSA" },
          { id: "beequips", label: "Beequips" },
          { id: "slots", label: "Emplacements de ruche" },
        ]}
        value={tab}
        onChange={setTab}
      />
      {tab === "gear" && <GearTab />}
      {tab === "amulets" && <AmuletsTab />}
      {tab === "beequips" && <BeequipsTab />}
      {tab === "slots" && <SlotsTab />}
    </div>
  );
}
