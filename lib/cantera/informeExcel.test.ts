import { describe, it, expect } from "vitest";
import ExcelJS from "exceljs";
import JSZip from "jszip";
import { armarInforme, type VoladuraParaInforme } from "./informe";
import { armarInformeCompleto } from "./informeTablas";
import { armarExcelDelInforme } from "./informeExcel";
import { letraDeColumna } from "./graficosExcel";

const base: VoladuraParaInforme = {
  codigo: "V07C126", cantera: "C1",
  perfFin: "2026-11-06", perfPozos: 6, perfMetros: 33, perfMontoUsd: 422.73, perfMontoArs: 663686, perfTc: 1570,
  volFecha: "2026-11-06", volTc: 1570, volMetros: 33, volPozos: 6, toneladas: 311.85,
  consumos: [{ tipo: "detonador", cantidad: 50, precio_usd: 4.24, insumo: "Emulex" }],
};

async function excelDe(voladuras: VoladuraParaInforme[]) {
  const completo = armarInformeCompleto(armarInforme("2026-11-01", "2026-11-31", voladuras, []));
  return { completo, buffer: await armarExcelDelInforme(completo) };
}

describe("letraDeColumna", () => {
  it("1 → A, 14 → N, 27 → AA", () => {
    expect([1, 14, 18, 26, 27].map(letraDeColumna)).toEqual(["A", "N", "R", "Z", "AA"]);
  });
});

describe("armarExcelDelInforme", () => {
  it("lleva los seis gráficos nativos, con sus partes registradas", async () => {
    const { buffer } = await excelDe([base, { ...base, codigo: "V22D126", cantera: "D1" }]);
    const zip = await JSZip.loadAsync(buffer);

    for (let i = 1; i <= 6; i++) expect(zip.file(`xl/charts/chart${i}.xml`)).not.toBeNull();
    expect(zip.file("xl/charts/chart7.xml")).toBeNull();
    expect(zip.file("xl/drawings/drawing1.xml")).not.toBeNull();

    const tipos = await zip.file("[Content_Types].xml")!.async("string");
    expect(tipos).toContain('PartName="/xl/drawings/drawing1.xml"');
    expect(tipos.match(/drawingml\.chart\+xml/g)).toHaveLength(6);

    const hoja = await zip.file("xl/worksheets/sheet1.xml")!.async("string");
    expect(hoja).toMatch(/<drawing r:id="rIdDibujo1"\/><\/worksheet>$/);
    expect(await zip.file("xl/worksheets/_rels/sheet1.xml.rels")!.async("string")).toContain("../drawings/drawing1.xml");
  });

  it("cada gráfico lee de los bloques de datos de la hoja, con comillas por el espacio del nombre", async () => {
    const { buffer } = await excelDe([base]);
    const zip = await JSZip.loadAsync(buffer);
    const torta = await zip.file("xl/charts/chart1.xml")!.async("string");
    expect(torta).toContain("<c:pieChart>");
    expect(torta).toContain("'INFORME NOVIEMBRE 2026'!$N$3:$N$3");
    const apilado = await zip.file("xl/charts/chart3.xml")!.async("string");
    expect(apilado).toContain('<c:grouping val="stacked"/>');
    expect(apilado.match(/<c:ser>/g)).toHaveLength(4);
    // en una columna apilada no existe "afuera": outEnd haría que Excel rechace el archivo
    expect(apilado).not.toContain('val="outEnd"');
    const barras = await zip.file("xl/charts/chart2.xml")!.async("string");
    expect(barras).toContain('<c:barDir val="bar"/>');
    expect(barras).toContain('val="outEnd"');
  });

  it("el archivo se vuelve a leer: la hoja se llama como en la planilla, con los números como números", async () => {
    const { buffer } = await excelDe([base]);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as unknown as ArrayBuffer);
    const ws = wb.worksheets[0];
    expect(ws.name).toBe("INFORME NOVIEMBRE 2026");
    expect(ws.getCell("A1").value).toBe("INFORME MENSUAL DE CANTERAS — NOVIEMBRE 2026");
    // fila 4: título de la Tabla 2 · fila 5: encabezado · fila 6: primer renglón
    expect(ws.getCell("A4").value).toBe("Tabla 2. Perforaciones que se ejecutaron en el mes");
    expect(ws.getCell("A6").value).toBe("V07C126");
    expect(ws.getCell("C6").value).toEqual(new Date(Date.UTC(2026, 10, 6)));
    expect(ws.getCell("H6").value).toBeCloseTo(422.73, 6);
    expect(typeof ws.getCell("I6").value).toBe("number");
    expect(ws.getCell("A7").value).toBe("TOTALES");
    // el bloque de datos del primer gráfico, en la columna N
    expect(ws.getCell("N2").value).toBe("Cantera");
    expect(ws.getCell("N3").value).toBe("C1");
  });

  it("sin actividad sale igual, sin gráficos y sin romperse", async () => {
    const completo = armarInformeCompleto(armarInforme("2026-01-01", "2026-01-31", [base], []));
    const buffer = await armarExcelDelInforme(completo);
    const zip = await JSZip.loadAsync(buffer);
    expect(zip.file("xl/charts/chart1.xml")).toBeNull();
    expect(zip.file("xl/drawings/drawing1.xml")).toBeNull();
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as unknown as ArrayBuffer);
    expect(wb.worksheets[0].getCell("A5").value).toBe("Sin datos en el período seleccionado.");
  });
});
