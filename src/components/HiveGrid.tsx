import { useState, type DragEvent, type KeyboardEvent } from "react";
import { Star } from "lucide-react";
import type { Bee, HiveCell, MutationType } from "@shared/types.ts";
import { colorTone, shortBeeName } from "../lib/format.ts";

export interface HiveGridProps {
  cells: HiveCell[];
  beeById: Map<string, Bee>;
  mutations?: MutationType[];
  selected?: { c: number; r: number } | null;
  onSelect?: (c: number, r: number) => void;
  onSwap?: (from: { c: number; r: number }, to: { c: number; r: number }) => void;
  comboKeys?: Set<string>;
  compact?: boolean;
}

export function comboCellKey(c: number, r: number): string {
  return `${c},${r}`;
}

function mutationShort(mutations: MutationType[] | undefined, id: string): string {
  const m = mutations?.find((x) => x.id === id);
  if (!m) return id.slice(0, 4);
  return m.name.replace(/\s*\(.*\)\s*$/, "").slice(0, 7);
}

export function HiveGrid({
  cells,
  beeById,
  mutations,
  selected,
  onSelect,
  onSwap,
  comboKeys,
  compact,
}: HiveGridProps) {
  const [dragPos, setDragPos] = useState<string | null>(null);
  const [overPos, setOverPos] = useState<string | null>(null);

  const handleKey = (e: KeyboardEvent<HTMLDivElement>, c: number, r: number) => {
    if (!onSelect) return;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onSelect(c, r);
    }
  };

  const handleDragStart = (e: DragEvent<HTMLDivElement>, cell: HiveCell) => {
    const pos = `${cell.c},${cell.r}`;
    setDragPos(pos);
    try {
      e.dataTransfer.setData("text/plain", pos);
      e.dataTransfer.effectAllowed = "move";
    } catch {
      /* certains environnements n'exposent pas dataTransfer */
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>, target: HiveCell) => {
    e.preventDefault();
    setOverPos(null);
    setDragPos(null);
    if (!onSwap) return;
    let raw = dragPos;
    try {
      raw = e.dataTransfer.getData("text/plain") || dragPos;
    } catch {
      /* ignore */
    }
    if (!raw) return;
    const [c, r] = raw.split(",").map(Number);
    if (!Number.isFinite(c) || !Number.isFinite(r)) return;
    if (c === target.c && r === target.r) return;
    onSwap({ c, r }, { c: target.c, r: target.r });
  };

  return (
    <div className={`hive-grid${compact ? " hive-grid-compact" : ""}`} role="grid" aria-label="Grille de ruche">
      {cells.map((cell) => {
        const pos = `${cell.c},${cell.r}`;
        const bee = cell.beeId ? beeById.get(cell.beeId) : null;
        const isSelected = !!selected && selected.c === cell.c && selected.r === cell.r;
        const isCombo = !!comboKeys?.has(pos);
        const classes = [
          "hive-cell",
          bee ? `bee-${colorTone(bee.color)}` : "hive-cell-empty",
          isSelected ? "is-selected" : "",
          isCombo ? "is-combo" : "",
          overPos === pos && dragPos !== pos ? "is-drop-target" : "",
          dragPos === pos ? "is-dragging" : "",
        ]
          .filter(Boolean)
          .join(" ");
        return (
          <div
            key={pos}
            role={onSelect ? "button" : undefined}
            tabIndex={onSelect ? 0 : undefined}
            aria-label={bee ? `${bee.name}, niveau ${cell.level ?? 1}${cell.gifted ? ", Gifted" : ""}` : "Emplacement libre"}
            aria-pressed={onSelect ? isSelected : undefined}
            className={classes}
            title={
              bee
                ? `${bee.name}${bee.id !== cell.beeId ? "" : ""} · Niv. ${cell.level ?? 1}${cell.gifted ? " · Gifted" : ""}${
                    cell.mutation ? ` · Mutation ${cell.mutation.id} +${cell.mutation.value}` : ""
                  }${isCombo ? " · Combo actif" : ""}`
                : "Emplacement libre"
            }
            onClick={onSelect ? () => onSelect(cell.c, cell.r) : undefined}
            onKeyDown={(e) => handleKey(e, cell.c, cell.r)}
            draggable={!!bee && !!onSwap}
            onDragStart={(e) => handleDragStart(e, cell)}
            onDragEnd={() => {
              setDragPos(null);
              setOverPos(null);
            }}
            onDragOver={(e) => {
              if (!onSwap) return;
              e.preventDefault();
              if (overPos !== pos) setOverPos(pos);
            }}
            onDragLeave={() => {
              if (overPos === pos) setOverPos(null);
            }}
            onDrop={(e) => handleDrop(e, cell)}
          >
            {bee ? (
              <>
                <span className="hive-cell-name">{shortBeeName(bee.name)}</span>
                {!compact && (
                  <span className="hive-cell-meta">
                    <span className="hive-level">Nv {cell.level ?? 1}</span>
                    {cell.gifted && (
                      <span className="hive-gifted" title="Gifted">
                        <Star size={11} fill="currentColor" />
                      </span>
                    )}
                  </span>
                )}
                {compact && cell.gifted && (
                  <span className="hive-gifted hive-gifted-corner" title="Gifted">
                    <Star size={10} fill="currentColor" />
                  </span>
                )}
                {cell.mutation && (
                  <span
                    className="hive-mutation"
                    title={`Mutation ${cell.mutation.id} (+${cell.mutation.value})`}
                  >
                    {compact ? "M" : mutationShort(mutations, cell.mutation.id)}
                  </span>
                )}
              </>
            ) : (
              <span className="hive-cell-empty-label">{compact ? "" : "Libre"}</span>
            )}
          </div>
        );
      })}
    </div>
  );
}
