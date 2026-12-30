import { describe, it, expect } from "vitest";
import {
  actividadDeLaFicha, clienteParaElLimitado, clientesDeEsasFilas, contactoParaElLimitado,
  oportunidadDeLaFicha, oportunidadDelEmbudo, pendienteParaElLimitado, ultimaFechaPorCliente,
  usuariosQueSeNombran,
} from "./recortes";

/** Lo que no le viaja al navegador de un permiso limitado a secciones. Lo que llega es el JSON. */

const sinSecretos = (v: unknown) => expect(JSON.stringify(v)).not.toContain("SECRETO");

const OPORTUNIDAD = {
  id: "o1", numero: 7, cliente_id: "c1", titulo: "Filler", producto_id: "SECRETO", toneladas_estimadas: 30,
  monto_estimado: 1000, moneda: "USD", etapa: "cotizada", vendedor_id: "u1", fecha_estimada_cierre: "2027-01-10",
  cerrada_el: null, motivo_perdida: null, notas: "SECRETO",
};

const ACTIVIDAD = {
  id: "a1", cliente_id: "c1", contacto_id: "SECRETO", oportunidad_id: "SECRETO", tipo: "llamado", fecha: "2026-12-01",
  resumen: "pidió precio", proximo_paso: "mandarlo", proximo_paso_el: "2026-12-05", cumplido_el: null,
  hecha_por: "u1", creada_en: "SECRETO",
};

describe("recortes para el limitado", () => {
  it("del cliente queda lo que dibujan la lista y la ficha", () => {
    const visible = {
      id: "c1", razon_social: "Cal SRL", nombre_fantasia: "Cal", cuit: "30", estado: "activo", vendedor_id: "u1",
      localidad: "Olavarría", provincia: "BA", rubro: "cal", telefono: "1", email: "a@b", notas: "se ven",
    };
    const c = clienteParaElLimitado({
      ...visible, numero: 9, sitio_web: "SECRETO", origen: "SECRETO", creado_en: "SECRETO", creado_por: "SECRETO",
    } as Parameters<typeof clienteParaElLimitado>[0]);
    sinSecretos(c);
    expect(c).toEqual(visible);
  });

  it("del contacto se van las notas", () => {
    const visible = { id: "k1", nombre: "Ana", cargo: "Compras", telefono: "1", email: "a@b", es_principal: true, activo: true };
    expect(contactoParaElLimitado({ ...visible, notas: "SECRETO" } as typeof visible)).toEqual(visible);
  });

  it("de la oportunidad se van el producto y las notas, en el embudo y en la ficha", () => {
    const embudo = oportunidadDelEmbudo(OPORTUNIDAD);
    sinSecretos(embudo);
    expect(embudo).toEqual({
      id: "o1", cliente_id: "c1", titulo: "Filler", toneladas_estimadas: 30, monto_estimado: 1000, moneda: "USD",
      etapa: "cotizada", vendedor_id: "u1", fecha_estimada_cierre: "2027-01-10", cerrada_el: null, motivo_perdida: null,
    });
    const ficha = oportunidadDeLaFicha(OPORTUNIDAD);
    sinSecretos(ficha);
    expect(ficha).toEqual({
      id: "o1", numero: 7, titulo: "Filler", toneladas_estimadas: 30, monto_estimado: 1000, moneda: "USD",
      etapa: "cotizada", fecha_estimada_cierre: "2027-01-10", motivo_perdida: null,
    });
  });

  it("de la actividad se van con quién y sobre qué oportunidad", () => {
    const comun = {
      id: "a1", tipo: "llamado", fecha: "2026-12-01", resumen: "pidió precio", proximo_paso: "mandarlo",
      proximo_paso_el: "2026-12-05", cumplido_el: null, hecha_por: "u1",
    };
    expect(pendienteParaElLimitado(ACTIVIDAD)).toEqual({ ...comun, cliente_id: "c1" });
    expect(actividadDeLaFicha(ACTIVIDAD)).toEqual(comun);
  });

  it("una sola fecha por cliente, la última", () => {
    const actividades = [
      { cliente_id: "c1", fecha: "2026-12-01", hecha_por: "SECRETO" },
      { cliente_id: "c1", fecha: "2026-12-09", hecha_por: "SECRETO" },
      { cliente_id: "c2", fecha: "2026-11-01", hecha_por: "SECRETO" },
    ];
    expect(ultimaFechaPorCliente(actividades)).toEqual([
      { cliente_id: "c1", fecha: "2026-12-09" },
      { cliente_id: "c2", fecha: "2026-11-01" },
    ]);
  });

  it("sólo los clientes de las filas", () => {
    const clientes = [{ id: "c1", razon_social: "Uno" }, { id: "c2", razon_social: "SECRETO" }];
    expect(clientesDeEsasFilas(clientes, [{ cliente_id: "c1" }])).toEqual([{ id: "c1", razon_social: "Uno" }]);
  });

  it("de los usuarios, sólo los que la pantalla nombra, y sin decir quién está de baja", () => {
    const usuarios = [
      { id: "u1", nombre: "Ana", activo: false },
      { id: "u2", nombre: "Beto", activo: true },
      { id: "u3", nombre: "SECRETO", activo: true },
    ];
    expect(usuariosQueSeNombran(usuarios, ["u1", null])).toEqual([{ id: "u1", nombre: "Ana", activo: true }]);
    expect(usuariosQueSeNombran(usuarios, ["u1", "u2", undefined]).map((u) => u.id)).toEqual(["u1", "u2"]);
  });
});
