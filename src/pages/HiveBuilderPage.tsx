import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Boxes,
  ChevronRight,
  Eraser,
  Grid3X3,
  Layers,
  Plus,
  Search,
  Settings2,
  Sparkles,
  Star,
  Trash2,
  Users,
  X,
} from "lucide-react";
import type { HiveCalculationResult, HiveCell, HiveEntry, MutationSelection } from "@shared/types.ts";
import { HIVE_GRID_WIDTH } from "@shared/combos.ts";
import { apiPost, cellsToEntries, errorMessage } from "../lib/api.ts";
import { colorTone, fmtCompact, fmtNum, mutationHighAt, shortBeeName } from "../lib/format.ts";
import { useHive } from "../state/HiveContext.tsx";
import { HiveGrid } from "../components/HiveGrid.tsx";
import { LoadoutEditor } from "../components/LoadoutEditor.tsx";
import { FieldSelect, HiveQuickStats, comboKeysFromResult } from "../components/StatsView.tsx";
import { Badge, Card, ErrorBlock, Notice, PageHeader } from "../components/ui.tsx";

const MAX_SLOTS = 50;
const MIN_SLOTS = 25;

export function HiveBuilderPage() {
  const {
    status,
    cells,
    slots,
    beeById,
    bees,
    mutations,
    fields,
    fieldById,
    fieldId,
    fieldBoostStacks,
    loadout,
    defaultLevel,
    defaultGifted,
    hiveSlots,
    presets,
    setSlots,
    setCellBee,
    placeBee,
    patchCell,
    swapCells,
    clearHive,
    applyPreset,
    applyDefaultsToAll,
    setFieldId,
    setFieldBoostStacks,
    setDefaultLevel,
    setDefaultGifted,
    saveSnapshot,
    setPage,
    notify,
  } = useHive();

  const [selected, setSelected] = useState<{ c: number; r: number } | null>(null);
  const [paletteSearch, setPaletteSearch] = useState("");
  const [paletteColor, setPaletteColor] = useState("");
  const [result, setResult] = useState<HiveCalculationResult | null>(null);
  const [calcError, setCalcError] = useState<string | null>(null);
  const [calculating, setCalculating] = useState(false);
  const requestSeq = useRef(0);

  // Calcul débouncé de la ruche partagée.
  useEffect(() => {
    const seq = ++requestSeq.current;
    setCalculating(true);
    const timer = window.setTimeout(() => {
      const entries: HiveEntry[] = cellsToEntries(cells);
      apiPost<HiveCalculationResult>("/api/calculate", {
        cells: entries,
        slots,
        loadout,
        fieldId,
        fieldBoostStacks,
      })
        .then((res) => {
          if (seq !== requestSeq.current) return;
          setResult(res);
          setCalcError(null);
          setCalculating(false);
        })
        .catch((err: unknown) => {
          if (seq !== requestSeq.current) return;
          setCalcError(errorMessage(err));
          setCalculating(false);
        });
    }, 180);
    return () => window.clearTimeout(timer);
  }, [cells, slots, loadout, fieldId, fieldBoostStacks]);

  const populated = useMemo(() => cells.filter((c) => c.beeId), [cells]);
  const countById = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of cells) if (c.beeId) m.set(c.beeId, (m.get(c.beeId) ?? 0) + 1);
    return m;
  }, [cells]);

  const selectedCell: HiveCell | null = selected
    ? cells.find((c) => c.c === selected.c && c.r === selected.r) ?? null
    : null;
  const selectedBee = selectedCell?.beeId ? beeById.get(selectedCell.beeId) ?? null : null;

  const filteredBees = useMemo(() => {
    const q = paletteSearch.trim().toLowerCase();
    return bees
      .filter((b) => (paletteColor ? b.color === paletteColor : true))
      .filter((b) => (q ? `${b.name} ${b.id} ${b.rarity} ${b.abilities.map((a) => a.name).join(" ")}`.toLowerCase().includes(q) : true))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [bees, paletteSearch, paletteColor]);

  const comboKeys = useMemo(() => comboKeysFromResult(result), [result]);
  const nextSlotPrice =
    slots < MAX_SLOTS ? hiveSlots.find((s) => s.slot === slots + 1) ?? null : null;
  const currentSlotTotal = hiveSlots.find((s) => s.slot === slots) ?? null;

  const handleSelect = useCallback((c: number, r: number) => setSelected({ c, r }), []);

  const handlePaletteClick = (beeId: string) => {
    // Si un emplacement libre est sélectionné, on y place l'abeille directement.
    if (selected) {
      const cell = cells.find((c) => c.c === selected.c && c.r === selected.r);
      if (cell && !cell.beeId) {
        setCellBee(selected.c, selected.r, beeId);
        return;
      }
    }
    const ok = placeBee(beeId);
    if (!ok) notify("Ruche pleine : ajoutez des emplacements ou remplacez une abeille.");
  };

  const changeMutation = (cell: HiveCell, mutationId: string) => {
    if (!mutationId) {
      patchCell(cell.c, cell.r, { mutation: null });
      return;
    }
    const m = mutations.find((x) => x.id === mutationId);
    if (!m) return;
    const high = m.maxByLevel.length ? m.maxByLevel[Math.min(m.maxByLevel.length - 1, Math.max(0, (cell.level ?? 1) - 1))] : m.min;
    const value = Math.max(m.min, Math.min(high, Math.round(m.min)));
    patchCell(cell.c, cell.r, { mutation: { id: m.id, value } });
  };

  const changeMutationValue = (cell: HiveCell, mutation: MutationSelection, raw: number) => {
    const m = mutations.find((x) => x.id === mutation.id);
    if (!m) return;
    const high = m.maxByLevel.length ? m.maxByLevel[Math.min(m.maxByLevel.length - 1, Math.max(0, (cell.level ?? 1) - 1))] : m.min;
    const value = Math.max(m.min, Math.min(high, raw));
    patchCell(cell.c, cell.r, { mutation: { id: mutation.id, value } });
  };

  const changeCellLevel = (cell: HiveCell, raw: number) => {
    const level = Math.max(1, Math.min(25, Math.round(raw)));
    const patch: Partial<HiveCell> = { level };
    if (cell.mutation) {
      const m = mutations.find((x) => x.id === cell.mutation?.id);
      if (m) {
        const high = m.maxByLevel.length ? m.maxByLevel[Math.min(m.maxByLevel.length - 1, level - 1)] : m.min;
        patch.mutation = { id: cell.mutation.id, value: Math.max(m.min, Math.min(high, cell.mutation.value)) };
      }
    }
    patchCell(cell.c, cell.r, patch);
  };

  if (status !== "ready") {
    return (
      <div className="page">
        <PageHeader title="Hive Builder" icon={<Grid3X3 size={22} />} />
        <Card>{status === "error" ? <ErrorBlock message="Impossible de charger les données." /> : <p>Chargement…</p>}</Card>
      </div>
    );
  }

  return (
    <div className="page">
      <PageHeader
        title="Hive Builder"
        subtitle="Composez votre ruche 5 colonnes (25 à 50 emplacements), réglez niveau, Gifted et mutations, choisissez votre stuff et votre champ. Toutes les autres pages utilisent cette configuration partagée."
        icon={<Grid3X3 size={22} />}
        actions={
          <>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                saveSnapshot(`Configuration du ${new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`);
                notify("Instantané enregistré : retrouvez-le dans le Comparateur.");
              }}
              disabled={populated.length === 0}
            >
              <Sparkles size={14} /> Enregistrer pour comparer
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                if (populated.length === 0 || window.confirm("Vider toute la ruche ?")) {
                  clearHive();
                  notify("Ruche vidée.");
                }
              }}
              disabled={populated.length === 0}
            >
              <Eraser size={14} /> Vider
            </button>
          </>
        }
      />

      <div className="builder-layout">
        {/* Colonne gauche : palette + presets */}
        <div className="builder-side stack">
          <Card
            title="Palette d'abeilles"
            subtitle={`${fmtNum(populated.length)} / ${slots} emplacements occupés`}
          >
            <div className="search-box">
              <Search size={15} />
              <input
                type="search"
                className="input search-input"
                placeholder="Rechercher une abeille…"
                value={paletteSearch}
                onChange={(e) => setPaletteSearch(e.target.value)}
                aria-label="Rechercher une abeille dans la palette"
              />
              {paletteSearch && (
                <button type="button" className="icon-btn" onClick={() => setPaletteSearch("")} aria-label="Effacer">
                  <X size={14} />
                </button>
              )}
            </div>
            <div className="palette-filters">
              {["", "Colorless", "Blue", "Red"].map((c) => (
                <button
                  key={c || "all"}
                  type="button"
                  className={`chip chip-clickable${paletteColor === c ? " chip-active" : ""}`}
                  onClick={() => setPaletteColor(c)}
                >
                  {c || "Toutes"}
                </button>
              ))}
            </div>
            <div className="palette-list">
              {filteredBees.map((b) => {
                const n = countById.get(b.id) ?? 0;
                return (
                  <button
                    key={b.id}
                    type="button"
                    className={`palette-item bee-${colorTone(b.color)}`}
                    onClick={() => handlePaletteClick(b.id)}
                    title={`${b.name} — ${b.rarity} · ${b.color}${n > 0 ? ` · ${n} dans la ruche` : ""}`}
                  >
                    <span className={`dot dot-${colorTone(b.color)}`} />
                    <span className="palette-name">{shortBeeName(b.name)}</span>
                    {n > 0 && <span className="palette-count">{n}</span>}
                    <Plus size={13} className="palette-plus" />
                  </button>
                );
              })}
              {filteredBees.length === 0 && <p className="muted small">Aucune abeille trouvée.</p>}
            </div>
            <p className="muted small" style={{ marginTop: 8 }}>
              Cliquez une abeille pour l'ajouter au premier emplacement libre (ou à l'emplacement libre sélectionné).
            </p>
          </Card>

          <Card title="Presets communautaires" subtitle="Cibles de progression BSSMeta 2026 — expérimentales, non testées en jeu.">
            <div className="preset-list">
              {presets.map((p) => (
                <div key={p.id} className="preset-item">
                  <div className="preset-head">
                    <strong>{p.name}</strong>
                    <Badge tone="warn">expérimental</Badge>
                  </div>
                  <p className="muted small">{p.summary}</p>
                  <div className="row row-between">
                    <span className="muted small">
                      {p.slots} emplacements · niveau {p.level}
                      {p.gifted ? " · Gifted" : ""}
                    </span>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => {
                        if (populated.length === 0 || window.confirm(`Remplacer la ruche actuelle par le preset « ${p.name} » ?`)) {
                          applyPreset(p);
                          setSelected(null);
                          notify(`Preset « ${p.name} » chargé.`);
                        }
                      }}
                    >
                      Charger
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>

        {/* Colonne centrale : réglages, grille, éditeur */}
        <div className="builder-main stack">
          <Card>
            <div className="builder-toolbar">
              <label className="field field-inline">
                <Users size={14} /> Emplacements
                <select
                  className="input"
                  value={slots}
                  onChange={(e) => setSlots(Number(e.target.value))}
                  aria-label="Nombre d'emplacements"
                >
                  {Array.from({ length: MAX_SLOTS - MIN_SLOTS + 1 }, (_, i) => i + MIN_SLOTS).map((n) => (
                    <option key={n} value={n}>
                      {n} emplacements
                    </option>
                  ))}
                </select>
              </label>
              <label className="field field-inline">
                Niveau par défaut
                <input
                  type="range"
                  min={1}
                  max={25}
                  value={defaultLevel}
                  onChange={(e) => setDefaultLevel(Number(e.target.value))}
                  aria-label="Niveau par défaut"
                />
                <span className="value-pill">{defaultLevel}</span>
              </label>
              <label className="checkbox-field">
                <input
                  type="checkbox"
                  checked={defaultGifted}
                  onChange={(e) => setDefaultGifted(e.target.checked)}
                />
                <span>
                  <Star size={12} fill="currentColor" /> Gifted par défaut
                </span>
              </label>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  applyDefaultsToAll(defaultLevel, defaultGifted);
                  notify(`Niveau ${defaultLevel}${defaultGifted ? " + Gifted" : ""} appliqué à toutes les abeilles.`);
                }}
                disabled={populated.length === 0}
              >
                <Settings2 size={14} /> Appliquer à toutes
              </button>
            </div>

            <div className="grid-controls">
              <div className="grid-controls-row">
                <span className="muted small">
                  Grille : 5 colonnes × {Math.ceil(slots / HIVE_GRID_WIDTH)} rangées
                </span>
                {currentSlotTotal && (
                  <span className="muted small">
                    Coût cumulé des emplacements : <strong>{fmtCompact(currentSlotTotal.total)}</strong> miel
                  </span>
                )}
                {nextSlotPrice && (
                  <span className="muted small">
                    Prochain emplacement ({slots + 1}) : <strong>{fmtCompact(nextSlotPrice.price)}</strong>
                  </span>
                )}
              </div>
              <div className="row row-between row-wrap row-gap-sm">
                <div className="row row-gap-sm row-wrap">
                  <select
                    className="input input-sm"
                    value=""
                    onChange={(e) => {
                      if (e.target.value === "25") setSlots(25);
                      else if (e.target.value === "35") setSlots(35);
                      else if (e.target.value === "45") setSlots(45);
                      else if (e.target.value === "50") setSlots(50);
                    }}
                    aria-label="Taille rapide"
                  >
                    <option value="">Taille rapide…</option>
                    <option value="25">25 (5×5)</option>
                    <option value="35">35 (5×7)</option>
                    <option value="45">45 (5×9)</option>
                    <option value="50">50 (5×10)</option>
                  </select>
                </div>
                <div className="legend">
                  <span className="legend-item">
                    <span className="dot dot-colorless" /> Colorless
                  </span>
                  <span className="legend-item">
                    <span className="dot dot-blue" /> Blue
                  </span>
                  <span className="legend-item">
                    <span className="dot dot-red" /> Red
                  </span>
                  <span className="legend-item">
                    <span className="legend-combo" /> Combo actif
                  </span>
                </div>
              </div>
            </div>

            <div className="grid-wrap">
              <HiveGrid
                cells={cells}
                beeById={beeById}
                mutations={mutations}
                selected={selected}
                onSelect={handleSelect}
                onSwap={swapCells}
                comboKeys={comboKeys}
              />
            </div>
            <p className="muted small" style={{ marginTop: 8 }}>
              Glissez-déposez une abeille pour l'échanger avec une autre case. La détection des Hive Combos utilise les
              positions exactes du seed BSSMeta, sans rotation ni miroir.
            </p>
          </Card>

          <Card
            title="Éditeur d'emplacement"
            subtitle={selected ? `Case (${selected.c}, ${selected.r})` : "Sélectionnez une case dans la grille"}
            actions={
              selected && selectedCell?.beeId ? (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => {
                    setCellBee(selected.c, selected.r, null);
                    notify("Abeille retirée de l'emplacement.");
                  }}
                >
                  <Trash2 size={14} /> Retirer l'abeille
                </button>
              ) : undefined
            }
          >
            {!selected || !selectedCell ? (
              <p className="muted">Cliquez sur une case de la grille pour modifier son abeille, son niveau, son statut Gifted ou sa mutation.</p>
            ) : (
              <div className="stack">
                <div className="form-grid form-grid-2">
                  <label className="field">
                    <span className="field-label">Abeille</span>
                    <select
                      className="input"
                      value={selectedCell.beeId ?? ""}
                      onChange={(e) => setCellBee(selectedCell.c, selectedCell.r, e.target.value || null)}
                    >
                      <option value="">— Emplacement libre —</option>
                      {[...bees]
                        .sort((a, b) => a.name.localeCompare(b.name))
                        .map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name} ({b.rarity}, {b.color})
                          </option>
                        ))}
                    </select>
                  </label>
                  <label className="field">
                    <span className="field-label">
                      Niveau : {selectedCell.level ?? 1}
                    </span>
                    <input
                      type="range"
                      min={1}
                      max={25}
                      value={selectedCell.level ?? 1}
                      disabled={!selectedCell.beeId}
                      onChange={(e) => changeCellLevel(selectedCell, Number(e.target.value))}
                    />
                  </label>
                </div>
                {selectedCell.beeId && selectedBee && (
                  <>
                    <div className="row row-wrap row-gap-sm">
                      <label className="checkbox-field">
                        <input
                          type="checkbox"
                          checked={!!selectedCell.gifted}
                          onChange={(e) => patchCell(selectedCell.c, selectedCell.r, { gifted: e.target.checked })}
                        />
                        <span>
                          <Star size={12} fill="currentColor" /> Gifted (×1,5 collecte et conversion, bonus de ruche unique)
                        </span>
                      </label>
                      <span className="muted small">
                        {selectedBee.rarity} · {selectedBee.color} · {selectedBee.giftedHiveBonus || "pas de bonus Gifted"}
                      </span>
                    </div>
                    <div className="form-grid form-grid-2">
                      <label className="field">
                        <span className="field-label">Mutation</span>
                        <select
                          className="input"
                          value={selectedCell.mutation?.id ?? ""}
                          onChange={(e) => changeMutation(selectedCell, e.target.value)}
                        >
                          <option value="">— Aucune mutation —</option>
                          {mutations.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      {selectedCell.mutation && (
                        <label className="field">
                          <span className="field-label">
                            Valeur : {fmtNum(selectedCell.mutation.value, 1)}{" "}
                            {(() => {
                              const m = mutations.find((x) => x.id === selectedCell.mutation?.id);
                              if (!m) return "";
                              const high = mutationHighAt(m, selectedCell.level ?? 1);
                              return `${m.percent ? "%" : ""} (${fmtNum(m.min, 0)} – ${fmtNum(high, 1)})`;
                            })()}
                          </span>
                          <input
                            type="range"
                            min={mutations.find((x) => x.id === selectedCell.mutation?.id)?.min ?? 1}
                            max={Math.max(
                              mutations.find((x) => x.id === selectedCell.mutation?.id)?.min ?? 1,
                              mutationHighAt(
                                mutations.find((x) => x.id === selectedCell.mutation?.id) ?? {
                                  id: "",
                                  name: "",
                                  effect: "",
                                  percent: false,
                                  min: 1,
                                  maxByLevel: [],
                                },
                                selectedCell.level ?? 1,
                              ),
                            )}
                            step={0.5}
                            value={selectedCell.mutation.value}
                            onChange={(e) => changeMutationValue(selectedCell, selectedCell.mutation as MutationSelection, Number(e.target.value))}
                          />
                        </label>
                      )}
                    </div>
                  </>
                )}
              </div>
            )}
          </Card>
        </div>

        {/* Colonne droite : champ, stuff, résultats */}
        <div className="builder-right stack">
          <Card title="Champ & Field Boost" icon={<Layers size={15} />}>
            <div className="form-grid">
              <label className="field">
                <span className="field-label">Champ ciblé</span>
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
              {fieldId && fieldById.get(fieldId) && (
                <p className="muted small">
                  {(fieldById.get(fieldId) as NonNullable<ReturnType<typeof fieldById.get>>).name} — parts{" "}
                  {(() => {
                    const f = fieldById.get(fieldId)!;
                    return `blanc ${Math.round(f.colorShares.white * 100)} %, rouge ${Math.round(f.colorShares.red * 100)} %, bleu ${Math.round(f.colorShares.blue * 100)} %`;
                  })()}
                  .
                </p>
              )}
              <Notice tone="info">
                +100 % de pollen par stack en additif, plafonné à ×4 (4 stacks max ; le 4e stack n'ajoute rien au-delà du
                plafond — incertitude wiki signalée).
              </Notice>
            </div>
          </Card>

          <Card title="Résultats en direct" icon={<Boxes size={15} />} actions={calculating ? <span className="spinner spinner-sm" /> : undefined}>
            {calcError && <ErrorBlock message={calcError} />}
            {result ? (
              <>
                <HiveQuickStats result={result} />
                <div className="row row-wrap row-gap-sm" style={{ marginTop: 12 }}>
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => setPage("calculator")}>
                    Stats Calculator <ChevronRight size={14} />
                  </button>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPage("optimizer")}>
                    <Sparkles size={14} /> Optimiser
                  </button>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPage("compare")}>
                    Comparer
                  </button>
                </div>
              </>
            ) : (
              <p className="muted">Aucun résultat pour le moment.</p>
            )}
          </Card>

          <Card title="Stuff équipé">
            <LoadoutEditor />
          </Card>
        </div>
      </div>
    </div>
  );
}
