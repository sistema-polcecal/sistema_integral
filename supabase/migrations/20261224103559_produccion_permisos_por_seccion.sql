-- ============================================================
-- SdG — Producción: un permiso limitado no lee el módulo por la base
--
-- Desde la 20261217190121 un permiso de Lectura se puede limitar a secciones.
-- En Producción la pantalla y la API ya lo cortan, pero la base no:
-- `tiene_acceso_produccion()` no mira `secciones`, así que un limitado, con su
-- propia sesión, leería por PostgREST todos los partes, con sus clientes y sus
-- observaciones.
--
-- La función pasa a significar «módulo entero» (`secciones is null`). El resto
-- del cuerpo es el vigente, el de la 20260908083338. Es lo mismo que hizo la
-- 20261224094442 en Mantenimiento.
--
-- `puede_editar_produccion()` y `es_admin_produccion()` no se tocan: el check de
-- `usuario_modulos` sólo admite `secciones` con nivel Lectura.
--
-- POR QUÉ NO SE REABREN LAS TABLAS POR SECCIÓN, como se hizo con el stock de
-- Inventario: «El día» y «Resúmenes» leen las mismas (`produccion_partes`,
-- `produccion_deposito`, `produccion_despachos`), así que dar una daría la otra.
-- Para el limitado lee el servidor, con el cliente admin y después de comprobar
-- la sección (`lecturaDeProduccion()` en lib/produccion/auth.ts).
--
-- ALCANZA A `rrhh_turnos_semana`: su policy pide `tiene_acceso_rrhh()` o
-- `tiene_acceso_produccion()`. Un limitado de Producción deja de leerla y de
-- escribirla, que es lo que ya dice la pantalla (`puedeVerLosTurnos`).
--
-- ORDEN: corre ANTES de desplegar las secciones de Producción en el catálogo
-- (`SECCIONES` en lib/core/access.ts). Al revés, la pantalla de usuarios deja
-- crear un limitado que por la base lee todo. A quien tiene el módulo entero no
-- le cambia nada.
--
-- Se puede correr dos veces.
--
-- COMPROBACIÓN, después de correrla: tiene que dar una fila con `true`.
--
--   select 'tiene_acceso_produccion' as que,
--          pg_get_functiondef('public.tiene_acceso_produccion()'::regprocedure)
--            ilike '%secciones is null%' as ok;
-- ============================================================

create or replace function public.tiene_acceso_produccion()
returns boolean
language sql stable security definer set search_path = public
as $$
  select coalesce(
    es_admin_sistema() or exists (
      select 1 from usuario_modulos
      where usuario_id = auth.uid()
        and modulo = 'produccion'
        and secciones is null
    ),
    false
  )
$$;
