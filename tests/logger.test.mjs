/**
 * The plugin must import under every NODE_ENV, and must not write to stdout.
 *
 * `lib/logger.js` is the first module reached from `lib/index.js`. It used to
 * configure a `pino-pretty` transport that is not a dependency, which threw
 * before `apply` and left the plugin silently unloaded in development and test
 * profiles. It also let pino default to stdout, which a stdio carrier
 * (`dsh headless --json`, ACP) reads as protocol.
 *
 * Both are child-process tests on purpose: the failure is an import-time throw,
 * so importing in-process would only prove that the test runner already loaded it.
 *
 * Run with:  node tests/logger.test.mjs
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pluginEntry = pathToFileURL(join(root, "lib", "index.js")).href;
const loggerEntry = pathToFileURL(join(root, "lib", "logger.js")).href;

/** Run a child Node process, returning its streams; rejects on a non-zero exit. */
function run(code, env) {
  return new Promise((resolve, reject) => {
    execFile(
      process.execPath,
      ["-e", code],
      { cwd: root, env: { ...process.env, LOG_LEVEL: "silent", ...env } },
      (error, stdout, stderr) => {
        if (error) {
          reject(new Error(`${error.message}\n${stderr}`));
          return;
        }
        resolve({ stdout, stderr });
      },
    );
  });
}

/** Child-process source that imports the plugin entry and then runs `body`. */
const importThen = (entry, body) =>
  `import(${JSON.stringify(entry)}).then((m) => { ${body} }, (e) => { console.error(e); process.exit(1); });`;

for (const env of ["development", "test", "production"]) {
  test(`the plugin imports with NODE_ENV=${env}`, async () => {
    const { stdout } = await run(
      importThen(pluginEntry, 'console.log("ok:" + (m.apply ? "plugin" : "missing"))'),
      { NODE_ENV: env },
    );
    assert.match(stdout, /ok:plugin/);
  });
}

test("the logger writes to stderr, never stdout", async () => {
  const { stdout, stderr } = await run(
    importThen(
      loggerEntry,
      'm.createLogger("logger-test").info({ marker: true }, "hello-from-logger-test");' +
        " setTimeout(() => {}, 150);",
    ),
    { NODE_ENV: "production", LOG_LEVEL: "info" },
  );
  assert.equal(stdout.trim(), "", `stdout must stay clean for stdio carriers, got: ${stdout}`);
  assert.match(stderr, /hello-from-logger-test/);
});
