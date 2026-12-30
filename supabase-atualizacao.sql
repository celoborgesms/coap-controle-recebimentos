-- ============================================================
-- COAP — Controle de Recebimentos · atualização v2.4.0
-- Cole TODO este arquivo no SQL Editor do Supabase e clique Run.
-- Serve para quem já rodou a v2.3.0 e para quem não rodou.
-- Não apaga notas, pedidos ou usuários. Pode rodar mais de uma vez.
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

-- ---------- v2.4.0: nota fiscal no pedido e histórico de exclusões ----------
alter table public.loading_orders
  add column if not exists invoice text not null default '';

-- Excluir um usuário não pode travar por causa das notas que ele cadastrou
alter table public.notes drop constraint if exists notes_created_by_fkey;
alter table public.notes add constraint notes_created_by_fkey
  foreign key (created_by) references public.profiles(id) on delete set null;

create table if not exists public.audit_log (
  id uuid primary key default gen_random_uuid(),
  at timestamptz not null default now(),
  user_id uuid,
  user_name text not null default '',
  entity text not null,
  label text not null default '',
  data jsonb not null,
  restored_at timestamptz,
  restored_by text
);
create index if not exists audit_log_at_idx on public.audit_log (at desc);
alter table public.audit_log enable row level security;
drop policy if exists "audit_log: admin le" on public.audit_log;
create policy "audit_log: admin le" on public.audit_log
  for select using (public.my_role() = 'admin' and at > now() - interval '30 days');
revoke all on public.audit_log from anon, authenticated;
grant select on public.audit_log to authenticated;

-- Grava quem excluiu e uma cópia do que foi excluído; limpa o que passou de 30 dias
create or replace function public.log_deletion()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  j jsonb := to_jsonb(old);
begin
  insert into public.audit_log (user_id, user_name, entity, label, data)
  values (auth.uid(),
    coalesce((select name from public.profiles where id = auth.uid()), 'Direto no banco'),
    tg_table_name,
    case tg_table_name
      when 'notes' then concat_ws(', ', 'NF ' || coalesce(nullif(j->>'nf', ''), 'sem número'), nullif(j->'data'->>'supplier', ''))
      when 'loading_orders' then concat_ws(', ', j->>'cooperado', to_char((j->>'load_date')::date, 'DD/MM/YYYY'), nullif(j->>'load_time', ''))
      else coalesce(j->>'name', '')
    end, j);
  delete from public.audit_log where at < now() - interval '30 days';
  return old;
end $$;
revoke all on function public.log_deletion() from public, anon, authenticated;

drop trigger if exists log_deletion on public.notes;
create trigger log_deletion after delete on public.notes for each row execute function public.log_deletion();
drop trigger if exists log_deletion on public.loading_orders;
create trigger log_deletion after delete on public.loading_orders for each row execute function public.log_deletion();
drop trigger if exists log_deletion on public.cooperados;
create trigger log_deletion after delete on public.cooperados for each row execute function public.log_deletion();
drop trigger if exists log_deletion on public.authorized_people;
create trigger log_deletion after delete on public.authorized_people for each row execute function public.log_deletion();
drop trigger if exists log_deletion on public.profiles;
create trigger log_deletion after delete on public.profiles for each row execute function public.log_deletion();

create or replace function public.restore_deleted(log_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  r public.audit_log;
  j jsonb;
  n integer := 0;
begin
  if public.my_role() is distinct from 'admin' then
    raise exception 'Só o administrador pode recuperar.';
  end if;
  select * into r from public.audit_log
    where id = log_id and restored_at is null and at > now() - interval '30 days' for update;
  if not found then raise exception 'Este item já foi recuperado ou passou de 30 dias.'; end if;
  j := r.data;
  if j ? 'created_by' and not exists (select 1 from public.profiles where id = (j->>'created_by')::uuid) then
    j := jsonb_set(j, '{created_by}', 'null'::jsonb);
  end if;
  case r.entity
    when 'notes' then insert into public.notes select * from jsonb_populate_record(null::public.notes, j) on conflict do nothing;
    when 'loading_orders' then insert into public.loading_orders select * from jsonb_populate_record(null::public.loading_orders, j) on conflict do nothing;
    when 'cooperados' then insert into public.cooperados select * from jsonb_populate_record(null::public.cooperados, j) on conflict do nothing;
    when 'authorized_people' then insert into public.authorized_people select * from jsonb_populate_record(null::public.authorized_people, j) on conflict do nothing;
    when 'profiles' then insert into public.profiles select * from jsonb_populate_record(null::public.profiles, j) on conflict do nothing;
  end case;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'Já existe um registro igual no sistema.'; end if;
  update public.audit_log set restored_at = now(),
    restored_by = (select name from public.profiles where id = auth.uid()) where id = log_id;
end $$;
revoke all on function public.restore_deleted(uuid) from public, anon;
grant execute on function public.restore_deleted(uuid) to authenticated;

notify pgrst, 'reload schema';
