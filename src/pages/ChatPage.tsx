import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import {
  BookOpen,
  Bot,
  CheckCircle2,
  ExternalLink,
  Languages,
  MessageSquare,
  RefreshCw,
  Send,
  Sparkles,
  User,
  Wand2,
  Wrench,
  AlertTriangle,
  FileUp,
  Gauge,
  Gem,
  Puzzle,
  Target,
  UserRound,
} from "lucide-react";
import type { ChatMessage, ChatResponse, ChatSource } from "@shared/types.ts";
import { apiPost, cellsToEntries, errorMessage, type ChatContextPayload } from "../lib/api.ts";
import { fmtNum } from "../lib/format.ts";
import { Markdown } from "../lib/markdown.tsx";
import { useHive } from "../state/HiveContext.tsx";
import { Badge, Card, PageHeader } from "../components/ui.tsx";

interface UiMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  response?: ChatResponse;
  isError?: boolean;
}

const CHAT_STORAGE_KEY = "bsi:chat:v1";
const MAX_HISTORY_TOKENS = 10;

function newId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function loadMessages(): UiMessage[] {
  try {
    const raw = window.sessionStorage.getItem(CHAT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as UiMessage[];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string");
  } catch {
    return [];
  }
}

const EXAMPLE_PROMPTS: { label: string; prompt: string }[] = [
  { label: "Mécanique — Field Boost", prompt: "Comment fonctionne le Field Boost ?" },
  { label: "Calcul de ruche", prompt: "Calcule ma ruche dans le Pine Tree Forest avec 2 stacks de field boost" },
  { label: "Optimisation Blue", prompt: "Optimise ma ruche Blue pour le miel en 25 emplacements niveau 15" },
  { label: "Coût d'un équipement", prompt: "Combien coûte le Dark Scythe ?" },
  { label: "Comparaison Blue / Red", prompt: "Compare Blue et Red" },
  { label: "Question en anglais", prompt: "How does critical chance work?" },
];

function intentLabel(intent: string): string {
  const labels: Record<string, string> = {
    knowledge: "Base de connaissances",
    calculate: "Calcul de ruche",
    optimize: "Optimisation",
    compare: "Comparaison",
    leveling: "Leveling",
    resources: "Ressources / craft",
    quests: "Quêtes",
    combat: "Combat",
    nectar: "Nectar",
    lookup: "Fiche entité",
    help: "Aide",
    unknown: "Question libre",
  };
  return labels[intent] ?? intent;
}

function SourcesList({ sources }: { sources: ChatSource[] }) {
  const { openKnowledge } = useHive();
  if (sources.length === 0) return null;
  return (
    <div className="chat-sources">
      <span className="chat-meta-label">
        <BookOpen size={13} /> Sources
      </span>
      <div className="row row-wrap row-gap-xs">
        {sources.map((s) => (
          <span key={`${s.id}-${s.url}`} className="source-chip">
            <a href={s.url} target="_blank" rel="noreferrer noopener" title={s.url}>
              {s.title} <ExternalLink size={11} />
            </a>
            {s.knowledgeId && (
              <button
                type="button"
                className="link-btn"
                onClick={() => openKnowledge(s.knowledgeId as string)}
                title="Ouvrir la fiche dans la Knowledge Base"
              >
                fiche
              </button>
            )}
          </span>
        ))}
      </div>
    </div>
  );
}

function AssistantMeta({ response, onSuggestion }: { response: ChatResponse; onSuggestion: (text: string) => void }) {
  const { openKnowledge } = useHive();
  return (
    <div className="chat-meta">
      <div className="row row-wrap row-gap-xs chat-badges">
        <Badge tone={response.mode === "llm" ? "purple" : "info"} title="Mode de génération de la réponse">
          {response.mode === "llm" ? <Sparkles size={11} /> : <CheckCircle2 size={11} />}
          {response.mode === "llm" ? `LLM${response.model ? ` · ${response.model}` : ""}` : "Déterministe vérifié"}
        </Badge>
        <Badge tone="neutral">
          <Languages size={11} /> {response.language.toUpperCase()}
        </Badge>
        <Badge tone="neutral">{intentLabel(response.intent)}</Badge>
        {response.toolCalls.map((t, i) => (
          <Badge key={i} tone="gold" title={JSON.stringify(t.input)}>
            <Wrench size={11} /> {t.tool}
          </Badge>
        ))}
      </div>

      {response.warnings.length > 0 && (
        <div className="chat-warnings">
          {response.warnings.map((w, i) => (
            <p key={i}>
              <AlertTriangle size={13} /> {w}
            </p>
          ))}
        </div>
      )}

      {response.retrieved.length > 0 && (
        <div className="chat-retrieved">
          <span className="chat-meta-label">
            <BookOpen size={13} /> Fiches consultées
          </span>
          <div className="row row-wrap row-gap-xs">
            {response.retrieved.map((r) => (
              <button key={r.id} type="button" className="chip chip-clickable" onClick={() => openKnowledge(r.id)}>
                {r.name}
              </button>
            ))}
          </div>
        </div>
      )}

      <SourcesList sources={response.sources} />

      {response.suggestions.length > 0 && (
        <div className="chat-suggestions">
          <span className="chat-meta-label">Suggestions</span>
          <div className="row row-wrap row-gap-xs">
            {response.suggestions.map((s, i) => (
              <button key={i} type="button" className="chip chip-clickable" onClick={() => onSuggestion(s)}>
                {s}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function ChatPage() {
  const { cells, slots, loadout, fieldId, fieldById, overview, setPage, player, openSnapshotModal } = useHive();
  const [messages, setMessages] = useState<UiMessage[]>(loadMessages);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [attachProfile, setAttachProfile] = useState(true);
  const endRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const populated = cells.filter((c) => c.beeId);
  const history = useMemo<ChatMessage[]>(
    () => messages.slice(-MAX_HISTORY_TOKENS).map((m) => ({ role: m.role, content: m.content })),
    [messages],
  );

  useEffect(() => {
    try {
      window.sessionStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(messages.slice(-60)));
    } catch {
      /* ignore */
    }
  }, [messages]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, loading]);

  const send = useCallback(
    async (raw: string) => {
      const text = raw.trim();
      if (!text || loading) return;
      const userMsg: UiMessage = { id: newId(), role: "user", content: text };
      const priorHistory = messages.slice(-MAX_HISTORY_TOKENS).map((m) => ({ role: m.role, content: m.content }));
      setMessages((prev) => [...prev, userMsg]);
      setInput("");
      setLoading(true);
      const context: ChatContextPayload = {
        cells: cellsToEntries(cells),
        slots,
        loadout,
        fieldId,
      };
      // Le profil joueur (snapshot) est joint automatiquement : l'agent dispose ainsi des stats
      // réelles de la System Page, du champ détecté et des positions exactes.
      const wire =
        player?.rawBlock && attachProfile && !text.includes("=== BSS PLAYER SNAPSHOT v1 ===")
          ? `${player.rawBlock}\n${text}`
          : text;
      try {
        const response = await apiPost<ChatResponse>("/api/chat", {
          message: wire,
          history: priorHistory,
          context,
          playerAmulets: player?.amuletsText?.trim() || undefined,
        });
        setMessages((prev) => [
          ...prev,
          { id: newId(), role: "assistant", content: response.answer, response },
        ]);
      } catch (err) {
        setMessages((prev) => [
          ...prev,
          {
            id: newId(),
            role: "assistant",
            content: `**Erreur lors de l'appel à l'agent.** ${errorMessage(err)}`,
            isError: true,
          },
        ]);
      } finally {
        setLoading(false);
      }
    },
    [cells, slots, loadout, fieldId, loading, messages, player, attachProfile],
  );

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void send(input);
    }
  };

  const clear = () => {
    setMessages([]);
    setInput("");
    try {
      window.sessionStorage.removeItem(CHAT_STORAGE_KEY);
    } catch {
      /* ignore */
    }
  };

  const field = fieldId ? fieldById.get(fieldId) : null;
  const equippedCount = Object.values(loadout).filter(Boolean).length;

  return (
    <div className="page page-chat">
      <PageHeader
        title="Chat IA"
        subtitle="Assistant Bee Swarm Simulator : base de connaissances sourcée, calculs déterministes et outils de planification. Répond en français ou en anglais selon votre message."
        icon={<MessageSquare size={22} />}
        actions={
          <button type="button" className="btn btn-secondary btn-sm" onClick={clear} disabled={messages.length === 0 || loading}>
            <RefreshCw size={14} /> Nouvelle conversation
          </button>
        }
      />

      <div className="context-strip">
        <span className="context-strip-title">Contexte transmis à l'agent</span>
        <span>
          <strong>{fmtNum(populated.length)}</strong> abeille(s) / {slots} emplacements
        </span>
        <span>
          Champ : <strong>{field ? field.name : "aucun"}</strong>
        </span>
        <span>
          Stuff : <strong>{equippedCount}/7</strong> équipé(s)
        </span>
        {player ? (
          <span className="context-profile">
            <UserRound size={13} /> Profil : <strong>{player.playerName ?? "joueur"}</strong>
            {player.systemStats.length > 0 && <span className="muted"> · {player.systemStats.length} stats en jeu</span>}
          </span>
        ) : (
          <button type="button" className="context-import" onClick={openSnapshotModal}>
            <FileUp size={13} /> Importer mon snapshot
          </button>
        )}
        {overview && (
          <span className="muted">
            Base : {overview.counts.knowledge} fiches · {overview.counts.sources} sources · mode{" "}
            {overview.llm.configured ? `LLM (${overview.llm.model}) + déterministe` : "déterministe"}
          </span>
        )}
      </div>

      <Card className="chat-card">
        <div className="chat-scroll" aria-live="polite">
          {messages.length === 0 ? (
            <div className="chat-welcome">
              <div className="chat-welcome-icon">
                <Bot size={34} />
              </div>
              <h2>Bonjour, je suis Bee Swarm Intelligence.</h2>
              <p>
                Posez-moi une question sur les mécaniques du jeu, demandez le calcul de votre ruche, une
                optimisation, un plan de ressources ou une comparaison. Je cite mes sources, je distingue les
                faits des hypothèses et je signale les données incertaines ou expérimentales.
              </p>
              {player ? (
                <div className="chat-profile-card">
                  <div className="chat-profile-head">
                    <span className="chat-profile-avatar">
                      <UserRound size={17} />
                    </span>
                    <div>
                      <strong>{player.playerName ?? "Ton profil"}</strong>
                      <div className="muted small">
                        {player.stats.beeCount} abeilles · {player.stats.giftedCount} Gifted ·{" "}
                        {player.stats.uniqueGiftedTypes} types uniques
                        {player.fieldName ? ` · ${player.fieldName}` : ""}
                        {player.systemStats.length > 0 ? ` · ${player.systemStats.length} stats en jeu` : ""}
                      </div>
                    </div>
                    <label className="chat-attach-toggle" title="Joindre automatiquement ton snapshot à chaque message">
                      <input
                        type="checkbox"
                        checked={attachProfile}
                        onChange={(e) => setAttachProfile(e.target.checked)}
                      />
                      Joindre mon snapshot
                    </label>
                  </div>
                  <div className="chat-quick-actions">
                    <button
                      type="button"
                      className="quick-action"
                      onClick={() =>
                        void send(
                          player.fieldName
                            ? `Analyse ma ruche dans ${player.fieldName} : forces, faiblesses et prochaines étapes ?`
                            : "Analyse ma ruche : forces, faiblesses et prochaines étapes ?",
                        )
                      }
                    >
                      <Gauge size={14} /> Analyser ma ruche
                    </button>
                    <button
                      type="button"
                      className="quick-action"
                      onClick={() => void send("Optimise ma ruche pour le miel")}
                    >
                      <Target size={14} /> Optimiser pour le miel
                    </button>
                    <button
                      type="button"
                      className="quick-action"
                      onClick={() => void send("Quels sont mes Hive Combos actifs et lesquels viser ?")}
                    >
                      <Puzzle size={14} /> Hive Combos actifs
                    </button>
                    <button
                      type="button"
                      className="quick-action"
                      onClick={openSnapshotModal}
                      title="Renseigner tes amulettes (non lues par le script Lua)"
                    >
                      <Gem size={14} /> {player.amuletsText ? "Mes amulettes" : "Ajouter mes amulettes"}
                    </button>
                  </div>
                  {!player.amuletsText && (
                    <p className="muted small chat-amulets-hint">
                      <Gem size={12} /> Les amulettes ne sont pas lues par le script : ajoute-les ici (nom + stats) pour
                      que l'IA en tienne compte.
                    </p>
                  )}
                </div>
              ) : (
                <div className="chat-profile-card chat-profile-empty">
                  <div className="chat-profile-head">
                    <span className="chat-profile-avatar">
                      <FileUp size={17} />
                    </span>
                    <div>
                      <strong>Utilise tes vraies données</strong>
                      <div className="muted small">
                        Importe ton snapshot (script Lua) pour que l'IA analyse ta ruche, ton stuff et tes stats en jeu.
                      </div>
                    </div>
                    <button type="button" className="btn btn-primary btn-sm" onClick={openSnapshotModal}>
                      <FileUp size={14} /> Importer
                    </button>
                  </div>
                </div>
              )}
              <div className="chat-examples">
                {EXAMPLE_PROMPTS.map((ex) => (
                  <button
                    key={ex.label}
                    type="button"
                    className="example-card"
                    onClick={() => void send(ex.prompt)}
                  >
                    <span className="example-label">{ex.label}</span>
                    <span className="example-prompt">{ex.prompt}</span>
                  </button>
                ))}
              </div>
              <p className="muted small">
                Astuce : construisez votre ruche dans le <button type="button" className="link-btn" onClick={() => setPage("hive")}>Hive Builder</button> pour que
                l'agent utilise automatiquement votre composition, votre stuff et votre champ.
              </p>
            </div>
          ) : (
            <div className="chat-messages">
              {messages.map((m) => (
                <div key={m.id} className={`chat-msg chat-msg-${m.role}${m.isError ? " chat-msg-error" : ""}`}>
                  <div className="chat-avatar" aria-hidden="true">
                    {m.role === "user" ? <User size={16} /> : <Bot size={16} />}
                  </div>
                  <div className="chat-bubble">
                    {m.role === "assistant" ? (
                      <>
                        <Markdown text={m.content} />
                        {m.response && <AssistantMeta response={m.response} onSuggestion={(s) => void send(s)} />}
                      </>
                    ) : (
                      <p>{m.content}</p>
                    )}
                  </div>
                </div>
              ))}
              {loading && (
                <div className="chat-msg chat-msg-assistant">
                  <div className="chat-avatar" aria-hidden="true">
                    <Bot size={16} />
                  </div>
                  <div className="chat-bubble chat-thinking">
                    <span className="spinner spinner-sm" /> L'agent consulte la base et ses outils…
                  </div>
                </div>
              )}
              <div ref={endRef} />
            </div>
          )}
        </div>

        <form
          className="chat-input-bar"
          onSubmit={(e) => {
            e.preventDefault();
            void send(input);
          }}
        >
          <textarea
            ref={textareaRef}
            className="chat-input"
            placeholder="Posez votre question… ou collez un bloc BSS PLAYER SNAPSHOT v1 (script Lua) puis votre question. Entrée pour envoyer, Maj+Entrée pour un saut de ligne."
            value={input}
            rows={2}
            maxLength={60000}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={onKeyDown}
            disabled={loading}
          />
          <button type="submit" className="btn btn-primary chat-send" disabled={loading || !input.trim()}>
            <Send size={16} /> Envoyer
          </button>
        </form>
        <p className="chat-disclaimer">
          <Wand2 size={12} /> Les estimations de l'optimiseur sont heuristiques ; les Hive Combos BSSMeta sont
          marqués « expérimental » ; les hypothèses de calcul sont explicitées dans chaque réponse.
        </p>
      </Card>
    </div>
  );
}
