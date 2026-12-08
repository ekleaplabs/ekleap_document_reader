import { test } from "node:test";
import assert from "node:assert/strict";
import { isSafeExternalUrl } from "../src/links.ts";

test("allows web and mail links", () => {
  for (const url of ["https://example.com/a?b=c#d", "http://localhost:3000", "HTTPS://EXAMPLE.COM", "mailto:a@b.co"]) {
    assert.equal(isSafeExternalUrl(url), true, url);
  }
});

test("refuses everything else", () => {
  for (const url of [
    "javascript:alert(1)",
    " javascript:alert(1)",
    "JaVaScRiPt:alert(1)",
    "file:///etc/passwd",
    "command:workbench.action.terminal.new",
    "vscode://settings",
    "data:text/html,<script>alert(1)</script>",
    "ftp://example.com",
    "/relative/path",
    "#page=2",
    "",
    "https://" + "a".repeat(9000),
    null,
    42,
  ]) {
    assert.equal(isSafeExternalUrl(url), false, String(url));
  }
});
