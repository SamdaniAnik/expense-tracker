-- Loans ↔ transactions link.
-- Loan creation and every repayment/collection is recorded as an income or
-- expense transaction on a chosen account (cash, bank, mobile wallet).
-- debt_id ties those transactions back to the loan so its history can be shown
-- and removed together with the loan.

alter table public.transactions
  add column if not exists debt_id uuid references public.debts (id) on delete set null;

create index if not exists transactions_debt_idx
  on public.transactions (debt_id)
  where debt_id is not null;
