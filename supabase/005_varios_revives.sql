-- 005: até 3 revives por corrida (cada um custa um vídeo premiado) e o ranking passa a valer a distância total,
-- revives incluídos (score = distance). Os revives precisam estar em ordem crescente e antes da batida final.
create or replace function public.submit_ghost(
  p_day date, p_version int, p_inputs int[], p_revives int[],
  p_death_frame int, p_distance int, p_skin text, p_country text, p_player uuid default null
) returns void
language plpgsql security definer set search_path = public as $$
declare
  rv int[] := coalesce(p_revives, '{}');
  i int;
begin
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
  if p_skin !~ '^[a-z]{2,20}$' then raise exception 'skin inválida'; end if;
  insert into public.ghosts (day, version, inputs, revives, death_frame, distance, score, skin, country, player_id)
  values (p_day, p_version, p_inputs, rv, p_death_frame, p_distance,
          p_distance, p_skin,
          nullif(upper(left(p_country, 2)), ''), p_player);
end $$;

-- corridas já gravadas: o score passa a ser a distância total
update public.ghosts set score = distance where score is distinct from distance;
