import { describe, it, expect } from "vitest";
import {
  rutaDeLaPagina,
  parametrosDe,
  origenDe,
  armarRuta,
  mesAnterior,
  esEscritura,
  evaluar,
  cartelesDeError,
  declaracionesHuerfanas,
  DE_DONDE_SALE,
  HOJAS_DE_IMPRESION,
  REDIRECCIONES_ESPERADAS,
  SIN_SESION,
  TOLERANCIA_PX,
  type Medicion,
} from "./recorridoDePantallas";

describe("rutaDeLaPagina", () => {
  it("saca el grupo de rutas, que no forma parte de la url", () => {
    expect(rutaDeLaPagina("app/(app)/rrhh/empleados/page.tsx")).toBe("/rrhh/empleados");
  });

  it("el inicio es la barra sola", () => {
    expect(rutaDeLaPagina("app/(app)/page.tsx")).toBe("/");
  });

  it("deja los parámetros como están: los llena otro", () => {
    expect(rutaDeLaPagina("app/(app)/produccion/parte/[fecha]/[turno]/page.tsx")).toBe(
      "/produccion/parte/[fecha]/[turno]"
    );
  });

  it("las que viven fuera del grupo", () => {
    expect(rutaDeLaPagina("app/login/page.tsx")).toBe("/login");
  });

  // En Windows `readdirSync` + `join` arma la ruta con la otra barra.
  it("acepta la barra de Windows", () => {
    expect(rutaDeLaPagina("app\\(app)\\rrhh\\empleados\\[id]\\page.tsx")).toBe("/rrhh/empleados/[id]");
  });
});

describe("parametrosDe", () => {
  it("los nombra en orden", () => {
    expect(parametrosDe("/produccion/parte/[fecha]/[turno]")).toEqual(["fecha", "turno"]);
  });

  it("una ruta fija no tiene ninguno", () => {
    expect(parametrosDe("/rrhh/empleados")).toEqual([]);
  });
});

describe("origenDe", () => {
  it("encuentra el declarado", () => {
    expect(origenDe("/rrhh/empleados/[id]")?.clave).toBe("/rrhh/empleados/[id]");
  });

  /*
   * La ficha del equipo y su checklist comparten el id: se declara una vez, en
   * la ruta que introduce el parámetro, y lo que cuelga lo hereda.
   */
  it("lo que cuelga de una ruta declarada usa el mismo origen", () => {
    expect(origenDe("/mantenimiento/equipos/[id]/checklist")?.clave).toBe("/mantenimiento/equipos/[id]");
    expect(origenDe("/mantenimiento/planificacion/[id]/parte-diario")?.clave).toBe(
      "/mantenimiento/planificacion/[id]"
    );
  });

  // Que se parezca no alcanza: `/rrhh/empleados/[id]` no es prefijo de ruta de
  // `/rrhh/empleados-viejos/[id]`.
  it("el prefijo se mide por segmento entero", () => {
    expect(origenDe("/rrhh/empleados/[id]-otra/cosa")).toBeNull();
  });

  it("una pantalla con parámetro que nadie declaró no tiene origen", () => {
    expect(origenDe("/modulo-nuevo/[id]")).toBeNull();
  });
});

describe("armarRuta", () => {
  it("pone cada valor en su lugar", () => {
    expect(armarRuta("/produccion/parte/[fecha]/[turno]", { fecha: "2026-12-22", turno: "4_12" })).toBe(
      "/produccion/parte/2026-12-22/4_12"
    );
  });

  // Un código de voladura es texto de una persona: puede traer una barra.
  it("escapa lo que rompería la url", () => {
    expect(armarRuta("/cantera/voladuras/[codigo]", { codigo: "V 23/D" })).toBe("/cantera/voladuras/V%2023%2FD");
  });

  it("si falta un valor no inventa la ruta", () => {
    expect(armarRuta("/produccion/parte/[fecha]/[turno]", { fecha: "2026-12-22" })).toBeNull();
  });
});

describe("mesAnterior", () => {
  it("el mes cerrado, que es el que tiene informe", () => {
    expect(mesAnterior("2026-12-27")).toBe("2026-11");
  });

  it("en enero vuelve al diciembre del año anterior", () => {
    expect(mesAnterior("2027-01-03")).toBe("2026-12");
  });
});

describe("esEscritura", () => {
  it("leer no es escribir", () => {
    expect(esEscritura("GET", "http://localhost:3111/api/compras/requerimientos")).toBe(false);
    expect(esEscritura("head", "http://localhost:3111/logo.png")).toBe(false);
    expect(esEscritura("OPTIONS", "https://x.supabase.co/rest/v1/usuarios")).toBe(false);
  });

  it("todo lo demás sí, vaya adonde vaya", () => {
    expect(esEscritura("POST", "http://localhost:3111/api/compras/requerimientos")).toBe(true);
    expect(esEscritura("PATCH", "https://x.supabase.co/rest/v1/usuarios?id=eq.1")).toBe(true);
    expect(esEscritura("DELETE", "http://localhost:3111/api/rrhh/ausencias/1")).toBe(true);
  });

  /*
   * Renovar la sesión es un POST y no toca un dato. Sin dejarlo pasar, una
   * corrida larga se queda sin sesión a la mitad y todo lo que sigue da 401.
   */
  it("renovar la sesión pasa", () => {
    expect(esEscritura("POST", "https://x.supabase.co/auth/v1/token?grant_type=refresh_token")).toBe(false);
  });

  // Lo que pasa es renovar, no todo `/auth/v1/`: cambiar la clave también vive ahí.
  it("el resto de auth no", () => {
    expect(esEscritura("PUT", "https://x.supabase.co/auth/v1/user")).toBe(true);
    expect(esEscritura("POST", "https://x.supabase.co/auth/v1/logout")).toBe(true);
  });
});

/*
 * Las frases son las que salieron en la corrida del 27/12/2026 contra la base
 * real, tal cual las dibuja cada pantalla.
 */
describe("cartelesDeError", () => {
  it("un cartel arranca con mayúscula", () => {
    expect(cartelesDeError("Desde Hasta Ver No se pudo leer la contabilidad. Probá de nuevo")).toEqual([
      "Desde Hasta Ver No se pudo leer la contabilidad",
    ]);
    expect(cartelesDeError("No se pudo armar la hoja")).toHaveLength(1);
  });

  it("la misma frase en minúscula es prosa, y no es un error", () => {
    expect(cartelesDeError("Un mes sin línea es un mes que no se pudo medir, no uno sin fallas")).toEqual([]);
    expect(cartelesDeError("MTBF > 364 d no falló en lo que se observó")).toEqual([]);
    expect(
      cartelesDeError("39 pesada(s) de este mes tienen un fletero que no se pudo reconocer — no entran en ningún total")
    ).toEqual([]);
  });

  it("un valor que llegó roto a la pantalla", () => {
    expect(cartelesDeError("Total: NaN kg")).toHaveLength(1);
    expect(cartelesDeError("Vence el Invalid Date")).toHaveLength(1);
    expect(cartelesDeError("Proveedor: [object Object]")).toHaveLength(1);
    expect(cartelesDeError("Sector: undefined")).toHaveLength(1);
  });

  // Que la palabra esté adentro de otra no cuenta.
  it("no confunde un pedazo de palabra", () => {
    expect(cartelesDeError("BaNaNa · indefinido")).toEqual([]);
  });

  it("el mismo cartel repetido se dice una vez", () => {
    expect(cartelesDeError("No se pudo leer Odoo | No se pudo leer Odoo")).toHaveLength(1);
  });
});

describe("declaracionesHuerfanas", () => {
  const todas = [
    ...Object.keys(DE_DONDE_SALE),
    ...HOJAS_DE_IMPRESION,
    ...Object.keys(REDIRECCIONES_ESPERADAS),
    ...SIN_SESION,
  ];

  it("con todas las pantallas en su lugar no hay ninguna", () => {
    expect(declaracionesHuerfanas(todas)).toEqual([]);
  });

  it("una hoja de impresión que se borró queda dicha", () => {
    const sinUna = todas.filter((p) => p !== "/rrhh/empleados/[id]/imprimir");
    expect(declaracionesHuerfanas(sinUna)).toEqual([
      "HOJAS_DE_IMPRESION nombra /rrhh/empleados/[id]/imprimir, que ya no es una pantalla",
    ]);
  });

  /*
   * El caso real: `/remises/hoja-ruta/[id]` no tiene pantalla propia, sólo su
   * impreso. La primera corrida lo marcó como huérfano y no lo era.
   */
  it("al origen de un parámetro le alcanza con que algo cuelgue de él", () => {
    const sinLaFicha = todas.filter((p) => p !== "/remises/hoja-ruta/[id]");
    expect(sinLaFicha).toContain("/remises/hoja-ruta/[id]/imprimir");
    expect(declaracionesHuerfanas(sinLaFicha)).toEqual([]);
  });

  it("pero si no cuelga nada, sí", () => {
    const sinNada = todas.filter((p) => !p.startsWith("/remises/hoja-ruta/[id]"));
    expect(declaracionesHuerfanas(sinNada).some((h) => h.startsWith("DE_DONDE_SALE nombra /remises/hoja-ruta/[id]"))).toBe(true);
  });
});

describe("evaluar", () => {
  const limpia: Medicion = {
    patron: "/rrhh/feriados",
    ruta: "/rrhh/feriados",
    estado: 200,
    quedoEn: "/rrhh/feriados",
    sobra: 0,
    afuera: [],
    problemas: [],
    escrituras: [],
    enPantalla: [],
    ms: 900,
  };

  it("una pantalla que abre y entra está bien", () => {
    expect(evaluar(limpia, "admin")).toEqual({ nivel: "bien", motivos: [] });
  });

  /*
   * El caso real del 27/12/2026: como administrador, el botón «Agregar» de
   * feriados quedaba 130 px afuera de un teléfono de 375.
   */
  it("lo que se sale de costado rompe, y dice qué es lo que se sale", () => {
    const v = evaluar(
      { ...limpia, sobra: 130, afuera: [{ que: "button.btn-primary", hasta: 505, texto: "Agregar" }] },
      "admin"
    );
    expect(v.nivel).toBe("rompe");
    expect(v.motivos[0]).toContain("130 px");
    expect(v.motivos[0]).toContain("Agregar");
  });

  // El redondeo de un borde deja 1 ó 2 px que nadie ve ni puede arrastrar.
  it("la tolerancia no es desborde", () => {
    expect(evaluar({ ...limpia, sobra: TOLERANCIA_PX }, "admin").nivel).toBe("bien");
    expect(evaluar({ ...limpia, sobra: TOLERANCIA_PX + 1 }, "admin").nivel).toBe("rompe");
  });

  // Una hoja A4 se sale de un teléfono a propósito: es para el papel.
  it("una hoja de impresión puede salirse", () => {
    const hoja: Medicion = {
      ...limpia,
      patron: "/rrhh/empleados/[id]/imprimir",
      ruta: "/rrhh/empleados/abc/imprimir",
      quedoEn: "/rrhh/empleados/abc/imprimir",
      sobra: 420,
    };
    expect(evaluar(hoja, "admin").nivel).toBe("bien");
  });

  it("un 500 rompe", () => {
    const v = evaluar({ ...limpia, estado: 500 }, "admin");
    expect(v.nivel).toBe("rompe");
    expect(v.motivos[0]).toContain("500");
  });

  it("no haber llegado rompe, con lo que dijo el navegador", () => {
    const v = evaluar({ ...limpia, estado: null, noLlego: "net::ERR_CONNECTION_REFUSED" }, "admin");
    expect(v.nivel).toBe("rompe");
    expect(v.motivos[0]).toContain("ERR_CONNECTION_REFUSED");
  });

  it("un error en la consola rompe", () => {
    const v = evaluar({ ...limpia, problemas: [{ tipo: "console.error", texto: "Hydration failed" }] }, "admin");
    expect(v.nivel).toBe("rompe");
    expect(v.motivos[0]).toContain("Hydration failed");
  });

  /*
   * Abrir una pantalla no puede escribir. Si un día alguna lo hace, recorrerlas
   * todas con una cuenta de administrador deja de ser inofensivo.
   */
  it("querer escribir al cargar rompe", () => {
    const v = evaluar({ ...limpia, escrituras: ["POST /api/home/resumen"] }, "admin");
    expect(v.nivel).toBe("rompe");
    expect(v.motivos[0]).toContain("POST /api/home/resumen");
  });

  // Local no llega al Odoo de staging: la pantalla lo dice y eso no es un bug,
  // pero tampoco se puede dar por bueno sin leerlo.
  it("un cartel de error en la pantalla es para mirar", () => {
    const v = evaluar({ ...limpia, enPantalla: ["No se pudo leer el gasto de Odoo"] }, "admin");
    expect(v.nivel).toBe("mirar");
  });

  it("lo que rompe le gana a lo que es para mirar", () => {
    const v = evaluar({ ...limpia, estado: 500, enPantalla: ["No se pudo leer"] }, "admin");
    expect(v.nivel).toBe("rompe");
    expect(v.motivos).toHaveLength(2);
  });

  describe("cuando la pantalla manda a otra", () => {
    const aprobar: Medicion = {
      ...limpia,
      patron: "/compras/para-aprobar",
      ruta: "/compras/para-aprobar",
      quedoEn: "/compras",
    };

    // Pide estar en `compras_aprobadores`, y la cuenta de prueba no está.
    it("una redirección declarada está bien y queda dicha", () => {
      expect(evaluar(aprobar, "admin")).toEqual({ nivel: "bien", motivos: [], redirige: "/compras" });
    });

    it("al administrador una que nadie declaró es para mirar", () => {
      const v = evaluar({ ...limpia, quedoEn: "/" }, "admin");
      expect(v.nivel).toBe("mirar");
      expect(v.redirige).toBe("/");
    });

    // Con lectura, que una pantalla de edición lo saque es el permiso andando.
    it("con lectura cualquiera está bien", () => {
      expect(evaluar({ ...limpia, quedoEn: "/" }, "lectura")).toEqual({ nivel: "bien", motivos: [], redirige: "/" });
    });

    // Lo que se midió es la pantalla de destino, que tiene su propio renglón.
    it("no se le cuenta el desborde de la pantalla adonde fue a parar", () => {
      expect(evaluar({ ...aprobar, sobra: 80 }, "admin").nivel).toBe("bien");
    });

    it("pero un error sigue siendo un error", () => {
      const v = evaluar({ ...aprobar, problemas: [{ tipo: "excepción", texto: "x is not defined" }] }, "admin");
      expect(v.nivel).toBe("rompe");
    });
  });

});
