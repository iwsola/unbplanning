-- Grades salvas na nuvem (login com Google).
--
-- Segurança:
-- * RLS ligada e forçada: cada usuário só lê, cria, altera e apaga as PRÓPRIAS linhas.
-- * O papel anon (visitante sem login) não tem nenhum acesso à tabela.
-- * user_id vem de auth.uid() por padrão e a política de escrita exige que seja o do próprio usuário.
-- * Limites no banco (não só no site): formato do id, tamanho do nome, tamanho do JSON,
--   no máximo 100 grades por usuário.
-- * apagar_minha_conta(): o próprio usuário apaga a conta; as grades saem em cascata.

create table if not exists public.grades (
  user_id       uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  id            text        not null check (id ~ '^g[a-z0-9]{4,40}$'),
  nome          text        not null check (char_length(nome) between 1 and 80),
  dados         jsonb       not null check (jsonb_typeof(dados) = 'object' and pg_column_size(dados) < 32768),
  atualizada_em timestamptz not null default now() check (atualizada_em <= now() + interval '5 minutes'),
  criada_em     timestamptz not null default now(),
  primary key (user_id, id)
);

comment on table public.grades is 'Grades horárias salvas por usuário (Grade Horária UnB). Protegida por RLS.';

alter table public.grades enable row level security;
alter table public.grades force row level security;

-- Nada para anon; só o necessário para authenticated.
revoke all on table public.grades from anon, authenticated, public;
grant select, insert, update, delete on table public.grades to authenticated;

drop policy if exists "grades: ler as próprias" on public.grades;
drop policy if exists "grades: criar as próprias" on public.grades;
drop policy if exists "grades: alterar as próprias" on public.grades;
drop policy if exists "grades: apagar as próprias" on public.grades;

create policy "grades: ler as próprias" on public.grades
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "grades: criar as próprias" on public.grades
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "grades: alterar as próprias" on public.grades
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "grades: apagar as próprias" on public.grades
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- Limite de 100 grades por usuário (evita abuso do armazenamento).
create or replace function public.grades_limite()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- upsert também dispara este gatilho: atualizar uma grade existente não conta.
  if not exists (select 1 from public.grades where user_id = new.user_id and id = new.id)
     and (select count(*) from public.grades where user_id = new.user_id) >= 100 then
    raise exception 'limite de 100 grades por usuário' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

drop trigger if exists grades_limite on public.grades;
create trigger grades_limite
  before insert on public.grades
  for each row execute function public.grades_limite();

-- O usuário apaga a própria conta (LGPD). Só age sobre auth.uid(): não recebe parâmetro.
create or replace function public.apagar_minha_conta()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'não autenticado' using errcode = '42501';
  end if;
  delete from public.grades where user_id = uid;
  delete from auth.users where id = uid;
end;
$$;

revoke all on function public.apagar_minha_conta() from public, anon, authenticated;
grant execute on function public.apagar_minha_conta() to authenticated;
revoke all on function public.grades_limite() from public, anon, authenticated;
