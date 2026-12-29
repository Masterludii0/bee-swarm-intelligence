import express, { type NextFunction, type Request, type Response } from "express";
import fs from "node:fs";
import path from "node:path";
import type { AppServices } from "./services.ts";
import type { AppConfig } from "./config.ts";
import { getConfig } from "./config.ts";
import { createApiRouter } from "./routes/api.ts";

export function createApp(services: AppServices, config: AppConfig = getConfig()): express.Express {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "2mb" }));

  app.use((req, res, next) => {
    if (req.path.startsWith("/api")) {
      res.setHeader("Cache-Control", "no-store");
    }
    next();
  });

  app.use("/api", createApiRouter(services, config));

  // Frontend compilé (après `npm run build`), servi si présent.
  const distDir = path.resolve(process.cwd(), "dist");
  const indexHtml = path.join(distDir, "index.html");
  if (fs.existsSync(indexHtml)) {
    app.use(express.static(distDir, { index: false, maxAge: "1h" }));
    app.get(/^\/(?!api(?:\/|$)).*/, (_req, res) => {
      res.sendFile(indexHtml);
    });
  } else {
    app.get("/", (_req, res) => {
      res.type("text/plain").send(
        [
          "Bee Swarm Intelligence — API active.",
          "Le frontend n'est pas encore compilé : lancez `npm run dev` (Vite sur http://localhost:5173) ou `npm run build` puis `npm start`.",
          "API : /api/health, /api/overview, /api/knowledge, /api/chat, /api/calculate, /api/optimize...",
        ].join("\n"),
      );
    });
  }

  app.use((req, res) => {
    res.status(404).json({ error: `Route introuvable : ${req.method} ${req.path}` });
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const message = err instanceof Error ? err.message : String(err);
    const status = (err as { status?: number; statusCode?: number } | null)?.status ?? (err as { statusCode?: number } | null)?.statusCode ?? 500;
    if (status >= 500) console.error("[api] erreur non gérée :", err);
    res.status(status).json({ error: message || "Erreur interne du serveur." });
  });

  return app;
}
