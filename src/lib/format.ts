const numberFormatter0 = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });
const numberFormatter2 = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 });
const numberFormatter3 = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 3 });

export function fmtNum(value: number | null | undefined, digits = 0): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  if (digits === 0) return numberFormatter0.format(value);
  if (digits <= 2) return numberFormatter2.format(value);
  return numberFormatter3.format(value);
}

const SUFFIXES = ["", "K", "M", "B", "T", "Qa", "Qi", "Sx", "Sp", "Oc", "No", "Dc"];

/** Format compact façon jeu : 2 500 000 → « 2,5 M ». */
export function fmtCompact(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  const sign = value < 0 ? "-" : "";
  let abs = Math.abs(value);
  if (abs < 1000) return `${sign}${fmtNum(abs, abs < 10 ? 2 : abs < 100 ? 1 : 0)}`;
  let idx = 0;
  while (abs >= 1000 && idx < SUFFIXES.length - 1) {
    abs /= 1000;
    idx++;
  }
  const decimals = abs >= 100 ? 0 : abs >= 10 ? 1 : 2;
  return `${sign}${fmtNum(abs, decimals)} ${SUFFIXES[idx]}`;
}

export function fmtPct(value: number | null | undefined, digits = 1, withSign = false): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  const sign = withSign && value > 0 ? "+" : "";
  return `${sign}${fmtNum(value, digits)} %`;
}

export function fmtFactor(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return `×${fmtNum(value, value >= 100 ? 0 : 3)}`;
}

export function fmtDate(value: string | null | undefined): string {
  if (!value) return "—";
  const d = new Date(value.length <= 10 ? `${value}T00:00:00` : value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString("fr-FR", { day: "2-digit", month: "short", year: "numeric" });
}

export function shortBeeName(name: string): string {
  return name.replace(/\s+Bee$/i, "");
}

export type Tone = "neutral" | "good" | "warn" | "bad" | "info" | "gold";

export function statusTone(status: string): Tone {
  switch (status) {
    case "confirmé":
      return "good";
    case "expérimental":
      return "warn";
    case "dataminé":
      return "info";
    case "théorique":
      return "neutral";
    case "obsolète":
      return "bad";
    default:
      return "neutral";
  }
}

export function colorTone(color: string): string {
  const c = color.toLowerCase();
  if (c.includes("blue") || c.includes("bleu")) return "blue";
  if (c.includes("red") || c.includes("rouge")) return "red";
  return "colorless";
}

export function rarityClass(rarity: string): string {
  return `rarity-${rarity.toLowerCase()}`;
}

/** Interpolation linéaire de la borne haute d'une mutation au niveau donné (1..25). */
export function mutationHighAt(mutation: { min: number; maxByLevel: number[] }, level: number): number {
  const arr = mutation.maxByLevel;
  if (!arr.length) return mutation.min;
  const lvl = Math.min(25, Math.max(1, Math.round(level)));
  const pos = Math.min(arr.length - 1, Math.max(0, lvl - 1));
  return arr[pos];
}

export function clampNumber(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function titleCase(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}
