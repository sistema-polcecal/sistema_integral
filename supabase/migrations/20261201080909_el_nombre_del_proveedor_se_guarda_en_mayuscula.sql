-- El nombre de un proveedor se guarda siempre en MAYÚSCULA.
--
-- POR QUÉ UN TRIGGER Y NO UNA LÍNEA EN CADA RUTA
--
-- El 30/11/2026 se pasaron 201 fichas a mayúscula y el padrón quedó 330 de
-- 330. Un día después seguía así, pero **nada lo sostenía**: medido ese día,
-- hay OCHO lugares que escriben `proveedores.nombre` y ninguno lo normaliza.
--
--   lib/compras/sheets.ts (asegurarProveedores)      el texto crudo de la celda
--   app/api/compras/requerimientos/[id]/comparativa  el texto crudo de la celda
--   app/api/mantenimiento/proveedores                contratistas
--   app/api/mantenimiento/proveedores/sueltos        contratistas
--   app/api/compras/proveedores                      alta a mano
--   app/api/compras/proveedores/con-odoo             alta desde el presupuesto
--   app/api/compras/proveedores/importar             importación masiva
--   app/api/compras/proveedores/[id]                 editar la ficha (UPDATE)
--
-- Ocho call sites es exactamente la clase de regla que CLAUDE.md describe tres
-- veces: la que no rompe nada cuando se olvida, y por eso se olvida. El
-- noveno lugar que se escriba el año que viene no va a acordarse tampoco, y
-- el síntoma —una ficha en minúscula— no lo nota nadie hasta que alguien
-- busca «fundición navarro» y le salen dos.
--
-- Esto es una invariante del dato, no una decisión de negocio, así que va
-- donde no se puede esquivar. Es la excepción deliberada a «la escribe la
-- aplicación y no un trigger», que en el repo se dice de `auditar()`: ahí lo
-- que se registra es un acto y hace falta saber quién lo hizo, acá lo que se
-- garantiza es la forma de un texto.
--
-- QUÉ NO ROMPE
--
-- La sincronización no busca al proveedor por el nombre sino por
-- `claveProveedor(nombre)`, que ya pasa a mayúscula y saca tildes, puntos,
-- comillas y los sufijos societarios. Pasar a mayúscula **no mueve la clave
-- por construcción**, así que `asegurarProveedores()` sigue encontrando la
-- misma ficha y no crea ninguna.
--
-- Y mejora el `on conflict (nombre)` de esa función: un BEFORE INSERT corre
-- antes de que se comprueben las restricciones, así que «Ferretería del
-- centro» se normaliza ANTES de buscar el conflicto y choca con la
-- «FERRETERÍA DEL CENTRO» que ya estaba, en vez de entrar como una segunda
-- ficha. Era una de las formas en que el padrón se duplicaba.
--
-- LAS TILDES SE CONSERVAN
--
-- `upper()` deja «BOLSAS OLAVARRÍA» con su tilde y la ñ como Ñ. Lo que se
-- pidió fue mayúscula, no quitar acentos; la clave los saca sola para
-- comparar, que es donde hace falta.
--
-- EL `UPDATE OF nombre` NO ES DECORACIÓN
--
-- Sin él, el trigger correría en cada UPDATE de la tabla —el de la fusión
-- escribe once campos— para reescribir un nombre que nadie tocó. Con él
-- corre sólo cuando `nombre` está en el SET.

create or replace function public.proveedor_nombre_en_mayuscula()
returns trigger
language plpgsql
as $$
begin
  if new.nombre is not null then
    new.nombre := upper(btrim(new.nombre));
  end if;
  return new;
end;
$$;

comment on function public.proveedor_nombre_en_mayuscula() is
  'Normaliza proveedores.nombre a MAYÚSCULA. Ocho lugares escriben esa columna y ninguno lo hacía; el porqué está en la migración 20261201080909.';

drop trigger if exists proveedor_nombre_en_mayuscula on public.proveedores;
create trigger proveedor_nombre_en_mayuscula
  before insert or update of nombre on public.proveedores
  for each row
  execute function public.proveedor_nombre_en_mayuscula();

-- Las que ya estaban. Al 01/12/2026 esto no toca ninguna fila —las 330 ya
-- están en mayúscula desde la corrida del 30/11— y se deja igual para que
-- aplicar la migración sobre una base que no pasó por ahí deje lo mismo.
update public.proveedores
   set nombre = upper(btrim(nombre))
 where nombre <> upper(btrim(nombre));
