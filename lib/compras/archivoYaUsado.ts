/**
 * El mismo archivo vuelve a entrar desde otro pedido: es lo esperado, no un
 * error. Un presupuesto suele cubrir varios pedidos y se sube de nuevo desde
 * cada uno. Esto es lo que lo hace llevadero: la pantalla dice «ya lo cargaste
 * en el pedido 2501, donde tomaste tal cosa», y quien lo carga no relee un
 * papel que ya resolvió.
 *
 * «Usado» quiere decir que **se guardó una cotización de ese archivo**, no que
 * se haya subido. Un archivo subido en un pedido donde no se tildó nada no
 * aparece: ahí no se tomó nada y decir lo contrario mandaría a buscar una
 * cotización que no existe.
 */

export type UsoDelArchivo = { nro_ri: number; descripcion: string };

/** Lo que una cotización guardó de un renglón: con eso se reconoce el renglón al volver. */
export type RenglonTomado = { marca: string | null; precio_unitario: number; cantidad: number | null };

export function textoDeLoYaUsado(usos: UsoDelArchivo[], pedidoActual: number): string | null {
  if (usos.length === 0) return null;
  const aca = usos.filter((u) => u.nro_ri === pedidoActual);
  const otros = usos.filter((u) => u.nro_ri !== pedidoActual);
  const partes: string[] = [];
  if (otros.length > 0) {
    const lista = otros.map((u) => `el pedido ${u.nro_ri}, donde tomaste «${u.descripcion}»`);
    partes.push(`Ya lo subiste en ${lista.length === 1 ? lista[0] : `${lista.slice(0, -1).join("; ")} y ${lista[lista.length - 1]}`}.`);
  }
  if (aca.length > 0) {
    partes.push(`Ya tomaste renglones de este archivo en este mismo pedido («${aca.map((u) => u.descripcion).join("», «")}»).`);
  }
  return partes.join(" ");
}

/**
 * ¿Este renglón leído es uno de los que ya se guardaron? Se reconoce por marca,
 * precio unitario y cantidad, las tres a la vez, porque la cotización no guarda
 * la descripción del renglón. Sólo sirve para ponerlo en gris; nunca lo bloquea.
 *
 * Una marca vacía o null **no cuenta como coincidencia**: es lo más común, y
 * tratarla como comodín greyaría todo renglón sin marca cuyo precio coincida.
 * Lo mismo con una cantidad null.
 *
 * Los dos errores no pesan igual. Poner en gris un renglón que NO se tomó hace
 * que quien carga se saltee algo que debía cargar: una pérdida real y callada.
 * No ponerlo en gris cuando sí se tomó sólo quita una pista: el texto de arriba
 * de la lista igual lo dice. Por eso el criterio se inclina a decir menos —el
 * mismo instinto de «enlazar al que se le parece es peor que dejar en null»,
 * aplicado a una señal visual—. Consecuencia correcta: un renglón dudoso cuyo
 * precio se retipeó antes de guardar no coincide en una subida posterior, porque
 * el precio guardado no es el que leyó el modelo. Se queda sin gris, que es el
 * lado seguro.
 */
export function renglonYaTomado(
  r: { marca: string | null; precio_unitario: number | null; cantidad: number | null },
  tomados: RenglonTomado[],
): boolean {
  const marca = (r.marca ?? "").trim().toLowerCase();
  if (marca === "" || r.precio_unitario === null || r.cantidad === null) return false;
  return tomados.some(
    (t) =>
      (t.marca ?? "").trim().toLowerCase() === marca &&
      t.precio_unitario === r.precio_unitario &&
      t.cantidad === r.cantidad
  );
}
