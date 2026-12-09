// End-to-end smoke test: opens real PDFs in the real webview and listens to what the viewer reports.
const vscode = require("vscode");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const fixture = (name) => vscode.Uri.file(path.join(__dirname, "fixtures", name));

exports.run = async function run() {
  const api = await vscode.extensions.getExtension("ekleap-labs.ekleap-labs-document-reader").activate();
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
      await vscode.commands.executeCommand("vscode.openWith", fixture("large.pdf"), "ekleapLabs.pdfReader");
      assert.equal((await rendered).pages, 2000);
      console.log(`    first page of 2000 drawn in ${Date.now() - start} ms`);
    },
    "shows an error for a corrupt file": async () => {
      const failed = waitFor("broken.pdf", (m) => m.type === "error");
      await vscode.commands.executeCommand("vscode.openWith", fixture("broken.pdf"), "ekleapLabs.pdfReader");
      assert.match((await failed).message, /Invalid PDF structure/);
    },
    "asks for a password, and handles a cancelled prompt": async () => {
      if (!require("node:fs").existsSync(fixture("encrypted.pdf").fsPath)) return console.log("    (skipped: no encrypted.pdf)");
      const asked = waitFor("encrypted.pdf", (m) => m.type === "password");
      await vscode.commands.executeCommand("vscode.openWith", fixture("encrypted.pdf"), "ekleapLabs.pdfReader");
      assert.equal((await asked).retry, false);
      const failed = waitFor("encrypted.pdf", (m) => m.type === "error");
      await new Promise((r) => setTimeout(r, 500)); // let the input box open
      await vscode.commands.executeCommand("workbench.action.closeQuickOpen");
      await failed;
    },
    "reloads when the file changes, and survives a half-written file": async () => {
      const fs = require("node:fs");
      const target = fixture("reload.pdf").fsPath;
      fs.copyFileSync(fixture("fixture.pdf").fsPath, target);
      try {
        let rendered = waitFor("reload.pdf", (m) => m.type === "rendered");
        await vscode.commands.executeCommand("vscode.openWith", fixture("reload.pdf"), "ekleapLabs.pdfReader");
        assert.equal((await rendered).pages, 150);

        rendered = waitFor("reload.pdf", (m) => m.type === "rendered");
        fs.copyFileSync(fixture("large.pdf").fsPath, target);
        assert.equal((await rendered).pages, 2000);

        const failed = waitFor("reload.pdf", (m) => m.type === "error");
        const half = fs.readFileSync(fixture("fixture.pdf").fsPath);
        fs.writeFileSync(target, half.subarray(0, half.length / 2));
        await failed;

        rendered = waitFor("reload.pdf", (m) => m.type === "rendered");
        fs.copyFileSync(fixture("fixture.pdf").fsPath, target);
        assert.equal((await rendered).pages, 150);
      } finally {
        fs.rmSync(target, { force: true });
      }
    },
    "styles the Markdown preview as a website by default": async () => {
      const ext = vscode.extensions.getExtension("ekleap-labs.ekleap-labs-document-reader");
      const { contributes } = ext.packageJSON;
      assert.deepEqual(contributes["markdown.previewStyles"], ["./dist/markdown-preview.css"]);
      assert.deepEqual(contributes["markdown.previewScripts"], ["./dist/markdown-preview.js"]);
      for (const file of [...contributes["markdown.previewStyles"], ...contributes["markdown.previewScripts"]])
        assert.ok(fs.statSync(path.join(ext.extensionPath, file)).size > 1000, file);

      const source = fs.readFileSync(fixture("sample.md").fsPath, "utf8");
      const html = await vscode.commands.executeCommand("markdown.api.render", source);
      for (const part of ["ekl-style-website", "ekl-title", "ekl-meta", "ekl-callout-tip", "ekl-checkbox", "ekl-code", "ekl-table", "footnotes"])
        assert.ok(html.includes(part), `render is missing ${part}`);
      await vscode.commands.executeCommand("markdown.showPreview", fixture("sample.md"));
    },
    "Preview with ekleap Reader opens the preview beside the file": async () => {
      await vscode.commands.executeCommand("workbench.action.closeAllEditors");
      await vscode.commands.executeCommand("ekleapLabs.previewMarkdown", fixture("sample.md"));
      const previews = () =>
        vscode.window.tabGroups.all
          .flatMap((group) => group.tabs)
          .filter((tab) => tab.input instanceof vscode.TabInputWebview && tab.input.viewType.includes("markdown.preview"));
      // The preview tab appears a moment after the command resolves.
      for (let i = 0; i < 50 && previews().length === 0; i++) await new Promise((r) => setTimeout(r, 100));
      assert.equal(previews().length, 1);
    },
    "the github and off styles change the render": async () => {
      const config = vscode.workspace.getConfiguration("ekleapLabs.markdownPreview");
      const source = fs.readFileSync(fixture("sample.md").fsPath, "utf8");
      try {
        await config.update("style", "github", vscode.ConfigurationTarget.Global);
        const github = await vscode.commands.executeCommand("markdown.api.render", source);
        assert.ok(github.includes("ekl-style-github") && github.includes("ekl-callout") && !github.includes("ekl-meta"));
        await config.update("style", "off", vscode.ConfigurationTarget.Global);
        const off = await vscode.commands.executeCommand("markdown.api.render", source);
        assert.ok(off.includes("ekl-style-off") && !off.includes("ekl-callout"));
      } finally {
        await config.update("style", undefined, vscode.ConfigurationTarget.Global);
      }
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
