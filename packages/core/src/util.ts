/**
 * Small helpers every scraper needs. Before writing a helper inside a scraper, look here first.
 */

/** Pause between requests, so we do not overload the servers. */
export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Collapses runs of spaces, tabs and newlines into one space and trims the ends. */
export const collapseSpaces = (s: string) => s.replace(/\s+/g, " ").trim();

/** The value as is if the cell is already a finite number; null otherwise. For spreadsheet cells. */
export const finiteNumber = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** Number written in Argentine format: dot for thousands and comma for decimals ("1.234,56" → 1234.56). */
export const parseArNumber = (s: string) => Number(s.replaceAll(".", "").replace(",", "."));

const CUIT_WEIGHTS = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];

/**
 * CUIT/CUIL as 11 digits ("30-54168237-2" → "30541682372"), or null if it does not have 11 digits or its check digit
 * does not match: a mistyped CUIT could be someone else's CUIL.
 */
export function normalizeCuit(raw: string): string | null {
  const digits = raw.replace(/\D/g, "");
  if (digits.length !== 11) return null;
  const sum = CUIT_WEIGHTS.reduce((acc, weight, i) => acc + weight * Number(digits[i]), 0);
  const check = (11 - (sum % 11)) % 11;
  return check === Number(digits[10]) ? digits : null;
}

/** "juridica" for a legal entity, "humana" for an individual: the `proveedor_tipo` of a supplier with a valid CUIT. */
export type PersonKind = "juridica" | "humana";

/**
 * `proveedor_tipo` of any supplier: a legal entity, an individual, one whose id is not a valid CUIT (`cuit_invalido`)
 * or one with no id (`sin_cuit`). The last two are published without name or CUIT (D-17).
 */
export type SupplierKind = PersonKind | "cuit_invalido" | "sin_cuit";

/** Legal entities (30, 33, 34) versus individuals (20, 23, 24, 27), by CUIT prefix. */
export function personKind(cuit: string): PersonKind | null {
  if (/^(30|33|34)/.test(cuit)) return "juridica";
  if (/^(20|23|24|27)/.test(cuit)) return "humana";
  return null;
}

/**
 * Copy of `s` that does not keep alive the string it was cut from. In Bun (JavaScriptCore) a substring points into
 * its parent, so keeping a short field cut from a 64 KB chunk keeps the whole chunk: for big files, copy what is kept.
 */
export const detach = (s: string) => Buffer.from(s, "utf8").toString("utf8");
