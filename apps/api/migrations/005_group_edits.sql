-- A deleted group keeps its ledger. Every query that serves a group skips it.
alter table groups add column deleted_at timestamptz;
-- An edit is a reversal of the old expense plus a new expense that points back to it.
alter table entries add column edit_of uuid unique references entries;
alter table entries add constraint entries_edit_is_expense check (edit_of is null or kind = 'expense');
