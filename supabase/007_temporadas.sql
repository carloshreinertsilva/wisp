-- 007: temporadas. Os pontos descem em cascata: dia -> semana -> temporada (mês do calendário).
--
-- Pontos do dia (cada jogador com apelido, pela melhor corrida do dia):
--   10 por jogar + até 90 pela posição (proporcional: o último leva 0, o primeiro 90)
--   + pódio do dia: 1º +50, 2º +30, 3º +15.            (máximo: 150 por dia)
-- Semana (segunda a domingo): soma dos pontos dos dias.
-- Temporada (mês): soma dos pontos dos dias do mês + bônus do pódio de cada semana já encerrada
--   cujo domingo cai no mês: 1º +300, 2º +200, 3º +100.
-- Recordes: a melhor corrida de cada jogador em todos os tempos.
-- Prêmios: quem termina uma temporada no pódio ganha skins exclusivas (o app libera ao abrir).
--
-- Nada do que já existe muda: day_top, day_standing, day_curve e submit_ghost continuam iguais.

-- pontos de cada jogador em cada dia do intervalo
create or replace function public.day_points(p_from date, p_to date)
returns table (day date, player_id uuid, score int, pos bigint, n bigint, pts int)
language sql stable security definer set search_path = public as $$
  with best as (
    -- melhor corrida do jogador em cada dia e versão da caverna (versões diferentes não se comparam)
    select distinct on (g.day, g.version, g.player_id)
           g.day, g.version, g.player_id, coalesce(g.score, g.distance) as s
    from public.ghosts g
    join public.players p on p.id = g.player_id
    where g.day between p_from and p_to
    order by g.day, g.version, g.player_id, coalesce(g.score, g.distance) desc, g.id
  ), r as (
    select b.*, rank() over (partition by b.day, b.version order by b.s desc) as pos,
           count(*) over (partition by b.day, b.version) as n
    from best b
  ), p as (
    select r.day, r.player_id, r.s, r.pos, r.n,
           (10 + floor(90.0 * (r.n - r.pos) / greatest(r.n - 1, 1))
               + case r.pos when 1 then 50 when 2 then 30 when 3 then 15 else 0 end)::int as pts
    from r
  )
  -- se jogou em duas versões no mesmo dia (dia da troca), vale a melhor
  select distinct on (p.day, p.player_id) p.day, p.player_id, p.s, p.pos, p.n, p.pts
  from p order by p.day, p.player_id, p.pts desc
$$;

-- tabela da temporada (mês de p_month) contando até p_upto
create or replace function public.season_table(p_month date, p_upto date)
returns table (player_id uuid, pts bigint, days bigint, week_bonus bigint)
language sql stable security definer set search_path = public as $$
  with lim as (
    select date_trunc('month', p_month::timestamp)::date as m0,
           least(p_upto, (date_trunc('month', p_month::timestamp) + interval '1 month - 1 day')::date) as m1
  ), dp as (
    -- desde a segunda da semana que contém o dia 1 (a semana que termina no mês conta inteira)
    select d.* from lim, public.day_points(date_trunc('week', lim.m0::timestamp)::date, lim.m1) d
  ), wk as (
    select date_trunc('week', dp.day::timestamp)::date as ws, dp.player_id, sum(dp.pts) as wp
    from dp group by 1, 2
  ), wr as (
    select wk.*, rank() over (partition by wk.ws order by wk.wp desc) as wpos from wk
  ), bonus as (
    select wr.player_id, sum(case wr.wpos when 1 then 300 when 2 then 200 when 3 then 100 else 0 end) as b
    from wr, lim
    where wr.ws + 6 between lim.m0 and lim.m1
      and wr.ws + 6 < public.game_today()          -- só semanas já encerradas
    group by wr.player_id
  ), days as (
    select dp.player_id, sum(dp.pts) as s, count(*) as nd
    from dp, lim where dp.day >= lim.m0 group by dp.player_id
  )
  select coalesce(d.player_id, b.player_id),
         coalesce(d.s, 0) + coalesce(b.b, 0),
         coalesce(d.nd, 0),
         coalesce(b.b, 0)
  from days d full join bonus b on b.player_id = d.player_id
$$;

-- skin mais recente de cada jogador (para a bolinha colorida nas listas)
create or replace function public.last_skin(p_player uuid) returns text
language sql stable security definer set search_path = public as $$
  select g.skin from public.ghosts g where g.player_id = p_player order by g.id desc limit 1
$$;

-- Ranking da semana de p_day (segunda até p_day)
create or replace function public.week_top(p_day date, p_player uuid default null, p_limit int default 50)
returns table (pos bigint, nick text, pts bigint, days bigint, skin text, me boolean)
language sql stable security definer set search_path = public as $$
  with s as (
    select d.player_id, sum(d.pts) as pts, count(*) as days
    from public.day_points(date_trunc('week', p_day::timestamp)::date, p_day) d
    group by d.player_id
  ), r as (
    select rank() over (order by s.pts desc) as pos, p.nick, s.pts, s.days, s.player_id,
           coalesce(s.player_id = p_player, false) as me
    from s join public.players p on p.id = s.player_id
  )
  select r.pos, r.nick, r.pts, r.days, public.last_skin(r.player_id), r.me from r
  where r.pos <= least(greatest(p_limit, 1), 100) or r.me
  order by r.pos
$$;

-- Ranking da temporada (mês de p_day, até p_day)
create or replace function public.season_top(p_day date, p_player uuid default null, p_limit int default 50)
returns table (pos bigint, nick text, pts bigint, days bigint, skin text, me boolean)
language sql stable security definer set search_path = public as $$
  with r as (
    select rank() over (order by s.pts desc) as pos, p.nick, s.pts, s.days, s.player_id,
           coalesce(s.player_id = p_player, false) as me
    from public.season_table(p_day, p_day) s join public.players p on p.id = s.player_id
  )
  select r.pos, r.nick, r.pts, r.days, public.last_skin(r.player_id), r.me from r
  where r.pos <= least(greatest(p_limit, 1), 100) or r.me
  order by r.pos
$$;

-- Recordes de todos os tempos: a melhor corrida de cada jogador (score = metros + XP)
create or replace function public.record_top(p_player uuid default null, p_limit int default 50)
returns table (pos bigint, nick text, score int, day date, skin text, me boolean)
language sql stable security definer set search_path = public as $$
  with best as (
    select distinct on (g.player_id) g.player_id, coalesce(g.score, g.distance) as s, g.day, g.skin
    from public.ghosts g join public.players p on p.id = g.player_id
    order by g.player_id, coalesce(g.score, g.distance) desc, g.id
  ), r as (
    select rank() over (order by b.s desc) as pos, p.nick, b.s, b.day, b.skin,
           coalesce(b.player_id = p_player, false) as me
    from best b join public.players p on p.id = b.player_id
  )
  select r.pos, r.nick, r.s, r.day, r.skin, r.me from r
  where r.pos <= least(greatest(p_limit, 1), 100) or r.me
  order by r.pos
$$;

-- Temporadas encerradas em que o jogador ficou no pódio (para liberar os prêmios)
create or replace function public.season_podium(p_player uuid)
returns table (season date, pos bigint)
language sql stable security definer set search_path = public as $$
  with months as (
    select generate_series(
      date_trunc('month', (select min(g.day) from public.ghosts g where g.player_id = p_player)::timestamp),
      date_trunc('month', public.game_today()::timestamp) - interval '1 month',
      interval '1 month')::date as m
  ), r as (
    select months.m, s.player_id, rank() over (partition by months.m order by s.pts desc) as pos
    from months
    cross join lateral public.season_table(months.m, (months.m + interval '1 month - 1 day')::date) s
    join public.players p on p.id = s.player_id
  )
  select r.m, r.pos from r where r.player_id = p_player and r.pos <= 3 order by r.m
$$;

create index if not exists ghosts_player_score on public.ghosts (player_id, score desc);

revoke all on function public.day_points(date, date) from public, anon, authenticated;
revoke all on function public.season_table(date, date) from public, anon, authenticated;
revoke all on function public.last_skin(uuid) from public, anon, authenticated;
revoke all on function public.week_top(date, uuid, int) from public, anon, authenticated;
revoke all on function public.season_top(date, uuid, int) from public, anon, authenticated;
revoke all on function public.record_top(uuid, int) from public, anon, authenticated;
revoke all on function public.season_podium(uuid) from public, anon, authenticated;
grant execute on function public.week_top(date, uuid, int) to anon, authenticated;
grant execute on function public.season_top(date, uuid, int) to anon, authenticated;
grant execute on function public.record_top(uuid, int) to anon, authenticated;
grant execute on function public.season_podium(uuid) to anon, authenticated;
