-- Fase do Dia — esquema de fantasmas.
-- Cada fantasma é só a lista de quadros em que o toque mudou (segura/solta).
-- O cliente acessa apenas via funções (RPC); a tabela não fica exposta diretamente.

create table if not exists public.ghosts (
  id          bigint generated always as identity primary key,
  day         date     not null,
  version     smallint not null,
  inputs      int[]    not null,
  revives     int[]    not null default '{}',
  death_frame int      not null,
  distance    int      not null,
  skin        text     not null default 'classico',
  country     text,
  created_at  timestamptz not null default now()
);

create index if not exists ghosts_day_dist on public.ghosts (day, version, distance);
create index if not exists ghosts_day_country on public.ghosts (day, version, country, distance);

alter table public.ghosts enable row level security;
-- sem policies: anon/authenticated não leem nem escrevem direto; só pelas funções abaixo.

create or replace function public.game_today() returns date
language sql stable set search_path = public as $$ select (now() at time zone 'America/Sao_Paulo')::date $$;

-- Grava um fantasma (só para o dia de hoje, com limites de sanidade).
create or replace function public.submit_ghost(
  p_day date, p_version int, p_inputs int[], p_revives int[],
  p_death_frame int, p_distance int, p_skin text, p_country text
) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_day <> public.game_today() then raise exception 'dia inválido'; end if;
  if p_death_frame < 1 or p_death_frame > 60 * 60 * 20 then raise exception 'duração inválida'; end if;
  if cardinality(p_inputs) > p_death_frame or cardinality(p_inputs) > 50000 then raise exception 'inputs inválidos'; end if;
  if cardinality(coalesce(p_revives, '{}')) > 1 then raise exception 'revives inválidos'; end if;
  -- velocidade máxima é 8 px/quadro = 0,4 m/quadro
  if p_distance < 0 or p_distance > p_death_frame * 0.4 + 1 then raise exception 'distância inválida'; end if;
  if p_skin !~ '^[a-z]{2,20}$' then raise exception 'skin inválida'; end if;
  insert into public.ghosts (day, version, inputs, revives, death_frame, distance, skin, country)
  values (p_day, p_version, p_inputs, coalesce(p_revives, '{}'), p_death_frame, p_distance, p_skin,
          nullif(upper(left(p_country, 2)), ''));
end $$;

-- Amostra de fantasmas do dia. Estratificada por distância para que os "buracos" difíceis apareçam
-- e para não trazer só quem morreu nos primeiros metros.
create or replace function public.ghost_sample(p_day date, p_version int, p_limit int default 300)
returns table (inputs int[], revives int[], death_frame int, distance int, skin text)
language sql stable security definer set search_path = public as $$
  with recent as (
    select * from public.ghosts
    where day = p_day and version = p_version
    order by id desc
    limit 20000
  ), ranked as (
    select *, ntile(10) over (order by distance) as bucket, random() as r from recent
  ), picked as (
    select *, row_number() over (partition by bucket order by r) as rn from ranked
  )
  select inputs, revives, death_frame, distance, skin
  from picked
  where rn <= greatest(1, least(p_limit, 500) / 10)
  limit least(p_limit, 500)
$$;

-- Posição do jogador no dia (geral e no país).
create or replace function public.day_rank(p_day date, p_version int, p_distance int, p_country text)
returns table (total bigint, below bigint, country_total bigint, country_below bigint)
language sql stable security definer set search_path = public as $$
  select
    count(*),
    count(*) filter (where distance < p_distance),
    count(*) filter (where country = upper(p_country)),
    count(*) filter (where country = upper(p_country) and distance < p_distance)
  from public.ghosts
  where day = p_day and version = p_version
$$;

revoke all on table public.ghosts from anon, authenticated;
revoke all on function public.submit_ghost(date, int, int[], int[], int, int, text, text) from public, anon, authenticated;
revoke all on function public.ghost_sample(date, int, int) from public, anon, authenticated;
revoke all on function public.day_rank(date, int, int, text) from public, anon, authenticated;
grant execute on function public.submit_ghost(date, int, int[], int[], int, int, text, text) to anon, authenticated;
grant execute on function public.ghost_sample(date, int, int) to anon, authenticated;
grant execute on function public.day_rank(date, int, int, text) to anon, authenticated;
