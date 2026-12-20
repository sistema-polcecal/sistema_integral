"use client";

import { useRef, useState } from "react";
import InfoTip from "@/components/InfoTip";
import { useRouter } from "next/navigation";
import {
  arrancaElBloqueFinal,
  comoSeEscribe,
  detalleDeLaColumna,
  emisionComoSeLee,
  fechaDelReporte,
  marcaDelDesvio,
  pieDelReporte,
  tituloDelJuego,
  type Reporte,
  type TablaDelReporte,
} from "@/lib/calidad/ensayos/reporte";

/**
 * El reporte del día, con la forma de la planilla que calidad ya reparte:
 * encabezados verdes, una columna por muestra y los acumulados resaltados.
 *
 * **Una tabla por juego de tamices.** La primera es la del formato de siempre;
 * las que siguen son las mediciones con otra granulometría —un Calcio tamiza
 * desde #6— y llevan sus propias filas. Antes esas mallas se avisaban al pie y
 * sus números no aparecían en ningún lado.
 *
 * **El guión es un dato.** Donde dice `-` es que esa determinación no se midió,
 * y un cero ahí se leería como que dio cero — es la distinción que el archivo
 * de Excel perdía escribiéndola de seis formas distintas.
 *
 * **Y el pie dice contra qué se comparó cada columna**, por el mismo motivo:
 * una columna de un producto sin límites se ve igual que una que pasó el
 * control, y quien recibe el PDF concluye que está todo bien. Al 03/12/2026 son
 * dos productos con límites de 22 — ver `pieDelReporte`.
 *
 * Los estilos de la tabla van en `style` y no en clases de Tailwind: `html2pdf`
 * rasteriza el nodo con `html2canvas`, y los colores de fondo puestos por
 * utilidades a veces no llegan al PDF. Acá el fondo del encabezado es el dato
 * que distingue una fila de otra, así que no puede depender de eso.
 *
 * ---
 *
 * **Lo que cambió el 04/12/2026, y por qué.** Hasta ese día esto era una grilla
 * sin encabezado, con todas las filas pesando lo mismo y con el color como
 * única señal de un desvío. Las cinco cosas, cada una con lo que la justifica:
 *
 * 1. **Tiene encabezado de informe** —logo, título, la fecha de los ensayos y
 *    quién lo emite—. Lo que se reparte es un PDF suelto, y sin eso llegaba una
 *    hoja apaisada con un cuadro verde en el medio.
 * 2. **El bloque que no es granulometría va separado.** El peso volumétrico y
 *    la humedad son determinaciones sueltas; pegadas abajo de la serie de
 *    tamices parecían su final — ver `arrancaElBloqueFinal`.
 * 3. **La primera columna queda fija al scrollear de costado.** Un día llegó a
 *    diez muestras: sin esto, en el teléfono se termina mirando una columna de
 *    números sin saber si es la #100 o la humedad.
 * 4. **Un desvío lleva flecha además del rojo**, que no sobrevive a una
 *    fotocopia — y la flecha dice de qué lado se fue, que el color no decía.
 * 5. **Dos muestras del mismo producto sin observación se numeran.** Medido:
 *    pasa 6 veces en las 175 muestras cargadas, y hoy esas dos columnas tienen
 *    el encabezado idéntico — ver `detalleDeLaColumna`.
 */

const VERDE_ENCABEZADO = "#C6E0B4";
const VERDE_DESTACADO = "#E2EFDA";
const GRIS_GRILLA = "#D9D9D9";
const RAYA_DE_BLOQUE = "#94A3B8";
const ROJO = "#B91C1C";

/**
 * Los bordes de una celda, **dibujados de a uno y no por `border-collapse`**.
 *
 * La tabla usa `border-separate` con `border-spacing: 0` porque es la única
 * forma de que la primera columna pueda quedarse quieta: WebKit recorta una
 * celda `sticky` dentro de una tabla colapsada —es la misma trampa que ya mordió
 * en la grilla de Disponibilidad—. Con el modelo separado cada celda dibuja su
 * propio borde, así que si las cuatro se declararan se verían de 2 px entre dos
 * celdas vecinas: cada una pone **derecha y abajo**, y las de la primera fila y
 * la primera columna agregan la suya para cerrar el marco.
 *
 * El color lo decide el fondo de la celda, que es lo que mantiene el aspecto de
 * la planilla: sobre verde la línea es blanca —se lee como una junta— y sobre
 * blanco es gris.
 */
function bordes(opciones: {
  verde: boolean;
  primeraFila: boolean;
  primeraColumna: boolean;
  arrancaBloque?: boolean;
}) {
  const color = opciones.verde ? "#FFFFFF" : GRIS_GRILLA;
  return {
    borderRight: `1px solid ${color}`,
    borderBottom: `1px solid ${color}`,
    borderLeft: opciones.primeraColumna ? `1px solid ${color}` : undefined,
    // La raya del bloque le gana al borde de arriba: es lo que separa la
    // granulometría de lo que no lo es.
    borderTop: opciones.arrancaBloque
      ? `2px solid ${RAYA_DE_BLOQUE}`
      : opciones.primeraFila
        ? `1px solid ${color}`
        : undefined,
  };
}

function Tabla({ tabla, fecha }: { tabla: TablaDelReporte; fecha: string }) {
  const bloqueFinal = arrancaElBloqueFinal(tabla.filas);

  return (
    <table
      style={{
        // Separado y no colapsado: ver `bordes`.
        borderCollapse: "separate",
        borderSpacing: 0,
        fontSize: 13,
        fontFamily: "Calibri, Arial, sans-serif",
        color: "#1E293B",
        // Cifras del mismo ancho: una columna de números que no alinea se lee
        // como una lista de palabras.
        fontVariantNumeric: "tabular-nums",
      }}
    >
      <thead>
        <tr>
          <th
            style={{
              background: VERDE_ENCABEZADO,
              ...bordes({ verde: true, primeraFila: true, primeraColumna: true }),
              padding: "6px 10px",
              textAlign: "left",
              fontWeight: 600,
              minWidth: 170,
              // La columna de rótulos se queda quieta al scrollear de costado.
              // Un día tuvo diez muestras y en un teléfono entra una sola.
              position: "sticky",
              left: 0,
              zIndex: 2,
            }}
          >
            Determinación
            {/*
              La fecha se repite acá aunque el encabezado del informe ya la
              lleve grande: `pagebreak.avoid: "table"` puede mandar la segunda
              tabla a la página siguiente, donde ese encabezado no está. Una
              tabla de resultados sin fecha, suelta en una hoja, no se puede
              archivar.
            */}
            <div style={{ fontSize: 11, fontWeight: 400, color: "#475569" }}>
              {fechaDelReporte(fecha)}
            </div>
            {/*
              Y lo que distingue a una segunda tabla del mismo día es su juego
              de tamices: sin esto, dos tablas con el mismo encabezado parecen
              un error de armado.
            */}
            {!tabla.esElFormato && (
              <div style={{ fontSize: 11, fontWeight: 400, color: "#475569" }}>
                Tamices {tituloDelJuego(tabla.mallas)}
              </div>
            )}
          </th>

          {tabla.columnas.map((c, i) => {
            const detalle = detalleDeLaColumna(tabla.columnas, i);
            return (
              <th
                key={c.muestra_id}
                style={{
                  background: "#FFFFFF",
                  ...bordes({ verde: false, primeraFila: true, primeraColumna: false }),
                  padding: "6px 14px",
                  textAlign: "center",
                  fontWeight: 600,
                  minWidth: 110,
                }}
              >
                {c.producto}
                {/*
                  La observación es lo que distingue dos muestras del mismo
                  producto el mismo día —un despacho de la mañana y uno de la
                  tarde—, y cuando no hay, el número de muestra.
                */}
                {detalle && (
                  <div style={{ fontSize: 11, fontWeight: 400, color: "#64748B" }}>{detalle}</div>
                )}
                {/*
                  Y si esa columna no se comparó contra nada, lo dice al lado
                  del producto. El pie lo explica una vez en prosa; acá está
                  donde se mira el número.
                */}
                {!c.tieneLimites && (
                  <div style={{ fontSize: 10, fontWeight: 400, color: "#94A3B8", fontStyle: "italic" }}>
                    sin límites
                  </div>
                )}
              </th>
            );
          })}
        </tr>
      </thead>

      <tbody>
        {tabla.filas.map((fila, i) => {
          const arrancaBloque = i === bloqueFinal;
          const fondo = fila.destacada ? VERDE_DESTACADO : "#FFFFFF";

          return (
            <tr key={fila.etiqueta}>
              <td
                style={{
                  background: fila.destacada ? VERDE_DESTACADO : VERDE_ENCABEZADO,
                  ...bordes({
                    verde: true,
                    primeraFila: false,
                    primeraColumna: true,
                    arrancaBloque,
                  }),
                  padding: "5px 10px",
                  textAlign: "left",
                  fontWeight: fila.destacada ? 600 : 400,
                  position: "sticky",
                  left: 0,
                  zIndex: 1,
                }}
              >
                {fila.etiqueta}
              </td>

              {tabla.columnas.map((c) => {
                const celda = c.celdas[i];
                const marca = marcaDelDesvio(celda);
                return (
                  <td
                    key={c.muestra_id}
                    style={{
                      background: fondo,
                      ...bordes({
                        verde: false,
                        primeraFila: false,
                        primeraColumna: false,
                        arrancaBloque,
                      }),
                      padding: "5px 10px",
                      textAlign: "center",
                      // Un desvío se ve también acá: el reporte es lo que mira
                      // quien no entra al sistema.
                      color: marca ? ROJO : undefined,
                      // El acumulado es el número que se mira: va en negrita
                      // aunque esté en especificación.
                      fontWeight: marca || fila.destacada ? 600 : undefined,
                      whiteSpace: "nowrap",
                    }}
                  >
                    {comoSeEscribe(fila, celda)}
                    {/*
                      La flecha es la señal que sobrevive a una fotocopia, y
                      dice para qué lado se fue. El color solo no hacía ninguna
                      de las dos cosas.
                    */}
                    {marca && <span style={{ marginLeft: 3 }}>{marca}</span>}
                  </td>
                );
              })}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/**
 * El encabezado del informe.
 *
 * **Entra al PDF y por eso existe.** Lo que se reparte es un archivo suelto que
 * alguien abre días después: sin esto llegaba una hoja apaisada con un cuadro
 * verde en el medio, sin decir de qué planta es, de qué día son los ensayos ni
 * quién lo sacó.
 *
 * El logo se sirve de `/logo.png`, el mismo camino que ya usa el PDF de la
 * planificación del taller — o sea que se sabe que `html2canvas` lo rasteriza.
 */
function Encabezado({
  fecha,
  emitidoPor,
  emitidoEl,
}: {
  fecha: string;
  emitidoPor: string;
  emitidoEl: string;
}) {
  return (
    <div style={{ marginBottom: 14, fontFamily: "Calibri, Arial, sans-serif", color: "#1E293B" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <img src="/logo.png" alt="" style={{ width: 44, height: 44, objectFit: "contain" }} />

        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 19, fontWeight: 700, letterSpacing: 0.5 }}>
            INFORME DE ENSAYOS
          </div>
          <div style={{ fontSize: 12, color: "#475569" }}>
            Laboratorio de Calidad · Polcecal / Polysan
          </div>
        </div>

        <div style={{ textAlign: "right" }}>
          <div style={{ fontSize: 10, color: "#64748B", textTransform: "uppercase" }}>
            Fecha de los ensayos
          </div>
          <div style={{ fontSize: 19, fontWeight: 700 }}>{fechaDelReporte(fecha)}</div>
        </div>
      </div>

      <div style={{ borderTop: `2px solid ${RAYA_DE_BLOQUE}`, marginTop: 8, paddingTop: 5 }}>
        <span style={{ fontSize: 11, color: "#64748B" }}>
          Emitido el {emisionComoSeLee(emitidoEl)} por {emitidoPor}
        </span>
      </div>
    </div>
  );
}

/**
 * Qué se comparó y qué no, y qué quieren decir las dos marcas.
 *
 * **Nunca dice «está todo bien».** Dice contra qué se comparó, que es lo único
 * que el reporte sabe: afirmar que algo pasó un control que no existe es el
 * error que esto viene a sacar.
 */
function Pie({ reporte }: { reporte: Reporte }) {
  const { sinLimites, hayComparacion } = pieDelReporte(reporte);
  if (!hayComparacion && sinLimites.length === 0) return null;

  return (
    <div
      style={{
        marginTop: 14,
        fontSize: 11,
        fontFamily: "Calibri, Arial, sans-serif",
        color: "#475569",
        lineHeight: 1.5,
      }}
    >
      {hayComparacion && (
        <div>
          <span style={{ color: ROJO, fontWeight: 600 }}>En rojo, con ↑ o ↓</span>, lo que quedó
          fuera de los límites cargados para ese producto: ↑ por encima del máximo, ↓ por debajo
          del mínimo.
        </div>
      )}
      {sinLimites.length > 0 && (
        <div>
          <strong>Sin límites cargados, así que no se comparó contra nada:</strong>{" "}
          {sinLimites.join(" · ")}.
        </div>
      )}
      <div>Un guión es una determinación que no se midió, que no es lo mismo que un cero.</div>
    </div>
  );
}

export default function ReporteClient({
  reporte,
  emitidoPor,
  emitidoEl,
}: {
  reporte: Reporte;
  emitidoPor: string;
  emitidoEl: string;
}) {
  const router = useRouter();
  const contenido = useRef<HTMLDivElement>(null);
  const [generando, setGenerando] = useState(false);

  async function descargarPDF() {
    const el = contenido.current;
    if (!el) return;
    setGenerando(true);
    try {
      const html2pdf = (await import("html2pdf.js")).default;
      await html2pdf()
        .set({
          margin: [10, 10, 10, 10],
          filename: `ensayos-${reporte.fecha}.pdf`,
          image: { type: "jpeg", quality: 0.98 },
          html2canvas: { scale: 2, useCORS: true, letterRendering: true },
          // Apaisado: con cinco muestras en un día la tabla no entra en vertical.
          jsPDF: { unit: "mm", format: "a4", orientation: "landscape" },
          // Que una tabla no quede cortada entre dos páginas.
          pagebreak: { mode: ["css", "legacy"], avoid: "table" },
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
        } as any)
        .from(el)
        .save();
    } finally {
      setGenerando(false);
    }
  }

  const muestras = reporte.tablas.reduce((n, t) => n + t.columnas.length, 0);

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4 md:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Reporte del día</h1>
          <p className="text-sm text-slate-500">
            {muestras === 0
              ? "No hay muestras cargadas en esta fecha."
              : `${muestras} ${muestras === 1 ? "muestra" : "muestras"}${
                  reporte.tablas.length > 1
                    ? ` en ${reporte.tablas.length} tablas, una por juego de tamices.`
                    : "."
                }`}
            <InfoTip className="ml-1" text="Cada columna es una muestra y no un promedio: dos despachos del mismo día salen como dos columnas, porque promediarlos esconde que una se fue. Un guión es que no se midió, no que dio cero." />
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            value={reporte.fecha}
            onChange={(e) => router.push(`/calidad/ensayos/reporte?fecha=${e.target.value}`)}
            className="rounded border border-slate-300 px-2 py-1.5 text-sm"
          />
          <button
            onClick={descargarPDF}
            disabled={generando || muestras === 0}
            className="rounded bg-slate-900 px-3 py-1.5 text-sm text-white disabled:opacity-50"
          >
            {generando ? "Generando…" : "Descargar PDF"}
          </button>
        </div>
      </div>

      {muestras > 0 && (
        /*
         * El scroll va ACÁ AFUERA y nunca adentro del nodo del PDF: `html2canvas`
         * rasteriza lo que ve, así que un `overflow` adentro recortaría las
         * columnas que no entran en la pantalla. Y es este div el que hace de
         * carril para la columna `sticky`.
         */
        <div className="overflow-x-auto">
          {/*
            Lo que entra al PDF es este nodo, y **se deja en `display: block`**.
            No es cosmético: el 04/12/2026 se probó con `inline-block` —para que
            el encabezado se estirara hasta la tabla más ancha— y `html2canvas`
            dibujó **sólo los descendientes posicionados**. El PDF salía con la
            columna verde, las dos flechas de desvío y nada más: ni un número,
            ni un nombre de producto, ni el logo. En pantalla se veía perfecto.

            Y la razón por la que `inline-block` no hacía falta: `html2canvas`
            clona el nodo y le da el ancho de su `scrollWidth`, así que el
            encabezado y el pie se estiran solos hasta la tabla y **el desborde
            horizontal se captura entero**. Medido ese día con la ventana en
            375 px: nodo de 338, tabla de 830, y el PDF salió con las seis
            columnas.
          */}
          <div ref={contenido} style={{ background: "#FFFFFF", padding: 12 }}>
            <Encabezado fecha={reporte.fecha} emitidoPor={emitidoPor} emitidoEl={emitidoEl} />

            {reporte.tablas.map((tabla, i) => (
              <div
                key={tabla.esElFormato ? "formato" : tabla.mallas.join("-")}
                style={{ marginTop: i === 0 ? 0 : 20 }}
              >
                <Tabla tabla={tabla} fecha={reporte.fecha} />
              </div>
            ))}

            {/*
              El pie entra al PDF junto con las tablas, y no afuera: lo que se
              reparte es el PDF, y ahí es donde hace falta.
            */}
            <Pie reporte={reporte} />
          </div>
        </div>
      )}
    </div>
  );
}
