/**
 * Los gráficos del informe de cantera, dibujados en un canvas para ir como
 * imagen dentro del Google Doc.
 *
 * POR QUÉ UN CANVAS Y NO LA LIBRERÍA DE LA PANTALLA
 *
 * Un Google Doc no tiene gráficos nativos que se puedan crear por API: lo que
 * entra es una imagen. La pantalla ya dibuja estos mismos gráficos con
 * `recharts` (SVG dentro de un contenedor responsivo), que no se puede sacar a
 * PNG de forma confiable. Y dibujarlos en el servidor chocaba con las fuentes:
 * una función de Vercel no trae ninguna tipografía instalada, así que el texto
 * saldría en blanco o en cuadraditos. En el navegador las fuentes existen, así
 * que los dibuja el cliente y manda los PNG junto con el pedido.
 *
 * Es la misma forma que los gráficos del informe en papel: título gris arriba a
 * la izquierda, barras verdes con el valor adentro, tortas con la cantera y el
 * porcentaje afuera, columnas apiladas con la leyenda arriba.
 *
 * No toca el DOM: recibe el contexto 2D, así que también corre con
 * `@napi-rs/canvas` en un script, que es como se miró el resultado.
 */

import type { GraficoDelInforme } from "./informeTablas";

/**
 * 860 × 570: el tamaño de las imágenes de los gráficos del informe hecho a mano
 * (proporción 3:2). Después el Doc las achica a cada tamaño, así que sobra
 * resolución y no hace falta dibujar al doble.
 */
export const ANCHO_GRAFICO = 860;
export const ALTO_GRAFICO = 570;
export const ESCALA_GRAFICO = 1;
/** Las medidas de abajo están pensadas sobre un lienzo de 640 de ancho; `dibujarGrafico` las escala al real. */
const ANCHO_DE_DISENO = 640;

// La letra del informe hecho a mano es Google Sans; donde el navegador no la tenga, Arial.
const FUENTE = '"Google Sans", "Product Sans", Roboto, Arial, Helvetica, sans-serif';
const GRIS_TITULO = "#4D4D4D";
const GRIS_TEXTO = "#444444";
const GRIS_SUAVE = "#8A8A8A";
const GRIS_GRILLA = "#D9D9D9";

/** Los colores de las tajadas del informe en papel: ámbar oscuro, verde claro y ámbar claro, y después el verde de marca. */
export const COLORES_TORTA_DEL_DOC = ["E8A020", "5CB85C", "F0AD4E", "1E7D34", "9BD39B", "FFD08A"];

// Sin separador de miles ("15000", "5499,59"): así los muestran los gráficos del informe hecho a mano.
const formatoNumero = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 3, useGrouping: false });
const formatoPct = new Intl.NumberFormat("es-AR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

const numero = (v: number) => formatoNumero.format(v);
const hex = (c: string) => (c.startsWith("#") ? c : `#${c}`);

/**
 * Una escala con números redondos hasta o por encima de `max`: 0, 5, 10, 15,
 * 20 en vez de 0, 4,73, 9,46. Devuelve el paso y el tope.
 */
export function escalaAgradable(max: number, marcas = 5): { paso: number; tope: number } {
  if (!isFinite(max) || max <= 0) return { paso: 1, tope: 1 };
  const bruto = max / marcas;
  const potencia = Math.pow(10, Math.floor(Math.log10(bruto)));
  const fraccion = bruto / potencia;
  const f = fraccion <= 1 ? 1 : fraccion <= 2 ? 2 : fraccion <= 2.5 ? 2.5 : fraccion <= 5 ? 5 : 10;
  const paso = f * potencia;
  return { paso, tope: Math.ceil(max / paso - 1e-9) * paso };
}

function titulo(ctx: CanvasRenderingContext2D, texto: string, x: number) {
  ctx.fillStyle = GRIS_TITULO;
  ctx.font = `bold 22px ${FUENTE}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillText(texto, x, 26);
}

function valores(g: GraficoDelInforme): { nombre: string; valores: number[] }[] {
  const series = g.datos.encabezados.slice(1);
  return series.map((nombre, i) => ({
    nombre,
    valores: g.datos.filas.map((f) => Number(f[i + 1] ?? 0) || 0),
  }));
}
const nombresDeCantera = (g: GraficoDelInforme) => g.datos.filas.map((f) => String(f[0] ?? ""));

// ── Barras horizontales ──────────────────────────────────────

function barras(ctx: CanvasRenderingContext2D, g: GraficoDelInforme, w: number, h: number) {
  const nombres = nombresDeCantera(g);
  const [serie] = valores(g);
  const datos = serie?.valores ?? [];
  const izquierda = 66;
  const derecha = 30;
  const arriba = 52;
  const abajo = 70;
  const ancho = w - izquierda - derecha;
  const alto = h - arriba - abajo;

  const { paso, tope } = escalaAgradable(Math.max(...datos, 0));
  const x = (v: number) => izquierda + (v / tope) * ancho;

  // Grilla vertical y números del eje
  ctx.font = `17px ${FUENTE}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  for (let v = 0; v <= tope + 1e-9; v += paso) {
    ctx.strokeStyle = GRIS_GRILLA;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x(v), arriba);
    ctx.lineTo(x(v), arriba + alto);
    ctx.stroke();
    ctx.fillStyle = GRIS_TEXTO;
    ctx.fillText(numero(v), x(v), arriba + alto + 8);
  }

  // Eje de las canteras
  ctx.strokeStyle = "#222222";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(izquierda, arriba);
  ctx.lineTo(izquierda, arriba + alto);
  ctx.stroke();

  const banda = alto / Math.max(nombres.length, 1);
  const grosor = Math.min(banda * 0.7, 46);
  nombres.forEach((nombre, i) => {
    const centro = arriba + banda * i + banda / 2;
    const v = datos[i] ?? 0;

    ctx.fillStyle = GRIS_TEXTO;
    ctx.font = `18px ${FUENTE}`;
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillText(nombre, izquierda - 10, centro);

    ctx.fillStyle = hex(g.colores[0] ?? "1E7D34");
    ctx.fillRect(izquierda, centro - grosor / 2, Math.max(x(v) - izquierda, 0), grosor);

    if (g.etiquetas) {
      ctx.font = `17px ${FUENTE}`;
      const texto = numero(v);
      const cabe = x(v) - izquierda > ctx.measureText(texto).width + 14;
      ctx.fillStyle = cabe ? "#FFFFFF" : GRIS_TEXTO;
      ctx.textAlign = cabe ? "right" : "left";
      ctx.fillText(texto, cabe ? x(v) - 8 : x(v) + 6, centro);
    }
  });

  if (g.ejeTitulo) {
    ctx.fillStyle = GRIS_TEXTO;
    ctx.font = `17px ${FUENTE}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    ctx.fillText(g.ejeTitulo, izquierda + ancho / 2, h - 12);
  }
}

// ── Torta ────────────────────────────────────────────────────

function torta(ctx: CanvasRenderingContext2D, g: GraficoDelInforme, w: number, h: number) {
  const nombres = nombresDeCantera(g);
  const [serie] = valores(g);
  const datos = serie?.valores ?? [];
  const total = datos.reduce((s, v) => s + v, 0);
  if (total <= 0) return;

  const cx = w / 2;
  const cy = 48 + (h - 48 - 16) / 2;
  const radio = Math.min((h - 48 - 16) / 2, w / 2 - 150);
  // Los colores del informe en papel, no los `g.colores` de la pantalla: esos son
  // la paleta por defecto de Google Sheets (azul, rojo, amarillo).
  const colores = COLORES_TORTA_DEL_DOC;

  // Arranca arriba (las 12) y sigue a favor del reloj, como la planilla.
  let desde = -Math.PI / 2;
  datos.forEach((v, i) => {
    const barrido = (v / total) * Math.PI * 2;
    const hasta = desde + barrido;
    ctx.fillStyle = hex(colores[i % colores.length]);
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, radio, desde, hasta);
    ctx.closePath();
    ctx.fill();

    const medio = desde + barrido / 2;
    const pct = (v / total) * 100;

    // El porcentaje adentro, sólo donde la tajada tiene lugar
    if (g.etiquetas && pct >= 9) {
      ctx.fillStyle = "#222222";
      ctx.font = `18px ${FUENTE}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(`${formatoPct.format(pct)}%`, cx + Math.cos(medio) * radio * 0.62, cy + Math.sin(medio) * radio * 0.62);
    }

    // El nombre y el porcentaje afuera, con una línea
    const px = cx + Math.cos(medio) * radio;
    const py = cy + Math.sin(medio) * radio;
    const ex = cx + Math.cos(medio) * (radio + 18);
    const ey = cy + Math.sin(medio) * (radio + 18);
    const derecha = Math.cos(medio) >= 0;
    const fin = ex + (derecha ? 22 : -22);
    ctx.strokeStyle = "#8A8A8A";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(ex, ey);
    ctx.lineTo(fin, ey);
    ctx.stroke();

    ctx.textAlign = derecha ? "left" : "right";
    ctx.textBaseline = "bottom";
    ctx.fillStyle = GRIS_TEXTO;
    ctx.font = `17px ${FUENTE}`;
    ctx.fillText(nombres[i] ?? "", derecha ? fin + 4 : fin - 4, ey - 1);
    ctx.textBaseline = "top";
    ctx.fillStyle = GRIS_SUAVE;
    ctx.font = `13px ${FUENTE}`;
    ctx.fillText(`${formatoPct.format(pct)}%`, derecha ? fin + 4 : fin - 4, ey + 2);

    desde = hasta;
  });
}

// ── Columnas apiladas ────────────────────────────────────────

function columnasApiladas(ctx: CanvasRenderingContext2D, g: GraficoDelInforme, w: number, h: number) {
  const nombres = nombresDeCantera(g);
  const series = valores(g);
  const totales = nombres.map((_, i) => series.reduce((s, serie) => s + (serie.valores[i] ?? 0), 0));

  const izquierda = 80;
  const derecha = 20;
  const arriba = 92; // título y leyenda
  const abajo = 44;
  const ancho = w - izquierda - derecha;
  const alto = h - arriba - abajo;

  // Leyenda arriba, en el orden inverso al de apilado (la de arriba primero), como la planilla
  ctx.font = `15px ${FUENTE}`;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  const leyenda = [...series.keys()].reverse();
  const anchos = leyenda.map((i) => ctx.measureText(series[i].nombre).width + 26);
  const sumaAnchos = anchos.reduce((s, a) => s + a, 0) + (leyenda.length - 1) * 14;
  let lx = Math.max((w - sumaAnchos) / 2, 8);
  leyenda.forEach((i, k) => {
    ctx.fillStyle = hex(g.colores[i % g.colores.length]);
    ctx.fillRect(lx, 47, 14, 14);
    ctx.fillStyle = GRIS_TEXTO;
    ctx.fillText(series[i].nombre, lx + 20, 54.5);
    lx += anchos[k] + 14;
  });

  const { paso, tope } = escalaAgradable(Math.max(...totales, 0) * 1.12);
  const y = (v: number) => arriba + alto - (v / tope) * alto;

  ctx.font = `17px ${FUENTE}`;
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  for (let v = 0; v <= tope + 1e-9; v += paso) {
    ctx.strokeStyle = v === 0 ? "#222222" : GRIS_GRILLA;
    ctx.lineWidth = v === 0 ? 1.5 : 1;
    ctx.beginPath();
    ctx.moveTo(izquierda, y(v));
    ctx.lineTo(izquierda + ancho, y(v));
    ctx.stroke();
    ctx.fillStyle = GRIS_TEXTO;
    ctx.fillText(numero(v), izquierda - 8, y(v));
  }

  if (g.ejeTitulo) {
    ctx.save();
    ctx.translate(16, arriba + alto / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = GRIS_TEXTO;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `17px ${FUENTE}`;
    ctx.fillText(g.ejeTitulo, 0, 0);
    ctx.restore();
  }

  const banda = ancho / Math.max(nombres.length, 1);
  const grosor = Math.min(banda * 0.5, 84);
  nombres.forEach((nombre, i) => {
    const x0 = izquierda + banda * i + (banda - grosor) / 2;
    let acumulado = 0;
    const finitos: { texto: string; color: string }[] = [];

    series.forEach((serie, k) => {
      const v = serie.valores[i] ?? 0;
      if (v <= 0) return;
      const y1 = y(acumulado + v);
      const alturaPx = y(acumulado) - y1;
      const color = hex(g.colores[k % g.colores.length]);
      ctx.fillStyle = color;
      ctx.fillRect(x0, y1, grosor, alturaPx);

      if (g.etiquetas) {
        if (alturaPx >= 16) {
          // Cabe adentro: blanco sobre el verde oscuro, negro sobre los ámbar
          ctx.fillStyle = k === 0 ? "#FFFFFF" : "#222222";
          ctx.font = `17px ${FUENTE}`;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(numero(v), x0 + grosor / 2, y1 + alturaPx / 2);
        } else {
          // Demasiado finita: el número sube arriba de la columna, en el color de la serie
          finitos.push({ texto: numero(v), color });
        }
      }
      acumulado += v;
    });

    // Los números de las capas finas, apilados sobre la columna (la de más arriba, arriba de todo)
    ctx.font = `17px ${FUENTE}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    finitos.forEach((f, n) => {
      ctx.fillStyle = f.color;
      ctx.fillText(f.texto, x0 + grosor / 2, y(totales[i]) - 6 - n * 16);
    });

    ctx.fillStyle = GRIS_TEXTO;
    ctx.font = `18px ${FUENTE}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillText(nombre, x0 + grosor / 2, arriba + alto + 10);
  });
}

// ── Entrada ──────────────────────────────────────────────────

/**
 * Dibuja el gráfico en un lienzo de `ANCHO_GRAFICO` × `ALTO_GRAFICO` puntos (o del tamaño `w` × `h` que se le pase).
 * Quien llama le pone la escala (`ctx.scale`) y el fondo blanco ya los pone
 * esta función. Un gráfico sin datos no dibuja nada más que el título.
 */
export function dibujarGrafico(
  ctx: CanvasRenderingContext2D,
  g: GraficoDelInforme,
  w: number = ANCHO_GRAFICO,
  h: number = ALTO_GRAFICO
): void {
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, w, h);

  // Las medidas se pensaron sobre 640 de ancho: se dibuja ahí y se escala al tamaño real.
  const k = w / ANCHO_DE_DISENO;
  const ancho = ANCHO_DE_DISENO;
  const alto = h / k;
  ctx.save();
  ctx.scale(k, k);
  titulo(ctx, g.titulo, 24);
  if (g.datos.filas.length > 0) {
    if (g.tipo === "barras") barras(ctx, g, ancho, alto);
    else if (g.tipo === "torta") torta(ctx, g, ancho, alto);
    else columnasApiladas(ctx, g, ancho, alto);
  }
  ctx.restore();
}

/**
 * Los gráficos como PNG en base64, uno por `id` del gráfico.
 * Sólo corre en el navegador: necesita `document`.
 */
export function graficosAPng(graficos: GraficoDelInforme[]): Record<string, string> {
  const salida: Record<string, string> = {};
  for (const g of graficos) {
    if (g.datos.filas.length === 0) continue;
    const canvas = document.createElement("canvas");
    canvas.width = ANCHO_GRAFICO * ESCALA_GRAFICO;
    canvas.height = ALTO_GRAFICO * ESCALA_GRAFICO;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("El navegador no pudo dibujar los gráficos.");
    ctx.scale(ESCALA_GRAFICO, ESCALA_GRAFICO);
    dibujarGrafico(ctx, g);
    salida[g.id] = canvas.toDataURL("image/png").replace(/^data:image\/png;base64,/, "");
  }
  return salida;
}
