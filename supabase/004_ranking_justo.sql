-- Wisp! — ranking justo.
-- 1) score: distância até a PRIMEIRA batida. Reviver continua valendo para o recorde pessoal,
--    mas o ranking e o percentil usam o score. O servidor calcula o score sozinho a partir de revives[1]
--    (o quadro da primeira batida), refazendo a conta da velocidade, que só depende de x.
-- 2) day_standing: posição da corrida contra a melhor marca de cada OUTRO jogador (não contra corridas).
-- 3) day_curve: as melhores marcas dos outros jogadores (amostradas), para o percentil ao vivo no HUD.
-- day_rank (antigo) fica como está, para as versões do app que ainda o chamam.

-- x depois de f quadros (mesma conta, na mesma ordem, de Runner.step em src/sim.js)
create or replace function public.x_at_frame(p_f int) returns double precision
language plpgsql immutable set search_path = public as $$
declare x double precision := 200; i int := 0;
begin
  while i < least(greatest(p_f, 0), 60 * 60 * 20) loop
    x := x + (4 + least(4::double precision, (x - 200) / 9000));
    i := i + 1;
  end loop;
  return x;
end $$;

create or replace function public.first_crash_meters(p_revives int[], p_distance int) returns int
language sql immutable set search_path = public as $$
  select case
    when cardinality(coalesce(p_revives, '{}')) = 0 then p_distance
    else least(p_distance, greatest(0, floor((public.x_at_frame(p_revives[1]) - 200) / 20)::int))
  end
$$;

alter table public.ghosts add column if not exists score int;
update public.ghosts set score = public.first_crash_meters(revives, distance) where score is null;
create index if not exists ghosts_day_player_score on public.ghosts (day, version, player_id, score desc);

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
  if cardinality(coalesce(p_revives, '{}')) = 1 and (p_revives[1] < 1 or p_revives[1] >= p_death_frame) then
    raise exception 'revives inválidos';
  end if;
  if p_distance < 0 or p_distance > p_death_frame * 0.4 + 1 then raise exception 'distância inválida'; end if;
  if p_skin !~ '^[a-z]{2,20}$' then raise exception 'skin inválida'; end if;
  insert into public.ghosts (day, version, inputs, revives, death_frame, distance, score, skin, country, player_id)
  values (p_day, p_version, p_inputs, coalesce(p_revives, '{}'), p_death_frame, p_distance,
          public.first_crash_meters(p_revives, p_distance), p_skin,
          nullif(upper(left(p_country, 2)), ''), p_player);
end $$;

-- Ranking do dia: melhor score (até a primeira batida) de cada jogador com apelido.
-- A coluna devolvida continua se chamando "distance" para não quebrar o app.
create or replace function public.day_top(
  p_day date, p_version int, p_player uuid default null, p_country text default null, p_limit int default 50
) returns table (pos bigint, nick text, distance int, skin text, country text, me boolean)
language sql stable security definer set search_path = public as $$
  with best as (
    select distinct on (g.player_id) g.player_id, coalesce(g.score, g.distance) as distance, g.skin, g.country
    from public.ghosts g
    where g.day = p_day and g.version = p_version and g.player_id is not null
      and (p_country is null or g.country = upper(p_country))
    order by g.player_id, coalesce(g.score, g.distance) desc, g.id
  ), ranked as (
    select rank() over (order by b.distance desc) as pos, p.nick, b.distance, b.skin, b.country,
           coalesce(b.player_id = p_player, false) as me
    from best b join public.players p on p.id = b.player_id
  )
  select r.pos, r.nick, r.distance, r.skin, r.country, r.me from ranked r
  where r.pos <= least(greatest(p_limit, 1), 100) or r.me
  order by r.pos
$$;

-- Melhor marca de cada outro jogador do dia (corridas sem player_id contam como um jogador cada).
create or replace function public.day_others(p_day date, p_version int, p_player uuid)
returns table (score int, country text)
language sql stable security definer set search_path = public as $$
  select distinct on (coalesce(g.player_id::text, 'g' || g.id)) coalesce(g.score, g.distance), g.country
  from public.ghosts g
  where g.day = p_day and g.version = p_version and g.player_id is distinct from p_player
  order by coalesce(g.player_id::text, 'g' || g.id), coalesce(g.score, g.distance) desc, g.id
$$;
revoke all on function public.day_others(date, int, uuid) from public, anon, authenticated;

-- Onde esta corrida (p_score) fica contra os outros jogadores do dia.
create or replace function public.day_standing(
  p_day date, p_version int, p_player uuid, p_score int, p_country text default null
) returns table (others bigint, below bigint, ahead bigint, country_others bigint, country_below bigint)
language sql stable security definer set search_path = public as $$
  select
    count(*),
    count(*) filter (where o.score < p_score),
    count(*) filter (where o.score > p_score),
    count(*) filter (where o.country = upper(p_country)),
    count(*) filter (where o.country = upper(p_country) and o.score < p_score)
  from public.day_others(p_day, p_version, p_player) o
$$;

-- Curva do dia para o HUD: todas as marcas dos outros (ordenadas) ou uma amostra de ~400 delas.
create or replace function public.day_curve(p_day date, p_version int, p_player uuid default null)
returns table (others bigint, scores int[])
language sql stable security definer set search_path = public as $$
  with s as (
    select o.score, row_number() over (order by o.score) as rn, count(*) over () as n
    from public.day_others(p_day, p_version, p_player) o
  )
  select coalesce(max(n), 0),
         coalesce(array_agg(score order by score) filter (where n <= 400 or rn % greatest(1, n / 400) = 0), '{}')
  from s
$$;

revoke all on function public.x_at_frame(int) from public, anon, authenticated;
revoke all on function public.first_crash_meters(int[], int) from public, anon, authenticated;
revoke all on function public.submit_ghost(date, int, int[], int[], int, int, text, text, uuid) from public, anon, authenticated;
revoke all on function public.day_top(date, int, uuid, text, int) from public, anon, authenticated;
revoke all on function public.day_standing(date, int, uuid, int, text) from public, anon, authenticated;
revoke all on function public.day_curve(date, int, uuid) from public, anon, authenticated;
grant execute on function public.submit_ghost(date, int, int[], int[], int, int, text, text, uuid) to anon, authenticated;
grant execute on function public.day_top(date, int, uuid, text, int) to anon, authenticated;
grant execute on function public.day_standing(date, int, uuid, int, text) to anon, authenticated;
grant execute on function public.day_curve(date, int, uuid) to anon, authenticated;
