-- Fase do Dia — apelidos e ranking do dia.
-- Cada aparelho gera um player_id aleatório (uuid) e o envia junto com o fantasma.
-- O apelido fica numa tabela à parte, então trocar o apelido vale na hora para o ranking.
-- player_id nunca é devolvido pelas funções de leitura.

create table if not exists public.players (
  id         uuid primary key,
  nick       text not null,
  updated_at timestamptz not null default now()
);
alter table public.players enable row level security;
revoke all on table public.players from anon, authenticated;

alter table public.ghosts add column if not exists player_id uuid;
create index if not exists ghosts_day_player on public.ghosts (day, version, player_id, distance desc);

drop function if exists public.submit_ghost(date, int, int[], int[], int, int, text, text);

create or replace function public.submit_ghost(
  p_day date, p_version int, p_inputs int[], p_revives int[],
  p_death_frame int, p_distance int, p_skin text, p_country text, p_player uuid default null
) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_day <> public.game_today() then raise exception 'dia inválido'; end if;
  if p_death_frame < 1 or p_death_frame > 60 * 60 * 20 then raise exception 'duração inválida'; end if;
  if cardinality(p_inputs) > p_death_frame or cardinality(p_inputs) > 50000 then raise exception 'inputs inválidos'; end if;
  if cardinality(coalesce(p_revives, '{}')) > 1 then raise exception 'revives inválidos'; end if;
  if p_distance < 0 or p_distance > p_death_frame * 0.4 + 1 then raise exception 'distância inválida'; end if;
  if p_skin !~ '^[a-z]{2,20}$' then raise exception 'skin inválida'; end if;
  insert into public.ghosts (day, version, inputs, revives, death_frame, distance, skin, country, player_id)
  values (p_day, p_version, p_inputs, coalesce(p_revives, '{}'), p_death_frame, p_distance, p_skin,
          nullif(upper(left(p_country, 2)), ''), p_player);
end $$;

create or replace function public.set_nick(p_player uuid, p_nick text) returns text
language plpgsql security definer set search_path = public as $$
declare n text := btrim(regexp_replace(coalesce(p_nick, ''), '\s+', ' ', 'g'));
begin
  if p_player is null then raise exception 'jogador inválido'; end if;
  if n !~ '^[A-Za-z0-9À-ÿ_. -]{3,16}$' then raise exception 'apelido inválido'; end if;
  insert into public.players (id, nick) values (p_player, n)
  on conflict (id) do update set nick = excluded.nick, updated_at = now();
  return n;
end $$;

-- Melhor marca de cada jogador com apelido, no dia. Devolve o top N e sempre a linha de quem pediu.
create or replace function public.day_top(
  p_day date, p_version int, p_player uuid default null, p_country text default null, p_limit int default 50
) returns table (pos bigint, nick text, distance int, skin text, country text, me boolean)
language sql stable security definer set search_path = public as $$
  with best as (
    select distinct on (g.player_id) g.player_id, g.distance, g.skin, g.country
    from public.ghosts g
    where g.day = p_day and g.version = p_version and g.player_id is not null
      and (p_country is null or g.country = upper(p_country))
    order by g.player_id, g.distance desc, g.id
  ), ranked as (
    select rank() over (order by b.distance desc) as pos, p.nick, b.distance, b.skin, b.country,
           coalesce(b.player_id = p_player, false) as me
    from best b join public.players p on p.id = b.player_id
  )
  select r.pos, r.nick, r.distance, r.skin, r.country, r.me from ranked r
  where r.pos <= least(greatest(p_limit, 1), 100) or r.me
  order by r.pos
$$;

revoke all on function public.submit_ghost(date, int, int[], int[], int, int, text, text, uuid) from public, anon, authenticated;
revoke all on function public.set_nick(uuid, text) from public, anon, authenticated;
revoke all on function public.day_top(date, int, uuid, text, int) from public, anon, authenticated;
grant execute on function public.submit_ghost(date, int, int[], int[], int, int, text, text, uuid) to anon, authenticated;
grant execute on function public.set_nick(uuid, text) to anon, authenticated;
grant execute on function public.day_top(date, int, uuid, text, int) to anon, authenticated;
