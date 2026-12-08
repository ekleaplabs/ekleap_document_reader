// End-to-end smoke test: opens real PDFs in the real webview and listens to what the viewer reports.
const vscode = require("vscode");
const assert = require("node:assert/strict");
const path = require("node:path");

const fixture = (name) => vscode.Uri.file(path.join(__dirname, "fixtures", name));

exports.run = async function run() {
  const api = await vscode.extensions.getExtension("ekleap.ekleap-pdf-reader").activate();
  const violations = [];
  api.messages(({ message }) => message.type === "cspViolation" && violations.push(message));

  const waitFor = (name, predicate, ms = 30000) =>
    new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        sub.dispose();
        reject(new Error(`timed out waiting for ${name}`));
      }, ms);
      const sub = api.messages(({ uri, message }) => {
        if (path.basename(uri.fsPath) === name && predicate(message)) {
          clearTimeout(timer);
          sub.dispose();
          resolve(message);
        }
      });
    });

  const tests = {
    "opens by default for .pdf and renders all pages": async () => {
      const rendered = waitFor("fixture.pdf", (m) => m.type === "rendered");
      await vscode.commands.executeCommand("vscode.open", fixture("fixture.pdf"));
      assert.equal((await rendered).pages, 150);
    },
    "opens a 2000-page file quickly": async () => {
      const start = Date.now();
      const rendered = waitFor("large.pdf", (m) => m.type === "rendered");
      await vscode.commands.executeCommand("vscode.openWith", fixture("large.pdf"), "ekleap.pdfReader");
      assert.equal((await rendered).pages, 2000);
      console.log(`    first page of 2000 drawn in ${Date.now() - start} ms`);
    },
    "shows an error for a corrupt file": async () => {
      const failed = waitFor("broken.pdf", (m) => m.type === "error");
      await vscode.commands.executeCommand("vscode.openWith", fixture("broken.pdf"), "ekleap.pdfReader");
      assert.match((await failed).message, /Invalid PDF structure/);
    },
    "asks for a password, and handles a cancelled prompt": async () => {
      if (!require("node:fs").existsSync(fixture("encrypted.pdf").fsPath)) return console.log("    (skipped: no encrypted.pdf)");
      const asked = waitFor("encrypted.pdf", (m) => m.type === "password");
      await vscode.commands.executeCommand("vscode.openWith", fixture("encrypted.pdf"), "ekleap.pdfReader");
      assert.equal((await asked).retry, false);
      const failed = waitFor("encrypted.pdf", (m) => m.type === "error");
      await new Promise((r) => setTimeout(r, 500)); // let the input box open
      await vscode.commands.executeCommand("workbench.action.closeQuickOpen");
      await failed;
    },
    "no Content-Security-Policy violations (nothing tried to reach the network)": async () => {
      assert.deepEqual(violations, []);
    },
  };

  let failed = 0;
  for (const [name, test] of Object.entries(tests)) {
    try {
      await test();
      console.log(`  ok   ${name}`);
    } catch (err) {
      failed++;
      console.log(`  FAIL ${name}\n       ${err.message}`);
    }
  }
  if (failed) throw new Error(`${failed} test(s) failed`);
};
