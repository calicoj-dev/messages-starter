-- Step 10: the appointments of the person who is writing.
-- Paste all of this text in Supabase → SQL Editor → Run. Run it only once.
-- The phone comes from the conversation, which WhatsApp gave. It does not come from what the person writes:
-- that way nobody can see another person's appointments by giving their number.

create function public.appointments_of(p_conversation uuid)
returns table (code text, service text, day date, starts_at time, status text)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if not public.can_attend() then raise exception 'PERMISSION'; end if;
  return query select c.code, c.service, c.day, c.starts_at, c.status
    from public.appointments c join public.conversations v on v.id = p_conversation
    where length(v.phone) >= 10 and length(c.phone) >= 10
      -- The last 10 digits are compared: WhatsApp adds the 57 and by hand almost nobody writes it.
      and right(c.phone, 10) = right(v.phone, 10)
      and c.status <> 'cancelled' and c.day + c.starts_at > now() at time zone 'America/Bogota'
    order by c.day, c.starts_at limit 5;
end;
$$;
grant execute on function public.appointments_of(uuid) to anon, authenticated;
