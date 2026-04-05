/**
 * Safe trim for values that may come from PostgREST/JSON as non-strings.
 * Objects and arrays yield "" (skip trimming).
 */
export function safeTrim(value: unknown): string {
  if (value == null) return "";
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" || typeof value === "boolean" || typeof value === "bigint") {
    return String(value).trim();
  }
  return "";
}
