-- Allow recording expenses paid out of gift money on the Biyer / Babur gift lists.
-- Run this once in the Supabase SQL Editor.

alter table public.gift_entries drop constraint if exists gift_entries_kind_check;
alter table public.gift_entries
  add constraint gift_entries_kind_check check (kind in ('gift', 'meta', 'expense'));
