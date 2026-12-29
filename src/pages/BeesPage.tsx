import { useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  Dna,
  ExternalLink,
  Filter,
  Gift,
  Heart,
  Search,
  Sparkles,
  Star,
  Swords,
  X,
} from "lucide-react";
import type { Bee, BeeStats } from "@shared/types.ts";
import { apiGet, errorMessage } from "../lib/api.ts";
import {
  clampNumber,
  colorTone,
  fmtCompact,
  fmtNum,
  fmtPct,
  mutationHighAt,
  shortBeeName,
} from "../lib/format.ts";
import { useHive } from "../state/HiveContext.tsx";
import {
  Badge,
  Card,
  EmptyState,
  ErrorBlock,
  LoadingBlock,
  Modal,
  PageHeader,
  Tabs,
} from "../components/ui.tsx";

const RARITY_ORDER = ["Common", "Rare", "Epic", "Legendary", "Mythic", "Event"];
const COLOR_ORDER = ["Colorless", "Blue", "Red"];

function rarityTone(rarity: string): string {
  switch (rarity) {
    case "Common":
      return "neutral";
    case "Rare":
      return "info";
    case "Epic":
      return "purple";
    case "Legendary":
      return "gold";
    case "Mythic":
      return "red";
    case "Event":
      return "good";
    default:
      return "neutral";
  }
}

interface BeeDetailResponse {
  bee: Bee;
  stats: BeeStats;
}

function BeeDetailModal({
  beeId,
  initialLevel,
  initialGifted,
  onClose,
}: {
  beeId: string;
  initialLevel: number;
  initialGifted: boolean;
  onClose: () => void;
}) {
  const { openKnowledge } = useHive();
  const [detail, setDetail] = useState<BeeDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lvl, setLvl] = useState(clampNumber(Math.round(initialLevel), 1, 25));
  const [gift, setGift] = useState(initialGifted);

  useEffect(() => {
    setLvl(clampNumber(Math.round(initialLevel), 1, 25));
    setGift(initialGifted);
  }, [beeId, initialLevel, initialGifted]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    apiGet<BeeDetailResponse>(
      `/api/bees/${encodeURIComponent(beeId)}?level=${lvl}&gifted=${gift ? "true" : "false"}`,
      controller.signal,
    )
      .then((res) => {
        setDetail(res);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if ((err as { name?: string })?.name === "AbortError") return;
        setError(errorMessage(err));
        setLoading(false);
      });
    return () => controller.abort();
  }, [beeId, lvl, gift]);

  const bee = detail?.bee ?? null;
  const stats = detail?.stats ?? null;

  return (
    <Modal
      title={
        bee ? (
          <span className="row row-gap-sm row-wrap">
            {bee.name}
            <Badge tone={rarityTone(bee.rarity)}>{bee.rarity}</Badge>
            <Badge tone={colorTone(bee.color) === "blue" ? "blue" : colorTone(bee.color) === "red" ? "red" : "neutral"}>
              {bee.color}
            </Badge>
            {bee.event && <Badge tone="good">Event</Badge>}
          </span>
        ) : (
          "Fiche abeille"
        )
      }
      onClose={onClose}
      wide
    >
      {error && <ErrorBlock message={error} />}
      {loading && !detail && <LoadingBlock label="Chargement de la fiche…" />}
      {detail && bee && stats && (
        <div className="stack-lg">
          <div className="bee-detail-controls">
            <label className="field bee-level-field">
              <span className="field-label">Niveau simulé : {lvl}</span>
              <input
                type="range"
                min={1}
                max={25}
                value={lvl}
                onChange={(e) => setLvl(Number(e.target.value))}
              />
            </label>
            <label className="checkbox-field">
              <input type="checkbox" checked={gift} onChange={(e) => setGift(e.target.checked)} />
              <span>
                <Star size={13} fill="currentColor" /> Gifted
              </span>
            </label>
            {loading && <span className="spinner spinner-sm" aria-label="Mise à jour" />}
          </div>

          {bee.description && <p className="bee-desc">{bee.description}</p>}

          <div className="metrics-grid metrics-grid-4">
            <div className="metric metric-green">
              <div className="metric-label">Collecte (par cycle)</div>
              <div className="metric-value">
                {fmtNum(stats.gather.amountPerGather, 2)} / {fmtNum(stats.gather.seconds, 1)} s
              </div>
              <div className="metric-hint">{fmtNum(stats.gather.perSecond, 2)}/s</div>
            </div>
            <div className="metric metric-red">
              <div className="metric-label">Conversion (par cycle)</div>
              <div className="metric-value">
                {fmtCompact(stats.convert.amountPerCycle)} / {fmtNum(stats.convert.seconds, 1)} s
              </div>
              <div className="metric-hint">{fmtCompact(stats.convert.perSecond)}/s</div>
            </div>
            <div className="metric metric-purple">
              <div className="metric-label">Attaque / énergie</div>
              <div className="metric-value">{fmtNum(stats.attack, 2)}</div>
              <div className="metric-hint">
                Énergie {fmtNum(stats.energy, 1)} · vitesse {fmtNum(stats.speed, 1)}
              </div>
            </div>
            <div className="metric metric-blue">
              <div className="metric-label">Conversion instantanée</div>
              <div className="metric-value">{fmtPct(stats.instantConversionPct, 1)}</div>
              <div className="metric-hint">Valeur pour cette abeille</div>
            </div>
          </div>

          <div className="detail-grid">
            <section className="kd-section">
              <h4>
                <Gift size={14} /> Bonus Gifted (ruche)
              </h4>
              <p>{bee.giftedHiveBonus || "—"}</p>
              {bee.ownedStatModifiers && (
                <>
                  <h4>Modificateurs propres</h4>
                  <p>{bee.ownedStatModifiers}</p>
                </>
              )}
              <p className="muted small">
                Les valeurs de base ci-dessus sont celles affichées au niveau 1 (modificateurs propres inclus) ; les
                facteurs de niveau et Gifted sont appliqués par le moteur.
              </p>
            </section>
            <section className="kd-section">
              <h4>
                <Heart size={14} /> Préférences
              </h4>
              <ul className="plain-list">
                <li>
                  <strong>Friandise préférée :</strong> {bee.favoriteTreat || "—"}
                </li>
                <li>
                  <strong>Aime :</strong> {bee.likes.length > 0 ? bee.likes.join(", ") : "—"}
                </li>
                <li>
                  <strong>Déteste :</strong> {bee.dislikes.length > 0 ? bee.dislikes.join(", ") : "—"}
                </li>
                <li>
                  <strong>Obtention :</strong> {bee.obtain || "—"}
                </li>
              </ul>
            </section>
          </div>

          <section className="kd-section">
            <h4>
              <Sparkles size={14} /> Capacités ({bee.abilities.length})
            </h4>
            {bee.abilities.length === 0 ? (
              <p className="muted">Aucune capacité renseignée.</p>
            ) : (
              <ul className="ability-list">
                {bee.abilities.map((a, i) => (
                  <li key={i}>
                    <div className="row row-gap-sm row-wrap">
                      <strong>{a.name}</strong>
                      {a.gifted && (
                        <Badge tone="gold" title="Capacité débloquée quand l'abeille est Gifted">
                          <Star size={10} fill="currentColor" /> Gifted
                        </Badge>
                      )}
                    </div>
                    <p>{a.description}</p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {stats.notes.length > 0 && (
            <section className="kd-section">
              <h4>Notes de calcul</h4>
              <ul className="plain-list muted">
                {stats.notes.map((n, i) => (
                  <li key={i}>{n}</li>
                ))}
              </ul>
            </section>
          )}

          <div className="row row-wrap row-gap-sm">
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => openKnowledge("bee-overview")}>
              <BookOpen size={14} /> Vue d'ensemble des abeilles
            </button>
            {bee.source && (
              <a className="btn btn-ghost btn-sm" href={bee.source} target="_blank" rel="noreferrer noopener">
                <ExternalLink size={14} /> Source wiki
              </a>
            )}
            <span className="muted small">Dernière mise à jour wiki : {bee.wikiUpdated || "—"}</span>
          </div>
        </div>
      )}
    </Modal>
  );
}

export function BeesPage() {
  const { bees, mutations, defaultLevel, defaultGifted } = useHive();
  const [tab, setTab] = useState<"bees" | "mutations">("bees");
  const [search, setSearch] = useState("");
  const [color, setColor] = useState("");
  const [rarity, setRarity] = useState("");
  const [sort, setSort] = useState<"rarity" | "name" | "gather" | "convert" | "attack">("rarity");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const colors = useMemo(
    () => [...new Set(bees.map((b) => b.color))].sort((a, b) => COLOR_ORDER.indexOf(a) - COLOR_ORDER.indexOf(b)),
    [bees],
  );
  const rarities = useMemo(
    () => [...new Set(bees.map((b) => b.rarity))].sort((a, b) => RARITY_ORDER.indexOf(a) - RARITY_ORDER.indexOf(b)),
    [bees],
  );

  const filtered = useMemo(() => {
    const terms = search
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .split(/\s+/)
      .filter(Boolean);
    const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    const list = bees.filter((b) => {
      if (color && b.color !== color) return false;
      if (rarity && b.rarity !== rarity) return false;
      if (terms.length === 0) return true;
      const hay = norm(
        [
          b.name,
          b.id,
          b.rarity,
          b.color,
          b.giftedHiveBonus,
          b.obtain,
          b.favoriteTreat,
          ...b.abilities.map((a) => `${a.name} ${a.description}`),
        ].join(" "),
      );
      return terms.every((t) => hay.includes(t));
    });
    const byRarity = (r: string) => {
      const i = RARITY_ORDER.indexOf(r);
      return i < 0 ? 99 : i;
    };
    const sorted = [...list];
    sorted.sort((a, b) => {
      switch (sort) {
        case "name":
          return a.name.localeCompare(b.name);
        case "gather":
          return b.gatherAmount / Math.max(b.gatherSeconds, 0.01) - a.gatherAmount / Math.max(a.gatherSeconds, 0.01);
        case "convert":
          return b.convertAmount / Math.max(b.convertSeconds, 0.01) - a.convertAmount / Math.max(a.convertSeconds, 0.01);
        case "attack":
          return b.attack - a.attack;
        default:
          return byRarity(a.rarity) - byRarity(b.rarity) || a.name.localeCompare(b.name);
      }
    });
    return sorted;
  }, [bees, search, color, rarity, sort]);

  const selectedBee = selectedId ? bees.find((b) => b.id === selectedId) ?? null : null;

  return (
    <div className="page">
      <PageHeader
        title="Abeilles"
        subtitle="46 abeilles (dont 11 Event) : statistiques de base au niveau 1, capacités, bonus Gifted de ruche, préférences et obtention. Les stats simulées appliquent les formules de niveau et Gifted du moteur."
        icon={<Dna size={22} />}
      />

      <Tabs
        tabs={[
          { id: "bees", label: "Abeilles", count: bees.length },
          { id: "mutations", label: "Mutations", count: mutations.length },
        ]}
        value={tab}
        onChange={setTab}
      />

      {tab === "bees" && (
        <>
          <Card>
            <div className="filter-bar">
              <div className="search-box">
                <Search size={16} />
                <input
                  type="search"
                  className="input search-input"
                  placeholder="Rechercher une abeille, une capacité, un effet Gifted…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  aria-label="Rechercher une abeille"
                />
                {search && (
                  <button type="button" className="icon-btn" onClick={() => setSearch("")} aria-label="Effacer">
                    <X size={15} />
                  </button>
                )}
              </div>
              <label className="field field-inline">
                <Filter size={13} />
                <select className="input" value={color} onChange={(e) => setColor(e.target.value)} aria-label="Couleur">
                  <option value="">Toutes couleurs</option>
                  {colors.map((c) => (
                    <option key={c} value={c}>
                      {c} ({bees.filter((b) => b.color === c).length})
                    </option>
                  ))}
                </select>
              </label>
              <label className="field field-inline">
                <select className="input" value={rarity} onChange={(e) => setRarity(e.target.value)} aria-label="Rareté">
                  <option value="">Toutes raretés</option>
                  {rarities.map((r) => (
                    <option key={r} value={r}>
                      {r} ({bees.filter((b) => b.rarity === r).length})
                    </option>
                  ))}
                </select>
              </label>
              <label className="field field-inline">
                <select
                  className="input"
                  value={sort}
                  onChange={(e) => setSort(e.target.value as typeof sort)}
                  aria-label="Tri"
                >
                  <option value="rarity">Tri : rareté</option>
                  <option value="name">Tri : nom</option>
                  <option value="gather">Tri : collecte/s</option>
                  <option value="convert">Tri : conversion/s</option>
                  <option value="attack">Tri : attaque</option>
                </select>
              </label>
            </div>
            <div className="row row-between" style={{ marginTop: 10 }}>
              <span className="muted small">
                {fmtNum(filtered.length)} abeille(s) affichée(s) sur {bees.length}
              </span>
              {(search || color || rarity) && (
                <button
                  type="button"
                  className="link-btn"
                  onClick={() => {
                    setSearch("");
                    setColor("");
                    setRarity("");
                  }}
                >
                  Réinitialiser les filtres
                </button>
              )}
            </div>
          </Card>

          {filtered.length === 0 ? (
            <EmptyState title="Aucune abeille trouvée">
              <p>Essayez un autre nom ou retirez les filtres.</p>
            </EmptyState>
          ) : (
            <div className="bee-cards">
              {filtered.map((b) => {
                const ct = colorTone(b.color);
                return (
                  <button
                    key={b.id}
                    type="button"
                    className={`bee-card bee-card-${ct}`}
                    onClick={() => setSelectedId(b.id)}
                  >
                    <div className="bee-card-top">
                      <span className={`dot dot-${ct}`} />
                      <strong className="bee-card-name">{shortBeeName(b.name)}</strong>
                      <Badge tone={rarityTone(b.rarity)}>{b.rarity}</Badge>
                    </div>
                    <div className="bee-card-stats">
                      <span title="Collecte par cycle">
                        <Swords size={11} className="stat-ico" /> {fmtNum(b.gatherAmount, 1)}/{fmtNum(b.gatherSeconds, 1)} s
                      </span>
                      <span title="Conversion par cycle">
                        {fmtCompact(b.convertAmount)}/{fmtNum(b.convertSeconds, 1)} s
                      </span>
                      <span title="Attaque">ATQ {fmtNum(b.attack, 0)}</span>
                    </div>
                    <div className="bee-card-abilities">
                      {b.abilities.slice(0, 2).map((a) => a.name).join(" · ") || "—"}
                    </div>
                    <div className="bee-card-gifted">{b.giftedHiveBonus || "—"}</div>
                  </button>
                );
              })}
            </div>
          )}
        </>
      )}

      {tab === "mutations" && (
        <Card
          title="Mutations d'abeilles"
          subtitle="11 types de mutations : valeur minimale au niveau 1 et borne haute au niveau 25 (linéaire par niveau, wiki Mutations). Une abeille ne peut porter qu'une mutation à la fois."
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
          <p className="muted small" style={{ marginTop: 10 }}>
            Dans le Hive Builder, chaque emplacement permet de choisir un type de mutation et une valeur entre le
            minimum et la borne correspondant au niveau de l'abeille.
          </p>
        </Card>
      )}

      {selectedBee && (
        <BeeDetailModal
          key={selectedBee.id}
          beeId={selectedBee.id}
          initialLevel={defaultLevel}
          initialGifted={defaultGifted}
          onClose={() => setSelectedId(null)}
        />
      )}
    </div>
  );
}
