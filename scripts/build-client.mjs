#!/usr/bin/env node
/**
 * Build the browser half of dsh-docindex-lite.
 *
 * The web shell loads a plugin's client artifact as one CommonJS module handed to
 * `window.__ModuleLoader__.load()`, whose `require` resolves only against the
 * frozen platform module table. So this bundles the JSX sources, keeps every table
 * member external (react and friends arrive from the shell, never as a second copy
 * in here), and wraps the result in that envelope.
 *
 * The Host half needs no bundler — plain `tsc` output is fine there. This is the
 * one artifact that cannot be, because `tsc` does not fold relative imports into a
 * single loadable file.
 */

import { build, context } from "esbuild";
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");

const manifest = JSON.parse(await readFile(resolve(root, "package.json"), "utf8"));

/** The shell's own module table — a client bundle may only import these. */
const BASELINE = [
  "react",
  "react/jsx-runtime",
  "react/jsx-dev-runtime",
  "react-dom",
  "react-dom/client",
  "@deepseek-ai/cordis",
  "zod",
  "@tanstack/react-virtual",
  "@deepseek-ai/dsh-client-store",
  "@deepseek-ai/dsh-client-ui-slots",
  "@deepseek-ai/dsh-client-ui-primitives",
  "@deepseek-ai/dsh-client-ui-dockkit",
];

const minify = process.argv.includes("--minify");
const outfile = resolve(root, "lib/client.js");

/**
 * The envelope the module system expects.
 *
 * `factory(require)` is called with the shell's resolver and must return the
 * plugin's exports; a bundled CommonJS body writes them onto `module.exports`, so
 * the banner supplies a `module` that nothing outside this call can see. It is
 * done as banner/footer rather than a post-processing step so `--watch` produces
 * exactly the file a cold build does, sourcemaps and all.
 */
const banner = `window.__ModuleLoader__.load({id:${JSON.stringify(manifest.name)},factory:(require)=>{var module={exports:{}};`;
const footer = `return module.exports}});`;

const options = {
  entryPoints: [resolve(root, "src/client/index.jsx")],
  outfile,
  bundle: true,
  format: "cjs",
  platform: "browser",
  target: ["es2020"],
  jsx: "automatic",
  jsxImportSource: "react",
  external: BASELINE,
  banner: { js: `/* ${manifest.name} client bundle */\n${banner}` },
  footer: { js: footer },
  sourcemap: minify ? "linked" : "inline",
  legalComments: "none",
  charset: "utf8",
  minify,
  logLevel: "info",
  metafile: true,
  define: { "process.env.NODE_ENV": JSON.stringify(minify ? "production" : "development") },
};

if (process.argv.includes("--watch")) {
  const ctx = await context(options);
  await ctx.watch();
  process.stdout.write("dsh-docindex-lite: watching src/client → lib/client.js\n");
} else {
  const result = await build(options);
  const bytes = Object.values(result.metafile.outputs).reduce(
    (total, output) => total + output.bytes,
    0,
  );
  process.stdout.write(
    `dsh-docindex-lite: lib/client.js ${(bytes / 1024).toFixed(1)} KB (${minify ? "minified" : "development"})\n`,
  );
}
