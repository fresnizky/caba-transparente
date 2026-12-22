import { describe, expect, test } from "bun:test";
import { type FixtureCell, xlsxFromRows } from "@ct/core/xlsx-fixture";

import { parseUpdated } from "./ba-obras.ts";

// Real header and rows of dataset_ba_obras_actualizado.xlsx (29/07/2026), copied as values. Row numbers are those of
// the spreadsheet (row 1 is the header).
const HEADER = [
  "OBRA_NOMBRE",
  "NOMBRE_JURISDICCION",
  "EJERCICIO_CONTRATO",
  "NRO_CONTRATACION_BAO",
  "TIPO_PROCEDIMIENTO",
  "NUMERO_EXPEDIENTE",
  "CUIT",
  "RAZON_SOCIAL",
  "FECHA_INICIO",
  "FECHA_FIN",
  "AVANCE_FISICO_PCT",
  "MONTO_DEFINITIVO",
  "CALLE",
  "NUMERO",
  "LATITUD",
  "LONGITUD",
  "FUENTE",
  "GESTION",
];

// Row 2.
const ROW_2: FixtureCell[] = [
  'Trabajos de obra nueva - Esc. de Danzas N° 2 "Jorge Donn" - Lope de Vega y Murature',
  "Ministerio de Educación",
  { n: "2021" },
  "558-0117-LPU21",
  "Licitación Pública",
  "2021-15925129",
  { n: "30566480618" },
  "Mediterráneo",
  { n: "44525" },
  { n: "45445" },
  { n: "1" },
  { n: "627986500" },
  "Murature 5095",
  null,
  "NA",
  "NA",
  "Observatorio",
  "Nueva gestión",
];

const parse = (...rows: FixtureCell[][]) => parseUpdated(xlsxFromRows([HEADER, ...rows]));

const CUIT = HEADER.indexOf("CUIT");
const NAME = HEADER.indexOf("RAZON_SOCIAL");

/** ROW_2 with another CUIT and name cell. */
const withSupplier = (cuit: FixtureCell, name: FixtureCell): FixtureCell[] =>
  ROW_2.map((cell, i) => (i === CUIT ? cuit : i === NAME ? name : cell));

const supplierOf = (cuit: FixtureCell, name: FixtureCell) => {
  const [row] = parse(withSupplier(cuit, name));
  return { tipo: row?.proveedor_tipo, cuit: row?.proveedor_cuit, nombre: row?.proveedor_nombre };
};

describe("ba-obras, conjunto actualizado", () => {
  test("a legal entity with a valid CUIT is published with its CUIT and name, and every column", () => {
    expect(parse(ROW_2)).toEqual([
      {
        fila: 2,
        obra: 'Trabajos de obra nueva - Esc. de Danzas N° 2 "Jorge Donn" - Lope de Vega y Murature',
        jurisdiccion: "Ministerio de Educación",
        ejercicio: "2021",
        nro_contratacion: "558-0117-LPU21",
        procedimiento: "Licitación Pública",
        expediente: "2021-15925129",
        proveedor_tipo: "juridica",
        proveedor_cuit: "30566480618",
        proveedor_nombre: "Mediterráneo",
        fecha_inicio: "2021-11-25",
        fecha_fin: "2024-06-02",
        avance_fisico_pct: 1,
        monto: 627986500,
        calle: "Murature 5095",
        numero: null,
        latitud: null,
        longitud: null,
        origen: "Observatorio",
        gestion: "Nueva gestión",
        posible_duplicado: false,
      },
    ]);
  });

  test("an individual with a valid CUIT is published like a legal entity, with CUIT and name (D-17)", () => {
    // The only individual in the source is a member of a multi-supplier cell of the historical set (row 170).
    expect(supplierOf({ n: "20282473306" }, "Guido Matias Altamirano")).toEqual({
      tipo: "humana",
      cuit: "20282473306",
      nombre: "Guido Matias Altamirano",
    });
  });

  test("a CUIT with 13 digits ending in 10 whose first 11 are valid is repaired to those 11", () => {
    // Row 10.
    expect(supplierOf({ n: "3061574803610" }, "CUNUMI S.A.")).toEqual({ tipo: "juridica", cuit: "30615748036", nombre: "CUNUMI S.A." });
  });

  test("a loaded id that can be neither validated nor repaired is cuit_invalido, without CUIT or name", () => {
    // Row 17: 12 digits ending in 10, a digit is missing.
    expect(supplierOf({ n: "307105730310" }, "LOGISTICAL SA")).toEqual({ tipo: "cuit_invalido", cuit: null, nombre: null });
  });

  test("an empty CUIT cell is sin_cuit, not cuit_invalido: the id does not exist", () => {
    // Row 3: no CUIT and no name.
    expect(supplierOf(null, null)).toEqual({ tipo: "sin_cuit", cuit: null, nombre: null });
  });

  test("several valid CUITs glued together in groups of 11 are varios, separated by '; ', with the name as it comes", () => {
    // Row 87: the two members of a joint venture (UTE).
    expect(supplierOf("3071209799630657536551", "VILLAREX S.A. DEMOLICIONES MITRE S.R.L.")).toEqual({
      tipo: "varios",
      cuit: "30712097996; 30657536551",
      nombre: "VILLAREX S.A. DEMOLICIONES MITRE S.R.L.",
    });
  });

  test("several valid CUITs separated by line breaks are varios", () => {
    // Cell of row 1222 of the historical set.
    expect(supplierOf("30712097996\n30711470022\n30710622848\n", "VILLAREX S.A. BOSQUIMANO S.A. DESARROLLADORA LOS TILOS S.A.")).toEqual({
      tipo: "varios",
      cuit: "30712097996; 30711470022; 30710622848",
      nombre: "VILLAREX S.A. BOSQUIMANO S.A. DESARROLLADORA LOS TILOS S.A.",
    });
  });

  test("several valid CUITs separated by ';' are varios, an individual among them", () => {
    // Cell of row 170 of the historical set: a purchase split among several suppliers.
    const cell =
      "30-60976921-8; 20-28247330-6; 33-56829370-9; 30-56300666-4; 30-68023513-5; 30-70793256-9; 30-71126606-9; 30-61181661-4; 30-64840608-4; 30-70973734-8";
    const name =
      "Gemed S.R.L-Adox S.A.-Bahurac S.A.-Geodigital Group S.R.L-Guido Matias Altamirano-Instruequipos S.A-Kifer Medical S.A-Mdv Srl-Proveeduria Medica Srl-Quiro-Med Sacif,";
    expect(supplierOf(cell, name)).toEqual({
      tipo: "varios",
      cuit: "30609769218; 20282473306; 33568293709; 30563006664; 30680235135; 30707932569; 30711266069; 30611816614; 30648406084; 30709737348",
      nombre: name,
    });
  });

  test("a cell with several ids is cuit_invalido if any of them is not a valid CUIT", () => {
    // Row 1223 of the historical set, with its second CUIT mistyped in the last digit.
    expect(supplierOf("30712097996\n30711331848\n", "VILLAREX S.A. DILTHEY S.A.")).toEqual({
      tipo: "cuit_invalido",
      cuit: null,
      nombre: null,
    });
  });

  test("posible_duplicado is true from the second row with the same contract number and amount, never without them", () => {
    // Rows 10 and 12: the same contract, with a different physical progress.
    const row10: FixtureCell[] = [
      "CASA DE MEDIO CAMINO RUY DIAZ DE GUZMAN",
      "Ministerio de Salud",
      { n: "2023" },
      "401-0006-LPU23",
      "Licitación Pública",
      null,
      { n: "3061574803610" },
      "CUNUMI S.A.",
      { n: "45124" },
      { n: "45484" },
      null,
      { n: "432863370" },
      "Ruy Diaz de Guzman 171/173",
      null,
      { n: "-34.632435000000001" },
      { n: "-58.371485" },
      "Observatorio",
      "Nueva gestión",
    ];
    const row12 = row10.map((cell, i) => (i === HEADER.indexOf("AVANCE_FISICO_PCT") ? { n: "19.63" } : cell));
    // Row 87, without contract number, repeated.
    const row87: FixtureCell[] = [
      "Ejecucio?n, Rehabilitacio?n y Mantenimiento de viviendas del Barrio 31, Etapa UM 3, Sector Bajo Autopista",
      "Ministerio de Desarrollo Humano y Hábitat",
      { n: "2021" },
      null,
      "Licitación Pública",
      null,
      "3071209799630657536551",
      "VILLAREX S.A. DEMOLICIONES MITRE S.R.L.",
      { n: "44403" },
      null,
      { n: "40.78" },
      { n: "235847220" },
      null,
      null,
      "NA",
      "NA",
      "Observatorio",
      "Nueva gestión",
    ];
    const rows = parse(row10, ROW_2, row12, row87, row87);
    expect(rows.map((r) => [r.fila, r.posible_duplicado])).toEqual([
      [2, false],
      [3, false],
      [4, true],
      [5, false],
      [6, false],
    ]);
    expect(rows[2]).toMatchObject({ nro_contratacion: "401-0006-LPU23", monto: 432863370, avance_fisico_pct: 19.63, latitud: -34.632435 });
  });

  test("fails if the City drops or renames a column", () => {
    const header = HEADER.map((h) => (h === "CUIT" ? "CUIT_CONTRATISTA" : h));
    expect(() => parseUpdated(xlsxFromRows([header, ROW_2]))).toThrow(/CUIT/);
  });

  test("a numeric CUIT cell written in exponent form is read with all its digits", () => {
    // The XLSX of the historical set writes some CUITs this way (#28).
    expect(supplierOf({ n: "3.0505454436E10" }, "Mediterráneo")).toMatchObject({ tipo: "juridica", cuit: "30505454436" });
    expect(supplierOf({ n: "3.061574803610E12" }, "CUNUMI S.A.")).toMatchObject({ tipo: "juridica", cuit: "30615748036" });
  });
});
