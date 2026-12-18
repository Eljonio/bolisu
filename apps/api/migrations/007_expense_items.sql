-- The lines of a bill split by them: [{title, amount, memberIds}]. The postings stay the truth;
-- the lines let people see and edit how the bill was split.
alter table entries add column items jsonb;
alter table entries add constraint entries_items_are_expense check (items is null or kind = 'expense');
