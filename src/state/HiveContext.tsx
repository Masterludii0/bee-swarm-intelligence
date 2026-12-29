import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type {
  Bee,
  Equipment,
  Field,
  HiveCell,
  HiveSlotPrice,
  Loadout,
  LoadoutSlot,
  MutationType,
  Petal,
  SystemStatEntry,
} from "@shared/types.ts";
import type { HivePreset } from "@shared/presets.ts";
import { presetToCells, REFERENCE_FIELDS } from "@shared/presets.ts";
import { resizeHiveCells } from "@shared/combos.ts";
import { DEFAULT_LOADOUT, LOADOUT_SLOTS, type LoadoutSlotSpec } from "@shared/stats.ts";
import {
  apiGet,
  errorMessage,
  parseSnapshot,
  type BeesResponse,
  type EquipmentResponse,
  type FieldsResponse,
  type NectarInfo,
  type OverviewResponse,
  type SnapshotParseResponse,
} from "../lib/api.ts";
import { clampNumber } from "../lib/format.ts";

export const PAGE_IDS = [
  "home",
  "chat",
  "knowledge",
  "bees",
  "hive",
  "optimizer",
  "calculator",
  "compare",
  "resources",
  "quests",
  "combat",
  "buffs",
  "equipment",
  "progression",
  "sources",
] as const;

export type PageId = (typeof PAGE_IDS)[number];

export interface Snapshot {
  id: string;
  name: string;
  createdAt: string;
  slots: number;
  cells: HiveCell[];
  loadout: Loadout;
  fieldId: string | null;
  fieldBoostStacks: number;
}

/** Profil joueur importé depuis un snapshot BSS Player Snapshot v1 (script Lua). */
export interface PlayerProfile {
  playerName: string | null;
  generatedAt: string | null;
  importedAt: string;
  slots: number;
  declaredBees: number | null;
  fieldId: string | null;
  fieldName: string | null;
  currencies: Record<string, number>;
  systemStats: SystemStatEntry[];
  beequips: SnapshotParseResponse["beequips"];
  mutationFamilies: SnapshotParseResponse["mutationFamilies"];
  warnings: string[];
  notes: string[];
  summary: string;
  rawBlock: string;
  stats: SnapshotParseResponse["stats"];
  /** Amulettes saisies manuellement par le joueur (nom exact + stats affichées en jeu). */
  amuletsText: string;
}

interface PersistedState {
  slots: number;
  cells: HiveCell[];
  loadout: Loadout;
  fieldId: string | null;
  fieldBoostStacks: number;
  defaultLevel: number;
  defaultGifted: boolean;
  snapshots: Snapshot[];
  player?: PlayerProfile | null;
}

const STORAGE_KEY = "bsi:hive:v1";
const MIN_SLOTS = 25;
const MAX_SLOTS = 50;

function emptyState(): PersistedState {
  return {
    slots: 25,
    cells: resizeHiveCells([], 25),
    loadout: { ...DEFAULT_LOADOUT },
    fieldId: null,
    fieldBoostStacks: 0,
    defaultLevel: 10,
    defaultGifted: true,
    snapshots: [],
    player: null,
  };
}

function sanitizeCells(raw: unknown): HiveCell[] | null {
  if (!Array.isArray(raw)) return null;
  const out: HiveCell[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") return null;
    const c = item as Partial<HiveCell>;
    if (typeof c.c !== "number" || typeof c.r !== "number") return null;
    out.push({
      c: c.c,
      r: c.r,
      beeId: typeof c.beeId === "string" ? c.beeId : null,
      gifted: !!c.gifted,
      level: typeof c.level === "number" ? c.level : 1,
      mutation:
        c.mutation && typeof c.mutation.id === "string" && typeof c.mutation.value === "number"
          ? { id: c.mutation.id, value: c.mutation.value }
          : null,
    });
  }
  return out;
}

function loadPersisted(): { state: PersistedState; restored: boolean } {
  try {
    const raw = typeof window !== "undefined" ? window.localStorage.getItem(STORAGE_KEY) : null;
    if (!raw) return { state: emptyState(), restored: false };
    const p = JSON.parse(raw) as Partial<PersistedState>;
    const cells = sanitizeCells(p.cells);
    if (!cells) return { state: emptyState(), restored: false };
    const slots = clampNumber(Number(p.slots) || cells.length || 25, MIN_SLOTS, MAX_SLOTS);
    const state: PersistedState = {
      slots,
      cells: resizeHiveCells(cells, slots),
      loadout: p.loadout && typeof p.loadout === "object" ? (p.loadout as Loadout) : { ...DEFAULT_LOADOUT },
      fieldId: typeof p.fieldId === "string" ? p.fieldId : null,
      fieldBoostStacks: clampNumber(Number(p.fieldBoostStacks) || 0, 0, 10),
      defaultLevel: clampNumber(Number(p.defaultLevel) || 10, 1, 25),
      defaultGifted: p.defaultGifted !== false,
      snapshots: Array.isArray(p.snapshots) ? (p.snapshots as Snapshot[]) : [],
      player: p.player && typeof p.player === "object" ? (p.player as PlayerProfile) : null,
    };
    return { state, restored: true };
  } catch {
    return { state: emptyState(), restored: false };
  }
}

function readPageFromHash(): PageId {
  if (typeof window === "undefined") return "home";
  const h = window.location.hash.replace(/^#\/?/, "").split("?")[0];
  return (PAGE_IDS as readonly string[]).includes(h) ? (h as PageId) : "home";
}

export interface HiveContextValue {
  // Chargement
  status: "loading" | "ready" | "error";
  loadError: string | null;
  reload: () => void;
  // Données de référence
  overview: OverviewResponse | null;
  bees: Bee[];
  beeById: Map<string, Bee>;
  mutations: MutationType[];
  fields: Field[];
  fieldById: Map<string, Field>;
  petals: Petal[];
  equipment: Equipment[];
  equipmentById: Map<string, Equipment>;
  hiveSlots: HiveSlotPrice[];
  loadoutSlots: LoadoutSlotSpec[];
  presets: HivePreset[];
  referenceFields: Record<string, string>;
  nectars: NectarInfo[];
  // État partagé de la ruche
  slots: number;
  cells: HiveCell[];
  loadout: Loadout;
  fieldId: string | null;
  fieldBoostStacks: number;
  defaultLevel: number;
  defaultGifted: boolean;
  snapshots: Snapshot[];
  // Actions ruche
  setSlots: (n: number) => void;
  setCellBee: (c: number, r: number, beeId: string | null) => void;
  placeBee: (beeId: string) => boolean;
  patchCell: (c: number, r: number, patch: Partial<HiveCell>) => void;
  swapCells: (a: { c: number; r: number }, b: { c: number; r: number }) => void;
  clearHive: () => void;
  applyBeeIds: (ids: string[], opts?: { level?: number; gifted?: boolean }) => void;
  applyPreset: (preset: HivePreset) => void;
  // Actions stuff / champ
  setLoadoutSlot: (slot: LoadoutSlot, id: string | null) => void;
  setFullLoadout: (loadout: Loadout) => void;
  setFieldId: (id: string | null) => void;
  setFieldBoostStacks: (n: number) => void;
  setDefaultLevel: (n: number) => void;
  setDefaultGifted: (b: boolean) => void;
  applyDefaultsToAll: (level: number, gifted: boolean) => void;
  // Snapshots (comparateur)
  saveSnapshot: (name: string) => void;
  deleteSnapshot: (id: string) => void;
  // Profil joueur (snapshot BSS Player Snapshot v1)
  player: PlayerProfile | null;
  importSnapshot: (text: string, amuletsText?: string) => Promise<SnapshotParseResponse | null>;
  updateAmulets: (amuletsText: string) => void;
  clearPlayer: () => void;
  snapshotModalOpen: boolean;
  openSnapshotModal: () => void;
  closeSnapshotModal: () => void;
  snapshotParsing: boolean;
  snapshotError: string | null;
  clearSnapshotError: () => void;
  // Navigation
  page: PageId;
  setPage: (p: PageId) => void;
  knowledgeFocusId: string | null;
  openKnowledge: (id: string) => void;
  // Notifications
  toast: string | null;
  notify: (message: string) => void;
}

const HiveContext = createContext<HiveContextValue | null>(null);

export function HiveProvider({ children }: { children: ReactNode }) {
  const initialRef = useRef<{ state: PersistedState; restored: boolean } | null>(null);
  if (initialRef.current === null) initialRef.current = loadPersisted();
  const initial = initialRef.current.state;

  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [bees, setBees] = useState<Bee[]>([]);
  const [mutations, setMutations] = useState<MutationType[]>([]);
  const [fields, setFields] = useState<Field[]>([]);
  const [petals, setPetals] = useState<Petal[]>([]);
  const [equipment, setEquipment] = useState<Equipment[]>([]);
  const [hiveSlots, setHiveSlots] = useState<HiveSlotPrice[]>([]);

  const [slots, setSlotsState] = useState(initial.slots);
  const [cells, setCells] = useState<HiveCell[]>(initial.cells);
  const [loadout, setLoadout] = useState<Loadout>(initial.loadout);
  const [fieldId, setFieldId] = useState<string | null>(initial.fieldId);
  const [fieldBoostStacks, setFieldBoostStacks] = useState(initial.fieldBoostStacks);
  const [defaultLevel, setDefaultLevel] = useState(initial.defaultLevel);
  const [defaultGifted, setDefaultGifted] = useState(initial.defaultGifted);
  const [snapshots, setSnapshots] = useState<Snapshot[]>(initial.snapshots);
  const [player, setPlayer] = useState<PlayerProfile | null>(initial.player ?? null);
  const [snapshotModalOpen, setSnapshotModalOpen] = useState(false);
  const [snapshotParsing, setSnapshotParsing] = useState(false);
  const [snapshotError, setSnapshotError] = useState<string | null>(null);

  const [page, setPageState] = useState<PageId>(readPageFromHash);
  const [knowledgeFocusId, setKnowledgeFocusId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<number | null>(null);

  // --- Chargement des données de référence ---------------------------------
  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    setStatus("loading");
    setLoadError(null);
    Promise.all([
      apiGet<OverviewResponse>("/api/overview", controller.signal),
      apiGet<BeesResponse>("/api/bees", controller.signal),
      apiGet<FieldsResponse>("/api/fields", controller.signal),
      apiGet<EquipmentResponse>("/api/equipment", controller.signal),
    ])
      .then(([ov, b, f, eq]) => {
        if (cancelled) return;
        setOverview(ov);
        setBees(b.bees);
        setMutations(b.mutations);
        setFields(f.fields);
        setPetals(f.petals);
        setEquipment(eq.equipment);
        setHiveSlots(eq.hiveSlots);
        setStatus("ready");
      })
      .catch((err: unknown) => {
        if (cancelled || (err as { name?: string })?.name === "AbortError") return;
        setLoadError(errorMessage(err));
        setStatus("error");
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [reloadKey]);

  // --- Persistance locale ----------------------------------------------------
  useEffect(() => {
    const payload: PersistedState = {
      slots,
      cells,
      loadout,
      fieldId,
      fieldBoostStacks,
      defaultLevel,
      defaultGifted,
      snapshots,
      player,
    };
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      /* stockage indisponible : on continue sans persistance */
    }
  }, [slots, cells, loadout, fieldId, fieldBoostStacks, defaultLevel, defaultGifted, snapshots, player]);

  // --- Navigation par hash ---------------------------------------------------
  useEffect(() => {
    const onHash = () => setPageState(readPageFromHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const setPage = useCallback((p: PageId) => {
    setPageState(p);
    if (window.location.hash !== `#/${p}`) {
      window.location.hash = `#/${p}`;
    }
  }, []);

  const openKnowledge = useCallback(
    (id: string) => {
      setKnowledgeFocusId(id);
      setPage("knowledge");
    },
    [setPage],
  );

  const notify = useCallback((message: string) => {
    setToast(message);
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2800);
  }, []);

  useEffect(
    () => () => {
      if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    },
    [],
  );

  // --- Actions ruche -----------------------------------------------------------
  const setSlots = useCallback((n: number) => {
    const target = clampNumber(Math.round(n), MIN_SLOTS, MAX_SLOTS);
    setSlotsState(target);
    setCells((prev) => resizeHiveCells(prev, target));
  }, []);

  const patchCell = useCallback((c: number, r: number, patch: Partial<HiveCell>) => {
    setCells((prev) =>
      prev.map((cell) => {
        if (cell.c !== c || cell.r !== r) return cell;
        const next: HiveCell = { ...cell, ...patch };
        if (next.beeId === null) {
          next.gifted = false;
          next.mutation = null;
        }
        return next;
      }),
    );
  }, []);

  const setCellBee = useCallback(
    (c: number, r: number, beeId: string | null) => {
      if (beeId === null) {
        patchCell(c, r, { beeId: null });
        return;
      }
      setCells((prev) =>
        prev.map((cell) => {
          if (cell.c !== c || cell.r !== r) return cell;
          const hadBee = !!cell.beeId;
          return {
            ...cell,
            beeId,
            gifted: hadBee ? !!cell.gifted : defaultGifted,
            level: hadBee ? cell.level ?? defaultLevel : defaultLevel,
            mutation: hadBee ? cell.mutation ?? null : null,
          };
        }),
      );
    },
    [patchCell, defaultGifted, defaultLevel],
  );

  const placeBee = useCallback(
    (beeId: string): boolean => {
      const emptyIndex = cells.findIndex((c) => !c.beeId);
      if (emptyIndex < 0) return false;
      setCells((prev) =>
        prev.map((cell, idx) =>
          idx === emptyIndex
            ? { ...cell, beeId, gifted: defaultGifted, level: defaultLevel, mutation: null }
            : cell,
        ),
      );
      return true;
    },
    [cells, defaultGifted, defaultLevel],
  );

  const swapCells = useCallback((a: { c: number; r: number }, b: { c: number; r: number }) => {
    if (a.c === b.c && a.r === b.r) return;
    setCells((prev) => {
      const ia = prev.findIndex((x) => x.c === a.c && x.r === a.r);
      const ib = prev.findIndex((x) => x.c === b.c && x.r === b.r);
      if (ia < 0 || ib < 0) return prev;
      const ca = prev[ia];
      const cb = prev[ib];
      const next = [...prev];
      next[ia] = { ...ca, beeId: cb.beeId, gifted: cb.gifted, level: cb.level, mutation: cb.mutation };
      next[ib] = { ...cb, beeId: ca.beeId, gifted: ca.gifted, level: ca.level, mutation: ca.mutation };
      return next;
    });
  }, []);

  const clearHive = useCallback(() => {
    setCells((prev) => prev.map((c) => ({ ...c, beeId: null, gifted: false, mutation: null })));
    setPlayer(null);
  }, []);

  const applyBeeIds = useCallback(
    (ids: string[], opts: { level?: number; gifted?: boolean } = {}) => {
      const count = Math.min(MAX_SLOTS, Math.max(MIN_SLOTS, ids.length, slots));
      const template = resizeHiveCells([], count);
      const level = clampNumber(opts.level ?? defaultLevel, 1, 25);
      const gifted = opts.gifted ?? defaultGifted;
      const next = template.map((cell, idx) => {
        const id = ids[idx];
        return id
          ? { ...cell, beeId: id, gifted, level, mutation: null }
          : { ...cell, beeId: null, gifted: false, level, mutation: null };
      });
      setSlotsState(count);
      setCells(next);
      setPlayer(null);
    },
    [slots, defaultLevel, defaultGifted],
  );

  const applyPreset = useCallback(
    (preset: HivePreset) => {
      const nextCells = presetToCells(preset);
      setSlotsState(preset.slots);
      setCells(nextCells);
      setPlayer(null);
      setLoadout({ ...preset.loadout });
      setFieldId(REFERENCE_FIELDS[preset.color] ?? null);
      setFieldBoostStacks(0);
      setDefaultLevel(preset.level);
      setDefaultGifted(preset.gifted);
    },
    [],
  );

  // --- Actions stuff / champ ---------------------------------------------------
  const setLoadoutSlot = useCallback((slot: LoadoutSlot, id: string | null) => {
    setLoadout((prev) => ({ ...prev, [slot]: id }));
  }, []);

  const setFullLoadout = useCallback((next: Loadout) => setLoadout({ ...next }), []);

  const applyDefaultsToAll = useCallback((level: number, gifted: boolean) => {
    const lvl = clampNumber(Math.round(level), 1, 25);
    setDefaultLevel(lvl);
    setDefaultGifted(gifted);
    setCells((prev) => prev.map((c) => (c.beeId ? { ...c, level: lvl, gifted } : c)));
  }, []);

  // --- Snapshots -----------------------------------------------------------------
  const saveSnapshot = useCallback(
    (name: string) => {
      const trimmed = name.trim() || `Configuration ${new Date().toLocaleString("fr-FR")}`;
      const snap: Snapshot = {
        id: typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`,
        name: trimmed,
        createdAt: new Date().toISOString(),
        slots,
        cells: cells.map((c) => ({ ...c, mutation: c.mutation ? { ...c.mutation } : null })),
        loadout: { ...loadout },
        fieldId,
        fieldBoostStacks,
      };
      setSnapshots((prev) => [snap, ...prev].slice(0, 12));
    },
    [slots, cells, loadout, fieldId, fieldBoostStacks],
  );

  const deleteSnapshot = useCallback((id: string) => {
    setSnapshots((prev) => prev.filter((s) => s.id !== id));
  }, []);

  // --- Profil joueur (snapshot BSS Player Snapshot v1) ---------------------------
  const openSnapshotModal = useCallback(() => {
    setSnapshotError(null);
    setSnapshotModalOpen(true);
  }, []);
  const closeSnapshotModal = useCallback(() => setSnapshotModalOpen(false), []);
  const clearSnapshotError = useCallback(() => setSnapshotError(null), []);

  const clearPlayer = useCallback(() => {
    setPlayer(null);
  }, []);

  const importSnapshot = useCallback(
    async (text: string, amuletsText = ""): Promise<SnapshotParseResponse | null> => {
      setSnapshotParsing(true);
      setSnapshotError(null);
      try {
        const res = await parseSnapshot(text);
        const slotsTarget = clampNumber(res.slots || res.cells.length || 25, MIN_SLOTS, MAX_SLOTS);
        const template = resizeHiveCells([], slotsTarget);
        const byPos = new Map(res.cells.map((c) => [`${c.c},${c.r}`, c]));
        setSlotsState(slotsTarget);
        setCells(
          template.map((cell) => {
            const found = byPos.get(`${cell.c},${cell.r}`);
            return found
              ? { ...cell, beeId: found.beeId, gifted: !!found.gifted, level: found.level ?? 10, mutation: found.mutation ?? null }
              : cell;
          }),
        );
        if (Object.keys(res.loadout ?? {}).length > 0) setLoadout({ ...res.loadout });
        setFieldId(res.fieldId ?? null);
        setFieldBoostStacks(0);
        const levels = res.cells.map((c) => c.level ?? 10);
        if (levels.length > 0) {
          setDefaultLevel(clampNumber(Math.round(levels.reduce((a, b) => a + b, 0) / levels.length), 1, 25));
          setDefaultGifted(res.stats.giftedCount >= res.stats.beeCount / 2);
        }
        const profile: PlayerProfile = {
          playerName: res.playerName,
          generatedAt: res.generatedAt,
          importedAt: new Date().toISOString(),
          slots: slotsTarget,
          declaredBees: res.declaredBees,
          fieldId: res.fieldId,
          fieldName: res.fieldName,
          currencies: res.currencies,
          systemStats: res.systemStats,
          beequips: res.beequips,
          mutationFamilies: res.mutationFamilies,
          warnings: res.warnings,
          notes: res.notes,
          summary: res.summary,
          rawBlock: res.rawBlock,
          stats: res.stats,
          amuletsText: amuletsText.trim(),
        };
        setPlayer(profile);
        notify(
          `Profil de ${res.playerName ?? "joueur"} importé : ${res.stats.beeCount} abeille(s), ${res.stats.giftedCount} Gifted.`,
        );
        return res;
      } catch (err) {
        setSnapshotError(errorMessage(err));
        return null;
      } finally {
        setSnapshotParsing(false);
      }
    },
    [notify],
  );

  const updateAmulets = useCallback(
    (amuletsText: string) => {
      setPlayer((prev) => (prev ? { ...prev, amuletsText: amuletsText.trim() } : prev));
      notify(amuletsText.trim() ? "Amulettes enregistrées dans ton profil." : "Amulettes retirées de ton profil.");
    },
    [notify],
  );

  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  // --- Valeurs dérivées ----------------------------------------------------------
  const beeById = useMemo(() => new Map(bees.map((b) => [b.id, b])), [bees]);
  const fieldById = useMemo(() => new Map(fields.map((f) => [f.id, f])), [fields]);
  const equipmentById = useMemo(() => new Map(equipment.map((e) => [e.id, e])), [equipment]);

  const value = useMemo<HiveContextValue>(
    () => ({
      status,
      loadError,
      reload,
      overview,
      bees,
      beeById,
      mutations,
      fields,
      fieldById,
      petals,
      equipment,
      equipmentById,
      hiveSlots,
      loadoutSlots: overview?.loadoutSlots ?? LOADOUT_SLOTS,
      presets: overview?.presets ?? [],
      referenceFields: overview?.referenceFields ?? REFERENCE_FIELDS,
      nectars: overview?.nectars ?? [],
      slots,
      cells,
      loadout,
      fieldId,
      fieldBoostStacks,
      defaultLevel,
      defaultGifted,
      snapshots,
      setSlots,
      setCellBee,
      placeBee,
      patchCell,
      swapCells,
      clearHive,
      applyBeeIds,
      applyPreset,
      setLoadoutSlot,
      setFullLoadout,
      setFieldId,
      setFieldBoostStacks,
      setDefaultLevel,
      setDefaultGifted,
      applyDefaultsToAll,
      saveSnapshot,
      deleteSnapshot,
      player,
      importSnapshot,
      updateAmulets,
      clearPlayer,
      snapshotModalOpen,
      openSnapshotModal,
      closeSnapshotModal,
      snapshotParsing,
      snapshotError,
      clearSnapshotError,
      page,
      setPage,
      knowledgeFocusId,
      openKnowledge,
      toast,
      notify,
    }),
    [
      status,
      loadError,
      reload,
      overview,
      bees,
      beeById,
      mutations,
      fields,
      fieldById,
      petals,
      equipment,
      equipmentById,
      hiveSlots,
      slots,
      cells,
      loadout,
      fieldId,
      fieldBoostStacks,
      defaultLevel,
      defaultGifted,
      snapshots,
      setSlots,
      setCellBee,
      placeBee,
      patchCell,
      swapCells,
      clearHive,
      applyBeeIds,
      applyPreset,
      setLoadoutSlot,
      setFullLoadout,
      applyDefaultsToAll,
      saveSnapshot,
      deleteSnapshot,
      player,
      importSnapshot,
      updateAmulets,
      clearPlayer,
      snapshotModalOpen,
      openSnapshotModal,
      closeSnapshotModal,
      snapshotParsing,
      snapshotError,
      clearSnapshotError,
      page,
      setPage,
      knowledgeFocusId,
      openKnowledge,
      toast,
      notify,
    ],
  );

  return <HiveContext.Provider value={value}>{children}</HiveContext.Provider>;
}

export function useHive(): HiveContextValue {
  const ctx = useContext(HiveContext);
  if (!ctx) throw new Error("useHive doit être utilisé dans <HiveProvider>.");
  return ctx;
}
