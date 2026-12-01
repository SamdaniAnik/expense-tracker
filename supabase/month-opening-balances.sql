-- Per-month, per-account beginning balance overrides.
-- Run in Supabase SQL editor.

create table if not exists public.month_opening_balances (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  month text not null check (month ~ '^\d{4}-\d{2}$'),
  account_id uuid not null references public.accounts (id) on delete cascade,
  balance numeric(14, 2) not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, month, account_id)
);

create index if not exists month_opening_balances_user_month_idx
  on public.month_opening_balances (user_id, month);

alter table public.month_opening_balances enable row level security;

drop policy if exists "month_opening_balances_owner" on public.month_opening_balances;
create policy "month_opening_balances_owner" on public.month_opening_balances
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop trigger if exists month_opening_balances_touch on public.month_opening_balances;
create trigger month_opening_balances_touch
  before update on public.month_opening_balances
  for each row execute function public.touch_updated_at();

