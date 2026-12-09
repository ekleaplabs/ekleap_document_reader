// Runs test/suite.cjs inside a real VS Code window with a throwaway profile and no other extensions.
// Uses VSCODE_PATH, else the macOS app if installed, else downloads VS Code.
import { runTests } from "@vscode/test-electron";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const mac = "/Applications/Visual Studio Code.app/Contents/MacOS/Code";
const vscodeExecutablePath = process.env.VSCODE_PATH || (existsSync(mac) ? mac : undefined);

await import("./make-fixtures.mjs");
try {
  await runTests({
    vscodeExecutablePath,
    // EXTENSION_PATH lets the same tests run against an unpacked .vsix.
    extensionDevelopmentPath: process.env.EXTENSION_PATH || root,
    extensionTestsPath: join(root, "test/suite.cjs"),
    launchArgs: [
      join(root, "test/fixtures"),
      "--disable-extensions",
      "--disable-workspace-trust",
      "--skip-welcome",
      "--skip-release-notes",
      "--user-data-dir",
      mkdtempSync(join(tmpdir(), "ekleap-labs-pdf-test-")),
    ],
  });
} catch {
  console.error("Smoke test failed");
  process.exit(1);
}
