-- ============================================================
-- SdG — Calidad: un permiso limitado no lee el módulo por la base
--
-- Desde la 20261217190121 un permiso de Lectura se puede limitar a secciones.
-- En Calidad la pantalla y la API ya lo cortan, pero la base no:
-- `tiene_acceso_calidad()` no mira `secciones`, así que un limitado, con su
-- propia sesión, leería por PostgREST el libro de carbonilla, los envases con sus
-- proveedores y todos los ensayos.
--
-- La función pasa a significar «módulo entero» (`secciones is null`). El resto
-- del cuerpo es el vigente, el de la 20260916090409, con su `es_admin()`. Es lo
-- mismo que hizo la 20261224103559 en Producción.
--
-- `puede_editar_calidad()` y `es_admin_calidad()` no se tocan: el check de
-- `usuario_modulos` sólo admite `secciones` con nivel Lectura.
--
-- POR QUÉ NO SE REABREN LAS TABLAS POR SECCIÓN, como se hizo con el stock de
-- Inventario: las pestañas las comparten. El stock y los movimientos de
-- carbonilla leen `calidad_movimientos`; muestras, indicadores, curva, reporte e
-- histórico leen `calidad_ensayos_*`. Dar una daría las otras. Para el limitado
-- lee el servidor, con el cliente admin y después de comprobar la sección
-- (`lecturaDeCalidad()` en lib/calidad/auth.ts).
--
-- ALCANZA AL INFORME MENSUAL DE COMPRAS, que lee `calidad_movimientos` y
-- `calidad_envases_movimientos` con la sesión: a un limitado de Calidad le sale
-- lo mismo que a quien no tiene Calidad.
--
-- ORDEN: corre ANTES de desplegar las secciones de Calidad en el catálogo
-- (`SECCIONES` en lib/core/access.ts). Al revés, la pantalla de usuarios deja
-- crear un limitado que por la base lee todo. A quien tiene el módulo entero no
-- le cambia nada.
--
-- Se puede correr dos veces.
--
-- COMPROBACIÓN, después de correrla: tiene que dar una fila con `true`.
--
--   select 'tiene_acceso_calidad' as que,
--          pg_get_functiondef('public.tiene_acceso_calidad()'::regprocedure)
--            ilike '%secciones is null%' as ok;
-- ============================================================

create or replace function public.tiene_acceso_calidad()
returns boolean
language sql stable security definer set search_path = public
as $$
  select coalesce(
    es_admin() or exists (
      select 1 from usuario_modulos
      where usuario_id = auth.uid()
        and modulo = 'calidad'
        and secciones is null
    ),
    false
  )
$$;
