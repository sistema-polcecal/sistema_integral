/**
 * De qué materia prima salió la muestra.
 *
 * Filler 1 no es siempre el mismo material: sale de chocolata, de caliza o de
 * dolomita, y el ensayo de uno no se puede promediar con el del otro. Hasta el
 * 17/12/2026 eso se escribía en `observaciones`, que es prosa — 9 de las 40
 * muestras de Filler 1 lo nombraban ahí— así que el promedio del producto
 * mezclaba los tres y separarlos pedía leer las cuarenta de a una.
 *
 * **Lo decide el producto, no la muestra**, igual que el juego de tamices: la
 * pantalla de carga pregunta sólo si el producto declara alguna. Es la misma
 * regla, y por el mismo motivo: una columna de texto libre en la muestra
 * repetiría el problema que esto viene a resolver. En el Excel que este módulo
 * reemplaza, diez materiales terminaron escritos con más nombres que
 * materiales.
 *
 * No se comprueba en la base. Validar contra un array de otra tabla necesita
 * una subconsulta y un CHECK de Postgres no las admite, así que es acá o en
 * ningún lado — la misma situación que `normalizarMallas()`.
 */

/**
 * Un nombre más largo que esto es casi seguro un párrafo pegado por error. El
 * tope existe porque este texto termina siendo una opción de un desplegable.
 */
const LARGO_MAXIMO = 40;

/**
 * La lista que declara un producto, normalizada.
 *
 * Dos diferencias con `normalizarMallas()` que no son caprichos:
 *
 * - **No se ordena.** Las mallas tienen un orden físico —malla creciente es
 *   abertura decreciente— y los materiales no: el orden es el que quiera el
 *   laboratorio para su desplegable, y reordenarlo alfabéticamente le movería
 *   las opciones de lugar sin motivo.
 * - **El repetido se mide sin mirar mayúsculas ni espacios de los bordes**,
 *   porque "Dolomita" y "dolomita " serían dos opciones del mismo material en
 *   la misma lista. Gana la primera forma escrita.
 */
export function normalizarMateriasPrimas(crudas: unknown): {
  materias: string[];
  problema?: string;
} {
  if (!Array.isArray(crudas)) return { materias: [] };

  const limpias: string[] = [];
  const vistas = new Set<string>();

  for (const cruda of crudas) {
    if (typeof cruda !== "string") {
      return { materias: [], problema: `"${cruda}" no es un nombre de materia prima.` };
    }
    const nombre = cruda.trim();
    if (nombre === "") continue;
    if (nombre.length > LARGO_MAXIMO) {
      return {
        materias: [],
        problema: `"${nombre.slice(0, 20)}…" es demasiado largo para una materia prima.`,
      };
    }
    const clave = nombre.toLowerCase();
    if (vistas.has(clave)) continue;
    vistas.add(clave);
    limpias.push(nombre);
  }

  return { materias: limpias };
}

/**
 * Las materias primas tipeadas en un campo de texto: `"Chocolata, Caliza"`.
 *
 * **Separa por coma o punto y coma, y nunca por espacios**, que es la
 * diferencia con el campo de las mallas. Un material puede llamarse "Caliza
 * galpón", y cortar por el espacio lo partiría en dos opciones sin avisar.
 */
export function materiasDesdeTexto(texto: string): { materias: string[]; problema?: string } {
  const partes = texto
    .split(/[,;]+/)
    .map((p) => p.trim())
    .filter((p) => p !== "");
  return normalizarMateriasPrimas(partes);
}

/**
 * La materia prima que llega en una muestra, contra lo que el producto declara.
 *
 * Tres decisiones que no se deducen leyéndola:
 *
 * - **Vacío es `null` y es válido.** Una muestra puede cargarse sin saber de
 *   qué salió, y obligar a elegir haría que alguien ponga cualquiera. Null es
 *   "no se dijo", que es distinto de "ninguna".
 * - **Devuelve la forma declarada, no la que llegó.** Un "dolomita" por la API
 *   se guarda como "Dolomita". Sin eso la columna junta las mismas tres
 *   variantes de siempre y la tabla por materia prima muestra seis renglones
 *   para tres materiales.
 * - **Un producto que no declara ninguna rechaza cualquier valor**, en vez de
 *   guardarlo igual. Es lo que mantiene la regla de que esto lo decide el
 *   producto: si la lista cambia, lo que entra cambia con ella.
 */
export function materiaPrimaValida(
  cruda: unknown,
  declaradas: string[]
): { materia: string | null } | { problema: string } {
  if (cruda === null || cruda === undefined) return { materia: null };
  const texto = String(cruda).trim();
  if (texto === "") return { materia: null };

  if (declaradas.length === 0) {
    return { problema: "Este producto no distingue materia prima." };
  }

  const elegida = declaradas.find((d) => d.toLowerCase() === texto.toLowerCase());
  if (elegida === undefined) {
    return {
      problema: `"${texto}" no es una de las materias primas de este producto (${declaradas.join(", ")}).`,
    };
  }

  return { materia: elegida };
}
