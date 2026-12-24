import { comoSeLee, fechaEnArgentina } from "@/lib/core/fechas";
import type { NoConformidad } from "./types";

/**
 * El día de un `timestamptz`, leído en Argentina.
 *
 * **`cerrada_el` no es una fecha, es un instante**, y PostgREST lo devuelve
 * con hora: `comoSeLee()` parte por guiones y sobre
 * `"2026-11-12T14:03:11.123+00:00"` imprime `12T14:03:11.123+00:00/11/2026`.
 *
 * Y no alcanza con recortar los diez primeros caracteres, que es lo que hace
 * el resto del repo: a las 22:00 de Argentina el UTC ya es el día siguiente,
 * así que algo cerrado el 12 a la noche saldría como 13.
 */
export function elDiaDe(instante: string): string {
  return comoSeLee(fechaEnArgentina(new Date(instante)));
}

/**
 * El texto del correo con el que se comparte una no conformidad.
 *
 * **Se manda a pedido y nunca solo.** No hay push ni correo automático acá: el
 * criterio de `lib/core/avisoAlInstante.ts` pide que haya una persona nombrada
 * esperando y que nada avance hasta que decida, y ninguna de las dos se cumple
 * —no hay una lista de responsables de una no conformidad, y el laboratorio
 * sigue trabajando igual—. Quien lo manda elige los destinatarios y ve el
 * texto antes, como en `/rrhh/correo-novedades`.
 *
 * **Un renglón sin dato se omite y no sale vacío.** «Remito: —» hace pensar
 * que el dato se buscó y no estaba; no escribirlo dice lo mismo sin afirmar
 * nada.
 */
export function correoDeLaNoConformidad(
  nc: NoConformidad,
  producto: string | null
): { asunto: string; cuerpo: string } {
  const asunto = producto
    ? `No conformidad N° ${nc.numero} — ${producto}`
    : `No conformidad N° ${nc.numero}`;

  const renglones: string[] = [
    nc.origen === "interna"
      ? `Detectada en un ensayo de laboratorio el ${comoSeLee(nc.detectada_el)}.`
      : `Reclamo de un cliente, del ${comoSeLee(nc.detectada_el)}.`,
    "",
  ];

  if (producto) renglones.push(`Producto: ${producto}`);
  if (nc.cliente) renglones.push(`Cliente: ${nc.cliente}`);
  if (nc.remito) renglones.push(`Remito: ${nc.remito}`);
  if (nc.fecha_carga) renglones.push(`Fecha de carga: ${comoSeLee(nc.fecha_carga)}`);

  renglones.push("", `Qué pasó: ${nc.descripcion}`);

  renglones.push(
    "",
    nc.estado === "cerrada" && nc.cerrada_el
      ? `Estado: cerrada el ${elDiaDe(nc.cerrada_el)}`
      : `Estado: ${nc.estado}`
  );
  if (nc.que_se_hizo) renglones.push(`Qué se hizo: ${nc.que_se_hizo}`);
  if (nc.respondida_el) {
    renglones.push(`Se le respondió al cliente el ${comoSeLee(nc.respondida_el)}`);
  }

  renglones.push("", "— Enviado desde el Sistema de Gestión");

  return { asunto, cuerpo: renglones.join("\n") };
}
