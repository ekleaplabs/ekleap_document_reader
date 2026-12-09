# Security policy

ekleap labs Document Reader opens files that may come from anyone, so we take security reports
seriously and are grateful for them.

## Reporting a vulnerability

Please do not report security problems in public issues, discussions or pull requests.

Report them privately through GitHub instead:

1. Open the repository's **Security** tab.
2. Choose **Report a vulnerability**.
3. Describe the problem, the steps to reproduce it and the impact you expect. A small file that
   triggers it helps a lot.

You should get a first reply within 7 days. We will keep you updated while we work on a fix, agree
on a disclosure date with you, and credit you in the release notes unless you prefer otherwise.

## What counts

Examples of problems we want to hear about:

- A PDF or Markdown file that runs script in the viewer or the preview.
- A way around the viewer's Content Security Policy, or anything that makes the viewer load
  content from the network.
- A link from a document that opens without the confirmation prompt, or a blocked link scheme
  (such as `file:`, `command:` or `javascript:`) that gets through.
- A way for a document to read other files on disk.
- A vulnerability in a bundled component, such as PDF.js, that affects this extension.

Problems in VS Code itself or in its built-in Markdown preview should go to the
[VS Code project](https://github.com/microsoft/vscode/security/policy).

## Supported versions

Fixes go into the latest release. Please check that the problem still happens on the latest
version from the `main` branch before reporting.
