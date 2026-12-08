const ALLOWED_PROTOCOLS = new Set(["http:", "https:", "mailto:"]);

/**
 * Links come from the PDF, which is untrusted. Only web and mail links may leave VS Code;
 * file:, command:, vscode:, javascript:, data: and anything unparsable are refused.
 */
export function isSafeExternalUrl(url: unknown): url is string {
  if (typeof url !== "string" || url.length > 8192) return false;
  try {
    return ALLOWED_PROTOCOLS.has(new URL(url).protocol);
  } catch {
    return false;
  }
}
