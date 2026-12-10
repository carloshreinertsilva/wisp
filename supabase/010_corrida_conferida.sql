-- 010: corridas conferidas no servidor. Rodar DEPOIS de publicar a Edge Function verify-run.
-- A função refaz a corrida com a simulação do jogo e chama submit_run_verified (só ela pode).
-- A partir daqui o app novo não chama mais submit_run direto; por isso ela deixa de ser pública.
-- (submit_ghost continua aberta para as versões antigas do app, que não mexem em moedas no servidor.)
alter table public.ghosts add column if not exists verified boolean not null default false;

create or replace function public.submit_run_verified(
  p_day date, p_version int, p_inputs int[], p_revives int[],
  p_death_frame int, p_distance int, p_skin text, p_country text, p_xp int, p_coins int, p_player uuid
) returns json
language plpgsql security definer set search_path = public as $$
declare res json;
begin
  res := public.submit_run(p_day, p_version, p_inputs, p_revives, p_death_frame, p_distance, p_skin, p_country, p_xp, p_coins, p_player);
  update public.ghosts set verified = true where id = (res ->> 'run')::bigint;
  return res;
end $$;

revoke all on function public.submit_run_verified(date, int, int[], int[], int, int, text, text, int, int, uuid) from public, anon, authenticated;
grant execute on function public.submit_run_verified(date, int, int[], int[], int, int, text, text, int, int, uuid) to service_role;
revoke all on function public.submit_run(date, int, int[], int[], int, int, text, text, int, int, uuid) from public, anon, authenticated;
