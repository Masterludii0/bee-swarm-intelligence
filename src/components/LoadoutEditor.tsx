import { RotateCcw, Trash2 } from "lucide-react";
import { equipmentFitsSlot } from "@shared/stats.ts";
import { useHive } from "../state/HiveContext.tsx";
import { fmtNum } from "../lib/format.ts";

/** Sélecteur de stuff (7 emplacements) branché sur l'état partagé. */
export function LoadoutEditor({ showActions = true }: { showActions?: boolean }) {
  const {
    loadout,
    loadoutSlots,
    equipment,
    equipmentById,
    setLoadoutSlot,
    setFullLoadout,
    overview,
    notify,
  } = useHive();

  const resetToDefault = () => {
    if (overview?.defaultLoadout) {
      setFullLoadout(overview.defaultLoadout);
      notify("Stuff par défaut rechargé.");
    }
  };

  return (
    <div className="loadout-editor">
      <div className="form-grid form-grid-2">
        {loadoutSlots.map((spec) => {
          const options = equipment
            .filter((item) => equipmentFitsSlot(item, spec))
            .sort((a, b) => a.name.localeCompare(b.name));
          const value = loadout[spec.slot] ?? "";
          const selected = value ? equipmentById.get(value) : null;
          const fits = selected ? equipmentFitsSlot(selected, spec) : false;
          return (
            <label key={spec.slot} className="field">
              <span className="field-label">{spec.label}</span>
              <select
                className="input"
                value={fits ? value : ""}
                onChange={(e) => setLoadoutSlot(spec.slot, e.target.value || null)}
              >
                <option value="">— Aucun —</option>
                {options.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
          );
        })}
      </div>

      {showActions && (
        <div className="row row-wrap row-gap-sm" style={{ marginTop: 10 }}>
          <button type="button" className="btn btn-secondary btn-sm" onClick={resetToDefault}>
            <RotateCcw size={14} /> Stuff par défaut
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => {
              setFullLoadout({});
              notify("Stuff vidé (aucun équipement).");
            }}
          >
            <Trash2 size={14} /> Vider le stuff
          </button>
        </div>
      )}

      <details className="details-block">
        <summary>Effets du stuff équipé</summary>
        <ul className="plain-list">
          {loadoutSlots.map((spec) => {
            const item = loadout[spec.slot] ? equipmentById.get(loadout[spec.slot] as string) : null;
            if (!item) return null;
            const fits = equipmentFitsSlot(item, spec);
            return (
              <li key={spec.slot}>
                <strong>{item.name}</strong> <span className="muted">({spec.label})</span>
                {!fits && <span className="text-bad"> — mauvais emplacement, ignoré</span>}
                <ul className="mini-list">
                  {item.stats.map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                  {item.passives.map((p, i) => (
                    <li key={`p${i}`}>
                      <em>Passif :</em> {p.name}
                      {p.requirement ? ` (${p.requirement})` : ""}
                    </li>
                  ))}
                  {item.honey !== null && <li>Coût en miel : {fmtNum(item.honey)}</li>}
                </ul>
              </li>
            );
          })}
          {Object.values(loadout).every((v) => !v) && <li className="muted">Aucun équipement sélectionné.</li>}
        </ul>
      </details>
    </div>
  );
}
