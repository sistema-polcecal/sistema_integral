-- Dos fichas del padrón que una persona miró y declaró empresas distintas.
--
-- POR QUÉ HACE FALTA
--
-- `/compras/proveedores/duplicados` propone grupos por parecido de nombre, y
-- el parecido es una sospecha: «PAGANO» y «PAGANO Y KOPAITICH SRL» comparten
-- el apellido y son dos CUIT distintos —Pagano Biassi Victor y la SRL—, igual
-- que «EXPRESO 7400» contra «LOGISTICA VW SA» o «PAPELERA M Y M» contra
-- «PAPELERA CIUFFO». El 30/11/2026, terminada la limpieza que llevó el padrón
-- de 484 a 331 fichas, de los nueve grupos que quedaban en pantalla **ninguno
-- era un duplicado**: cinco son empresas distintas, uno son dos cuentas de
-- Mercado Libre y tres son celdas que nombraban a varios proveedores.
--
-- Una pantalla que no puede llegar a cero deja de leerse, y entonces el
-- duplicado de verdad que aparezca el mes que viene va a estar abajo de los
-- mismos nueve de siempre. Esto es lo que la deja llegar a cero.
--
-- POR QUÉ UN PAR Y NO UN GRUPO
--
-- Porque el grupo no es estable y el par sí. Los grupos los arma
-- `nombresParecidos()` encadenando desde un ancla, así que agregar una ficha
-- al padrón puede partir un grupo en dos o fundir dos en uno, y una clave
-- construida sobre «el grupo» dejaría de encontrar lo que se descartó. El par
-- (A, B), en cambio, quiere decir siempre lo mismo: estas dos no son la misma
-- empresa.
--
-- Y tiene la consecuencia que se quiere: un grupo se oculta sólo cuando
-- **todos** sus pares están descartados. Si mañana entra una tercera ficha
-- parecida, el grupo vuelve a aparecer —porque nadie juzgó los pares nuevos—
-- en vez de quedar tapado para siempre por una decisión que se tomó sobre
-- otras dos.
--
-- POR QUÉ NO SE AUDITA
--
-- Porque se deshace: borrar la fila devuelve el grupo a la pantalla, y la
-- pantalla tiene el botón. `auditoria` es para lo que no se puede deshacer, y
-- meter acá lo reversible es lo que hace que esa tabla deje de significar algo.
-- Igual queda quién y cuándo, que es lo que se le va a preguntar al registro.
--
-- EL ON DELETE CASCADE ES LA DECISIÓN CORRECTA
--
-- Si una de las dos fichas se fusiona o se borra, el par deja de existir como
-- pregunta: no hay dos fichas que comparar. Dejar la fila huérfana sólo podría
-- hacer daño, porque ese id puede volver a usarse para otra cosa.

create table if not exists public.proveedores_no_son_el_mismo (
  id uuid primary key default gen_random_uuid(),
  proveedor_a uuid not null references public.proveedores(id) on delete cascade,
  proveedor_b uuid not null references public.proveedores(id) on delete cascade,
  -- Opcional: «son dos CUIT distintos», «son dos cuentas de Mercado Libre».
  -- Lo que explica la decisión a quien la lea dentro de seis meses.
  motivo text,
  creado_por uuid references public.usuarios(id),
  creado_el timestamptz not null default now(),

  -- El par es no ordenado: (A,B) y (B,A) son el mismo hecho. Se guarda
  -- siempre con el menor primero para que el índice único alcance; sin esto
  -- harían falta dos índices y el segundo se olvidaría.
  constraint proveedores_no_son_el_mismo_orden check (proveedor_a < proveedor_b),
  constraint proveedores_no_son_el_mismo_par unique (proveedor_a, proveedor_b)
);

comment on table public.proveedores_no_son_el_mismo is
  'Pares de fichas que una persona miró y declaró empresas distintas, para que /compras/proveedores/duplicados pueda llegar a cero. Un grupo se oculta sólo si todos sus pares están acá.';

-- Buscar «qué pares toca esta ficha» pasa por las dos columnas, y el índice
-- único sólo cubre (a, b). Este es el de la otra punta.
create index if not exists proveedores_no_son_el_mismo_b_idx
  on public.proveedores_no_son_el_mismo (proveedor_b);

alter table public.proveedores_no_son_el_mismo enable row level security;

-- Sólo admin_sistema, igual que la pantalla que la usa. Las funciones van
-- envueltas en un select: el USING se evalúa una vez por fila aunque la
-- función sea STABLE, y el subselect lo convierte en un InitPlan que corre
-- una sola vez (ver las migraciones 20261014090512 y 20261014104956).
drop policy if exists proveedores_no_son_el_mismo_leer on public.proveedores_no_son_el_mismo;
create policy proveedores_no_son_el_mismo_leer on public.proveedores_no_son_el_mismo
  for select to authenticated using ((select es_admin_sistema()));

drop policy if exists proveedores_no_son_el_mismo_insertar on public.proveedores_no_son_el_mismo;
create policy proveedores_no_son_el_mismo_insertar on public.proveedores_no_son_el_mismo
  for insert to authenticated with check ((select es_admin_sistema()));

drop policy if exists proveedores_no_son_el_mismo_borrar on public.proveedores_no_son_el_mismo;
create policy proveedores_no_son_el_mismo_borrar on public.proveedores_no_son_el_mismo
  for delete to authenticated using ((select es_admin_sistema()));
