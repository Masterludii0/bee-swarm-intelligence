import fs from "node:fs";
import path from "node:path";

export interface AppConfig {
  port: number;
  dbPath: string;
  llm: {
    baseUrl: string;
    apiKey: string;
    model: string;
    temperature: number;
    timeoutMs: number;
  };
  embeddings: {
    baseUrl: string;
    apiKey: string;
    model: string;
  };
  seedDir: string;
}

/** Charge .env s'il existe, sans écraser les variables déjà définies. */
export function loadDotEnv(file = path.resolve(process.cwd(), ".env")): void {
  if (!fs.existsSync(file)) return;
  const text = fs.readFileSync(file, "utf8");
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

export function getConfig(): AppConfig {
  loadDotEnv();
  const num = (v: string | undefined, fallback: number) => {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  };
  return {
    port: num(process.env.PORT, 8787),
    dbPath: process.env.BSS_DB_PATH || path.resolve(process.cwd(), "data", "bss.db"),
    llm: {
      baseUrl: (process.env.LLM_BASE_URL || "https://api.openai.com/v1").replace(/\/+$/, ""),
      apiKey: process.env.LLM_API_KEY || "",
      model: process.env.LLM_MODEL || "gpt-4.1-mini",
      temperature: num(process.env.LLM_TEMPERATURE, 0.2),
      timeoutMs: num(process.env.LLM_TIMEOUT_MS, 45000),
    },
    embeddings: {
      baseUrl: (process.env.EMBEDDINGS_BASE_URL || "").replace(/\/+$/, ""),
      apiKey: process.env.EMBEDDINGS_API_KEY || "",
      model: process.env.EMBEDDINGS_MODEL || "",
    },
    seedDir: path.resolve(process.cwd(), "data", "seed"),
  };
}
