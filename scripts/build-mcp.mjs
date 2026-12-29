// Empaquette le serveur MCP local (scripts/mcp-bss.ts) en un fichier autonome
// scripts/mcp/bss-mcp.mjs exécutable par `node` sans tsx ni node_modules.
import { build } from "esbuild";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");

await build({
  entryPoints: [path.join(root, "scripts", "mcp-bss.ts")],
  outfile: path.join(root, "scripts", "mcp", "bss-mcp.mjs"),
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  packages: "bundle",
  legalComments: "none",
  logLevel: "info",
  banner: {
    js: [
      'import { createRequire as __createRequire } from "node:module";',
      "const require = __createRequire(import.meta.url);",
    ].join("\n"),
  },
});
