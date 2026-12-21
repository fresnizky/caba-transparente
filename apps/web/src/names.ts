/** Text clean-up and paths shared by the pages and scripts/build-data.ts (no browser or Bun APIs here). */

/** Agency names come in capitals or not, depending on the year they were loaded. */
export function agencyName(name: string): string {
  if (name !== name.toUpperCase()) return name;
  const lower = name.toLowerCase().replace(/(^|[\s(."/-])(\p{L})/gu, (_, sep: string, c: string) => sep + c.toUpperCase());
  return lower.replace(/\b(De|Del|La|Las|Los|El|Y|E|En|A|Para|Por)\b/g, (w) => w.toLowerCase()).replace(/^./, (c) => c.toUpperCase());
}

/**
 * File of a supplier page: legal entities (CUIT 30, 33, 34) and individuals (20, 23, 24, 27) have one (D-17). Anything
 * else is a missing file, so the page is a 404 without asking the server.
 */
export const supplierDataPath = (cuit: string) => `compras/proveedores/${/^(2[0347]|3[034])\d{9}$/.test(cuit) ? cuit : "-"}.json`;
