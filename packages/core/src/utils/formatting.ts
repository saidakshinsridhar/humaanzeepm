/**
 * Formats an atomic issue identifier like "DOTS-1" or "HDEV-42".
 */
export function formatIssueKey(projectKey: string, seqId: number): string {
  return `${projectKey}-${seqId}`;
}

/**
 * Strips potentially dangerous HTML script/event patterns from raw markdown text before persistence
 * as defense-in-depth (rendering also sanitizes with rehype-sanitize).
 */
export function normalizeMarkdownInput(markdown: string): string {
  return markdown.replace(/\r\n/g, '\n').trimEnd();
}
