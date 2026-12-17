-- Compras: de dónde salió el enlace de comparativa, y qué se aprendió al corregirlo.
--
-- Un pedido que entra a comparativa queda sin libro a menos que alguien pegue
-- un link en la celda de la planilla: 739 de 2.511 no tienen ninguno. A partir
-- de acá el sistema lo elige solo, por parecido con los pedidos que ya tienen
-- el suyo. El diseño completo, con los números, está en
-- docs/superpowers/specs/2026-12-17-compras-comparativa-sugerida-design.md
--
-- Medido el 17/12/2026 con un backtest temporal —predecir cada pedido usando
-- sólo los de número anterior— sobre 1.703 casos: acierta el 71,6% a la
-- primera. O sea que **cerca de 1 de cada 3,5 enlaces va a estar mal**, y eso
-- es una decisión tomada con el número a la vista: un pedido sin enlace no
-- tiene dónde buscar su respaldo, y uno mal enlazado se corrige.
--
-- La precisión no pasa del 95% con ningún corte, ni exigiendo descripción
-- idéntica. No es del algoritmo: el mismo artículo está archivado en dos
-- libros distintos según quién lo cargó —BOLSONES y BOLSAS 25KG, LÁMPARA LED
-- y LUMINARIA, que se equivocan la una por la otra en los dos sentidos—. Una
-- inconsistencia que está en los datos no la arregla ninguna regla, así que el
-- camino es corregir y aprender.
--
-- Estas dos cosas son lo que vuelve sostenible esa tasa de error:

-- 1. `comparativa_origen` dice quién puso cada enlace.
--
-- Hace falta por tres motivos, y el primero es el que no se ve:
--
--   a. **El sistema no puede aprender de sus propias suposiciones.** Si un
--      enlace sugerido entrara a la historia como un dato más, el predictor se
--      entrenaría con su propia salida y cada error sería evidencia del
--      próximo. Medido: "Bolsas de cal Güemes" aparece en 6 pedidos repartidos
--      en 2 libros; con tres suposiciones a BOLSONES, una corrección a BOLSAS
--      25KG queda en minoría para siempre. El predictor lee sólo lo que NO es
--      'sugerida'.
--   b. Un enlace que parece humano y no lo es, es peor que no tenerlo: nadie
--      lo revisa.
--   c. Mientras diga 'sugerida', las cuatro rutas que escriben en el libro de
--      Google se niegan. Con 1 de cada 3,5 mal, escribir sin confirmar sería
--      meterle filas —y una columna— al libro de otro artículo.
--
-- El relleno de lo que ya existe va todo a 'planilla'. Eso **mezcla** los
-- enlaces que vinieron de la celda con los que eligió una persona en la app, y
-- da igual para lo único que esta columna decide: ninguno de ellos es una
-- suposición, así que todos son material de aprendizaje legítimo y todos
-- pueden escribir en su libro. Queda dicho acá para que nadie lea después esta
-- columna como si distinguiera esas dos cosas en los pedidos viejos.

alter table public.compras_requerimientos
  add column if not exists comparativa_origen text
    check (comparativa_origen in ('planilla', 'persona', 'sugerida'));

comment on column public.compras_requerimientos.comparativa_origen is
  'Quién puso comparativa_drive_id: planilla (la celda), persona, o sugerida '
  '(el predictor). El predictor aprende sólo de lo que no es sugerida, y una '
  'sugerida no puede escribir en el libro de Google hasta que alguien la '
  'confirme. Sigue siempre al drive_id: quien escriba uno, escribe el otro.';

update public.compras_requerimientos
   set comparativa_origen = 'planilla'
 where comparativa_drive_id is not null
   and comparativa_origen is null;

-- 2. Las correcciones, que es lo que el sistema aprende.
--
-- Una corrección le gana a toda la historia, y por eso alcanza con una para
-- arreglar esa familia de pedidos **al siguiente**. Sin esto, contra los 6
-- pedidos de "Bolsas de cal Güemes" una corrección no gana la votación y el
-- pedido siguiente vuelve a salir mal.
--
-- `descripcion` es una **copia** del texto del pedido en el momento de
-- corregir, y no un join: la descripción la puede reescribir la
-- sincronización desde la planilla, y la lección fue sobre el texto que había
-- cuando alguien la enseñó. Leerla por join haría que una corrección cambiara
-- de significado sola.
--
-- Se graba sólo cuando el cambio **reemplaza** algo. Que una persona elija
-- planilla donde no había ninguna no es una corrección: es una decisión
-- original, y ya entra al aprendizaje como origen = 'persona'. Una corrección
-- es alguien diciendo "eso que había, no".

create table if not exists public.compras_comparativa_correcciones (
  id uuid primary key default gen_random_uuid(),
  requerimiento_id uuid not null
    references public.compras_requerimientos(id) on delete cascade,
  descripcion text not null,
  drive_id_anterior text,
  drive_id_nuevo text not null,
  corregido_por uuid references public.usuarios(id),
  created_at timestamptz not null default now()
);

comment on table public.compras_comparativa_correcciones is
  'Qué aprendió el sistema cuando alguien cambió a mano el libro de '
  'comparativa de un pedido. Le gana a toda la historia; entre dos que se '
  'contradicen gana la más reciente, que es lo único que evita que dos '
  'personas lo dejen oscilando.';

-- El predictor las lee en orden de fecha y se queda con la más nueva.
create index if not exists compras_comparativa_correcciones_fecha_idx
  on public.compras_comparativa_correcciones (created_at desc);

alter table public.compras_comparativa_correcciones enable row level security;

-- La función va envuelta en un select: pelada, Postgres la evalúa una vez por
-- fila aunque sea STABLE. Es la regla de las 249 policies del 14/10/2026.
--
-- Sin policy de insert, update ni delete: las escribe el cliente admin desde la
-- ruta, que es la que ya comprobó el permiso.
create policy "compras_correcciones_select"
  on public.compras_comparativa_correcciones
  for select to authenticated
  using ((select public.tiene_acceso_compras()));
