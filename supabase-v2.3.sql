-- ============================================================
-- COAP — Controle de Recebimentos · atualização v2.3.0
-- Cole TODO este arquivo no SQL Editor do Supabase e clique Run.
-- Cria a permissão "Carregamentos", os cooperados salvos, os nomes
-- de produto corrigidos, os pedidos carregados e o registro de backup. Não altera nem apaga notas ou usuários.
-- Pode rodar mais de uma vez sem problema.
-- ============================================================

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
