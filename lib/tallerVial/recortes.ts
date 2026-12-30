import type { ArticuloDeRepuesto, EquipoTallerVial, ReservaDeRepuesto } from "./consultas";
import type { EstadoDeServicePorTier } from "./service";
import type { CargaDB, EstadoDiarioDB, ReparacionDB, RepuestoAsignadoConArticulo, ServiceDB } from "./types";

/**
 * Lo que se le saca a un permiso limitado a secciones antes de mandarle la
 * pantalla: lo que el componente recibe viaja entero al navegador, lo dibuje o
 * no. Con el módulo entero no se recorta nada.
 *
 * Las filas se arman campo por campo, y no copiando y borrando: una columna
 * nueva no compila hasta que alguien decida acá si le viaja.
 */

/** Los equipos sin su `status`, que ninguna pantalla de Taller Vial muestra. */
export function equiposSinEstado(equipos: EquipoTallerVial[]): EquipoTallerVial[] {
  return equipos.map((e) => ({ id: e.id, code: e.code, name: e.name, status: "" }));
}

/** Sólo los equipos que aparecen en las filas: el resto es para el selector de quien carga. */
export function equiposDeEsasFilas(equipos: EquipoTallerVial[], ids: (string | null)[]): EquipoTallerVial[] {
  const estan = new Set(ids);
  return equiposSinEstado(equipos.filter((e) => estan.has(e.id)));
}

/** Los de las cargas del mes, y sin nombre: ahí el código sólo decide si se mide en horas o en km. */
export function equiposDeLasCargas(
  equipos: EquipoTallerVial[],
  cargas: { equipo_id: string | null }[]
): EquipoTallerVial[] {
  return equiposDeEsasFilas(equipos, cargas.map((c) => c.equipo_id)).map((e) => ({ ...e, name: "" }));
}

type CargaCalculada = CargaDB & { trabajado: number | null; consumoPorUnidad: number | null };

/**
 * Las cargas sin quién las cargó o corrigió, ni cuándo. Lo trabajado de un equipo
 * que la pantalla no reconoce se dibuja «—», así que tampoco viaja.
 */
export function cargasParaElLimitado(
  cargas: CargaCalculada[],
  equipos: EquipoTallerVial[]
): Omit<CargaCalculada, "cargado_por" | "cargado_en" | "actualizado_por" | "actualizado_en">[] {
  const conocidos = new Set(equipos.map((e) => e.id));
  return cargas.map((c) => {
    const conocido = c.equipo_id !== null && conocidos.has(c.equipo_id);
    return {
      id: c.id,
      equipo_id: c.equipo_id,
      equipo_raw: c.equipo_raw,
      fecha: c.fecha,
      litros: c.litros,
      lectura: c.lectura,
      observaciones: c.observaciones,
      sheets_pendiente: c.sheets_pendiente,
      trabajado: conocido ? c.trabajado : null,
      consumoPorUnidad: conocido ? c.consumoPorUnidad : null,
    };
  });
}

/** El último estado de los equipos de la tabla: el historial trae también los dados de baja, que no se dibujan. */
export function estadosDeEsosEquipos<T>(estadoActual: Record<string, T>, equipos: EquipoTallerVial[]): Record<string, T> {
  const ids = new Set(equipos.map((e) => e.id));
  return Object.fromEntries(Object.entries(estadoActual).filter(([id]) => ids.has(id)));
}

export function estadoSinAutor(e: EstadoDiarioDB): EstadoDiarioDB {
  return {
    id: e.id,
    equipo_id: e.equipo_id,
    fecha: e.fecha,
    estado: e.estado,
    observaciones: e.observaciones,
    cargado_por: null,
    sheets_pendiente: e.sheets_pendiente,
  };
}

export function serviceSinAutor(s: ServiceDB): ServiceDB {
  return {
    id: s.id,
    equipo_id: s.equipo_id,
    tier: s.tier,
    fecha: s.fecha,
    horometro: s.horometro,
    observaciones: s.observaciones,
    cargado_por: null,
    // Vacío y no null: en la base es obligatorio y el tipo lo dice.
    cargado_en: "",
  };
}

export function reparacionSinAutor(r: ReparacionDB): ReparacionDB {
  return {
    id: r.id,
    equipo_id: r.equipo_id,
    tipo: r.tipo,
    fecha: r.fecha,
    descripcion: r.descripcion,
    horas: r.horas,
    horometro: r.horometro,
    observaciones: r.observaciones,
    cargado_por: null,
    cargado_en: "",
  };
}

interface EstadoDeServiceDeEquipo {
  equipo: EquipoTallerVial;
  horometroActual: number | null;
  escalones: (EstadoDeServicePorTier & { fechaEstimada: string | null })[];
}

/** Sin el horómetro del último service: la tarjeta muestra su fecha y el próximo vencimiento. */
export function estadoDeServiceParaElLimitado(e: EstadoDeServiceDeEquipo): EstadoDeServiceDeEquipo {
  return {
    equipo: equiposSinEstado([e.equipo])[0],
    horometroActual: e.horometroActual,
    escalones: e.escalones.map((esc) => ({
      tier: esc.tier,
      ultimoHorometro: null,
      ultimaFecha: esc.ultimaFecha,
      proximoVencimiento: esc.proximoVencimiento,
      horasFaltantes: esc.horasFaltantes,
      lectura: esc.lectura,
      fechaEstimada: esc.fechaEstimada,
    })),
  };
}

/** Las filas del informe que la pantalla dibuja: saltea las de un equipo que no está en la lista. */
export function filasConEquipo<T extends { equipoId: string }>(filas: T[], equipos: EquipoTallerVial[]): T[] {
  const ids = new Set(equipos.map((e) => e.id));
  return filas.filter((f) => ids.has(f.equipoId));
}

/**
 * Los renglones de repuestos que la pantalla dibuja. El artículo que la sesión no
 * pudo leer sale en texto vacío, como le sale a quien tiene Taller Vial y no
 * Inventario (`traerRepuestosAsignados`).
 */
export function repuestosParaElLimitado(
  reservas: ReservaDeRepuesto[],
  articulos: ArticuloDeRepuesto[]
): Pick<RepuestoAsignadoConArticulo, "id" | "cantidad" | "estado" | "articulo_codigo" | "articulo_descripcion">[] {
  const porId = new Map(articulos.map((a) => [a.id, a]));
  return reservas.map((r) => ({
    id: r.id,
    cantidad: r.cantidad,
    estado: r.estado,
    articulo_codigo: porId.get(r.articulo_id)?.codigo ?? "",
    articulo_descripcion: porId.get(r.articulo_id)?.descripcion ?? "",
  }));
}
