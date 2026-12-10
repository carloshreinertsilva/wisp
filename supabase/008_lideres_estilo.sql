-- 008: fantasmas dos líderes da temporada e o "estilo" do jogador no ranking.
-- * Estilo (comprado na loja do app com moedas): cor do nome, emblema ao lado do nome e o rastro,
--   que passa a aparecer no fantasma dos líderes. A coroa e as medalhas não se compram: vêm da
--   posição na temporada (1º 👑, 2º 🥈, 3º 🥉), calculada aqui.
-- * leader_ghosts: a melhor corrida de hoje de cada um dos 10 primeiros da temporada, com apelido.
-- * Rankings com estilo: day_top_style (novo, o day_top antigo fica igual para as versões antigas)
--   e week_top / season_top / record_top recriados com as colunas de estilo.

alter table public.players add column if not exists trail text;
alter table public.players add column if not exists name_color text;
alter table public.players add column if not exists badge text;

-- grava o estilo do jogador (só quem já tem apelido)
create or replace function public.set_style(p_player uuid, p_trail text, p_color text, p_badge text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_trail is not null and p_trail !~ '^[a-z]{2,20}$' then raise exception 'rastro inválido'; end if;
  if p_color is not null and p_color !~ '^[a-z]{2,20}$' then raise exception 'cor inválida'; end if;
  if p_badge is not null and p_badge !~ '^[a-z]{2,20}$' then raise exception 'emblema inválido'; end if;
  update public.players set trail = p_trail, name_color = p_color, badge = p_badge, updated_at = now()
  where id = p_player;
end $$;

-- posição atual na temporada (mês de p_day) dos 10 primeiros
create or replace function public.season_leaders(p_day date)
returns table (player_id uuid, pos bigint)
language sql stable security definer set search_path = public as $$
  select r.player_id, r.pos from (
    select s.player_id, rank() over (order by s.pts desc) as pos
    from public.season_table(p_day, p_day) s join public.players p on p.id = s.player_id
  ) r where r.pos <= 10
$$;

-- melhor corrida de hoje de cada líder da temporada
create or replace function public.leader_ghosts(p_day date, p_version int)
returns table (inputs int[], revives int[], death_frame int, distance int, skin text,
               nick text, season_pos bigint, trail text, name_color text, badge text)
language sql stable security definer set search_path = public as $$
  with top as (select * from public.season_leaders(p_day)),
  best as (
    select distinct on (g.player_id) g.*
    from public.ghosts g join top on top.player_id = g.player_id
    where g.day = p_day and g.version = p_version
    order by g.player_id, coalesce(g.score, g.distance) desc, g.id
  )
  select b.inputs, b.revives, b.death_frame, b.distance, b.skin,
         p.nick, top.pos, p.trail, p.name_color, p.badge
  from best b join top on top.player_id = b.player_id join public.players p on p.id = b.player_id
  order by top.pos
$$;

-- ranking do dia com estilo (mesma regra do day_top)
create or replace function public.day_top_style(
  p_day date, p_version int, p_player uuid default null, p_country text default null, p_limit int default 50
) returns table (pos bigint, nick text, distance int, skin text, country text, me boolean,
                 name_color text, badge text, season_pos bigint)
language sql stable security definer set search_path = public as $$
  with best as (
    select distinct on (g.player_id) g.player_id, coalesce(g.score, g.distance) as distance, g.skin, g.country
    from public.ghosts g
    where g.day = p_day and g.version = p_version and g.player_id is not null
      and (p_country is null or g.country = upper(p_country))
    order by g.player_id, coalesce(g.score, g.distance) desc, g.id
  ), ldr as (select * from public.season_leaders(p_day)),
  ranked as (
    select rank() over (order by b.distance desc) as pos, p.nick, b.distance, b.skin, b.country,
           coalesce(b.player_id = p_player, false) as me, p.name_color, p.badge, l.pos as season_pos
    from best b join public.players p on p.id = b.player_id left join ldr l on l.player_id = b.player_id
  )
  select * from ranked r
  where r.pos <= least(greatest(p_limit, 1), 100) or r.me
  order by r.pos
$$;

drop function if exists public.week_top(date, uuid, int);
create function public.week_top(p_day date, p_player uuid default null, p_limit int default 50)
returns table (pos bigint, nick text, pts bigint, days bigint, skin text, me boolean,
               name_color text, badge text, season_pos bigint)
language sql stable security definer set search_path = public as $$
  with s as (
    select d.player_id, sum(d.pts) as pts, count(*) as days
    from public.day_points(date_trunc('week', p_day::timestamp)::date, p_day) d
    group by d.player_id
  ), ldr as (select * from public.season_leaders(p_day)),
  r as (
    select rank() over (order by s.pts desc) as pos, p.nick, s.pts, s.days, s.player_id,
           coalesce(s.player_id = p_player, false) as me, p.name_color, p.badge, l.pos as season_pos
    from s join public.players p on p.id = s.player_id left join ldr l on l.player_id = s.player_id
  )
  select r.pos, r.nick, r.pts, r.days, public.last_skin(r.player_id), r.me, r.name_color, r.badge, r.season_pos
  from r where r.pos <= least(greatest(p_limit, 1), 100) or r.me
  order by r.pos
$$;

drop function if exists public.season_top(date, uuid, int);
create function public.season_top(p_day date, p_player uuid default null, p_limit int default 50)
returns table (pos bigint, nick text, pts bigint, days bigint, skin text, me boolean,
               name_color text, badge text, season_pos bigint)
language sql stable security definer set search_path = public as $$
  with r as (
    select rank() over (order by s.pts desc) as pos, p.nick, s.pts, s.days, s.player_id,
           coalesce(s.player_id = p_player, false) as me, p.name_color, p.badge
    from public.season_table(p_day, p_day) s join public.players p on p.id = s.player_id
  )
  select r.pos, r.nick, r.pts, r.days, public.last_skin(r.player_id), r.me, r.name_color, r.badge,
         case when r.pos <= 10 then r.pos end
  from r where r.pos <= least(greatest(p_limit, 1), 100) or r.me
  order by r.pos
$$;

drop function if exists public.record_top(uuid, int);
create function public.record_top(p_player uuid default null, p_limit int default 50)
returns table (pos bigint, nick text, score int, day date, skin text, me boolean,
               name_color text, badge text, season_pos bigint)
language sql stable security definer set search_path = public as $$
  with best as (
    select distinct on (g.player_id) g.player_id, coalesce(g.score, g.distance) as s, g.day, g.skin
    from public.ghosts g join public.players p on p.id = g.player_id
    order by g.player_id, coalesce(g.score, g.distance) desc, g.id
  ), ldr as (select * from public.season_leaders(public.game_today())),
  r as (
    select rank() over (order by b.s desc) as pos, p.nick, b.s, b.day, b.skin,
           coalesce(b.player_id = p_player, false) as me, p.name_color, p.badge, l.pos as season_pos
    from best b join public.players p on p.id = b.player_id left join ldr l on l.player_id = b.player_id
  )
  select r.pos, r.nick, r.s, r.day, r.skin, r.me, r.name_color, r.badge, r.season_pos from r
  where r.pos <= least(greatest(p_limit, 1), 100) or r.me
  order by r.pos
$$;

revoke all on function public.set_style(uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.season_leaders(date) from public, anon, authenticated;
revoke all on function public.leader_ghosts(date, int) from public, anon, authenticated;
revoke all on function public.day_top_style(date, int, uuid, text, int) from public, anon, authenticated;
revoke all on function public.week_top(date, uuid, int) from public, anon, authenticated;
revoke all on function public.season_top(date, uuid, int) from public, anon, authenticated;
revoke all on function public.record_top(uuid, int) from public, anon, authenticated;
grant execute on function public.set_style(uuid, text, text, text) to anon, authenticated;
grant execute on function public.leader_ghosts(date, int) to anon, authenticated;
grant execute on function public.day_top_style(date, int, uuid, text, int) to anon, authenticated;
grant execute on function public.week_top(date, uuid, int) to anon, authenticated;
grant execute on function public.season_top(date, uuid, int) to anon, authenticated;
grant execute on function public.record_top(uuid, int) to anon, authenticated;
