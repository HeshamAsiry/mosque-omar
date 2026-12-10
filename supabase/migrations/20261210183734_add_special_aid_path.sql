alter table public.cases
  add column if not exists aid_category text not null default 'regular';

alter table public.amount_rules
  add column if not exists aid_category text not null default 'regular';

do $$
begin
  if not exists (select 1 from pg_constraint where conname='cases_aid_category_check' and conrelid='public.cases'::regclass) then
    alter table public.cases add constraint cases_aid_category_check check (aid_category in ('regular','special'));
  end if;
  if not exists (select 1 from pg_constraint where conname='cases_orphan_aid_category_check' and conrelid='public.cases'::regclass) then
    alter table public.cases add constraint cases_orphan_aid_category_check check (case_type='aid' or aid_category='regular');
  end if;
  if not exists (select 1 from pg_constraint where conname='amount_rules_aid_category_check' and conrelid='public.amount_rules'::regclass) then
    alter table public.amount_rules add constraint amount_rules_aid_category_check check (aid_category in ('regular','special'));
  end if;
  if not exists (select 1 from pg_constraint where conname='amount_rules_orphan_aid_category_check' and conrelid='public.amount_rules'::regclass) then
    alter table public.amount_rules add constraint amount_rules_orphan_aid_category_check check (case_type='aid' or aid_category='regular');
  end if;
end $$;

create unique index if not exists amount_rules_one_active_aid_category
  on public.amount_rules(aid_category)
  where case_type='aid' and is_active=true;
create index if not exists cases_aid_category_status_idx
  on public.cases(aid_category,status)
  where case_type='aid';

create or replace function public.set_monthly_payment_paid(
  p_case_id uuid, p_month date, p_paid boolean
)
returns jsonb language plpgsql security definer set search_path=public as $function$
declare
  case_record public.cases%rowtype;
  mp public.monthly_payments%rowtype;
  current_user_id uuid := auth.uid();
  eligible_child_count integer := 0;
  configured_base numeric := 0;
  base numeric := 0;
  extra numeric := 0;
  approved_external numeric := 0;
  consumed_external numeric := 0;
  expense_id uuid;
  balance numeric := 0;
begin
  if current_user_id is null then raise exception 'يجب تسجيل الدخول أولًا'; end if;
  select * into case_record from public.cases where id=p_case_id;
  if not found then raise exception 'الحالة غير موجودة'; end if;

  select count(*) into eligible_child_count
  from public.children ch
  where ch.case_id=p_case_id
    and (ch.gender='female' or ch.birth_date+interval '18 years'>date_trunc('month',p_month)::date);

  select r.amount into configured_base
  from public.amount_rules r
  where r.is_active=true and r.case_type=case_record.case_type
    and (
      (case_record.case_type='aid'
        and coalesce(r.aid_category,'regular')=coalesce(case_record.aid_category,'regular')
        and (r.child_count is null or r.child_count=0))
      or
      (case_record.case_type='orphan_sponsorship' and r.child_count=eligible_child_count)
    )
  order by r.child_count desc nulls last
  limit 1;

  select * into mp
  from public.monthly_payments
  where case_id=p_case_id and month=date_trunc('month',p_month)::date
  for update;

  if not found then
    insert into public.monthly_payments(
      case_id,month,paid,base_amount,extra_amount,total_amount,amount,
      external_approved_amount,external_consumed_amount,updated_at
    )
    values(
      p_case_id,date_trunc('month',p_month)::date,false,
      coalesce(configured_base,0),0,coalesce(configured_base,0),coalesce(configured_base,0),
      0,0,now()
    ) returning * into mp;
  end if;

  base:=greatest(0,coalesce(nullif(mp.base_amount,0),configured_base,nullif(mp.amount,0),0));
  extra:=greatest(0,coalesce(mp.extra_amount,0));
  approved_external:=greatest(0,coalesce(mp.external_approved_amount,0));
  consumed_external:=greatest(0,coalesce(mp.external_consumed_amount,0));

  update public.monthly_payments
  set base_amount=base,extra_amount=extra,total_amount=base+extra,amount=base+extra,updated_at=now()
  where id=mp.id;

  if p_paid and not coalesce(mp.paid,false) then
    if approved_external-consumed_external<extra then
      raise exception 'المبلغ الخارجي المعتمد المتبقي لا يكفي لتغطية المبلغ الإضافي لهذه الحالة';
    end if;
    select coalesce(sum(case when transaction_type='income' then amount else -amount end),0)
    into balance from public.fund_transactions where fund_type='donation';
    if balance<base then
      raise exception 'الرصيد المتاح في صندوق التبرعات لا يكفي لصرف هذه الحالة';
    end if;

    insert into public.fund_transactions(
      transaction_date,fund_type,transaction_type,amount,description,created_by,monthly_payment_id
    )
    values(
      date_trunc('month',p_month)::date,'donation','expense',base,
      'صرف المبلغ الأساسي الشهري — '||p_case_id::text,current_user_id,mp.id
    ) returning id into expense_id;

    update public.monthly_payments
    set paid=true,paid_at=now(),paid_by=current_user_id,updated_at=now(),
        amount=base+extra,total_amount=base+extra,
        external_consumed_amount=consumed_external+extra
    where id=mp.id;

  elsif not p_paid and coalesce(mp.paid,false) then
    delete from public.fund_transactions
    where monthly_payment_id=mp.id and fund_type='donation' and transaction_type='expense';

    update public.monthly_payments
    set paid=false,paid_at=null,paid_by=null,updated_at=now(),
        amount=base+extra,total_amount=base+extra,
        external_consumed_amount=greatest(0,consumed_external-extra)
    where id=mp.id;
  end if;

  insert into public.audit_logs(user_id,action,entity_type,entity_id,details)
  values(
    current_user_id,
    case when p_paid then 'payment_marked' else 'payment_unmarked' end,
    'monthly_payment',mp.id,
    jsonb_build_object(
      'case_id',p_case_id,'month',date_trunc('month',p_month)::date,
      'base_amount',base,'extra_amount',extra,
      'external_approved_amount',approved_external,
      'external_consumed_amount',
        case when p_paid then consumed_external+extra else greatest(0,consumed_external-extra) end,
      'aid_category',case_record.aid_category,'paid',p_paid
    )
  );

  return jsonb_build_object(
    'monthly_payment_id',mp.id,'base_amount',base,'extra_amount',extra,
    'total_amount',base+extra,'external_approved_amount',approved_external,
    'external_consumed_amount',
      case when p_paid then consumed_external+extra else greatest(0,consumed_external-extra) end,
    'external_remaining',
      greatest(0,approved_external-(case when p_paid then consumed_external+extra else greatest(0,consumed_external-extra) end)),
    'paid',p_paid
  );
end;
$function$;

create or replace function public.approve_external_distribution(p_distribution_id uuid)
returns jsonb language plpgsql security definer set search_path=public as $function$
declare
  d public.external_distributions%rowtype;
  tx_id uuid;
  remainder_tx_id uuid;
  current_user_id uuid:=auth.uid();
  target_month date;
  item record;
  mp public.monthly_payments%rowtype;
  configured_base numeric:=0;
  base numeric:=0;
  extra numeric:=0;
  total numeric:=0;
  eligible_child_count integer:=0;
  external_balance numeric:=0;
begin
  if current_user_id is null then raise exception 'يجب تسجيل الدخول أولًا'; end if;
  select * into d from public.external_distributions where id=p_distribution_id for update;
  if not found then raise exception 'التوزيع غير موجود'; end if;
  if coalesce(d.status,'draft')='approved' then raise exception 'تم اعتماد هذا التوزيع من قبل'; end if;
  if coalesce(d.status,'draft')<>'draft' then raise exception 'لا يمكن اعتماد هذا التوزيع في حالته الحالية'; end if;
  if coalesce(d.source_amount,0)<=0 or coalesce(d.distributed_amount,0)<=0 then raise exception 'لا يوجد مبلغ صالح للتوزيع'; end if;
  if coalesce(d.remainder,0)<0 or round(coalesce(d.distributed_amount,0)+coalesce(d.remainder,0),2)<>round(coalesce(d.source_amount,0),2) then
    raise exception 'تفاصيل التوزيع لا تتطابق مع المبلغ المصدر';
  end if;

  target_month:=date_trunc('month',d.distribution_date)::date;
  select coalesce(sum(case when transaction_type='income' then amount else -amount end),0)
  into external_balance from public.fund_transactions where fund_type='external';
  if external_balance<d.source_amount then raise exception 'الرصيد الخارجي لا يكفي لاعتماد هذا التوزيع'; end if;

  insert into public.fund_transactions(
    transaction_date,fund_type,transaction_type,amount,description,created_by,external_distribution_id
  )
  values(
    d.distribution_date,'external','expense',d.source_amount,
    'تسوية مبلغ توزيع خارجي رقم '||left(d.id::text,8),current_user_id,d.id
  ) returning id into tx_id;

  if coalesce(d.remainder,0)>0 then
    insert into public.fund_transactions(
      transaction_date,fund_type,transaction_type,amount,description,created_by,external_distribution_id
    )
    values(
      d.distribution_date,'donation','income',d.remainder,
      'المبلغ المتبقي من توزيع خارجي رقم '||left(d.id::text,8),current_user_id,d.id
    ) returning id into remainder_tx_id;
  end if;

  for item in select edi.* from public.external_distribution_items edi where edi.distribution_id=d.id loop
    insert into public.external_distribution_payment_items(distribution_id,distribution_item_id,case_id,month,amount)
    values(d.id,item.id,item.case_id,target_month,item.amount)
    on conflict(distribution_item_id) do nothing;

    select * into mp
    from public.monthly_payments
    where case_id=item.case_id and month=target_month
    for update;

    select count(*) into eligible_child_count
    from public.children ch
    where ch.case_id=item.case_id
      and (ch.gender='female' or ch.birth_date+interval '18 years'>target_month);

    configured_base:=0;
    select r.amount into configured_base
    from public.amount_rules r
    join public.cases c on c.case_type=r.case_type
    where c.id=item.case_id and r.is_active=true
      and (
        (c.case_type='aid'
          and coalesce(r.aid_category,'regular')=coalesce(c.aid_category,'regular')
          and (r.child_count is null or r.child_count=0))
        or
        (c.case_type='orphan_sponsorship' and r.child_count=eligible_child_count)
      )
    order by r.child_count desc nulls last
    limit 1;

    if mp.id is null then
      base:=coalesce(configured_base,0);
      extra:=item.amount;
      total:=base+extra;
      insert into public.monthly_payments(
        case_id,month,paid,paid_at,paid_by,updated_at,amount,
        base_amount,extra_amount,total_amount,external_approved_amount,external_consumed_amount
      )
      values(item.case_id,target_month,false,null,null,now(),total,base,extra,total,item.amount,0);
    else
      base:=greatest(0,coalesce(nullif(mp.base_amount,0),configured_base,nullif(mp.amount,0),0));
      extra:=coalesce(mp.extra_amount,0)+item.amount;
      total:=base+extra;
      update public.monthly_payments
      set base_amount=base,extra_amount=extra,total_amount=total,
          amount=case when coalesce(paid,false) then total else coalesce(amount,base) end,
          external_approved_amount=coalesce(external_approved_amount,0)+item.amount,
          updated_at=now()
      where id=mp.id;
    end if;
  end loop;

  update public.external_distributions
  set status='approved',approved_at=now(),approved_by=current_user_id,fund_transaction_id=tx_id
  where id=d.id;

  insert into public.audit_logs(user_id,action,entity_type,entity_id,details)
  values(
    current_user_id,'external_distribution_approved','external_distribution',d.id,
    jsonb_build_object(
      'source_amount',d.source_amount,'distributed_amount',d.distributed_amount,'remainder',d.remainder,
      'month',target_month,'external_fund_transaction_id',tx_id,
      'remainder_donation_transaction_id',remainder_tx_id,
      'remainder_transferred_to_donation_fund',true,
      'payments_not_marked_as_paid',true,'monthly_base_untouched',true
    )
  );

  return jsonb_build_object(
    'distribution_id',d.id,'fund_transaction_id',tx_id,'remainder_transaction_id',remainder_tx_id,
    'month',target_month,'source_amount',d.source_amount,'distributed_amount',d.distributed_amount,
    'remainder',d.remainder,'payments_not_marked_as_paid',true,'monthly_base_untouched',true
  );
end;
$function$;

revoke all on function public.set_monthly_payment_paid(uuid,date,boolean) from public,anon;
grant execute on function public.set_monthly_payment_paid(uuid,date,boolean) to authenticated;
revoke all on function public.approve_external_distribution(uuid) from public,anon;
grant execute on function public.approve_external_distribution(uuid) to authenticated;
