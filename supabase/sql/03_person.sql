-- Step 9: the assistant hands the conversation to a person.
-- Paste all of this text in Supabase → SQL Editor → Run. Run it only once.

create function public.hand_to_person(p_conversation uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.can_attend() then raise exception 'PERMISSION'; end if;
  update public.conversations set attended_by = 'person', notice = left('Needs you: ' || trim(p_reason), 200)
  where id = p_conversation;
end;
$$;
grant execute on function public.hand_to_person(uuid, text) to anon, authenticated;
