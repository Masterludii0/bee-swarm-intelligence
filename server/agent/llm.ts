import type { AppConfig } from "../config.ts";

export interface LlmToolCall {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
}

export interface LlmMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string | null;
  tool_calls?: LlmToolCall[];
  tool_call_id?: string;
  name?: string;
}

export interface LlmToolDef {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

export function isLlmConfigured(config: AppConfig["llm"]): boolean {
  if (config.apiKey.trim()) return true;
  // Fournisseur gratuit sans clé (Pollinations). Pour un modèle local (Ollama, LM Studio),
  // mettre une clé factice non vide (ex. LLM_API_KEY=local).
  return /^https?:\/\/([a-z0-9-]+\.)*pollinations\.ai(:\d+)?(\/|$)/i.test(config.baseUrl);
}

export async function chatCompletion(
  config: AppConfig["llm"],
  messages: LlmMessage[],
  tools?: LlmToolDef[],
): Promise<LlmMessage> {
  const body: Record<string, unknown> = {
    model: config.model,
    messages,
    temperature: config.temperature,
  };
  if (tools && tools.length > 0) {
    body.tools = tools;
    body.tool_choice = "auto";
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.timeoutMs);
  try {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (config.apiKey.trim()) headers.Authorization = `Bearer ${config.apiKey}`;
    const res = await fetch(`${config.baseUrl}/chat/completions`, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      // Limite du palier gratuit Pollinations (1 réponse / 45 s) : message lisible.
      if (res.status === 402 && text.includes("FREE_LIMIT")) {
        const wait = /Retry after (\d+)s/i.exec(text)?.[1];
        throw new Error(`limite gratuite du fournisseur LLM atteinte${wait ? ` (réessayer dans ${wait} s)` : ""}`);
      }
      throw new Error(`LLM HTTP ${res.status}: ${text.slice(0, 300)}`);
    }
    const json = (await res.json()) as {
      choices?: { message?: { role?: string; content?: string | null; tool_calls?: LlmToolCall[] } }[];
      error?: { message?: string };
    };
    if (json.error) throw new Error(json.error.message ?? "Erreur LLM");
    const msg = json.choices?.[0]?.message;
    if (!msg) throw new Error("Réponse LLM vide");
    return {
      role: "assistant",
      content: msg.content ?? null,
      tool_calls: msg.tool_calls,
    };
  } finally {
    clearTimeout(timer);
  }
}
