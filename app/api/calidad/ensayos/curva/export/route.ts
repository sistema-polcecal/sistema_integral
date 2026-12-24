import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { usuarioActual } from "@/lib/core/sesion";
import { lecturaDeCalidad } from "@/lib/calidad/auth";
import { traerMuestrasConRetenidos, traerProductos } from "@/lib/calidad/ensayos/consultas";
import type {
  GrupoParaPromediar,
  MuestraParaComparar,
} from "@/lib/calidad/ensayos/comparacion";
import { idDelPromedio } from "@/lib/calidad/ensayos/promediosPedidos";
import { MUESTRAS_QUE_SE_ACEPTAN } from "@/lib/calidad/ensayos/muestrasPedidas";
import { nombreDelArchivoDeLaCurva } from "@/lib/calidad/ensayos/nombreDelArchivo";
import { filasDeLaHoja, leerApagadas } from "@/lib/calidad/ensayos/hojaDeLaCurva";
import { colocarImagenes, medidasDelPng } from "@/lib/calidad/ensayos/imagenesDeLaHoja";
import { xlsxConImagenesResponse } from "@/lib/core/xlsxExport";

/**
 * El Excel de la curva granulométrica: la tabla y una foto de los gráficos,
 * para pegar en un informe. **Comparar no tiene tope** desde el 25/11/2026, así
 * que lo único que limita es `MUESTRAS_QUE_SE_ACEPTAN`: lo que entra en un
 * `.in()`.
 *
 * **Los números no vienen del navegador.** La ruta lee las muestras y sus
 * retenidos de la base con `traerMuestrasConRetenidos(ids)` y arma las filas con eso. Del
 * cliente llegan sólo tres cosas: los ids, los tamices apagados —que son estado
 * de pantalla y no se guardan en ningún lado— y las imágenes de los gráficos.
 * Aceptar valores medidos en el cuerpo sería dejar que el informe diga otra
 * cosa que la base.
 *
 * **La imagen es un cuerpo que entra y se valida como tal**: empieza con la
 * firma PNG leyendo los bytes —el `type` lo escribe quien manda el archivo— y
 * tiene un tope de tamaño.
 *
 * **Riesgo conocido y asumido:** el servidor no puede saber si el PNG que recibe
 * es el gráfico de esas muestras. Un cliente que mande otro dibujo lo recibe
 * tal cual. Se decidió asumirlo: quien lo hace ya tiene acceso al módulo y sólo
 * consigue un Excel mal armado para sí mismo; los números de la tabla, que son
 * lo que importa, sí salen de la base.
 *
 * Cuerpo `multipart/form-data`:
 *   muestras    JSON con un array de uuid; puede venir vacío si hay promedios

 *   promedios   JSON con un array de arrays de uuid (opcional): cada uno se

 *               dibuja como una sola curva promedio. La suma de muestras

 *               sueltas y promediadas es lo que no puede pasar

 *               MUESTRAS_QUE_SE_ACEPTAN, porque el tope es el del `.in()`
 *   muestra_id  uuid de una sola muestra — la forma vieja, que se sigue
 *               aceptando para que una pantalla abierta durante el despliegue
 *               no quede rota
 *   apagadas    JSON con un array de mallas (opcional; sin él, ninguna)
 *   retenido, acumulado, pasante   PNG de cada gráfico (opcionales, de a uno)
 *
 * Specs: docs/superpowers/specs/2026-11-11-calidad-curva-pasante-y-excel-design.md
 *        docs/superpowers/specs/2026-11-19-calidad-curva-comparar-muestras-design.md
 *        docs/superpowers/specs/2026-11-25-calidad-curva-imagen-y-sin-tope-design.md
 */

/** Los gráficos del Excel, en el orden en que se apilan, con su nombre en el formulario. */
const GRAFICOS = [
  { campo: "retenido", etiqueta: "del retenido" },
  { campo: "acumulado", etiqueta: "del acumulado" },
  { campo: "pasante", etiqueta: "del pasante" },
] as const;

/**
 * Un megabyte por imagen. Un gráfico así pesa unos cientos de kilobytes, y los
 * tres juntos tienen que entrar en los 4,5 MB que Vercel le deja a un cuerpo.
 */
const MAXIMO_POR_IMAGEN = 1024 * 1024;

/**
 * Columna de la primera imagen, 0-based (A = 0). La tabla larga ocupa de la A a
 * la F, la G queda de separador angosto y por eso las imágenes arrancan en la
 * H, que es el índice 7.
 */
const COLUMNA_DE_LAS_IMAGENES = 7;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function problema(mensaje: string, status = 400) {
  return NextResponse.json({ error: mensaje }, { status });
}

/**
 * Los ids que pide el formulario, por la forma nueva o la vieja.
 *
 * Se valida que sean UUID acá y no se delega en la base: un id cualquiera
 * haría una consulta que no encuentra nada y contestaría 404, que dice algo
 * distinto de «lo que mandaste no es un id».
 */
function leerIds(
  formulario: FormData,
  /** Si ya hay promedios, la lista de sueltas puede venir vacía. */
  hayPromedios = false
): string[] | { problema: string } {
  const crudo = formulario.get("muestras");
  const unaSola = formulario.get("muestra_id");

  let ids: unknown;
  if (typeof crudo === "string" && crudo !== "") {
    try {
      ids = JSON.parse(crudo);
    } catch {
      return { problema: "Las muestras no son un JSON válido." };
    }
  } else if (typeof unaSola === "string" && unaSola !== "") {
    ids = [unaSola];
  } else if (hayPromedios) {
    ids = [];
  } else {
    return { problema: "Falta la muestra." };
  }

  if (!Array.isArray(ids) || (ids.length === 0 && !hayPromedios)) {
    return { problema: "Las muestras tienen que ser una lista con al menos una." };
  }
  if (ids.length > MUESTRAS_QUE_SE_ACEPTAN) {
    return {
      problema: `Son ${MUESTRAS_QUE_SE_ACEPTAN} muestras como máximo por consulta y llegaron ${ids.length}.`,
    };
  }
  if (!ids.every((id) => typeof id === "string" && UUID.test(id))) {
    return { problema: "Alguna de las muestras no tiene un id válido." };
  }
  return ids as string[];
}

/**
 * Los grupos a promediar: una lista de listas de uuid.
 *
 * Llegan **sin resolver**, como los ids sueltos, por lo mismo que dice el
 * encabezado: los números de la tabla salen de la base y no del navegador. Un
 * grupo con un id roto se rechaza entero en vez de saltearlo, porque un
 * promedio al que le falta una muestra es otro promedio y el informe diría que
 * es el que alguien armó.
 */
function leerGrupos(formulario: FormData): string[][] | { problema: string } {
  const crudo = formulario.get("promedios");
  if (typeof crudo !== "string" || crudo === "") return [];

  let grupos: unknown;
  try {
    grupos = JSON.parse(crudo);
  } catch {
    return { problema: "Los promedios no son un JSON válido." };
  }

  if (!Array.isArray(grupos)) {
    return { problema: "Los promedios tienen que ser una lista de grupos." };
  }
  for (const grupo of grupos) {
    if (!Array.isArray(grupo) || grupo.length === 0) {
      return { problema: "Cada promedio tiene que ser una lista con al menos una muestra." };
    }
    if (!grupo.every((id) => typeof id === "string" && UUID.test(id))) {
      return { problema: "Alguna de las muestras de un promedio no tiene un id válido." };
    }
  }
  return grupos as string[][];
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const user = await usuarioActual();
  if (!user) return problema("No autorizado", 401);
  // Quien tiene sólo la sección de la curva también baja su Excel: se le lee con
  // el cliente admin.
  const lectura = await lecturaDeCalidad(supabase, user.id);
  if (!lectura) return problema("Sin acceso al módulo Calidad", 403);
  const { db } = lectura;

  let formulario: FormData;
  try {
    formulario = await request.formData();
  } catch {
    return problema("El cuerpo tiene que ser un formulario con las muestras y los gráficos.");
  }

  const grupos = leerGrupos(formulario);
  if ("problema" in grupos) return problema(grupos.problema);

  const ids = leerIds(formulario, grupos.length > 0);
  if ("problema" in ids) return problema(ids.problema);

  // El tope del `.in()` se cuenta sobre todo junto, igual que en la pantalla.
  const todosLosIds = [...new Set([...ids, ...grupos.flat()])];
  if (todosLosIds.length > MUESTRAS_QUE_SE_ACEPTAN) {
    return problema(
      `Son ${MUESTRAS_QUE_SE_ACEPTAN} muestras como máximo por consulta y llegaron ${todosLosIds.length}.`
    );
  }

  const apagadas = leerApagadas(formulario.get("apagadas"));
  if ("problema" in apagadas) return problema(apagadas.problema);

  // Las imágenes se validan todas antes de leer nada de la base: si una está
  // mal, no tiene sentido haber ido a buscar las muestras.
  const imagenes: { png: Buffer; ancho: number; alto: number }[] = [];
  for (const { campo, etiqueta } of GRAFICOS) {
    const archivo = formulario.get(campo);
    if (archivo === null) continue;
    if (typeof archivo === "string") {
      return problema(`La imagen ${etiqueta} tiene que ser un archivo y llegó como texto.`);
    }
    if (archivo.size > MAXIMO_POR_IMAGEN) {
      // Redondeado para arriba: un archivo que se pasó por diez bytes no puede
      // decir «pesa 1,0 MB y el máximo es 1».
      const mb = (Math.ceil((archivo.size / 1024 / 1024) * 10) / 10).toFixed(1).replace(".", ",");
      return problema(`La imagen ${etiqueta} pesa ${mb} MB y el máximo es 1 MB.`);
    }
    const png = Buffer.from(await archivo.arrayBuffer());
    const medidas = medidasDelPng(png);
    if (!medidas) {
      return problema(`La imagen ${etiqueta} no es un PNG válido.`);
    }
    imagenes.push({ png, ...medidas });
  }

  // En dos consultas y no en dos por muestra: ver `traerMuestrasConRetenidos`.
  // El orden es el que mandó el cliente, que es el de la pantalla. Y los nombres de
  // producto salen de una sola lectura y no de una por muestra: el catálogo
  // entero son 23 filas (medido el 25/11/2026), y antes esto era un
  // `maybeSingle()` adentro del bucle.
  const [traidas, productos] = await Promise.all([
    traerMuestrasConRetenidos(db, todosLosIds),
    traerProductos(db),
  ]);
  // Acá una muestra que falta es un error y no se saltea, al revés que en la
  // pantalla: el informe diría que compara N muestras y traería menos, sin
  // explicar la diferencia. Vale igual para las de un promedio, y más: ahí la
  // que falta ni siquiera dejaría un hueco visible, se perdería adentro de un
  // número.
  if (traidas.length !== todosLosIds.length) {
    return problema("No se encontró alguna de las muestras.", 404);
  }

  const nombres = new Map(productos.map((p) => [p.id, p.nombre]));
  const comparables: MuestraParaComparar[] = traidas.map(({ muestra, retenidos }) => ({
    id: muestra.id,
    producto: nombres.get(muestra.producto_id) ?? "Producto sin nombre",
    fecha: muestra.fecha,
    observaciones: muestra.observaciones,
    pesoMuestraG: muestra.granulometria_peso_muestra_g,
    retenidos: retenidos.map((r) => ({ malla: r.malla, retenido_g: r.retenido_g })),
  }));

  const porId = new Map(comparables.map((m) => [m.id, m]));
  // El orden es el que mandó el cliente, que es el de la pantalla.
  const muestras = ids.map((id) => porId.get(id)!);
  const promedios: GrupoParaPromediar[] = grupos.map((delGrupo) => ({
    id: idDelPromedio(delGrupo),
    de: delGrupo.map((id) => porId.get(id)!),
  }));

  const filas = filasDeLaHoja(muestras, apagadas, promedios);

  // Las imágenes van a la derecha de la tabla y no debajo: debajo, la nota de
  // las mallas apagadas hace que la tabla mida distinto cada vez y la imagen
  // taparía su última fila.
  const sobreLaHoja = colocarImagenes(imagenes, COLUMNA_DE_LAS_IMAGENES);

  return await xlsxConImagenesResponse(nombreDelArchivoDeLaCurva(muestras, { extension: "xlsx" }), [
    {
      nombre: "Curva",
      filas,
      // La B la comparten «Producto» del encabezado y «Malla» de la tabla, y
      // ahora tiene a la C ocupada: con 10 se recortaba «Despacho a Kartonsec».
      anchos: [30, 22, 14, 18, 14, 13, 3],
      imagenes: sobreLaHoja,
    },
  ]);
}
