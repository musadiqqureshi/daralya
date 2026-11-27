-- =====================================================================
-- Phase 2 + 4: batch origin & quality traceability, shelf-life alerts and
-- FIFO / FEFO picking, a public QR page per batch, reorder alerts with a
-- simple seasonal forecast, staff performance and sales-by-channel reports.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Traceability on every batch
-- ---------------------------------------------------------------------
alter table public.stock_batches
  add column origin text,                 -- e.g. "Madinah — Al-Awali"
  add column farm text,                   -- farm or grower
  add column harvest_season text,         -- e.g. "2026"
  add column packing_date date,
  add column storage_info text,           -- how this batch should be kept
  add column quality_status text not null default 'passed' check (quality_status in ('pending', 'passed', 'hold', 'rejected')),
  add column is_prepacked boolean not null default false,
  add column public_code text unique default substr(replace(gen_random_uuid()::text, '-', ''), 1, 10);
update public.stock_batches set public_code = substr(replace(gen_random_uuid()::text, '-', ''), 1, 10) where public_code is null;
alter table public.stock_batches alter column public_code set not null;
grant select (origin, farm, harvest_season, packing_date, storage_info, quality_status, is_prepacked, public_code) on public.stock_batches to authenticated;

create table public.quality_checks (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references public.stock_batches (id),
  checked_at timestamptz not null default now(),
  checked_by uuid default auth.uid(),
  result text not null check (result in ('passed', 'hold', 'rejected')),
  moisture_pct numeric(5, 2),
  size_grade text,
  notes text,
  photo_path text
);
create index quality_checks_batch_idx on public.quality_checks (batch_id, checked_at desc);
create trigger quality_checks_no_delete before delete on public.quality_checks for each row execute function app.prevent_delete();
alter table public.quality_checks enable row level security;
create policy quality_checks_read on public.quality_checks for select to authenticated using (app.has_perm('inventory.view'));

insert into public.permissions (code, module, label_en, label_ar) values
  ('inventory.quality', 'inventory', 'Record quality checks and batch origin', 'تسجيل فحوص الجودة ومصدر الدفعات')
on conflict (code) do nothing;
insert into public.role_permissions (role, permission)
select r::public.app_role, 'inventory.quality' from unnest(array['manager', 'warehouse']) r
on conflict do nothing;

-- p: { batch_id, origin?, farm?, harvest_season?, packing_date?, expiry_date?, storage_info?, is_prepacked? }
create or replace function public.batch_update_trace(p jsonb) returns void
language plpgsql security definer set search_path = public, app as $$
begin
  perform app.require_perm('inventory.quality');
  update public.stock_batches set
    origin = nullif(trim(p ->> 'origin'), ''),
    farm = nullif(trim(p ->> 'farm'), ''),
    harvest_season = nullif(trim(p ->> 'harvest_season'), ''),
    packing_date = nullif(p ->> 'packing_date', '')::date,
    expiry_date = nullif(p ->> 'expiry_date', '')::date,
    storage_info = nullif(trim(p ->> 'storage_info'), ''),
    is_prepacked = coalesce((p ->> 'is_prepacked')::boolean, is_prepacked)
  where id = (p ->> 'batch_id')::uuid;
  if not found then raise exception 'Batch not found.' using errcode = 'P0002'; end if;
  insert into public.audit_logs (user_id, action, table_name, record_id, new_data, reason)
  values (auth.uid(), 'update', 'stock_batches', p ->> 'batch_id', p, 'Traceability updated');
end $$;

-- a check sets the batch status; batches on hold / rejected are never picked for sale
create or replace function public.quality_check_add(p jsonb) returns uuid
language plpgsql security definer set search_path = public, app as $$
declare v_id uuid;
begin
  perform app.require_perm('inventory.quality');
  insert into public.quality_checks (batch_id, result, moisture_pct, size_grade, notes, photo_path)
  values ((p ->> 'batch_id')::uuid, p ->> 'result', nullif(p ->> 'moisture_pct', '')::numeric, nullif(trim(p ->> 'size_grade'), ''), nullif(trim(p ->> 'notes'), ''), nullif(p ->> 'photo_path', ''))
  returning id into v_id;
  update public.stock_batches set quality_status = p ->> 'result' where id = (p ->> 'batch_id')::uuid;
  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- FIFO / FEFO and shelf-life settings
-- ---------------------------------------------------------------------
alter table public.settings
  add column stock_picking text not null default 'fefo' check (stock_picking in ('fifo', 'fefo')),
  add column expiry_alert_days int not null default 30 check (expiry_alert_days between 1 and 365),
  add column reorder_lead_days int not null default 7 check (reorder_lead_days between 0 and 120),
  add column reorder_cover_days int not null default 30 check (reorder_cover_days between 1 and 365);

create or replace function app.consume_stock(
  p_product uuid, p_storage uuid, p_qty numeric, p_batch uuid,
  p_type public.movement_type, p_source_type text, p_source_id uuid, p_line_id uuid, p_date date, p_notes text default null
) returns numeric
language plpgsql as $$
declare
  v_remaining numeric := p_qty;
  v_take numeric;
  v_cost numeric := 0;
  v_allow boolean;
  v_name text;
  v_service boolean;
  v_fefo boolean := (select stock_picking = 'fefo' from public.settings where id = 1);
  v_last record;
  r record;
begin
  if p_qty is null or p_qty <= 0 then
    raise exception 'Quantity must be greater than zero.' using errcode = '22023';
  end if;
  select name_en, is_service into v_name, v_service from public.products where id = p_product for update;
  if v_name is null then
    raise exception 'Product not found.' using errcode = 'P0002';
  end if;
  if v_service then return 0; end if;

  -- FEFO: earliest best-before first (undated last), then FIFO. Held / rejected batches are skipped for sales.
  for r in
    select m.batch_id, sum(m.qty) as avail, b.unit_cost
    from public.stock_movements m
    join public.stock_batches b on b.id = m.batch_id
    where m.product_id = p_product and m.storage_id = p_storage and (p_batch is null or m.batch_id = p_batch)
      and (p_type <> 'sale' or b.quality_status in ('passed', 'pending') or p_batch is not null)
    group by m.batch_id, b.unit_cost, b.received_date, b.batch_no, b.expiry_date
    having sum(m.qty) > 0
    order by case when v_fefo then b.expiry_date end nulls last, b.received_date, b.batch_no
  loop
    exit when v_remaining <= 0;
    v_take := least(v_remaining, r.avail);
    insert into public.stock_movements (movement_date, product_id, batch_id, storage_id, qty, unit_cost, movement_type, source_type, source_id, source_line_id, notes)
    values (coalesce(p_date, app.today()), p_product, r.batch_id, p_storage, -v_take, r.unit_cost, p_type, p_source_type, p_source_id, p_line_id, p_notes);
    v_cost := v_cost + v_take * r.unit_cost;
    v_remaining := v_remaining - v_take;
  end loop;

  if v_remaining > 0 then
    select allow_negative_stock into v_allow from public.settings where id = 1;
    if not (v_allow and app.is_owner()) then
      raise exception 'Insufficient stock for % in the selected storage (short by %).', v_name, round(v_remaining, 3)
        using errcode = 'P0001';
    end if;
    select id, unit_cost into v_last from public.stock_batches
      where product_id = p_product and (p_batch is null or id = p_batch)
      order by received_date desc, batch_no desc limit 1;
    if v_last.id is null then
      raise exception 'No batch exists for % — record a purchase or opening stock first.', v_name using errcode = 'P0001';
    end if;
    insert into public.stock_movements (movement_date, product_id, batch_id, storage_id, qty, unit_cost, movement_type, source_type, source_id, source_line_id, notes)
    values (coalesce(p_date, app.today()), p_product, v_last.id, p_storage, -v_remaining, v_last.unit_cost, p_type, p_source_type, p_source_id, p_line_id,
      coalesce(p_notes || ' ', '') || '(owner-approved negative stock)');
    v_cost := v_cost + v_remaining * v_last.unit_cost;
  end if;
  return round(v_cost, 2);
end $$;

-- batches running out of shelf life (with stock left)
create or replace function public.shelf_life_alerts() returns table (
  batch_id uuid, batch_no text, product_id uuid, name_en text, name_ar text, expiry_date date, days_left int, qty numeric, quality_status text)
language sql stable security definer set search_path = public, app as $$
  select b.id, b.batch_no, b.product_id, p.name_en, p.name_ar, b.expiry_date, (b.expiry_date - app.today())::int, round(sum(m.qty), 3), b.quality_status
  from public.stock_batches b
  join public.products p on p.id = b.product_id
  join public.stock_movements m on m.batch_id = b.id
  where app.has_perm('inventory.view') and b.expiry_date is not null
    and b.expiry_date <= app.today() + (select expiry_alert_days from public.settings where id = 1)
  group by b.id, p.name_en, p.name_ar
  having sum(m.qty) > 0
  order by b.expiry_date
$$;

-- ---------------------------------------------------------------------
-- Public product information behind the QR on each pack (no costs)
-- ---------------------------------------------------------------------
create view public.v_public_batches as
select b.public_code, b.batch_no, p.slug, p.name_en, p.name_ar, p.variety, p.grade, b.origin, b.farm, b.harvest_season,
  b.received_date, b.packing_date, b.expiry_date, b.quality_status, b.is_prepacked,
  coalesce(b.storage_info, 'Keep in an airtight container in a cool, dry place. Refrigerate to keep soft for months; freeze for up to a year.') as storage_info,
  (select max(checked_at) from public.quality_checks q where q.batch_id = b.id and q.result = 'passed') as last_check
from public.stock_batches b
join public.products p on p.id = b.product_id
where p.is_active and not p.is_service;
grant select on public.v_public_batches to anon, authenticated;

-- ---------------------------------------------------------------------
-- Reorder alerts and a simple seasonal forecast (manager approves purchases)
-- daily rate = blend of the last 30 days and the same 30 days last year
-- (Ramadan / season), suggested = cover for lead time + cover days − on hand.
-- ---------------------------------------------------------------------
create or replace function public.reorder_forecast() returns table (
  product_id uuid, sku text, name_en text, name_ar text, unit public.product_unit, on_hand numeric, min_stock numeric,
  sold_30 numeric, sold_90 numeric, sold_ly_next_30 numeric, daily_rate numeric, days_cover numeric, suggested_qty numeric,
  below_min boolean, last_supplier_id uuid, last_supplier text, last_cost numeric)
language plpgsql stable security definer set search_path = public, app as $$
declare
  st public.settings;
  v_cost boolean := app.has_perm('products.view_cost');
begin
  if not (app.has_perm('inventory.view') or app.has_perm('purchases.view')) then raise exception 'Permission denied: inventory.view' using errcode = '42501'; end if;
  select * into st from public.settings where id = 1;
  return query
  with sold as (
    select si.product_id,
      sum(case when s.sale_date > app.today() - 30 then si.qty - si.returned_qty else 0 end) as s30,
      sum(case when s.sale_date > app.today() - 90 then si.qty - si.returned_qty else 0 end) as s90,
      sum(case when s.sale_date between app.today() - 365 and app.today() - 335 then si.qty - si.returned_qty else 0 end) as ly
    from public.sales s join public.sale_items si on si.sale_id = s.id
    where s.status = 'posted' and s.sale_date > app.today() - 366
    group by si.product_id
  ), hand as (
    select m.product_id, sum(m.qty) as q from public.stock_movements m group by m.product_id
  ), lastp as (
    select distinct on (pi.product_id) pi.product_id, pu.supplier_id, su.name, pi.unit_price
    from public.purchase_items pi join public.purchases pu on pu.id = pi.purchase_id join public.suppliers su on su.id = pu.supplier_id
    where pu.status = 'posted' order by pi.product_id, pu.purchase_date desc
  ), calc as (
    select p.id, p.sku, p.name_en, p.name_ar, p.unit, coalesce(h.q, 0) as on_hand, p.min_stock,
      coalesce(sd.s30, 0) as s30, coalesce(sd.s90, 0) as s90, coalesce(sd.ly, 0) as ly,
      round(case when coalesce(sd.ly, 0) > 0 then 0.6 * coalesce(sd.s30, 0) / 30 + 0.4 * sd.ly / 30
                 else greatest(coalesce(sd.s30, 0) / 30, coalesce(sd.s90, 0) / 90) end, 4) as rate,
      lp.supplier_id, lp.name as sname, lp.unit_price
    from public.products p
    left join sold sd on sd.product_id = p.id
    left join hand h on h.product_id = p.id
    left join lastp lp on lp.product_id = p.id
    where p.is_active and not p.is_service
  )
  select c.id, c.sku, c.name_en, c.name_ar, c.unit, round(c.on_hand, 3), c.min_stock, round(c.s30, 3), round(c.s90, 3), round(c.ly, 3), c.rate,
    case when c.rate > 0 then round(c.on_hand / c.rate, 1) end,
    greatest(round(c.rate * (st.reorder_lead_days + st.reorder_cover_days) + c.min_stock - c.on_hand, 0), 0),
    c.on_hand <= c.min_stock and c.min_stock > 0,
    c.supplier_id, c.sname, case when v_cost then c.unit_price end
  from calc c
  where c.rate > 0 or c.min_stock > 0
  order by (c.on_hand <= c.min_stock and c.min_stock > 0) desc, case when c.rate > 0 then c.on_hand / c.rate end nulls last;
end $$;

-- ---------------------------------------------------------------------
-- Staff performance (cashier) and sales by channel / payment method
-- ---------------------------------------------------------------------
create or replace function public.report_staff(p_start date, p_end date) returns table (
  user_id uuid, full_name text, invoices bigint, net_sales numeric, avg_basket numeric, discounts numeric, returns numeric,
  approvals bigint, counter bigint, online bigint, cash numeric, card numeric, digital numeric, credit numeric)
language plpgsql stable security definer set search_path = public, app as $$
begin
  perform app.require_perm('reports.view');
  perform app.require_perm('sales.view_all');
  return query
  with s as (
    select * from public.sales where status = 'posted' and sale_date between p_start and p_end
  ), pay as (
    select s.created_by, pm.code, sum(pa.amount) as amt
    from s join public.payment_allocations pa on pa.doc_type = 'sale' and pa.doc_id = s.id
    join public.payments py on py.id = pa.payment_id and py.status <> 'cancelled'
    join public.payment_methods pm on pm.id = py.method_id
    group by s.created_by, pm.code
  )
  select pr.id, pr.full_name, count(s.id), round(sum(s.taxable_amount), 2), round(avg(s.total), 2), round(sum(s.discount_amount), 2),
    round(sum(s.returned_total), 2),
    (select count(*) from public.approvals a where a.requested_by = pr.id and a.created_at::date between p_start and p_end),
    count(*) filter (where s.channel = 'counter'), count(*) filter (where s.channel = 'online'),
    coalesce((select sum(amt) from pay where pay.created_by = pr.id and code = 'cash'), 0),
    coalesce((select sum(amt) from pay where pay.created_by = pr.id and code = 'card'), 0),
    coalesce((select sum(amt) from pay where pay.created_by = pr.id and code not in ('cash', 'card')), 0),
    round(sum(s.total - s.returned_total - s.paid_total), 2)
  from s join public.profiles pr on pr.id = s.created_by
  group by pr.id, pr.full_name
  order by 4 desc;
end $$;

create or replace function public.report_channels(p_start date, p_end date) returns table (
  channel text, invoices bigint, net_sales numeric, vat numeric, total numeric, paid numeric, outstanding numeric)
language plpgsql stable security definer set search_path = public, app as $$
begin
  perform app.require_perm('reports.view');
  perform app.require_perm('sales.view_all');
  return query
  select s.channel, count(*), round(sum(s.taxable_amount), 2), round(sum(s.vat_amount), 2), round(sum(s.total - s.returned_total), 2),
    round(sum(s.paid_total), 2), round(sum(greatest(s.total - s.returned_total - s.paid_total, 0)), 2)
  from public.sales s where s.status = 'posted' and s.sale_date between p_start and p_end
  group by s.channel order by 3 desc;
end $$;

revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;
revoke execute on all functions in schema app from public, anon;
grant execute on all functions in schema app to authenticated, service_role;
grant execute on function app.has_perm(text), app.is_staff(), app.my_driver_id(), app.today(), app.tz() to anon;
grant execute on function app.shop_available(uuid), app.shop_storages() to anon;
revoke execute on function app.sale_create_base(jsonb), app.sale_return_create_base(jsonb), app.sale_cancel_base(uuid, text),
  app.use_approval(uuid, text), app.use_approvals(jsonb) from authenticated;
revoke execute on function public.shop_place_order(jsonb), public.shop_quote(jsonb), public.shop_track(text, text) from authenticated;
