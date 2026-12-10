-- 009: carteira no servidor. Moedas e itens da loja passam a valer pelo que está aqui;
-- o aparelho só guarda uma cópia para jogar sem internet.
-- Entradas: corrida (com teto por metro e por dia), dobrar moedas (1x por corrida), vídeo da loja (3x por dia),
-- migração do saldo antigo (uma vez, com teto). Saídas: compras na loja. Tudo fica registrado em coin_log.

create table if not exists public.wallets (
  player_id  uuid primary key,
  coins      int not null default 0 check (coins >= 0),
  migrated   boolean not null default false,
  updated_at timestamptz not null default now()
);
create table if not exists public.coin_log (
  id         bigint generated always as identity primary key,
  player_id  uuid not null,
  day        date not null default public.game_today(),
  delta      int not null,
  reason     text not null,          -- run | double | ad | buy | migrate | offline
  ref        text,
  created_at timestamptz not null default now()
);
create index if not exists coin_log_player_day on public.coin_log (player_id, day, reason);
create table if not exists public.shop_items (
  kind   text not null,              -- skin | trail | color | badge
  item   text not null,
  price  int,                        -- null = não está à venda
  season int,                        -- prêmio de temporada: liberado para quem terminou em posição <= season
  primary key (kind, item)
);
create table if not exists public.owned_items (
  player_id  uuid not null,
  kind       text not null,
  item       text not null,
  source     text not null,          -- buy | migrate | prize
  created_at timestamptz not null default now(),
  primary key (player_id, kind, item)
);
create table if not exists public.prize_claims (
  player_id uuid not null,
  season    date not null,
  pos       int  not null,
  primary key (player_id, season)
);
alter table public.ghosts add column if not exists coins int not null default 0;
alter table public.ghosts add column if not exists doubled boolean not null default false;

alter table public.wallets enable row level security;
alter table public.coin_log enable row level security;
alter table public.shop_items enable row level security;
alter table public.owned_items enable row level security;
alter table public.prize_claims enable row level security;
revoke all on table public.wallets, public.coin_log, public.shop_items, public.owned_items, public.prize_claims from anon, authenticated;

-- catálogo (o mesmo do app; mudar preço é só atualizar aqui e no app)
insert into public.shop_items (kind, item, price, season) values
  ('skin','classico',0,null),
  ('skin','lava',0,null),
  ('skin','limo',0,null),
  ('skin','neon',0,null),
  ('skin','gelo',600,null),
  ('skin','rubi',600,null),
  ('skin','ametista',1200,null),
  ('skin','ouro',2500,null),
  ('skin','brasa',null,3),
  ('skin','aurora',null,2),
  ('skin','arco',null,1),
  ('trail','luz',0,null),
  ('trail','faisca',500,null),
  ('trail','bolhas',1000,null),
  ('trail','estrelas',1800,null),
  ('trail','fogo',3500,null),
  ('trail','arco',null,1),
  ('trail','cometa',6000,null),
  ('color','branco',0,null),
  ('color','ciano',800,null),
  ('color','menta',800,null),
  ('color','rosa',800,null),
  ('color','laranja',1500,null),
  ('color','dourado',3000,null),
  ('badge','nenhum',0,null),
  ('badge','fantasma',600,null),
  ('badge','raio',1200,null),
  ('badge','fogo',1200,null),
  ('badge','lua',2000,null),
  ('badge','caveira',2500,null),
  ('badge','diamante',5000,null)
on conflict (kind, item) do update set price = excluded.price, season = excluded.season;

-- item que o jogador pode usar: grátis ou já é dele
create or replace function public.can_use(p_player uuid, p_kind text, p_item text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.shop_items s where s.kind = p_kind and s.item = p_item and s.price = 0)
      or exists (select 1 from public.owned_items o where o.player_id = p_player and o.kind = p_kind and o.item = p_item)
$$;

-- soma ao saldo (cria a carteira se preciso) e registra
create or replace function public.wallet_add(p_player uuid, p_delta int, p_reason text, p_ref text) returns int
language plpgsql security definer set search_path = public as $$
declare bal int;
begin
  insert into public.wallets (player_id, coins) values (p_player, greatest(p_delta, 0))
  on conflict (player_id) do update set coins = public.wallets.coins + p_delta, updated_at = now()
  returning coins into bal;
  if p_delta <> 0 then
    insert into public.coin_log (player_id, delta, reason, ref) values (p_player, p_delta, p_reason, p_ref);
  end if;
  return bal;
end $$;

-- quanto ainda dá para ganhar hoje por um motivo
create or replace function public.earned_today(p_player uuid, p_reasons text[]) returns int
language sql stable security definer set search_path = public as $$
  select coalesce(sum(delta), 0)::int from public.coin_log
  where player_id = p_player and day = public.game_today() and reason = any(p_reasons)
$$;

-- estado completo: saldo, se já migrou, itens e vídeos da loja usados hoje
create or replace function public.wallet_state(p_player uuid) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'coins', coalesce((select coins from public.wallets where player_id = p_player), 0),
    'migrated', coalesce((select migrated from public.wallets where player_id = p_player), false),
    'owned', coalesce((select json_agg(kind || ':' || item) from public.owned_items where player_id = p_player), '[]'::json),
    'ads', (select count(*) from public.coin_log where player_id = p_player and day = public.game_today() and reason = 'ad')
  )
$$;

-- primeira vez: traz o saldo do aparelho (até 3000) e os itens comprados (até 6000 moedas em itens)
create or replace function public.wallet_migrate(p_player uuid, p_coins int, p_owned text[]) returns json
language plpgsql security definer set search_path = public as $$
declare
  spent int := 0;
  r record;
begin
  if p_player is null then raise exception 'jogador inválido'; end if;
  if exists (select 1 from public.wallets where player_id = p_player and migrated) then
    return public.wallet_state(p_player);
  end if;
  perform public.wallet_add(p_player, least(greatest(coalesce(p_coins, 0), 0), 3000), 'migrate', null);
  update public.wallets set migrated = true where player_id = p_player;
  for r in
    select s.kind, s.item, s.price from public.shop_items s
    where s.price > 0 and (s.kind || ':' || s.item) = any(coalesce(p_owned, '{}'))
    order by s.price, s.kind, s.item
  loop
    exit when spent + r.price > 6000;
    spent := spent + r.price;
    insert into public.owned_items (player_id, kind, item, source) values (p_player, r.kind, r.item, 'migrate')
    on conflict do nothing;
  end loop;
  return public.wallet_state(p_player);
end $$;

-- grava a corrida (mesmas regras da submit_ghost) e credita as moedas dela
-- teto: 1 moeda a cada 4 m (+10) por corrida e 3000 por dia somando corridas e dobros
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
  c := least(greatest(coalesce(p_coins, 0), 0), p_distance / 4 + 10);
  c := least(c, greatest(0, 3000 - public.earned_today(p_player, array['run', 'double'])));
  insert into public.ghosts (day, version, inputs, revives, death_frame, distance, xp, score, skin, country, player_id, coins)
  values (p_day, p_version, p_inputs, rv, p_death_frame, p_distance, p_xp, p_distance + p_xp, sk,
          nullif(upper(left(p_country, 2)), ''), p_player, c)
  returning id into gid;
  bal := public.wallet_add(p_player, c, 'run', gid::text);
  return json_build_object('run', gid, 'credited', c, 'coins', bal);
end $$;

-- dobrar as moedas de uma corrida (vídeo): uma vez por corrida, só a de hoje
create or replace function public.wallet_double(p_player uuid, p_run bigint) returns json
language plpgsql security definer set search_path = public as $$
declare c int; bal int;
begin
  update public.ghosts set doubled = true
  where id = p_run and player_id = p_player and day = public.game_today() and not doubled
  returning coins into c;
  if c is null then raise exception 'corrida inválida'; end if;
  c := least(c, greatest(0, 3000 - public.earned_today(p_player, array['run', 'double'])));
  bal := public.wallet_add(p_player, c, 'double', p_run::text);
  return json_build_object('credited', c, 'coins', bal);
end $$;

-- vídeo da loja: +50, até 3 por dia
create or replace function public.wallet_ad(p_player uuid) returns json
language plpgsql security definer set search_path = public as $$
declare n int; bal int;
begin
  if p_player is null then raise exception 'jogador inválido'; end if;
  select count(*) into n from public.coin_log where player_id = p_player and day = public.game_today() and reason = 'ad';
  if n >= 3 then raise exception 'limite de vídeos de hoje'; end if;
  bal := public.wallet_add(p_player, 50, 'ad', null);
  return json_build_object('credited', 50, 'coins', bal, 'ads', n + 1);
end $$;

-- corridas feitas sem internet: até 300 moedas por dia
create or replace function public.wallet_offline(p_player uuid, p_coins int) returns json
language plpgsql security definer set search_path = public as $$
declare c int; bal int;
begin
  if p_player is null then raise exception 'jogador inválido'; end if;
  c := least(greatest(coalesce(p_coins, 0), 0), greatest(0, 300 - public.earned_today(p_player, array['offline'])));
  bal := public.wallet_add(p_player, c, 'offline', null);
  return json_build_object('credited', c, 'coins', bal);
end $$;

-- compra: confere preço e saldo, desconta e entrega o item
create or replace function public.wallet_buy(p_player uuid, p_kind text, p_item text) returns json
language plpgsql security definer set search_path = public as $$
declare pr int; bal int;
begin
  select price into pr from public.shop_items where kind = p_kind and item = p_item;
  if pr is null then raise exception 'item não está à venda'; end if;
  if exists (select 1 from public.owned_items where player_id = p_player and kind = p_kind and item = p_item) then
    return public.wallet_state(p_player);
  end if;
  select coins into bal from public.wallets where player_id = p_player for update;
  if coalesce(bal, 0) < pr then raise exception 'moedas insuficientes'; end if;
  perform public.wallet_add(p_player, -pr, 'buy', p_kind || ':' || p_item);
  insert into public.owned_items (player_id, kind, item, source) values (p_player, p_kind, p_item, 'buy');
  return public.wallet_state(p_player);
end $$;

-- prêmios de temporada: entrega os itens de cada pódio ainda não resgatado
create or replace function public.claim_prizes(p_player uuid)
returns table (season date, pos bigint)
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  for r in select p.season, p.pos from public.season_podium(p_player) p
           where not exists (select 1 from public.prize_claims c where c.player_id = p_player and c.season = p.season)
  loop
    insert into public.prize_claims (player_id, season, pos) values (p_player, r.season, r.pos);
    insert into public.owned_items (player_id, kind, item, source)
    select p_player, s.kind, s.item, 'prize' from public.shop_items s where s.season >= r.pos
    on conflict do nothing;
    season := r.season; pos := r.pos; return next;
  end loop;
end $$;

-- estilo no ranking: só o que é grátis ou do jogador
create or replace function public.set_style(p_player uuid, p_trail text, p_color text, p_badge text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_trail is not null and not public.can_use(p_player, 'trail', p_trail) then raise exception 'rastro não liberado'; end if;
  if p_color is not null and not public.can_use(p_player, 'color', p_color) then raise exception 'cor não liberada'; end if;
  if p_badge is not null and not public.can_use(p_player, 'badge', p_badge) then raise exception 'emblema não liberado'; end if;
  update public.players set trail = p_trail, name_color = p_color, badge = p_badge, updated_at = now()
  where id = p_player;
end $$;

revoke all on function public.can_use(uuid, text, text) from public, anon, authenticated;
revoke all on function public.wallet_add(uuid, int, text, text) from public, anon, authenticated;
revoke all on function public.earned_today(uuid, text[]) from public, anon, authenticated;
revoke all on function public.wallet_state(uuid) from public, anon, authenticated;
revoke all on function public.wallet_migrate(uuid, int, text[]) from public, anon, authenticated;
revoke all on function public.submit_run(date, int, int[], int[], int, int, text, text, int, int, uuid) from public, anon, authenticated;
revoke all on function public.wallet_double(uuid, bigint) from public, anon, authenticated;
revoke all on function public.wallet_ad(uuid) from public, anon, authenticated;
revoke all on function public.wallet_offline(uuid, int) from public, anon, authenticated;
revoke all on function public.wallet_buy(uuid, text, text) from public, anon, authenticated;
revoke all on function public.claim_prizes(uuid) from public, anon, authenticated;
revoke all on function public.set_style(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.wallet_state(uuid) to anon, authenticated;
grant execute on function public.wallet_migrate(uuid, int, text[]) to anon, authenticated;
grant execute on function public.submit_run(date, int, int[], int[], int, int, text, text, int, int, uuid) to anon, authenticated;
grant execute on function public.wallet_double(uuid, bigint) to anon, authenticated;
grant execute on function public.wallet_ad(uuid) to anon, authenticated;
grant execute on function public.wallet_offline(uuid, int) to anon, authenticated;
grant execute on function public.wallet_buy(uuid, text, text) to anon, authenticated;
grant execute on function public.claim_prizes(uuid) to anon, authenticated;
grant execute on function public.set_style(uuid, text, text, text) to anon, authenticated;
