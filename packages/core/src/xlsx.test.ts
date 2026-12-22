import { describe, expect, test } from "bun:test";
import { deflateRawSync } from "node:zlib";

import { excelSerialToDate, readXlsx } from "./xlsx.ts";

// Builds a minimal zip in memory: one local header per entry plus the central directory.
function zip(entries: Record<string, string>): Uint8Array {
  const parts: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const [name, content] of Object.entries(entries)) {
    const nameBytes = Buffer.from(name, "utf8");
    const raw = Buffer.from(content, "utf8");
    const data = deflateRawSync(raw);
    const crc = Bun.hash.crc32(raw);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    parts.push(local, nameBytes, data);
    const header = Buffer.alloc(46);
    header.writeUInt32LE(0x02014b50, 0);
    header.writeUInt16LE(20, 4);
    header.writeUInt16LE(20, 6);
    header.writeUInt16LE(8, 10);
    header.writeUInt32LE(crc, 16);
    header.writeUInt32LE(data.length, 20);
    header.writeUInt32LE(raw.length, 24);
    header.writeUInt16LE(nameBytes.length, 28);
    header.writeUInt32LE(offset, 42);
    central.push(header, nameBytes);
    offset += local.length + nameBytes.length + data.length;
  }
  const centralSize = central.reduce((n, b) => n + b.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(central.length / 2, 8);
  end.writeUInt16LE(central.length / 2, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...parts, ...central, end]));
}

const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
const REL_NS = 'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';

// Builds an XLSX from sheet bodies (the XML inside <sheetData>), in order.
function xlsx(sheets: Record<string, string>, sharedStrings: string[] = []): Uint8Array {
  const names = Object.keys(sheets);
  const entries: Record<string, string> = {
    "xl/workbook.xml": `<?xml version="1.0" encoding="UTF-8"?><workbook ${NS} ${REL_NS}><sheets>${names
      .map((name, i) => `<sheet name="${name}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
      .join("")}</sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${names
      .map(
        (_, i) =>
          `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
      )
      .join("")}</Relationships>`,
    "xl/sharedStrings.xml": `<?xml version="1.0" encoding="UTF-8"?><sst ${NS} count="${sharedStrings.length}" uniqueCount="${sharedStrings.length}">${sharedStrings
      .map((s) => `<si>${s}</si>`)
      .join("")}</sst>`,
  };
  names.forEach((name, i) => {
    entries[`xl/worksheets/sheet${i + 1}.xml`] =
      `<?xml version="1.0" encoding="UTF-8"?><worksheet ${NS}><sheetData>${sheets[name]}</sheetData></worksheet>`;
  });
  return zip(entries);
}

describe("xlsx", () => {
  test("resolves shared strings, including rich text and XML entities", () => {
    const file = xlsx({ Hoja1: '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row>' }, [
      "<t>Obra &amp; Mantenimiento</t>",
      '<r><t>Escuela </t></r><r><rPr><b/></rPr><t xml:space="preserve">N° 5</t></r>',
    ]);
    expect(readXlsx(file)).toEqual([
      [
        { type: "string", value: "Obra & Mantenimiento" },
        { type: "string", value: "Escuela N° 5" },
      ],
    ]);
  });

  test("reads inline strings, numbers, booleans and empty cells", () => {
    const file = xlsx({
      Hoja1:
        '<row r="1"><c r="A1" t="inlineStr"><is><t>Plaza</t></is></c><c r="B1"><v>12.5</v></c><c r="C1" t="b"><v>1</v></c><c r="D1" s="3"/></row>',
    });
    expect(readXlsx(file)).toEqual([
      [
        { type: "string", value: "Plaza" },
        { type: "number", value: "12.5" },
        { type: "boolean", value: "1" },
        { type: "empty", value: "" },
      ],
    ]);
  });

  test("a missing cell keeps its column by reference, not by position in the XML", () => {
    const file = xlsx({
      Hoja1: '<row r="5"><c r="A5" t="inlineStr"><is><t>a</t></is></c><c r="C5" t="inlineStr"><is><t>c</t></is></c></row>',
    });
    const rows = readXlsx(file);
    expect(rows).toHaveLength(5);
    expect(rows[0]).toEqual([]);
    expect(rows[4]).toEqual([
      { type: "string", value: "a" },
      { type: "empty", value: "" },
      { type: "string", value: "c" },
    ]);
  });

  test("numbers come back exactly as written, without losing digits", () => {
    const file = xlsx({ Hoja1: '<row r="1"><c r="A1"><v>3050545443612</v></c><c r="B1"><v>3.0505454436E10</v></c></row>' });
    expect(readXlsx(file)).toEqual([
      [
        { type: "number", value: "3050545443612" },
        { type: "number", value: "3.0505454436E10" },
      ],
    ]);
  });

  test("reads the first sheet by default and any sheet by name", () => {
    const file = xlsx({
      Obras: '<row r="1"><c r="A1" t="inlineStr"><is><t>primera</t></is></c></row>',
      Contratistas: '<row r="1"><c r="A1" t="inlineStr"><is><t>segunda</t></is></c></row>',
    });
    expect(readXlsx(file)).toEqual([[{ type: "string", value: "primera" }]]);
    expect(readXlsx(file, "Contratistas")).toEqual([[{ type: "string", value: "segunda" }]]);
    expect(() => readXlsx(file, "Otra")).toThrow("Otra");
  });

  test("converts an Excel date serial to yyyy-mm-dd", () => {
    expect(excelSerialToDate(45267)).toBe("2023-12-07");
    expect(excelSerialToDate("45267.75")).toBe("2023-12-07");
    expect(excelSerialToDate(1)).toBe("1900-01-01");
    expect(excelSerialToDate(61)).toBe("1900-03-01");
  });

  test("reads sheets and shared strings written with a namespace prefix", () => {
    const file = zip({
      "xl/workbook.xml": `<x:workbook xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ${REL_NS}><x:sheets><x:sheet name="Hoja1" sheetId="1" r:id="rId1"/></x:sheets></x:workbook>`,
      "xl/_rels/workbook.xml.rels":
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>',
      "xl/sharedStrings.xml":
        '<x:sst xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><x:si/><x:si><x:t>Obra</x:t></x:si></x:sst>',
      "xl/worksheets/sheet1.xml":
        '<x:worksheet xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><x:sheetData><x:row r="1"><x:c r="A1" t="s"><x:v>1</x:v></x:c><x:c r="B1"><x:v>7</x:v></x:c></x:row></x:sheetData></x:worksheet>',
    });
    expect(readXlsx(file)).toEqual([
      [
        { type: "string", value: "Obra" },
        { type: "number", value: "7" },
      ],
    ]);
  });
});
