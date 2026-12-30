-- ============================================================
-- COAP — Controle de Recebimentos
-- Cole TODO este arquivo no SQL Editor do Supabase e clique Run.
-- Cria as tabelas, as regras de segurança e o usuário principal.
-- ============================================================

create extension if not exists pgcrypto;

-- Perfis de acesso (ligados ao login do Supabase Auth)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null,
  email text not null unique,
  role text not null default 'operador' check (role in ('admin','operador','consulta')),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Notas fiscais (a nota inteira, com produtos e lotes, vai em "data")
create table if not exists public.notes (
  id uuid primary key,
  area text not null check (area in ('cooperativa','particular')),
  access_key text,
  nf text,
  data jsonb not null,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists notes_access_key_unique
  on public.notes (access_key) where access_key is not null and access_key <> '';
create index if not exists notes_area_idx on public.notes (area);

-- Pessoas que podem autorizar o recebimento
create table if not exists public.authorized_people (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  created_at timestamptz not null default now()
);

-- Funções auxiliares de permissão
create or replace function public.my_role()
returns text language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid() and active = true;
$$;
create or replace function public.is_active_user()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and active = true);
$$;

-- Segurança por linha: só entra quem está cadastrado e ativo
alter table public.profiles enable row level security;
alter table public.notes enable row level security;
alter table public.authorized_people enable row level security;

drop policy if exists "profiles: ler" on public.profiles;
create policy "profiles: ler" on public.profiles
  for select using (public.is_active_user());
drop policy if exists "profiles: admin gerencia" on public.profiles;
create policy "profiles: admin gerencia" on public.profiles
  for all using (public.my_role() = 'admin')
  with check (public.my_role() = 'admin');

drop policy if exists "notes: ler" on public.notes;
create policy "notes: ler" on public.notes
  for select using (public.is_active_user());
drop policy if exists "notes: inserir" on public.notes;
create policy "notes: inserir" on public.notes
  for insert with check (public.my_role() in ('admin','operador'));
drop policy if exists "notes: atualizar" on public.notes;
create policy "notes: atualizar" on public.notes
  for update using (public.my_role() in ('admin','operador'))
  with check (public.my_role() in ('admin','operador'));
drop policy if exists "notes: excluir" on public.notes;
create policy "notes: excluir" on public.notes
  for delete using (public.my_role() in ('admin','operador'));

drop policy if exists "people: ler" on public.authorized_people;
create policy "people: ler" on public.authorized_people
  for select using (public.is_active_user());
drop policy if exists "people: gerenciar" on public.authorized_people;
create policy "people: gerenciar" on public.authorized_people
  for all using (public.my_role() in ('admin','operador'))
  with check (public.my_role() in ('admin','operador'));

-- ---------- v2.3.0: aba Carregamentos ----------
-- Permissão extra: soma com a permissão que a pessoa já tem
alter table public.profiles
  add column if not exists can_loading boolean not null default false;

create or replace function public.has_loading_access()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles
    where id = auth.uid() and active = true and (role = 'admin' or can_loading));
$$;

create table if not exists public.cooperados (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  created_at timestamptz not null default now()
);

-- Nome corrigido de um produto da planilha, pelo código (SKU)
create table if not exists public.product_names (
  sku text primary key,
  name text not null,
  updated_at timestamptz not null default now()
);

alter table public.cooperados enable row level security;
alter table public.product_names enable row level security;

drop policy if exists "cooperados: carregamentos" on public.cooperados;
create policy "cooperados: carregamentos" on public.cooperados
  for all using (public.has_loading_access())
  with check (public.has_loading_access());

drop policy if exists "product_names: carregamentos" on public.product_names;
create policy "product_names: carregamentos" on public.product_names
  for all using (public.has_loading_access())
  with check (public.has_loading_access());

-- Pedidos carregados, só em texto (a foto não é guardada)
create table if not exists public.loading_orders (
  id uuid primary key default gen_random_uuid(),
  cooperado text not null,
  load_date date,
  load_time text not null default '',
  items jsonb not null default '[]'::jsonb,
  note text not null default '',
  raw text not null default '',
  source text not null default 'foto' check (source in ('foto','importado')),
  fingerprint text unique,
  search_text text not null default '',
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists loading_orders_date_idx
  on public.loading_orders (load_date desc nulls last);

-- Quando foi o último backup (para o lembrete semanal)
create table if not exists public.backup_log (
  id uuid primary key default gen_random_uuid(),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.loading_orders enable row level security;
alter table public.backup_log enable row level security;

drop policy if exists "loading_orders: carregamentos" on public.loading_orders;
create policy "loading_orders: carregamentos" on public.loading_orders
  for all using (public.has_loading_access())
  with check (public.has_loading_access());

drop policy if exists "backup_log: admin" on public.backup_log;
create policy "backup_log: admin" on public.backup_log
  for all using (public.my_role() = 'admin')
  with check (public.my_role() = 'admin');

grant select, insert, update, delete on public.cooperados,
  public.product_names, public.loading_orders, public.backup_log to authenticated;

notify pgrst, 'reload schema';

-- ============================================================
-- Usuário principal: celoborgesms@gmail.com / abc.123
-- TROQUE A SENHA no primeiro acesso (botão "Alterar senha").
-- ============================================================
do $$
declare
  admin_id uuid := gen_random_uuid();
begin
  if not exists (select 1 from auth.users where email = 'celoborgesms@gmail.com') then
    insert into auth.users (
      instance_id, id, aud, role, email, encrypted_password,
      email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
      created_at, updated_at, confirmation_token, recovery_token,
      email_change_token_new, email_change
    ) values (
      '00000000-0000-0000-0000-000000000000', admin_id,
      'authenticated', 'authenticated', 'celoborgesms@gmail.com',
      crypt('abc.123', gen_salt('bf')),
      now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb,
      now(), now(), '', '', '', ''
    );
    insert into auth.identities (
      id, user_id, provider_id, identity_data, provider,
      last_sign_in_at, created_at, updated_at
    ) values (
      gen_random_uuid(), admin_id, admin_id::text,
      jsonb_build_object('sub', admin_id::text, 'email', 'celoborgesms@gmail.com',
                         'email_verified', true),
      'email', now(), now(), now()
    );
    insert into public.profiles (id, name, email, role, active)
    values (admin_id, 'Marcelo (principal)', 'celoborgesms@gmail.com', 'admin', true);
  end if;
end $$;
