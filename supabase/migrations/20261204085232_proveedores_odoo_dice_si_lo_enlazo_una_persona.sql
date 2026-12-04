-- ============================================================
-- UN ENLACE PROVEEDOR <-> ODOO DICE SI LO PUSO UNA PERSONA
--
-- Agrega `proveedores_odoo.enlazado_a_mano`: verdadero cuando el enlace entre un
-- proveedor del SdG y un `res.partner` de Odoo lo hizo una persona desde
-- /compras/proveedores, y falso cuando salió del cruce automático por CUIT.
--
-- POR QUÉ HACE FALTA, QUE NO SE DEDUCE DEL CÓDIGO
--
-- `scripts/comprobar-enlaces-de-odoo.mts` es el control que distingue «esto se
-- escribió contra otra base» de «alguien lo decidió a propósito». Existe porque
-- producción estuvo apuntando a builds de staging, y un id de Odoo no significa
-- nada fuera de la instancia donde se leyó. Compara `proveedores.cuit` contra el
-- `vat` del partner, en vivo, y clasifica como ES OTRO -- el estado peligroso,
-- el que lo hace salir con 1 -- tanto el CUIT distinto como el partner sin `vat`.
--
-- La pantalla nueva permite, a propósito y con confirmación, enlazar a mano un
-- proveedor cuyo CUIT NO coincide con el del partner. Sin esta columna, cada uno
-- de esos enlaces deja el control en rojo para siempre, y un control que está
-- siempre rojo no lo mira nadie: es el mismo argumento por el que el lint y
-- `revisar-responsive` todavía no están en el CI.
--
-- QUÉ CAMBIA EN CONSECUENCIA
--
--   * El cruce masivo deja de pisar las filas marcadas: lo que una persona
--     decidió no lo reescribe una regla automática.
--   * El script gana un cuarto estado, «hecha a mano», que se lista aparte y NO
--     hace salir con 1. Así ES OTRO sigue queriendo decir lo único que tiene que
--     querer decir: que el enlace probablemente vino de otra base.
--
-- POR QUÉ NO SE USÓ `proveedores_odoo.cuit` EN NULL COMO MARCA
--
-- Era gratis, y hoy habría funcionado: ninguna de las 221 filas lo tiene en
-- null. Está mal igual, porque esa columna significa «con qué CUIT se hizo el
-- enlace»; hacerle significar además «lo hizo una persona» deja a un lector
-- futuro sin forma de distinguir los dos sentidos.
--
-- MEDIDO EL 03/12/2026
--
-- 333 proveedores en el padrón; 130 enlazados, en 221 filas de
-- `proveedores_odoo` (un proveedor puede tener un partner por empresa); 203 sin
-- enlace, 120 de ellos sin CUIT. Los 221 enlaces guardados hoy son válidos, así
-- que el default `false` es verdad para todas las filas existentes y no hace
-- falta backfill.
--
-- Es `add column if not exists`: correrla dos veces no hace nada la segunda.
-- ============================================================

alter table proveedores_odoo
  add column if not exists enlazado_a_mano boolean not null default false;

comment on column proveedores_odoo.enlazado_a_mano is
  'La puso una persona desde /compras/proveedores, no el cruce por CUIT. El cruce no la pisa y comprobar-enlaces-de-odoo.mts la informa aparte en vez de contarla como rota.';
