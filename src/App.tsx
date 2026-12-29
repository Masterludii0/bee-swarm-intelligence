import { useEffect, useState, type ReactNode } from "react";
import {
  Backpack,
  BookOpen,
  Calculator,
  CheckCircle2,
  ClipboardList,
  Cpu,
  Database,
  Dna,
  Flame,
  GitCompare,
  Grid3X3,
  Hexagon,
  Home,
  Menu,
  MessageSquare,
  PackageOpen,
  Sparkles,
  Swords,
  TrendingUp,
  Upload,
  UserRound,
  Wifi,
  X,
} from "lucide-react";
import { useHive, type PageId } from "./state/HiveContext.tsx";
import { ErrorBlock, LoadingBlock } from "./components/ui.tsx";
import { SnapshotImporter } from "./components/SnapshotImporter.tsx";
import { HomePage } from "./pages/HomePage.tsx";
import { ChatPage } from "./pages/ChatPage.tsx";
import { KnowledgePage } from "./pages/KnowledgePage.tsx";
import { BeesPage } from "./pages/BeesPage.tsx";
import { HiveBuilderPage } from "./pages/HiveBuilderPage.tsx";
import { CalculatorPage } from "./pages/CalculatorPage.tsx";
import { OptimizerPage } from "./pages/OptimizerPage.tsx";
import { ComparePage } from "./pages/ComparePage.tsx";
import { ResourcesPage } from "./pages/ResourcesPage.tsx";
import { QuestsPage } from "./pages/QuestsPage.tsx";
import { CombatPage } from "./pages/CombatPage.tsx";
import { BuffsPage } from "./pages/BuffsPage.tsx";
import { EquipmentPage } from "./pages/EquipmentPage.tsx";
import { ProgressionPage } from "./pages/ProgressionPage.tsx";
import { SourcesPage } from "./pages/SourcesPage.tsx";

interface NavItem {
  id: PageId;
  label: string;
  icon: ReactNode;
}

const NAV_GROUPS: { title: string; items: NavItem[] }[] = [
  {
    title: "Découvrir",
    items: [
      { id: "home", label: "Accueil", icon: <Home size={17} /> },
      { id: "chat", label: "Chat IA", icon: <MessageSquare size={17} /> },
    ],
  },
  {
    title: "Base & données",
    items: [
      { id: "knowledge", label: "Knowledge Base", icon: <BookOpen size={17} /> },
      { id: "bees", label: "Abeilles", icon: <Dna size={17} /> },
      { id: "buffs", label: "Buffs & Combos", icon: <Flame size={17} /> },
      { id: "equipment", label: "Équipement", icon: <Backpack size={17} /> },
    ],
  },
  {
    title: "Ruche & calculs",
    items: [
      { id: "hive", label: "Hive Builder", icon: <Grid3X3 size={17} /> },
      { id: "calculator", label: "Stats Calculator", icon: <Calculator size={17} /> },
      { id: "optimizer", label: "Build Optimizer", icon: <Sparkles size={17} /> },
      { id: "compare", label: "Comparateur", icon: <GitCompare size={17} /> },
    ],
  },
  {
    title: "Planification",
    items: [
      { id: "resources", label: "Resource Planner", icon: <PackageOpen size={17} /> },
      { id: "quests", label: "Quest Planner", icon: <ClipboardList size={17} /> },
      { id: "combat", label: "Combat Planner", icon: <Swords size={17} /> },
      { id: "progression", label: "Progression", icon: <TrendingUp size={17} /> },
    ],
  },
  {
    title: "Transparence",
    items: [{ id: "sources", label: "Sources", icon: <Database size={17} /> }],
  },
];

const PAGE_TITLES: Record<PageId, string> = {
  home: "Accueil",
  chat: "Chat IA",
  knowledge: "Knowledge Base",
  bees: "Abeilles",
  hive: "Hive Builder",
  optimizer: "Build Optimizer",
  calculator: "Stats Calculator",
  compare: "Comparateur",
  resources: "Resource Planner",
  quests: "Quest Planner",
  combat: "Combat Planner",
  buffs: "Buffs & Combos",
  equipment: "Équipement",
  progression: "Progression",
  sources: "Sources",
};

function PageContent({ page }: { page: PageId }) {
  switch (page) {
    case "home":
      return <HomePage />;
    case "chat":
      return <ChatPage />;
    case "knowledge":
      return <KnowledgePage />;
    case "bees":
      return <BeesPage />;
    case "hive":
      return <HiveBuilderPage />;
    case "calculator":
      return <CalculatorPage />;
    case "optimizer":
      return <OptimizerPage />;
    case "compare":
      return <ComparePage />;
    case "resources":
      return <ResourcesPage />;
    case "quests":
      return <QuestsPage />;
    case "combat":
      return <CombatPage />;
    case "buffs":
      return <BuffsPage />;
    case "equipment":
      return <EquipmentPage />;
    case "progression":
      return <ProgressionPage />;
    case "sources":
      return <SourcesPage />;
    default:
      return <HomePage />;
  }
}

export default function App() {
  const { status, loadError, reload, overview, page, setPage, toast, slots, player, openSnapshotModal } = useHive();
  const [navOpen, setNavOpen] = useState(false);

  // Referme le menu mobile à chaque changement de page.
  useEffect(() => {
    setNavOpen(false);
  }, [page]);

  useEffect(() => {
    document.title = `${PAGE_TITLES[page]} · Bee Swarm Intelligence`;
  }, [page]);

  return (
    <div className="app-shell">
      <aside className={`sidebar${navOpen ? " sidebar-open" : ""}`} aria-label="Navigation principale">
        <div className="brand">
          <button
            type="button"
            className="brand-home"
            onClick={() => setPage("home")}
            aria-label="Retour à l'accueil"
            title="Accueil"
          >
            <span className="brand-logo" aria-hidden="true">
              <Hexagon size={22} />
            </span>
            <span className="brand-text">
              <span className="brand-name">Bee Swarm Intelligence</span>
              <span className="brand-tag">Agent IA · données sourcées</span>
            </span>
          </button>
          <button type="button" className="icon-btn sidebar-close" onClick={() => setNavOpen(false)} aria-label="Fermer le menu">
            <X size={18} />
          </button>
        </div>

        <nav className="nav">
          {NAV_GROUPS.map((group) => (
            <div key={group.title} className="nav-group">
              <div className="nav-group-title">{group.title}</div>
              {group.items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`nav-item${page === item.id ? " is-active" : ""}`}
                  aria-current={page === item.id ? "page" : undefined}
                  onClick={() => setPage(item.id)}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              ))}
            </div>
          ))}
        </nav>

        <div className="sidebar-footer">
          {overview ? (
            <>
              <div className="sidebar-status">
                {overview.llm.configured ? <Cpu size={14} /> : <Wifi size={14} />}
                <span>
                  {overview.llm.configured ? `LLM : ${overview.llm.model}` : "Mode déterministe local"}
                </span>
              </div>
              <div className="sidebar-meta">
                {overview.counts.knowledge} fiches · {overview.counts.sources} sources · {overview.counts.bees} abeilles
              </div>
              <div className="sidebar-meta">
                Ruche : {slots} emplacements · vérifié le {overview.checkedAt}
              </div>
            </>
          ) : (
            <div className="sidebar-meta">Chargement des données…</div>
          )}
        </div>
      </aside>

      {navOpen && <div className="sidebar-backdrop" onClick={() => setNavOpen(false)} aria-hidden="true" />}

      <div className="main-area">
        <header className="topbar">
          <button type="button" className="icon-btn topbar-menu" onClick={() => setNavOpen(true)} aria-label="Ouvrir le menu">
            <Menu size={20} />
          </button>
          <span className="topbar-title">{PAGE_TITLES[page]}</span>
          <span className="topbar-spacer" />
          {player ? (
            <button
              type="button"
              className="topbar-profile"
              onClick={() => setPage("home")}
              title="Profil joueur importé (snapshot BSS Player Snapshot v1)"
            >
              <span className="topbar-profile-dot" aria-hidden="true" />
              <UserRound size={14} />
              <span className="topbar-profile-name">{player.playerName ?? "Joueur"}</span>
              <span className="topbar-profile-meta">
                {player.stats.beeCount} abeilles · {player.stats.giftedCount} Gifted
              </span>
            </button>
          ) : (
            <span className="topbar-context" title="Configuration partagée entre les pages">
              Ruche : <strong>{slots} emplacements</strong>
            </span>
          )}
          <button type="button" className="btn btn-primary btn-sm topbar-import" onClick={openSnapshotModal}>
            <Upload size={14} /> <span className="topbar-import-label">Importer un snapshot</span>
          </button>
        </header>

        <main className="main-content">
          {status === "loading" && !overview ? (
            <div className="app-state">
              <LoadingBlock label="Chargement de la base Bee Swarm Intelligence…" />
            </div>
          ) : status === "error" ? (
            <div className="app-state">
              <ErrorBlock message={loadError ?? "Impossible de contacter l'API. Vérifiez que le serveur est démarré (npm run dev)."} onRetry={reload} />
            </div>
          ) : (
            <PageContent page={page} />
          )}
        </main>
      </div>

      <SnapshotImporter />

      {toast && (
        <div className="toast" role="status">
          <CheckCircle2 size={16} /> {toast}
        </div>
      )}
    </div>
  );
}
