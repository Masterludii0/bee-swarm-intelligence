import { useEffect, useMemo, useState } from "react";
import {
  Bookmark,
  GitCompare,
  Play,
  Save,
  Trash2,
  Trophy,
} from "lucide-react";
import type { ComparisonResult, HiveCell } from "@shared/types.ts";
import { apiPost, cellsToEntries, errorMessage, type ChatContextPayload } from "../lib/api.ts";
import { fmtCompact, fmtDate, fmtNum, fmtPct } from "../lib/format.ts";
import { useHive } from "../state/HiveContext.tsx";
import { FieldSelect } from "../components/StatsView.tsx";
import { Badge, Card, EmptyState, ErrorBlock, Notice, PageHeader } from "../components/ui.tsx";

type Totals = ComparisonResult["configs"][number]["totals"];

const METRIC_ROWS: { key: keyof Totals; label: string; format: (v: number) => string }[] = [
  { key: "capacity", label: "Capacité totale", format: (v) => fmtCompact(v) },
  { key: "fieldCapacity", label: "Capacité dans le champ", format: (v) => fmtCompact(v) },
  { key: "capacityMultiplier", label: "Capacity Multiplier", format: (v) => `×${fmtNum(v, 3)}` },
  { key: "globalPollenFactor", label: "Pollen (global × couleur × champ)", format: (v) => `×${fmtNum(v, 3)}` },
  { key: "convertRateFactor", label: "Convert Rate", format: (v) => `×${fmtNum(v, 3)}` },
  { key: "atHiveMultiplier", label: "Convert Rate at Hive", format: (v) => `×${fmtNum(v, 3)}` },
  { key: "instantConversionPct", label: "Conversion instantanée", format: (v) => fmtPct(v, 1) },
  { key: "honeyPerPollenPct", label: "Honey Per Pollen", format: (v) => fmtPct(v, 1) },
  { key: "gatherPerSecond", label: "Collecte théorique / s", format: (v) => fmtNum(v, 2) },
  { key: "convertPerSecond", label: "Conversion à la ruche / s", format: (v) => fmtCompact(v) },
  { key: "expectedAttackWave", label: "Attaque / vague (espérée)", format: (v) => fmtCompact(v) },
  { key: "criticalChancePct", label: "Critical Chance", format: (v) => fmtPct(v, 1) },
  { key: "criticalPowerPct", label: "Critical Power", format: (v) => fmtPct(v, 1) },
  { key: "defensePct", label: "Défense", format: (v) => fmtPct(v, 1) },
  { key: "lootLuckPct", label: "Loot Luck", format: (v) => fmtPct(v, 1, true) },
  { key: "activeCombos", label: "Hive Combos actifs", format: (v) => fmtNum(v, 0) },
];

// Métriques pour lesquelles le plus grand gagne (toutes ici).
const HIGHER_IS_BETTER = new Set<string>([
  "capacity",
  "fieldCapacity",
  "capacityMultiplier",
  "globalPollenFactor",
  "convertRateFactor",
  "atHiveMultiplier",
  "instantConversionPct",
  "honeyPerPollenPct",
  "gatherPerSecond",
  "convertPerSecond",
  "expectedAttackWave",
  "lootLuckPct",
  "activeCombos",
]);

interface CandidateConfig {
  id: string;
  name: string;
  kind: "current" | "snapshot";
  slots: number;
  cells: HiveCell[];
  loadout: ChatContextPayload["loadout"];
  createdAt?: string;
  beeCount: number;
}

export function ComparePage() {
  const {
    status,
    cells,
    slots,
    loadout,
    fieldId,
    fieldById,
    snapshots,
    saveSnapshot,
    deleteSnapshot,
    notify,
    setPage,
  } = useHive();

  const [selectedIds, setSelectedIds] = useState<string[]>(["current"]);
  const [fieldForCompare, setFieldForCompare] = useState<string | null>(fieldId);
  const [snapName, setSnapName] = useState("");
  const [result, setResult] = useState<ComparisonResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // Pré-sélection : la configuration actuelle + le dernier instantané disponible.
    setSelectedIds((prev) => {
      if (prev.length > 1) return prev;
      const next = [...prev];
      for (const s of snapshots) {
        if (next.length >= 3) break;
        if (!next.includes(s.id)) next.push(s.id);
      }
      return next;
    });
  }, [snapshots]);

  const candidates = useMemo<CandidateConfig[]>(() => {
    const list: CandidateConfig[] = [
      {
        id: "current",
        name: "Configuration actuelle",
        kind: "current",
        slots,
        cells,
        loadout,
        beeCount: cells.filter((c) => c.beeId).length,
      },
    ];
    for (const s of snapshots) {
      list.push({
        id: s.id,
        name: s.name,
        kind: "snapshot",
        slots: s.slots,
        cells: s.cells,
        loadout: s.loadout,
        createdAt: s.createdAt,
        beeCount: s.cells.filter((c) => c.beeId).length,
      });
    }
    return list;
  }, [cells, slots, loadout, snapshots]);

  const toggle = (id: string) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 8) {
        notify("Le comparateur accepte au maximum 8 configurations.");
        return prev;
      }
      return [...prev, id];
    });
  };

  const runCompare = async () => {
    const chosen = candidates.filter((c) => selectedIds.includes(c.id));
    if (chosen.length < 2) {
      setError("Sélectionnez au moins deux configurations à comparer.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await apiPost<ComparisonResult>("/api/compare", {
        loadout,
        configs: chosen.map((c, i) => ({
          name: c.name,
          cells: c.cells,
          slots: c.slots,
          loadout: c.loadout,
          fieldId: i === 0 ? fieldForCompare : null,
        })),
      });
      setResult(res);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const handleSaveSnapshot = () => {
    if (cells.filter((c) => c.beeId).length === 0) {
      notify("La ruche actuelle est vide : rien à enregistrer.");
      return;
    }
    saveSnapshot(snapName || `Configuration du ${new Date().toLocaleString("fr-FR")}`);
    setSnapName("");
    notify("Instantané enregistré et présélectionné.");
  };

  const field = result?.field ?? (fieldForCompare ? fieldById.get(fieldForCompare) ?? null : null);

  // Meilleure valeur par métrique (recalculée côté client pour surligner).
  const bestByMetric = useMemo(() => {
    const out: Record<string, number> = {};
    if (!result) return out;
    for (const row of METRIC_ROWS) {
      if (!HIGHER_IS_BETTER.has(row.key)) continue;
      let best = -Infinity;
      for (const c of result.configs) {
        const v = c.totals[row.key] as number;
        if (v > best) best = v;
      }
      out[row.key] = best;
    }
    return out;
  }, [result]);

  if (status !== "ready") return null;

  return (
    <div className="page">
      <PageHeader
        title="Comparateur de configurations"
        subtitle="Comparez jusqu'à 8 ruches (configuration actuelle + instantanés enregistrés dans le Hive Builder) à stuff, niveau, champ et field boost identiques. Chaque instantané conserve sa propre composition et son propre stuff."
        icon={<GitCompare size={22} />}
        actions={
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPage("hive")}>
            Retour au Hive Builder
          </button>
        }
      />

      <div className="compare-layout">
        <Card
          title="Configurations à comparer"
          subtitle="Cochez 2 à 8 configurations. « Configuration actuelle » reflète en direct l'état du Hive Builder."
        >
          <div className="compare-config-list">
            {candidates.map((c) => {
              const checked = selectedIds.includes(c.id);
              return (
                <div key={c.id} className={`compare-config-item${checked ? " is-selected" : ""}`}>
                  <label className="checkbox-field">
                    <input type="checkbox" checked={checked} onChange={() => toggle(c.id)} />
                    <span>
                      <strong>{c.name}</strong>{" "}
                      <Badge tone={c.kind === "current" ? "info" : "neutral"}>
                        {c.kind === "current" ? "actuelle" : "instantané"}
                      </Badge>
                    </span>
                  </label>
                  <div className="row row-between row-wrap row-gap-xs">
                    <span className="muted small">
                      {c.beeCount} abeille(s) · {c.slots} emplacements
                      {c.createdAt ? ` · enregistré le ${fmtDate(c.createdAt)}` : ""}
                    </span>
                    {c.kind === "snapshot" && (
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label={`Supprimer l'instantané ${c.name}`}
                        title="Supprimer cet instantané"
                        onClick={() => {
                          deleteSnapshot(c.id);
                          setSelectedIds((prev) => prev.filter((x) => x !== c.id));
                        }}
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="snapshot-save">
            <label className="field">
              <span className="field-label">
                <Bookmark size={12} /> Enregistrer la configuration actuelle comme instantané
              </span>
              <div className="row row-gap-sm">
                <input
                  type="text"
                  className="input"
                  placeholder="Nom de l'instantané (ex. Blue niveau 15)"
                  value={snapName}
                  maxLength={60}
                  onChange={(e) => setSnapName(e.target.value)}
                />
                <button type="button" className="btn btn-secondary btn-sm" onClick={handleSaveSnapshot}>
                  <Save size={14} /> Enregistrer
                </button>
              </div>
            </label>
          </div>

          <div className="form-grid form-grid-2" style={{ marginTop: 12 }}>
            <label className="field">
              <span className="field-label">Champ appliqué à toutes les configurations</span>
              <FieldSelect value={fieldForCompare} onChange={setFieldForCompare} />
            </label>
            <div className="field field-align-end">
              <button type="button" className="btn btn-primary" onClick={() => void runCompare()} disabled={loading}>
                {loading ? <span className="spinner spinner-sm" /> : <Play size={15} />}
                {loading ? "Comparaison…" : `Comparer (${selectedIds.length})`}
              </button>
            </div>
          </div>
          {error && <ErrorBlock message={error} />}
          <Notice tone="info">
            La comparaison utilise le premier champ renseigné pour toutes les configurations. Les configurations sans
            abeilles retombent sur les seuls effets de leur stuff.
          </Notice>
        </Card>

        <div className="stack">
          {!result && !loading && (
            <Card>
              <EmptyState title="Aucune comparaison lancée">
                <p>
                  Enregistrez au moins deux configurations (par exemple une version Blue et une version Mixed), cochez-les
                  puis cliquez sur « Comparer ». Astuce : le bouton « Enregistrer pour comparer » du Hive Builder crée un
                  instantané en un clic.
                </p>
              </EmptyState>
            </Card>
          )}

          {result && (
            <>
              <Card
                title={`Résultats de la comparaison — ${result.configs.length} configurations`}
                subtitle={
                  field
                    ? `Champ : ${field.name} (blanc ${Math.round(field.colorShares.white * 100)} %, rouge ${Math.round(field.colorShares.red * 100)} %, bleu ${Math.round(field.colorShares.blue * 100)} %)`
                    : "Sans champ : facteurs de pollen globaux uniquement."
                }
                icon={<Trophy size={16} />}
              >
                <div className="table-wrap">
                  <table className="table compare-table">
                    <thead>
                      <tr>
                        <th>Métrique</th>
                        {result.configs.map((c) => (
                          <th key={c.name} className="num">
                            {c.name}
                            {result.winners.capacity === c.name && <Trophy size={11} className="trophy-inline" />}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {METRIC_ROWS.map((row) => {
                        const best = bestByMetric[row.key];
                        return (
                          <tr key={row.key}>
                            <td>{row.label}</td>
                            {result.configs.map((c) => {
                              const v = c.totals[row.key] as number;
                              const isBest =
                                HIGHER_IS_BETTER.has(row.key) && best !== undefined && Math.abs(v - best) < 1e-9 && result.configs.length > 1;
                              return (
                                <td key={c.name} className={`num${isBest ? " is-best" : ""}`}>
                                  {row.format(v)}
                                </td>
                              );
                            })}
                          </tr>
                        );
                      })}
                      <tr>
                        <td>Combos actifs</td>
                        {result.configs.map((c) => (
                          <td key={c.name} className="num">
                            {c.activeCombos.length > 0 ? c.activeCombos.join(", ") : <span className="muted">—</span>}
                          </td>
                        ))}
                      </tr>
                    </tbody>
                  </table>
                </div>
                <p className="muted small" style={{ marginTop: 8 }}>
                  Les cellules surlignées indiquent la meilleure valeur de la ligne (plus grand = mieux).
                </p>
              </Card>

              <Card title="Hypothèses de comparaison">
                <ul className="plain-list">
                  {result.assumptions.map((a, i) => (
                    <li key={i}>{a}</li>
                  ))}
                </ul>
                <div className="row row-wrap row-gap-sm" style={{ marginTop: 10 }}>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPage("chat")}>
                    Demander une analyse à l'agent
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
