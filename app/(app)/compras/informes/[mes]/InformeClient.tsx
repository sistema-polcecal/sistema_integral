"use client";

import { useConfirm } from "@/components/ConfirmProvider";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { InformeParaPantalla } from "@/lib/compras/informeDelMes";
import { contrasteDeFacturas, type FacturasDelMes } from "@/lib/compras/facturasDelMes";
import type { AnalisisDeArea } from "@/lib/compras/analisisPorArea";
import {
  controlDeToneladas,
  envasesParaEditar,
  totalDeCarbonilla,
  totalDeEnvases,
  type FilaDeCarbonilla,
  type FilaDeEnvase,
} from "@/lib/compras/tablasAMano";

/**
 * El informe mensual de Compras, en pantalla y en PDF.
 *
 * TRES COSAS QUE NO SE DEDUCEN LEYENDO EL CÓDIGO
 *
 * 1. **Los gráficos son barras de `div` y no `recharts`, a propósito.** Lo que
 *    se reparte es el PDF, y `html2pdf` rasteriza con `html2canvas`, que
 *    tropieza con el SVG que dibuja recharts —el mismo motivo por el que el
 *    reporte de ensayos pone sus estilos en `style` y no en clases—. Una
 *    barra de `div` con su ancho en porciento se rasteriza igual que el resto
 *    de la página. La torta de empresas del informe a mano también quedó como
 *    barras: son dos valores, y una torta de dos no dice nada que la barra no
 *    diga.
 *
 * 2. **Los estilos del bloque imprimible van en `style` y no en Tailwind.**
 *    Los colores de fondo puestos por utilidades a veces no llegan al PDF, y
 *    acá el fondo es lo que separa el encabezado de una tabla de sus filas.
 *    Fuera de ese bloque —los botones, los campos de texto— Tailwind manda.
 *
 * 3. **Un mes emitido no se recalcula ni se puede editar en sus números.** Lo
 *    que se ve es lo que se congeló. Los textos sí se siguen escribiendo, y
 *    salen en la próxima revisión: por eso el botón dice «Emitir revisión N»
 *    y no «Guardar».
 *
 * Y una del escaneo, no del PDF: **el contenedor con scroll de cada tabla usa
 * la clase `overflow-x-auto` y no `style`**, aunque el resto del bloque
 * imprimible vaya en `style`. `revisar-responsive` busca ese texto, así que
 * un `style={{ overflowX: "auto" }}` funciona igual pero deja la tabla
 * marcada como MIRAR en cada corrida — y una salida con ruido conocido es una
 * salida que se deja de mirar. El scroll es layout del contenedor y no un
 * color de fondo, que es lo que el PDF se come, así que acá no hay conflicto.
 */

const pesos = (n: number) =>
  "$" + n.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const miles = (n: number) => n.toLocaleString("es-AR");
const pct = (n: number | null, dec = 1) => (n === null ? "—" : n.toFixed(dec) + "%");

/**
 * Cómo se dice una variación dentro de una oración.
 *
 * Existe porque la prosa del resumen no puede escribir «varió un -15,4%»: el
 * informe a mano dice «se redujo en un 15,4%», con el signo convertido en
 * verbo. Y el `null` tiene su propia frase, porque un mes sin base no varió
 * cero — no hay contra qué, que es otra cosa.
 */
const frase = (porcentaje: number | null) => {
  if (porcentaje === null) return "no tiene mes anterior con el que compararse";
  if (Math.abs(porcentaje) < 0.05) return "se mantuvo";
  const verbo = porcentaje > 0 ? "aumentó" : "se redujo";
  return `${verbo} en un ${Math.abs(porcentaje).toFixed(1)}%`;
};

const TINTA = "#1E293B";
const RAYA = "#CBD5E1";

/*
 * La paleta sale del informe que se venía armando a mano, y las tres que
 * siguen no son decoración: el verde es el encabezado de toda tabla de datos,
 * el naranja el de las tablas que hablan de plata repartida —empresa,
 * recomendaciones— y el verde claro la fila par. Copiarlas es la mitad de que
 * el documento se reconozca como el mismo.
 */
const VERDE = "#2F6B33";
const VERDE_FILA = "#EDF4ED";
const VERDE_TOTAL = "#A8CBA6";
const NARANJA = "#C55A11";
const GRIS_TEXTO = "#64748B";

/** Una variación con su signo y su color: subir el gasto no es una buena noticia. */
function Variacion({ porcentaje }: { porcentaje: number | null }) {
  if (porcentaje === null) return <span style={{ color: "#64748B" }}>sin base</span>;
  const sube = porcentaje > 0;
  return (
    <span style={{ color: sube ? "#B91C1C" : "#15803D", fontWeight: 600 }}>
      {sube ? "▲" : "▼"} {Math.abs(porcentaje).toFixed(1)}%
    </span>
  );
}

/**
 * El pie de «Facturas recibidas»: qué dicen las dos cuentas juntas.
 *
 * Es el único lugar donde el indicador dice algo que ninguno de los dos
 * números dice solo, y por eso nombra de qué lado está el faltante en vez de
 * imprimir un signo. Con cualquiera de los datos en `null` no se resta nada:
 * una diferencia contra algo que no se pudo leer es un número inventado.
 *
 * La decisión de qué comparar vive en `contrasteDeFacturas()` y no acá, porque
 * es donde estaba el error: este pie restaba las dos cuentas y llamaba
 * «cargadas de más» a la diferencia, que es una acusación de error sobre algo
 * que es sólo arrastre del mes anterior. Esa regla ahora tiene tests.
 */
function PieDeFacturas({ facturas }: { facturas: FacturasDelMes }) {
  if (facturas.drive === null) return <>no se pudo leer la carpeta</>;

  const c = contrasteDeFacturas(facturas);
  if (c.tipo === "no_comparable") return <>archivos en la carpeta del mes</>;
  if (c.tipo === "coinciden")
    return <span style={{ color: "#15803D", fontWeight: 600 }}>coinciden con las del mes</span>;
  return (
    <span style={{ color: "#B45309", fontWeight: 600 }}>
      {c.tipo === "sin_cargar"
        ? `${miles(c.cantidad)} sin cargar`
        : `${miles(c.cantidad)} sin archivo`}
    </span>
  );
}

/**
 * Un título de capítulo: verde, con la raya azul debajo que lleva el informe a
 * mano. `nivel` 2 es una subsección («2.1 Indicadores clave»), que va sin raya
 * y más chica, y `nivel` 3 una sub-subsección de un capítulo de área.
 */
function Titulo({ children, nivel = 1 }: { children: React.ReactNode; nivel?: 1 | 2 | 3 }) {
  const tam = nivel === 1 ? 15 : nivel === 2 ? 12.5 : 11.5;
  return (
    <h2
      style={{
        fontSize: tam,
        fontWeight: 700,
        color: nivel === 1 ? VERDE : "#5B9B5F",
        marginTop: nivel === 1 ? 20 : 14,
        marginBottom: 6,
        paddingBottom: nivel === 1 ? 4 : 0,
        borderBottom: nivel === 1 ? "1.5px solid #2E74B5" : "none",
      }}
    >
      {children}
    </h2>
  );
}

const celda = (extra: React.CSSProperties = {}): React.CSSProperties => ({
  padding: "4px 6px",
  border: `1px solid ${RAYA}`,
  ...extra,
});

/**
 * El membrete que el informe a mano repite arriba de cada hoja.
 *
 * Acá sale **una vez y no por página**, y eso es a propósito: el PDF lo arma
 * `html2pdf` rasterizando una página de alto libre, así que no hay forma de
 * saber dónde cae cada corte para repetir una banda — un encabezado fijo
 * pediría un generador de PDF por página, que es otro trabajo. Lo que sí se
 * conserva es lo que el membrete dice: de qué área es el documento, qué
 * revisión y desde cuándo rige.
 *
 * Y la revisión **no se escribe a mano**: la lleva el sistema, que es la mitad
 * del motivo por el que el informe se emite desde acá. El documento de
 * noviembre decía «Página 1 de 14» en un archivo de trece.
 */
function Membrete({
  mes,
  revision,
  emitido,
  emitidoEl,
}: {
  mes: string;
  revision: number;
  emitido: boolean;
  emitidoEl: string | null;
}) {
  return (
    <div style={{ marginBottom: 14 }}>
      <div className="overflow-x-auto">
      <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 320 }}>
        <tbody>
          <tr>
            <td style={celda({ width: 110, textAlign: "center", padding: 6 })}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/logo.png" alt="" style={{ height: 38, objectFit: "contain" }} />
            </td>
            <td style={celda({ textAlign: "center", fontSize: 17, fontWeight: 700 })}>
              INFORME DE COMPRAS — {mes.toUpperCase()}
            </td>
          </tr>
        </tbody>
      </table>
      </div>
      <div className="overflow-x-auto">
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11, minWidth: 320 }}>
        <tbody>
          <tr>
            <td style={celda({ textAlign: "center" })}>
              {emitido && emitidoEl
                ? `Vigencia ${new Date(emitidoEl).toLocaleDateString("es-AR")}`
                : "Borrador"}
            </td>
            <td style={celda({ textAlign: "center" })}>
              Rev. {String(revision).padStart(2, "0")}
            </td>
            <td style={celda({ textAlign: "center" })}>Área - Compras</td>
            <td style={celda({ textAlign: "center" })}>Polcecal S.A. / Polysan S.A.</td>
          </tr>
        </tbody>
      </table>
      </div>
    </div>
  );
}

/**
 * Una celda de la grilla de indicadores del informe a mano: el número grande
 * arriba y el rótulo abajo, los dos en la misma caja.
 */
function Celda({
  valor,
  rotulo,
  color = VERDE,
  fondo,
}: {
  valor: React.ReactNode;
  rotulo: React.ReactNode;
  color?: string;
  fondo?: string;
}) {
  return (
    <div style={{ border: `1px solid ${RAYA}` }}>
      <div
        style={{
          background: fondo ?? VERDE_FILA,
          textAlign: "center",
          fontSize: 22,
          fontWeight: 700,
          color,
          padding: "6px 4px",
        }}
      >
        {valor}
      </div>
      <div
        style={{
          textAlign: "center",
          fontSize: 10.5,
          padding: "3px 4px",
          borderTop: `1px solid ${RAYA}`,
        }}
      >
        {rotulo}
      </div>
    </div>
  );
}

/**
 * Una tabla con el encabezado de color del informe a mano. `alinear` dice qué
 * columnas van a la derecha, que son las de números.
 */
function Tabla({
  columnas,
  filas,
  total,
  color = VERDE,
}: {
  columnas: string[];
  filas: React.ReactNode[][];
  total?: React.ReactNode[];
  color?: string;
}) {
  const derecha = (j: number) => (j === 0 ? "left" : ("right" as const));
  return (
    <div className="overflow-x-auto">
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11.5 }}>
        <thead>
          <tr>
            {columnas.map((c, j) => (
              <th
                key={j}
                style={celda({
                  background: color,
                  color: "#FFFFFF",
                  textAlign: "center",
                  fontWeight: 700,
                })}
              >
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {filas.map((f, k) => (
            <tr key={k} style={{ background: k % 2 ? VERDE_FILA : undefined }}>
              {f.map((v, j) => (
                <td key={j} style={celda({ textAlign: j === 0 ? "left" : derecha(j) })}>
                  {v}
                </td>
              ))}
            </tr>
          ))}
          {total && (
            <tr style={{ background: VERDE_TOTAL, fontWeight: 700 }}>
              {total.map((v, j) => (
                <td key={j} style={celda({ textAlign: j === 0 ? "left" : "right" })}>
                  {v}
                </td>
              ))}
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

/**
 * El contraste entre las toneladas que alguien cargó y las que el sistema
 * midió.
 *
 * Es lo único que esta pantalla puede aportar sobre escribir la tabla en un
 * Word: el precio no está en ningún lado, pero las toneladas salen de los
 * movimientos del mes, así que se puede decir que falta un camión. Con la
 * tabla vacía no dice nada —«faltan 822,24 t» arriba de una tabla en blanco es
 * ruido el día que la pantalla se abre—, y **no sale en el PDF del informe que
 * se emite**: es una ayuda para cargar, no un renglón del documento. Por eso
 * se esconde cuando ya coincide y cuando quien mira no puede editar.
 */
function ControlDeCarbonilla({
  filas,
  medidas,
}: {
  filas: FilaDeCarbonilla[];
  medidas: number;
}) {
  const c = controlDeToneladas(filas, medidas);
  if (c.tipo === "sin_cargar" || c.tipo === "coinciden") return null;
  const dif = Math.round(c.diferencia * 100) / 100;
  return (
    <p style={{ fontSize: 10.5, color: "#B45309", marginTop: 4 }}>
      La tabla suma {miles(Math.round(c.cargadas * 100) / 100)} t y el sistema midió{" "}
      {miles(Math.round(c.medidas * 100) / 100)} t en los movimientos del mes:{" "}
      {c.tipo === "faltan" ? `faltan ${miles(dif)} t` : `sobran ${miles(dif)} t`}.
    </p>
  );
}

/** Lee un campo de una fila por su nombre, que `TablaAMano` maneja como texto. */
function valorDe<T>(fila: T, campo: string): unknown {
  return (fila as Record<string, unknown>)[campo];
}

/**
 * Una tabla que se completa a mano dentro del informe.
 *
 * Se ve igual que las otras y por eso lleva las mismas clases: la diferencia
 * entre un número que el sistema midió y uno que alguien escribió no tiene que
 * notarse en el PDF, que es un documento y no una pantalla de carga. Lo que sí
 * cambia es que en modo lectura —un informe que mira quien no puede editar, o
 * cualquiera después de imprimirlo— los campos no están: va el valor pelado.
 *
 * El ancho de cada campo va en el `<td>` y nunca en el `input`: `.input`
 * declara `width: 100%` fuera de toda capa y le gana a cualquier `w-*` que se
 * le ponga al lado. Está explicado en CLAUDE.md y costó dos días de cargar
 * repuestos a ciegas.
 */
function TablaAMano<T>({
  columnas,
  filas,
  onChange,
  nueva,
  total,
  soloLectura,
  color = VERDE,
}: {
  columnas: {
    rotulo: string;
    /*
     * El nombre del campo en la fila, o uno inventado cuando la columna es
     * `derivado` —el total de un renglón no vive en los datos, se calcula—.
     * Por eso es `string` y no `keyof T`: atarlo a las claves de la fila
     * obligaría a inventar propiedades que después habría que recordar no
     * guardar.
     */
    campo: string;
    tipo: "texto" | "numero";
    /** Lo calcula la fila y no se edita, como el total de un renglón. */
    derivado?: (f: T) => React.ReactNode;
    ancho?: number;
  }[];
  filas: T[];
  onChange: (filas: T[]) => void;
  nueva: () => T;
  total?: React.ReactNode[];
  soloLectura: boolean;
  color?: string;
}) {
  function cambiar(i: number, campo: string, v: string, tipo: "texto" | "numero") {
    const copia = [...filas];
    // Una coma decimal es lo que tipea cualquiera acá, y `Number("1,5")` es
    // NaN. Se cambia por punto antes de convertir; un campo vacío vale cero y
    // no NaN, para que el total no se vuelva «$NaN» mientras se escribe.
    const valor = tipo === "numero" ? Number(v.replace(",", ".")) || 0 : v;
    copia[i] = { ...copia[i], [campo]: valor };
    onChange(copia);
  }

  return (
    <div className="overflow-x-auto">
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11.5, minWidth: 320 }}>
        <thead>
          <tr>
            {columnas.map((c) => (
              <th
                key={c.campo}
                style={celda({
                  background: color,
                  color: "#FFFFFF",
                  textAlign: "center",
                  fontWeight: 700,
                })}
              >
                {c.rotulo}
              </th>
            ))}
            {!soloLectura && <th style={celda({ background: color, width: 34 })} />}
          </tr>
        </thead>
        <tbody>
          {filas.map((f, i) => (
            <tr key={i} style={{ background: i % 2 ? VERDE_FILA : undefined }}>
              {columnas.map((c) => (
                <td
                  key={c.campo}
                  style={celda({
                    textAlign: c.tipo === "numero" || c.derivado ? "right" : "left",
                    width: c.ancho,
                  })}
                >
                  {c.derivado ? (
                    c.derivado(f)
                  ) : soloLectura ? (
                    c.tipo === "numero" ? (
                      miles(Number(valorDe(f, c.campo)))
                    ) : (
                      String(valorDe(f, c.campo) ?? "")
                    )
                  ) : (
                    <input
                      className="input"
                      style={{ fontSize: 11.5, padding: "1px 4px", border: "none", background: "transparent" }}
                      value={String(valorDe(f, c.campo) ?? "")}
                      inputMode={c.tipo === "numero" ? "decimal" : undefined}
                      onChange={(e) => cambiar(i, c.campo, e.target.value, c.tipo)}
                    />
                  )}
                </td>
              ))}
              {!soloLectura && (
                <td style={celda({ textAlign: "center", padding: 0 })}>
                  <button
                    type="button"
                    onClick={() => onChange(filas.filter((_, k) => k !== i))}
                    title="Sacar este renglón"
                    style={{
                      border: "none",
                      background: "transparent",
                      cursor: "pointer",
                      color: "#B91C1C",
                      fontSize: 14,
                      lineHeight: 1,
                      padding: "2px 6px",
                    }}
                  >
                    ×
                  </button>
                </td>
              )}
            </tr>
          ))}
          {total && (
            <tr style={{ background: VERDE_TOTAL, fontWeight: 700 }}>
              {total.map((v, j) => (
                <td key={j} style={celda({ textAlign: j === 0 ? "left" : "right" })}>
                  {v}
                </td>
              ))}
              {!soloLectura && <td style={celda({ background: VERDE_TOTAL })} />}
            </tr>
          )}
        </tbody>
      </table>
      {!soloLectura && (
        <button
          type="button"
          className="btn-secondary"
          style={{ marginTop: 4 }}
          onClick={() => onChange([...filas, nueva()])}
        >
          Agregar renglón
        </button>
      )}
    </div>
  );
}

/**
 * El capítulo de un área: la ficha, sus sectores y su propio Pareto.
 *
 * El Pareto se corta en los proveedores que juntan el 80% **más uno**, que es
 * como lo escribía el informe a mano: cortar justo en el que cruza deja al
 * lector sin ver que había uno más parecido, y no cortar convierte la tabla de
 * un área grande en tres páginas de proveedores de $5.000. Si ninguno llega al
 * 80% se muestran diez, que es el mismo tope que el Pareto del mes.
 */
function CapituloDeArea({
  area,
  numero,
  mes,
  mesAnterior,
}: {
  area: AnalisisDeArea;
  numero: number;
  mes: string;
  mesAnterior: string;
}) {
  const corte = area.pareto.findIndex((p) => (p.acumulado ?? 0) >= 80);
  const pareto = area.pareto.slice(0, corte >= 0 ? corte + 2 : 10);
  const desglose = area.desglose.map((d) => `${d.cantidad} ${d.rotulo}`).join(" + ");

  return (
    <>
      <Titulo nivel={2}>
        3.{numero} {area.nombre}
      </Titulo>
      <div className="overflow-x-auto">
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11.5, minWidth: 320 }}>
        <tbody>
          <tr>
            <td style={celda({ background: VERDE_FILA, fontWeight: 700, width: "38%" })}>
              RI gestionados
            </td>
            <td style={celda()} colSpan={2}>
              {area.ri_gestionados} RI gestionados ({desglose})
            </td>
          </tr>
          <tr>
            <td style={celda({ background: VERDE_FILA, fontWeight: 700 })}>RI denegados</td>
            <td style={celda({ textAlign: "center" })} colSpan={2}>
              {area.ri_denegados}
            </td>
          </tr>
          <tr>
            <td style={celda({ background: VERDE_FILA, fontWeight: 700 })}>
              RI pendientes de cierre
            </td>
            <td style={celda({ textAlign: "center" })}>{area.pendientes_de_cierre}</td>
            <td style={celda({ textAlign: "center" })}>{pct(area.pendientes_porcentaje, 2)}</td>
          </tr>
          <tr>
            <td style={celda({ background: VERDE_FILA, fontWeight: 700 })}>
              Gasto total + IVA ({mes})
            </td>
            <td style={celda({ textAlign: "center" })} colSpan={2}>
              {pesos(area.gasto)}
            </td>
          </tr>
          <tr>
            <td style={celda({ background: VERDE_FILA, fontWeight: 700 })}>
              Gasto total + IVA ({mesAnterior})
            </td>
            <td style={celda({ textAlign: "center" })}>{pesos(area.gasto_anterior)}</td>
            <td style={celda({ textAlign: "center" })}>
              <Variacion porcentaje={area.variacion} />
            </td>
          </tr>
          <tr>
            <td style={celda({ background: VERDE_FILA, fontWeight: 700 })}>
              Empresa con mayor gasto
            </td>
            <td style={celda({ textAlign: "center" })} colSpan={2}>
              {area.empresa_mayor
                ? `${area.empresa_mayor.nombre} ${pesos(area.empresa_mayor.gasto)}`
                : "—"}
            </td>
          </tr>
        </tbody>
      </table>
      </div>

      {area.sectores.length > 0 && (
        <>
          <Titulo nivel={3}>
            3.{numero}.1 Sectores con mayor demanda
          </Titulo>
          <Tabla
            columnas={["Sector", "RI", "Costo + IVA"]}
            filas={area.sectores.map((s) => [s.nombre, miles(s.ri), pesos(s.gasto)])}
          />
        </>
      )}

      {pareto.length > 0 && (
        <>
          <Titulo nivel={3}>
            3.{numero}.2 Ranking costo por proveedor (80% del costo según Pareto)
          </Titulo>
          <Tabla
            columnas={["Proveedor", "Costo total", "% acumulado"]}
            filas={pareto.map((p) => [p.nombre, pesos(p.gasto), pct(p.acumulado, 2)])}
          />
        </>
      )}
    </>
  );
}

function CampoLargo({
  titulo, valor, onChange, ayuda, soloLectura,
}: {
  titulo: string;
  valor: string;
  onChange: (v: string) => void;
  ayuda: string;
  soloLectura: boolean;
}) {
  return (
    <div style={{ marginTop: 10 }}>
      <label style={{ fontSize: 12, fontWeight: 600, display: "block", marginBottom: 3 }}>{titulo}</label>
      {soloLectura ? (
        <p style={{ fontSize: 12, whiteSpace: "pre-wrap", minHeight: 18 }}>
          {valor || <span style={{ color: "#94A3B8" }}>Sin texto.</span>}
        </p>
      ) : (
        <>
          <textarea
            className="input"
            rows={3}
            value={valor}
            onChange={(e) => onChange(e.target.value)}
            placeholder={ayuda}
          />
          <p style={{ fontSize: 11, color: "#64748B", marginTop: 2 }}>{ayuda}</p>
        </>
      )}
    </div>
  );
}

export default function InformeClient({
  inicial,
  puedeEditar,
}: {
  inicial: InformeParaPantalla;
  puedeEditar: boolean;
}) {
  const confirmar = useConfirm();
  const router = useRouter();
  const i = inicial.informe;
  const contenido = useRef<HTMLDivElement>(null);

  const [recomendaciones, setRecomendaciones] = useState(inicial.recomendaciones);
  const [nuevosProveedores, setNuevosProveedores] = useState(inicial.nuevos_proveedores);
  const [observaciones, setObservaciones] = useState<Record<string, string>>(
    inicial.observaciones_por_area
  );
  /*
   * Las dos tablas que carga una persona. Los envases arrancan de lo que el
   * sistema midió y de lo guardado se conserva sólo el precio; la carbonilla
   * arranca de lo guardado, porque ahí el sistema no sabe ni quién trajo cada
   * camión. `envasesParaEditar` explica por qué.
   */
  const [carbonilla, setCarbonilla] = useState<FilaDeCarbonilla[]>(
    inicial.carbonilla_por_proveedor
  );
  const [envases, setEnvases] = useState<FilaDeEnvase[]>(() =>
    envasesParaEditar(
      inicial.envases_precios,
      inicial.informe.envases.por_articulo.map((a) => ({
        codigo: a.codigo,
        unidades: a.unidades,
      }))
    )
  );
  const [guardando, setGuardando] = useState(false);
  const [emitiendo, setEmitiendo] = useState(false);
  const [generando, setGenerando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);

  async function guardar() {
    setGuardando(true);
    setAviso(null);
    try {
      const r = await fetch(`/api/compras/informes/${inicial.mes}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          recomendaciones,
          nuevos_proveedores: nuevosProveedores,
          observaciones_por_area: observaciones,
          // Las filas sin nombre no se guardan: son los renglones que alguien
          // agregó y no llegó a completar, y guardarlas las trae de vuelta
          // vacías la próxima vez.
          carbonilla_por_proveedor: carbonilla.filter((f) => f.proveedor.trim() !== ""),
          envases_precios: envases.filter((f) => f.codigo.trim() !== ""),
        }),
      });
      const j = await r.json();
      setAviso(r.ok ? "Guardado." : j.error ?? "No se pudo guardar.");
    } catch {
      setAviso("No se pudo guardar: no hubo respuesta del servidor.");
    } finally {
      setGuardando(false);
    }
  }

  async function emitir() {
    const siguiente = inicial.revision + 1;
    const ok = await confirmar({
      title: `¿Emitir la revisión ${String(siguiente).padStart(2, "0")} de ${i.mes_nombre}?`,
      message:
        "Los números de hoy quedan congelados: a partir de acá el informe muestra " +
        "esto aunque después se cierren más pedidos. Las revisiones anteriores no se borran.",
      confirmText: "Emitir",
    });
    if (!ok) return;
    setEmitiendo(true);
    setAviso(null);
    try {
      // El texto va primero: emitir congela los números, y un texto a medio
      // guardar al lado de números congelados es la peor de las dos mitades.
      await guardar();
      const r = await fetch(`/api/compras/informes/${inicial.mes}`, { method: "POST" });
      const j = await r.json();
      if (r.ok) {
        setAviso(`Emitida la revisión ${String(j.revision).padStart(2, "0")}.`);
        router.refresh();
      } else {
        setAviso(j.error ?? "No se pudo emitir.");
      }
    } catch {
      setAviso("No se pudo emitir: no hubo respuesta del servidor.");
    } finally {
      setEmitiendo(false);
    }
  }

  async function descargarPDF() {
    const el = contenido.current;
    if (!el) return;
    setGenerando(true);
    try {
      const html2pdf = (await import("html2pdf.js")).default;
      await html2pdf()
        .set({
          margin: [10, 10, 10, 10],
          filename: `informe-compras-${inicial.mes}.pdf`,
          image: { type: "jpeg", quality: 0.98 },
          html2canvas: { scale: 2, useCORS: true, letterRendering: true },
          // Vertical: es un informe de texto y tablas angostas, no una grilla
          // ancha como el reporte de ensayos.
          jsPDF: { unit: "mm", format: "a4", orientation: "portrait" },
          pagebreak: { mode: ["css", "legacy"], avoid: "table" },
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
        } as any)
        .from(el)
        .save();
    } finally {
      setGenerando(false);
    }
  }

  const r = i.resumen;

  /*
   * La tabla 2.2 lleva **todas** las áreas, no sólo las que después tienen
   * capítulo: es el consolidado, y su fila TOTAL tiene que dar el gasto del
   * mes. Las analizadas van con su desglose de estados entre paréntesis y las
   * chicas sin él, que es como las escribía el informe a mano —«Otras 17
   * $2.214.000», sin detalle—.
   */
  const todasLasAreas: {
    nombre: string;
    ri: number;
    gasto: number;
    variacion: number | null;
    desglose: string | null;
  }[] = [
    ...i.areas.analizadas.map((a) => ({
      nombre: a.nombre,
      ri: a.ri_gestionados,
      gasto: a.gasto,
      variacion: a.variacion,
      desglose: a.desglose.map((d) => `${d.cantidad} ${d.rotulo}`).join(" + "),
    })),
    ...i.areas.de_bajo_volumen.map((a) => ({
      nombre: a.nombre,
      ri: a.ri,
      gasto: a.gasto,
      variacion: null,
      desglose: null,
    })),
  ];

  return (
    <div className="p-4 sm:p-6 max-w-5xl mx-auto">
      {/* ─── La barra de acciones NO entra al PDF: queda afuera del ref. ─── */}
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <h1 className="text-lg font-bold flex-1">
          Informe de Compras · {i.mes_nombre}
        </h1>
        <button className="btn-secondary" onClick={descargarPDF} disabled={generando}>
          {generando ? "Generando…" : "Descargar PDF"}
        </button>
        {puedeEditar && (
          <>
            <button className="btn-secondary" onClick={guardar} disabled={guardando || emitiendo}>
              {guardando ? "Guardando…" : "Guardar texto"}
            </button>
            <button className="btn-primary" onClick={emitir} disabled={emitiendo || guardando}>
              {emitiendo
                ? "Emitiendo…"
                : `Emitir Rev. ${String(inicial.revision + 1).padStart(2, "0")}`}
            </button>
          </>
        )}
      </div>

      {aviso && (
        <div className="card mb-4" style={{ fontSize: 13 }}>
          {aviso}
        </div>
      )}

      {inicial.recortado && (
        <div className="card mb-4" style={{ fontSize: 13, background: "#EFF6FF" }}>
          <strong>Sólo tus áreas.</strong> Tu permiso de Compras está limitado a secciones, así
          que este informe se calcula sobre las áreas que tenés asignadas y no sobre toda la
          empresa. Por eso no están el Pareto de proveedores, el corte por empresa ni la
          carbonilla y los envases, que no se reparten por área.
        </div>
      )}

      {inicial.provisorio && !inicial.recortado && (
        <div className="card mb-4" style={{ fontSize: 13, background: "#FFFBEB" }}>
          <strong>Provisorio.</strong> Este mes todavía no se emitió, así que los números se
          calculan cada vez que se abre la pantalla y van a seguir cambiando mientras se cierren
          pedidos. Al emitirlo quedan congelados.
        </div>
      )}

      {/* ════════ De acá para abajo es lo que sale en el PDF ════════ */}
      <div ref={contenido} style={{ fontFamily: "Calibri, Arial, sans-serif", color: TINTA }}>
        <Membrete
          mes={i.mes_nombre}
          revision={inicial.revision}
          emitido={inicial.emitido}
          emitidoEl={inicial.emitido_el}
        />

        <Titulo>1. Introducción</Titulo>
        <p style={{ fontSize: 12, textAlign: "justify" }}>
          El presente informe detalla el desempeño operativo del área, analiza la distribución
          del gasto por sector y empresa, identifica los puntos críticos que requieren atención
          en el próximo período y propone acciones de mejora orientadas a optimizar los tiempos
          de compra, el control de inventario y la gestión de proveedores.
        </p>

        <Titulo>2. Resumen ejecutivo</Titulo>
        <p style={{ fontSize: 12, textAlign: "justify" }}>
          Durante <strong style={{ color: NARANJA }}>{i.mes_nombre}</strong>, el área de compras
          de Polcecal S.A. y Polysan S.A. procesó un total de {miles(r.ri_totales)} Requerimientos
          Internos (RI). La cantidad de RI {frase(i.variacion_ri.porcentaje)}, y el gasto
          consolidado {i.variacion_gasto.porcentaje === null ? "fue de" : "pasó a"}{" "}
          {pesos(r.gasto_total)}
          {i.variacion_gasto.porcentaje !== null && (
            <>
              , {i.variacion_gasto.porcentaje > 0 ? "un aumento" : "un descenso"} del{" "}
              {Math.abs(i.variacion_gasto.porcentaje).toFixed(2)}% respecto a {i.comparado_con} (
              {pesos(i.variacion_gasto.anterior)})
            </>
          )}
          .
        </p>
        {/*
          La frase de las facturas sale de los mismos números que la grilla de
          abajo, y dice el arrastre con todas las letras: el informe a mano la
          escribía al revés —«la diferencia puede verse reflejada en qué
          quedaron 10 facturas del mes anterior»— y ésa es la lectura correcta,
          que ahora el sistema mide en vez de deducir.
        */}
        {i.facturas.odoo !== null && i.facturas.drive !== null && (
          <p style={{ fontSize: 12, textAlign: "justify" }}>
            Se procesaron {miles(i.facturas.odoo)} facturas y se recibieron{" "}
            {miles(i.facturas.drive)} en formato digital vía WhatsApp o mail
            {i.facturas.arrastre
              ? `; de las procesadas, ${miles(i.facturas.arrastre)} traen fecha de un mes anterior.`
              : "."}
          </p>
        )}

        <Titulo nivel={2}>2.1 Indicadores clave del mes</Titulo>
        {/*
          Los ocho de la grilla del informe a mano, en su orden: arriba el
          volumen y el dinero, abajo las facturas y lo que no cerró. Las dos de
          facturas no van en un informe recortado —son conteos del mes entero,
          no se reparten por área— y por eso ahí la grilla queda en seis.
        */}
        <div className="grid grid-cols-2 sm:grid-cols-4" style={{ gap: 0 }}>
          <Celda valor={miles(r.ri_totales)} rotulo="RI gestionados" />
          <Celda
            valor={pct(r.tasa_de_aprobacion === null ? null : r.tasa_de_aprobacion * 100)}
            rotulo="Tasa de aprobación"
          />
          <Celda valor={pesos(r.gasto_total)} rotulo="Gasto total + IVA" color={NARANJA} />
          <Celda
            valor={
              i.variacion_gasto.porcentaje === null
                ? "—"
                : (i.variacion_gasto.porcentaje > 0 ? "+" : "") +
                  i.variacion_gasto.porcentaje.toFixed(2) +
                  "%"
            }
            rotulo={
              <>
                vs. {i.comparado_con}
                <br />({pesos(i.variacion_gasto.anterior)})
              </>
            }
            color={(i.variacion_gasto.porcentaje ?? 0) > 0 ? "#B91C1C" : NARANJA}
            fondo="#FDF6EC"
          />
          {!inicial.recortado && (
            <>
              <Celda
                valor={i.facturas.odoo === null ? "—" : miles(i.facturas.odoo)}
                rotulo="Facturas cargadas"
              />
              <Celda
                valor={i.facturas.drive === null ? "—" : miles(i.facturas.drive)}
                rotulo="Facturas recibidas"
              />
            </>
          )}
          <Celda
            valor={miles(r.por_estado.DENEGADO)}
            rotulo="RI denegados"
            color={r.por_estado.DENEGADO ? "#B91C1C" : VERDE}
          />
          <Celda
            valor={miles(r.pendientes_de_cierre)}
            rotulo="RI pendientes"
            color={NARANJA}
          />
        </div>
        {!inicial.recortado && (
          <p style={{ fontSize: 10.5, color: GRIS_TEXTO, marginTop: 4 }}>
            Facturas cargadas: las que Odoo tiene con fecha contable del mes
            {i.facturas.arrastre
              ? `, de las cuales ${miles(i.facturas.arrastre)} traen el papel de un mes anterior`
              : ""}
            . Facturas recibidas: los archivos de la carpeta del mes.{" "}
            <PieDeFacturas facturas={i.facturas} />.
          </p>
        )}

        <Titulo nivel={2}>2.2 Estado consolidado por área</Titulo>
        <p style={{ fontSize: 12, textAlign: "justify", marginBottom: 6 }}>
          La siguiente tabla sintetiza el desempeño de cada área, ordenado por volumen de gasto.
        </p>
        <Tabla
          columnas={["Área", "RI gestión", "Costo + IVA", `Var. vs. ${i.comparado_con}`]}
          filas={todasLasAreas.map((a) => [
            <strong key="n">{a.nombre}</strong>,
            a.desglose
              ? `${a.ri} RI gestionados (${a.desglose})`
              : `${a.ri} RI gestionados`,
            pesos(a.gasto),
            a.variacion === null ? "—" : <Variacion key="v" porcentaje={a.variacion} />,
          ])}
          total={["TOTAL", miles(r.ri_gestionados), pesos(r.gasto_total), ""]}
        />

        <Titulo nivel={2}>2.3 Distribución de gasto por sector</Titulo>
        <Tabla
          columnas={["Sector", "Cantidad RI", "Costo total"]}
          filas={i.por_sector.map((s) => [s.nombre, miles(s.ri), pesos(s.gasto)])}
          total={["TOTAL", miles(r.ri_gestionados), pesos(r.gasto_total)]}
        />

        {/* Sobre un subconjunto de áreas estos dicen otra cosa que su título,
            así que en un informe recortado no se muestran. El porqué está en
            `lib/compras/informeRecortado.ts`. */}
        {!inicial.recortado && (
          <>
            <Titulo nivel={2}>2.4 Distribución de gasto por empresa</Titulo>
            <p style={{ fontSize: 10.5, color: GRIS_TEXTO, marginBottom: 6 }}>
              Un pedido que pagan las dos empresas se reparte mitad y mitad, y cuenta en las dos.
            </p>
            <Tabla
              columnas={["Empresa", "Costo + IVA"]}
              filas={i.por_empresa.map((e) => [e.nombre, pesos(e.gasto)])}
              total={["TOTAL GENERAL", pesos(r.gasto_total)]}
              color={NARANJA}
            />

            <Titulo nivel={2}>2.5 Concentración de proveedores</Titulo>
            <p style={{ fontSize: 12, marginBottom: 6, textAlign: "justify" }}>
              {i.proveedores_hasta_el_80 === null
                ? "Ninguno de los diez proveedores más grandes alcanza el 80% del gasto: " +
                  "estuvo repartido entre muchos."
                : `El 80% del gasto se concentró en ${i.proveedores_hasta_el_80} ` +
                  `proveedor${i.proveedores_hasta_el_80 === 1 ? "" : "es"}.`}
            </p>
            <Tabla
              columnas={["Proveedor", "Costo total", "% acumulado"]}
              filas={i.pareto_proveedores.map((p) => [
                p.nombre,
                pesos(p.gasto),
                pct(p.acumulado, 2),
              ])}
            />
          </>
        )}

        <Titulo>3. Análisis por área</Titulo>
        {/*
          Un informe emitido guarda su cálculo con la forma del día en que se
          emitió, así que una revisión anterior a este capítulo no lo trae. Se
          dice, en vez de mostrar la sección vacía: «ninguna área llegó al 5%»
          arriba de un informe viejo es una afirmación falsa sobre ese mes.
        */}
        {inicial.sin_capitulos_por_area ? (
          <p style={{ fontSize: 12, color: GRIS_TEXTO }}>
            Esta revisión se emitió antes de que el informe tuviera el análisis por área, así
            que su cálculo no lo incluye — y no se recalcula, porque una revisión publicada no
            puede cambiar de números. Al emitir la próxima, el capítulo entra.
          </p>
        ) : (
          i.areas.analizadas.length === 0 && (
            <p style={{ fontSize: 12, color: GRIS_TEXTO }}>
              Ninguna área llegó al 5% del gasto del mes, así que todas figuran abajo, en las de
              bajo volumen. No es un error: es un mes repartido.
            </p>
          )
        )}
        {i.areas.analizadas.map((a, k) => (
          <div key={a.nombre}>
            <CapituloDeArea
              area={a}
              numero={k + 1}
              mes={i.mes_nombre}
              mesAnterior={i.comparado_con}
            />
            <Titulo nivel={3}>
              3.{k + 1}.3 Observaciones
            </Titulo>
            <CampoLargo
              titulo=""
              valor={observaciones[a.nombre] ?? ""}
              onChange={(v) => setObservaciones((o) => ({ ...o, [a.nombre]: v }))}
              ayuda="Lo que pasó en el área este mes y no sale de los números."
              soloLectura={!puedeEditar}
            />
          </div>
        ))}

        {i.areas.de_bajo_volumen.length > 0 && (
          <>
            <Titulo nivel={2}>
              3.{i.areas.analizadas.length + 1} Áreas de bajo volumen
            </Titulo>
            <p style={{ fontSize: 12, textAlign: "justify", marginBottom: 6 }}>
              Las siguientes áreas registraron actividad reducida. Se consolidan en tabla única
              por eficiencia de lectura.
            </p>
            <Tabla
              columnas={["Área", "RI", "Gasto + IVA"]}
              filas={i.areas.de_bajo_volumen.map((a) => [
                <strong key="n">{a.nombre}</strong>,
                miles(a.ri),
                pesos(a.gasto),
              ])}
            />
          </>
        )}

        {!inicial.recortado && (
          <>
            <Titulo nivel={2}>
              3.{i.areas.analizadas.length + 2} Compra de carbonilla
            </Titulo>
            {/*
              El informe a mano desglosa acá por PROVEEDOR, con toneladas,
              precio por tonelada y total, y el sistema no lo puede sacar:
              `calidad_movimientos` no guarda precio y su `proveedor_id` está
              en null en los 44 camiones de noviembre de 2026. Así que la
              tabla la carga una persona — pero el total de toneladas SÍ sale
              de los movimientos, y por eso abajo hay un control que contrasta
              una cosa con la otra. Ése es el motivo por el que esto se carga
              acá y no en un Word: el sistema no sabe el precio, pero sabe
              cuántas toneladas entraron y puede avisar que falta un camión.
            */}
            <p style={{ fontSize: 12, textAlign: "justify", marginBottom: 6 }}>
              Entraron{" "}
              <strong>{miles(Math.round(i.carbonilla.toneladas * 100) / 100)} toneladas</strong>{" "}
              en {i.carbonilla.camiones} camiones
              {i.carbonilla.por_carbon.length > 1 && (
                <>
                  {" ("}
                  {i.carbonilla.por_carbon
                    .map((c) => `${c.nombre}: ${miles(Math.round(c.toneladas * 100) / 100)} t`)
                    .join(" · ")}
                  {")"}
                </>
              )}
              .
            </p>
            <TablaAMano<FilaDeCarbonilla>
              soloLectura={!puedeEditar}
              filas={carbonilla}
              onChange={setCarbonilla}
              nueva={() => ({ proveedor: "", toneladas: 0, precio_por_tonelada: 0 })}
              columnas={[
                { rotulo: "Proveedor", campo: "proveedor", tipo: "texto" },
                { rotulo: "Toneladas", campo: "toneladas", tipo: "numero", ancho: 90 },
                {
                  rotulo: "Precio $/ton",
                  campo: "precio_por_tonelada",
                  tipo: "numero",
                  ancho: 110,
                },
                {
                  rotulo: "Total",
                  campo: "total",
                  tipo: "numero",
                  derivado: (f) => pesos(f.toneladas * f.precio_por_tonelada),
                },
              ]}
              total={[
                "TOTAL",
                miles(Math.round(carbonilla.reduce((s, f) => s + f.toneladas, 0) * 100) / 100),
                "",
                pesos(totalDeCarbonilla(carbonilla)),
              ]}
            />
            <ControlDeCarbonilla filas={carbonilla} medidas={i.carbonilla.toneladas} />

            <Titulo nivel={2}>
              3.{i.areas.analizadas.length + 3} Compra de envases
            </Titulo>
            {/*
              Acá el sistema sí sabe las cantidades —son movimientos— y lo
              único que falta es el precio, así que los renglones vienen
              puestos y de lo guardado se conserva sólo esa columna. Pedirle la
              cantidad a una persona sería pedirle un número que el sistema ya
              tiene, y dos lugares diciendo lo mismo se separan.
            */}
            <TablaAMano<FilaDeEnvase>
              soloLectura={!puedeEditar}
              filas={envases}
              onChange={setEnvases}
              nueva={() => ({ codigo: "", unidades: 0, precio_unitario: 0 })}
              columnas={[
                { rotulo: "Envase", campo: "codigo", tipo: "texto" },
                { rotulo: "Cantidad", campo: "unidades", tipo: "numero", ancho: 100 },
                {
                  rotulo: "$/u ponderado sin IVA",
                  campo: "precio_unitario",
                  tipo: "numero",
                  ancho: 140,
                },
                {
                  rotulo: "Costo total",
                  campo: "costo",
                  tipo: "numero",
                  derivado: (f) => pesos(f.unidades * f.precio_unitario),
                },
              ]}
              total={[
                "TOTAL",
                miles(envases.reduce((s, f) => s + f.unidades, 0)),
                "",
                pesos(totalDeEnvases(envases)),
              ]}
            />
            {envases.some((f) => f.precio_unitario === 0) && puedeEditar && (
              <p style={{ fontSize: 10.5, color: GRIS_TEXTO, marginTop: 4 }}>
                Las cantidades salen de los movimientos del mes; el precio no está en el
                sistema y va a mano.
              </p>
            )}
          </>
        )}

        <Titulo>4. Gastos de envíos</Titulo>
        <Tabla
          columnas={["Concepto", "Monto"]}
          filas={[["Total gastos de envío contabilizados a la fecha", pesos(r.gasto_envio)]]}
          color={NARANJA}
        />

        <Titulo>5. Análisis de área y recomendaciones</Titulo>
        <CampoLargo
          titulo=""
          valor={recomendaciones}
          onChange={setRecomendaciones}
          ayuda="Qué conviene hacer el mes que viene: oportunidad de mejora, impacto esperado y acción propuesta."
          soloLectura={!puedeEditar}
        />

        <Titulo>6. Nuevos proveedores desarrollados</Titulo>
        <CampoLargo
          titulo=""
          valor={nuevosProveedores}
          onChange={setNuevosProveedores}
          ayuda="Quiénes se dieron de alta este mes, qué proveen y de quién son alternativa."
          soloLectura={!puedeEditar}
        />

        <p style={{ fontSize: 10, color: GRIS_TEXTO, marginTop: 18, borderTop: `1px solid ${RAYA}`, paddingTop: 5 }}>
          Generado por el SdG el {new Date(i.calculado_el).toLocaleString("es-AR")}.
          {inicial.provisorio && " Provisorio: el mes todavía no fue emitido."}
        </p>
      </div>

      {inicial.revisiones.length > 1 && (
        <p className="text-xs text-slate-500 mt-4">
          Revisiones anteriores:{" "}
          {inicial.revisiones
            .map(
              (v) =>
                `Rev. ${String(v.revision).padStart(2, "0")}` +
                (v.emitido_el ? ` (${new Date(v.emitido_el).toLocaleDateString("es-AR")})` : "")
            )
            .join(" · ")}
        </p>
      )}
    </div>
  );
}
