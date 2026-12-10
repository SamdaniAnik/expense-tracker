-- Add the Sumaiya Gift list alongside Biyer / Babur.
-- Run this once in the Supabase SQL Editor.

alter table public.gift_entries drop constraint if exists gift_entries_list_check;
alter table public.gift_entries
  add constraint gift_entries_list_check check (list in ('biyer', 'babur', 'sumaiya'));
