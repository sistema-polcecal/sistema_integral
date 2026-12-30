-- ============================================================
-- SdG — Taller Vial: un permiso limitado no lee el módulo por la base
--
-- Desde la 20261217190121 un permiso de Lectura se puede limitar a secciones.
-- En Taller Vial la pantalla y la API ya lo cortan, pero la base no:
-- `tiene_acceso_taller_vial()` no mira `secciones`, así que un limitado al
-- informe, con su propia sesión, leería por PostgREST cada parte diario con su
-- operario, las reparaciones y las cargas.
--
-- La función pasa a significar «módulo entero» (`secciones is null`). El resto
-- del cuerpo es el vigente, el de la 20260917094056, con su
-- `es_admin_sistema()`. Es lo mismo que hizo la 20261230003445 en Trituración.
--
-- `puede_editar_taller_vial()` y `es_admin_taller_vial()` no se tocan: el check
-- de `usuario_modulos` sólo admite `secciones` con nivel Lectura. Tampoco
-- `tv_repuestos_select`, que se abre además con Inventario.
--
-- POR QUÉ NO SE REABREN LAS TABLAS POR SECCIÓN, como se hizo con el stock de
-- Inventario: las pestañas las comparten —`taller_vial_cargas` la leen Cargas,
-- Services y el informe— y RLS no recorta columnas. Para el limitado lee el
-- servidor, con el cliente admin y después de comprobar la sección
-- (`lecturaDeTallerVial()` en lib/tallerVial/auth.ts).
--
-- ORDEN: corre ANTES de desplegar las secciones de Taller Vial en el catálogo
-- (`SECCIONES` en lib/core/access.ts). Al revés, la pantalla de usuarios deja
-- crear un limitado que por la base lee todo. A quien tiene el módulo entero no
-- le cambia nada.
--
-- Se puede correr dos veces.
--
-- COMPROBACIÓN, después de correrla: tiene que dar una fila con `true`.
--
--   select 'tiene_acceso_taller_vial' as que,
--          pg_get_functiondef('public.tiene_acceso_taller_vial()'::regprocedure)
--            ilike '%secciones is null%' as ok;
-- ============================================================

create or replace function public.tiene_acceso_taller_vial()
returns boolean
language sql stable security definer set search_path = public
as $$
  select coalesce(
    es_admin_sistema() or exists (
      select 1 from usuario_modulos
      where usuario_id = auth.uid()
        and modulo = 'taller_vial'
        and secciones is null
    ),
    false
  )
$$;
