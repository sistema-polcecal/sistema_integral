/**
 * En qué líneas de un archivo se pregunta con el `confirm()` del navegador.
 *
 * Es de la familia de «un desplegable se escribe `<Select>`»: **usar el cartel
 * nativo no rompe nada, y ése es el problema.** No hay error ni test que lo
 * note; esa pantalla simplemente pregunta con una caja del sistema que no se
 * parece al resto, que en la app instalada sale con el dominio arriba, y cuyos
 * dos botones dicen siempre «Aceptar» y «Cancelar» —también cuando la pregunta
 * es «¿Cancelar la recepción?», donde no se sabe cuál de los dos cancela—.
 *
 * El 29/12/2026 había 18 en 15 pantallas de nueve módulos, y pasaron todos a
 * `useConfirm()` de `components/ConfirmProvider.tsx`, que deja ponerle nombre
 * a cada botón.
 *
 * Cómo distingue uno de otro, que es lo único no obvio: el diálogo de la app
 * también se puede llamar `confirm` —`const confirm = useConfirm()`—, pero
 * es asíncrono y recibe **un objeto**, mientras el nativo es sincrónico y
 * recibe un texto. Así que acusa `window.confirm(` siempre, y un `confirm(`
 * suelto sólo si no lleva `await` delante ni una llave detrás.
 *
 * Las dos condiciones hacen falta, y la del `await` salió del primer falso
 * positivo que dio este control: `agenda/AgendaClient.tsx` y
 * `mantenimiento/ordenes/OrdenesClient.tsx` llaman al diálogo de la app con
 * las opciones armadas aparte —`await confirm(opciones)`, `await confirm(\n
 * reabre ? {…} : {…})`—, sin llave a la vista. Un control que acusa a lo que
 * está bien se apaga, y entonces no defiende nada.
 *
 * Lo que no ve, dicho: un diálogo de la app llamado sin `await` y sin llave
 * —`return confirm(opciones)`— lo daría por nativo, y un nativo con `await`
 * delante se le escapa. Tampoco mira `alert()` ni `prompt()`, que son otra
 * decisión.
 */
const NATIVO = /window\.confirm\s*\(|(?<!await\s)(?<![\w.$])confirm\s*\((?!\s*\{)/;

const esComentario = (linea: string): boolean => {
  const l = linea.trim();
  return l.startsWith("//") || l.startsWith("*") || l.startsWith("/*") || l.startsWith("{/*");
};

export function lineasConConfirmNativo(fuente: string): number[] {
  const lineas: number[] = [];
  fuente.split("\n").forEach((linea, i) => {
    if (!esComentario(linea) && NATIVO.test(linea)) lineas.push(i + 1);
  });
  return lineas;
}
