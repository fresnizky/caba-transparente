/**
 * Sources whose official documents carry personal data. While D-04 is open for originals, theirs stay in data/raw
 * only: they are not uploaded to R2 (`subir-r2`) nor to archive.org, and nothing is sent to the Wayback Machine
 * (which keeps the original as published) (`archivar`). Their processed data is published as usual.
 */
export const RAW_EXCLUDED: Record<string, string> = {
  "autoridades-superiores": "the official CSV has CUIL, age and email of every official (D-04)",
  "ba-obras": "the updated XLSX names in its metadata, with their CUIL, whoever saved it; until #35 decides (D-04)",
  "compras-bac": "the official CSVs name patients in the titles of hospital purchases, which is health data (D-17)",
};
