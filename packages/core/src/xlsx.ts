// Minimal XLSX reader: rows of a worksheet with each cell's value exactly as written in the file.
// It never reads the file metadata (docProps/, the workbook path): they can name whoever saved it.
import { inflateRawSync } from "node:zlib";

export type XlsxCellType = "string" | "number" | "boolean" | "empty";

/** A cell's value as written in the file, never converted to `number`: a long number would lose digits. */
export interface XlsxCell {
  type: XlsxCellType;
  value: string;
}

const EMPTY: XlsxCell = { type: "empty", value: "" };

/**
 * Reads the rows of a sheet (by name, or the first one) of an XLSX. Missing cells and rows come back empty.
 * The whole file is read in memory: it suits spreadsheets of a few MB, not the size of the BAC CSVs.
 */
export function readXlsx(bytes: Uint8Array, sheet?: string): XlsxCell[][] {
  const files = unzip(bytes);
  const text = (path: string): string | null => {
    const data = files.get(path);
    return data ? new TextDecoder().decode(data()) : null;
  };
  const required = (path: string): string => {
    const xml = text(path);
    if (xml === null) throw new Error(`XLSX without ${path}`);
    return xml;
  };

  const sheets = elements(required("xl/workbook.xml"), "sheet").map((e) => e.attrs);
  const chosen = sheet === undefined ? sheets[0] : sheets.find((s) => s.name === sheet);
  if (!chosen) throw new Error(sheet === undefined ? "XLSX without sheets" : `XLSX without a sheet named "${sheet}"`);
  const relId = Object.entries(chosen).find(([k]) => k.endsWith(":id"))?.[1];
  const rel = elements(required("xl/_rels/workbook.xml.rels"), "Relationship")
    .map((e) => e.attrs)
    .find((r) => r.Id === relId);
  if (!rel?.Target) throw new Error(`XLSX without the target of sheet "${chosen.name}"`);
  const target = rel.Target.startsWith("/") ? rel.Target.slice(1) : `xl/${rel.Target}`;

  const sharedXml = text("xl/sharedStrings.xml");
  const shared = sharedXml ? elements(sharedXml, "si").map((e) => richText(e.body)) : [];

  return parseSheet(required(target), shared);
}

/** Converts an Excel date serial (1900 system) to `yyyy-mm-dd`, dropping the time of day. */
export function excelSerialToDate(serial: number | string): string {
  const n = Math.floor(Number(serial));
  if (!Number.isFinite(n) || n < 1) throw new Error(`Invalid Excel date serial: ${serial}`);
  // Excel counts 1900-02-29, which never existed (serial 60): serials after it are shifted by one day.
  const epoch = n > 60 ? Date.UTC(1899, 11, 30) : Date.UTC(1899, 11, 31);
  return new Date(epoch + n * 86_400_000).toISOString().slice(0, 10);
}

function parseSheet(xml: string, shared: string[]): XlsxCell[][] {
  const rows: XlsxCell[][] = [];
  for (const rowElement of elements(xml, "row")) {
    const rowRef = rowElement.attrs.r;
    const rowIndex = rowRef ? Number(rowRef) - 1 : rows.length;
    while (rows.length < rowIndex) rows.push([]);
    const row: XlsxCell[] = [];
    for (const cellElement of elements(rowElement.body, "c")) {
      const { r, t } = cellElement.attrs;
      const col = r ? columnIndex(r) : row.length;
      while (row.length < col) row.push(EMPTY);
      row[col] = cell(t, cellElement.body, shared);
    }
    rows[rowIndex] = row;
  }
  return rows;
}

function cell(type: string | undefined, body: string, shared: string[]): XlsxCell {
  if (type === "inlineStr") {
    const is = elements(body, "is")[0];
    return is === undefined ? EMPTY : { type: "string", value: richText(is.body) };
  }
  const raw = elements(body, "v")[0]?.body;
  if (raw === undefined) return EMPTY;
  const value = decode(raw);
  switch (type) {
    case "s": {
      const s = shared[Number(value)];
      if (s === undefined) throw new Error(`XLSX shared string out of range: ${value}`);
      return { type: "string", value: s };
    }
    case "b":
      return { type: "boolean", value };
    case undefined:
    case "n":
      return { type: "number", value };
    default:
      // "str" (formula result), "e" (error) and "d" (ISO date) are written as text.
      return { type: "string", value };
  }
}

// The text of a <si> or <is>: its <t>, or the <t> of each rich-text run, without phonetic hints (<rPh>).
function richText(xml: string): string {
  const withoutPhonetic = xml.replace(/<(?:\w+:)?rPh\b[\s\S]*?<\/(?:\w+:)?rPh>/g, "");
  return elements(withoutPhonetic, "t")
    .map((e) => decode(e.body))
    .join("");
}

interface XmlElement {
  attrs: Record<string, string>;
  body: string;
}

// The elements named `tag` (with or without a namespace prefix, like <x:row>), self-closing or not.
// Elements of the same name must not nest, which holds for every tag read here.
function elements(xml: string, tag: string): XmlElement[] {
  const re = new RegExp(`<((?:\\w+:)?${tag})\\b([^>]*?)(\\/)?>`, "g");
  const out: XmlElement[] = [];
  for (let m = re.exec(xml); m; m = re.exec(xml)) {
    const [whole, name = tag, attrText = "", selfClosing] = m;
    const start = m.index + whole.length;
    if (selfClosing) {
      out.push({ attrs: attrs(attrText), body: "" });
      continue;
    }
    const end = xml.indexOf(`</${name}>`, start);
    if (end < 0) throw new Error(`Malformed XML: <${name}> is not closed`);
    out.push({ attrs: attrs(attrText), body: xml.slice(start, end) });
    re.lastIndex = end;
  }
  return out;
}

// "AB12" → 27 (zero-based).
function columnIndex(ref: string): number {
  const letters = ref.match(/^[A-Z]+/i)?.[0];
  if (!letters) throw new Error(`Invalid cell reference: ${ref}`);
  let n = 0;
  for (const ch of letters.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

function attrs(s: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of s.matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) out[m[1] ?? ""] = decode(m[2] ?? m[3] ?? "");
  return out;
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

function decode(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (whole, e: string) => {
    if (e[0] === "#") return String.fromCodePoint(e[1] === "x" || e[1] === "X" ? Number.parseInt(e.slice(2), 16) : Number(e.slice(1)));
    return ENTITIES[e] ?? whole;
  });
}

// Lazy entries of a zip, read from its central directory. Supports stored and deflated entries.
function unzip(bytes: Uint8Array): Map<string, () => Uint8Array> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 0xffff); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      end = i;
      break;
    }
  }
  if (end < 0) throw new Error("Not a zip file: no end of central directory");
  const count = view.getUint16(end + 10, true);
  let entry = view.getUint32(end + 16, true);
  const files = new Map<string, () => Uint8Array>();
  for (let i = 0; i < count; i++) {
    if (view.getUint32(entry, true) !== 0x02014b50) throw new Error("Corrupt zip: bad central directory entry");
    const method = view.getUint16(entry + 10, true);
    const compressedSize = view.getUint32(entry + 20, true);
    const nameLength = view.getUint16(entry + 28, true);
    const extraLength = view.getUint16(entry + 30, true);
    const commentLength = view.getUint16(entry + 32, true);
    const localOffset = view.getUint32(entry + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(entry + 46, entry + 46 + nameLength));
    files.set(name, () => {
      const start = localOffset + 30 + view.getUint16(localOffset + 26, true) + view.getUint16(localOffset + 28, true);
      const data = bytes.subarray(start, start + compressedSize);
      if (method === 0) return data;
      if (method === 8) return inflateRawSync(data);
      throw new Error(`Unsupported zip compression method ${method} in ${name}`);
    });
    entry += 46 + nameLength + extraLength + commentLength;
  }
  return files;
}
