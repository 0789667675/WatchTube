import type { CreatorSuggestions } from './contracts';

/** Lightweight leakage checks, not a classifier or comprehensive moderation. */
export function containsSensitiveInput(text: string): boolean {
  return /-----BEGIN [A-Z ]*PRIVATE KEY-----|\bbearer\s+[a-z0-9._-]{8,}|\b(?:password|api[_ -]?key|secret|token)\s*[:=]\s*\S{6,}|https?:\/\/\S+[?&](?:x-amz-signature|signature|token)=/iu.test(text);
}
export function safeCreatorSuggestions(suggestions: CreatorSuggestions): boolean {
  const text = JSON.stringify(suggestions);
  return !containsSensitiveInput(text)
    && !/<\/?[a-z][^>]*>/iu.test(text)
    && !/\bguarantee(?:d|s)?\b.{0,60}\b(?:views|subscribers|earnings|income)\b/iu.test(text);
}
export interface SafetyPolicy {
  /** Server-injected policy must not call external providers outside governance. */
  allowInput?(metadata: { title: string; description: string; tags: string[] }): boolean;
  allowSuggestions?(suggestions: CreatorSuggestions): boolean;
}
