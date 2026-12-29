import { useEffect, useState, type FormEvent } from "react";
import {
  ArrowRight,
  CheckCircle2,
  ClipboardPaste,
  FileUp,
  Gem,
  Sparkles,
  Trash2,
  TriangleAlert,
  UserRound,
} from "lucide-react";
import { useHive } from "../state/HiveContext.tsx";
import { Markdown } from "../lib/markdown.tsx";
import { fmtNum } from "../lib/format.ts";
import { Badge, Modal, Notice } from "./ui.tsx";

const PLACEHOLDER = `Colle ici le bloc complet produit par le script Lua :

=== BSS PLAYER SNAPSHOT v1 ===
player=TonPseudo
currency_honey=...
STUFF tool=dark-scythe bag=coconut-canister ...
hive_slots=50
HIVE_CELL c=1 r=1 bee=tadpole name=TadpoleBee level=18 gifted=1 mutation=- ...
RAW_STATS ...
=== END BSS PLAYER SNAPSHOT ===`;

function formatDate(iso: string | null | undefined): string {
  if (!iso) return "date inconnue";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" });
}

export function SnapshotImporter() {
  const {
    snapshotModalOpen,
    closeSnapshotModal,
    importSnapshot,
    snapshotParsing,
    snapshotError,
    clearSnapshotError,
    player,
    clearPlayer,
    updateAmulets,
    setPage,
    notify,
  } = useHive();
  const [text, setText] = useState("");
  const [amulets, setAmulets] = useState("");
  const [justImported, setJustImported] = useState(false);

  useEffect(() => {
    if (snapshotModalOpen) {
      setText("");
      setAmulets(player?.amuletsText ?? "");
      setJustImported(false);
      clearSnapshotError();
    }
    // Volontairement déclenché uniquement à l'ouverture : ne pas réinitialiser après un import.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snapshotModalOpen]);

  if (!snapshotModalOpen) return null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (snapshotParsing) return;
    if (!text.trim()) {
      // Pas de snapshot à analyser : on enregistre uniquement les amulettes du profil existant.
      if (player) {
        updateAmulets(amulets);
        closeSnapshotModal();
      }
      return;
    }
    const res = await importSnapshot(text, amulets);
    if (res) setJustImported(true);
  };

  const saveAmulets = () => {
    if (!player) return;
    updateAmulets(amulets);
    closeSnapshotModal();
  };

  const goTo = (page: "calculator" | "chat") => {
    closeSnapshotModal();
    setPage(page);
  };

  const systemCount = player?.systemStats.length ?? 0;

  return (
    <Modal
      wide
      title={
        <span className="snapshot-modal-title">
          <FileUp size={19} /> Importer mon snapshot joueur
        </span>
      }
      onClose={closeSnapshotModal}
    >
      {!justImported && (
        <form className="snapshot-form" onSubmit={submit}>
          <p className="snapshot-intro">
            Colle le bloc <code>=== BSS PLAYER SNAPSHOT v1 ===</code> généré par le script Lua
            (<code>scripts/roblox/collect_player_stats.lua</code>). L'import remplit automatiquement ta ruche
            (50 abeilles, niveaux, Gifted, mutations chiffrées, positions exactes pour les Hive Combos), le stuff
            équipé, le champ courant et tes stats réelles du menu Système.
          </p>
          <div className="snapshot-toolbar">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={async () => {
                try {
                  const clip = await navigator.clipboard.readText();
                  if (clip) setText(clip);
                  else notify("Presse-papiers vide.");
                } catch {
                  notify("Accès au presse-papiers refusé : colle le bloc avec Ctrl+V.");
                }
              }}
            >
              <ClipboardPaste size={14} /> Coller depuis le presse-papiers
            </button>
            <span className="muted small">
              Astuce : dans le jeu, ouvre le menu Système (onglet System) avant de lancer le script.
            </span>
          </div>
          <textarea
            className="snapshot-textarea"
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              if (snapshotError) clearSnapshotError();
            }}
            placeholder={PLACEHOLDER}
            rows={11}
            spellCheck={false}
            autoFocus
          />
          {snapshotError && (
            <Notice tone="bad" title="Impossible de lire ce snapshot">
              {snapshotError}
            </Notice>
          )}

          <div className="snapshot-amulets">
            <label htmlFor="snapshot-amulets-input" className="snapshot-amulets-label">
              <Gem size={15} /> Amulettes <span className="muted">(optionnel — non lues par le script)</span>
            </label>
            <p className="snapshot-amulets-hint">
              Le snapshot ne contient pas tes amulettes : recopie-les ici telles qu'affichées en jeu (une par ligne).
              Elles seront transmises à l'IA avec ton profil. Ex. : <code>Moon Amulet : +6% Honey Per Pollen, +180 000 Capacity</code>
            </p>
            <textarea
              id="snapshot-amulets-input"
              className="snapshot-amulets-textarea"
              value={amulets}
              onChange={(e) => setAmulets(e.target.value)}
              placeholder={"Moon Amulet : +6% Honey Per Pollen, +180 000 Capacity\nAnt Amulet : +50% Convert Rate, ...\nSupreme Star Amulet : ..."}
              rows={4}
              spellCheck={false}
              maxLength={4000}
            />
          </div>

          <div className="snapshot-actions">
            <button
              type="submit"
              className="btn btn-primary"
              disabled={snapshotParsing || (!text.trim() && !player)}
            >
              {snapshotParsing ? (
                <>
                  <span className="spinner spinner-sm" /> Analyse du snapshot…
                </>
              ) : !text.trim() && player ? (
                <>
                  <Gem size={15} /> Enregistrer mes amulettes
                </>
              ) : (
                <>
                  <FileUp size={15} /> Analyser et importer
                </>
              )}
            </button>
            {player && text.trim() !== "" && (
              <button type="button" className="btn btn-secondary" onClick={saveAmulets}>
                <Gem size={14} /> Enregistrer les amulettes sans réimporter
              </button>
            )}
            <button type="button" className="btn btn-ghost" onClick={closeSnapshotModal}>
              Annuler
            </button>
            {player && (
              <button
                type="button"
                className="btn btn-ghost snapshot-clear-btn"
                onClick={() => {
                  clearPlayer();
                  notify("Profil joueur retiré.");
                }}
              >
                <Trash2 size={14} /> Retirer le profil actuel
              </button>
            )}
          </div>
        </form>
      )}

      {justImported && player && (
        <div className="snapshot-result">
          <div className="snapshot-success">
            <span className="snapshot-success-icon">
              <CheckCircle2 size={22} />
            </span>
            <div>
              <strong>Snapshot importé — {player.playerName ?? "joueur"}</strong>
              <div className="muted small">
                Généré le {formatDate(player.generatedAt)} · importé le {formatDate(player.importedAt)}
              </div>
            </div>
          </div>

          <div className="snapshot-metrics">
            <div className="snapshot-metric">
              <span className="snapshot-metric-label">Abeilles</span>
              <span className="snapshot-metric-value">{fmtNum(player.stats.beeCount)}</span>
              <span className="snapshot-metric-hint">{player.slots} emplacements</span>
            </div>
            <div className="snapshot-metric">
              <span className="snapshot-metric-label">Gifted</span>
              <span className="snapshot-metric-value">{fmtNum(player.stats.giftedCount)}</span>
              <span className="snapshot-metric-hint">{player.stats.uniqueGiftedTypes} types uniques</span>
            </div>
            <div className="snapshot-metric">
              <span className="snapshot-metric-label">Niveaux</span>
              <span className="snapshot-metric-value">
                {player.stats.minLevel ?? "?"}
                {player.stats.maxLevel !== null && player.stats.maxLevel !== player.stats.minLevel
                  ? `–${player.stats.maxLevel}`
                  : ""}
              </span>
              <span className="snapshot-metric-hint">niveau des abeilles</span>
            </div>
            <div className="snapshot-metric">
              <span className="snapshot-metric-label">Stats en jeu</span>
              <span className="snapshot-metric-value">{systemCount}</span>
              <span className="snapshot-metric-hint">lues dans la System Page</span>
            </div>
            <div className="snapshot-metric">
              <span className="snapshot-metric-label">Beequips</span>
              <span className="snapshot-metric-value">{player.stats.beequipCount}</span>
              <span className="snapshot-metric-hint">listés (non chiffrés)</span>
            </div>
            <div className="snapshot-metric">
              <span className="snapshot-metric-label">Champ</span>
              <span className="snapshot-metric-value snapshot-metric-sm">{player.fieldName ?? "—"}</span>
              <span className="snapshot-metric-hint">
                {player.fieldName ? "CurrentZone" : "non détecté"}
              </span>
            </div>
          </div>

          {player.warnings.length > 0 && (
            <Notice tone="warn" title={`${player.warnings.length} point(s) à connaître`}>
              <ul className="snapshot-warn-list">
                {player.warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </Notice>
          )}

          <details className="snapshot-details">
            <summary>
              <UserRound size={14} /> Voir le résumé complet du snapshot
            </summary>
            <div className="snapshot-summary">
              <Markdown text={player.summary} />
            </div>
          </details>

          {player.amuletsText && (
            <p className="snapshot-amulets-saved">
              <Gem size={13} /> Amulettes enregistrées : {player.amuletsText.split(/\r?\n/).filter(Boolean).length} ligne(s).
            </p>
          )}

          <div className="snapshot-actions">
            <button type="button" className="btn btn-primary" onClick={() => goTo("chat")}>
              <Sparkles size={15} /> Analyser avec l'IA <ArrowRight size={14} />
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => goTo("calculator")}>
              Voir mes stats
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => setJustImported(false)}>
              <Gem size={14} /> {player.amuletsText ? "Modifier mes amulettes" : "Ajouter mes amulettes"}
            </button>
            <button type="button" className="btn btn-ghost" onClick={closeSnapshotModal}>
              Fermer
            </button>
          </div>
          {player.notes.length > 0 && (
            <p className="muted small">
              <TriangleAlert size={12} /> Notes du script : {player.notes.join(" · ")}
            </p>
          )}
          {player.declaredBees !== null && player.declaredBees !== player.stats.beeCount && (
            <p className="muted small">
              Le script annonce {player.declaredBees} abeille(s), {player.stats.beeCount} lue(s) dans le snapshot.
            </p>
          )}
          <div className="row row-wrap row-gap-xs">
            <Badge tone="gold">BSS Player Snapshot v1</Badge>
            {player.fieldId && <Badge tone="info">Champ : {player.fieldId}</Badge>}
            {player.stats.mutationWithoutValueCount > 0 && (
              <Badge tone="warn">{player.stats.mutationWithoutValueCount} mutation(s) sans valeur</Badge>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}
