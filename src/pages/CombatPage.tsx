import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Crosshair,
  HeartPulse,
  MapPin,
  Play,
  Shield,
  Skull,
  Swords,
  Timer,
  Trophy,
} from "lucide-react";
import type { PlanCombatResult } from "@shared/types.ts";
import { apiGet, apiPost, cellsToEntries, errorMessage, type MobsResponse, type MobWithHealth } from "../lib/api.ts";
import { fmtCompact, fmtNum, fmtPct } from "../lib/format.ts";
import { useHive } from "../state/HiveContext.tsx";
import { FieldSelect } from "../components/StatsView.tsx";
import { Badge, Card, EmptyState, ErrorBlock, LoadingBlock, Notice, PageHeader } from "../components/ui.tsx";

function defaultHealthFor(mob: MobWithHealth): number {
  if (mob.healthOptions.length === 0) return 0;
  return /up to/i.test(mob.health) ? mob.healthOptions[0] : mob.healthOptions[mob.healthOptions.length - 1];
}

/** Niveaux numériques d'un libellé de mob (« 1–3 » → [1, 3], « 12 » → [12]). */
function parseMobLevels(level: string | undefined | null): number[] {
  if (!level) return [];
  return (level.match(/\d+/g) ?? []).map(Number).filter((n) => Number.isFinite(n) && n > 0);
}

const TYPE_LABELS: Record<string, string> = {
  field: "Monstre de champ",
  boss: "Boss",
  raid: "Raid / objet",
  event: "Événement",
  mob: "Monstre",
};

export function CombatPage() {
  const { status, cells, slots, loadout, fieldId, fieldById, beeById } = useHive();
  const [mobsData, setMobsData] = useState<MobsResponse | null>(null);
  const [mobsError, setMobsError] = useState<string | null>(null);
  const [mobName, setMobName] = useState("");
  const [healthMode, setHealthMode] = useState<string>("default");
  const [customHealth, setCustomHealth] = useState("");
  const [mobLevelInput, setMobLevelInput] = useState<string>("");
  const [combatFieldId, setCombatFieldId] = useState<string | null>(fieldId);
  const [result, setResult] = useState<PlanCombatResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);

  useEffect(() => {
    let cancelled = false;
    apiGet<MobsResponse>("/api/mobs")
      .then((res) => {
        if (cancelled) return;
        setMobsData(res);
        const sorted = [...res.mobs].sort((a, b) => a.name.localeCompare(b.name));
        setMobName((prev) => {
          if (prev) return prev;
          const preferred = sorted.find((m) => m.name.toLowerCase().includes("ladybug")) ?? sorted[0];
          return preferred?.name ?? "";
        });
      })
      .catch((err: unknown) => {
        if (!cancelled) setMobsError(errorMessage(err));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const mobs = useMemo(() => [...(mobsData?.mobs ?? [])].sort((a, b) => a.name.localeCompare(b.name)), [mobsData]);
  const selectedMob = useMemo(() => mobs.find((m) => m.name === mobName) ?? null, [mobs, mobName]);

  const populated = cells.filter((c) => c.beeId);
  const hasVicious = populated.some((c) => c.beeId === "vicious");
  const giftedViciousInHive = populated.some((c) => c.beeId === "vicious" && c.gifted);

  const run = useCallback(
    async (opts?: { mob?: string; healthMode?: string; customHealth?: string; fieldId?: string | null; mobLevel?: string }) => {
      const useMob = opts?.mob ?? mobName;
      if (!useMob) return;
      const useMode = opts?.healthMode ?? healthMode;
      const useCustom = opts?.customHealth ?? customHealth;
      const useField = opts?.fieldId !== undefined ? opts.fieldId : combatFieldId;
      const useMobLevel = opts?.mobLevel !== undefined ? opts.mobLevel : mobLevelInput;
      const mob = mobs.find((m) => m.name === useMob);
      const parsedMobLevel = useMobLevel.trim() === "" ? undefined : Math.round(Number(useMobLevel));
      const mobLevel = parsedMobLevel !== undefined && Number.isFinite(parsedMobLevel) && parsedMobLevel >= 1 ? parsedMobLevel : undefined;
      let targetHealth: number | undefined;
      if (useMode === "custom") {
        const v = Number(useCustom);
        if (Number.isFinite(v) && v > 0) targetHealth = v;
      } else if (useMode !== "default" && mob) {
        const idx = Number(useMode);
        if (Number.isFinite(idx) && mob.healthOptions[idx] !== undefined) targetHealth = mob.healthOptions[idx];
      }
      const mySeq = ++seq.current;
      setLoading(true);
      setError(null);
      try {
        const res = await apiPost<PlanCombatResult>("/api/plan/combat", {
          mob: useMob,
          cells: cellsToEntries(cells),
          slots,
          loadout,
          targetHealth,
          fieldId: useField,
          mobLevel,
        });
        if (mySeq !== seq.current) return;
        setResult(res);
      } catch (err) {
        if (mySeq !== seq.current) return;
        setError(errorMessage(err));
        setResult(null);
      } finally {
        if (mySeq === seq.current) setLoading(false);
      }
    },
    [mobName, healthMode, customHealth, combatFieldId, mobLevelInput, mobs, cells, slots, loadout],
  );

  // Relance automatique quand le mob change (une fois les données prêtes).
  useEffect(() => {
    if (!mobName || mobs.length === 0) return;
    setHealthMode("default");
    setCustomHealth("");
    const range = parseMobLevels(mobs.find((m) => m.name === mobName)?.level);
    const defaultLevel = range.length > 0 ? String(range[range.length - 1]) : "";
    setMobLevelInput(defaultLevel);
    void run({ mob: mobName, healthMode: "default", customHealth: "", mobLevel: defaultLevel });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mobName, mobs.length]);

  if (status !== "ready") return null;

  const field = combatFieldId ? fieldById.get(combatFieldId) ?? null : null;

  return (
    <div className="page">
      <PageHeader
        title="Combat Planner"
        subtitle="Estimez les dégâts par vague de votre ruche contre un monstre ou un boss : précision selon l'écart de niveau (1 / 2^(niveauMob − niveauAbeille)), espérance des critiques et Super-Crits, vagues nécessaires, défense, respawn (avec Vicious Gifted) et table de butin. Estimation hors capacités et hors temps de kill."
        icon={<Swords size={22} />}
      />

      {mobsError && <ErrorBlock message={mobsError} />}

      <div className="planner-layout">
        <Card title="Cible & paramètres" icon={<Crosshair size={15} />}>
          <div className="stack">
            <label className="field">
              <span className="field-label">
                <Skull size={12} /> Monstre / boss
              </span>
              <select className="input" value={mobName} onChange={(e) => setMobName(e.target.value)}>
                {mobs.map((m) => (
                  <option key={m.name} value={m.name}>
                    {m.name} — {m.type}
                  </option>
                ))}
              </select>
            </label>

            {selectedMob && (
              <div className="context-strip">
                <span className="context-strip-title">Fiche monstre</span>
                <span>
                  <strong>{TYPE_LABELS[selectedMob.type] ?? selectedMob.type}</strong>
                </span>
                <span>
                  Niveau <strong>{selectedMob.level || "—"}</strong>
                </span>
                <span>
                  <MapPin size={12} /> {selectedMob.locations || "—"}
                </span>
              </div>
            )}

            <div className="form-grid form-grid-2">
              <label className="field">
                <span className="field-label">
                  <HeartPulse size={12} /> PV ciblés
                </span>
                <select className="input" value={healthMode} onChange={(e) => setHealthMode(e.target.value)}>
                  <option value="default">Valeur par défaut ({selectedMob ? fmtNum(defaultHealthFor(selectedMob), 0) : "—"})</option>
                  {(selectedMob?.healthOptions ?? []).map((hp, i) => (
                    <option key={`${hp}-${i}`} value={String(i)}>
                      {fmtNum(hp, 0)} PV
                    </option>
                  ))}
                  <option value="custom">Valeur personnalisée…</option>
                </select>
              </label>
              {healthMode === "custom" ? (
                <label className="field">
                  <span className="field-label">PV personnalisés</span>
                  <input
                    type="number"
                    className="input"
                    min={1}
                    step="any"
                    placeholder="Ex. 1500"
                    value={customHealth}
                    onChange={(e) => setCustomHealth(e.target.value)}
                  />
                </label>
              ) : (
                <label className="field">
                  <span className="field-label">Champ (optionnel)</span>
                  <FieldSelect
                    value={combatFieldId}
                    onChange={(v) => {
                      setCombatFieldId(v);
                    }}
                  />
                </label>
              )}
            </div>

            {healthMode === "custom" && (
              <label className="field">
                <span className="field-label">Champ (optionnel)</span>
                <FieldSelect value={combatFieldId} onChange={setCombatFieldId} />
              </label>
            )}

            <label className="field">
              <span className="field-label">
                <Crosshair size={12} /> Niveau du mob utilisé pour la précision (fiche : {selectedMob?.level || "—"})
              </span>
              <input
                type="number"
                className="input"
                min={1}
                max={100}
                step={1}
                placeholder="Vide = niveau le plus haut de la fiche"
                value={mobLevelInput}
                onChange={(e) => setMobLevelInput(e.target.value)}
              />
              <span className="muted small">
                Chance de toucher d'une abeille = 100 % si son niveau est ≥ au niveau du mob, sinon 50 % par niveau d'écart
                (1 / 2^écart). Le niveau de chaque abeille vient de la ruche partagée.
              </span>
            </label>

            <div className="context-strip">
              <span className="context-strip-title">Ruche engagée</span>
              <span>
                <strong>{populated.length}</strong> abeille(s) / {slots} emplacements
              </span>
              <span>
                Stuff : <strong>{Object.values(loadout).filter(Boolean).length}/7</strong>
              </span>
              <span>
                Champ : <strong>{field ? field.name : "aucun"}</strong>
              </span>
              <span>
                Vicious :{" "}
                <strong>
                  {hasVicious ? (giftedViciousInHive ? "Gifted" : "présent") : "absent"}
                </strong>
              </span>
            </div>

            <button type="button" className="btn btn-primary" onClick={() => void run()} disabled={loading || !mobName}>
              {loading ? <span className="spinner spinner-sm" /> : <Play size={15} />}
              {loading ? "Calcul…" : "Calculer le combat"}
            </button>
            {error && <ErrorBlock message={error} />}

            <Notice tone="info" title="Ce que calcule l'estimation">
              Dégâts par vague = Σ(attaque × précision) × espérance critique et Super-Crit : (1 − cc) + cc × (1 − sc) ×
              (Critical Power / 100) + cc × sc × (Critical Power / 100) × (1 + 0,33 × Super-Crit Power / 100). Critical
              Power de base 200 %, Super-Crit Power de base 100 % ; le Super-Crit pollen (converti instantanément) n'est
              pas compté. Le nombre de vagues est arrondi au supérieur ; capacités, invocations, dégâts de zone, soins,
              énergie et cadence d'attaque ne sont pas modélisés.
            </Notice>
          </div>
        </Card>

        <div className="stack">
          {loading && !result && (
            <Card>
              <LoadingBlock label="Simulation du combat…" />
            </Card>
          )}
          {!result && !loading && !error && (
            <Card>
              <EmptyState title="Aucun combat simulé">
                <p>Choisissez un monstre puis lancez le calcul.</p>
              </EmptyState>
            </Card>
          )}

          {result && (
            <>
              <Card
                title={
                  <span className="row row-gap-sm row-wrap">
                    {result.mob.name}
                    <Badge tone="red">{TYPE_LABELS[result.mob.type] ?? result.mob.type}</Badge>
                    {result.giftedVicious && <Badge tone="gold">Vicious Gifted</Badge>}
                  </span>
                }
                subtitle={`${result.mob.locations || "Localisation inconnue"} · niveau ${result.mob.level || "—"} · PV de référence : ${fmtNum(result.targetHealth)}`}
                icon={<Trophy size={16} />}
              >
                <div className="metrics-grid metrics-grid-4">
                  <div className="metric metric-purple">
                    <div className="metric-label">Dégâts par vague (espérés)</div>
                    <div className="metric-value">{fmtCompact(result.expectedWaveDamage)}</div>
                    <div className="metric-hint">
                      Critique {fmtPct(result.criticalChancePct, 1)} ×{fmtNum(result.criticalPowerPct / 100, 2)} · Super-Crit{" "}
                      {fmtPct(result.superCritChancePct, 1)} ×{fmtNum(1 + 0.33 * (result.superCritPowerPct / 100), 2)}
                    </div>
                  </div>
                  <div className="metric metric-red">
                    <div className="metric-label">Vagues nécessaires</div>
                    <div className="metric-value">{fmtNum(result.expectedAttacksNeeded)}</div>
                    <div className="metric-hint">arrondi au supérieur · critiques + Super-Crits</div>
                  </div>
                  <div className="metric metric-blue">
                    <div className="metric-label">
                      <Shield size={13} /> Défense
                    </div>
                    <div className="metric-value">{fmtPct(result.defensePct, 1)}</div>
                    <div className="metric-hint">dégâts subis ×{fmtNum(1 - result.defensePct / 100, 3)}</div>
                  </div>
                  <div className="metric metric-gold">
                    <div className="metric-label">
                      <Timer size={13} /> Respawn estimé
                    </div>
                    <div className="metric-value metric-value-sm">{result.respawnEstimate || "—"}</div>
                    <div className="metric-hint">
                      {result.giftedVicious ? "avec Vicious Gifted dans la ruche" : "sans Vicious Gifted"}
                    </div>
                  </div>
                </div>

                <div className="row row-wrap row-gap-sm" style={{ marginTop: 10 }}>
                  <span className="muted small">Super-Crit :</span>
                  <Badge tone="purple">Chance {fmtPct(result.superCritChancePct, 1)}</Badge>
                  <Badge tone="purple">Power {fmtPct(result.superCritPowerPct, 1)}</Badge>
                  <Badge tone={result.hitChancePct < 100 ? "warn" : "good"}>
                    Précision moyenne {fmtPct(result.hitChancePct, 2)} (niveau mob {result.mobLevel})
                  </Badge>
                  <Badge tone="neutral">
                    Attaque effective {fmtNum(result.effectiveAttackSum, 1)} / brute {fmtNum(result.rawAttackSum, 1)}
                  </Badge>
                  <span className="muted small">
                    PV possibles dans la source : {result.healthOptions.length > 0 ? result.healthOptions.map((h) => fmtNum(h)).join(" / ") : "—"}
                  </span>
                </div>
              </Card>

              <Card title={`Butin possible (${result.drops.length})`} subtitle="Chances et quantités telles que documentées par le wiki communautaire ; le Loot Luck augmente les chances de la plupart des drops.">
                {result.drops.length === 0 ? (
                  <p className="muted">Aucun butin renseigné pour ce monstre.</p>
                ) : (
                  <div className="table-wrap">
                    <table className="table">
                      <thead>
                        <tr>
                          <th>Objet</th>
                          <th>Quantité</th>
                          <th>Chance</th>
                        </tr>
                      </thead>
                      <tbody>
                        {result.drops.map((d, i) => (
                          <tr key={`${d.item}-${i}`}>
                            <td>
                              <strong>{d.item}</strong>
                            </td>
                            <td>{d.amount || "—"}</td>
                            <td>
                              <Badge tone={d.chance.toLowerCase().includes("guaranteed") ? "good" : "neutral"}>{d.chance}</Badge>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>

              <Card title="Hypothèses & avertissements">
                <ul className="plain-list">
                  {result.assumptions.map((a, i) => (
                    <li key={i}>{a}</li>
                  ))}
                </ul>
                {result.stats.warnings.length > 0 && (
                  <Notice tone="warn" title="Avertissements de calcul">
                    <ul className="plain-list">
                      {result.stats.warnings.map((w, i) => (
                        <li key={i}>{w}</li>
                      ))}
                    </ul>
                  </Notice>
                )}
                {result.giftedVicious && (
                  <p className="muted small">
                    Vicious Gifted détecté dans la ruche (case {populated.findIndex((c) => c.beeId === "vicious" && c.gifted) + 1}) :
                    le respawn affiché est celui du wiki avec ce bonus.
                  </p>
                )}
              </Card>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
