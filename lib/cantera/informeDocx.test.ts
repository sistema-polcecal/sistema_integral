import { describe, it, expect } from "vitest";
import JSZip from "jszip";
import { armarInforme, type BochonParaInforme, type VoladuraParaInforme } from "./informe";
import { armarInformeCompleto } from "./informeTablas";
import { armarTablasDeAcarreo } from "./informeAcarreo";
import { armarDocxDelInforme } from "./informeDocx";
import { LOGO_BASE64 } from "./logoInforme";

function voladura(v: Partial<VoladuraParaInforme> & { codigo: string; cantera: string }): VoladuraParaInforme {
  return {
    perfFin: "2026-10-16", perfPozos: 18, perfMetros: 180, perfMontoUsd: 2417, perfMontoArs: 3_710_709, perfTc: 1535,
    volFecha: "2026-10-16", volTc: 1535, volMetros: 180, volPozos: 18, toneladas: 3339,
    consumos: [{ tipo: "detonador", cantidad: 580, precio_usd: 4.24, insumo: "Emulex" }],
    ...v,
  };
}
const bochon: BochonParaInforme = {
  codigo: "B15D126", cantera: "D1", fecha: "2026-10-16", cantidad: 20, metros: 1, precioUsdM: 5.07, tc: 1535, montoUsd: 101.4, montoArs: 155_649,
};

// Un PNG mínimo válido de 1×1: al documento sólo le importa que sea una imagen.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64"
);
const IDS_DE_GRAFICOS = ["ton-por-metro", "toneladas", "costo-total", "composicion", "usd-por-ton"];

async function armar(opciones: { graficos?: string[]; conDatos?: boolean; acarreo?: boolean } = {}) {
  const informe = armarInforme(
    "2026-10-01", "2026-10-31",
    opciones.conDatos === false
      ? []
      : [voladura({ codigo: "V20D126", cantera: "D1" }), voladura({ codigo: "V05C126", cantera: "C1", toneladas: 416 })],
    opciones.conDatos === false ? [] : [bochon]
  );
  const base = armarInformeCompleto(informe, new Date("2026-11-11T15:00:00Z"));
  const completo = opciones.acarreo
    ? {
        ...base,
        acarreo: armarTablasDeAcarreo(
          [
            { fecha: "2026-10-10", tipo: "dolomita_d1", origen: "D1", toneladas: 8342.2 },
            { fecha: "2026-10-11", tipo: "caliza", origen: "L NEGRA", toneladas: 1213.5 },
            { fecha: "2026-10-12", tipo: "dolomita_d1", origen: null, toneladas: 18.2 },
            { fecha: "2026-10-13", tipo: null, origen: "C3", toneladas: 8.3 },
          ],
          [{ fecha: "2026-10-14", tipo: "pezucchi", cantidad: 63.66 }],
          "2026-10-01",
          "2026-10-31",
          "mes"
        ),
      }
    : base;
  // Cada gráfico con bytes propios: el .docx guarda una sola copia de las imágenes idénticas.
  const graficos = Object.fromEntries((opciones.graficos ?? IDS_DE_GRAFICOS).map((id) => [id, Buffer.concat([PNG, Buffer.from(id)])]));
  const buffer = await armarDocxDelInforme({ completo, graficos, vigencia: "11/11/2026" });
  const zip = await JSZip.loadAsync(buffer);
  const leer = async (ruta: string) => (await zip.file(ruta)?.async("string")) ?? "";
  const encabezados = Object.keys(zip.files).filter((f) => /^word\/header\d*\.xml$/.test(f));
  const pies = Object.keys(zip.files).filter((f) => /^word\/footer\d*\.xml$/.test(f));
  return {
    zip,
    cuerpo: await leer("word/document.xml"),
    encabezado: (await Promise.all(encabezados.map(leer))).join(""),
    pie: (await Promise.all(pies.map(leer))).join(""),
    imagenes: Object.keys(zip.files).filter((f) => f.startsWith("word/media/")),
  };
}

/** El texto de un XML de Word, sin etiquetas. */
const soloTexto = (xml: string) => xml.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("armarDocxDelInforme", () => {
  it("es un .docx de verdad: un zip con el documento adentro", async () => {
    const { zip, cuerpo } = await armar();
    expect(zip.file("word/document.xml")).not.toBeNull();
    expect(cuerpo).toContain("<w:document");
  });

  /** Los párrafos de la lista numerada de títulos, en orden: su texto y su nivel (0 = «1.», 1 = «3.1.»). */
  const titulosNumerados = (xml: string) =>
    [...xml.matchAll(/<w:p>(?:(?!<\/w:p>)[\s\S])*?<w:numPr>(?:(?!<\/w:p>)[\s\S])*?<\/w:p>/g)].map((m) => ({
      texto: soloTexto(m[0]).trim(),
      nivel: Number(/<w:ilvl w:val="(\d)"/.exec(m[0])?.[1]),
      en: m.index ?? 0,
    }));

  it("trae los títulos de sección del modelo, con su nivel, en orden", async () => {
    const { cuerpo } = await armar();
    const titulos = titulosNumerados(cuerpo);
    expect(titulos.map((t) => [t.texto, t.nivel])).toEqual([
      ["Introducción", 0],
      ["Resumen ejecutivo (KPIs Gerenciales)", 0],
      ["Detalles de operaciones", 0],
      ["Perforaciones", 1],
      ["Voladuras", 1],
      ["Resumen de costos por cantera.", 0],
      ["Conclusión", 0],
    ]);
    // El 3.3 está escrito a mano en el original, sin lista
    expect(soloTexto(cuerpo)).toContain("3.3 Bochones");
  });

  it("la numeración es «1.» para las secciones y «3.1.» para las subsecciones, como en el original", async () => {
    const { zip } = await armar();
    const numeracion = (await zip.file("word/numbering.xml")?.async("string")) ?? "";
    expect(numeracion).toContain('w:val="%1."');
    expect(numeracion).toContain('w:val="%1.%2."');
  });

  it("cada tabla va bajo su título", async () => {
    const { cuerpo } = await armar();
    const t = titulosNumerados(cuerpo);
    const en = (texto: string) => t.find((x) => x.texto === texto)!.en;
    const tabla = (n: number) => cuerpo.indexOf(`Tabla ${n}.`);
    expect(en("Resumen ejecutivo (KPIs Gerenciales)")).toBeLessThan(tabla(1));
    expect(en("Perforaciones")).toBeLessThan(tabla(2));
    expect(en("Voladuras")).toBeLessThan(tabla(3));
    expect(cuerpo.indexOf("3.3 Bochones")).toBeLessThan(tabla(4));
    expect(en("Resumen de costos por cantera.")).toBeLessThan(tabla(5));
  });

  it("no escribe ningún texto propio: los títulos van solos, sin introducción, leyendas ni conclusión", async () => {
    const { cuerpo } = await armar();
    const t = soloTexto(cuerpo);
    for (const prohibido of [
      "El presente informe", "Durante octubre", "Se registraron", "En el Gráfico", "Gráfico 1.", "se encuentra especificado",
      "Su objetivo es", "la operación se concentró",
    ]) {
      expect(t, prohibido).not.toContain(prohibido);
    }
  });

  it("calca las medidas del informe hecho a mano: A4, márgenes de una pulgada, Google Sans, bordes grises de 1 pt", async () => {
    const { cuerpo, encabezado, pie } = await armar();
    expect(cuerpo).toContain('w:w="11909"');
    expect(cuerpo).toContain('w:h="16834"');
    for (const lado of ["top", "bottom", "left", "right"]) expect(cuerpo).toContain(`w:${lado}="1440"`);
    expect(cuerpo).toContain('w:ascii="Google Sans"');
    expect(cuerpo).not.toContain("Montserrat");
    expect(cuerpo).toContain('w:color="CCCCCC"');
    // El ancho de cada tabla y la sangría con que sobresale del margen, como en el original
    for (const ancho of ["9825", "9930", "10050", "10080", "10125", "10395"]) expect(cuerpo).toContain(`w:w="${ancho}"`);
    expect(cuerpo).toContain('w:w="-435"');
    // Encabezado: 10230 de ancho, con las cuatro columnas del original; pie: 9600 corrido 270
    expect(encabezado).toContain('w:w="10230"');
    for (const col of ["2610", "1980", "2310", "3330"]) expect(encabezado).toContain(`w:w="${col}"`);
    expect(pie).toContain('w:w="9600"');
    expect(pie).toContain('w:w="-270"');
  });

  it("trae las seis tablas numeradas del 1 al 6, en orden, y los cinco gráficos", async () => {
    const { cuerpo, imagenes } = await armar();
    const t = soloTexto(cuerpo);
    const posiciones = [1, 2, 3, 4, 5, 6].map((i) => t.indexOf(`Tabla ${i}.`));
    expect(posiciones.every((p) => p >= 0)).toBe(true);
    expect([...posiciones].sort((a, b) => a - b)).toEqual(posiciones);
    expect(imagenes).toHaveLength(6); // el logo y los cinco gráficos
  });

  it("la tabla de consumos de la planilla no va: el informe en papel no la tiene", async () => {
    const { cuerpo } = await armar();
    expect(soloTexto(cuerpo)).not.toContain("CONSUMOS DEL MES");
  });

  it("las tablas llevan los colores de la planilla: verde y ámbar", async () => {
    const { cuerpo } = await armar();
    expect(cuerpo).toContain('w:fill="1E7D34"');
    expect(cuerpo).toContain('w:fill="E8A020"');
    expect(cuerpo).toContain('w:fill="F0F8F4"'); // la cebra verde clara
  });

  it("el encabezado lleva el título, la vigencia y «Página X de Y» como campos, para que Google numere cada hoja", async () => {
    const { encabezado } = await armar();
    const t = soloTexto(encabezado);
    expect(t).toContain("INFORME DE CANTERA - OCTUBRE 2026");
    expect(t).toContain("Vigencia 11/11/2026");
    expect(t).toContain("Rev. 00");
    expect(t).toContain("Área - Cantera");
    expect(encabezado).toMatch(/PAGE/);
    expect(encabezado).toMatch(/NUMPAGES/);
  });

  it("el pie tiene las tres firmas", async () => {
    const { pie } = await armar();
    const t = soloTexto(pie);
    for (const firma of ["Elaboró", "Revisó", "Aprobó"]) expect(t).toContain(firma);
  });

  it("las imágenes son el logo más los cinco gráficos", async () => {
    const { imagenes, zip } = await armar();
    expect(imagenes).toHaveLength(6);
    // El logo viaja tal cual está embebido en el módulo
    const logo = Buffer.from(LOGO_BASE64, "base64");
    const contenidos = await Promise.all(imagenes.map(async (f) => zip.file(f)!.async("nodebuffer")));
    expect(contenidos.some((c) => c.equals(logo))).toBe(true);
  });

  it("un gráfico que no llegó se saltea, sin dejar nada en su lugar", async () => {
    const { imagenes } = await armar({ graficos: ["toneladas", "costo-total", "composicion", "usd-por-ton"] });
    expect(imagenes).toHaveLength(5); // logo + 4
  });

  it("sin ningún gráfico el informe sale igual, con sus tablas", async () => {
    const { cuerpo, imagenes } = await armar({ graficos: [] });
    expect(imagenes).toHaveLength(1); // el logo
    expect(soloTexto(cuerpo)).toContain("Tabla 6.");
  });

  it("los códigos y las cifras de las tablas están, con el formato de la planilla", async () => {
    const { cuerpo } = await armar();
    const t = soloTexto(cuerpo);
    expect(t).toContain("V20D126");
    expect(t).toContain("16/10/2026");
    expect(t).toContain("B15D126");
  });

  it("un período sin datos no se cae: las tablas dicen que no hay nada", async () => {
    const { cuerpo } = await armar({ conDatos: false, graficos: [] });
    expect(soloTexto(cuerpo)).toContain("Sin datos en el período seleccionado.");
  });

  describe("con el acarreo", () => {
    it("agrega la sección «Acarreo» con la Tabla 7, antes de la conclusión", async () => {
      const { cuerpo } = await armar({ acarreo: true });
      const t = soloTexto(cuerpo);
      expect(t).toContain("Tabla 7. Toneladas acarreadas en el mes, por tipo de material.");
      expect(t.indexOf("Tabla 6.")).toBeLessThan(t.indexOf("Tabla 7."));
      expect(t.indexOf("Tabla 7.")).toBeLessThan(t.lastIndexOf("Conclusión"));
      const titulos = [...cuerpo.matchAll(/<w:p>(?:(?!<\/w:p>)[\s\S])*?<w:numPr>(?:(?!<\/w:p>)[\s\S])*?<\/w:p>/g)].map((m) => soloTexto(m[0]).trim());
      expect(titulos).toEqual([
        "Introducción", "Resumen ejecutivo (KPIs Gerenciales)", "Detalles de operaciones", "Perforaciones", "Voladuras",
        "Resumen de costos por cantera.", "Acarreo", "Conclusión",
      ]);
    });

    it("es una sola tabla de acarreo: ni la de orígenes ni la matriz", async () => {
      const t = soloTexto((await armar({ acarreo: true })).cuerpo);
      expect(t).not.toContain("Tabla 8.");
      expect(t).not.toContain("Tabla 9.");
      expect(t).not.toContain("por origen");
    });

    it("las cifras de acarreo están en la tabla, con las variantes por origen", async () => {
      const t = soloTexto((await armar({ acarreo: true })).cuerpo);
      expect(t).toContain("8.360,4"); // Dolomita D1: 8.342,2 de D1 más 18,2 sin origen, que ya no abre una fila aparte
      expect(t).toContain("63,7"); // Caliza (Pezucchi), cargada a mano
      expect(t).toContain("Caliza de Loma Negra");
      expect(t).toContain("TOTAL ACARREADO");
    });

    it("sólo la advertencia de datos dudosos viaja al Doc; la aclaración no", async () => {
      const t = soloTexto((await armar({ acarreo: true })).cuerpo);
      expect(t).toContain("8,3 t de pesadas no tienen tipo de material cargado"); // advertencia
      expect(t).not.toContain("Pezucchi incluye"); // aclaración: queda en pantalla
    });

    it("sin las tablas de acarreo no hay sección ni título suelto", async () => {
      const t = soloTexto((await armar()).cuerpo);
      expect(t).not.toContain("Acarreo");
      expect(t).not.toContain("Tabla 7.");
    });
  });
});
