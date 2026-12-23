-- El informe mensual de Compras: el que hoy arma una persona con la planilla
-- `ANÁLISIS MENSUAL GESTIÓN DE COMPRAS` y después acomoda en un documento.
--
-- Las cuentas ya viven en `lib/compras/informeMensual.ts` y son puras: esta
-- tabla NO guarda lo que se puede calcular. Guarda las dos cosas que no se
-- calculan.
--
-- 1. LO QUE ESCRIBE UNA PERSONA
--
-- El sistema redacta sólo lo que sale de los números. Las recomendaciones, los
-- proveedores nuevos del mes y las observaciones por área son un juicio, y
-- generarlos sería inventarlos. Van tres columnas de texto, vacías por
-- omisión.
--
-- Con ellas van las tres tablas que el sistema todavía no puede calcular, y
-- que por eso se cargan a mano hasta que tengan fuente: el $/ton de carbonilla
-- por proveedor (las entradas de `calidad_movimientos` tienen `proveedor_id`
-- en null y no hay columna de precio), el $/u ponderado de envases (tampoco
-- hay precio) y el conteo de facturas (`facturas_proveedor` tiene cuatro filas
-- en toda la tabla y `facturacion_correo` dio 130 en noviembre contra las 332
-- del informe). Van como `jsonb` y no como columnas porque son tablas de forma
-- distinta cada una, y porque el día que tengan fuente se van a borrar enteras
-- en vez de migrarse.
--
-- 2. EL CÁLCULO CONGELADO
--
-- Un informe de calidad con número de revisión no puede decir cosas distintas
-- según el día en que se abra, y éste las diría: medido el 18/12/2026,
-- noviembre da $69.439.868 mientras el PDF publicado dice $62.184.593, porque
-- seis pedidos más se cerraron después de emitirlo. No es un error de nadie —
-- es que el mes sigue vivo.
--
-- Entonces: mientras el mes está abierto, la pantalla calcula en vivo y avisa
-- que es provisorio; `calculo` queda en null. Al emitirlo se guarda el
-- resultado completo y a partir de ahí eso es lo que se ve y lo que sale en el
-- PDF.
--
-- POR QUÉ UNA FILA POR REVISIÓN Y NO UNA POR MES
--
-- `Rev. 00` hoy se escribe a mano en el encabezado del documento. Si la fila
-- se pisara al re-emitir, la revisión 1 no podría decir en qué se diferencia
-- de la 0, que es justamente para lo que existe un número de revisión. La
-- **revisión 0 es el borrador vivo** —única por mes, con `calculo` en null— y
-- cada emisión agrega una fila nueva con el número siguiente. La vigente es la
-- de revisión más alta.

create table if not exists public.compras_informes_mensuales (
  id            uuid primary key default gen_random_uuid(),

  -- El primer día del mes. Va `date` y no texto para que ordene y se pueda
  -- comparar con `fecha` de los RI sin convertir nada.
  mes           date not null,
  constraint compras_informe_mes_es_dia_uno check (extract(day from mes) = 1),

  -- 0 es el borrador; 1 en adelante son las emisiones.
  revision      integer not null default 0,
  constraint compras_informe_revision_no_negativa check (revision >= 0),

  -- El cálculo entero tal como se emitió. Null mientras es borrador, y es la
  -- diferencia entre los dos estados: no hay columna `estado` porque sería un
  -- segundo lugar donde decir lo mismo, y dos lugares se separan.
  calculo       jsonb,
  constraint compras_informe_emitido_tiene_calculo
    check ((revision = 0) = (calculo is null)),

  -- Lo que escribe una persona.
  recomendaciones       text,
  nuevos_proveedores    text,
  observaciones_por_area jsonb not null default '{}'::jsonb,

  -- Las tres tablas sin fuente todavía.
  carbonilla_por_proveedor jsonb not null default '[]'::jsonb,
  envases_precios          jsonb not null default '[]'::jsonb,
  facturas                 jsonb not null default '{}'::jsonb,

  emitido_el    timestamptz,
  emitido_por   uuid references public.usuarios(id) on delete set null,
  constraint compras_informe_emitido_tiene_fecha
    check ((revision = 0) = (emitido_el is null)),

  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),

  unique (mes, revision)
);

comment on table public.compras_informes_mensuales is
  'El informe mensual de Compras. La revisión 0 es el borrador vivo y no lleva '
  '`calculo`; cada emisión agrega una fila con el número siguiente y el cálculo '
  'congelado adentro. Las cuentas se calculan en `lib/compras/informeMensual.ts`: '
  'acá sólo está lo que una persona escribe y lo que se congeló al emitir.';

comment on column public.compras_informes_mensuales.calculo is
  'El informe entero tal como se emitió. Null en la revisión 0, y eso ES la '
  'marca de borrador: una columna `estado` al lado sería un segundo lugar donde '
  'decir lo mismo.';

comment on column public.compras_informes_mensuales.facturas is
  'Las facturas cargadas y recibidas del mes, a mano. `facturas_proveedor` tiene '
  'cuatro filas en toda la tabla y `facturacion_correo` dio 130 en noviembre de '
  '2026 contra las 332 del informe, así que hoy no hay de dónde sacarlas.';

create index if not exists compras_informes_mes_idx
  on public.compras_informes_mensuales (mes desc, revision desc);

-- `updated_at`, con la función que ya usa el resto del módulo.
create trigger compras_informes_updated_at
  before update on public.compras_informes_mensuales
  for each row execute function public.set_updated_at();

-- ── RLS ──────────────────────────────────────────────────────
--
-- Las dos policies llaman a su función **envuelta en un subselect**, que es la
-- regla de las migraciones 20261014090512 y 20261014104956: sin el subselect,
-- Postgres evalúa el `USING` una vez por fila aunque la función sea STABLE, y
-- esa tabla empieza a costar proporcional a sus filas sin que nada avise.

alter table public.compras_informes_mensuales enable row level security;

-- Lo ve cualquiera que tenga acceso a Compras: es el informe del área.
create policy compras_informes_select on public.compras_informes_mensuales
  for select to authenticated
  using ((select public.tiene_acceso_compras()));

-- Lo escribe quien puede editar en Compras. Emitir no es irreversible —una
-- revisión nueva no borra la anterior— así que no necesita auditoría: el
-- historial de revisiones ES el registro, y lo lleva la propia tabla.
create policy compras_informes_write on public.compras_informes_mensuales
  for all to authenticated
  using ((select public.puede_editar_compras()))
  with check ((select public.puede_editar_compras()));
