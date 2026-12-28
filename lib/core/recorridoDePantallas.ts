/**
 * Las decisiones del recorrido de pantallas (`scripts/recorrer-pantallas.mts`):
 * qué url tiene cada `page.tsx`, de dónde sale el id de las que llevan
 * parámetro, qué cuenta como escribir, y qué se hace con lo que se midió.
 *
 * POR QUÉ ESTÁ ACÁ Y NO EN EL SCRIPT
 *
 * El script abre un navegador y una cuenta, así que no se puede correr en un
 * test. Lo que decide si una pantalla está rota es esto, y esto sí: son
 * funciones puras y tablas. Además `npm run tipos` no mira los `.mts`.
 *
 * LAS CUATRO TABLAS SON LA PARTE QUE ENVEJECE
 *
 * `DE_DONDE_SALE`, `HOJAS_DE_IMPRESION`, `REDIRECCIONES_ESPERADAS` y
 * `SIN_SESION` nombran pantallas por su ruta. Una pantalla nueva con parámetro
 * que nadie declare no se recorre, y una entrada cuya pantalla se borró queda
 * de adorno. Ninguna de las dos cosas rompe un test: **el script las lista en
 * cada corrida**, que es donde se ven.
 */

/** El teléfono contra el que se mide: el más angosto que usa el equipo. */
export const ANCHO_DEL_TELEFONO = 375;
export const ALTO_DEL_TELEFONO = 812;

/**
 * Cuánto puede sobrar sin que sea desborde. El redondeo de un borde deja 1 ó 2
 * px que nadie ve ni puede arrastrar; el desborde más chico que se arregló el
 * 27/12/2026 era de 8.
 */
export const TOLERANCIA_PX = 2;

export type RolDelRecorrido = "admin" | "lectura";

/** `app/(app)/rrhh/empleados/[id]/page.tsx` → `/rrhh/empleados/[id]`. */
export function rutaDeLaPagina(archivo: string): string {
  const partes = archivo
    .replace(/\\/g, "/")
    .replace(/^.*?\bapp\//, "")
    .replace(/(^|\/)page\.tsx$/, "")
    .split("/")
    // Un grupo de rutas —`(app)`— ordena los archivos y no aparece en la url.
    .filter((s) => s !== "" && !(s.startsWith("(") && s.endsWith(")")));
  return "/" + partes.join("/");
}

/** Los nombres de los parámetros de una ruta, en el orden en que aparecen. */
export function parametrosDe(patron: string): string[] {
  return [...patron.matchAll(/\[([^\]]+)\]/g)].map((m) => m[1]);
}

/** El valor sale de la fila más reciente de una tabla. */
export interface DeUnaTabla {
  tabla: string;
  /** parámetro de la ruta → columna de la tabla. */
  columnas: Record<string, string>;
  /** Por cuál columna se ordena para quedarse con la última. */
  orden: string;
}
/** El valor se calcula con la fecha del día. */
export interface Calculado {
  calculado: "mes-anterior";
}
export type Origen = DeUnaTabla | Calculado;

/**
 * De dónde sale el valor de cada parámetro. La clave es la ruta que
 * **introduce** el parámetro: lo que cuelga de ella —`…/[id]/imprimir`— usa el
 * mismo registro, así la ficha y su impreso se miran con el mismo dato.
 *
 * Se toma siempre la fila más reciente porque es la que más se parece a lo que
 * alguien va a abrir mañana. Si la tabla está vacía la pantalla no se recorre
 * y el script lo dice: no hay forma de abrir la ficha de algo que no existe.
 */
export const DE_DONDE_SALE: Record<string, Origen> = {
  "/calidad/ensayos/[id]": { tabla: "calidad_ensayos_muestras", columnas: { id: "id" }, orden: "fecha" },
  "/calidad/no-conformidades/[id]": { tabla: "calidad_no_conformidades", columnas: { id: "id" }, orden: "numero" },
  "/cantera/bochones/[codigo]": { tabla: "cantera_bochones", columnas: { codigo: "codigo" }, orden: "codigo" },
  "/cantera/voladuras/[codigo]": { tabla: "cantera_voladuras", columnas: { codigo: "codigo" }, orden: "codigo" },
  // El informe de un mes existe cuando el mes cerró: el mes en curso está a medio llenar.
  "/compras/informes/[mes]": { calculado: "mes-anterior" },
  "/compras/requerimientos/[id]": { tabla: "compras_requerimientos", columnas: { id: "id" }, orden: "created_at" },
  "/mantenimiento/equipos/[id]": { tabla: "equipos", columnas: { id: "id" }, orden: "created_at" },
  "/mantenimiento/planificacion/[id]": { tabla: "planificacion_diaria", columnas: { id: "id" }, orden: "fecha" },
  // Los dos parámetros salen de la misma fila: una fecha y un turno sueltos
  // pueden no ser un parte que exista.
  "/produccion/parte/[fecha]/[turno]": {
    tabla: "produccion_partes",
    columnas: { fecha: "fecha", turno: "turno" },
    orden: "fecha",
  },
  "/remises/hoja-ruta/[id]": { tabla: "hojas_ruta", columnas: { id: "id" }, orden: "created_at" },
  "/rrhh/empleados/[id]": { tabla: "empleados", columnas: { id: "id" }, orden: "created_at" },
};

/**
 * El origen declarado para una ruta: ella misma, o la más larga de la que
 * cuelga. `null` si nadie declaró de dónde sale su parámetro.
 */
export function origenDe(patron: string): { clave: string; origen: Origen } | null {
  let mejor: string | null = null;
  for (const clave of Object.keys(DE_DONDE_SALE)) {
    // Por segmento entero: `/a/[id]` no es prefijo de `/a/[id]-otra`.
    const cuelga = patron === clave || patron.startsWith(clave + "/");
    if (cuelga && (mejor === null || clave.length > mejor.length)) mejor = clave;
  }
  return mejor === null ? null : { clave: mejor, origen: DE_DONDE_SALE[mejor] };
}

/** La ruta con sus valores puestos, o `null` si falta alguno. */
export function armarRuta(patron: string, valores: Record<string, string | null | undefined>): string | null {
  let falta = false;
  const ruta = patron.replace(/\[([^\]]+)\]/g, (_, nombre: string) => {
    const valor = valores[nombre];
    if (valor === null || valor === undefined || valor === "") {
      falta = true;
      return "";
    }
    return encodeURIComponent(valor);
  });
  return falta ? null : ruta;
}

/** `"2026-12-27"` → `"2026-11"`. */
export function mesAnterior(hoy: string): string {
  const [anio, mes] = hoy.split("-").map(Number);
  return mes === 1 ? `${anio - 1}-12` : `${anio}-${String(mes - 1).padStart(2, "0")}`;
}

/**
 * Si un pedido del navegador escribe. El recorrido frena todo lo que dé `true`
 * antes de que salga, y lo anota: **abrir una pantalla no puede escribir**, y
 * eso es lo que vuelve inofensivo recorrerlas todas con una cuenta de
 * administrador contra la base de producción.
 *
 * Lo único que pasa sin ser lectura es renovar la sesión. No pasa todo
 * `/auth/v1/`: cambiar la clave y cerrar la sesión también viven ahí.
 *
 * Una lectura hecha por `rpc()` viaja como POST y acá cuenta como escritura.
 * El 27/12/2026 ninguna de las 156 pantallas hacía una al cargar; si una
 * pantalla nueva la necesita, la excepción se escribe acá con su nombre.
 */
export function esEscritura(metodo: string, url: string): boolean {
  const m = metodo.toUpperCase();
  if (m === "GET" || m === "HEAD" || m === "OPTIONS") return false;
  if (m === "POST" && /\/auth\/v1\/token(\?|$)/.test(url)) return false;
  return true;
}

/**
 * Hojas pensadas para el papel: miden un A4 y se salen de un teléfono a
 * propósito. Achicarlas para que entren rompería lo que se imprime.
 */
export const HOJAS_DE_IMPRESION: readonly string[] = [
  "/mantenimiento/planificacion/[id]/imprimir",
  "/mantenimiento/planificacion/[id]/parte-diario",
  "/remises/hoja-ruta/[id]/imprimir",
  "/rrhh/empleados/[id]/imprimir",
];

/**
 * Pantallas que sacan también al administrador, y por qué. Cualquier otra que
 * lo haga se marca para mirar: que el administrador no pueda abrir algo es un
 * permiso mal puesto o una pantalla que se mudó.
 */
export const REDIRECCIONES_ESPERADAS: Record<string, { a: string; porque: string }> = {
  "/compras/para-aprobar": {
    a: "/compras",
    porque: "pide estar en compras_aprobadores, que es una lista de personas y no un rol",
  },
  "/mi-remis": { a: "/", porque: "es la pantalla del remisero, y la cuenta de prueba no maneja un remis" },
  "/rrhh/administracion": { a: "/rrhh/configuracion", porque: "se mudó a Configuración y quedó el atajo" },
};

/**
 * Las que se miran sin sesión: con una abierta mandan al inicio, así que con
 * la cuenta de prueba no se las llega a ver — y `/login` es lo primero que ve
 * cualquiera que entre desde el teléfono.
 */
export const SIN_SESION: readonly string[] = ["/login", "/forgot-password", "/reset-password"];

/**
 * Los carteles de error que una pantalla muestra en su propio texto.
 *
 * Sólo el «No se pudo» **con mayúscula**, que es como arranca un cartel. En
 * minúscula es prosa: la primera corrida, que no distinguía, marcó para mirar
 * cinco pantallas que estaban bien —«un mes sin línea es un mes que no se pudo
 * medir», «no falló en lo que se observó»— y un MIRAR que suena por lo que no
 * importa es un MIRAR que se deja de leer. Lo demás de la lista es lo que
 * aparece cuando un valor llegó roto a la pantalla.
 */
const CARTEL = /[^.·|]{0,70}(No se pudo|Error al|\bundefined\b|\bNaN\b|Invalid Date|\[object Object\])[^.·|]{0,90}/g;

export function cartelesDeError(texto: string): string[] {
  const plano = texto.replace(/\s+/g, " ");
  return [...new Set((plano.match(CARTEL) ?? []).map((s) => s.trim()))].slice(0, 5);
}

/**
 * Las entradas de las tablas de este archivo que ya no nombran ninguna
 * pantalla. `DE_DONDE_SALE` se mide distinto: su clave es la ruta que
 * introduce el parámetro, que puede no tener pantalla propia
 * —`/remises/hoja-ruta/[id]` existe sólo como `…/imprimir`—, así que alcanza
 * con que algo cuelgue de ella.
 */
export function declaracionesHuerfanas(patrones: readonly string[]): string[] {
  const hay = new Set(patrones);
  const exactas: [string, readonly string[]][] = [
    ["HOJAS_DE_IMPRESION", HOJAS_DE_IMPRESION],
    ["REDIRECCIONES_ESPERADAS", Object.keys(REDIRECCIONES_ESPERADAS)],
    ["SIN_SESION", SIN_SESION],
  ];
  const huerfanas: string[] = [];
  for (const clave of Object.keys(DE_DONDE_SALE)) {
    if (!patrones.some((p) => p === clave || p.startsWith(clave + "/"))) {
      huerfanas.push(`DE_DONDE_SALE nombra ${clave}, y ya no hay ninguna pantalla ahí`);
    }
  }
  for (const [tabla, lista] of exactas) {
    for (const p of lista) if (!hay.has(p)) huerfanas.push(`${tabla} nombra ${p}, que ya no es una pantalla`);
  }
  return huerfanas;
}

export interface Problema {
  /** `console.error`, `excepción`, `http 500`, `pantalla rota`, `consola`. */
  tipo: string;
  texto: string;
}

/** Lo que se midió en una pantalla, tal cual sale del navegador. */
export interface Medicion {
  /** La ruta como está en `app/`, con sus parámetros entre corchetes. */
  patron: string;
  /** La que se abrió, con los valores puestos. */
  ruta: string;
  /** Lo que contestó el servidor por el documento; `null` si no contestó. */
  estado: number | null;
  /** Dónde quedó el navegador cuando la pantalla terminó de cargar. */
  quedoEn: string;
  /** Cuántos px le sobran al `<main>` de costado. */
  sobra: number;
  /** Los primeros elementos que pasan el borde derecho. */
  afuera: { que: string; hasta: number; texto: string }[];
  problemas: Problema[];
  /** Lo que la pantalla quiso escribir al cargar, ya frenado. */
  escrituras: string[];
  /** Carteles de error que la propia pantalla muestra. */
  enPantalla: string[];
  ms: number;
  /** Si la navegación falló: lo que dijo el navegador. */
  noLlego?: string;
}

export interface Veredicto {
  nivel: "rompe" | "mirar" | "bien";
  motivos: string[];
  /** Adónde mandó, si la pantalla redirige. */
  redirige?: string;
}

const mismaRuta = (a: string, b: string): boolean => {
  const limpia = (r: string) => {
    try {
      return decodeURIComponent(r).replace(/\/+$/, "") || "/";
    } catch {
      return r;
    }
  };
  return limpia(a) === limpia(b);
};

/**
 * Qué se hace con lo que se midió. ROMPE es lo que hay que arreglar antes de
 * dar la tarea por buena; MIRAR es lo que una persona tiene que leer porque
 * desde acá no se distingue un bug de un entorno al que le falta algo —el
 * Odoo de staging no se alcanza desde una máquina de escritorio, y la pantalla
 * lo dice con el mismo cartel que usaría si el bug fuera nuestro—.
 */
export function evaluar(m: Medicion, rol: RolDelRecorrido): Veredicto {
  const rompe: string[] = [];
  const mirar: string[] = [];

  if (m.noLlego) rompe.push(`no abrió: ${m.noLlego}`);
  else if (m.estado !== null && m.estado >= 400) rompe.push(`el servidor contestó ${m.estado}`);

  for (const p of m.problemas) rompe.push(`${p.tipo}: ${p.texto}`);
  for (const e of m.escrituras) rompe.push(`quiso escribir al cargar: ${e}`);

  const redirige = !m.noLlego && !mismaRuta(m.quedoEn, m.ruta) ? m.quedoEn : undefined;
  if (redirige !== undefined) {
    // Con lectura, que una pantalla de edición lo saque es el permiso andando.
    const esperada = rol === "lectura" || REDIRECCIONES_ESPERADAS[m.patron]?.a === redirige;
    if (!esperada) mirar.push(`manda a ${redirige} y no está entre las redirecciones esperadas`);
  } else {
    // Lo demás se mide sólo si se quedó: si no, sería medir la pantalla de
    // destino, que tiene su propio renglón.
    if (m.sobra > TOLERANCIA_PX && !HOJAS_DE_IMPRESION.includes(m.patron)) {
      const primero = m.afuera[0];
      const que = primero ? ` — ${primero.que}${primero.texto ? ` «${primero.texto}»` : ""} llega a ${primero.hasta}` : "";
      rompe.push(`se sale ${m.sobra} px de costado${que}`);
    }
    for (const t of m.enPantalla) mirar.push(`la pantalla dice: ${t}`);
  }

  const nivel = rompe.length > 0 ? "rompe" : mirar.length > 0 ? "mirar" : "bien";
  const veredicto: Veredicto = { nivel, motivos: [...rompe, ...mirar] };
  if (redirige !== undefined) veredicto.redirige = redirige;
  return veredicto;
}
