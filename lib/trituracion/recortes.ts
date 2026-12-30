import type { EmpleadoLiviano, ParteDB } from "./consultas";

/**
 * Lo que se le saca a un permiso limitado a secciones antes de mandarle
 * «Partes»: lo que el componente recibe viaja entero al navegador, lo dibuje o
 * no. Con el módulo entero no se recorta nada.
 */

/**
 * El parte sin lo que sólo aparece en el formulario de quien edita: las
 * observaciones, los dos motivos y quién lo cargó o lo corrigió, y cuándo.
 *
 * Se arma campo por campo, y no copiando y borrando: una columna nueva de
 * `ParteDB` no compila hasta que alguien decida acá si le viaja. `sheets_pendiente`
 * y `operario_raw` se quedan porque la tabla los muestra, y las horas de parada
 * porque de ahí sale la disponibilidad.
 */
export function parteSinLoDelFormulario(p: ParteDB): ParteDB {
  return {
    id: p.id,
    planta_id: p.planta_id,
    fecha: p.fecha,
    orden: p.orden,
    estado: p.estado,
    motivo_no_operativo: null,
    material: p.material,
    origen: p.origen,
    hora_inicio: p.hora_inicio,
    hora_fin: p.hora_fin,
    operario_id: p.operario_id,
    operario_raw: p.operario_raw,
    horas_mantenimiento: p.horas_mantenimiento,
    horas_falta_piedra: p.horas_falta_piedra,
    horas_produccion: p.horas_produccion,
    horas_otro: p.horas_otro,
    motivo_otro: null,
    camiones_llegados: p.camiones_llegados,
    toneladas_procesadas: p.toneladas_procesadas,
    observaciones: null,
    sheets_pendiente: p.sheets_pendiente,
    sheets_pendiente_en: null,
    cargado_por: null,
    // Vacío y no null: en la base es obligatorio y el tipo lo dice.
    cargado_en: "",
    actualizado_por: null,
    actualizado_en: null,
  };
}

/**
 * Los operarios que aparecen en esos partes, no la lista del selector. Uno que
 * ya no está en la lista tampoco sale acá, y la tabla muestra `operario_raw`,
 * igual que con el módulo entero.
 */
export function operariosDeLosPartes(empleados: EmpleadoLiviano[], partes: ParteDB[]): EmpleadoLiviano[] {
  const ids = new Set(partes.map((p) => p.operario_id));
  return empleados.filter((e) => ids.has(e.id));
}
