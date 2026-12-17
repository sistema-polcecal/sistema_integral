/**
 * Traer de Odoo todo lo que cumple un dominio, de a páginas.
 *
 * ## Por qué existe: un `limit` que no alcanza NO se nota
 *
 * El comentario de `llamar()` en [client.ts](./client.ts) decía lo contrario
 * hasta el 01/12/2026. Comprobado contra Odoo ese día: pedirle **3.000** sobre
 * **4.059** filas devuelve exactamente 3.000, **sin error y sin ninguna señal**.
 * Es la misma trampa que el corte de 1.000 de PostgREST, y de hecho es peor,
 * porque acá el tope lo elige quien llama y queda escrito como si fuera un
 * número seguro.
 *
 * Eso estaba vivo: `gastoAnaliticoDeEquipos()` pedía `limite: 3000` y leía
 * todas las cuentas del período, que en doce meses son 7.345 líneas. No mordía
 * porque Destape pide de a un mes (~610), pero cualquier ventana anual perdía
 * el 60 % del gasto en silencio.
 *
 * ## Cómo sabe que terminó
 *
 * Una página que vuelve **llena** puede tener más atrás, así que pide otra; una
 * que vuelve a medio llenar es la última. Con un total que es múltiplo exacto
 * del tamaño eso cuesta una llamada de más, que devuelve vacío: es el precio de
 * no volver a adivinar dónde termina.
 */
export async function traerPaginando<T>(
  leerPagina: (desplazamiento: number, limite: number) => Promise<T[]>,
  tamanioDePagina: number
): Promise<T[]> {
  const todo: T[] = [];
  let desplazamiento = 0;

  for (;;) {
    const pagina = await leerPagina(desplazamiento, tamanioDePagina);
    todo.push(...pagina);
    if (pagina.length < tamanioDePagina) return todo;
    desplazamiento += tamanioDePagina;
  }
}
