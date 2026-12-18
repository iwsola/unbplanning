-- Perfil do estudante (login com Google): curso, currículo e matérias já feitas.
--
-- Uma linha por usuário. Mesmas regras de segurança da tabela grades:
-- * RLS ligada e forçada: cada usuário só lê, cria, altera e apaga a PRÓPRIA linha.
-- * O papel anon (visitante sem login) não tem nenhum acesso.
-- * Limite de tamanho no banco (até ~300 códigos de disciplina cabem com folga).
-- * Sai junto com a conta (on delete cascade e apagar_minha_conta()).

create table if not exists public.perfis (
  user_id       uuid        primary key default auth.uid() references auth.users (id) on delete cascade,
  dados         jsonb       not null check (jsonb_typeof(dados) = 'object' and pg_column_size(dados) < 16384),
  atualizado_em timestamptz not null default now() check (atualizado_em <= now() + interval '5 minutes'),
  criado_em     timestamptz not null default now()
);

comment on table public.perfis is 'Perfil por usuário (curso, currículo e matérias feitas). Protegida por RLS.';

alter table public.perfis enable row level security;
alter table public.perfis force row level security;

revoke all on table public.perfis from anon, authenticated, public;
grant select, insert, update, delete on table public.perfis to authenticated;

drop policy if exists "perfis: ler o próprio" on public.perfis;
drop policy if exists "perfis: criar o próprio" on public.perfis;
drop policy if exists "perfis: alterar o próprio" on public.perfis;
drop policy if exists "perfis: apagar o próprio" on public.perfis;

create policy "perfis: ler o próprio" on public.perfis
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "perfis: criar o próprio" on public.perfis
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "perfis: alterar o próprio" on public.perfis
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "perfis: apagar o próprio" on public.perfis
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- apagar_minha_conta() passa a apagar o perfil também (o cascade já faria, mas fica explícito).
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
  delete from public.perfis where user_id = uid;
  delete from auth.users where id = uid;
end;
$$;

revoke all on function public.apagar_minha_conta() from public, anon, authenticated;
grant execute on function public.apagar_minha_conta() to authenticated;
