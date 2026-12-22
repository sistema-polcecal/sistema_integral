/**
 * Las reglas de una tarjeta del tablero de tareas entre áreas: en qué estados
 * puede estar, cuándo está vencida y en qué orden sale dentro de su columna.
 *
 * Es lógica pura, sin base ni reloj: el «hoy» entra por parámetro y lo decide
 * quien llama, con `hoyEnArgentina()` de `lib/core/fechas`.
 */

/** Los mismos cinco que admite el `check` de `tareas.estado`. */
export const ESTADOS = ["PARA_HACER", "EN_CURSO", "ESPERANDO", "HECHA", "CANCELADA"] as const;

export type Estado = (typeof ESTADOS)[number];

/**
 * Las columnas que dibuja el tablero. La cancelada no gana una: serían cinco en
 * 343 px, y «Hecho» no la recibe porque esa columna dice que el trabajo se hizo.
 */
export const COLUMNAS: readonly Estado[] = ["PARA_HACER", "EN_CURSO", "ESPERANDO", "HECHA"];

/**
 * Los estados de los que ya no se espera nada. Es una lista y no una función
 * porque un `count` de PostgREST arma su filtro con ella.
 */
export const CERRADAS: readonly Estado[] = ["HECHA", "CANCELADA"];

/**
 * Vencida es: abierta, con fecha, y la fecha anterior a hoy. La que vence hoy
 * todavía no.
 *
 * `vence` y `hoy` son "YYYY-MM-DD", así que se comparan como texto. El `null`
 * se descarta antes: una tarjeta sin fecha nunca está vencida.
 */
export function estaVencida(t: { vence: string | null; estado: Estado }, hoy: string): boolean {
  if (CERRADAS.includes(t.estado)) return false;
  if (t.vence === null) return false;
  return t.vence < hoy;
}

/**
 * Lo vencido arriba, después lo que tiene fecha (la más próxima primero) y al
 * fondo lo que no tiene. A igualdad decide el número, para que dos personas
 * vean el mismo tablero sin depender del orden en que contestó la base.
 *
 * Devuelve una lista nueva.
 */
export function elOrdenDeLaColumna<
  T extends { vence: string | null; estado: Estado; numero: number },
>(tareas: T[], hoy: string): T[] {
  const grupo = (t: T) => (estaVencida(t, hoy) ? 0 : t.vence !== null ? 1 : 2);

  return [...tareas].sort(
    (a, b) =>
      grupo(a) - grupo(b) ||
      (a.vence ?? "").localeCompare(b.vence ?? "") ||
      a.numero - b.numero
  );
}
