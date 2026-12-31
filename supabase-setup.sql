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
  -- apagar em lote grava uma linha só (delete_imported_orders)
  if current_setting('coap.bulk', true) = '1' then return old; end if;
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


-- ---------- v2.5.0: abas por pessoa, panfletos e histórico de alterações ----------
-- tabs vazio (null) = regra antiga: as duas de notas, mais Carregamentos se tiver a permissão
alter table public.profiles add column if not exists tabs text[];

create or replace function public.has_tab(tab text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles p
    where p.id = auth.uid() and p.active and (p.role = 'admin' or
      case when p.tabs is null then tab in ('cooperativa', 'particular') or (tab = 'loading' and p.can_loading)
        else tab = any (p.tabs) end));
$$;
create or replace function public.has_loading_access()
returns boolean language sql stable security definer set search_path = public as $$
  select public.has_tab('loading');
$$;

drop policy if exists "notes: ler" on public.notes;
create policy "notes: ler" on public.notes for select using (public.has_tab(area));
drop policy if exists "notes: inserir" on public.notes;
create policy "notes: inserir" on public.notes for insert
  with check (public.my_role() in ('admin','operador') and public.has_tab(area));
drop policy if exists "notes: atualizar" on public.notes;
create policy "notes: atualizar" on public.notes for update
  using (public.my_role() in ('admin','operador') and public.has_tab(area))
  with check (public.my_role() in ('admin','operador') and public.has_tab(area));
drop policy if exists "notes: excluir" on public.notes;
create policy "notes: excluir" on public.notes for delete
  using (public.my_role() in ('admin','operador') and public.has_tab(area));

create table if not exists public.flyers (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.flyers enable row level security;
drop policy if exists "flyers: panfletos" on public.flyers;
create policy "flyers: panfletos" on public.flyers for all
  using (public.has_tab('flyers')) with check (public.has_tab('flyers'));
grant select, insert, update, delete on public.flyers to authenticated;
drop trigger if exists log_deletion on public.flyers;
create trigger log_deletion after delete on public.flyers for each row execute function public.log_deletion();

alter table public.audit_log add column if not exists action text not null default 'delete';
alter table public.audit_log add column if not exists new_data jsonb;
alter table public.audit_log add column if not exists items_count integer; -- v2.8.0: várias coisas apagadas de uma vez

-- Grava como era e como ficou, só quando muda algo que a pessoa vê
create or replace function public.log_change()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  a jsonb := to_jsonb(old) - '{updated_at,search_text,created_by,created_at}'::text[];
  b jsonb := to_jsonb(new) - '{updated_at,search_text,created_by,created_at}'::text[];
begin
  if tg_table_name = 'notes' then
    a := jsonb_set(a, '{data}', (a->'data') - '{updatedAt,history}'::text[]);
    b := jsonb_set(b, '{data}', (b->'data') - '{updatedAt,history}'::text[]);
  end if;
  if a is not distinct from b then return new; end if;
  insert into public.audit_log (user_id, user_name, entity, action, label, data, new_data)
  values (auth.uid(),
    coalesce((select name from public.profiles where id = auth.uid()), 'Direto no banco'),
    tg_table_name, 'update',
    case tg_table_name
      when 'notes' then concat_ws(', ', 'NF ' || coalesce(nullif(b->>'nf', ''), 'sem número'), nullif(b->'data'->>'supplier', ''))
      when 'loading_orders' then concat_ws(', ', b->>'cooperado', to_char((b->>'load_date')::date, 'DD/MM/YYYY'), nullif(b->>'load_time', ''))
      else coalesce(b->>'name', '')
    end, to_jsonb(old), to_jsonb(new));
  delete from public.audit_log where at < now() - interval '30 days';
  return new;
end $$;
revoke all on function public.log_change() from public, anon, authenticated;
drop trigger if exists log_change on public.notes;
create trigger log_change after update on public.notes for each row execute function public.log_change();
drop trigger if exists log_change on public.loading_orders;
create trigger log_change after update on public.loading_orders for each row execute function public.log_change();
drop trigger if exists log_change on public.cooperados;
create trigger log_change after update on public.cooperados for each row execute function public.log_change();
drop trigger if exists log_change on public.profiles;
create trigger log_change after update on public.profiles for each row execute function public.log_change();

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
  if jsonb_typeof(j) = 'array' then -- pedidos importados apagados de uma vez
    insert into public.loading_orders
      select o.* from jsonb_array_elements(j) e cross join lateral jsonb_populate_record(null::public.loading_orders,
        case when exists (select 1 from public.profiles where id = (e->>'created_by')::uuid) then e
          else jsonb_set(e, '{created_by}', 'null'::jsonb) end) o
      on conflict do nothing;
    get diagnostics n = row_count;
    if n = 0 then raise exception 'Esses pedidos já estão no sistema.'; end if;
    update public.audit_log set restored_at = now(),
      restored_by = (select name from public.profiles where id = auth.uid()) where id = log_id;
    return;
  end if;
  if j ? 'created_by' and not exists (select 1 from public.profiles where id = (j->>'created_by')::uuid) then
    j := jsonb_set(j, '{created_by}', 'null'::jsonb);
  end if;
  if r.action = 'update' then
    if r.entity = 'notes' then
      update public.notes set area = j->>'area', access_key = j->>'access_key', nf = j->>'nf', data = j->'data', updated_at = now() where id = (j->>'id')::uuid;
    elsif r.entity = 'loading_orders' then
      update public.loading_orders set cooperado = j->>'cooperado', load_date = (j->>'load_date')::date, load_time = j->>'load_time', items = j->'items',
        note = j->>'note', invoice = coalesce(j->>'invoice', ''), search_text = j->>'search_text', updated_at = now() where id = (j->>'id')::uuid;
    else raise exception 'Esta alteração não pode ser desfeita por aqui.';
    end if;
    get diagnostics n = row_count;
    if n = 0 then raise exception 'O registro foi apagado depois. Recupere primeiro a exclusão.'; end if;
  else
  case r.entity
    when 'notes' then insert into public.notes select * from jsonb_populate_record(null::public.notes, j) on conflict do nothing;
    when 'loading_orders' then insert into public.loading_orders select * from jsonb_populate_record(null::public.loading_orders, j) on conflict do nothing;
    when 'cooperados' then insert into public.cooperados select * from jsonb_populate_record(null::public.cooperados, j) on conflict do nothing;
    when 'authorized_people' then insert into public.authorized_people select * from jsonb_populate_record(null::public.authorized_people, j) on conflict do nothing;
    when 'profiles' then insert into public.profiles select * from jsonb_populate_record(null::public.profiles, j) on conflict do nothing;
    when 'flyers' then insert into public.flyers select * from jsonb_populate_record(null::public.flyers, j) on conflict do nothing;
  end case;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'Já existe um registro igual no sistema.'; end if;
  end if;
  update public.audit_log set restored_at = now(),
    restored_by = (select name from public.profiles where id = auth.uid()) where id = log_id;
end $$;
revoke all on function public.restore_deleted(uuid) from public, anon;
grant execute on function public.restore_deleted(uuid) to authenticated;

-- ---------- v2.8.0: apagar os importados de uma vez e limpar o histórico ----------
-- Apaga só o que veio do bloco de notas. Vira UMA linha no histórico, com cópia
-- de tudo, e o administrador pode recuperar por 30 dias.
create or replace function public.delete_imported_orders()
returns integer language plpgsql security definer set search_path = public as $$
declare
  n integer;
  copy jsonb;
begin
  if not public.has_loading_access() then
    raise exception 'Seu usuário não tem acesso aos pedidos.';
  end if;
  perform set_config('coap.bulk', '1', true);
  with gone as (delete from public.loading_orders where source = 'importado' returning *)
    select count(*), jsonb_agg(to_jsonb(gone)) into n, copy from gone;
  perform set_config('coap.bulk', '', true);
  if n > 0 then
    insert into public.audit_log (user_id, user_name, entity, label, data, items_count)
    values (auth.uid(), coalesce((select name from public.profiles where id = auth.uid()), 'Direto no banco'),
      'loading_orders', 'Pedidos importados do bloco de notas', copy, n);
  end if;
  return n;
end $$;
revoke all on function public.delete_imported_orders() from public, anon;
grant execute on function public.delete_imported_orders() to authenticated;

create or replace function public.clear_history()
returns integer language plpgsql security definer set search_path = public as $$
declare
  n integer;
begin
  if public.my_role() is distinct from 'admin' then
    raise exception 'Só o administrador pode limpar o histórico.';
  end if;
  delete from public.audit_log where id is not null;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.clear_history() from public, anon;
grant execute on function public.clear_history() to authenticated;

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
