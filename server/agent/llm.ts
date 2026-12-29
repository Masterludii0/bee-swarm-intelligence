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

/** Statuts pour lesquels on essaie le modèle suivant (limite de débit, fournisseur en erreur). */
function shouldTryNextModel(status: number, body: string): boolean {
  if (status === 429 || status === 402 || status >= 500) return true;
  if (status === 400 && /provider returned error|rate.?limit|temporarily unavailable/i.test(body)) return true;
  return false;
}

async function requestOnce(
  config: AppConfig["llm"],
  model: string,
  messages: LlmMessage[],
  tools: LlmToolDef[] | undefined,
  timeoutMs: number,
): Promise<LlmMessage> {
  const body: Record<string, unknown> = {
    model,
    messages,
    temperature: config.temperature,
  };
  if (tools && tools.length > 0) {
    body.tools = tools;
    body.tool_choice = "auto";
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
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
      if (res.status === 402 && text.includes("FREE_LIMIT")) {
        const wait = /Retry after (\d+)s/i.exec(text)?.[1];
        throw new LlmHttpError(`limite gratuite du fournisseur LLM atteinte${wait ? ` (réessayer dans ${wait} s)` : ""}`, res.status, text);
      }
      throw new LlmHttpError(`LLM HTTP ${res.status} (${model}): ${text.slice(0, 300)}`, res.status, text);
    }
    const json = (await res.json()) as {
      choices?: { message?: { role?: string; content?: string | null; tool_calls?: LlmToolCall[] } }[];
      error?: { message?: string };
    };
    if (json.error) throw new LlmHttpError(json.error.message ?? "Erreur LLM", 500, "");
    const msg = json.choices?.[0]?.message;
    if (!msg) throw new LlmHttpError("Réponse LLM vide", 502, "");
    return {
      role: "assistant",
      content: msg.content ?? null,
      tool_calls: msg.tool_calls,
    };
  } finally {
    clearTimeout(timer);
  }
}

export class LlmHttpError extends Error {
  status: number;
  body: string;
  constructor(message: string, status: number, body: string) {
    super(message);
    this.name = "LlmHttpError";
    this.status = status;
    this.body = body;
  }
}

/**
 * Appel chat/completions avec repli automatique sur les modèles suivants
 * (LLM_FALLBACK_MODELS) en cas de limite de débit ou d'erreur fournisseur.
 */
export async function chatCompletion(
  config: AppConfig["llm"],
  messages: LlmMessage[],
  tools?: LlmToolDef[],
  opts?: { timeoutMs?: number },
): Promise<LlmMessage> {
  const models = [config.model, ...(config.fallbackModels ?? [])].filter((m, i, arr) => m && arr.indexOf(m) === i);
  const timeoutMs = Math.max(2000, Math.min(opts?.timeoutMs ?? config.timeoutMs, config.timeoutMs));
  let lastErr: unknown = null;
  for (let i = 0; i < models.length; i++) {
    const model = models[i];
    try {
      return await requestOnce(config, model, messages, tools, timeoutMs);
    } catch (err) {
      lastErr = err;
      const isAbort = err instanceof Error && err.name === "AbortError";
      const isHttp = err instanceof LlmHttpError;
      const hasNext = i < models.length - 1;
      if (!hasNext) break;
      if (isAbort) continue;
      if (isHttp && shouldTryNextModel(err.status, err.body)) continue;
      if (isHttp && err.status === 401) break;
      // Autres erreurs réseau : tentative suivante.
      continue;
    }
  }
  if (lastErr instanceof Error) throw lastErr;
  throw new Error("Erreur LLM inconnue");
}
