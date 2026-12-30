-- ============================================================
-- SdG — Trituración: un permiso limitado no lee el módulo por la base
--
-- Desde la 20261217190121 un permiso de Lectura se puede limitar a secciones.
-- En Trituración la pantalla y la API ya lo cortan, pero la base no:
-- `tiene_acceso_trituracion()` no mira `secciones`, así que un limitado al
-- informe, con su propia sesión, leería por PostgREST cada parte con su
-- operario y sus observaciones.
--
-- La función pasa a significar «módulo entero» (`secciones is null`). El resto
-- del cuerpo es el vigente, el de la 20260918105944, con su
-- `es_admin_sistema()`. Es lo mismo que hizo la 20261229164828 en Cantera.
--
-- `puede_editar_trituracion()` y `es_admin_trituracion()` no se tocan: el check
-- de `usuario_modulos` sólo admite `secciones` con nivel Lectura.
--
-- POR QUÉ NO SE REABREN LAS TABLAS POR SECCIÓN, como se hizo con el stock de
-- Inventario: las dos pestañas leen la misma, `trituracion_partes`, y RLS no
-- recorta columnas. Para el limitado lee el servidor, con el cliente admin y
-- después de comprobar la sección (`lecturaDeTrituracion()` en
-- lib/trituracion/auth.ts).
--
-- ORDEN: corre ANTES de desplegar las secciones de Trituración en el catálogo
-- (`SECCIONES` en lib/core/access.ts). Al revés, la pantalla de usuarios deja
-- crear un limitado que por la base lee todo. A quien tiene el módulo entero no
-- le cambia nada.
--
-- Se puede correr dos veces.
--
-- COMPROBACIÓN, después de correrla: tiene que dar una fila con `true`.
--
--   select 'tiene_acceso_trituracion' as que,
--          pg_get_functiondef('public.tiene_acceso_trituracion()'::regprocedure)
--            ilike '%secciones is null%' as ok;
-- ============================================================

create or replace function public.tiene_acceso_trituracion()
returns boolean
language sql stable security definer set search_path = public
as $$
  select coalesce(
    es_admin_sistema() or exists (
      select 1 from usuario_modulos
      where usuario_id = auth.uid()
        and modulo = 'trituracion'
        and secciones is null
    ),
    false
  )
$$;
