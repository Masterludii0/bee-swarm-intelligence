import { useEffect, useMemo, useRef, useState } from "react";
import { Calculator, FlaskConical, Layers, Plus, Sigma, Trash2, Zap } from "lucide-react";
import type { HiveCalculationResult, HiveEntry } from "@shared/types.ts";
import { STAT_LABELS_FR } from "@shared/effects.ts";
import { apiPost, cellsToEntries, errorMessage } from "../lib/api.ts";
import { fmtCompact, fmtNum } from "../lib/format.ts";
import { useHive } from "../state/HiveContext.tsx";
import { FieldSelect, HiveDetailedStats } from "../components/StatsView.tsx";
import { Badge, Card, EmptyState, ErrorBlock, LoadingBlock, Notice, PageHeader } from "../components/ui.tsx";

interface ExtraEffectRow {
  id: number;
  stat: string;
  mode: "flat" | "pct" | "mul";
  value: string;
}

const EXTRA_STATS = [
  "pollen",
  "whitePollen",
  "redPollen",
  "bluePollen",
  "capacity",
  "convertRate",
  "hiveConvertRate",
  "instantConversion",
  "honeyPerPollen",
  "honeyAtHive",
  "beeAttack",
  "attackMult",
  "criticalChance",
  "criticalPower",
  "superCritChance",
  "superCritPower",
  "defense",
  "lootLuck",
  "abilityRate",
  "beeGatherPollen",
  "toolPollen",
  "giftedBeePollen",
  "goo",
  "beeMovespeed",
  "playerMovespeedPct",
  "bondFromTreats",
];

const FORMULA_NOTES: { title: string; formula: string; note: string }[] = [
  {
    title: "Collecte par abeille",
    formula: "base × (1 + 0,05 × (niveau − 1)) × 1,5 si Gifted × facteurs de pollen",
    note: "+5 % par niveau : valeur confirmée (page Bond du 17 déc. 2026 ; BSSwiki Bond du 28 déc. 2026 : réduite de +10 % à +5 % le 5 avril 2019). La page Stats du 5 déc. 2026 indique encore +10 % : c'est l'ancienne valeur, conservée dans les hypothèses.",
  },
  {
    title: "Production / conversion",
    formula: "(baseConvert + bonus) × (1 + 0,10 × (niveau − 1)) × Convert Rate × 1,5 si Gifted",
    note: "Le Convert Rate est un facteur multiplicatif : 200 % = ×2 (exemple System Page : Basic Bee 80/4 s + 20 Convert Amount = 100/4 s ; 200 % Convert Rate = 160/4 s). Convert Rate at Hive s'applique uniquement à la conversion à la ruche.",
  },
  {
    title: "Field Boost",
    formula: "×(1 + 1,00 × stacks), plafonné à ×4",
    note: "+100 % additif par stack, durée 15 min (remise à zéro à chaque application) : 1 stack = ×2, 2 = ×3, 3 = ×4 ; 4 stacks maximum mais le facteur reste plafonné à ×4 (le wiki cite à la fois la limite 400 % et 4 stacks).",
  },
  {
    title: "Capacité",
    formula: "(sac + ajouts statiques) × (1 + Capacity Multiplier) × capacités de champ",
    note: "Hypothèse d'ordre : les ajouts plats sont sommés avant d'appliquer le Capacity Multiplier (la wiki ne détaille pas l'ordre). Capacité de champ = capacité × (1 + bonus couleur pondéré par les parts du champ + bonus du champ) ; exemple System Page : 15 M × 180 % (base 100 % + 80 %) en Spider Field = 27 M.",
  },
  {
    title: "Critiques et Super-Crits",
    formula: "critique = × Critical Power / 100 ; Super-Crit pollen = × (1 + Super-Crit Power / 100) ; Super-Crit dégâts = × (1 + 0,33 × Super-Crit Power / 100)",
    note: "Critical Power de base = 200 % (×2) ; Super-Crit Power de base = 100 %, soit ×2 pollen et ×1,33 dégâts par rapport à un critique normal (confirmé par BSSwiki et la page Critical Hits du 27 déc. 2026 ; le Super-Crit pollen est converti instantanément).",
  },
  {
    title: "Précision, défense et Loot Luck",
    formula: "toucher = 1 / 2^(niveauMob − niveauAbeille) ; dégâts subis × (1 − Défense / 100) ; butin = 1 − (1 − chanceBase)^(1 + Loot Luck / 100)",
    note: "Défense plafonnée à 60 % hors Emergency Coconut Shield (System Page). Aucun plafond de formule n'est appliqué à Critical Chance/Power ni Super-Crit : la System Page cite des maxima observés hors défis (96 %, 2 259 %, 57 %, 2 190 %), mais la page Critical Hits et BSSwiki documentent des cumuls supérieurs (plus de 100 % de Critical Chance, 2 558 % de Critical Power en Robo Bear Challenge).",
  },
];

export function CalculatorPage() {
  const { status, cells, slots, loadout, fieldId, fieldBoostStacks, fieldById, setFieldId, setFieldBoostStacks, setPage, beeById } =
    useHive();
  const [result, setResult] = useState<HiveCalculationResult | null>(null);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [extras, setExtras] = useState<ExtraEffectRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const nextExtraId = useRef(1);
  const seq = useRef(0);

  const validExtras = useMemo(
    () =>
      extras
        .map((e) => ({ stat: e.stat, mode: e.mode, value: Number(e.value), label: `Manuel : ${e.stat}` }))
        .filter((e) => Number.isFinite(e.value) && e.value !== 0),
    [extras],
  );

  useEffect(() => {
    if (status !== "ready") return;
    const mySeq = ++seq.current;
    setLoading(true);
    const timer = window.setTimeout(() => {
      const entries: HiveEntry[] = cellsToEntries(cells);
      apiPost<HiveCalculationResult>("/api/calculate", {
        cells: entries,
        slots,
        loadout,
        fieldId,
        fieldBoostStacks,
        beeIndex: selectedIndex,
        extraEffects: validExtras,
      })
        .then((res) => {
          if (mySeq !== seq.current) return;
          setResult(res);
          setError(null);
          setLoading(false);
        })
        .catch((err: unknown) => {
          if (mySeq !== seq.current) return;
          setError(errorMessage(err));
          setLoading(false);
        });
    }, 160);
    return () => window.clearTimeout(timer);
  }, [status, cells, slots, loadout, fieldId, fieldBoostStacks, selectedIndex, validExtras]);

  const populated = cells.filter((c) => c.beeId).length;
  const field = fieldId ? fieldById.get(fieldId) ?? null : null;

  return (
    <div className="page">
      <PageHeader
        title="Stats Calculator"
        subtitle="Moteur de calcul déterministe : capacité, pollen, conversion, combat, utilité, combos actifs et contributions détaillées, avec hypothèses explicitées et référence des formules."
        icon={<Calculator size={22} />}
        actions={
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPage("hive")}>
            Modifier la ruche
          </button>
        }
      />

      <div className="calculator-layout">
        <div className="stack">
          <Card title="Paramètres du calcul" icon={<Layers size={15} />}>
            <div className="form-grid form-grid-2">
              <label className="field">
                <span className="field-label">Champ ciblé (partagé avec le Hive Builder)</span>
                <FieldSelect value={fieldId} onChange={setFieldId} />
              </label>
              <label className="field">
                <span className="field-label">
                  Field Boost : {fieldBoostStacks} stack(s) → ×{fmtNum(Math.min(4, 1 + fieldBoostStacks), 2)}
                </span>
                <input
                  type="range"
                  min={0}
                  max={4}
                  step={1}
                  value={fieldBoostStacks}
                  onChange={(e) => setFieldBoostStacks(Number(e.target.value))}
                />
              </label>
            </div>
            <div className="context-strip" style={{ marginTop: 12 }}>
              <span className="context-strip-title">Configuration</span>
              <span>
                <strong>{populated}</strong> abeille(s) / {slots} emplacements
              </span>
              <span>
                Champ : <strong>{field ? field.name : "aucun"}</strong>
              </span>
              <span>
                Stuff : <strong>{Object.values(loadout).filter(Boolean).length}/7</strong>
              </span>
            </div>
            {populated === 0 && (
              <Notice tone="warn" title="Ruche vide">
                Seuls les effets du stuff équipé sont comptés.{" "}
                <button type="button" className="link-btn" onClick={() => setPage("hive")}>
                  Construire une ruche
                </button>
              </Notice>
            )}
          </Card>

          <Card
            title="Effets manuels (buffs, consommables, hypothèses)"
            subtitle="Ajoutez des buffs temporaires ou des hypothèses chiffrées : ils sont traités comme des effets « custom » et listés dans les contributions."
            icon={<FlaskConical size={15} />}
            actions={
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  const id = nextExtraId.current++;
                  setExtras((prev) => [...prev, { id, stat: "pollen", mode: "pct", value: "10" }]);
                }}
              >
                <Plus size={14} /> Ajouter
              </button>
            }
          >
            {extras.length === 0 ? (
              <p className="muted">
                Aucun effet manuel. Exemple : +10 % de pollen (mode « pct »), ou ×1,25 de capacité (mode « mul »).
              </p>
            ) : (
              <div className="stack">
                {extras.map((row) => (
                  <div key={row.id} className="extra-effect-row">
                    <select
                      className="input"
                      value={row.stat}
                      aria-label="Statistique"
                      onChange={(e) => setExtras((prev) => prev.map((x) => (x.id === row.id ? { ...x, stat: e.target.value } : x)))}
                    >
                      {EXTRA_STATS.map((s) => (
                        <option key={s} value={s}>
                          {STAT_LABELS_FR[s] ?? s}
                        </option>
                      ))}
                    </select>
                    <select
                      className="input"
                      value={row.mode}
                      aria-label="Mode"
                      onChange={(e) =>
                        setExtras((prev) =>
                          prev.map((x) => (x.id === row.id ? { ...x, mode: e.target.value as ExtraEffectRow["mode"] } : x)),
                        )
                      }
                    >
                      <option value="flat">+ valeur plate</option>
                      <option value="pct">+ pourcentage</option>
                      <option value="mul">× multiplicateur</option>
                    </select>
                    <input
                      type="number"
                      className="input"
                      step="any"
                      value={row.value}
                      aria-label="Valeur"
                      placeholder={row.mode === "mul" ? "1.25" : "10"}
                      onChange={(e) => setExtras((prev) => prev.map((x) => (x.id === row.id ? { ...x, value: e.target.value } : x)))}
                    />
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label="Supprimer l'effet"
                      onClick={() => setExtras((prev) => prev.filter((x) => x.id !== row.id))}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card title="Résultat détaillé" icon={<Zap size={15} />} actions={loading ? <span className="spinner spinner-sm" /> : undefined}>
            {error && <ErrorBlock message={error} onRetry={() => setSelectedIndex((v) => v)} />}
            {!result && loading && <LoadingBlock label="Calcul de la ruche…" />}
            {!result && !loading && !error && (
              <EmptyState title="Aucun résultat">
                <p>Vérifiez que le serveur est démarré et que la ruche est valide.</p>
              </EmptyState>
            )}
            {result && (
              <HiveDetailedStats
                result={result}
                selectedIndex={selectedIndex}
                onSelectBee={(i) => setSelectedIndex((prev) => (prev === i ? null : i))}
              />
            )}
          </Card>
        </div>

        <div className="stack">
          <Card title="Référence des formules" icon={<Sigma size={15} />}>
            <div className="formula-list">
              {FORMULA_NOTES.map((f) => (
                <div key={f.title} className="formula-item">
                  <div className="formula-name">{f.title}</div>
                  <code className="formula-expr">{f.formula}</code>
                  <div className="muted small">{f.note}</div>
                </div>
              ))}
            </div>
            <p className="muted small" style={{ marginTop: 10 }}>
              Source principale : wiki Stats/System Page (vérifiée le 29 déc. 2026). Les hypothèses du moteur sont
              répétées en bas de chaque résultat.
            </p>
          </Card>

          {result && result.bees.length > 0 && (
            <Card title="Aperçu rapide" icon={<Badge tone="gold">live</Badge>}>
              <div className="quick-facts">
                <div>
                  <span className="muted small">Capacité totale</span>
                  <strong>{fmtCompact(result.stats.capacity.total)}</strong>
                </div>
                <div>
                  <span className="muted small">Pollen du champ</span>
                  <strong>×{fmtNum(result.fieldPollenFactor, 3)}</strong>
                </div>
                <div>
                  <span className="muted small">Conversion à la ruche /s</span>
                  <strong>{fmtCompact(result.bees.reduce((s, b) => s + b.atHiveConvertPerSecond, 0))}</strong>
                </div>
                <div>
                  <span className="muted small">Abeilles calculées</span>
                  <strong>{result.bees.length}</strong>
                </div>
              </div>
              <p className="muted small" style={{ marginTop: 8 }}>
                Cliquez une ligne du tableau « Abeilles de la ruche » pour afficher le détail de ses facteurs
                (niveau, Gifted, couleur, Convert Rate, mutation).
              </p>
              {selectedIndex !== null && selectedIndex < result.bees.length && (
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSelectedIndex(null)}>
                  Masquer le détail de l'abeille ({beeById.get(result.bees[selectedIndex].beeId)?.name ?? result.bees[selectedIndex].name})
                </button>
              )}
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
