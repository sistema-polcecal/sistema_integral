-- De qué materia prima salió la muestra.
--
-- POR QUÉ
--
-- Filler 1 no es siempre el mismo material: sale de chocolata, de caliza o de
-- dolomita, y el ensayo de uno no se puede promediar con el del otro. Hasta
-- hoy eso se escribía en `observaciones`, que es prosa: medido el 17/12/2026,
-- de las 40 muestras de Filler 1 hay 9 que nombran el material ahí —Dolomita
-- 4, Chocolata 2, Membranero 2, Caliza 1— y otras dos que dicen "Calera" y
-- "Calcio". Mientras sea texto libre, el promedio de Filler 1 mezcla dolomita
-- con caliza y nadie puede separarlos sin leer las cuarenta observaciones de a
-- una.
--
-- LO QUE LO DECIDE ES EL PRODUCTO, NO LA MUESTRA
--
-- `materias_primas` va en el producto, igual que `mallas`: la pantalla de
-- carga ofrece el desplegable sólo si el producto declara alguna, y hoy el
-- único que declara es Filler 1. Hacerlo al revés —una columna libre en la
-- muestra— repetiría exactamente el problema que esto viene a resolver, y
-- clavar "Filler 1" en el código obligaría a una migración el día que Cal
-- también se quiera separar.
--
-- Por eso tampoco es un enum: un valor de enum nuevo viaja solo en su propio
-- archivo (55P04) y se necesitaría una migración por cada material. Es `text`,
-- validado contra lo que el producto declara, en la ruta — la misma decisión y
-- por el mismo motivo que `normalizarMallas()`.
--
-- CHOCOLATA Y MEMBRANERO SON EL MISMO MATERIAL
--
-- Lo dijo el usuario al pedirlo ("chocolata ó membranero") y acá se toma así:
-- las dos muestras que dicen "Membranero" quedan como Chocolata. Si resultara
-- que son dos materiales distintos, lo que hay que hacer es agregar
-- "Membranero" a `materias_primas` de Filler 1 y corregir esas dos muestras
-- desde la pantalla. La observación original NO se borra, justamente para que
-- eso se pueda deshacer leyendo el dato y no la memoria de nadie.
--
-- LAS DOS QUE NO ENTRAN
--
-- "Calera" y "Calcio" no son ninguno de los tres y se dejan en null: enlazar
-- al que se le parece es peor que dejar en null, y acá el síntoma sería un
-- promedio de chocolata con una muestra que no lo es.

alter table public.calidad_ensayos_productos
  add column if not exists materias_primas text[] not null default '{}';

comment on column public.calidad_ensayos_productos.materias_primas is
  'De qué materias primas puede salir este producto. Vacío = no se distingue, y la pantalla de carga no pregunta. Se valida en la ruta, como las mallas.';

alter table public.calidad_ensayos_muestras
  add column if not exists materia_prima text;

comment on column public.calidad_ensayos_muestras.materia_prima is
  'Una de las que declara el producto, o null. Null es "no se dijo", no "ninguna".';

-- Filler 1 es el único que hoy las declara. El orden es el del desplegable.
update public.calidad_ensayos_productos
   set materias_primas = array['Chocolata', 'Caliza', 'Dolomita']
 where nombre = 'Filler 1';

-- Las nueve que ya lo decían en la observación. Coincidencia exacta del texto
-- entero —no "contiene"—, porque una observación que dijera "se cambió a
-- dolomita a las 14" habla de un cambio en el medio del turno y no de la
-- materia de esta muestra.
update public.calidad_ensayos_muestras m
   set materia_prima = case lower(btrim(m.observaciones))
                         when 'chocolata'  then 'Chocolata'
                         when 'membranero' then 'Chocolata'
                         when 'caliza'     then 'Caliza'
                         when 'dolomita'   then 'Dolomita'
                       end
  from public.calidad_ensayos_productos p
 where p.id = m.producto_id
   and p.nombre = 'Filler 1'
   and m.materia_prima is null
   and lower(btrim(m.observaciones)) in ('chocolata', 'membranero', 'caliza', 'dolomita');

-- Tiene que decir UPDATE 9. Si dice otro número, el conteo del 17/12/2026
-- cambió y conviene mirar qué entró antes de seguir.
