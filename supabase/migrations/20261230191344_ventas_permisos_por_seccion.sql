-- ============================================================
-- SdG — Ventas: un permiso limitado no lee el módulo por la base
--
-- Desde la 20261217190121 un permiso de Lectura se puede limitar a secciones.
-- En Ventas la pantalla y la API ya lo cortan, pero la base no:
-- `tiene_acceso_ventas()` no mira `secciones`, así que un limitado a
-- Seguimiento, con su propia sesión, leería por PostgREST el padrón de clientes
-- con sus contactos y los importes de cada oportunidad.
--
-- La función pasa a significar «módulo entero» (`secciones is null`). El resto
-- del cuerpo es el vigente, el de la 20261112105023, con su `es_admin()`. Es lo
-- mismo que hizo la 20261230003835 en Taller Vial.
--
-- `puede_editar_ventas()` y `es_admin_ventas()` no se tocan: el check de
-- `usuario_modulos` sólo admite `secciones` con nivel Lectura.
--
-- POR QUÉ NO SE REABREN LAS TABLAS POR SECCIÓN, como se hizo con el stock de
-- Inventario: las pestañas las comparten —las tres leen `ventas_clientes`— y RLS
-- no recorta columnas. Para el limitado lee el servidor, con el cliente admin y
-- después de comprobar la sección (`lecturaDeVentas()` en lib/ventas/auth.ts).
--
-- ORDEN: corre ANTES de desplegar las secciones de Ventas en el catálogo
-- (`SECCIONES` en lib/core/access.ts). Al revés, la pantalla de usuarios deja
-- crear un limitado que por la base lee todo. A quien tiene el módulo entero no
-- le cambia nada.
--
-- Se puede correr dos veces.
--
-- COMPROBACIÓN, después de correrla: tiene que dar una fila con `true`.
--
--   select 'tiene_acceso_ventas' as que,
--          pg_get_functiondef('public.tiene_acceso_ventas()'::regprocedure)
--            ilike '%secciones is null%' as ok;
-- ============================================================

create or replace function public.tiene_acceso_ventas()
returns boolean
language sql stable security definer set search_path = public
as $$
  select coalesce(
    es_admin() or exists (
      select 1 from usuario_modulos
      where usuario_id = auth.uid()
        and modulo = 'ventas'
        and secciones is null
    ),
    false
  )
$$;
