/**
 * Public works of the City (BA Obras): bun run scrape ba-obras [--solo-procesar]
 *
 * Archives the four files of the source (CSV and XLSX of the updated and the historical sets) and builds the processed
 * data of the updated set (works since 7/12/2023) from its XLSX: the CSV wrote the CUIT in scientific notation and lost
 * digits.
 */

import { join } from "node:path";
import {
  collapseSpaces,
  excelSerialToDate,
  latestEntry,
  normalizeCuit,
  personKind,
  ROOT,
  type Row,
  readRaw,
  readXlsx,
  type SupplierKind,
  sleep,
  streamAndArchive,
  writeProcessed,
  writeProcessedMeta,
  type XlsxCell,
} from "@ct/core";

export const SOURCE = "ba-obras";

const COLUMNS = {
  name: "OBRA_NOMBRE",
  jurisdiction: "NOMBRE_JURISDICCION",
  year: "EJERCICIO_CONTRATO",
  contract: "NRO_CONTRATACION_BAO",
  procedure: "TIPO_PROCEDIMIENTO",
  file: "NUMERO_EXPEDIENTE",
  cuit: "CUIT",
  supplier: "RAZON_SOCIAL",
  start: "FECHA_INICIO",
  end: "FECHA_FIN",
  progress: "AVANCE_FISICO_PCT",
  amount: "MONTO_DEFINITIVO",
  street: "CALLE",
  number: "NUMERO",
  latitude: "LATITUD",
  longitude: "LONGITUD",
  origin: "FUENTE",
  administration: "GESTION",
} as const;

type Column = keyof typeof COLUMNS;

/** Rows of the updated set, one per spreadsheet row and in its order. Fails if a column is missing. */
export function parseUpdated(bytes: Uint8Array): Row[] {
  const [header = [], ...rows] = readXlsx(bytes);
  const names = header.map((c) => c.value.trim());
  const index = Object.fromEntries(
    Object.entries(COLUMNS).map(([key, name]) => {
      const i = names.indexOf(name);
      if (i < 0) throw new Error(`ba-obras: falta la columna ${name}`);
      return [key, i];
    }),
  ) as Record<Column, number>;

  const out: Row[] = [];
  const seen = new Set<string>();
  rows.forEach((cells, i) => {
    const get = (column: Column): XlsxCell => cells[index[column]] ?? { type: "empty", value: "" };
    if (cells.every((c) => c.value.trim() === "")) return;
    const contract = text(get("contract"));
    const amount = number(get("amount"));
    out.push({
      fila: i + 2,
      obra: text(get("name")),
      jurisdiccion: text(get("jurisdiction")),
      ejercicio: text(get("year")),
      nro_contratacion: contract,
      procedimiento: text(get("procedure")),
      expediente: text(get("file")),
      ...supplierFields(get("cuit"), get("supplier")),
      fecha_inicio: date(get("start")),
      fecha_fin: date(get("end")),
      avance_fisico_pct: number(get("progress")),
      monto: amount,
      calle: text(get("street")),
      numero: text(get("number")),
      latitud: number(get("latitude")),
      longitud: number(get("longitude")),
      origen: text(get("origin")),
      gestion: text(get("administration")),
      posible_duplicado: isRepeated(seen, contract, amount),
    });
  });
  return out;
}

/**
 * Whether a work with the same contract number and amount was already seen, in row order. Rows without either are
 * never marked: there is nothing to compare them by.
 */
function isRepeated(seen: Set<string>, contract: string | null, amount: number | null): boolean {
  if (contract === null || amount === null) return false;
  const key = `${contract}\n${amount}`;
  if (seen.has(key)) return true;
  seen.add(key);
  return false;
}

const text = (cell: XlsxCell) => collapseSpaces(cell.value) || null;

const date = (cell: XlsxCell) => (cell.type === "number" ? excelSerialToDate(cell.value) : null);

// "NA" and empty cells are missing values.
const number = (cell: XlsxCell) => (cell.type === "number" ? Number(cell.value) : null);

/**
 * `proveedor_tipo` of a work: a legal entity or an individual with their valid CUIT (D-17), several valid CUITs in one
 * cell (`varios`), an id that can be neither validated nor repaired (`cuit_invalido`) or no id (`sin_cuit`).
 */
export type WorkSupplierKind = SupplierKind | "varios";

/**
 * Supplier name and CUIT. A loaded id that is not a valid CUIT, nor one of the repairs below, is published without CUIT
 * or name, because a mistyped number can be someone else's CUIL: `cuit_invalido` flags it to be checked by hand
 * against the original.
 */
function supplierFields(cuitCell: XlsxCell, nameCell: XlsxCell): Row {
  const unidentified = (kind: WorkSupplierKind): Row => ({ proveedor_tipo: kind, proveedor_cuit: null, proveedor_nombre: null });
  const raw = cuitCell.type === "number" ? integerDigits(cuitCell.value) : cuitCell.value.trim();
  if (raw === "") return unidentified("sin_cuit");
  const cuits = splitCuits(raw);
  const [first] = cuits ?? [];
  if (!cuits || !first) return unidentified("cuit_invalido");
  const kind: WorkSupplierKind = cuits.length > 1 ? "varios" : personKind(first)!;
  return { proveedor_tipo: kind, proveedor_cuit: cuits.join("; "), proveedor_nombre: text(nameCell) };
}

/**
 * The digits of a whole number as written in a numeric cell, also in exponent form ("3.0505454436E10" →
 * "30505454436"), without going through `number`, which would lose digits beyond 2^53. Anything else comes back as is.
 */
function integerDigits(value: string): string {
  const m = value.trim().match(/^(\d+)(?:\.(\d+))?[eE]\+?(\d+)$/);
  if (!m) return value.trim();
  const [, whole = "", fraction = "", exponent = "0"] = m;
  const shift = Number(exponent);
  return fraction.length <= shift ? whole + fraction + "0".repeat(shift - fraction.length) : value.trim();
}

/**
 * The valid CUITs of a cell, or null if any of its parts is not one. A cell holds one CUIT, or several separated by
 * line breaks or ";", or glued together in groups of 11 digits (the members of a joint venture). A single CUIT with 13
 * digits ending in "10" is repaired to its first 11 digits when those are valid: if the "10" were part of the number,
 * the first 11 digits passing the check digit would be a 1-in-11 coincidence, and it holds in all 49 such cells of the
 * updated set (#28).
 */
function splitCuits(raw: string): string[] | null {
  let parts = raw
    .split(/[\n\r;]+/)
    .map((p) => p.trim())
    .filter(Boolean);
  const [only] = parts;
  if (parts.length === 1 && only && /^\d+$/.test(only)) {
    if (/^\d{11}10$/.test(only)) parts = [only.slice(0, 11)];
    else if (only.length > 11 && only.length % 11 === 0) parts = only.match(/\d{11}/g) ?? [];
  }
  const cuits = parts.map((p) => normalizeCuit(p));
  // Every part must be the CUIT of a legal entity or an individual: the kind is read from the first one.
  return cuits.every((c): c is string => c !== null && personKind(c) !== null) ? cuits : null;
}

// --- Download and processed data -------------------------------------------------------------------------------

const BASE_URL = "https://cdn.buenosaires.gob.ar/datosabiertos/datasets/secretaria-legal-y-tecnica/ba-obras";
const DATASET_URL = "https://data.buenosaires.gob.ar/dataset/ba-obras";
const LICENSE = "CC BY 2.5 AR (https://creativecommons.org/licenses/by/2.5/ar/)";
const UPDATED_XLSX = "dataset_ba_obras_actualizado.xlsx";
/** Every file of the source is archived, though only the updated XLSX is processed for now. */
const FILES = [UPDATED_XLSX, "dataset_ba_obras_actualizado.csv", "dataset_ba_obras_historico.xlsx", "dataset_ba_obras_historico.csv"];
const OUTPUT = "obras_actualizado.csv";

const OUTPUT_COLUMNS = {
  fila: "Fila de la obra en la planilla original (la fila 1 es el encabezado), para buscarla en el original.",
  obra: "Nombre de la obra.",
  jurisdiccion: "Área o jurisdicción de la Ciudad responsable de la obra, como la publica la Ciudad.",
  ejercicio: "Año del contrato, como viene: casi siempre un año, a veces un rango («2025-2026»).",
  nro_contratacion: "Número de contratación en Buenos Aires Compras (por ejemplo, 401-0006-LPU23).",
  procedimiento: "Tipo de procedimiento de contratación, como lo publica la Ciudad (licitación pública, contratación directa, convenio…).",
  expediente: "Número de expediente administrativo, como viene.",
  proveedor_tipo:
    "juridica (CUIT 30, 33 o 34), humana (CUIT 20, 23, 24 o 27), varios (la celda trae más de un CUIT, todos válidos), cuit_invalido (la Ciudad publica un id que no es un CUIT válido ni se puede reparar; hay que corregirlo a mano contra el original) o sin_cuit (la celda está vacía).",
  proveedor_cuit:
    "CUIT del proveedor, 11 dígitos, con el dígito verificador controlado. Si es varios, los CUIT separados por «; ». Vacío si es cuit_invalido o sin_cuit.",
  proveedor_nombre: "Razón social del proveedor, como viene (si es varios, la de todos juntos). Vacío si es cuit_invalido o sin_cuit.",
  fecha_inicio: "Fecha de inicio de la obra (AAAA-MM-DD).",
  fecha_fin: "Fecha de finalización de la obra (AAAA-MM-DD).",
  avance_fisico_pct: "Porcentaje de avance físico de la obra, como lo publica la Ciudad.",
  monto: "Monto total del contrato de la obra, en pesos nominales. Vacío si la Ciudad publica NA.",
  calle: "Calle de la obra, como viene.",
  numero: "Número de la dirección, como viene.",
  latitud: "Latitud de la obra, como la publica la Ciudad. Vacía si publica NA.",
  longitud: "Longitud de la obra, como la publica la Ciudad. Vacía si publica NA.",
  origen: "Sistema del que la Ciudad tomó la fila (Observatorio, SIGAF, AUSA, SBASE).",
  gestion: "Gestión de gobierno a la que la Ciudad asigna la obra.",
  posible_duplicado:
    "true desde la segunda fila con el mismo número de contratación y el mismo monto, en el orden del original. Las filas sin número o sin monto no se marcan.",
};

const NOTES = [
  "Se procesa el XLSX y no el CSV: el CSV escribió el CUIT en notación científica y perdió dígitos (#28).",
  "Un CUIT se publica solo si es válido, con su dígito verificador. Las celdas con 13 dígitos terminados en 10 cuyos 11 primeros dígitos son un CUIT válido se reparan y se publica ese CUIT: si el 10 fuera parte del número, que los 11 primeros validen sería casualidad (1 en 11), y pasa en todas.",
  "Una celda con varios CUIT (separados por salto de línea, por «;» o pegados de a 11 dígitos), todos válidos, es varios: casi siempre son los integrantes de una UTE.",
  "cuit_invalido y sin_cuit no son lo mismo: cuit_invalido es un dato cargado que no se pudo validar ni reparar, y va sin CUIT ni nombre porque un número mal tipeado puede ser el CUIL de otra persona; es una marca para corregirlo a mano contra el original. sin_cuit es una celda vacía.",
  "Se publican todas las filas, también las repetidas. Algunas obras aparecen más de una vez con el mismo número de contratación y el mismo monto (una fila por etapa o por estación del subte, con el monto total del contrato en cada una): los totales no deberían sumar las filas con posible_duplicado = true.",
  "El monto es el del contrato, no lo gastado: no incluye redeterminaciones ni ampliaciones.",
  "Las coordenadas y el avance físico van como los publica la Ciudad, sin corregir: hay coordenadas con la coma corrida y avances que parecen cargados como fracción.",
];

async function download(): Promise<void> {
  for (const filename of FILES) {
    const path = await streamAndArchive(SOURCE, `${BASE_URL}/${filename}`, filename);
    console.log(`${filename}: ${path ? "nueva versión" : "sin cambios"}`);
    await sleep(2000);
  }
}

export async function run(args: string[]): Promise<void> {
  if (!args.includes("--solo-procesar")) await download();
  const entry = await latestEntry(SOURCE, UPDATED_XLSX);
  if (!entry) throw new Error(`No hay ${UPDATED_XLSX} en data/raw`);
  const rows = parseUpdated(new Uint8Array(await readRaw(join(ROOT, entry.path))));
  await writeProcessed(SOURCE, OUTPUT, rows, Object.keys(OUTPUT_COLUMNS));
  await writeProcessedMeta(SOURCE, OUTPUT, {
    titulo: "Obras públicas de la Ciudad (BA Obras), conjunto actualizado",
    descripcion: "Obras públicas de la Ciudad desde el 7/12/2023, con su proveedor, fechas, avance, monto y ubicación.",
    fuente: DATASET_URL,
    licencia: LICENSE,
    originales: [{ path: entry.path, url: entry.url, sha256: entry.sha256 }],
    columnas: OUTPUT_COLUMNS,
    notas: NOTES,
  });
  const kinds = new Map<string, number>();
  for (const r of rows) kinds.set(String(r.proveedor_tipo), (kinds.get(String(r.proveedor_tipo)) ?? 0) + 1);
  console.log(`${OUTPUT}: ${rows.length} filas (${[...kinds].map(([k, n]) => `${k}: ${n}`).join(", ")})`);
  console.log(`posibles duplicados: ${rows.filter((r) => r.posible_duplicado).length}`);
}
