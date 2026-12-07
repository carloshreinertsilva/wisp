-- Fase do Dia — filtro de palavrão nos apelidos.
-- nick_ok() normaliza o apelido (minúsculas, sem acento, 0→o 1→i 3→e 4→a 5→s 7→t, v→u, letras repetidas viram uma)
-- (v→u vale dos dois lados: "pvta" vira "puta" e "viado" da lista vira "uiado", então as duas grafias batem)
-- e confere duas listas:
--   * raízes: barradas em qualquer parte do apelido, mesmo com espaços ou símbolos no meio ("p.o.r.r.a");
--   * palavras: curtas demais para procurar dentro de outras ("cu" está em "cuca"), barradas só como palavra inteira.
-- A lista é aplicada também na leitura (day_top), então incluir uma palavra nova esconde apelidos antigos na hora.

create or replace function public.nick_norm(p text) returns text
language sql immutable set search_path = public as $$
  select regexp_replace(
    translate(lower(coalesce(p, '')),
              'áàâãäéèêëíìîïóòôõöúùûüçñ013457@$v',
              'aaaaaeeeeiiiiooooouuuucnoieastasu'),
    '(.)\1+', '\1', 'g')
$$;

create or replace function public.nick_ok(p text) returns boolean
language sql immutable set search_path = public as $$
  with n as (select public.nick_norm(p) as s),
  f as (
    select regexp_replace(regexp_replace(s, '[^a-z]', '', 'g'), '(.)\1+', '\1', 'g') as flat,
           regexp_split_to_array(btrim(regexp_replace(s, '[^a-z]+', ' ', 'g')), ' ') as words
    from n
  )
  select not exists (
    select 1 from f, unnest(array[
      -- português
      'caralh', 'buceta', 'boceta', 'xoxota', 'xereca', 'piroca', 'punhet', 'siririca', 'putaria', 'putinha',
      'fdp', 'filhodaput', 'filhadaput', 'foder', 'fuder', 'foda', 'fodid', 'fudid', 'fudase',
      'merda', 'bosta', 'cacete', 'boquete', 'arrombad', 'cuzao', 'cuzinho', 'vagabund', 'viadinho', 'viadao',
      'otario', 'retardad', 'mongoloid', 'estupr', 'pedofil', 'traveco', 'sapatao', 'crioulo',
      'hitler', 'nazi',
      -- inglês
      'fuck', 'shit', 'bitch', 'cunt', 'pussy', 'faggot', 'whore', 'slut', 'asshole', 'nigga', 'porn', 'penis',
      'vagina', 'xvideo',
      -- espanhol
      'mierda', 'pendej', 'chingad', 'culero', 'maricon'
    ]) r
    where f.flat like '%' || public.nick_norm(r) || '%'
  ) and not exists (
    select 1 from f, unnest(array[
      'puta', 'puto', 'putas', 'putos', 'porra', 'cu', 'cus', 'viado', 'viados', 'vadia', 'vadias',
      'corno', 'cornos', 'broxa', 'bicha', 'bichas', 'pedo',
      'dick', 'cock', 'rape', 'sex', 'sexo', 'fag', 'nigger', 'verga'
    ]) w
    where public.nick_norm(w) = any(f.words) or f.flat = public.nick_norm(w)
  )
$$;

create or replace function public.set_nick(p_player uuid, p_nick text) returns text
language plpgsql security definer set search_path = public as $$
declare n text := btrim(regexp_replace(coalesce(p_nick, ''), '\s+', ' ', 'g'));
begin
  if p_player is null then raise exception 'jogador inválido'; end if;
  if n !~ '^[A-Za-z0-9À-ÿ_. -]{3,16}$' then raise exception 'apelido inválido'; end if;
  if not public.nick_ok(n) then raise exception 'apelido impróprio'; end if;
  insert into public.players (id, nick) values (p_player, n)
  on conflict (id) do update set nick = excluded.nick, updated_at = now();
  return n;
end $$;

-- igual à 002, mas troca apelidos que caíram no filtro por "Jogador"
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
    select rank() over (order by b.distance desc) as pos,
           case when public.nick_ok(p.nick) then p.nick else 'Jogador' end as nick,
           b.distance, b.skin, b.country,
           coalesce(b.player_id = p_player, false) as me
    from best b join public.players p on p.id = b.player_id
  )
  select r.pos, r.nick, r.distance, r.skin, r.country, r.me from ranked r
  where r.pos <= least(greatest(p_limit, 1), 100) or r.me
  order by r.pos
$$;

revoke all on function public.nick_norm(text) from public, anon, authenticated;
revoke all on function public.nick_ok(text) from public, anon, authenticated;
revoke all on function public.set_nick(uuid, text) from public, anon, authenticated;
revoke all on function public.day_top(date, int, uuid, text, int) from public, anon, authenticated;
grant execute on function public.set_nick(uuid, text) to anon, authenticated;
grant execute on function public.day_top(date, int, uuid, text, int) to anon, authenticated;
