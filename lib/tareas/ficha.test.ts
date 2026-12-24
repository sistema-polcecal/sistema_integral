import { describe, expect, it } from "vitest";
import {
  cuerpoDelAlta,
  cuerpoDelCambio,
  loQueFalta,
  loQueAbre,
  seBorraElMotivo,
  valoresDeLaFicha,
  type TareaCompleta,
} from "./ficha";
import { esquemaDeAlta, esquemaDeCambio } from "./pedido";

const PERSONA = "0b7a1c9e-2d4f-4a1b-9c3d-5e6f7a8b9c0d";
const OTRA = "1c8b2d0f-3e5a-4b2c-8d4e-6f7a8b9c0d1e";

function tarea(mas: Partial<TareaCompleta> = {}): TareaCompleta {
  return {
    id: "t1",
    numero: 1,
    titulo: "Ordenar el pañol",
    descripcion: null,
    estado: "PARA_HACER",
    area: "compras",
    responsable_id: PERSONA,
    creado_por: OTRA,
    vence: null,
    cerrada_el: null,
    motivo_cancelacion: null,
    responsable: { nombre: "Ana", apellido: "Paz" },
    autor: null,
    pasos: [],
    ...mas,
  };
}

const completos = () => ({
  ...valoresDeLaFicha(null),
  titulo: "Mudar el pañol",
  area: "compras",
  responsable_id: PERSONA,
});

describe("la ficha", () => {
  it("no deja guardar sin responsable", () => {
    expect(loQueFalta({ ...completos(), responsable_id: "" })).toEqual(["Falta elegir quién la hace."]);
  });

  it("dice todo lo que falta junto", () => {
    expect(loQueFalta(valoresDeLaFicha(null))).toHaveLength(3);
    expect(loQueFalta(completos())).toEqual([]);
  });

  it("pide el motivo al cancelar", () => {
    const cancelada = { ...completos(), estado: "CANCELADA" as const, motivo_cancelacion: "   " };
    expect(loQueFalta(cancelada)).toEqual(["Para cancelar una tarea hay que escribir el motivo."]);
    expect(loQueFalta({ ...cancelada, motivo_cancelacion: "Se compró hecho" })).toEqual([]);
  });

  it("se abre sola con ?tarea=<id>", () => {
    const listas = [tarea()];
    const leidas = { cargando: false, error: "" };
    expect(loQueAbre("t1", listas, leidas)).toBe("ficha");
    expect(loQueAbre(null, listas, leidas)).toBe("nada");
  });

  it("dice que el id del enlace ya no está, pero sólo si pudo leer", () => {
    expect(loQueAbre("otra", [tarea()], { cargando: false, error: "" })).toBe("no-esta");
    expect(loQueAbre("otra", [], { cargando: true, error: "" })).toBe("esperando");
    expect(loQueAbre("otra", [], { cargando: false, error: "sin conexión" })).toBe("esperando");
  });
});

describe("lo que manda la ficha", () => {
  it("el alta pasa el esquema de la ruta, con los vacíos en null", () => {
    const cuerpo = cuerpoDelAlta(completos());
    expect(cuerpo).toMatchObject({ descripcion: null, vence: null, estado: "PARA_HACER" });
    expect(cuerpo).not.toHaveProperty("motivo_cancelacion");
    expect(esquemaDeAlta.safeParse(cuerpo).success).toBe(true);
  });

  it("sin cambios no manda nada, ni por un espacio de más", () => {
    const antes = valoresDeLaFicha(tarea());
    expect(cuerpoDelCambio(antes, { ...antes, titulo: "Ordenar el pañol " })).toEqual({});
  });

  it("manda sólo lo que cambió", () => {
    const antes = valoresDeLaFicha(tarea({ vence: "2026-12-30" }));
    const cuerpo = cuerpoDelCambio(antes, { ...antes, vence: "" });
    expect(cuerpo).toEqual({ vence: null });
    expect(esquemaDeCambio.safeParse(cuerpo).success).toBe(true);
  });

  // La ruta rechaza `responsable_id: null`, y la huérfana lo tiene así.
  it("nunca manda un responsable vacío", () => {
    const huerfana = valoresDeLaFicha(tarea({ responsable_id: null, responsable: null }));
    expect(cuerpoDelCambio(huerfana, { ...huerfana, titulo: "Otro" })).toEqual({ titulo: "Otro" });
    expect(cuerpoDelCambio(huerfana, { ...huerfana, responsable_id: OTRA })).toEqual({ responsable_id: OTRA });
  });

  it("manda el motivo sólo si queda cancelada", () => {
    const antes = valoresDeLaFicha(tarea());
    const escrito = { ...antes, motivo_cancelacion: "Ya no va" };
    expect(cuerpoDelCambio(antes, escrito)).toEqual({});
    expect(cuerpoDelCambio(antes, { ...escrito, estado: "CANCELADA" })).toEqual({
      estado: "CANCELADA",
      motivo_cancelacion: "Ya no va",
    });
  });

  it("avisa que reabrir una cancelada borra su motivo", () => {
    const cancelada = tarea({ estado: "CANCELADA", motivo_cancelacion: "Ya no va" });
    expect(seBorraElMotivo(cancelada, "EN_CURSO")).toBe("Ya no va");
    expect(seBorraElMotivo(cancelada, "CANCELADA")).toBeNull();
    expect(seBorraElMotivo(tarea(), "EN_CURSO")).toBeNull();
  });
});
