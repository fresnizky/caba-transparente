import { describe, expect, test } from "bun:test";
import { type FixtureCell, xlsxFromRows } from "@ct/core/xlsx-fixture";

import { parseHistorical, parseUpdated } from "./ba-obras.ts";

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
    // A member of a multi-supplier cell of the historical set (row 170).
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

// Real header and rows of dataset_ba_obras_historico.xlsx (12/05/2026), copied as values. This file writes every number
// as a float ("12.0", "6.70657E7").
const HISTORICAL_HEADER = [
  "entorno",
  "nombre",
  "etapa",
  "tipo",
  "area_responsable",
  "descripcion",
  "monto_contrato",
  "comuna",
  "barrio",
  "direccion",
  "lat",
  "lng",
  "fecha_inicio",
  "fecha_fin_inicial",
  "plazo_meses",
  "porcentaje_avance",
  "imagen_1",
  "imagen_2",
  "imagen_3",
  "imagen_4",
  "licitacion_oferta_empresa",
  "licitacion_anio",
  "contratacion_tipo",
  "nro_contratacion",
  "cuit_contratista",
  "beneficiarios",
  "mano_obra",
  "compromiso",
  "destacada",
  "ba_elige",
  "link_interno",
  "pliego_descarga",
  "expediente-numero",
  "estudio_ambiental_descarga",
  "financiamiento",
  "GESTION",
];

// Row 2.
const HISTORICAL_ROW_2: FixtureCell[] = [
  "Plan 54 escuelas",
  'Escuela de Educación Primaria N.° 24 D.E. 15 "Francisco Morazán" - Siglo XXI',
  "Finalizada",
  "Escuelas",
  "Ministerio de Educación",
  "Primaria",
  { n: "6.70657E7" },
  { n: "12.0" },
  "Villa Urquiza",
  "RIVERA, PEDRO I., DR. 4221",
  { n: "-34.567153" },
  { n: "-58.479237" },
  { n: "41609.0" },
  { n: "42521.0" },
  { n: "29.0" },
  { n: "100.0" },
  "https://cdn.buenosaires.gob.ar/datosabiertos/datasets/ba-obras/fotos/1.jpg",
  "https://cdn.buenosaires.gob.ar/datosabiertos/datasets/ba-obras/fotos/1-2.jpg",
  null,
  null,
  "Criba S.A.",
  { n: "2013.0" },
  "Licitación Pública",
  "2030-MDUGC-2013",
  { n: "3.0505454436E10" },
  null,
  null,
  null,
  "SI",
  null,
  "https://www.buenosaires.gob.ar/baobras/54-escuelas",
  "https://buenosaires.gob.ar/areas/planeamiento_obras/licitations/web/frontend_dev.php/licitation/index/id/148",
  "914412-MDUGC-2013",
  null,
  null,
  "Anterior gestión",
];

// Row 1104: the Obelisco, also in row 201 of the updated set.
const HISTORICAL_ROW_1104: FixtureCell[] = [
  "Centro el Futuro",
  "Obelisco",
  "En obra",
  "Arquitectura",
  "Ministerio de Espacio Público e Higiene Urbana",
  "El proyecto consiste en la incorporación de un ascensor para que turistas y ciudadanos puedan experimentar el ascenso por el interior del ícono más representativo de la Ciudad de Buenos Aires, llegando a uno de los puntos panorámicos más relevantes.",
  { n: "1.888904E8" },
  { n: "1.0" },
  "San Nicolás",
  "Av. 9 de Julio y Av. Corrientes",
  { n: "-3.460358" },
  { n: "-5.8381" },
  { n: "44958.0" },
  { n: "45199.0" },
  { n: "8.0" },
  "NA",
  null,
  null,
  null,
  null,
  "Servas",
  { n: "2022.0" },
  "Licitación Pública",
  "351-0071-LPU22",
  { n: "3.0605965055E10" },
  null,
  null,
  null,
  null,
  null,
  null,
  null,
  null,
  null,
  null,
  "Anterior gestión",
];

// Row 201 of the updated set.
const UPDATED_ROW_201: FixtureCell[] = [
  "Mirador Obelisco - Av. 9 de Julio y Corrientes",
  "Ministerio de Espacio Publico e Higiene Urbana",
  { n: "2022" },
  "351-0071-LPU22",
  "Licitación Pública",
  { n: "25847165" },
  { n: "30605965055" },
  "ASCENSORES SERVAS S.A.",
  { n: "44958" },
  { n: "45578" },
  { n: "63.36" },
  { n: "188890400" },
  "av 9 de julio",
  "av corrientes",
  { n: "-34.603619999999999" },
  { n: "-58.382142000000002" },
  "SIGAF",
  "Nueva gestión",
];

const historical = (...rows: FixtureCell[][]) => xlsxFromRows([HISTORICAL_HEADER, ...rows]);

const HISTORICAL_CUIT = HISTORICAL_HEADER.indexOf("cuit_contratista");
const HISTORICAL_NAME = HISTORICAL_HEADER.indexOf("licitacion_oferta_empresa");

const historicalSupplierOf = (cuit: FixtureCell, name: FixtureCell) => {
  const row = HISTORICAL_ROW_2.map((cell, i) => (i === HISTORICAL_CUIT ? cuit : i === HISTORICAL_NAME ? name : cell));
  const [parsed] = parseHistorical(historical(row));
  return { tipo: parsed?.proveedor_tipo, cuit: parsed?.proveedor_cuit, nombre: parsed?.proveedor_nombre };
};

describe("ba-obras, conjunto histórico", () => {
  test("a legal entity with a valid CUIT is published with its CUIT and name, and every column", () => {
    expect(parseHistorical(historical(HISTORICAL_ROW_2))).toEqual([
      {
        fila: 2,
        entorno: "Plan 54 escuelas",
        obra: 'Escuela de Educación Primaria N.° 24 D.E. 15 "Francisco Morazán" - Siglo XXI',
        etapa: "Finalizada",
        tipo: "Escuelas",
        jurisdiccion: "Ministerio de Educación",
        descripcion: "Primaria",
        monto: 67065700,
        comuna: 12,
        barrio: "Villa Urquiza",
        direccion: "RIVERA, PEDRO I., DR. 4221",
        latitud: -34.567153,
        longitud: -58.479237,
        fecha_inicio: "2013-12-01",
        fecha_fin_inicial: "2016-05-31",
        plazo_meses: 29,
        avance_fisico_pct: 100,
        imagen_1: "https://cdn.buenosaires.gob.ar/datosabiertos/datasets/ba-obras/fotos/1.jpg",
        imagen_2: "https://cdn.buenosaires.gob.ar/datosabiertos/datasets/ba-obras/fotos/1-2.jpg",
        imagen_3: null,
        imagen_4: null,
        proveedor_tipo: "juridica",
        proveedor_cuit: "30505454436",
        proveedor_nombre: "Criba S.A.",
        licitacion_anio: "2013",
        procedimiento: "Licitación Pública",
        nro_contratacion: "2030-MDUGC-2013",
        beneficiarios: null,
        mano_obra: null,
        compromiso: null,
        destacada: "SI",
        ba_elige: null,
        link_interno: "https://www.buenosaires.gob.ar/baobras/54-escuelas",
        pliego_descarga: "https://buenosaires.gob.ar/areas/planeamiento_obras/licitations/web/frontend_dev.php/licitation/index/id/148",
        expediente: "914412-MDUGC-2013",
        estudio_ambiental_descarga: null,
        financiamiento: null,
        gestion: "Anterior gestión",
        posible_duplicado: false,
      },
    ]);
  });

  test("several valid CUITs separated by line breaks, with stray spaces, are varios", () => {
    // Row 976: the two members of a joint venture (UTE).
    expect(historicalSupplierOf("30711331847 \n30712097996", "Dilthey y Villarex")).toEqual({
      tipo: "varios",
      cuit: "30711331847; 30712097996",
      nombre: "Dilthey y Villarex",
    });
  });

  test("several valid CUITs separated by ';' are varios, an individual among them", () => {
    // Row 170: a purchase split among several suppliers.
    const cell =
      "30-60976921-8; 20-28247330-6; 33-56829370-9; 30-56300666-4; 30-68023513-5; 30-70793256-9; 30-71126606-9; 30-61181661-4; 30-64840608-4; 30-70973734-8";
    const name =
      "Gemed S.R.L-Adox S.A.-Bahurac S.A.-Geodigital Group S.R.L-Guido Matias Altamirano-Instruequipos S.A-Kifer Medical S.A-Mdv Srl-Proveeduria Medica Srl-Quiro-Med Sacif,";
    expect(historicalSupplierOf(cell, name)).toEqual({
      tipo: "varios",
      cuit: "30609769218; 20282473306; 33568293709; 30563006664; 30680235135; 30707932569; 30711266069; 30611816614; 30648406084; 30709737348",
      nombre: name,
    });
  });

  test("a CUIT cell with only '-' is sin_cuit: the City publishes no id", () => {
    // Row 1232.
    expect(historicalSupplierOf("-", "-")).toEqual({ tipo: "sin_cuit", cuit: null, nombre: null });
  });

  test("a CUIT with its check digit wrong is cuit_invalido, without CUIT or name", () => {
    // Row 2 with the last digit of its CUIT mistyped.
    expect(historicalSupplierOf({ n: "3.0505454437E10" }, "Criba S.A.")).toEqual({ tipo: "cuit_invalido", cuit: null, nombre: null });
  });

  test("posible_duplicado marks the repetition inside the historical set, in row order", () => {
    // Rows 1330 and 1484: the same contract and amount, «En ejecución» and then «Finalizada».
    const row1330: FixtureCell[] = [
      "Barreras PDB",
      "SISTEMAS DE SEÑALIZACIÓN ACTIVA EN LOS PASOS A NIVEL VEHICULARES Y PEATONALES DEL PASEO DEL BAJO",
      "En ejecución",
      "Transporte",
      "Secretaría de Transporte y Obras Públicas",
      "La obra se desarrollará sobre cada uno de los pasos a nivel, vehiculares/peatonales, y peatonales exclusivamente, materializados en el marco de la obra “Paseo del Bajo”, donde se intervino la infraestructura de los FFCC que operan las líneas Gral. Mitre y Gral. Roca. La obra comprende la provisión, instalación y puesta en servicio de mecanismos de barreras, semáforos de aviso al conductor y peatonales, y todo lo referente a la Señalización vertical, horizontal, lumínica y sonora.",
      { n: "4.568119282E8" },
      "NA",
      "San Nicolas, Monserrat, San Telmo y La Boca",
      "Es sobre la vía que conecta las Líneas General Mitre y General Roca del FFCC, entre las Avenidas Córdoba y Brasil y se interviene también en el paso a nivel Alte. Brown.",
      "NA",
      "NA",
      { n: "44452.0" },
      { n: "44986.0" },
      { n: "18.0" },
      { n: "44.0" },
      null,
      null,
      null,
      null,
      "AUTOTROL SA",
      { n: "2021.0" },
      "Licitación Pública",
      "39-SIGAF-2021",
      { n: "3.0504913712E10" },
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      "Anterior gestión",
    ];
    const row1484 = row1330.map((cell, i) => (i === HISTORICAL_HEADER.indexOf("etapa") ? "Finalizada" : cell));
    const rows = parseHistorical(historical(row1330, HISTORICAL_ROW_2, row1484));
    expect(rows.map((r) => [r.fila, r.posible_duplicado])).toEqual([
      [2, false],
      [3, false],
      [4, true],
    ]);
    expect(rows[2]).toMatchObject({ monto: 456811928.2, etapa: "Finalizada", comuna: null, latitud: null });
  });

  test("posible_duplicado counts both sets together: a work of the historical set repeated in the updated one is marked there", () => {
    const seen = new Set<string>();
    const old = parseHistorical(historical(HISTORICAL_ROW_2, HISTORICAL_ROW_1104), seen);
    const recent = parseUpdated(xlsxFromRows([HEADER, ROW_2, UPDATED_ROW_201]), seen);
    expect(old.map((r) => r.posible_duplicado)).toEqual([false, false]);
    expect(recent.map((r) => [r.fila, r.nro_contratacion, r.monto, r.posible_duplicado])).toEqual([
      [2, "558-0117-LPU21", 627986500, false],
      [3, "351-0071-LPU22", 188890400, true],
    ]);
  });

  test("fails if the City drops or renames a column", () => {
    const header = HISTORICAL_HEADER.map((h) => (h === "cuit_contratista" ? "cuit" : h));
    expect(() => parseHistorical(xlsxFromRows([header, HISTORICAL_ROW_2]))).toThrow(/cuit_contratista/);
  });
});
