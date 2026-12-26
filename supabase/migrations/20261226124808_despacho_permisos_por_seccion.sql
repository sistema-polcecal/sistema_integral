-- ============================================================
-- SdG — Despacho: un permiso limitado no lee el módulo por la base
--
-- Desde la 20261217190121 un permiso de Lectura se puede limitar a secciones.
-- En Despacho la pantalla y la API ya lo cortan, pero la base no:
-- `tiene_acceso_despacho()` no mira `secciones`, así que un limitado, con su
-- propia sesión, leería por PostgREST todas las órdenes de carga con sus
-- clientes y todas las recepciones con sus proveedores.
--
-- La función pasa a significar «módulo entero» (`secciones is null`). El resto
-- del cuerpo es el vigente, el de la 20260908104729, con su `es_admin()`. Es lo
-- mismo que hizo la 20261224110204 en Calidad.
--
-- `puede_editar_despacho()` y `es_admin_despacho()` no se tocan: el check de
-- `usuario_modulos` sólo admite `secciones` con nivel Lectura.
--
-- POR QUÉ NO SE REABREN LAS TABLAS POR SECCIÓN, como se hizo con el stock de
-- Inventario: «Movimientos diarios» y «Órdenes de carga» leen la misma,
-- `despacho_ordenes_carga`, y dar una daría la otra. Para el limitado lee el
-- servidor, con el cliente admin y después de comprobar la sección
-- (`lecturaDeDespacho()` en lib/despacho/auth.ts).
--
-- ORDEN: corre ANTES de desplegar las secciones de Despacho en el catálogo
-- (`SECCIONES` en lib/core/access.ts). Al revés, la pantalla de usuarios deja
-- crear un limitado que por la base lee todo. A quien tiene el módulo entero no
-- le cambia nada.
--
-- Se puede correr dos veces.
--
-- COMPROBACIÓN, después de correrla: tiene que dar una fila con `true`.
--
--   select 'tiene_acceso_despacho' as que,
--          pg_get_functiondef('public.tiene_acceso_despacho()'::regprocedure)
--            ilike '%secciones is null%' as ok;
-- ============================================================

create or replace function public.tiene_acceso_despacho()
returns boolean
language sql stable security definer set search_path = public
as $$
  select coalesce(
    es_admin() or exists (
      select 1 from usuario_modulos
      where usuario_id = auth.uid()
        and modulo = 'despacho'
        and secciones is null
    ),
    false
  )
$$;
