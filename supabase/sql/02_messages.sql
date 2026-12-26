-- Step 6: conversations and messages.
-- Paste all of this text in Supabase → SQL Editor → Run. Run it only once.

create table public.conversations (
  id                uuid primary key default gen_random_uuid(),
  -- Who is writing. WhatsApp can hide the phone, so the person is known by the code Meta gives.
  contact           text not null unique,
  phone             text not null default '',
  name              text not null default '',
  channel           text not null default 'whatsapp' check (channel in ('whatsapp', 'practice')),
  attended_by       text not null default 'assistant' check (attended_by in ('assistant', 'person')),
  notice            text not null default '',
  last_text         text not null default '',
  last_from         text not null default 'customer',
  last_at           timestamptz not null default now(),
  last_customer_at  timestamptz,
  busy_until        timestamptz
);

create table public.messages (
  id            bigint generated always as identity primary key,
  conversation  uuid not null references public.conversations (id) on delete cascade,
  sender        text not null check (sender in ('customer', 'assistant', 'owner')),
  body          text not null check (length(body) between 1 and 4096),
  steps         jsonb not null default '[]',
  -- The code Meta gives to each message. It is unique: if Meta delivers it twice, it is saved once.
  meta_id       text unique,
  error         text not null default '',
  created_at    timestamptz not null default now()
);
create index messages_in_order on public.messages (conversation, id);

-- Permissions: only the owner reads the messages, and can only change who attends and clear the notice.
revoke all on public.conversations, public.messages from anon, authenticated;
grant select on public.conversations, public.messages to authenticated;
grant update (attended_by, notice) on public.conversations to authenticated;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
create policy "read conversations" on public.conversations for select to authenticated using ((select public.is_owner()));
create policy "change who attends" on public.conversations for update to authenticated using ((select public.is_owner())) with check ((select public.is_owner()));
create policy "read messages" on public.messages for select to authenticated using ((select public.is_owner()));

-- Every new message updates the summary of its conversation.
create function public.summarize_conversation() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.conversations set
    last_text = left(new.body, 120), last_from = new.sender, last_at = new.created_at,
    last_customer_at = case when new.sender = 'customer' then new.created_at else last_customer_at end
  where id = new.conversation;
  return new;
end;
$$;
create trigger on_message_arrived after insert on public.messages
  for each row execute function public.summarize_conversation();

-- 1. A message arrives. If it had already arrived, it returns nothing.
create function public.receive_message(p_contact text, p_phone text, p_name text, p_text text, p_channel text, p_meta_id text)
returns table (conversation uuid, message bigint)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  chat uuid;
begin
  if not public.can_attend() then raise exception 'PERMISSION'; end if;
  insert into public.conversations as c (contact, phone, name, channel)
  values (p_contact, regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), left(trim(coalesce(p_name, '')), 60), p_channel)
  on conflict (contact) do update set
    phone = coalesce(nullif(excluded.phone, ''), c.phone),
    name = coalesce(nullif(excluded.name, ''), c.name)
  returning c.id into chat;
  return query insert into public.messages (conversation, sender, body, meta_id)
    values (chat, 'customer', left(p_text, 4096), p_meta_id)
    on conflict (meta_id) do nothing
    returning messages.conversation, messages.id;
end;
$$;

-- Limits per day: every answer of the assistant costs money, and anyone can write.
create table public.replies_per_day (day date primary key, total int not null default 0);
revoke all on public.replies_per_day from anon, authenticated;
alter table public.replies_per_day enable row level security;

-- 2. The assistant asks for the turn. It gets it if it is its turn to attend, if nobody else is answering now
--    and if that is the last message. That way, three messages in a row get a single answer.
create function public.take_turn(p_conversation uuid, p_message bigint) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  total_limit constant int := 300;
  chat_limit constant int := 40;
  today constant date := (now() at time zone 'America/Bogota')::date;
  so_far int;
begin
  if not public.can_attend() then raise exception 'PERMISSION'; end if;
  update public.conversations c set busy_until = now() + interval '60 seconds', notice = ''
  where c.id = p_conversation and c.attended_by = 'assistant' and coalesce(c.busy_until, now()) <= now()
    and p_message = (select max(m.id) from public.messages m where m.conversation = c.id and m.sender = 'customer');
  if not found then return false; end if;

  if (select count(*) from public.messages m where m.conversation = p_conversation and m.sender = 'assistant'
      and (m.created_at at time zone 'America/Bogota')::date = today) >= chat_limit then
    raise exception 'LIMIT';
  end if;
  insert into public.replies_per_day as r (day, total) values (today, 1)
  on conflict (day) do update set total = r.total + 1 where r.total < total_limit
  returning total into so_far;
  if so_far is null then raise exception 'LIMIT'; end if;
  return true;
end;
$$;

-- 3. The last 20 messages, from the oldest to the newest.
create function public.history(p_conversation uuid) returns table (sender text, body text)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if not public.can_attend() then raise exception 'PERMISSION'; end if;
  return query select u.sender, u.body from (
    select m.id, m.sender, m.body from public.messages m where m.conversation = p_conversation order by m.id desc limit 20
  ) u order by u.id;
end;
$$;

-- 4. Saves the assistant's answer before sending it. If the owner took the conversation in the meantime,
--    it does not save it. The goodbye is saved, because the assistant writes it right after handing over the conversation.
create function public.save_reply(p_conversation uuid, p_text text, p_steps jsonb, p_goodbye boolean) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  new_id bigint;
begin
  if not public.can_attend() then raise exception 'PERMISSION'; end if;
  insert into public.messages (conversation, sender, body, steps)
  select c.id, 'assistant', left(p_text, 4096), p_steps from public.conversations c
  where c.id = p_conversation and (p_goodbye or c.attended_by = 'assistant')
  returning id into new_id;
  return new_id;
end;
$$;

-- 5. Gives the turn back. If another message arrived while it was answering, it says which.
create function public.release_turn(p_conversation uuid, p_message bigint, p_notice text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  other bigint;
begin
  if not public.can_attend() then raise exception 'PERMISSION'; end if;
  update public.conversations set busy_until = null, notice = coalesce(p_notice, notice) where id = p_conversation;
  select max(m.id) into other from public.messages m
  where m.conversation = p_conversation and m.sender = 'customer' and m.id > p_message;
  return other;
end;
$$;

-- 6. Notes whether the message went out or why it failed.
create function public.note_delivery(p_message bigint, p_meta_id text, p_error text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.can_attend() then raise exception 'PERMISSION'; end if;
  update public.messages set meta_id = coalesce(p_meta_id, meta_id), error = coalesce(p_error, '')
  where sender <> 'customer' and (id = p_message or (p_message is null and meta_id = p_meta_id));
end;
$$;

-- The owner answers by hand. WhatsApp only lets you write freely during the 24 hours
-- after the customer's last message.
create function public.reply_by_hand(p_conversation uuid, p_text text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  new_id bigint;
begin
  if not public.is_owner() then raise exception 'PERMISSION'; end if;
  insert into public.messages (conversation, sender, body)
  select c.id, 'owner', trim(p_text) from public.conversations c
  where c.id = p_conversation and c.last_customer_at > now() - interval '24 hours'
  returning id into new_id;
  if new_id is null then raise exception 'WINDOW'; end if;
  update public.conversations set notice = '' where id = p_conversation;
  return new_id;
end;
$$;

grant execute on function public.receive_message(text, text, text, text, text, text), public.take_turn(uuid, bigint),
  public.history(uuid), public.save_reply(uuid, text, jsonb, boolean), public.release_turn(uuid, bigint, text),
  public.note_delivery(bigint, text, text) to anon, authenticated;
grant execute on function public.reply_by_hand(uuid, text) to authenticated;
