import type { ReactNode } from "react";
import {
  Activity,
  AlertTriangle,
  Boxes,
  Droplets,
  Flame,
  Gauge,
  Info,
  Layers,
  Shield,
  Sparkles,
  Swords,
  Wind,
  Zap,
} from "lucide-react";
import type { BeeStats, FieldContextEntry, HiveCalculationResult } from "@shared/types.ts";
import { formatEffect, statLabel } from "@shared/effects.ts";
import { expectedHitDamage } from "@shared/formulas.ts";
import { useHive } from "../state/HiveContext.tsx";
import {
  colorTone,
  fmtCompact,
  fmtFactor,
  fmtNum,
  fmtPct,
  shortBeeName,
} from "../lib/format.ts";
import { Badge, Card, Notice } from "./ui.tsx";

export function FieldSelect({
  value,
  onChange,
  allowNone = true,
  id,
}: {
  value: string | null;
  onChange: (id: string | null) => void;
  allowNone?: boolean;
  id?: string;
}) {
  const { fields } = useHive();
  return (
    <select id={id} className="input" value={value ?? ""} onChange={(e) => onChange(e.target.value || null)}>
      {allowNone && <option value="">Aucun champ (stats de base)</option>}
      {fields.map((f) => (
        <option key={f.id} value={f.id}>
          {f.name}
          {f.access === "special" ? " (spécial)" : ""}
        </option>
      ))}
    </select>
  );
}

export function MetricCard({
  label,
  value,
  hint,
  icon,
  tone,
}: {
  label: ReactNode;
  value: ReactNode;
  hint?: ReactNode;
  icon?: ReactNode;
  tone?: "gold" | "blue" | "red" | "green" | "purple" | "neutral";
}) {
  return (
    <div className={`metric metric-${tone ?? "neutral"}`}>
      <div className="metric-label">
        {icon && <span className="metric-icon">{icon}</span>}
        {label}
      </div>
      <div className="metric-value">{value}</div>
      {hint && <div className="metric-hint">{hint}</div>}
    </div>
  );
}

export function comboKeysFromResult(result: HiveCalculationResult | null): Set<string> {
  const keys = new Set<string>();
  for (const c of result?.stats.activeCombos ?? []) {
    for (const cell of c.cells) keys.add(`${cell.c},${cell.r}`);
  }
  return keys;
}

/** Résumé compact d'un calcul de ruche (utilisé dans le Hive Builder). */
export function HiveQuickStats({ result }: { result: HiveCalculationResult }) {
  const s = result.stats;
  const gather = result.bees.reduce((acc, b) => acc + b.effectiveGatherPerSecond, 0);
  const convert = result.bees.reduce((acc, b) => acc + b.atHiveConvertPerSecond, 0);
  const attackSum = result.bees.reduce((acc, b) => acc + b.attack, 0);
  const wave = expectedHitDamage(attackSum, s.combat.criticalChancePct, s.combat.criticalPowerPct);
  const fcap = result.fieldCapacity;
  return (
    <div className="stack">
      <div className="metrics-grid">
        <MetricCard
          label="Capacité totale"
          value={fmtCompact(s.capacity.total)}
          hint={`Base ${fmtCompact(s.capacity.base)} · ×${fmtNum(s.capacity.multiplier, 2)}`}
          icon={<Boxes size={15} />}
          tone="gold"
        />
        <MetricCard
          label={result.field ? `Capacité — ${result.field.name}` : "Capacité de champ"}
          value={fcap ? fmtCompact(fcap.effectiveCapacity) : "—"}
          hint={fcap ? `Couleur ${fmtPct(fcap.colorBonusPct, 1, true)} · champ ${fmtPct(fcap.fieldBonusPct, 1, true)}` : "Choisissez un champ"}
          icon={<Layers size={15} />}
          tone="gold"
        />
        <MetricCard
          label="Pollen du champ"
          value={fmtFactor(result.fieldPollenFactor)}
          hint={`Global ${fmtFactor(s.pollen.globalFactor)} · boost ×${fmtNum(result.fieldBoost.factor, 2)}`}
          icon={<Droplets size={15} />}
          tone="green"
        />
        <MetricCard
          label="Collecte"
          value={`${fmtCompact(gather)}/s`}
          hint="Somme des abeilles (field boost inclus)"
          icon={<Wind size={15} />}
          tone="blue"
        />
        <MetricCard
          label="Conversion à la ruche"
          value={`${fmtCompact(convert)}/s`}
          hint={`Convert Rate ×${fmtNum(s.conversion.convertRateFactor, 2)} · ruche ×${fmtNum(s.conversion.atHiveMultiplier, 2)}`}
          icon={<Flame size={15} />}
          tone="red"
        />
        <MetricCard
          label="Attaque / vague (espérée)"
          value={fmtCompact(wave)}
          hint={`Somme attaque ${fmtNum(attackSum, 1)} · crit ${fmtPct(s.combat.criticalChancePct, 1)} ×${fmtNum(s.combat.criticalPowerPct / 100, 2)}`}
          icon={<Swords size={15} />}
          tone="purple"
        />
      </div>
      {s.activeCombos.length > 0 && (
        <div className="row row-wrap row-gap-sm">
          <span className="muted">Combos actifs :</span>
          {s.activeCombos.map((c) => (
            <Badge key={c.combo.id} tone="purple" title={c.combo.effects.join(" ; ")}>
              <Sparkles size={11} /> {c.combo.name}
            </Badge>
          ))}
        </div>
      )}
      {result.warnings.length > 0 && (
        <Notice tone="warn" title="Avertissements">
          <ul className="plain-list">
            {result.warnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </Notice>
      )}
    </div>
  );
}

function Section({
  title,
  icon,
  children,
  defaultOpen = true,
}: {
  title: string;
  icon?: ReactNode;
  children: ReactNode;
  defaultOpen?: boolean;
}) {
  return (
    <details className="stat-section" open={defaultOpen}>
      <summary>
        {icon}
        <span>{title}</span>
      </summary>
      <div className="stat-section-body">{children}</div>
    </details>
  );
}

function StatLine({ label, value, hint }: { label: ReactNode; value: ReactNode; hint?: ReactNode }) {
  return (
    <div className="stat-line">
      <span className="stat-line-label">{label}</span>
      <span className="stat-line-value">
        {value}
        {hint && <span className="stat-line-hint">{hint}</span>}
      </span>
    </div>
  );
}

function BeeDetail({ bee }: { bee: BeeStats }) {
  return (
    <div className="bee-detail">
      <h3>
        {bee.name}{" "}
        <span className="muted">
          · niveau {bee.level}
          {bee.gifted ? " · Gifted" : ""}
          {bee.mutation ? ` · mutation ${bee.mutation.id} (+${bee.mutation.value})` : ""}
        </span>
      </h3>
      <div className="metrics-grid metrics-grid-4">
        <MetricCard
          label="Collecte"
          value={`${fmtNum(bee.gather.amountPerGather, 2)} / ${fmtNum(bee.gather.seconds, 1)} s`}
          hint={`${fmtNum(bee.gather.perSecond, 2)}/s · niveau ×${fmtNum(bee.gather.levelFactor, 2)} · Gifted ×${fmtNum(bee.gather.giftedFactor, 2)} · couleur ×${fmtNum(bee.gather.colorBonusFactor, 3)}`}
          tone="green"
        />
        <MetricCard
          label="Conversion"
          value={`${fmtCompact(bee.convert.amountPerCycle)} / ${fmtNum(bee.convert.seconds, 1)} s`}
          hint={`${fmtCompact(bee.convert.perSecond)}/s · Convert Rate ×${fmtNum(bee.convert.convertRateFactor, 2)} · à la ruche ×${fmtNum(bee.convert.atHiveFactor, 2)}`}
          tone="red"
        />
        <MetricCard
          label="Attaque"
          value={fmtNum(bee.attack, 2)}
          hint={`Énergie ${fmtNum(bee.energy, 1)} · vitesse ${fmtNum(bee.speed, 1)}`}
          tone="purple"
        />
        <MetricCard
          label="Conversion instantanée"
          value={fmtPct(bee.instantConversionPct, 1)}
          hint="Part du pollen convertie immédiatement"
          tone="blue"
        />
      </div>
      {bee.notes.length > 0 && (
        <ul className="plain-list muted">
          {bee.notes.map((n, i) => (
            <li key={i}>{n}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

function BeeTable({
  bees,
  selectedIndex,
  onSelect,
}: {
  bees: FieldContextEntry[];
  selectedIndex: number | null;
  onSelect?: (index: number) => void;
}) {
  if (bees.length === 0) {
    return <p className="muted">Aucune abeille dans la ruche. Ajoutez des abeilles dans le Hive Builder.</p>;
  }
  return (
    <div className="table-wrap">
      <table className="table table-clickable">
        <thead>
          <tr>
            <th>Abeille</th>
            <th className="num">Niv.</th>
            <th>Gifted</th>
            <th>Mutation</th>
            <th className="num">Collecte/s</th>
            <th className="num">Collecte eff./s</th>
            <th className="num">Conversion/s</th>
            <th className="num">Conv. ruche/s</th>
            <th className="num">Attaque</th>
            <th className="num">Instantanée</th>
          </tr>
        </thead>
        <tbody>
          {bees.map((b, i) => (
            <tr
              key={`${b.beeId}-${i}`}
              className={selectedIndex === i ? "is-selected" : ""}
              onClick={onSelect ? () => onSelect(i) : undefined}
            >
              <td>
                <span className={`dot dot-${colorTone(b.color)}`} /> {shortBeeName(b.name)}
              </td>
              <td className="num">{b.level}</td>
              <td>{b.gifted ? <Badge tone="gold">★ Gifted</Badge> : <span className="muted">—</span>}</td>
              <td>{b.mutation ? <Badge tone="purple">{b.mutation.id} +{b.mutation.value}</Badge> : <span className="muted">—</span>}</td>
              <td className="num">{fmtNum(b.gatherPerSecond, 2)}</td>
              <td className="num">{fmtNum(b.effectiveGatherPerSecond, 2)}</td>
              <td className="num">{fmtNum(b.convertPerSecond, 2)}</td>
              <td className="num">{fmtNum(b.atHiveConvertPerSecond, 2)}</td>
              <td className="num">{fmtNum(b.attack, 2)}</td>
              <td className="num">{fmtPct(b.instantConversionPct, 1)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Détail complet d'un calcul : stats agrégées, contributions, combos, abeilles. */
export function HiveDetailedStats({
  result,
  selectedIndex,
  onSelectBee,
}: {
  result: HiveCalculationResult;
  selectedIndex?: number | null;
  onSelectBee?: (index: number) => void;
}) {
  const { beeById } = useHive();
  const s = result.stats;
  const fieldFactors = Object.entries(s.pollen.fieldFactors).filter(([, v]) => Math.abs(v - 1) > 1e-9);
  const fieldCapacityFactors = Object.entries(s.pollen.fieldCapacityFactors).filter(([, v]) => Math.abs(v - 1) > 1e-9);
  const texts = s.effects.texts;

  return (
    <div className="stack-lg">
      {result.warnings.length > 0 && (
        <Notice tone="warn" title="Avertissements">
          <ul className="plain-list">
            {result.warnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </Notice>
      )}

      <Section title="Capacité & champ" icon={<Boxes size={16} />}>
        <div className="stat-grid">
          <StatLine label="Capacité de base (sac + ajouts plats)" value={fmtNum(s.capacity.base)} hint={`dont ajouts plats ${fmtNum(s.capacity.flatBonus)}`} />
          <StatLine label="Bonus en pourcentage" value={fmtPct(s.capacity.pctBonus, 1, true)} />
          <StatLine label="Multiplicateurs" value={fmtFactor(s.capacity.mulFactor)} />
          <StatLine label="Capacity Multiplier total" value={fmtFactor(s.capacity.multiplier)} />
          <StatLine label="Capacité totale" value={<strong>{fmtNum(s.capacity.total)}</strong>} />
          <StatLine
            label="Capacité dans le champ"
            value={result.fieldCapacity ? <strong>{fmtNum(result.fieldCapacity.effectiveCapacity)}</strong> : "—"}
            hint={
              result.fieldCapacity
                ? `couleur ${fmtPct(result.fieldCapacity.colorBonusPct, 1, true)} · spécifique ${fmtPct(result.fieldCapacity.fieldBonusPct, 1, true)}`
                : "Aucun champ sélectionné"
            }
          />
          <StatLine label="Field Boost" value={fmtFactor(result.fieldBoost.factor)} hint={`${result.fieldBoost.stacks} stack(s) · +100 % par stack · plafond ×4`} />
        </div>
        {fieldCapacityFactors.length > 0 && (
          <p className="muted small">
            Bonus de capacité spécifiques : {fieldCapacityFactors.map(([k, v]) => `${k} ${fmtFactor(v)}`).join(" · ")}
          </p>
        )}
      </Section>

      <Section title="Pollen" icon={<Droplets size={16} />}>
        <div className="stat-grid">
          <StatLine label="Pollen global" value={fmtFactor(s.pollen.globalFactor)} hint={`+${fmtNum(s.pollen.globalPct, 1)} % additif`} />
          <StatLine label="Pollen blanc" value={fmtFactor(s.pollen.whiteFactor)} />
          <StatLine label="Pollen rouge" value={fmtFactor(s.pollen.redFactor)} />
          <StatLine label="Pollen bleu" value={fmtFactor(s.pollen.blueFactor)} />
          <StatLine label="Pollen des abeilles (récolte)" value={fmtFactor(s.pollen.beeGatherPollenFactor)} hint={`+${fmtNum(s.pollen.beeGatherPollenPct, 1)} % additif`} />
          <StatLine label="Pollen de l'outil" value={fmtFactor(s.pollen.toolPollenFactor)} />
          <StatLine label="Pollen du champ (mixte couleur)" value={fmtFactor(result.fieldPollenFactor)} />
          {fieldFactors.map(([k, v]) => (
            <StatLine key={k} label={`Bonus spécifique « ${k} »`} value={fmtFactor(v)} />
          ))}
        </div>
        <p className="muted small">
          Facteur de champ = pollen global × mélange pondéré des facteurs blanc/rouge/bleu selon les parts du champ × bonus spécifique au champ.
        </p>
      </Section>

      <Section title="Conversion" icon={<Flame size={16} />}>
        <div className="stat-grid">
          <StatLine label="Convert Rate (base)" value={fmtFactor(s.conversion.convertRateFactor)} />
          <StatLine label="Convert Rate (abeilles bleues)" value={fmtFactor(s.conversion.blueConvertRateFactor)} />
          <StatLine label="Convert Rate (abeilles rouges)" value={fmtFactor(s.conversion.redConvertRateFactor)} />
          <StatLine label="Convert Rate at Hive (multiplicateur)" value={fmtFactor(s.conversion.atHiveMultiplier)} />
          <StatLine label="Conversion instantanée" value={fmtPct(s.conversion.instantConversionPct, 1)} />
          <StatLine label="Instantanée blanche / rouge / bleue" value={`${fmtPct(s.conversion.whiteInstantConversionPct, 1)} / ${fmtPct(s.conversion.redInstantConversionPct, 1)} / ${fmtPct(s.conversion.blueInstantConversionPct, 1)}`} />
          <StatLine label="Honey Per Pollen" value={`${fmtNum(s.conversion.honeyPerPollenPct, 1)} %`} />
        </div>
      </Section>

      <Section title="Combat" icon={<Swords size={16} />}>
        <div className="stat-grid">
          <StatLine label="Attaque ajoutée à chaque abeille" value={fmtNum(s.combat.beeAttackFlat, 1)} />
          <StatLine label="Multiplicateur d'attaque" value={fmtFactor(s.combat.attackMultiplier)} />
          <StatLine label="Critical Chance" value={fmtPct(s.combat.criticalChancePct, 1)} />
          <StatLine label="Critical Power" value={fmtPct(s.combat.criticalPowerPct, 1)} />
          <StatLine label="Super-Crit Chance" value={fmtPct(s.combat.superCritChancePct, 1)} />
          <StatLine label="Super-Crit Power" value={fmtPct(s.combat.superCritPowerPct, 1)} />
          <StatLine label="Défense" value={fmtPct(s.combat.defensePct, 1)} hint={`plafond 60 % · dégâts subis ×${fmtNum(1 - s.combat.defensePct / 100, 3)}`} />
          <StatLine label="Loot Luck" value={fmtPct(s.combat.lootLuckPct, 1, true)} />
        </div>
      </Section>

      <Section title="Utilité" icon={<Gauge size={16} />} defaultOpen={false}>
        <div className="stat-grid">
          <StatLine label="Vitesse des abeilles" value={fmtPct(s.utility.beeMovespeedPct, 1, true)} />
          <StatLine label="Vitesse du joueur" value={fmtFactor(s.utility.playerMovespeedMultiplier)} hint={`+${fmtNum(s.utility.playerMovespeedPct, 1)} %`} />
          <StatLine label="Bee Ability Rate" value={fmtPct(s.utility.abilityRatePct, 1, true)} />
          <StatLine label="Durée de vie des tokens" value={fmtPct(s.utility.tokenLifespanPct, 1, true)} />
          <StatLine label="Bond From Treats" value={fmtPct(s.utility.bondFromTreatsPct, 1, true)} />
          <StatLine label="Goo" value={fmtPct(s.utility.gooPct, 1, true)} />
          <StatLine label="Pollen des abeilles Gifted" value={fmtFactor(s.utility.giftedBeePollenFactor)} hint={`+${fmtNum(s.utility.giftedBeePollenPct, 1)} % additif`} />
        </div>
      </Section>

      <Section title="Combos actifs" icon={<Sparkles size={16} />} defaultOpen={s.activeCombos.length > 0}>
        {s.activeCombos.length === 0 ? (
          <p className="muted">Aucun Hive Combo détecté pour cette disposition (disposition exacte requise, sans rotation ni miroir).</p>
        ) : (
          <ul className="combo-active-list">
            {s.activeCombos.map((c) => (
              <li key={c.combo.id}>
                <div className="row row-gap-sm row-wrap">
                  <strong>{c.combo.name}</strong>
                  <Badge tone="warn">expérimental</Badge>
                  <span className="muted small">
                    cases {c.cells.map((x) => `(${x.c},${x.r})`).join(" ")}
                  </span>
                </div>
                <ul className="mini-list">
                  {c.combo.effects.map((e, i) => (
                    <li key={i}>{e}</li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        )}
        {s.unparsedComboEffects.length > 0 && (
          <details className="details-block">
            <summary>Effets de combo descriptifs (non chiffrés)</summary>
            <ul className="plain-list">
              {s.unparsedComboEffects.map((u, i) => (
                <li key={i}>{u}</li>
              ))}
            </ul>
          </details>
        )}
      </Section>

      <Section title="Effets actifs & contributions" icon={<Activity size={16} />} defaultOpen={false}>
        {s.effects.contributions.length === 0 ? (
          <p className="muted">Aucun effet numérique actif.</p>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Source</th>
                  <th>Type</th>
                  <th>Statistique</th>
                  <th className="num">Valeur</th>
                </tr>
              </thead>
              <tbody>
                {s.effects.contributions.map((c, i) => (
                  <tr key={i}>
                    <td>{c.source}</td>
                    <td>
                      <Badge tone={c.sourceType === "gifted" ? "gold" : c.sourceType === "equipment" ? "blue" : c.sourceType === "combo" ? "purple" : "neutral"}>
                        {c.sourceType}
                      </Badge>
                    </td>
                    <td>{statLabel(c.stat)}</td>
                    <td className="num">{formatEffect({ stat: c.stat, mode: c.mode, value: c.value })}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {texts.length > 0 && (
          <>
            <h4 className="subhead">Effets descriptifs</h4>
            <ul className="plain-list">
              {texts.map((t, i) => (
                <li key={i}>
                  <span className="muted">{t.source} :</span> {t.value}
                </li>
              ))}
            </ul>
          </>
        )}
        {s.passives.length > 0 && (
          <>
            <h4 className="subhead">Passifs</h4>
            <ul className="plain-list">
              {s.passives.map((p, i) => (
                <li key={i}>
                  <strong>{p.name}</strong> <span className="muted">({p.source})</span>
                  {p.requirement ? ` — ${p.requirement}` : ""}
                </li>
              ))}
            </ul>
          </>
        )}
      </Section>

      <Section title="Abeilles de la ruche" icon={<Zap size={16} />} defaultOpen={true}>
        <BeeTable bees={result.bees} selectedIndex={selectedIndex ?? null} onSelect={onSelectBee} />
        {result.selectedBee && (
          <div style={{ marginTop: 14 }}>
            <BeeDetail bee={result.selectedBee} />
          </div>
        )}
      </Section>

      <Section title="Hypothèses & limites du calcul" icon={<Shield size={16} />} defaultOpen={true}>
        <ul className="plain-list">
          {result.assumptions.map((a, i) => (
            <li key={i}>{a}</li>
          ))}
        </ul>
      </Section>
    </div>
  );
}

/** Aperçu compact du stuff équipé (utilisé sur la page Équipement). */
export function EquippedSummary({ result }: { result: HiveCalculationResult | null }) {
  if (!result) return null;
  return (
    <div className="equipped-summary">
      {result.equipped.map((e) => (
        <span key={e.slot} className="equipped-chip">
          <span className="muted">{e.slot}</span> {e.item ? e.item.name : "—"}
        </span>
      ))}
    </div>
  );
}

export function WarningIcon() {
  return <AlertTriangle size={16} />;
}

export function InfoIcon() {
  return <Info size={16} />;
}

export { Card };
