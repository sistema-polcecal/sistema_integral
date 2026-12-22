import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { MODULOS_ORDEN } from "./access";

/**
 * Lee el SQL de la migración de tareas, como `safariEnElTelefono.test.ts` lee
 * `app/globals.css`.
 *
 * Desde acá no se puede correr DDL —las migraciones las pega una persona en el
 * editor de Supabase—, así que lo que se fija son los invariantes que este repo
 * ya pagó caros cuando faltaron, y que ninguno de ellos da error al escribirlos.
 */

const carpeta = join(process.cwd(), "supabase/migrations");
const archivos = readdirSync(carpeta).filter((a) => a.endsWith("_tareas_entre_areas.sql"));

// Sin los comentarios: nombran `auth.uid()`, `on delete cascade` y los tipos al
// explicar cada decisión, y el test se aprobaría leyendo su propia explicación.
const sql = archivos
  .map((a) => readFileSync(join(carpeta, a), "utf8"))
  .join("\n")
  .replace(/--.*$/gm, "");

const policies = [...sql.matchAll(/create\s+policy\s+\w+\s+on\s+(\w+)\s+for\s+(\w+)([^;]*);/gi)].map(
  ([, tabla, verbo, cuerpo]) => ({ tabla, verbo: verbo.toLowerCase(), cuerpo }),
);
const laPolicy = (tabla: string, verbo: string) =>
  policies.find((p) => p.tabla === tabla && p.verbo === verbo);

/** Los valores de un `check (columna in ('a', 'b'))`. */
const valoresDelCheck = (columna: string) => {
  const lista = sql.match(new RegExp(`check\\s*\\(\\s*${columna}\\s+in\\s*\\(([^)]*)\\)`, "i"));
  return [...(lista?.[1] ?? "").matchAll(/'([^']*)'/g)].map(([, v]) => v);
};

describe("la migración de tareas", () => {
  it("existe y es una sola", () => {
    expect(archivos).toHaveLength(1);
  });

  it("prende RLS en las dos tablas", () => {
    for (const tabla of ["tareas", "tareas_pasos"]) {
      expect(sql).toMatch(new RegExp(`alter table ${tabla} enable row level security`, "i"));
    }
  });

  it("envuelve cada llamada a una función en un select", () => {
    // Sin esto la de abajo pasaría sin mirar nada.
    expect(policies.length).toBeGreaterThan(0);
    for (const { tabla, verbo, cuerpo } of policies) {
      const sinEnvueltas = cuerpo.replace(/\(\s*select\s+[\w.]+\(\s*\)\s*\)/gi, "");
      expect(sinEnvueltas, `${tabla}/${verbo} llama a una función pelada`).not.toMatch(/\w\(\s*\)/);
    }
  });

  it("deja leer, crear y corregir a cualquiera con sesión", () => {
    for (const tabla of ["tareas", "tareas_pasos"]) {
      for (const verbo of ["select", "insert", "update"]) {
        const cuerpo = laPolicy(tabla, verbo)?.cuerpo;
        expect(cuerpo, `falta ${tabla}/${verbo}`).toMatch(/to\s+authenticated/i);
        expect(cuerpo).toMatch(/\(\s*true\s*\)/i);
      }
    }
  });

  it("sólo quien creó una tarjeta la puede borrar", () => {
    expect(laPolicy("tareas", "delete")?.cuerpo).toMatch(
      /using\s*\(\s*creado_por\s*=\s*\(\s*select\s+auth\.uid\(\)\s*\)\s*\)/i,
    );
  });

  it("deja sacar un paso: sin policy, el delete no borra nada y no avisa", () => {
    expect(laPolicy("tareas_pasos", "delete")?.cuerpo).toMatch(/to\s+authenticated/i);
  });

  it("ensancha el check de entidad_tipo de mensajes con 'tarea'", () => {
    expect(valoresDelCheck("entidad_tipo")).toEqual([
      "orden_trabajo",
      "requerimiento",
      "condicion_insegura",
      "tarea",
    ]);
  });

  it("no deja a mensajes sin su check", () => {
    // Un `drop` suelto dejaría pegar un hilo a cualquier cosa, y la policy de
    // `mensajes` abre su `else` contando con que este check no deja.
    expect(sql).toMatch(
      /alter table mensajes\s+drop constraint if exists mensajes_entidad_tipo_check\s*;/i,
    );
    expect(sql).toMatch(
      /alter table mensajes\s+add constraint mensajes_entidad_tipo_check\s+check/i,
    );
  });

  it("borra los pasos con su tarea y no al revés", () => {
    expect(sql).toMatch(/tarea_id\s+uuid not null references tareas\s*\(id\) on delete cascade/i);
    for (const columna of ["responsable_id", "creado_por"]) {
      expect(sql).toMatch(
        new RegExp(`${columna}\\s+uuid references usuarios\\s*\\(id\\) on delete set null`, "i"),
      );
    }
  });

  it("guarda el estado como texto con los cinco valores", () => {
    expect(valoresDelCheck("estado")).toEqual([
      "PARA_HACER",
      "EN_CURSO",
      "ESPERANDO",
      "HECHA",
      "CANCELADA",
    ]);
    expect(sql).not.toMatch(/create type/i);
  });

  it("acepta como área los módulos del sistema y ninguno más", () => {
    // Si se agrega un módulo esto falla, y está bien que falle: el `check` de la
    // base no lo conoce hasta que otra migración lo ensanche.
    expect([...valoresDelCheck("area")].sort()).toEqual([...MODULOS_ORDEN].sort());
  });
});
