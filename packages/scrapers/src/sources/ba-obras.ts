/**
 * Public works of the City (BA Obras): bun run scrape ba-obras [--solo-procesar]
 *
 * Archives the four files of the source (CSV and XLSX of the updated and the historical sets) and builds the processed
 * data of both sets from their XLSX, one file each because their columns differ: the CSV wrote the CUIT in scientific
 * notation and lost digits. The historical set has the works before 7/12/2023 and the updated one those since then.
 */

import { join } from "node:path";
import {
  collapseSpaces,
  excelSerialToDate,
  latestEntry,
  type ManifestEntry,
  normalizeCuit,
  type ProcessedMeta,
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

const UPDATED_COLUMNS = {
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

const HISTORICAL_COLUMNS = {
  setting: "entorno",
  name: "nombre",
  stage: "etapa",
  kind: "tipo",
  jurisdiction: "area_responsable",
  description: "descripcion",
  amount: "monto_contrato",
  commune: "comuna",
  neighborhood: "barrio",
  address: "direccion",
  latitude: "lat",
  longitude: "lng",
  start: "fecha_inicio",
  initialEnd: "fecha_fin_inicial",
  months: "plazo_meses",
  progress: "porcentaje_avance",
  image1: "imagen_1",
  image2: "imagen_2",
  image3: "imagen_3",
  image4: "imagen_4",
  supplier: "licitacion_oferta_empresa",
  year: "licitacion_anio",
  procedure: "contratacion_tipo",
  contract: "nro_contratacion",
  cuit: "cuit_contratista",
  beneficiaries: "beneficiarios",
  workforce: "mano_obra",
  commitment: "compromiso",
  featured: "destacada",
  baElige: "ba_elige",
  page: "link_interno",
  specs: "pliego_descarga",
  file: "expediente-numero",
  environmentalStudy: "estudio_ambiental_descarga",
  funding: "financiamiento",
  administration: "GESTION",
} as const;

/**
 * Keys (contract number and amount) of the works already seen, shared across the two sets so that `posible_duplicado`
 * counts them together: first the historical set, then the updated one, each in row order.
 */
export type SeenWorks = Set<string>;

/**
 * Rows of the updated set (works since 7/12/2023), one per spreadsheet row and in its order. Fails if a column is
 * missing. Pass the `seen` of the historical set to mark the works it already has.
 */
export function parseUpdated(bytes: Uint8Array, seen: SeenWorks = new Set()): Row[] {
  return readRows(bytes, UPDATED_COLUMNS, (get, rowNumber) => {
    const contract = text(get("contract"));
    const amount = number(get("amount"));
    return {
      fila: rowNumber,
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
    };
  });
}

/**
 * Rows of the historical set (works before 7/12/2023), one per spreadsheet row and in its order. Fails if a column is
 * missing. It is parsed before the updated set, with the same `seen`.
 */
export function parseHistorical(bytes: Uint8Array, seen: SeenWorks = new Set()): Row[] {
  return readRows(bytes, HISTORICAL_COLUMNS, (get, rowNumber) => {
    const contract = text(get("contract"));
    const amount = number(get("amount"));
    return {
      fila: rowNumber,
      entorno: text(get("setting")),
      obra: text(get("name")),
      etapa: text(get("stage")),
      tipo: text(get("kind")),
      jurisdiccion: text(get("jurisdiction")),
      descripcion: text(get("description")),
      monto: amount,
      comuna: number(get("commune")),
      barrio: text(get("neighborhood")),
      direccion: text(get("address")),
      latitud: number(get("latitude")),
      longitud: number(get("longitude")),
      fecha_inicio: date(get("start")),
      fecha_fin_inicial: date(get("initialEnd")),
      plazo_meses: number(get("months")),
      avance_fisico_pct: number(get("progress")),
      imagen_1: text(get("image1")),
      imagen_2: text(get("image2")),
      imagen_3: text(get("image3")),
      imagen_4: text(get("image4")),
      ...supplierFields(get("cuit"), get("supplier")),
      licitacion_anio: text(get("year")),
      procedimiento: text(get("procedure")),
      nro_contratacion: contract,
      beneficiarios: text(get("beneficiaries")),
      mano_obra: text(get("workforce")),
      compromiso: text(get("commitment")),
      destacada: text(get("featured")),
      ba_elige: text(get("baElige")),
      link_interno: text(get("page")),
      pliego_descarga: text(get("specs")),
      expediente: text(get("file")),
      estudio_ambiental_descarga: text(get("environmentalStudy")),
      financiamiento: text(get("funding")),
      gestion: text(get("administration")),
      posible_duplicado: isRepeated(seen, contract, amount),
    };
  });
}

/**
 * The non-empty rows of the first sheet, each built by `build` from its cells by column key and its spreadsheet row
 * number (row 1 is the header). Fails if a column of `columns` is missing from the header.
 */
function readRows<K extends string>(
  bytes: Uint8Array,
  columns: Record<K, string>,
  build: (get: (column: K) => XlsxCell, rowNumber: number) => Row,
): Row[] {
  const [header = [], ...rows] = readXlsx(bytes);
  const names = header.map((c) => c.value.trim());
  const index = Object.fromEntries(
    Object.entries<string>(columns).map(([key, name]) => {
      const i = names.indexOf(name);
      if (i < 0) throw new Error(`ba-obras: falta la columna ${name}`);
      return [key, i];
    }),
  ) as Record<K, number>;

  const out: Row[] = [];
  rows.forEach((cells, i) => {
    if (cells.every((c) => c.value.trim() === "")) return;
    out.push(build((column) => cells[index[column]] ?? { type: "empty", value: "" }, i + 2));
  });
  return out;
}

/**
 * Whether a work with the same contract number and amount was already seen, in row order. Rows without either are
 * never marked: there is nothing to compare them by.
 */
function isRepeated(seen: SeenWorks, contract: string | null, amount: number | null): boolean {
  if (contract === null || amount === null) return false;
  const key = `${contract}\n${amount}`;
  if (seen.has(key)) return true;
  seen.add(key);
  return false;
}

/**
 * A cell as text. A whole number in a numeric cell drops the decimals the historical set writes on every number
 * ("2013.0" → "2013").
 */
function text(cell: XlsxCell): string | null {
  if (cell.type === "number" && Number.isSafeInteger(Number(cell.value))) return String(Number(cell.value));
  return collapseSpaces(cell.value) || null;
}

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
  // "-" is how the historical set writes that there is no id.
  if (raw === "" || raw === "-") return unidentified("sin_cuit");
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
const HISTORICAL_XLSX = "dataset_ba_obras_historico.xlsx";
/** Every file of the source is archived, though only the XLSX are processed: the CSV lost digits of the CUIT. */
const FILES = [UPDATED_XLSX, "dataset_ba_obras_actualizado.csv", HISTORICAL_XLSX, "dataset_ba_obras_historico.csv"];
const UPDATED_OUTPUT = "obras_actualizado.csv";
const HISTORICAL_OUTPUT = "obras_historico.csv";

/** Descriptions of the columns both processed files share, under the same name. */
const SHARED_COLUMNS_DOC = {
  fila: "Fila de la obra en la planilla original (la fila 1 es el encabezado), para buscarla en el original.",
  obra: "Nombre de la obra.",
  jurisdiccion: "Área o jurisdicción de la Ciudad responsable de la obra, como la publica la Ciudad.",
  expediente: "Número de expediente administrativo, como viene.",
  proveedor_tipo:
    "juridica (CUIT 30, 33 o 34), humana (CUIT 20, 23, 24 o 27), varios (la celda trae más de un CUIT, todos válidos), cuit_invalido (la Ciudad publica un id que no es un CUIT válido ni se puede reparar; hay que corregirlo a mano contra el original) o sin_cuit (la celda está vacía o trae «-»).",
  proveedor_cuit:
    "CUIT del proveedor, 11 dígitos, con el dígito verificador controlado. Si es varios, los CUIT separados por «; ». Vacío si es cuit_invalido o sin_cuit.",
  proveedor_nombre: "Razón social del proveedor, como viene (si es varios, la de todos juntos). Vacío si es cuit_invalido o sin_cuit.",
  fecha_inicio: "Fecha de inicio de la obra (AAAA-MM-DD).",
  latitud: "Latitud de la obra, como la publica la Ciudad. Vacía si publica NA.",
  longitud: "Longitud de la obra, como la publica la Ciudad. Vacía si publica NA.",
  gestion: "Gestión de gobierno a la que la Ciudad asigna la obra.",
  posible_duplicado:
    "true desde la segunda fila con el mismo número de contratación y el mismo monto, contando los dos conjuntos juntos: primero obras_historico.csv y después obras_actualizado.csv, cada uno en el orden del original. Las filas sin número o sin monto no se marcan.",
};

const IMAGE_DOC = "Enlace a una imagen o video de la obra, como viene.";

const UPDATED_COLUMNS_DOC = {
  fila: SHARED_COLUMNS_DOC.fila,
  obra: SHARED_COLUMNS_DOC.obra,
  jurisdiccion: SHARED_COLUMNS_DOC.jurisdiccion,
  ejercicio: "Año del contrato, como viene: casi siempre un año, a veces un rango («2025-2026»).",
  nro_contratacion: "Número de contratación en Buenos Aires Compras (por ejemplo, 401-0006-LPU23).",
  procedimiento: "Tipo de procedimiento de contratación, como lo publica la Ciudad (licitación pública, contratación directa, convenio…).",
  expediente: SHARED_COLUMNS_DOC.expediente,
  proveedor_tipo: SHARED_COLUMNS_DOC.proveedor_tipo,
  proveedor_cuit: SHARED_COLUMNS_DOC.proveedor_cuit,
  proveedor_nombre: SHARED_COLUMNS_DOC.proveedor_nombre,
  fecha_inicio: SHARED_COLUMNS_DOC.fecha_inicio,
  fecha_fin: "Fecha de finalización de la obra (AAAA-MM-DD).",
  avance_fisico_pct: "Porcentaje de avance físico de la obra, como lo publica la Ciudad.",
  monto: "Monto total del contrato de la obra, en pesos nominales. Vacío si la Ciudad publica NA.",
  calle: "Calle de la obra, como viene.",
  numero: "Número de la dirección, como viene.",
  latitud: SHARED_COLUMNS_DOC.latitud,
  longitud: SHARED_COLUMNS_DOC.longitud,
  origen: "Sistema del que la Ciudad tomó la fila (Observatorio, SIGAF, AUSA, SBASE).",
  gestion: SHARED_COLUMNS_DOC.gestion,
  posible_duplicado: SHARED_COLUMNS_DOC.posible_duplicado,
};

const HISTORICAL_COLUMNS_DOC = {
  fila: SHARED_COLUMNS_DOC.fila,
  entorno: "Proyecto o lugar que agrupa obras, como viene (por ejemplo, Plan 54 escuelas, Barrio 31).",
  obra: SHARED_COLUMNS_DOC.obra,
  etapa: "Etapa de la obra, como la publica la Ciudad (Finalizada, En ejecución, Desestimada, Rescisión…).",
  tipo: "Tipo de obra, como lo publica la Ciudad (Espacio Público, Arquitectura, Escuelas, Salud…).",
  jurisdiccion: SHARED_COLUMNS_DOC.jurisdiccion,
  descripcion: "Descripción de la obra, como viene.",
  monto: "Monto del contrato de la obra, en pesos nominales. Vacío si la Ciudad publica NA.",
  comuna: "Número de comuna. Vacío si la Ciudad publica NA.",
  barrio: "Barrio o barrios de la obra, como vienen.",
  direccion: "Dirección de la obra, como viene.",
  latitud: SHARED_COLUMNS_DOC.latitud,
  longitud: SHARED_COLUMNS_DOC.longitud,
  fecha_inicio: SHARED_COLUMNS_DOC.fecha_inicio,
  fecha_fin_inicial: "Fecha de finalización prevista al inicio (AAAA-MM-DD).",
  plazo_meses: "Plazo de la obra en meses, como lo publica la Ciudad. Vacío si publica NA.",
  avance_fisico_pct: "Porcentaje de avance físico de la obra, como lo publica la Ciudad. Vacío si publica NA.",
  imagen_1: IMAGE_DOC,
  imagen_2: IMAGE_DOC,
  imagen_3: IMAGE_DOC,
  imagen_4: IMAGE_DOC,
  proveedor_tipo: SHARED_COLUMNS_DOC.proveedor_tipo,
  proveedor_cuit: SHARED_COLUMNS_DOC.proveedor_cuit,
  proveedor_nombre: SHARED_COLUMNS_DOC.proveedor_nombre,
  licitacion_anio: "Año de la licitación, como viene: casi siempre un año.",
  procedimiento: "Tipo de procedimiento de contratación, como lo publica la Ciudad (licitación pública, contratación directa, decreto…).",
  nro_contratacion: "Número de contratación, como viene: el formato cambia con los años (957/2014, 640-SIGAF/16, 351-0071-LPU22…).",
  beneficiarios: "Beneficiarios de la obra, como vienen: una cantidad o un texto («vecinos», «usuarios»).",
  mano_obra: "Mano de obra empleada, como viene: casi siempre una cantidad de personas.",
  compromiso: "SI si la Ciudad marcó la obra como compromiso de gobierno, como viene.",
  destacada: "SI si la Ciudad marcó la obra como destacada, como viene.",
  ba_elige: "Si la obra salió de BA Elige (presupuesto participativo), como viene.",
  link_interno: "Página de la obra en buenosaires.gob.ar, como viene.",
  pliego_descarga: "Enlace al pliego de la contratación, como viene.",
  expediente: SHARED_COLUMNS_DOC.expediente,
  estudio_ambiental_descarga: "Enlace al estudio de impacto ambiental, como viene.",
  financiamiento: "Fuente de financiamiento de la obra, como viene (Nación, préstamo BID o BIRF…).",
  gestion: SHARED_COLUMNS_DOC.gestion,
  posible_duplicado: SHARED_COLUMNS_DOC.posible_duplicado,
};

const COMMON_NOTES = [
  "Se procesa el XLSX y no el CSV: el CSV escribió el CUIT en notación científica y perdió dígitos (#28).",
  "Un CUIT se publica solo si es válido, con su dígito verificador. Las celdas con 13 dígitos terminados en 10 cuyos 11 primeros dígitos son un CUIT válido se reparan y se publica ese CUIT: si el 10 fuera parte del número, que los 11 primeros validen sería casualidad (1 en 11), y pasa en todas.",
  "Una celda con varios CUIT (separados por salto de línea, por «;» o pegados de a 11 dígitos), todos válidos, es varios: casi siempre son los integrantes de una UTE.",
  "cuit_invalido y sin_cuit no son lo mismo: cuit_invalido es un dato cargado que no se pudo validar ni reparar, y va sin CUIT ni nombre porque un número mal tipeado puede ser el CUIL de otra persona; es una marca para corregirlo a mano contra el original. sin_cuit es una celda vacía o con «-».",
  "Se publican todas las filas, también las repetidas. Algunas obras aparecen más de una vez con el mismo número de contratación y el mismo monto: en el mismo conjunto (una fila por etapa o por estación del subte, con el monto total del contrato en cada una) y en los dos conjuntos, porque el corte del 7/12/2023 no es limpio. posible_duplicado cuenta los dos conjuntos juntos, primero el histórico y después el actualizado, así que una obra del histórico repetida en el actualizado queda marcada en el actualizado. Los totales no deberían sumar las filas con posible_duplicado = true.",
  "El histórico y el actualizado se publican en dos archivos, obras_historico.csv y obras_actualizado.csv, porque la Ciudad los publica con columnas distintas (36 y 18). Las columnas que comparten tienen el mismo nombre. Los originales de obras_actualizado.csv incluyen el XLSX histórico, porque su posible_duplicado depende de él.",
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

async function readLatest(filename: string): Promise<{ entry: ManifestEntry; bytes: Uint8Array }> {
  const entry = await latestEntry(SOURCE, filename);
  if (!entry) throw new Error(`No hay ${filename} en data/raw`);
  return { entry, bytes: new Uint8Array(await readRaw(join(ROOT, entry.path))) };
}

/** Writes a processed file and its meta.json, built from the raw files in `entries`. */
async function publish(
  filename: string,
  rows: Row[],
  entries: ManifestEntry[],
  meta: Pick<ProcessedMeta, "titulo" | "descripcion" | "columnas">,
) {
  await writeProcessed(SOURCE, filename, rows, Object.keys(meta.columnas));
  await writeProcessedMeta(SOURCE, filename, {
    ...meta,
    fuente: DATASET_URL,
    licencia: LICENSE,
    originales: entries.map(({ path, url, sha256 }) => ({ path, url, sha256 })),
    notas: COMMON_NOTES,
  });
  const kinds = new Map<string, number>();
  for (const r of rows) kinds.set(String(r.proveedor_tipo), (kinds.get(String(r.proveedor_tipo)) ?? 0) + 1);
  console.log(`${filename}: ${rows.length} filas (${[...kinds].map(([k, n]) => `${k}: ${n}`).join(", ")})`);
  console.log(`  posibles duplicados: ${rows.filter((r) => r.posible_duplicado).length}`);
}

export async function run(args: string[]): Promise<void> {
  if (!args.includes("--solo-procesar")) await download();
  // The historical set goes first: posible_duplicado counts both sets together, in that order.
  const historical = await readLatest(HISTORICAL_XLSX);
  const updated = await readLatest(UPDATED_XLSX);
  const seen: SeenWorks = new Set();
  await publish(HISTORICAL_OUTPUT, parseHistorical(historical.bytes, seen), [historical.entry], {
    titulo: "Obras públicas de la Ciudad (BA Obras), conjunto histórico",
    descripcion: "Obras públicas de la Ciudad anteriores al 7/12/2023, con su proveedor, etapa, fechas, avance, monto y ubicación.",
    columnas: HISTORICAL_COLUMNS_DOC,
  });
  // Its posible_duplicado also depends on the historical XLSX, so both are its originals.
  await publish(UPDATED_OUTPUT, parseUpdated(updated.bytes, seen), [updated.entry, historical.entry], {
    titulo: "Obras públicas de la Ciudad (BA Obras), conjunto actualizado",
    descripcion: "Obras públicas de la Ciudad desde el 7/12/2023, con su proveedor, fechas, avance, monto y ubicación.",
    columnas: UPDATED_COLUMNS_DOC,
  });
}
