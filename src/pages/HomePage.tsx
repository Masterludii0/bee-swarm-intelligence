import type { ReactNode } from "react";
import {
  ArrowRight,
  BookOpen,
  Bot,
  Calculator,
  CheckCircle2,
  Database,
  Flame,
  Grid3X3,
  Hexagon,
  MessageSquare,
  PackageOpen,
  ShieldCheck,
  Sparkles,
  Swords,
  TrendingUp,
  Upload,
  UserRound,
} from "lucide-react";
import { useHive, type PageId } from "../state/HiveContext.tsx";
import { Badge } from "../components/ui.tsx";
import { fmtNum } from "../lib/format.ts";

const FEATURES: { page: PageId; icon: ReactNode; title: string; text: string; tag?: string }[] = [
  {
    page: "chat",
    icon: <MessageSquare size={18} />,
    title: "Chat IA",
    text: "Pose tes questions en français ou en anglais : l'agent cherche dans la base, utilise les outils de calcul et cite ses sources.",
    tag: "Personnalisé",
  },
  {
    page: "hive",
    icon: <Grid3X3 size={18} />,
    title: "Hive Builder",
    text: "Grille 5×10 complète : abeilles, niveaux, Gifted, mutations, Hive Combos, stuff et champ. Importe ton snapshot en un clic.",
  },
  {
    page: "calculator",
    icon: <Calculator size={18} />,
    title: "Stats Calculator",
    text: "Capacité, pollen, conversion, critiques, défense, utilitaires : formules documentées et hypothèses explicitées.",
  },
  {
    page: "optimizer",
    icon: <Sparkles size={18} />,
    title: "Build Optimizer",
    text: "Recherche locale multi-départ (glouton + échanges 2-opt + amorces combos) pour explorer des compositions cibles.",
  },
  {
    page: "combat",
    icon: <Swords size={18} />,
    title: "Combat Planner",
    text: "Dégâts par vague contre les mobs et boss : précision, critiques, Super-Crits et temps de kill estimés.",
  },
  {
    page: "buffs",
    icon: <Flame size={18} />,
    title: "Buffs & Combos",
    text: "Les 204 Hive Combos (statut expérimental), buffs, nectar et effets croisés — avec leurs conditions exactes.",
  },
  {
    page: "knowledge",
    icon: <BookOpen size={18} />,
    title: "Base de connaissances",
    text: "146 fiches vérifiées et sourcées : mécaniques, formules, abeilles, équipements, mutations, champs et méta.",
  },
  {
    page: "progression",
    icon: <TrendingUp size={18} />,
    title: "Progression & outils",
    text: "Plans de leveling, coûts de craft, quêtes, prix des emplacements et feuille de route d'optimisation.",
  },
];

const STEPS = [
  {
    title: "Lance le script Lua en jeu",
    text: "Copie le script fourni (scripts/roblox/collect_player_stats.lua) dans ton exécuteur client. Ouvre le menu Système pour capturer tes stats réelles.",
    icon: <Hexagon size={18} />,
  },
  {
    title: "Colle ton snapshot ici",
    text: "Ruche complète avec positions, niveaux, Gifted, mutations, stuff équipé, champ courant, stats de la System Page : tout est importé dans ton profil local.",
    icon: <Upload size={18} />,
  },
  {
    title: "Explore, calcule, planifie",
    text: "Tous les outils utilisent ta vraie ruche. Le chat compare calcul et stats en jeu, explique les écarts et te propose tes prochaines étapes.",
    icon: <Sparkles size={18} />,
  },
];

export function HomePage() {
  const { overview, player, openSnapshotModal, setPage, slots } = useHive();
  const counts = overview?.counts;

  const strip = counts
    ? [
        { value: counts.knowledge, label: "fiches sourcées" },
        { value: counts.sources, label: "sources" },
        { value: counts.bees, label: "abeilles" },
        { value: counts.combos, label: "Hive Combos" },
        { value: counts.equipment, label: "équipements" },
        { value: counts.quests, label: "quêtes" },
      ]
    : [];

  return (
    <div className="page home-page">
      <section className="home-hero">
        <div className="home-hero-glow" aria-hidden="true" />
        <div className="home-hero-copy">
          <div className="home-eyebrow">
            <Badge tone="gold">Agent IA</Badge>
            <span>Bee Swarm Intelligence · Bee Swarm Simulator</span>
          </div>
          <h1>
            Ta ruche, tes vraies stats,
            <br />
            ton <span className="grad-text">prochain palier</span>.
          </h1>
          <p className="home-hero-lead">
            Importe ton snapshot joueur, laisse l'IA analyser ta composition réelle et utilise des outils
            déterministes pour savoir quoi garder, quoi remplacer et quoi viser ensuite — sans invention,
            chaque chiffre est sourcé ou calculé.
          </p>
          <div className="home-hero-actions">
            <button type="button" className="btn btn-primary btn-lg" onClick={openSnapshotModal}>
              <Upload size={16} /> Importer mon snapshot
            </button>
            <button type="button" className="btn btn-secondary btn-lg" onClick={() => setPage("chat")}>
              <MessageSquare size={16} /> Ouvrir le Chat IA
            </button>
          </div>
          <div className="home-hero-trust">
            <span>
              <CheckCircle2 size={13} /> Calculs déterministes
            </span>
            <span>
              <CheckCircle2 size={13} /> Sources citées
            </span>
            <span>
              <CheckCircle2 size={13} /> Gratuit, sans compte
            </span>
          </div>
        </div>

        <div className="home-hero-art">
          {player ? (
            <div className="hero-profile-card">
              <div className="hero-profile-head">
                <span className="hero-profile-avatar">
                  <UserRound size={20} />
                </span>
                <div>
                  <div className="hero-profile-name">{player.playerName ?? "Joueur"}</div>
                  <div className="muted small">Snapshot importé · profil local</div>
                </div>
                <Badge tone="good">Actif</Badge>
              </div>
              <div className="hero-profile-grid">
                <div>
                  <span className="hero-profile-k">Abeilles</span>
                  <strong>{player.stats.beeCount}</strong>
                </div>
                <div>
                  <span className="hero-profile-k">Gifted</span>
                  <strong>{player.stats.giftedCount}</strong>
                </div>
                <div>
                  <span className="hero-profile-k">Stats en jeu</span>
                  <strong>{player.systemStats.length}</strong>
                </div>
                <div>
                  <span className="hero-profile-k">Champ</span>
                  <strong>{player.fieldName ?? "—"}</strong>
                </div>
              </div>
              <div className="hero-profile-actions">
                <button type="button" className="btn btn-primary btn-sm" onClick={() => setPage("chat")}>
                  <Bot size={14} /> Analyser ma ruche
                </button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPage("calculator")}>
                  <Calculator size={14} /> Voir mes stats
                </button>
              </div>
            </div>
          ) : (
            <div className="hero-profile-card hero-profile-empty">
              <div className="hero-profile-head">
                <span className="hero-profile-avatar">
                  <UserRound size={20} />
                </span>
                <div>
                  <div className="hero-profile-name">Ton profil joueur</div>
                  <div className="muted small">Aucun snapshot importé pour l'instant</div>
                </div>
              </div>
              <div className="hero-profile-features">
                <div>
                  <Grid3X3 size={15} /> Ruche 50 abeilles + positions exactes
                </div>
                <div>
                  <PackageOpen size={15} /> Stuff équipé et beequips
                </div>
                <div>
                  <Database size={15} /> Stats réelles de la System Page
                </div>
              </div>
              <div className="hero-profile-actions">
                <button type="button" className="btn btn-primary btn-sm" onClick={openSnapshotModal}>
                  <Upload size={14} /> Importer un snapshot <ArrowRight size={13} />
                </button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPage("hive")}>
                  Ou explorer le Hive Builder
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      {strip.length > 0 && (
        <section className="home-strip" aria-label="Contenu de la base">
          {strip.map((s) => (
            <div key={s.label} className="home-strip-item">
              <span className="home-strip-value">{fmtNum(s.value)}</span>
              <span className="home-strip-label">{s.label}</span>
            </div>
          ))}
        </section>
      )}

      <section className="home-section">
        <div className="home-section-head">
          <h2>Une boîte à outils complète pour ta ruche</h2>
          <p>Chaque outil lit la même configuration : ruche, stuff, champ et — si un snapshot est importé — tes statistiques réelles en jeu.</p>
        </div>
        <div className="home-features">
          {FEATURES.map((f) => (
            <button key={f.page} type="button" className="home-feature" onClick={() => setPage(f.page)}>
              <span className="home-feature-icon">{f.icon}</span>
              <span className="home-feature-body">
                <span className="home-feature-title">
                  {f.title}
                  {f.tag && <Badge tone="gold">{f.tag}</Badge>}
                </span>
                <span className="home-feature-text">{f.text}</span>
                <span className="home-feature-cta">
                  Ouvrir <ArrowRight size={13} />
                </span>
              </span>
            </button>
          ))}
        </div>
      </section>

      <section className="home-section">
        <div className="home-section-head">
          <h2>Comment ça marche</h2>
          <p>Ton profil reste dans ton navigateur (localStorage) : aucune donnée de jeu n'est envoyée à un serveur tiers.</p>
        </div>
        <div className="home-steps">
          {STEPS.map((s, i) => (
            <div key={s.title} className="home-step">
              <span className="home-step-num">{i + 1}</span>
              <span className="home-step-icon">{s.icon}</span>
              <h3>{s.title}</h3>
              <p>{s.text}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="home-disclaimer">
        <ShieldCheck size={18} />
        <div>
          <strong>Transparence avant tout.</strong> Bee Swarm Intelligence distingue les faits vérifiés (statut
          confirmé, daté et sourcé), les données dataminées et les éléments expérimentaux (Hive Combos BSSMeta
          non testés en jeu). Les estimations de l'optimiseur sont heuristiques et les hypothèses de calcul sont
          explicitées dans chaque réponse. {slots < 50 ? "Ta configuration actuelle est enregistrée localement." : ""}
        </div>
      </section>

      <footer className="home-footer">
        <span>Bee Swarm Intelligence · projet communautaire non affilié à Onett / Roblox</span>
        <button type="button" className="link-btn" onClick={() => setPage("sources")}>
          Voir les sources
        </button>
      </footer>
    </div>
  );
}
