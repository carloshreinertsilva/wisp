-- 011: ranking simples. Só dois: a semana (segunda a domingo) e o geral, pela maior distância em metros.
-- Quem joga entra sozinho no ranking, com um nome provisório ("Capi 4821") que pode trocar.
--
-- Nada do que o app antigo usa sai do ar: day_top, week_top, season_top e record_top continuam iguais.
-- A temporada de dezembro/2026 termina como prometido; a partir da semana de 28/12/2026 (que fecha em 3/1),
-- os itens exclusivos vão para o pódio de cada semana.
-- Rodar ANTES de publicar a verify-run nova e antes do app novo.

-- cria o jogador com um nome provisório, se ele ainda não tiver um; devolve o nome atual
create or replace function public.ensure_player(p_player uuid) returns text
language plpgsql security definer set search_path = public as $$
declare n text; i int;
begin
  select nick into n from public.players where id = p_player;
  if n is not null then return n; end if;
  for i in 1 .. 6 loop
    n := 'Capi ' || (1000 + floor(random() * 9000))::int;
    exit when not exists (select 1 from public.players where nick = n);
  end loop;
  insert into public.players (id, nick) values (p_player, n) on conflict (id) do nothing;
  select nick into n from public.players where id = p_player;
  return n;
end $$;

-- igual à 009, com três mudanças: cria o jogador, devolve o nome e o teto de moedas por corrida sobe
-- (o cristal agora vale 5 moedas; as moedas já chegam contadas pela verify-run)
create or replace function public.submit_run(
  p_day date, p_version int, p_inputs int[], p_revives int[],
  p_death_frame int, p_distance int, p_skin text, p_country text, p_xp int, p_coins int, p_player uuid
) returns json
language plpgsql security definer set search_path = public as $$
declare
  rv int[] := coalesce(p_revives, '{}');
  i int;
  gid bigint;
  c int;
  bal int;
  sk text := p_skin;
  nk text;
begin
  if p_player is null then raise exception 'jogador inválido'; end if;
  if p_day <> public.game_today() then raise exception 'dia inválido'; end if;
  if p_death_frame < 1 or p_death_frame > 60 * 60 * 20 then raise exception 'duração inválida'; end if;
  if cardinality(p_inputs) > p_death_frame or cardinality(p_inputs) > 50000 then raise exception 'inputs inválidos'; end if;
  if cardinality(rv) > 3 then raise exception 'revives inválidos'; end if;
  for i in 1 .. cardinality(rv) loop
    if rv[i] is null or rv[i] < 1 or rv[i] >= p_death_frame or (i > 1 and rv[i] <= rv[i - 1]) then
      raise exception 'revives inválidos';
    end if;
  end loop;
  if p_distance < 0 or p_distance > p_death_frame * 0.4 + 1 then raise exception 'distância inválida'; end if;
  if p_xp is null or p_xp < 0 or p_xp % 10 <> 0 or p_xp > p_distance / 4 + 30 then raise exception 'xp inválido'; end if;
  if sk !~ '^[a-z]{2,20}$' then raise exception 'skin inválida'; end if;
  if not public.can_use(p_player, 'skin', sk) then sk := 'classico'; end if;
  c := least(greatest(coalesce(p_coins, 0), 0), p_distance / 2 + 10);
  c := least(c, greatest(0, 3000 - public.earned_today(p_player, array['run', 'double'])));
  nk := public.ensure_player(p_player);
  insert into public.ghosts (day, version, inputs, revives, death_frame, distance, xp, score, skin, country, player_id, coins)
  values (p_day, p_version, p_inputs, rv, p_death_frame, p_distance, p_xp, p_distance + p_xp, sk,
          nullif(upper(left(p_country, 2)), ''), p_player, c)
  returning id into gid;
  bal := public.wallet_add(p_player, c, 'run', gid::text);
  return json_build_object('run', gid, 'credited', c, 'coins', bal, 'nick', nk);
end $$;

-- a maior distância de cada jogador entre dois dias (todas as regras de corrida juntas)
create or replace function public.best_between(p_from date, p_to date)
returns table (player_id uuid, distance int, day date, skin text)
language sql stable security definer set search_path = public as $$
  select distinct on (g.player_id) g.player_id, g.distance, g.day, g.skin
  from public.ghosts g join public.players p on p.id = g.player_id
  where g.day between p_from and p_to
  order by g.player_id, g.distance desc, g.id
$$;

-- ranking por distância. p_week = um dia da semana desejada; null = geral
create or replace function public.rank_distance(p_week date default null, p_player uuid default null, p_limit int default 50)
returns table (pos bigint, nick text, distance int, day date, skin text, me boolean, name_color text, badge text)
language sql stable security definer set search_path = public as $$
  with b as (
    select * from public.best_between(
      coalesce(date_trunc('week', p_week::timestamp)::date, date '2026-01-01'),
      coalesce(date_trunc('week', p_week::timestamp)::date + 6, public.game_today()))
  ), r as (
    select rank() over (order by b.distance desc) as pos, p.nick, b.distance, b.day, b.skin,
           coalesce(b.player_id = p_player, false) as me, p.name_color, p.badge
    from b join public.players p on p.id = b.player_id
  )
  select * from r where r.pos <= least(greatest(p_limit, 1), 100) or r.me
  order by r.pos, r.nick
$$;

-- onde esta distância deixa o jogador na semana, e quem está logo à frente (ahead = distância dele, null se é o 1º)
create or replace function public.week_standing(p_day date, p_player uuid, p_distance int)
returns table (pos bigint, total bigint, best int, ahead int)
language sql stable security definer set search_path = public as $$
  with b as (
    select * from public.best_between(date_trunc('week', p_day::timestamp)::date, date_trunc('week', p_day::timestamp)::date + 6)
  ), me as (
    select greatest(coalesce((select b.distance from b where b.player_id = p_player), 0), coalesce(p_distance, 0)) as d
  ), o as (select b.distance from b where b.player_id is distinct from p_player)
  select (select count(*) from o, me where o.distance > me.d) + 1,
         (select count(*) from o) + 1,
         me.d,
         (select min(o.distance) from o where o.distance > me.d)
  from me
$$;

-- melhor corrida de hoje dos 10 primeiros da semana, com nome e estilo (os filhotes com nome na lagoa)
create or replace function public.week_leader_ghosts(p_day date, p_version int)
returns table (inputs int[], revives int[], death_frame int, distance int, skin text,
               nick text, pos bigint, trail text, name_color text, badge text)
language sql stable security definer set search_path = public as $$
  with l as (
    select b.player_id, rank() over (order by b.distance desc) as pos
    from public.best_between(date_trunc('week', p_day::timestamp)::date, p_day) b
  ), g as (
    select distinct on (g.player_id) g.*, l.pos
    from public.ghosts g join l on l.player_id = g.player_id
    where g.day = p_day and g.version = p_version and l.pos <= 10
    order by g.player_id, g.distance desc, g.id
  )
  select g.inputs, g.revives, g.death_frame, g.distance, g.skin, p.nick, g.pos, p.trail, p.name_color, p.badge
  from g join public.players p on p.id = g.player_id order by g.pos limit 10
$$;

-- pódios encerrados: as temporadas até dezembro/2026 e, depois, cada semana (season = segunda-feira da semana)
create or replace function public.closed_podiums(p_player uuid)
returns table (season date, pos bigint)
language sql stable security definer set search_path = public as $$
  select s.season, s.pos from public.season_podium(p_player) s where s.season <= date '2026-12-01'
  union all
  select w.ws, r.pos
  from (select generate_series(timestamp '2026-12-28',
                               date_trunc('week', public.game_today()::timestamp) - interval '1 week', interval '1 week')::date as ws) w
  cross join lateral (
    select b.player_id, rank() over (order by b.distance desc) as pos from public.best_between(w.ws, w.ws + 6) b
  ) r
  where r.player_id = p_player and r.pos <= 3
$$;

-- igual à 009, lendo os pódios de cima
create or replace function public.claim_prizes(p_player uuid)
returns table (season date, pos bigint)
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  for r in select p.season, p.pos from public.closed_podiums(p_player) p
           where not exists (select 1 from public.prize_claims c where c.player_id = p_player and c.season = p.season)
  loop
    insert into public.prize_claims (player_id, season, pos) values (p_player, r.season, r.pos);
    insert into public.owned_items (player_id, kind, item, source)
    select p_player, s.kind, s.item, 'prize' from public.shop_items s where s.season >= r.pos
    on conflict do nothing;
    season := r.season; pos := r.pos; return next;
  end loop;
end $$;

create index if not exists ghosts_player_distance on public.ghosts (player_id, distance desc);

revoke all on function public.ensure_player(uuid) from public, anon, authenticated;
revoke all on function public.best_between(date, date) from public, anon, authenticated;
revoke all on function public.closed_podiums(uuid) from public, anon, authenticated;
revoke all on function public.submit_run(date, int, int[], int[], int, int, text, text, int, int, uuid) from public, anon, authenticated;
revoke all on function public.rank_distance(date, uuid, int) from public, anon, authenticated;
revoke all on function public.week_standing(date, uuid, int) from public, anon, authenticated;
revoke all on function public.week_leader_ghosts(date, int) from public, anon, authenticated;
grant execute on function public.rank_distance(date, uuid, int) to anon, authenticated;
grant execute on function public.week_standing(date, uuid, int) to anon, authenticated;
grant execute on function public.week_leader_ghosts(date, int) to anon, authenticated;
