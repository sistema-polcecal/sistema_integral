import { ultimaActividadPorCliente } from "./crm/seguimiento";

/**
 * Lo que se le saca a un permiso limitado a secciones antes de mandarle la
 * pantalla: lo que el componente recibe viaja entero al navegador, lo dibuje o
 * no. Con el módulo entero no se recorta nada.
 *
 * Las filas se arman campo por campo, y no copiando y borrando: una columna
 * nueva no viaja hasta que alguien la agregue acá.
 */

interface ClienteVisible {
  id: string;
  razon_social: string;
  nombre_fantasia: string | null;
  cuit: string | null;
  estado: string;
  vendedor_id: string | null;
  localidad: string | null;
  provincia: string | null;
  rubro: string | null;
  telefono: string | null;
  email: string | null;
  notas: string | null;
}

/** Sin número, sitio web ni origen: sólo salen en el formulario de corregir, o en ningún lado. */
export function clienteParaElLimitado(c: ClienteVisible): ClienteVisible {
  return {
    id: c.id,
    razon_social: c.razon_social,
    nombre_fantasia: c.nombre_fantasia,
    cuit: c.cuit,
    estado: c.estado,
    vendedor_id: c.vendedor_id,
    localidad: c.localidad,
    provincia: c.provincia,
    rubro: c.rubro,
    telefono: c.telefono,
    email: c.email,
    notas: c.notas,
  };
}

interface ContactoVisible {
  id: string;
  nombre: string;
  cargo: string | null;
  telefono: string | null;
  email: string | null;
  es_principal: boolean;
  activo: boolean;
}

/** Sin las notas del contacto, que la ficha no dibuja. */
export function contactoParaElLimitado(c: ContactoVisible): ContactoVisible {
  return {
    id: c.id,
    nombre: c.nombre,
    cargo: c.cargo,
    telefono: c.telefono,
    email: c.email,
    es_principal: c.es_principal,
    activo: c.activo,
  };
}

interface OportunidadVisible {
  id: string;
  titulo: string;
  toneladas_estimadas: number | null;
  monto_estimado: number | null;
  moneda: string;
  etapa: string;
  fecha_estimada_cierre: string | null;
  motivo_perdida: string | null;
}

type OportunidadDelEmbudo = OportunidadVisible & {
  cliente_id: string;
  vendedor_id: string | null;
  cerrada_el: string | null;
};

/** La tarjeta del embudo. El vendedor va porque la pantalla filtra por él. */
export function oportunidadDelEmbudo(o: OportunidadDelEmbudo): OportunidadDelEmbudo {
  return {
    id: o.id,
    cliente_id: o.cliente_id,
    titulo: o.titulo,
    toneladas_estimadas: o.toneladas_estimadas,
    monto_estimado: o.monto_estimado,
    moneda: o.moneda,
    etapa: o.etapa,
    vendedor_id: o.vendedor_id,
    fecha_estimada_cierre: o.fecha_estimada_cierre,
    cerrada_el: o.cerrada_el,
    motivo_perdida: o.motivo_perdida,
  };
}

/** El renglón de la ficha, que muestra el número y no el vendedor ni el cierre. */
export function oportunidadDeLaFicha(
  o: OportunidadVisible & { numero: number }
): OportunidadVisible & { numero: number } {
  return {
    id: o.id,
    numero: o.numero,
    titulo: o.titulo,
    toneladas_estimadas: o.toneladas_estimadas,
    monto_estimado: o.monto_estimado,
    moneda: o.moneda,
    etapa: o.etapa,
    fecha_estimada_cierre: o.fecha_estimada_cierre,
    motivo_perdida: o.motivo_perdida,
  };
}

interface ActividadVisible {
  id: string;
  tipo: string;
  fecha: string;
  resumen: string;
  proximo_paso: string | null;
  proximo_paso_el: string | null;
  cumplido_el: string | null;
  hecha_por: string | null;
}

/** Sin con quién se habló ni sobre qué oportunidad: ninguna de las dos pantallas lo dibuja. */
export function actividadDeLaFicha(a: ActividadVisible): ActividadVisible {
  return {
    id: a.id,
    tipo: a.tipo,
    fecha: a.fecha,
    resumen: a.resumen,
    proximo_paso: a.proximo_paso,
    proximo_paso_el: a.proximo_paso_el,
    cumplido_el: a.cumplido_el,
    hecha_por: a.hecha_por,
  };
}

/** Lo mismo en «Seguimiento», más el cliente al que pertenece. */
export function pendienteParaElLimitado(
  a: ActividadVisible & { cliente_id: string }
): ActividadVisible & { cliente_id: string } {
  return { ...actividadDeLaFicha(a), cliente_id: a.cliente_id };
}

/** El semáforo usa la última fecha; las demás dirían cada cuánto se habla con el cliente. */
export function ultimaFechaPorCliente(
  actividades: { cliente_id: string; fecha: string }[]
): { cliente_id: string; fecha: string }[] {
  return [...ultimaActividadPorCliente(actividades)].map(([cliente_id, fecha]) => ({ cliente_id, fecha }));
}

/** Sólo los clientes que las filas nombran, y no el padrón entero. */
export function clientesDeEsasFilas<T extends { id: string }>(
  clientes: T[],
  filas: { cliente_id: string }[]
): T[] {
  const estan = new Set(filas.map((f) => f.cliente_id));
  return clientes.filter((c) => estan.has(c.id));
}

interface UsuarioDelPadron {
  id: string;
  nombre: string;
  activo: boolean;
}

/**
 * Sólo los usuarios que la pantalla nombra: el resto es para el desplegable de
 * quien asigna. `activo` también es de ahí, así que va fijo y no dice nada.
 */
export function usuariosQueSeNombran(
  usuarios: UsuarioDelPadron[],
  ids: (string | null | undefined)[]
): UsuarioDelPadron[] {
  const estan = new Set(ids);
  return usuarios.filter((u) => estan.has(u.id)).map((u) => ({ id: u.id, nombre: u.nombre, activo: true }));
}
