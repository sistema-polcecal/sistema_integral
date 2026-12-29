-- ============================================================
-- SdG — Cantera: un permiso limitado no lee el módulo por la base
--
-- Desde la 20261217190121 un permiso de Lectura se puede limitar a secciones.
-- En Cantera la pantalla y la API ya lo cortan, pero la base no:
-- `tiene_acceso_cantera()` no mira `secciones`, así que un limitado, con su
-- propia sesión, leería por PostgREST todas las voladuras con sus facturas y
-- las tarifas de todos los fleteros.
--
-- La función pasa a significar «módulo entero» (`secciones is null`). El resto
-- del cuerpo es el vigente, el de la 20260910103229, con su
-- `es_admin_sistema()`. Es lo mismo que hizo la 20261226124808 en Despacho.
--
-- `puede_editar_cantera()` y `es_admin_cantera()` no se tocan: el check de
-- `usuario_modulos` sólo admite `secciones` con nivel Lectura. Tampoco
-- `puede_facturar_cantera()`: sale de estar en `cantera_finanzas`, así que quien
-- esté en esa lista sigue leyendo y escribiendo voladuras y bochones por la
-- base, tenga o no el módulo, igual que hoy.
--
-- POR QUÉ NO SE REABREN LAS TABLAS POR SECCIÓN, como se hizo con el stock de
-- Inventario: las pestañas las comparten. `cantera_voladuras` la leen Registros,
-- Cubicación e Informe, y `cantera_pesadas`, Acarreo, Cubicación, Destape e
-- Informe: dar una daría las otras. Para el limitado lee el servidor, con el
-- cliente admin y después de comprobar la sección (`lecturaDeCantera()` en
-- lib/cantera/auth.ts).
--
-- ORDEN: corre ANTES de desplegar las secciones de Cantera en el catálogo
-- (`SECCIONES` en lib/core/access.ts). Al revés, la pantalla de usuarios deja
-- crear un limitado que por la base lee todo. A quien tiene el módulo entero no
-- le cambia nada.
--
-- Se puede correr dos veces.
--
-- COMPROBACIÓN, después de correrla: tiene que dar una fila con `true`.
--
--   select 'tiene_acceso_cantera' as que,
--          pg_get_functiondef('public.tiene_acceso_cantera()'::regprocedure)
--            ilike '%secciones is null%' as ok;
-- ============================================================

create or replace function public.tiene_acceso_cantera()
returns boolean
language sql stable security definer set search_path = public
as $$
  select coalesce(
    es_admin_sistema() or exists (
      select 1 from usuario_modulos
      where usuario_id = auth.uid()
        and modulo = 'cantera'
        and secciones is null
    ),
    false
  )
$$;
