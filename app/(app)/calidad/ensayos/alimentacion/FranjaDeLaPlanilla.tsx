"use client";

import { nombreDelMolino } from "@/lib/produccion/molinos/formato";
import { fechaLegible } from "@/lib/calidad/alimentacion/consultas";
import type { FranjaDeLaPlanilla as Franja } from "@/lib/calidad/alimentacion/pantalla";

/**
 * La franja de arriba de todo de `/calidad/ensayos/alimentacion`: lo único que le
 * dice a una persona que lo que ve el sistema y lo que lee gerencia no son lo mismo.
 *
 * **Vive en su propio archivo para poder dibujarla sin la pantalla**, que es lo que
 * ningún test podía hacer antes. Lo que la franja *dice* se decide en `laFranja()`
 * y se prueba ahí; lo que no se puede sacar a `lib/` es **qué se dibuja de lo que
 * ella devuelve**, y ahí estaba el defecto que la hizo nacer: `detalle` se calculaba
 * en las dos variantes que lo tienen y se dibujaba sólo en una, así que el aviso que
 * existe para que nadie borre a mano las columnas de un molino **no se veía nunca**.
 * Se dibuja con `renderToStaticMarkup` en `franjaDibujada.test.ts`.
 */
export default function FranjaDeLaPlanilla({
  franja,
  puedeEditar,
  reintentando,
  onReintentar,
}: {
  franja: Franja;
  puedeEditar: boolean;
  reintentando: boolean;
  onReintentar: () => void;
}) {
  return (
    <div role="alert" className="space-y-2 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
      <p className="font-semibold">{franja.titulo}</p>
      {franja.queSeHizo && <p>{franja.queSeHizo}</p>}
      {franja.pendientes.length > 0 && (
        <p>
          Marcados:{" "}
          {franja.pendientes.map((p) => `${nombreDelMolino(p.molino)}, ${fechaLegible(p.fecha)}`).join(" · ")}.{" "}
          {franja.avisoDeLosMarcados}
        </p>
      )}
      <p>{franja.explicacion}</p>
      {franja.tipo === "fallo" && franja.detalle && (
        <p>
          {/* No dice «Google»: acá cae también lo que nunca llegó a Google —la lectura
              de la base, o un fallo de red del navegador en el reintento—. */}
          Lo que contestó, sin traducir: <span className="break-words font-mono text-xs">{franja.detalle}</span>
        </p>
      )}
      {/*
        El del freno **no va en monospace ni se presenta como «lo que contestó»**: no es
        un error de Google sino un texto que escribió este sistema para que lo lea una
        persona, y es el único lugar donde está escrito qué hacer —y, en el freno del
        bloque que quedaría vacío, qué NO hacer—. La explicación de arriba manda a
        leerlo justamente porque desde allá no se sabe cuál de los dos frenos es.
      */}
      {franja.tipo === "freno" && franja.detalle && <p>{franja.detalle}</p>}
      {franja.puedeReintentar && puedeEditar && (
        <button type="button" className="btn-secondary" disabled={reintentando} onClick={onReintentar}>
          {reintentando ? "Probando…" : "Probar de nuevo"}
        </button>
      )}
    </div>
  );
}
