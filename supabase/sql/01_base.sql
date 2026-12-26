-- Step 5: accounts, owner, services and appointments.
-- Paste all of this text in Supabase → SQL Editor → Run.
-- Run it only once. If it says "already exists", it is already created: carry on.

create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  name        text not null default '',
  is_owner    boolean not null default false,
  created_at  timestamptz not null default now()
);

-- There can be only one owner.
create unique index only_one_owner on public.profiles (is_owner) where is_owner;

-- Permissions: signed-in people can read, and change only the name.
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (name) on public.profiles to authenticated;

-- Rules: each person sees and changes only their own profile.
alter table public.profiles enable row level security;
create policy "read my profile" on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy "edit my profile" on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- Every new account gets its profile. The first account is the owner's.
create function public.create_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, name, is_owner)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'name', ''), split_part(coalesce(new.email, ''), '@', 1)),
    not exists (select 1 from public.profiles where is_owner)
  );
  return new;
end;
$$;

create trigger on_account_created after insert on auth.users
  for each row execute function public.create_profile();

-- Profiles for the accounts that already existed: the oldest one is the owner's.
insert into public.profiles (id, name, is_owner)
select id,
       coalesce(nullif(raw_user_meta_data ->> 'name', ''), split_part(coalesce(email, ''), '@', 1)),
       row_number() over (order by created_at, id) = 1
from auth.users;

-- Is the person asking the owner? The rules of the other tables use it.
create function public.is_owner() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and is_owner);
$$;

-- The WhatsApp door has no account and no session. It identifies itself with a key that only the server knows.
-- Here we keep the fingerprint of that key, not the key.
create table public.app_key (
  one          boolean primary key default true check (one),
  fingerprint  text not null check (fingerprint ~ '^[0-9a-f]{64}$')
);
revoke all on public.app_key from anon, authenticated;
grant select on public.app_key to authenticated;
alter table public.app_key enable row level security;
create policy "see the fingerprint" on public.app_key for select to authenticated using ((select public.is_owner()));

create function public.connect_app(p_fingerprint text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_owner() then raise exception 'PERMISSION'; end if;
  insert into public.app_key (fingerprint) values (p_fingerprint)
  on conflict (one) do update set fingerprint = excluded.fingerprint;
end;
$$;

-- Can the one asking attend customers? The owner with their session, or the app with its key.
create function public.can_attend() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_owner() or exists (
    select 1 from public.app_key
    where fingerprint = encode(sha256(convert_to(coalesce(nullif(current_setting('request.headers', true), '')::json ->> 'x-app-key', ''), 'UTF8')), 'hex')
  );
$$;

-- Services with their price and length.
create table public.services (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (length(trim(name)) between 2 and 60),
  price       numeric(14, 2) not null check (price > 0),
  minutes     int not null check (minutes between 15 and 480),
  created_at  timestamptz not null default now()
);
create unique index no_repeated_service on public.services (lower(trim(name)));

-- Permissions: everyone can see the services. Only the owner changes them.
revoke all on public.services from anon, authenticated;
grant select on public.services to anon, authenticated;
grant insert, update, delete on public.services to authenticated;
alter table public.services enable row level security;
create policy "read services" on public.services for select to anon, authenticated using (true);
create policy "create services" on public.services for insert to authenticated with check ((select public.is_owner()));
create policy "edit services" on public.services for update to authenticated using ((select public.is_owner())) with check ((select public.is_owner()));
create policy "delete services" on public.services for delete to authenticated using ((select public.is_owner()));

-- Appointments.
create table public.appointments (
  id          uuid primary key default gen_random_uuid(),
  code        text not null unique default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
  service     text not null,
  price       numeric(14, 2) not null,
  day         date not null,
  starts_at   time not null,
  minutes     int not null check (minutes between 15 and 480),
  name        text not null check (length(trim(name)) between 2 and 60),
  phone       text not null default '' check (length(phone) <= 20),
  status      text not null default 'pending' check (status in ('pending', 'confirmed', 'cancelled')),
  by_claude   boolean not null default false,
  created_at  timestamptz not null default now(),

  -- The most important rule: two active appointments never overlap, no matter who makes them.
  constraint no_overlap exclude using gist (
    tsrange(day + starts_at, day + starts_at + minutes * interval '1 minute') with &&
  ) where (status <> 'cancelled')
);

-- Permissions: only the owner sees and changes the appointments. They hold names and phones.
revoke all on public.appointments from anon, authenticated;
grant select, insert, update, delete on public.appointments to authenticated;
alter table public.appointments enable row level security;
create policy "read appointments" on public.appointments for select to authenticated using ((select public.is_owner()));
create policy "create appointments" on public.appointments for insert to authenticated with check ((select public.is_owner()));
create policy "edit appointments" on public.appointments for update to authenticated using ((select public.is_owner())) with check ((select public.is_owner()));
create policy "delete appointments" on public.appointments for delete to authenticated using ((select public.is_owner()));

-- Three small doors for the assistant. They open only for the owner or for the app with its key.

-- Door 1: which times are busy. It does not say who has them.
create function public.busy_times(p_day date) returns table (starts_at time, minutes int)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.can_attend() then raise exception 'PERMISSION'; end if;
  return query select a.starts_at, a.minutes from public.appointments a
    where a.day = p_day and a.status <> 'cancelled' order by a.starts_at;
end;
$$;

-- Door 2: book an appointment. It stays pending until the owner confirms it.
create function public.book_appointment(p_service uuid, p_day date, p_time time, p_name text, p_phone text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  right_now timestamp := now() at time zone 'America/Bogota';
  digits text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  s public.services;
  new_code text;
begin
  if not public.can_attend() then raise exception 'PERMISSION'; end if;
  select * into s from public.services where id = p_service;
  if s.id is null then raise exception 'SERVICE'; end if;
  if p_day + p_time <= right_now or p_day > right_now::date + 60 then raise exception 'DATE'; end if;
  if length(digits) not between 7 and 15 then raise exception 'PHONE'; end if;
  if (select count(*) from public.appointments a where a.phone = digits and a.day >= right_now::date and a.status = 'pending') >= 3 then
    raise exception 'TOO_MANY';
  end if;

  -- The price and the length come from the table, not from what someone wrote in the chat.
  insert into public.appointments (service, price, minutes, day, starts_at, name, phone, by_claude)
  values (s.name, s.price, s.minutes, p_day, p_time, trim(p_name), digits, true)
  returning code into new_code;
  return new_code;
exception when exclusion_violation then
  raise exception 'TAKEN';
end;
$$;

-- Door 3: cancel an appointment with its code.
create function public.cancel_appointment(p_code text) returns table (service text, day date, starts_at time)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if not public.can_attend() then raise exception 'PERMISSION'; end if;
  return query update public.appointments a set status = 'cancelled'
    where a.code = upper(trim(p_code)) and a.status <> 'cancelled'
      and a.day + a.starts_at > now() at time zone 'America/Bogota'
    returning a.service, a.day, a.starts_at;
end;
$$;

grant execute on function public.is_owner(), public.can_attend(), public.busy_times(date),
  public.book_appointment(uuid, date, time, text, text), public.cancel_appointment(text) to anon, authenticated;
grant execute on function public.connect_app(text) to authenticated;
