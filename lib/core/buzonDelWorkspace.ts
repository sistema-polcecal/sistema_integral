import { esCasillaQueNoExiste, hayCredencialesGoogle, obtenerToken, SCOPE_CALENDAR } from "./google";

/**
 * ¿Ese email es un buzón del Workspace? La puerta de entrada, compartida por
 * los tres caminos que dejan a alguien activo en el padrón.
 *
 * POR QUÉ TRES RESPUESTAS Y NO UN BOOLEANO
 *
 * Porque «no es un buzón» y «no pude averiguarlo» son cosas distintas y sólo
 * la primera puede negar un alta. Es **el mismo criterio angosto de la lectura
 * por la otra punta**: `esCasillaQueNoExiste` reconoce una sola firma, y todo
 * lo demás —Google caído, la credencial rota, la variable que falta— cae en
 * `"no-se-pudo-comprobar"`.
 *
 * Un alta que no se puede hacer porque el OAuth de Google está lento es peor
 * que el problema que esto arregla. Y si la casilla igual era mala, el cron la
 * encuentra dentro de los diez minutos y el aviso la nombra: la prevención es
 * la primera defensa, no la única.
 *
 * COSTO
 *
 * Un canje de token por alta. Se crearon 18 usuarios en cuatro meses.
 */
export async function comprobarElBuzon(
  email: string
): Promise<"existe" | "no-existe" | "no-se-pudo-comprobar"> {
  const casilla = email.trim().toLowerCase();
  // Sin casilla o sin credenciales no hay nada que preguntar, y preguntarlo
  // igual sería pedirle a Google que falle para después no saber interpretarlo.
  if (!casilla || !hayCredencialesGoogle()) return "no-se-pudo-comprobar";

  try {
    // El mismo scope con el que la Agenda impersona: es la delegación que de
    // verdad se va a usar, no una comprobación de otra cosa.
    await obtenerToken([SCOPE_CALENDAR], casilla);
    return "existe";
  } catch (e) {
    const texto = e instanceof Error ? e.message : String(e);
    return esCasillaQueNoExiste(texto) ? "no-existe" : "no-se-pudo-comprobar";
  }
}

/**
 * El cartel que ve quien intenta crear o reactivar a alguien con una casilla
 * que no existe. Una sola frase y en un solo lugar: las tres puertas la
 * comparten, y lo que tiene que decir es qué hacer, no sólo que no se puede.
 */
export function elCartelDeLaCasillaQueNoExiste(email: string): string {
  return (
    `«${email}» no es una casilla del Workspace: Google no la reconoce. ` +
    `Revisá cómo está escrita, o pedí que la creen antes de dar de alta a esta persona. ` +
    `Si se crea igual, el cron de la Agenda falla en cada corrida mientras siga activa.`
  );
}

/** El aviso cuando no se pudo comprobar. No frena nada: sólo lo dice. */
export const AVISO_SIN_COMPROBAR =
  "No se pudo comprobar contra Google si esa casilla existe en el Workspace. " +
  "Si no existiera, la revisión de la Agenda lo va a avisar dentro de los diez minutos.";
