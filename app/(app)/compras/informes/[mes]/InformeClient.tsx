"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { InformeParaPantalla } from "@/lib/compras/informeDelMes";
import type { FilaAgrupada } from "@/lib/compras/informeMensual";
import { contrasteDeFacturas, type FacturasDelMes } from "@/lib/compras/facturasDelMes";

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

const TINTA = "#1E293B";
const RAYA = "#CBD5E1";
const FONDO_TITULO = "#E2E8F0";
const BARRA = "#0F766E";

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

function Indicador({ titulo, valor, pie }: { titulo: string; valor: string; pie?: React.ReactNode }) {
  return (
    <div style={{ border: `1px solid ${RAYA}`, borderRadius: 6, padding: "10px 12px" }}>
      <div style={{ fontSize: 11, color: "#64748B", textTransform: "uppercase", letterSpacing: 0.3 }}>
        {titulo}
      </div>
      <div style={{ fontSize: 20, fontWeight: 700, marginTop: 2 }}>{valor}</div>
      {pie && <div style={{ fontSize: 11, marginTop: 2 }}>{pie}</div>}
    </div>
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

function Titulo({ children }: { children: React.ReactNode }) {
  return (
    <h2
      style={{
        fontSize: 13,
        fontWeight: 700,
        background: FONDO_TITULO,
        padding: "5px 8px",
        marginTop: 18,
        marginBottom: 8,
        borderLeft: `3px solid ${BARRA}`,
      }}
    >
      {children}
    </h2>
  );
}

/**
 * Una tabla agrupada con su barra. El acumulado sólo se muestra si viene:
 * en «por área» no significa nada y en el Pareto es el dato principal.
 */
function TablaAgrupada({
  filas,
  rotulo,
  conAcumulado = false,
}: {
  filas: FilaAgrupada[];
  rotulo: string;
  conAcumulado?: boolean;
}) {
  if (!filas.length) {
    return <p style={{ fontSize: 12, color: "#64748B" }}>No hubo gasto imputado en el mes.</p>;
  }
  const mayor = Math.max(...filas.map((f) => f.gasto), 1);
  return (
    <div className="overflow-x-auto">
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
        <thead>
          <tr style={{ background: FONDO_TITULO }}>
            <th style={{ textAlign: "left", padding: "4px 6px", border: `1px solid ${RAYA}` }}>{rotulo}</th>
            <th style={{ textAlign: "right", padding: "4px 6px", border: `1px solid ${RAYA}`, width: 60 }}>RI</th>
            <th style={{ textAlign: "right", padding: "4px 6px", border: `1px solid ${RAYA}`, width: 130 }}>Gasto</th>
            <th style={{ textAlign: "right", padding: "4px 6px", border: `1px solid ${RAYA}`, width: 60 }}>%</th>
            {conAcumulado && (
              <th style={{ textAlign: "right", padding: "4px 6px", border: `1px solid ${RAYA}`, width: 70 }}>Acum.</th>
            )}
            <th style={{ padding: "4px 6px", border: `1px solid ${RAYA}`, width: 120 }}></th>
          </tr>
        </thead>
        <tbody>
          {filas.map((f) => (
            <tr key={f.nombre}>
              <td style={{ padding: "3px 6px", border: `1px solid ${RAYA}` }}>{f.nombre}</td>
              <td style={{ padding: "3px 6px", border: `1px solid ${RAYA}`, textAlign: "right" }}>{f.ri}</td>
              <td style={{ padding: "3px 6px", border: `1px solid ${RAYA}`, textAlign: "right" }}>{pesos(f.gasto)}</td>
              <td style={{ padding: "3px 6px", border: `1px solid ${RAYA}`, textAlign: "right" }}>{pct(f.porcentaje)}</td>
              {conAcumulado && (
                <td style={{ padding: "3px 6px", border: `1px solid ${RAYA}`, textAlign: "right" }}>
                  {pct(f.acumulado)}
                </td>
              )}
              <td style={{ padding: "3px 6px", border: `1px solid ${RAYA}` }}>
                {/* La barra es un div y no un SVG: ver el encabezado del archivo. */}
                <div style={{ background: "#F1F5F9", height: 10, borderRadius: 2 }}>
                  <div
                    style={{
                      width: `${Math.max((f.gasto / mayor) * 100, f.gasto > 0 ? 2 : 0)}%`,
                      background: BARRA,
                      height: 10,
                      borderRadius: 2,
                    }}
                  />
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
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
  const router = useRouter();
  const i = inicial.informe;
  const contenido = useRef<HTMLDivElement>(null);

  const [recomendaciones, setRecomendaciones] = useState(inicial.recomendaciones);
  const [nuevosProveedores, setNuevosProveedores] = useState(inicial.nuevos_proveedores);
  const [observaciones, setObservaciones] = useState<Record<string, string>>(
    inicial.observaciones_por_area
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
        }),
      });
      const j = await r.json();
      setAviso(r.ok ? "Texto guardado." : j.error ?? "No se pudo guardar.");
    } catch {
      setAviso("No se pudo guardar: no hubo respuesta del servidor.");
    } finally {
      setGuardando(false);
    }
  }

  async function emitir() {
    const siguiente = inicial.revision + 1;
    if (
      !confirm(
        `Emitir la revisión ${String(siguiente).padStart(2, "0")} de ${i.mes_nombre}?\n\n` +
          "Los números de hoy quedan congelados: a partir de acá el informe muestra " +
          "esto aunque después se cierren más pedidos. Las revisiones anteriores no se borran."
      )
    ) {
      return;
    }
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
  const areas = i.por_area.map((f) => f.nombre);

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
        <div style={{ borderBottom: `2px solid ${BARRA}`, paddingBottom: 6, marginBottom: 4 }}>
          <div style={{ fontSize: 17, fontWeight: 700 }}>INFORME MENSUAL — GESTIÓN DE COMPRAS</div>
          <div style={{ fontSize: 13, textTransform: "capitalize" }}>{i.mes_nombre}</div>
          <div style={{ fontSize: 11, color: "#64748B", marginTop: 3 }}>
            {inicial.emitido
              ? `Rev. ${String(inicial.revision).padStart(2, "0")} · emitido el ` +
                new Date(inicial.emitido_el!).toLocaleDateString("es-AR")
              : "Borrador — todavía no emitido"}
            {" · POLCECAL / POLYSAN"}
          </div>
        </div>

        <Titulo>1. Alcance</Titulo>
        <p style={{ fontSize: 12 }}>
          Este informe cubre los requerimientos internos con fecha de {i.mes_nombre}. El gasto es
          el costo con IVA de cada pedido; los pedidos denegados no suman. Los números se comparan
          contra {i.comparado_con}.
        </p>

        <Titulo>2.1 Indicadores del mes</Titulo>
        <div
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2"
          style={{ fontSize: 12 }}
        >
          <Indicador
            titulo="Requerimientos"
            valor={miles(r.ri_totales)}
            pie={<Variacion porcentaje={i.variacion_ri.porcentaje} />}
          />
          <Indicador
            titulo="Gasto con IVA"
            valor={pesos(r.gasto_total)}
            pie={<Variacion porcentaje={i.variacion_gasto.porcentaje} />}
          />
          <Indicador titulo="Gestionados" valor={miles(r.ri_gestionados)} />
          <Indicador titulo="Pendientes de cierre" valor={miles(r.pendientes_de_cierre)} />
          <Indicador
            titulo="Tasa de aprobación"
            valor={pct(r.tasa_de_aprobacion === null ? null : r.tasa_de_aprobacion * 100)}
          />
          <Indicador titulo="Gasto de envío" valor={pesos(r.gasto_envio)} />
          <Indicador
            titulo="Carbonilla recibida"
            valor={`${miles(Math.round(i.carbonilla.toneladas * 100) / 100)} t`}
            pie={`${i.carbonilla.camiones} camiones`}
          />
          <Indicador titulo="Envases recibidos" valor={`${miles(i.envases.unidades)} u`} />
          {/*
            Las dos facturas van juntas y en este orden porque el dato es la
            comparación, no cada número suelto: «cargadas» es lo que Odoo tiene
            con fecha contable en el mes y «recibidas» lo que hay en la carpeta
            de Drive. Y no se comparan en crudo: de las cargadas sale primero el
            arrastre —las que traen el papel de un mes anterior—, porque si no
            la resta acusa de un error lo que es sólo una factura vieja cargada
            tarde. En un informe recortado no se muestran —no se reparten por
            área, así que dirían el total del mes al lado de un gasto que no lo
            es—.
          */}
          {!inicial.recortado && (
            <>
              <Indicador
                titulo="Facturas cargadas"
                valor={i.facturas.odoo === null ? "—" : miles(i.facturas.odoo)}
                pie={
                  i.facturas.odoo === null
                    ? "no se pudo leer Odoo"
                    : i.facturas.arrastre
                      ? `con fecha contable del mes · ${miles(i.facturas.arrastre)} de meses anteriores`
                      : "con fecha contable del mes"
                }
              />
              <Indicador
                titulo="Facturas recibidas"
                valor={i.facturas.drive === null ? "—" : miles(i.facturas.drive)}
                pie={<PieDeFacturas facturas={i.facturas} />}
              />
            </>
          )}
        </div>

        <Titulo>2.2 Estado de los pedidos</Titulo>
    <div className="overflow-x-auto">
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
            <thead>
              <tr style={{ background: FONDO_TITULO }}>
                <th style={{ textAlign: "left", padding: "4px 6px", border: `1px solid ${RAYA}` }}>Estado</th>
                <th style={{ textAlign: "right", padding: "4px 6px", border: `1px solid ${RAYA}` }}>Pedidos</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(r.por_estado)
                .filter(([, n]) => n > 0)
                .map(([estado, n]) => (
                  <tr key={estado}>
                    <td style={{ padding: "3px 6px", border: `1px solid ${RAYA}` }}>
                      {estado.replace(/_/g, " ")}
                    </td>
                    <td style={{ padding: "3px 6px", border: `1px solid ${RAYA}`, textAlign: "right" }}>{n}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>

        <Titulo>2.3 Gasto por área</Titulo>
        <TablaAgrupada filas={i.por_area} rotulo="Área" />

        <Titulo>2.4 Gasto por sector</Titulo>
        <TablaAgrupada filas={i.por_sector} rotulo="Sector" />

        {/* Sobre un subconjunto de áreas estos dos dicen otra cosa que su
            título, así que en un informe recortado no se muestran. El porqué
            está en `lib/compras/informeRecortado.ts`. */}
        {!inicial.recortado && (
          <>
            <Titulo>2.5 Concentración de proveedores</Titulo>
        <p style={{ fontSize: 12, marginBottom: 6 }}>
          {i.proveedores_hasta_el_80 === null
            ? "Ninguno de los diez proveedores más grandes alcanza el 80% del gasto: " +
              "estuvo repartido entre muchos."
            : `El 80% del gasto se concentró en ${i.proveedores_hasta_el_80} ` +
              `proveedor${i.proveedores_hasta_el_80 === 1 ? "" : "es"}.`}
        </p>
        <TablaAgrupada filas={i.pareto_proveedores} rotulo="Proveedor" conAcumulado />

        <Titulo>2.6 Gasto por empresa</Titulo>
        <p style={{ fontSize: 11, color: "#64748B", marginBottom: 6 }}>
          Un pedido que pagan las dos empresas se reparte mitad y mitad, y cuenta en las dos.
        </p>
            <TablaAgrupada filas={i.por_empresa} rotulo="Empresa" />

            <Titulo>3. Carbonilla y envases</Titulo>
        <p style={{ fontSize: 12 }}>
          Entraron <strong>{miles(Math.round(i.carbonilla.toneladas * 100) / 100)} t</strong> de
          carbonilla en {i.carbonilla.camiones} camiones
          {i.carbonilla.por_carbon.length > 1 && (
            <>
              {" "}(
              {i.carbonilla.por_carbon
                .map((c) => `${c.nombre}: ${Math.round(c.toneladas * 100) / 100} t`)
                .join(" · ")}
              )
            </>
          )}
          . De envases entraron <strong>{miles(i.envases.unidades)} unidades</strong>
          {i.envases.por_articulo.length > 0 && (
            <> ({i.envases.por_articulo.map((a) => `${a.codigo}: ${miles(a.unidades)}`).join(" · ")})</>
          )}
          .
        </p>

          </>
        )}

        <Titulo>4. Observaciones por área</Titulo>
        {areas.length === 0 && <p style={{ fontSize: 12, color: "#64748B" }}>No hubo áreas con gasto.</p>}
        {areas.map((area) => (
          <CampoLargo
            key={area}
            titulo={area}
            valor={observaciones[area] ?? ""}
            onChange={(v) => setObservaciones((o) => ({ ...o, [area]: v }))}
            ayuda="Lo que pasó en el área este mes y no sale de los números."
            soloLectura={!puedeEditar}
          />
        ))}

        <Titulo>5. Proveedores nuevos</Titulo>
        <CampoLargo
          titulo=""
          valor={nuevosProveedores}
          onChange={setNuevosProveedores}
          ayuda="Quiénes se dieron de alta este mes y por qué."
          soloLectura={!puedeEditar}
        />

        <Titulo>6. Conclusiones y recomendaciones</Titulo>
        <CampoLargo
          titulo=""
          valor={recomendaciones}
          onChange={setRecomendaciones}
          ayuda="Qué conviene hacer el mes que viene."
          soloLectura={!puedeEditar}
        />

        <p style={{ fontSize: 10, color: "#64748B", marginTop: 18, borderTop: `1px solid ${RAYA}`, paddingTop: 5 }}>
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
