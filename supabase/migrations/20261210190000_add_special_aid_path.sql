alter table public.cases add column if not exists aid_category text not null default 'regular';
alter table public.amount_rules add column if not exists aid_category text not null default 'regular';
do $$ begin
  if not exists(select 1 from pg_constraint where conname='cases_aid_category_check' and conrelid='public.cases'::regclass) then alter table public.cases add constraint cases_aid_category_check check(aid_category in ('regular','special')); end if;
  if not exists(select 1 from pg_constraint where conname='cases_orphan_aid_category_check' and conrelid='public.cases'::regclass) then alter table public.cases add constraint cases_orphan_aid_category_check check(case_type='aid' or aid_category='regular'); end if;
  if not exists(select 1 from pg_constraint where conname='amount_rules_aid_category_check' and conrelid='public.amount_rules'::regclass) then alter table public.amount_rules add constraint amount_rules_aid_category_check check(aid_category in ('regular','special')); end if;
  if not exists(select 1 from pg_constraint where conname='amount_rules_orphan_aid_category_check' and conrelid='public.amount_rules'::regclass) then alter table public.amount_rules add constraint amount_rules_orphan_aid_category_check check(case_type='aid' or aid_category='regular'); end if;
end $$;
create unique index if not exists amount_rules_one_active_aid_category on public.amount_rules(aid_category) where case_type='aid' and is_active=true;
create index if not exists cases_aid_category_status_idx on public.cases(aid_category,status) where case_type='aid';
-- RPC updates for category-aware payments and external distributions are maintained by the applied add_special_aid_path migration.