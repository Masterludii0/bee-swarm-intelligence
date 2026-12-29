import { useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  Droplets,
  ExternalLink,
  Filter,
  FlaskConical,
  Grid2X2,
  Leaf,
  Play,
  Search,
  Sparkles,
  Star,
  X,
} from "lucide-react";
import type { HiveCombo, NectarResult } from "@shared/types.ts";
import { apiGet, apiPost, errorMessage, type CombosResponse, type NectarInfo } from "../lib/api.ts";
import { fmtNum, fmtPct, mutationHighAt, shortBeeName } from "../lib/format.ts";
import { useHive } from "../state/HiveContext.tsx";
import {
  Badge,
  Card,
  EmptyState,
  ErrorBlock,
  LoadingBlock,
  Notice,
  PageHeader,
  StatusBadge,
  Tabs,
} from "../components/ui.tsx";

type BuffsTab = "combos" | "nectars" | "fields" | "mutations";

const GROUP_LABELS: Record<string, string> = {
  attack: "Attaque",
  capacity: "Capacité",
  conversion: "Conversion",
  inspire: "Inspiration",
  nectar: "Nectar",
  pollen: "Pollen",
  stacks: "Stacks",
  tokens: "Tokens",
};

function ComboMiniGrid({ combo, beeName }: { combo: HiveCombo; beeName: (token: string) => string }) {
  const { cols, rows } = combo.shape;
  const byPos = new Map(combo.slots.map((s) => [`${s.c},${s.r}`, s]));
  const cells = [];
  for (let r = 1; r <= rows; r++) {
    for (let c = 1; c <= cols; c++) {
      const slot = byPos.get(`${c},${r}`);
      cells.push(
        <div key={`${c},${r}`} className={`combo-cell${slot ? " is-filled" : ""}`} title={slot ? `${slot.bee}${slot.gifted ? " (Gifted)" : ""} — colonne ${c}, rangée ${r}` : ""}>
          {slot ? (
            <>
              <span>{shortBeeName(beeName(slot.bee))}</span>
              {slot.gifted && <Star size={9} fill="currentColor" className="combo-star" />}
            </>
          ) : null}
        </div>,
      );
    }
  }
  return (
    <div
      className="combo-grid"
      style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
      aria-label={`Disposition ${combo.shape.cols}×${combo.shape.rows}`}
    >
      {cells}
    </div>
  );
}

function CombosTab() {
  const { bees } = useHive();
  const [data, setData] = useState<CombosResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [group, setGroup] = useState("");
  const [size, setSize] = useState("");
  const [giftedOnly, setGiftedOnly] = useState(false);
  const [mutationOnly, setMutationOnly] = useState(false);

  useEffect(() => {
    let cancelled = false;
    apiGet<CombosResponse>("/api/combos")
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

  const beeByToken = useMemo(() => {
    const map = new Map<string, string>();
    for (const b of bees) {
      map.set(b.name.toLowerCase(), b.name);
      map.set(b.id.toLowerCase(), b.name);
    }
    return map;
  }, [bees]);
  const beeName = (token: string) => beeByToken.get(token.toLowerCase()) ?? token;

  const sizes = useMemo(() => [...new Set((data?.combos ?? []).map((c) => c.size))].sort((a, b) => a - b), [data]);
  const groups = useMemo(() => Object.keys(data?.groups ?? {}).sort(), [data]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data?.combos ?? []).filter((c) => {
      if (group && c.group !== group) return false;
      if (size && String(c.size) !== size) return false;
      if (giftedOnly && !c.needsGifted) return false;
      if (mutationOnly && !c.mutation) return false;
      if (!q) return true;
      const hay = `${c.name} ${c.group} ${c.effects.join(" ")} ${c.slots.map((s) => s.bee).join(" ")} ${c.mutation ?? ""} ${c.reward?.item ?? ""}`.toLowerCase();
      return q.split(/\s+/).every((t) => hay.includes(t));
    });
  }, [data, search, group, size, giftedOnly, mutationOnly]);

  return (
    <div className="stack">
      <Card>
        <div className="filter-bar">
          <div className="search-box">
            <Search size={16} />
            <input
              type="search"
              className="input search-input"
              placeholder="Rechercher un combo, un effet, une abeille…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Rechercher un combo"
            />
            {search && (
              <button type="button" className="icon-btn" onClick={() => setSearch("")} aria-label="Effacer">
                <X size={15} />
              </button>
            )}
          </div>
          <label className="field field-inline">
            <Filter size={13} />
            <select className="input" value={group} onChange={(e) => setGroup(e.target.value)} aria-label="Groupe">
              <option value="">Tous les groupes</option>
              {groups.map((g) => (
                <option key={g} value={g}>
                  {GROUP_LABELS[g] ?? g} ({data?.groups[g] ?? 0})
                </option>
              ))}
            </select>
          </label>
          <label className="field field-inline">
            <select className="input" value={size} onChange={(e) => setSize(e.target.value)} aria-label="Taille">
              <option value="">Toutes tailles</option>
              {sizes.map((s) => (
                <option key={s} value={String(s)}>
                  {s} cases
                </option>
              ))}
            </select>
          </label>
          <label className="checkbox-field">
            <input type="checkbox" checked={giftedOnly} onChange={(e) => setGiftedOnly(e.target.checked)} />
            <span>
              <Star size={11} fill="currentColor" /> Gifted requis
            </span>
          </label>
          <label className="checkbox-field">
            <input type="checkbox" checked={mutationOnly} onChange={(e) => setMutationOnly(e.target.checked)} />
            <span>Mutation requise</span>
          </label>
        </div>
        <div className="row row-between row-wrap row-gap-sm" style={{ marginTop: 10 }}>
          <span className="muted small">
            {fmtNum(filtered.length)} combo(s) affiché(s) sur {fmtNum(data?.total ?? 0)} · disposition exacte requise
            (ni rotation ni miroir)
          </span>
          <span className="row row-gap-xs">
            <Badge tone="warn">expérimental</Badge>
            <span className="muted small">Liste communautaire BSSMeta non testée en jeu</span>
          </span>
        </div>
      </Card>

      {loading && (
        <Card>
          <LoadingBlock label="Chargement des Hive Combos…" />
        </Card>
      )}
      {error && <ErrorBlock message={error} />}
      {!loading && !error && filtered.length === 0 && (
        <Card>
          <EmptyState title="Aucun combo trouvé">
            <p>Essayez un autre filtre ou une autre recherche.</p>
          </EmptyState>
        </Card>
      )}

      <div className="combo-cards">
        {filtered.map((c) => (
          <article key={c.id} className="combo-card">
            <header className="combo-card-head">
              <div>
                <h3>{c.name}</h3>
                <div className="row row-wrap row-gap-xs" style={{ marginTop: 4 }}>
                  <Badge tone="purple">{GROUP_LABELS[c.group] ?? c.group}</Badge>
                  <Badge tone="neutral">{c.size} cases</Badge>
                  {c.needsGifted && (
                    <Badge tone="gold">
                      <Star size={10} fill="currentColor" /> Gifted requis
                    </Badge>
                  )}
                  {c.mutation && <Badge tone="warn">Mutation : {c.mutation}</Badge>}
                  <StatusBadge status={c.status} />
                </div>
              </div>
              <ComboMiniGrid combo={c} beeName={beeName} />
            </header>

            <div className="combo-card-body">
              <div className="combo-slots">
                {c.slots
                  .slice()
                  .sort((a, b) => a.r - b.r || a.c - b.c)
                  .map((s, i) => (
                    <span key={i} className="chip">
                      ({s.c},{s.r}) {beeName(s.bee)}
                      {s.gifted ? " ★" : ""}
                    </span>
                  ))}
              </div>
              <ul className="mini-list combo-effects">
                {c.effects.map((e, i) => (
                  <li key={i}>{e}</li>
                ))}
              </ul>
              {c.reward && (
                <p className="small">
                  <Sparkles size={12} /> Récompense du combo : <strong>{c.reward.amount} × {c.reward.item}</strong>
                </p>
              )}
              {c.note && <p className="muted small">{c.note}</p>}
              <div className="combo-sources">
                <a href={c.source} target="_blank" rel="noreferrer noopener" className="small">
                  <ExternalLink size={11} /> {c.source.includes("bssmeta") ? "BSSMeta" : "Wiki"}
                </a>
                <a href={c.secondarySource} target="_blank" rel="noreferrer noopener" className="small">
                  <ExternalLink size={11} /> {c.secondarySource.includes("bssmeta") ? "BSSMeta" : "Wiki"}
                </a>
                <span className="muted small">vérifié le {c.verifiedAt}</span>
              </div>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}

function NectarsTab() {
  const { overview } = useHive();
  const nectars: NectarInfo[] = overview?.nectars ?? [];
  const [nectar, setNectar] = useState("comforting");
  const [hours, setHours] = useState(4);
  const [planter, setPlanter] = useState("");
  const [result, setResult] = useState<NectarResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selected = nectars.find((n) => n.id === nectar) ?? null;

  const run = async (n = nectar, h = hours, p = planter) => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiPost<NectarResult>("/api/calculate/nectar", {
        nectar: n,
        hours: h,
        planter: p || null,
      });
      setResult(res);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (nectars.length > 0) void run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nectars.length]);

  return (
    <div className="planner-layout">
      <Card title="Calculateur de nectar" icon={<Droplets size={15} />}>
        <div className="stack">
          <label className="field">
            <span className="field-label">Type de nectar</span>
            <select className="input" value={nectar} onChange={(e) => setNectar(e.target.value)}>
              {nectars.map((n) => (
                <option key={n.id} value={n.id}>
                  Nectar {n.id.charAt(0).toUpperCase() + n.id.slice(1)}
                </option>
              ))}
            </select>
            {selected && (
              <span className="muted small">
                Champs producteurs : {selected.fields.join(", ")}
              </span>
            )}
          </label>

          <label className="field">
            <span className="field-label">Durée de fermentation : {fmtNum(hours, 1)} h</span>
            <input
              type="range"
              min={0}
              max={24}
              step={0.5}
              value={hours}
              onChange={(e) => setHours(Number(e.target.value))}
            />
            <span className="muted small">Entre 0 et 24 h (le nectar ne progresse plus au-delà).</span>
          </label>

          <label className="field">
            <span className="field-label">Planter utilisé (optionnel)</span>
            <select className="input" value={planter} onChange={(e) => setPlanter(e.target.value)}>
              <option value="">— Aucun planter —</option>
              {(selected?.planters ?? []).map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </label>

          <div className="row row-wrap row-gap-xs">
            {[1, 2, 4, 8, 12, 24].map((h) => (
              <button key={h} type="button" className={`chip chip-clickable${hours === h ? " chip-active" : ""}`} onClick={() => setHours(h)}>
                {h} h
              </button>
            ))}
          </div>

          <button
            type="button"
            className="btn btn-primary"
            onClick={() => void run()}
            disabled={loading || nectars.length === 0}
          >
            {loading ? <span className="spinner spinner-sm" /> : <Play size={15} />}
            Calculer les buffs
          </button>
          {error && <ErrorBlock message={error} />}

          {selected && (
            <div className="nectar-preview">
              <h4>Buffs possibles de ce nectar</h4>
              <ul className="plain-list small">
                {selected.buffs.map((b) => (
                  <li key={b.label}>
                    <strong>{b.label}</strong> : {b.unit === "x" ? `×${b.min} → ×${b.max}` : `+${b.min} % → +${b.max} %`}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </Card>

      <div className="stack">
        {result && (
          <Card
            title={`Nectar ${result.nectar} — ${fmtNum(result.hours, 1)} h`}
            subtitle={result.planter ? `Planter : ${result.planter} (multiplicateur de nectar produit ×${fmtNum(result.planterMultiplier, 2)})` : "Sans planter"}
            icon={<FlaskConical size={16} />}
          >
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Buff</th>
                    <th className="num">Plage</th>
                    <th className="num">Valeur à {fmtNum(result.hours, 1)} h</th>
                  </tr>
                </thead>
                <tbody>
                  {result.buffs.map((b) => (
                    <tr key={b.label}>
                      <td>{b.label}</td>
                      <td className="num">
                        {b.unit === "x" ? `×${fmtNum(b.min, 2)} – ×${fmtNum(b.max, 2)}` : `+${fmtNum(b.min, 1)} % – +${fmtNum(b.max, 1)} %`}
                      </td>
                      <td className="num">
                        <strong>{b.formatted}</strong>
                      </td>
                    </tr>
                  ))}
                  <tr>
                    <td>Honey Per Pollen</td>
                    <td className="num">+1 % – +5 %</td>
                    <td className="num">
                      <strong>{fmtPct(result.honeyPerPollenPct, 2, true)}</strong>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="muted small" style={{ marginTop: 8 }}>
              {result.note}
            </p>
          </Card>
        )}
        {!result && (
          <Card>
            <EmptyState title="Aucun calcul de nectar">
              <p>Choisissez un nectar, une durée et éventuellement un planter, puis calculez les buffs.</p>
            </EmptyState>
          </Card>
        )}
        <Card title="Nectars & domaines" subtitle="Chaque type de nectar est produit dans des champs précis et baisse en dehors de son domaine.">
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Nectar</th>
                  <th>Champs producteurs</th>
                  <th>Buffs</th>
                </tr>
              </thead>
              <tbody>
                {nectars.map((n) => (
                  <tr key={n.id} className={n.id === nectar ? "is-selected" : ""}>
                    <td>
                      <strong>{n.id.charAt(0).toUpperCase() + n.id.slice(1)}</strong>
                    </td>
                    <td>{n.fields.join(", ")}</td>
                    <td>
                      {n.buffs.map((b) => b.label).join(" · ")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </div>
  );
}

function FieldsTab() {
  const { fields, petals, fieldId } = useHive();
  const { openKnowledge } = useHive();
  const sorted = useMemo(
    () => [...fields].sort((a, b) => Number(a.access === "special") - Number(b.access === "special") || a.name.localeCompare(b.name)),
    [fields],
  );
  return (
    <div className="stack">
      <Card
        title="Field Boost"
        subtitle="Bonus de pollen temporaire lorsqu'une abeille collecte dans un champ après un boost (source : wiki Field Boost)."
        icon={<Sparkles size={15} />}
      >
        <div className="boost-table">
          {[0, 1, 2, 3, 4].map((stacks) => {
            const factor = Math.min(4, 1 + stacks);
            return (
              <div key={stacks} className={`boost-step${stacks >= 3 ? " boost-step-cap" : ""}`}>
                <span className="boost-stacks">{stacks} stack{stacks > 1 ? "s" : ""}</span>
                <strong>×{factor}</strong>
                <span className="muted small">
                  {stacks === 4 ? "plafonné à ×4 (incertitude signalée)" : `+${stacks * 100} % additif`}
                </span>
              </div>
            );
          })}
        </div>
        <div className="row row-wrap row-gap-sm" style={{ marginTop: 10 }}>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => openKnowledge("field-boost")}>
            <BookOpen size={14} /> Fiche Field Boost
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => openKnowledge("nectar")}>
            <BookOpen size={14} /> Fiche Nectar
          </button>
        </div>
      </Card>

      <Card title="Champs" subtitle="23 champs (17 normaux + 6 spéciaux) : parts de couleur, taille, abeilles requises et champ de référence par couleur.">
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Champ</th>
                <th>Parts de couleur</th>
                <th>Taille</th>
                <th className="num">Abeilles</th>
                <th>Condition d'accès</th>
                <th>Profil</th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((f) => (
                <tr key={f.id} id={`field-${f.id}`} className={f.id === fieldId ? "is-selected" : ""}>
                  <td>
                    <strong>{f.name}</strong>{" "}
                    {f.access === "special" && <Badge tone="purple">spécial</Badge>}
                  </td>
                  <td>
                    <div className="color-bar" title={`Blanc ${Math.round(f.colorShares.white * 100)} % · Rouge ${Math.round(f.colorShares.red * 100)} % · Bleu ${Math.round(f.colorShares.blue * 100)} %`}>
                      <span className="cb-white" style={{ width: `${f.colorShares.white * 100}%` }} />
                      <span className="cb-red" style={{ width: `${f.colorShares.red * 100}%` }} />
                      <span className="cb-blue" style={{ width: `${f.colorShares.blue * 100}%` }} />
                    </div>
                    <span className="muted small">
                      {Math.round(f.colorShares.white * 100)} / {Math.round(f.colorShares.red * 100)} / {Math.round(f.colorShares.blue * 100)} %
                    </span>
                  </td>
                  <td>{f.size.label || "—"}</td>
                  <td className="num">{f.beesRequired > 0 ? f.beesRequired : "—"}</td>
                  <td>{f.requirementLabel || "—"}</td>
                  <td>{f.hiveFit ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted small" style={{ marginTop: 8 }}>
          Parts de couleur : blanc / rouge / bleu. La capacité de champ et le pollen de champ interpolent les bonus
          selon ces parts (hypothèse d'interpolation linéaire).
        </p>
      </Card>

      <Card title="Pétales de champ" subtitle="Pétales plantés dans les champs : bonus de pollen de couleur, avec plusieurs pétales possibles par champ." icon={<Leaf size={15} />}>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Couleur</th>
                <th>Effet</th>
                <th>Champs</th>
              </tr>
            </thead>
            <tbody>
              {petals.map((p, i) => (
                <tr key={i}>
                  <td>
                    <strong>{p.color}</strong>
                  </td>
                  <td>{p.effect}</td>
                  <td>{p.fields}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

function MutationsTab() {
  const { mutations } = useHive();
  return (
    <Card
      title="Mutations"
      subtitle="11 types de mutations : les valeurs montent linéairement avec le niveau de l'abeille. Configurez-les case par case dans le Hive Builder."
    >
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Mutation</th>
              <th>Effet</th>
              <th className="num">Min (niv. 1)</th>
              <th className="num">Max (niv. 25)</th>
              <th>Unité</th>
            </tr>
          </thead>
          <tbody>
            {mutations.map((m) => (
              <tr key={m.id}>
                <td>
                  <strong>{m.name}</strong> <span className="muted small">({m.id})</span>
                </td>
                <td>{m.effect}</td>
                <td className="num">{fmtNum(m.min, 1)}</td>
                <td className="num">{fmtNum(mutationHighAt(m, 25), 1)}</td>
                <td>{m.percent ? "%" : "valeur plate"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Notice tone="info" title="Ordre de calcul des mutations (hypothèse)">
        Les mutations plates s'ajoutent avant les multiplicateurs, les mutations en pourcentage s'appliquent après. Une
        abeille ne peut porter qu'une mutation à la fois.
      </Notice>
    </Card>
  );
}

export function BuffsPage() {
  const [tab, setTab] = useState<BuffsTab>("combos");
  return (
    <div className="page">
      <PageHeader
        title="Buffs & Combos"
        subtitle="Hive Combos (204 dispositions BSSMeta, statut expérimental), nectars et leurs buffs, champs & pétales, Field Boost et mutations : toutes les mécaniques de bonus, leurs plages et leurs conditions."
        icon={<Sparkles size={22} />}
      />
      <Tabs
        tabs={[
          { id: "combos", label: "Hive Combos" },
          { id: "nectars", label: "Nectars" },
          { id: "fields", label: "Champs, pétales & Field Boost" },
          { id: "mutations", label: "Mutations" },
        ]}
        value={tab}
        onChange={setTab}
      />
      {tab === "combos" && <CombosTab />}
      {tab === "nectars" && <NectarsTab />}
      {tab === "fields" && <FieldsTab />}
      {tab === "mutations" && <MutationsTab />}
    </div>
  );
}
