-- =====================================================================
-- Phase 3 + 4 commerce: online store (weights, gift boxes, COD / bank
-- transfer checkout, tracking), promotions & coupons with stacking rules,
-- loyalty points and Silver / Gold / VIP membership tiers.
--
-- Online and counter sales share one stock: an online order reserves stock
-- while pending and becomes a normal sale (FIFO stock, ledger) when staff
-- confirm it.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Service items (delivery charge, gift packaging, greeting cards): sold on
-- invoices but carry no stock.
-- ---------------------------------------------------------------------
alter table public.products add column is_service boolean not null default false;
alter table public.products add column is_online boolean not null default true;
grant select (is_service, is_online) on public.products to authenticated;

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
  v_last record;
  r record;
begin
  if p_qty is null or p_qty <= 0 then
    raise exception 'Quantity must be greater than zero.' using errcode = '22023';
  end if;
  -- serialise all stock changes for this product
  select name_en, is_service into v_name, v_service from public.products where id = p_product for update;
  if v_name is null then
    raise exception 'Product not found.' using errcode = 'P0002';
  end if;
  if v_service then return 0; end if;

  for r in
    select m.batch_id, sum(m.qty) as avail, b.unit_cost
    from public.stock_movements m
    join public.stock_batches b on b.id = m.batch_id
    where m.product_id = p_product and m.storage_id = p_storage and (p_batch is null or m.batch_id = p_batch)
    group by m.batch_id, b.unit_cost, b.received_date, b.batch_no
    having sum(m.qty) > 0
    order by b.received_date, b.batch_no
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

create or replace function app.add_stock(
  p_product uuid, p_batch uuid, p_storage uuid, p_qty numeric, p_unit_cost numeric,
  p_type public.movement_type, p_source_type text, p_source_id uuid, p_line_id uuid, p_date date, p_notes text default null
) returns void
language plpgsql as $$
begin
  if p_qty <= 0 then
    raise exception 'Quantity must be greater than zero.' using errcode = '22023';
  end if;
  if (select is_service from public.products where id = p_product) then return; end if;
  insert into public.stock_movements (movement_date, product_id, batch_id, storage_id, qty, unit_cost, movement_type, source_type, source_id, source_line_id, notes)
  values (coalesce(p_date, app.today()), p_product, p_batch, p_storage, p_qty, coalesce(p_unit_cost, 0), p_type, p_source_type, p_source_id, p_line_id, p_notes);
end $$;

insert into public.products (slug, name_en, name_ar, variety, unit, weight_kg, selling_price, is_service, is_online, is_published)
values ('delivery-charge', 'Delivery charge', 'رسوم التوصيل', 'Service', 'piece', 0.001, 0, true, false, false),
       ('greeting-card', 'Greeting card', 'بطاقة إهداء', 'Service', 'piece', 0.001, 5, true, false, false)
on conflict (slug) do nothing;

-- ---------------------------------------------------------------------
-- Store, loyalty and tier settings
-- ---------------------------------------------------------------------
alter table public.settings
  add column shop_enabled boolean not null default true,
  add column shop_storage_id uuid references public.storages (id) on delete set null,
  add column shop_delivery_fee numeric(12, 2) not null default 0 check (shop_delivery_fee >= 0),
  add column shop_free_delivery_over numeric(12, 2) check (shop_free_delivery_over is null or shop_free_delivery_over >= 0),
  add column shop_cod_enabled boolean not null default true,
  add column shop_bank_enabled boolean not null default true,
  add column shop_bank_details_en text default 'Bank transfer details will be sent with your order confirmation.',
  add column shop_bank_details_ar text default 'تُرسل بيانات التحويل البنكي مع تأكيد طلبك.',
  add column shop_min_order numeric(12, 2) not null default 0 check (shop_min_order >= 0),
  add column shop_notify_emails text,
  add column loyalty_enabled boolean not null default true,
  add column loyalty_points_per_sar numeric(8, 3) not null default 1 check (loyalty_points_per_sar >= 0),
  add column loyalty_point_value numeric(8, 4) not null default 0.05 check (loyalty_point_value >= 0),
  add column loyalty_min_redeem int not null default 100 check (loyalty_min_redeem >= 0),
  add column tier_silver_spend numeric(14, 2) not null default 2000,
  add column tier_gold_spend numeric(14, 2) not null default 7500,
  add column tier_vip_spend numeric(14, 2) not null default 20000,
  add column tier_silver_discount numeric(5, 2) not null default 0 check (tier_silver_discount between 0 and 50),
  add column tier_gold_discount numeric(5, 2) not null default 0 check (tier_gold_discount between 0 and 50),
  add column tier_vip_discount numeric(5, 2) not null default 0 check (tier_vip_discount between 0 and 50),
  add column tier_silver_multiplier numeric(5, 2) not null default 1,
  add column tier_gold_multiplier numeric(5, 2) not null default 1.25,
  add column tier_vip_multiplier numeric(5, 2) not null default 1.5;

-- ---------------------------------------------------------------------
-- Customer membership
-- ---------------------------------------------------------------------
create type public.member_tier as enum ('standard', 'silver', 'gold', 'vip');
alter table public.customers
  add column tier_override public.member_tier,
  add column loyalty_opt_in boolean not null default true,
  add column notify_opt_in boolean not null default false,
  add column id_number text;
update public.customers set loyalty_opt_in = false where name ilike 'walk-in%';

create table public.loyalty_points (
  id bigint generated always as identity primary key,
  customer_id uuid not null references public.customers (id),
  points int not null check (points <> 0),
  kind text not null check (kind in ('earn', 'redeem', 'bonus', 'adjust', 'reversal')),
  sale_id uuid references public.sales (id),
  note text,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);
create index loyalty_points_customer_idx on public.loyalty_points (customer_id, created_at desc);
create trigger loyalty_points_no_delete before delete on public.loyalty_points for each row execute function app.prevent_delete();
alter table public.loyalty_points enable row level security;
create policy loyalty_points_read on public.loyalty_points for select to authenticated using (app.has_perm('customers.view'));

create or replace function public.customer_points(p_customer uuid) returns int
language sql stable security definer set search_path = public, app as $$
  select coalesce(sum(points), 0)::int from public.loyalty_points where customer_id = p_customer
$$;

-- lifetime net spend (posted sales minus returns) decides the tier unless overridden
create or replace function public.customer_tier(p_customer uuid) returns public.member_tier
language sql stable security definer set search_path = public, app as $$
  select coalesce(c.tier_override, case
    when sp.spend >= st.tier_vip_spend then 'vip'
    when sp.spend >= st.tier_gold_spend then 'gold'
    when sp.spend >= st.tier_silver_spend then 'silver'
    else 'standard' end::public.member_tier)
  from public.customers c
  cross join public.settings st
  cross join lateral (select coalesce(sum(total - returned_total), 0) as spend from public.sales where customer_id = c.id and status = 'posted') sp
  where c.id = p_customer and st.id = 1
$$;

-- manual point adjustments (bonus / correction) by managers
create or replace function public.loyalty_adjust(p_customer uuid, p_points int, p_note text) returns void
language plpgsql security definer set search_path = public, app as $$
begin
  perform app.require_perm('sales.discount');
  perform app.set_reason(p_note);
  if p_points = 0 then return; end if;
  if public.customer_points(p_customer) + p_points < 0 then raise exception 'Not enough points.' using errcode = '22023'; end if;
  insert into public.loyalty_points (customer_id, points, kind, note) values (p_customer, p_points, case when p_points > 0 then 'bonus' else 'adjust' end, p_note);
end $$;

-- ---------------------------------------------------------------------
-- Promotions & coupons
-- ---------------------------------------------------------------------
create table public.promotions (
  id uuid primary key default gen_random_uuid(),
  name_en text not null,
  name_ar text not null,
  code text unique check (code is null or code ~ '^[A-Z0-9_-]{3,30}$'), -- null = automatic offer
  kind text not null check (kind in ('percent', 'fixed', 'buy_x_get_y', 'free_delivery', 'bonus_points')),
  value numeric(12, 2) not null default 0 check (value >= 0),           -- % or SAR or points multiplier
  buy_qty numeric(12, 3),                                                -- buy X …
  get_qty numeric(12, 3),                                                -- … get Y free (cheapest qualifying units)
  product_id uuid references public.products (id) on delete cascade,     -- scope: one product
  variety text,                                                          -- or one variety
  tier public.member_tier,                                               -- customer group (null = everyone)
  channel text not null default 'all' check (channel in ('all', 'counter', 'online')),
  min_subtotal numeric(12, 2) not null default 0,
  starts_on date,
  ends_on date,
  usage_limit int check (usage_limit is null or usage_limit > 0),
  stackable boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);
create table public.promotion_redemptions (
  id bigint generated always as identity primary key,
  promotion_id uuid not null references public.promotions (id),
  sale_id uuid references public.sales (id),
  online_order_id uuid,
  amount numeric(12, 2) not null default 0,
  created_at timestamptz not null default now()
);
create trigger promotions_audit after insert or update or delete on public.promotions for each row execute function app.audit();
alter table public.promotions enable row level security;
alter table public.promotion_redemptions enable row level security;
create policy promotions_read on public.promotions for select to authenticated using (app.is_staff());
create policy promotions_write on public.promotions for all to authenticated using (app.has_perm('sales.discount')) with check (app.has_perm('sales.discount'));
create policy promotion_redemptions_read on public.promotion_redemptions for select to authenticated using (app.has_perm('reports.view') or app.has_perm('sales.discount'));

/*
 * Promotion engine. p_lines: [{ product_id, qty, unit_price }] (SAR).
 * Returns { discount, free_delivery, bonus_multiplier, applied: [{ id, name_en, name_ar, code, amount }], coupon_error? }
 * Stacking: every applicable stackable offer adds up; of the non-stackable
 * offers only the single best one applies. A tier discount counts as a
 * non-stackable offer. The total never exceeds the subtotal.
 */
create or replace function app.promo_evaluate(p_lines jsonb, p_coupon text, p_customer uuid, p_channel text) returns jsonb
language plpgsql stable security definer set search_path = public, app as $$
declare
  v_sub numeric := 0;
  v_tier public.member_tier := case when p_customer is not null then public.customer_tier(p_customer) else 'standard' end;
  st public.settings;
  pr public.promotions;
  v_amt numeric;
  v_scope_qty numeric;
  v_scope_amt numeric;
  v_unit numeric;
  v_free numeric;
  v_stack numeric := 0;
  v_best numeric := 0;
  v_best_row jsonb;
  v_applied jsonb := '[]';
  v_free_delivery boolean := false;
  v_mult numeric := 1;
  v_coupon text := upper(nullif(trim(p_coupon), ''));
  v_coupon_found boolean := false;
  v_tier_pct numeric;
begin
  select * into st from public.settings where id = 1;
  select coalesce(sum(round((l ->> 'qty')::numeric * (l ->> 'unit_price')::numeric, 2)), 0) into v_sub from jsonb_array_elements(coalesce(p_lines, '[]')) l;

  for pr in
    select * from public.promotions
    where is_active and (code is null or code = v_coupon)
      and (starts_on is null or starts_on <= app.today()) and (ends_on is null or ends_on >= app.today())
      and (channel = 'all' or channel = p_channel)
      and (tier is null or tier = v_tier)
      and (usage_limit is null or (select count(*) from public.promotion_redemptions r where r.promotion_id = promotions.id) < usage_limit)
  loop
    if pr.code is not null then v_coupon_found := true; end if;
    continue when v_sub < pr.min_subtotal;
    -- qualifying lines
    select coalesce(sum((l ->> 'qty')::numeric), 0), coalesce(sum(round((l ->> 'qty')::numeric * (l ->> 'unit_price')::numeric, 2)), 0),
           min((l ->> 'unit_price')::numeric)
      into v_scope_qty, v_scope_amt, v_unit
    from jsonb_array_elements(coalesce(p_lines, '[]')) l
    join public.products p on p.id = (l ->> 'product_id')::uuid
    where not p.is_service and (pr.product_id is null or p.id = pr.product_id) and (pr.variety is null or lower(p.variety) = lower(pr.variety));
    continue when v_scope_qty <= 0;

    v_amt := case pr.kind
      when 'percent' then round(v_scope_amt * least(pr.value, 100) / 100, 2)
      when 'fixed' then least(pr.value, v_scope_amt)
      when 'buy_x_get_y' then 0
      else 0 end;
    if pr.kind = 'buy_x_get_y' and coalesce(pr.buy_qty, 0) > 0 and coalesce(pr.get_qty, 0) > 0 then
      v_free := floor(v_scope_qty / (pr.buy_qty + pr.get_qty)) * pr.get_qty;
      v_amt := round(v_free * v_unit, 2);
    end if;
    if pr.kind = 'free_delivery' then v_free_delivery := true; end if;
    if pr.kind = 'bonus_points' then v_mult := greatest(v_mult, pr.value); end if;

    if pr.kind in ('percent', 'fixed', 'buy_x_get_y') and v_amt > 0 then
      if pr.stackable then
        v_stack := v_stack + v_amt;
        v_applied := v_applied || jsonb_build_array(jsonb_build_object('id', pr.id, 'name_en', pr.name_en, 'name_ar', pr.name_ar, 'code', pr.code, 'amount', v_amt));
      elsif v_amt > v_best then
        v_best := v_amt;
        v_best_row := jsonb_build_object('id', pr.id, 'name_en', pr.name_en, 'name_ar', pr.name_ar, 'code', pr.code, 'amount', v_amt);
      end if;
    elsif pr.kind in ('free_delivery', 'bonus_points') then
      v_applied := v_applied || jsonb_build_array(jsonb_build_object('id', pr.id, 'name_en', pr.name_en, 'name_ar', pr.name_ar, 'code', pr.code, 'amount', 0));
    end if;
  end loop;

  -- membership tier price benefit (non-stackable)
  v_tier_pct := case v_tier when 'silver' then st.tier_silver_discount when 'gold' then st.tier_gold_discount when 'vip' then st.tier_vip_discount else 0 end;
  if v_tier_pct > 0 then
    v_amt := round((select coalesce(sum(round((l ->> 'qty')::numeric * (l ->> 'unit_price')::numeric, 2)), 0)
                    from jsonb_array_elements(coalesce(p_lines, '[]')) l join public.products p on p.id = (l ->> 'product_id')::uuid where not p.is_service) * v_tier_pct / 100, 2);
    if v_amt > v_best then
      v_best := v_amt;
      v_best_row := jsonb_build_object('id', null, 'name_en', initcap(v_tier::text) || ' member price', 'name_ar', 'سعر العضوية ' || v_tier::text, 'code', null, 'amount', v_amt, 'tier', v_tier);
    end if;
  end if;
  if v_best_row is not null then v_applied := v_applied || jsonb_build_array(v_best_row); end if;

  return jsonb_build_object(
    'discount', least(v_stack + v_best, v_sub),
    'free_delivery', v_free_delivery,
    'bonus_multiplier', v_mult,
    'tier', v_tier,
    'applied', v_applied,
    'coupon_error', case when v_coupon is not null and not v_coupon_found then 'Coupon not valid.' end);
end $$;

-- counter / staff preview of offers for a basket
create or replace function public.promo_preview(p_lines jsonb, p_coupon text, p_customer uuid, p_channel text default 'counter') returns jsonb
language plpgsql stable security definer set search_path = public, app as $$
begin
  perform app.require_perm('sales.create');
  return app.promo_evaluate(p_lines, p_coupon, p_customer, p_channel)
    || jsonb_build_object('points', case when p_customer is not null then public.customer_points(p_customer) else 0 end);
end $$;

-- ---------------------------------------------------------------------
-- Gift box packaging options
-- ---------------------------------------------------------------------
create table public.gift_box_options (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id), -- the packaging item (service or stocked)
  name_en text not null,
  name_ar text not null,
  description_en text,
  description_ar text,
  capacity_kg numeric(8, 3) not null check (capacity_kg > 0),
  max_varieties int not null default 4 check (max_varieties between 1 and 12),
  image text,
  sort_order int not null default 0,
  is_active boolean not null default true
);
alter table public.gift_box_options enable row level security;
select app.policy_rw('gift_box_options', 'true', 'app.has_perm(''products.manage'')');
create policy gift_box_options_delete on public.gift_box_options for delete to authenticated using (app.has_perm('products.manage'));
grant select on public.gift_box_options to anon;

with pk as (
  insert into public.products (slug, name_en, name_ar, variety, unit, weight_kg, selling_price, is_service, is_online, is_published)
  values ('gift-box-classic-500', 'Classic gift box (500 g)', 'علبة هدايا كلاسيك (500 غ)', 'Packaging', 'box', 0.001, 15, true, false, false),
         ('gift-box-premium-1kg', 'Premium gift box (1 kg)', 'علبة هدايا فاخرة (1 كغ)', 'Packaging', 'box', 0.001, 30, true, false, false),
         ('gift-tray-royal-2kg', 'Royal wooden tray (2 kg)', 'صينية خشبية ملكية (2 كغ)', 'Packaging', 'box', 0.001, 60, true, false, false)
  on conflict (slug) do nothing
  returning id, slug
)
insert into public.gift_box_options (product_id, name_en, name_ar, description_en, description_ar, capacity_kg, max_varieties, sort_order)
select id,
  case slug when 'gift-box-classic-500' then 'Classic box' when 'gift-box-premium-1kg' then 'Premium box' else 'Royal wooden tray' end,
  case slug when 'gift-box-classic-500' then 'علبة كلاسيك' when 'gift-box-premium-1kg' then 'علبة فاخرة' else 'صينية خشبية ملكية' end,
  case slug when 'gift-box-classic-500' then 'Up to 500 g, two varieties' when 'gift-box-premium-1kg' then 'Up to 1 kg, up to four varieties' else 'Up to 2 kg, up to six varieties' end,
  case slug when 'gift-box-classic-500' then 'حتى 500 غ، صنفان' when 'gift-box-premium-1kg' then 'حتى 1 كغ، حتى أربعة أصناف' else 'حتى 2 كغ، حتى ستة أصناف' end,
  case slug when 'gift-box-classic-500' then 0.5 when 'gift-box-premium-1kg' then 1 else 2 end,
  case slug when 'gift-box-classic-500' then 2 when 'gift-box-premium-1kg' then 4 else 6 end,
  case slug when 'gift-box-classic-500' then 1 when 'gift-box-premium-1kg' then 2 else 3 end
from pk;

-- ---------------------------------------------------------------------
-- Online orders
-- ---------------------------------------------------------------------
create table public.online_orders (
  id uuid primary key default gen_random_uuid(),
  order_no text unique not null,
  token text not null default replace(gen_random_uuid()::text, '-', ''),
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'packing', 'dispatched', 'delivered', 'cancelled')),
  customer_name text not null check (length(trim(customer_name)) between 2 and 120),
  phone text not null check (phone ~ '^\+?[0-9 ()-]{7,20}$'),
  email text check (email is null or email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  whatsapp_opt_in boolean not null default false,
  fulfilment text not null check (fulfilment in ('delivery', 'pickup')),
  city text,
  address text,
  hotel text,
  country text not null default 'SA',
  preferred_date date,
  notes text check (notes is null or length(notes) <= 1000),
  payment_method text not null check (payment_method in ('cod', 'bank_transfer')),
  coupon text,
  subtotal numeric(14, 2) not null,
  discount numeric(14, 2) not null default 0,
  delivery_fee numeric(14, 2) not null default 0,
  vat_amount numeric(14, 2) not null default 0,
  total numeric(14, 2) not null,
  promotions jsonb not null default '[]',
  locale text not null default 'en' check (locale in ('en', 'ar')),
  customer_id uuid references public.customers (id),
  sale_id uuid references public.sales (id),
  ip_hash text,
  cancel_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  confirmed_by uuid,
  confirmed_at timestamptz
);
create index online_orders_status_idx on public.online_orders (status, created_at desc);
create index online_orders_phone_idx on public.online_orders (phone);
create index online_orders_email_idx on public.online_orders (lower(email));
create trigger online_orders_touch before update on public.online_orders for each row execute function app.touch_updated_at();
create trigger online_orders_audit after update on public.online_orders for each row execute function app.audit();
create trigger online_orders_no_delete before delete on public.online_orders for each row execute function app.prevent_delete();

create table public.online_order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.online_orders (id),
  line_no int not null,
  product_id uuid not null references public.products (id),
  qty numeric(14, 3) not null check (qty > 0),
  unit_price numeric(14, 2) not null check (unit_price >= 0),
  line_total numeric(14, 2) not null,
  box_no int,          -- items packed in the same gift box share a number
  kind text not null default 'item' check (kind in ('item', 'packaging', 'card'))
);
create index online_order_items_order_idx on public.online_order_items (order_id);

create table public.online_gift_boxes (
  order_id uuid not null references public.online_orders (id),
  box_no int not null,
  option_id uuid not null references public.gift_box_options (id),
  card boolean not null default false,
  message text check (message is null or length(message) <= 300),
  primary key (order_id, box_no)
);

create table public.online_order_events (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.online_orders (id),
  status text not null,
  note text,
  notified text,  -- 'email', 'whatsapp', ...
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);
create index online_order_events_order_idx on public.online_order_events (order_id, created_at);

alter table public.online_orders enable row level security;
alter table public.online_order_items enable row level security;
alter table public.online_gift_boxes enable row level security;
alter table public.online_order_events enable row level security;
insert into public.permissions (code, module, label_en, label_ar) values
  ('orders.view', 'sales', 'View online orders', 'عرض الطلبات الإلكترونية'),
  ('orders.manage', 'sales', 'Confirm and update online orders', 'تأكيد وتحديث الطلبات الإلكترونية')
on conflict (code) do nothing;
insert into public.role_permissions (role, permission)
select 'manager'::public.app_role, unnest(array['orders.view', 'orders.manage'])
union all select 'sales'::public.app_role, unnest(array['orders.view', 'orders.manage'])
union all select 'accountant'::public.app_role, 'orders.view'
union all select 'warehouse'::public.app_role, 'orders.view'
on conflict do nothing;
create policy online_orders_read on public.online_orders for select to authenticated using (app.has_perm('orders.view'));
create policy online_order_items_read on public.online_order_items for select to authenticated using (app.has_perm('orders.view'));
create policy online_gift_boxes_read on public.online_gift_boxes for select to authenticated using (app.has_perm('orders.view'));
create policy online_order_events_read on public.online_order_events for select to authenticated using (app.has_perm('orders.view'));

-- storages the shop sells from (setting, or every active storage)
create or replace function app.shop_storages() returns setof uuid
language sql stable security definer set search_path = public, app as $$
  select id from public.storages
  where is_active and (id = (select shop_storage_id from public.settings where id = 1) or (select shop_storage_id from public.settings where id = 1) is null)
$$;

-- stock available online = on hand in the shop storages − reserved by pending orders
create or replace function app.shop_available(p_product uuid) returns numeric
language sql stable security definer set search_path = public, app as $$
  select greatest(
    coalesce((select sum(qty) from public.stock_movements where product_id = p_product and storage_id in (select app.shop_storages())), 0)
    - coalesce((select sum(i.qty) from public.online_order_items i join public.online_orders o on o.id = i.order_id
                where i.product_id = p_product and o.status = 'pending'), 0), 0)
$$;

-- what the public shop shows (no costs)
create view public.v_shop_products as
select p.id, p.slug, p.sku, p.name_en, p.name_ar, p.variety, p.grade, p.unit, p.weight_kg, p.selling_price as price,
  p.packaging_en, p.packaging_ar, p.description_en, p.description_ar, p.is_featured, p.sort_order,
  round(app.shop_available(p.id), 3) as available,
  coalesce((select jsonb_agg(jsonb_build_object('src', pi.src, 'alt_en', pi.alt_en, 'alt_ar', pi.alt_ar) order by pi.sort_order, pi.created_at)
            from public.product_images pi where pi.product_id = p.id), '[]'::jsonb) as images
from public.products p
where p.is_published and p.is_active and p.is_online and not p.is_service and p.selling_price > 0
  and (select shop_enabled from public.settings where id = 1);

create view public.v_shop_settings as
select shop_enabled, shop_delivery_fee, shop_free_delivery_over, shop_cod_enabled, shop_bank_enabled, shop_bank_details_en, shop_bank_details_ar,
  shop_min_order, vat_enabled, vat_rate, (select selling_price from public.products where slug = 'greeting-card') as card_price
from public.settings where id = 1;

create view public.v_gift_box_options as
select g.id, g.name_en, g.name_ar, g.description_en, g.description_ar, g.capacity_kg, g.max_varieties, g.image, g.sort_order, p.selling_price as price
from public.gift_box_options g join public.products p on p.id = g.product_id
where g.is_active and p.is_active;

grant select on public.v_shop_products, public.v_shop_settings, public.v_gift_box_options to anon, authenticated;

/*
 * Price a basket for the shop (server is the source of truth).
 * p: { items: [{ product_id, qty, box_no? }], boxes: [{ box_no, option_id, card, message }], fulfilment, coupon, phone? }
 */
create or replace function app.shop_price(p jsonb) returns jsonb
language plpgsql stable security definer set search_path = public, app as $$
declare
  st public.settings;
  v_lines jsonb := '[]';
  v_promo jsonb;
  v_it jsonb;
  v_prod public.products;
  v_qty numeric;
  v_sub numeric := 0;
  v_items_sub numeric := 0;
  v_box jsonb;
  v_opt record;
  v_fee numeric := 0;
  v_disc numeric;
  v_vat numeric := 0;
  v_card numeric := coalesce((select selling_price from public.products where slug = 'greeting-card'), 0);
  v_customer uuid;
  v_need jsonb := '{}';
  v_k text;
begin
  select * into st from public.settings where id = 1;
  if not st.shop_enabled then raise exception 'The online shop is closed at the moment.' using errcode = 'P0001'; end if;
  if jsonb_array_length(coalesce(p -> 'items', '[]')) = 0 then raise exception 'Your basket is empty.' using errcode = '22023'; end if;
  if jsonb_array_length(p -> 'items') > 60 then raise exception 'Too many items.' using errcode = '22023'; end if;

  for v_it in select * from jsonb_array_elements(p -> 'items') loop
    select * into v_prod from public.products where id = (v_it ->> 'product_id')::uuid
      and is_published and is_active and is_online and not is_service and selling_price > 0;
    if v_prod.id is null then raise exception 'A product in your basket is no longer available.' using errcode = 'P0002'; end if;
    v_qty := round((v_it ->> 'qty')::numeric, 3);
    if v_qty is null or v_qty <= 0 or v_qty > 500 then raise exception 'Choose a valid weight or quantity for %.', v_prod.name_en using errcode = '22023'; end if;
    if v_prod.unit <> 'kg' and v_qty <> trunc(v_qty) then raise exception '% is sold in whole units.', v_prod.name_en using errcode = '22023'; end if;
    v_need := jsonb_set(v_need, array[v_prod.id::text], to_jsonb(coalesce((v_need ->> v_prod.id::text)::numeric, 0) + v_qty));
    v_lines := v_lines || jsonb_build_array(jsonb_build_object('product_id', v_prod.id, 'qty', v_qty, 'unit_price', v_prod.selling_price,
      'line_total', round(v_qty * v_prod.selling_price, 2), 'box_no', (v_it ->> 'box_no')::int, 'kind', 'item', 'name_en', v_prod.name_en, 'name_ar', v_prod.name_ar));
    v_items_sub := v_items_sub + round(v_qty * v_prod.selling_price, 2);
  end loop;

  for v_k in select jsonb_object_keys(v_need) loop
    if (v_need ->> v_k)::numeric > app.shop_available(v_k::uuid) then
      raise exception 'Only % left of %.', round(app.shop_available(v_k::uuid), 3), (select name_en from public.products where id = v_k::uuid) using errcode = 'P0001';
    end if;
  end loop;

  for v_box in select * from jsonb_array_elements(coalesce(p -> 'boxes', '[]')) loop
    select g.*, pr.selling_price as price, pr.id as pid into v_opt
      from public.gift_box_options g join public.products pr on pr.id = g.product_id where g.id = (v_box ->> 'option_id')::uuid and g.is_active;
    if v_opt.id is null then raise exception 'That gift box is no longer available.' using errcode = 'P0002'; end if;
    if (select coalesce(sum((l ->> 'qty')::numeric), 0) from jsonb_array_elements(v_lines) l where (l ->> 'box_no')::int = (v_box ->> 'box_no')::int) > v_opt.capacity_kg + 0.0001 then
      raise exception 'Gift box % holds up to % kg.', v_box ->> 'box_no', v_opt.capacity_kg using errcode = '22023';
    end if;
    if (select count(distinct l ->> 'product_id') from jsonb_array_elements(v_lines) l where (l ->> 'box_no')::int = (v_box ->> 'box_no')::int) > v_opt.max_varieties then
      raise exception 'Gift box % holds up to % varieties.', v_box ->> 'box_no', v_opt.max_varieties using errcode = '22023';
    end if;
    v_lines := v_lines || jsonb_build_array(jsonb_build_object('product_id', v_opt.pid, 'qty', 1, 'unit_price', v_opt.price, 'line_total', v_opt.price,
      'box_no', (v_box ->> 'box_no')::int, 'kind', 'packaging', 'name_en', v_opt.name_en, 'name_ar', v_opt.name_ar));
    if coalesce((v_box ->> 'card')::boolean, false) and v_card >= 0 then
      v_lines := v_lines || jsonb_build_array(jsonb_build_object('product_id', (select id from public.products where slug = 'greeting-card'), 'qty', 1,
        'unit_price', v_card, 'line_total', v_card, 'box_no', (v_box ->> 'box_no')::int, 'kind', 'card', 'name_en', 'Greeting card', 'name_ar', 'بطاقة إهداء'));
    end if;
  end loop;

  select coalesce(sum((l ->> 'line_total')::numeric), 0) into v_sub from jsonb_array_elements(v_lines) l;
  if v_sub < st.shop_min_order then raise exception 'The minimum online order is % SAR.', st.shop_min_order using errcode = 'P0001'; end if;

  if nullif(p ->> 'phone', '') is not null then
    select id into v_customer from public.customers
    where is_active and regexp_replace(coalesce(phone, whatsapp, ''), '\D', '', 'g') <> ''
      and right(regexp_replace(coalesce(phone, whatsapp, ''), '\D', '', 'g'), 9) = right(regexp_replace(p ->> 'phone', '\D', '', 'g'), 9)
    order by created_at limit 1;
  end if;
  v_promo := app.promo_evaluate(v_lines, p ->> 'coupon', v_customer, 'online');
  v_disc := (v_promo ->> 'discount')::numeric;

  if p ->> 'fulfilment' = 'delivery' and not (v_promo ->> 'free_delivery')::boolean
     and not (st.shop_free_delivery_over is not null and v_items_sub - v_disc >= st.shop_free_delivery_over) then
    v_fee := st.shop_delivery_fee;
  end if;
  if st.vat_enabled then v_vat := round((v_sub - v_disc + v_fee) * st.vat_rate / 100, 2); end if;

  return jsonb_build_object('lines', v_lines, 'subtotal', v_sub, 'discount', v_disc, 'delivery_fee', v_fee, 'vat', v_vat,
    'total', v_sub - v_disc + v_fee + v_vat, 'promotions', v_promo -> 'applied', 'coupon_error', v_promo -> 'coupon_error', 'customer_id', v_customer);
end $$;

-- basket preview for the public shop (called server-side only)
create or replace function public.shop_quote(p jsonb) returns jsonb
language sql stable security definer set search_path = public, app as $$ select app.shop_price(p) - 'customer_id' $$;

/*
 * Place an order (server-side only, after validation and rate limiting).
 * p: shop_price input + { name, phone, email, whatsapp_opt_in, city, address, hotel, country, preferred_date, notes, payment_method, locale, ip_hash }
 */
create or replace function public.shop_place_order(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, app as $$
declare
  q jsonb;
  st public.settings;
  v_id uuid;
  v_no text;
  v_token text;
  v_l jsonb;
  v_n int := 0;
  v_b jsonb;
  v_pr jsonb;
begin
  select * into st from public.settings where id = 1;
  if p ->> 'payment_method' = 'cod' and not st.shop_cod_enabled then raise exception 'Cash on delivery is not available.' using errcode = 'P0001'; end if;
  if p ->> 'payment_method' = 'bank_transfer' and not st.shop_bank_enabled then raise exception 'Bank transfer is not available.' using errcode = 'P0001'; end if;
  if p ->> 'fulfilment' = 'delivery' and length(trim(coalesce(p ->> 'address', '') || coalesce(p ->> 'hotel', ''))) < 4 then
    raise exception 'Please enter a delivery address or hotel.' using errcode = '22023';
  end if;
  if nullif(p ->> 'ip_hash', '') is not null and
     (select count(*) from public.online_orders where ip_hash = p ->> 'ip_hash' and created_at > now() - interval '1 hour') >= 6 then
    raise exception 'Too many orders from this connection. Please call or WhatsApp us.' using errcode = 'P0001';
  end if;

  -- lock the products so two shoppers cannot both take the last kilo
  perform 1 from public.products where id in (select (i ->> 'product_id')::uuid from jsonb_array_elements(p -> 'items') i) order by id for update;
  q := app.shop_price(p);
  if q -> 'coupon_error' is not null and q ->> 'coupon_error' is not null then raise exception '%', q ->> 'coupon_error' using errcode = 'P0001'; end if;

  v_no := app.next_doc_no('WEB');
  insert into public.online_orders (order_no, customer_name, phone, email, whatsapp_opt_in, fulfilment, city, address, hotel, country, preferred_date,
    notes, payment_method, coupon, subtotal, discount, delivery_fee, vat_amount, total, promotions, locale, customer_id, ip_hash)
  values (v_no, trim(p ->> 'name'), trim(p ->> 'phone'), nullif(lower(trim(p ->> 'email')), ''), coalesce((p ->> 'whatsapp_opt_in')::boolean, false),
    p ->> 'fulfilment', nullif(trim(p ->> 'city'), ''), nullif(trim(p ->> 'address'), ''), nullif(trim(p ->> 'hotel'), ''), coalesce(nullif(p ->> 'country', ''), 'SA'),
    nullif(p ->> 'preferred_date', '')::date, nullif(trim(p ->> 'notes'), ''), p ->> 'payment_method', upper(nullif(trim(p ->> 'coupon'), '')),
    (q ->> 'subtotal')::numeric, (q ->> 'discount')::numeric, (q ->> 'delivery_fee')::numeric, (q ->> 'vat')::numeric, (q ->> 'total')::numeric,
    coalesce(q -> 'promotions', '[]'), coalesce(nullif(p ->> 'locale', ''), 'en'), (q ->> 'customer_id')::uuid, nullif(p ->> 'ip_hash', ''))
  returning id, token into v_id, v_token;

  for v_l in select * from jsonb_array_elements(q -> 'lines') loop
    v_n := v_n + 1;
    insert into public.online_order_items (order_id, line_no, product_id, qty, unit_price, line_total, box_no, kind)
    values (v_id, v_n, (v_l ->> 'product_id')::uuid, (v_l ->> 'qty')::numeric, (v_l ->> 'unit_price')::numeric, (v_l ->> 'line_total')::numeric,
      (v_l ->> 'box_no')::int, v_l ->> 'kind');
  end loop;
  for v_b in select * from jsonb_array_elements(coalesce(p -> 'boxes', '[]')) loop
    insert into public.online_gift_boxes (order_id, box_no, option_id, card, message)
    values (v_id, (v_b ->> 'box_no')::int, (v_b ->> 'option_id')::uuid, coalesce((v_b ->> 'card')::boolean, false), nullif(trim(v_b ->> 'message'), ''));
  end loop;
  for v_pr in select * from jsonb_array_elements(coalesce(q -> 'promotions', '[]')) loop
    if v_pr ->> 'id' is not null then
      insert into public.promotion_redemptions (promotion_id, online_order_id, amount) values ((v_pr ->> 'id')::uuid, v_id, (v_pr ->> 'amount')::numeric);
    end if;
  end loop;
  insert into public.online_order_events (order_id, status, note) values (v_id, 'pending', 'Order placed online');
  return jsonb_build_object('id', v_id, 'order_no', v_no, 'token', v_token, 'total', q -> 'total');
end $$;

-- public tracking: order number + the phone used (last 4+ digits) or the secret token
create or replace function public.shop_track(p_order_no text, p_key text) returns jsonb
language sql stable security definer set search_path = public, app as $$
  select jsonb_build_object(
    'order_no', o.order_no, 'status', o.status, 'created_at', o.created_at, 'fulfilment', o.fulfilment, 'payment_method', o.payment_method,
    'payment_status', coalesce((select payment_status::text from public.sales where id = o.sale_id), 'unpaid'),
    'subtotal', o.subtotal, 'discount', o.discount, 'delivery_fee', o.delivery_fee, 'vat', o.vat_amount, 'total', o.total, 'name', o.customer_name,
    'items', (select jsonb_agg(jsonb_build_object('name_en', p.name_en, 'name_ar', p.name_ar, 'qty', i.qty, 'unit', p.unit, 'line_total', i.line_total, 'kind', i.kind, 'box_no', i.box_no) order by i.line_no)
              from public.online_order_items i join public.products p on p.id = i.product_id where i.order_id = o.id),
    'events', (select jsonb_agg(jsonb_build_object('status', e.status, 'at', e.created_at) order by e.created_at) from public.online_order_events e where e.order_id = o.id))
  from public.online_orders o
  where upper(o.order_no) = upper(trim(p_order_no))
    and (o.token = p_key or (length(regexp_replace(coalesce(p_key, ''), '\D', '', 'g')) >= 4
         and right(regexp_replace(o.phone, '\D', '', 'g'), length(regexp_replace(p_key, '\D', '', 'g'))) = regexp_replace(p_key, '\D', '', 'g')))
$$;

-- staff: confirm an order → customer (found or created by phone) + a normal sale from the shop stock
create or replace function public.online_order_confirm(p_id uuid, p_storage uuid default null) returns uuid
language plpgsql security definer set search_path = public, app as $$
declare
  o public.online_orders;
  v_customer uuid;
  v_storage uuid := p_storage;
  v_sale uuid;
  v_lines jsonb;
  v_fee_product uuid := (select id from public.products where slug = 'delivery-charge');
begin
  perform app.require_perm('orders.manage');
  select * into o from public.online_orders where id = p_id for update;
  if o.id is null or o.status <> 'pending' then raise exception 'Only a pending order can be confirmed.' using errcode = 'P0001'; end if;

  v_customer := o.customer_id;
  if v_customer is null then
    select id into v_customer from public.customers
    where is_active and right(regexp_replace(coalesce(phone, whatsapp, ''), '\D', '', 'g'), 9) = right(regexp_replace(o.phone, '\D', '', 'g'), 9)
    order by created_at limit 1;
  end if;
  if v_customer is null then
    insert into public.customers (name, phone, whatsapp, email, address, city, notify_opt_in, notes)
    values (o.customer_name, o.phone, o.phone, o.email, coalesce(o.address, o.hotel), o.city, o.whatsapp_opt_in, 'Created from online order ' || o.order_no)
    returning id into v_customer;
  end if;

  if v_storage is null then
    -- the shop storage that can fill every item
    select s into v_storage from app.shop_storages() s
    where not exists (
      select 1 from public.online_order_items i join public.products p on p.id = i.product_id
      where i.order_id = o.id and not p.is_service
        and coalesce((select sum(m.qty) from public.stock_movements m where m.product_id = i.product_id and m.storage_id = s), 0)
            < (select sum(i2.qty) from public.online_order_items i2 where i2.order_id = o.id and i2.product_id = i.product_id))
    limit 1;
    if v_storage is null then raise exception 'No single storage has every item in stock. Pick a storage or transfer stock first.' using errcode = 'P0001'; end if;
  end if;

  select jsonb_agg(jsonb_build_object('product_id', product_id, 'qty', qty, 'unit_price', unit_price) order by line_no) into v_lines
  from public.online_order_items where order_id = o.id;
  if o.delivery_fee > 0 then
    v_lines := v_lines || jsonb_build_array(jsonb_build_object('product_id', v_fee_product, 'qty', 1, 'unit_price', o.delivery_fee));
  end if;

  -- the shop's own prices and offers were set by management: allow them on this sale
  perform set_config('app.approved_perms', concat_ws(',', nullif(current_setting('app.approved_perms', true), ''), 'sales.discount,sales.price_override'), true);
  v_sale := public.sale_create(jsonb_build_object(
    'customer_id', v_customer, 'storage_id', v_storage, 'lines', v_lines, 'discount_amount', o.discount, 'channel', 'online',
    'notes', 'Online order ' || o.order_no || coalesce(' — ' || o.notes, ''), 'fulfilment', o.fulfilment, 'skip_promos', true,
    'buyer', jsonb_build_object('name', o.customer_name, 'phone', o.phone),
    'delivery', case when o.fulfilment = 'delivery' then jsonb_build_object('scheduled_date', coalesce(o.preferred_date, app.today()),
      'address', concat_ws(', ', o.hotel, o.address, o.city), 'notes', o.notes) end));

  update public.promotion_redemptions set sale_id = v_sale where online_order_id = o.id;
  update public.online_orders set status = 'confirmed', customer_id = v_customer, sale_id = v_sale, confirmed_by = auth.uid(), confirmed_at = now() where id = o.id;
  insert into public.online_order_events (order_id, status, note) values (o.id, 'confirmed', 'Invoice ' || (select invoice_no from public.sales where id = v_sale));
  return v_sale;
end $$;

create or replace function public.online_order_set_status(p_id uuid, p_status text, p_note text default null, p_notified text default null) returns void
language plpgsql security definer set search_path = public, app as $$
declare o public.online_orders;
begin
  perform app.require_perm('orders.manage');
  select * into o from public.online_orders where id = p_id for update;
  if o.id is null then raise exception 'Order not found.' using errcode = 'P0002'; end if;
  if p_status not in ('packing', 'dispatched', 'delivered') then raise exception 'Invalid status.' using errcode = '22023'; end if;
  if o.status in ('pending', 'cancelled') then raise exception 'Confirm the order first.' using errcode = 'P0001'; end if;
  update public.online_orders set status = p_status where id = o.id;
  insert into public.online_order_events (order_id, status, note, notified) values (o.id, p_status, p_note, p_notified);
  if p_status in ('dispatched', 'delivered') then
    update public.deliveries set status = case when p_status = 'delivered' then 'delivered'::public.delivery_status else 'in_transit'::public.delivery_status end
    where sale_id = o.sale_id and status in ('pending', 'in_transit');
  end if;
end $$;

create or replace function public.online_order_cancel(p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = public, app as $$
declare o public.online_orders;
begin
  perform app.require_perm('orders.manage');
  perform app.set_reason(p_reason);
  select * into o from public.online_orders where id = p_id for update;
  if o.id is null or o.status = 'cancelled' then raise exception 'Order not found or already cancelled.' using errcode = 'P0002'; end if;
  if o.sale_id is not null then
    -- confirmed orders are reversed through the invoice (needs sales.cancel)
    perform public.sale_cancel(o.sale_id, 'Online order cancelled: ' || p_reason);
  end if;
  delete from public.promotion_redemptions where online_order_id = o.id and sale_id is null;
  update public.online_orders set status = 'cancelled', cancel_reason = p_reason where id = o.id;
  insert into public.online_order_events (order_id, status, note) values (o.id, 'cancelled', p_reason);
end $$;

create or replace function public.online_order_log(p_id uuid, p_note text, p_notified text) returns void
language plpgsql security definer set search_path = public, app as $$
begin
  perform app.require_perm('orders.manage');
  insert into public.online_order_events (order_id, status, note, notified)
  select id, status, p_note, p_notified from public.online_orders where id = p_id;
end $$;

-- ---------------------------------------------------------------------
-- sale_create: promotions, loyalty earn / redeem (on top of 0017's checks)
-- p adds: coupon?, apply_promos?: bool, redeem_points?: int, skip_promos?: bool
-- ---------------------------------------------------------------------
create or replace function public.sale_create(p jsonb) returns uuid
language plpgsql security definer set search_path = public, app as $$
declare
  v_ids uuid[];
  v_id uuid;
  v_no text;
  st public.settings;
  v_promo jsonb := '{"discount": 0, "applied": [], "bonus_multiplier": 1}';
  v_redeem int := coalesce((p ->> 'redeem_points')::int, 0);
  v_redeem_amt numeric := 0;
  v_manual numeric := round(coalesce((p ->> 'discount_amount')::numeric, 0), 2);
  v_customer uuid := (p ->> 'customer_id')::uuid;
  v_opt boolean;
  v_taxable numeric;
  v_earn int;
  v_mult numeric;
  v_tier public.member_tier;
  v_pr jsonb;
  v_sub numeric;
begin
  perform app.require_perm('sales.create');
  select * into st from public.settings where id = 1;
  v_ids := app.use_approvals(p -> 'approvals');
  if v_manual > 0
     or exists (select 1 from jsonb_array_elements(coalesce(p -> 'lines', '[]')) l where coalesce((l ->> 'discount_amount')::numeric, 0) > 0) then
    if not app.has_perm('sales.discount') then
      raise exception 'Discounts need Admin or Manager approval.' using errcode = 'P0001';
    end if;
  end if;
  -- a held bill cannot be completed with fewer items than were saved, unless approved
  if p ? 'cart_slot' and app.cart_lines_reduced(
       (select saved_lines from public.pos_carts where user_id = auth.uid() and slot = (p ->> 'cart_slot')::int), p -> 'lines')
     and not app.has_perm('pos.remove_item') then
    raise exception 'Removing items from a saved bill needs Admin or Manager approval.' using errcode = 'P0001';
  end if;

  select loyalty_opt_in into v_opt from public.customers where id = v_customer;
  -- system offers (management-defined) and points are not "manual" discounts
  if coalesce((p ->> 'apply_promos')::boolean, false) or nullif(p ->> 'coupon', '') is not null then
    v_promo := app.promo_evaluate(p -> 'lines', p ->> 'coupon', v_customer, 'counter');
    if v_promo ->> 'coupon_error' is not null then raise exception '%', v_promo ->> 'coupon_error' using errcode = 'P0001'; end if;
  end if;
  if v_redeem > 0 then
    if not st.loyalty_enabled or not coalesce(v_opt, false) then raise exception 'This customer cannot redeem points.' using errcode = 'P0001'; end if;
    if v_redeem < st.loyalty_min_redeem then raise exception 'Redeem at least % points.', st.loyalty_min_redeem using errcode = 'P0001'; end if;
    if v_redeem > public.customer_points(v_customer) then raise exception 'Not enough points.' using errcode = 'P0001'; end if;
    v_redeem_amt := round(v_redeem * st.loyalty_point_value, 2);
  end if;
  if (v_promo ->> 'discount')::numeric > 0 or v_redeem_amt > 0 then
    select coalesce(sum(round((l ->> 'qty')::numeric * (l ->> 'unit_price')::numeric, 2) - coalesce((l ->> 'discount_amount')::numeric, 0)), 0)
      into v_sub from jsonb_array_elements(p -> 'lines') l;
    if v_manual + (v_promo ->> 'discount')::numeric + v_redeem_amt > v_sub then
      v_redeem_amt := greatest(v_sub - v_manual - (v_promo ->> 'discount')::numeric, 0);
      v_redeem := ceil(v_redeem_amt / nullif(st.loyalty_point_value, 0))::int;
    end if;
    p := p || jsonb_build_object('discount_amount', v_manual + (v_promo ->> 'discount')::numeric + v_redeem_amt);
    perform set_config('app.approved_perms', concat_ws(',', nullif(current_setting('app.approved_perms', true), ''), 'sales.discount'), true);
  end if;

  v_id := app.sale_create_base(p);
  update public.sales set
    buyer_name = nullif(trim(p -> 'buyer' ->> 'name'), ''),
    buyer_phone = nullif(trim(p -> 'buyer' ->> 'phone'), ''),
    buyer_id_no = nullif(trim(p -> 'buyer' ->> 'id_no'), ''),
    fulfilment = nullif(p ->> 'fulfilment', ''),
    channel = coalesce(nullif(p ->> 'channel', ''), case when p ? 'cart_slot' then 'counter' else 'erp' end)
  where id = v_id
  returning invoice_no, taxable_amount into v_no, v_taxable;
  if array_length(v_ids, 1) > 0 then
    update public.approvals set sale_id = v_id, invoice_no = v_no where id = any (v_ids);
  end if;
  if p ? 'cart_slot' then
    delete from public.pos_carts where user_id = auth.uid() and slot = (p ->> 'cart_slot')::int;
  end if;
  for v_pr in select * from jsonb_array_elements(coalesce(v_promo -> 'applied', '[]')) loop
    if v_pr ->> 'id' is not null then
      insert into public.promotion_redemptions (promotion_id, sale_id, amount) values ((v_pr ->> 'id')::uuid, v_id, (v_pr ->> 'amount')::numeric);
    end if;
  end loop;

  -- loyalty: redeem, then earn on what was actually paid for
  if v_redeem > 0 then
    insert into public.loyalty_points (customer_id, points, kind, sale_id, note) values (v_customer, -v_redeem, 'redeem', v_id, 'Redeemed on ' || v_no);
  end if;
  if st.loyalty_enabled and coalesce(v_opt, false) and v_taxable > 0 then
    v_tier := public.customer_tier(v_customer);
    v_mult := (v_promo ->> 'bonus_multiplier')::numeric
      * case v_tier when 'silver' then st.tier_silver_multiplier when 'gold' then st.tier_gold_multiplier when 'vip' then st.tier_vip_multiplier else 1 end;
    v_earn := floor(v_taxable * st.loyalty_points_per_sar * v_mult)::int;
    if v_earn > 0 then
      insert into public.loyalty_points (customer_id, points, kind, sale_id, note) values (v_customer, v_earn, 'earn', v_id, 'Earned on ' || v_no);
    end if;
  end if;
  return v_id;
end $$;

-- cancelling an invoice takes back the points it earned and returns the points it used
alter function public.sale_cancel(uuid, text) set schema app;
alter function app.sale_cancel(uuid, text) rename to sale_cancel_base;
create or replace function public.sale_cancel(p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = public, app as $$
begin
  perform app.sale_cancel_base(p_id, p_reason);
  insert into public.loyalty_points (customer_id, points, kind, sale_id, note)
  select customer_id, -sum(points), 'reversal', p_id, 'Invoice cancelled'
  from public.loyalty_points where sale_id = p_id group by customer_id having sum(points) <> 0;
  delete from public.promotion_redemptions where sale_id = p_id;
end $$;

revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;
revoke execute on all functions in schema app from public, anon;
grant execute on all functions in schema app to authenticated, service_role;
grant execute on function app.has_perm(text), app.is_staff(), app.my_driver_id(), app.today(), app.tz() to anon;
-- the views evaluate these as their owner, but keep them callable for the anon role's view reads
grant execute on function app.shop_available(uuid), app.shop_storages() to anon;
revoke execute on function app.sale_create_base(jsonb), app.sale_return_create_base(jsonb), app.sale_cancel_base(uuid, text),
  app.use_approval(uuid, text), app.use_approvals(jsonb) from authenticated;
-- the public shop is reached only through the website's server (service role), never directly
revoke execute on function public.shop_place_order(jsonb), public.shop_quote(jsonb), public.shop_track(text, text) from authenticated;
