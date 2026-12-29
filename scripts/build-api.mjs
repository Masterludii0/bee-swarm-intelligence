// Empaquette la fonction serverless Vercel (scripts/vercel-entry.ts) en un seul fichier
// autonome api/index.js : Vercel ne transpile pas les imports .ts relatifs hors du bundle.
import { build } from "esbuild";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");

await build({
  entryPoints: [path.join(root, "scripts", "vercel-entry.ts")],
  outfile: path.join(root, "api", "index.js"),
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
