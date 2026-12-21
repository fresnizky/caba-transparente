/**
 * Sources whose official documents carry personal data that is not published (D-04, D-17). Their originals stay in
 * data/raw only: they are not uploaded to R2 (`subir-r2`) nor to archive.org, and nothing is sent to the Wayback Machine
 * (which keeps the original as published) (`archivar`). Their processed data is published as usual.
 */
export const RAW_EXCLUDED: Record<string, string> = {
  "autoridades-superiores": "the official CSV has CUIL, age and email of every official (D-04)",
  "compras-bac": "the official CSVs name patients in the titles of hospital purchases, which is health data (D-17)",
};
