-- =====================================================================
-- Website brief v1.0 (2 Dec 2026): admin-driven catalogue of date
-- varieties, each with ANY number of its own quality grades; package
-- weight × box quantity ordering; editable delivery bands by destination
-- and weight; VAT-inclusive display option; purchase-time snapshots.
--
-- A grade is a normal stock-tracked product row (so POS, stock, batches
-- and the ledger keep working) grouped under a catalogue variety.
-- =====================================================================

create table public.catalog_varieties (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name_en text not null check (length(trim(name_en)) between 1 and 120),
  name_ar text not null check (length(trim(name_ar)) between 1 and 120),
  name_ur text,
  description_en text,
  description_ar text,
  origin_en text,
  origin_ar text,
  is_published boolean not null default true,
  sort_order int not null default 0,
  default_grade_id uuid references public.products (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger catalog_varieties_touch before update on public.catalog_varieties for each row execute function app.touch_updated_at();
create trigger catalog_varieties_audit after insert or update or delete on public.catalog_varieties for each row execute function app.audit();
alter table public.catalog_varieties enable row level security;
create policy catalog_varieties_read on public.catalog_varieties for select to authenticated using (app.is_staff());

alter table public.products
  add column catalog_id uuid references public.catalog_varieties (id) on delete set null,
  add column grade_name_en text,
  add column grade_name_ar text,
  add column grade_description_en text,
  add column grade_description_ar text,
  add column grade_image text,
  add column grade_sort int not null default 0,
  add column is_sold_out boolean not null default false;
create index products_catalog_idx on public.products (catalog_id, grade_sort) where catalog_id is not null;
grant select (catalog_id, grade_name_en, grade_name_ar, grade_description_en, grade_description_ar, grade_image, grade_sort, is_sold_out) on public.products to authenticated;

-- ---------------------------------------------------------------------
-- Existing catalogue → one variety per variety name; each product is a grade
-- ---------------------------------------------------------------------
create or replace function app.slugify(t text) returns text
language sql immutable as $$
  select coalesce(nullif(trim(both '-' from regexp_replace(lower(coalesce(t, '')), '[^a-z0-9]+', '-', 'g')), ''), 'item')
$$;

create or replace function app.grade_ar(t text) returns text
language sql immutable as $$
  select case lower(coalesce(t, ''))
    when 'standard' then 'عادي' when 'classic' then 'كلاسيك' when 'premium' then 'ممتاز' when 'royal' then 'ملكي'
    when 'select' then 'مختار' when 'large' then 'كبير' when 'medium' then 'متوسط' when 'small' then 'صغير'
    when 'extra' then 'إكسترا' when 'vip' then 'VIP' else coalesce(t, 'عادي') end
$$;

insert into public.catalog_varieties (slug, name_en, name_ar, name_ur, description_en, description_ar, sort_order, is_published)
select distinct on (app.slugify(p.variety))
  app.slugify(p.variety), p.variety,
  coalesce((select x.name_ar from public.products x where x.variety = p.variety and lower(x.name_en) = lower(x.variety) limit 1), p.name_ar),
  p.name_ur, p.description_en, p.description_ar, p.sort_order, true
from public.products p
where not p.is_service and p.is_active
order by app.slugify(p.variety), (lower(p.name_en) = lower(p.variety)) desc, p.sort_order, p.name_en;

update public.products p set
  catalog_id = v.id,
  grade_name_en = coalesce(nullif(trim(p.grade), ''), 'Standard'),
  grade_name_ar = app.grade_ar(coalesce(nullif(trim(p.grade), ''), 'Standard')),
  grade_description_en = case when lower(p.name_en) <> lower(p.variety) then p.name_en end,
  grade_description_ar = case when lower(p.name_en) <> lower(p.variety) then p.name_ar end,
  grade_sort = p.selling_price::int
from public.catalog_varieties v
where v.slug = app.slugify(p.variety) and not p.is_service and p.is_active;

-- grades ordered by price (cheapest first) as a sensible start
update public.products p set grade_sort = r.n
from (select id, row_number() over (partition by catalog_id order by selling_price, name_en) as n from public.products where catalog_id is not null) r
where r.id = p.id;

-- ---------------------------------------------------------------------
-- Package options and custom-weight limits
-- ---------------------------------------------------------------------
create table public.shop_package_options (
  id uuid primary key default gen_random_uuid(),
  weight_kg numeric(8, 3) not null unique check (weight_kg > 0),
  sort_order int not null default 0,
  is_active boolean not null default true
);
insert into public.shop_package_options (weight_kg, sort_order) values (1, 1), (3, 2), (5, 3), (10, 4), (20, 5), (25, 6), (30, 7);
alter table public.shop_package_options enable row level security;
select app.policy_rw('shop_package_options', 'true', 'app.has_perm(''settings.manage'')');
create policy shop_package_options_delete on public.shop_package_options for delete to authenticated using (app.has_perm('settings.manage'));
grant select on public.shop_package_options to anon;

alter table public.settings
  add column shop_custom_weight boolean not null default true,
  add column shop_custom_min_kg numeric(8, 3) not null default 1 check (shop_custom_min_kg > 0),
  add column shop_custom_max_kg numeric(8, 3) not null default 100 check (shop_custom_max_kg > 0),
  add column shop_custom_step_kg numeric(8, 3) not null default 0.5 check (shop_custom_step_kg > 0),
  add column shop_max_boxes int not null default 100 check (shop_max_boxes between 1 and 10000),
  add column shop_prices_include_vat boolean not null default true,
  add column shop_enforce_stock boolean not null default true,
  add column shop_shipping_box_kg numeric(8, 2) not null default 20 check (shop_shipping_box_kg > 0),
  add column shop_madinah_names text not null default 'madinah,medina,madina,al madinah,al-madinah,المدينة,المدينة المنورة';

-- ---------------------------------------------------------------------
-- Delivery bands by destination and total weight (first match by sort wins).
-- fee null + is_quote = shipping is quoted after the order (owner to confirm).
-- ---------------------------------------------------------------------
create table public.shop_delivery_rules (
  id uuid primary key default gen_random_uuid(),
  zone text not null check (zone in ('madinah', 'saudi', 'international')),
  min_kg numeric(10, 3) not null default 0 check (min_kg >= 0),
  max_kg numeric(10, 3) check (max_kg is null or max_kg >= min_kg),
  fee numeric(12, 2) check (fee is null or fee >= 0),
  is_free boolean not null default false,
  is_quote boolean not null default false,
  label_en text,
  label_ar text,
  sort_order int not null default 0,
  is_active boolean not null default true
);
-- the reference policy; bands it does not define are "quoted" until the owner sets a fee
insert into public.shop_delivery_rules (zone, min_kg, max_kg, fee, is_free, is_quote, label_en, label_ar, sort_order) values
  ('madinah', 5, null, 0, true, false, 'Free delivery in Madinah from 5 kg', 'توصيل مجاني داخل المدينة من 5 كغ', 1),
  ('madinah', 0, 4.999, null, false, true, 'Delivery fee confirmed after your order', 'تُؤكد رسوم التوصيل بعد الطلب', 2),
  ('saudi', 10, 20, 0, true, false, 'Free delivery in Saudi Arabia for 10–20 kg', 'توصيل مجاني داخل المملكة من 10 إلى 20 كغ', 3),
  ('saudi', 30, null, 0, true, false, 'Free delivery in Saudi Arabia for 30 kg and more', 'توصيل مجاني داخل المملكة لـ 30 كغ فأكثر', 4),
  ('saudi', 0, null, null, false, true, 'Shipping quoted after your order', 'تُسعّر الشحنة بعد الطلب', 5),
  ('international', 0, null, null, false, true, 'International shipping quoted by destination', 'يُسعّر الشحن الدولي حسب الوجهة', 6);
alter table public.shop_delivery_rules enable row level security;
select app.policy_rw('shop_delivery_rules', 'true', 'app.has_perm(''settings.manage'')');
create policy shop_delivery_rules_delete on public.shop_delivery_rules for delete to authenticated using (app.has_perm('settings.manage'));
grant select on public.shop_delivery_rules to anon;

-- ---------------------------------------------------------------------
-- Purchase-time snapshots (orders keep names / grades / prices even after renames)
-- ---------------------------------------------------------------------
alter table public.sale_items add column name_en_snapshot text, add column name_ar_snapshot text;
grant select (name_en_snapshot, name_ar_snapshot) on public.sale_items to authenticated;
update public.sale_items si set name_en_snapshot = p.name_en, name_ar_snapshot = p.name_ar from public.products p where p.id = si.product_id;

create or replace function app.sale_item_snapshot() returns trigger
language plpgsql security definer set search_path = public, app as $$
begin
  select name_en, name_ar into new.name_en_snapshot, new.name_ar_snapshot from public.products where id = new.product_id;
  return new;
end $$;
create trigger sale_items_snapshot before insert on public.sale_items for each row execute function app.sale_item_snapshot();

alter table public.online_order_items
  add column name_en text,
  add column name_ar text,
  add column grade_en text,
  add column grade_ar text,
  add column variety_slug text,
  add column package_kg numeric(10, 3),
  add column boxes int check (boxes is null or boxes > 0);
alter table public.online_orders
  add column delivery_zone text,
  add column total_kg numeric(12, 3),
  add column shipping_quote boolean not null default false,
  add column packing_note text,
  add column vat_included boolean not null default false;

-- ---------------------------------------------------------------------
-- Public catalogue (no costs)
-- ---------------------------------------------------------------------
create or replace view public.v_shop_catalog as
select v.id, v.slug, v.name_en, v.name_ar, v.name_ur, v.description_en, v.description_ar, v.origin_en, v.origin_ar, v.sort_order, v.default_grade_id,
  coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', p.id, 'slug', p.slug, 'sku', p.sku, 'name_en', coalesce(p.grade_name_en, p.grade, 'Standard'), 'name_ar', coalesce(p.grade_name_ar, p.grade_name_en, p.grade, 'عادي'),
      'description_en', p.grade_description_en, 'description_ar', p.grade_description_ar, 'price', p.selling_price, 'unit', p.unit,
      'image', coalesce(p.grade_image, (select pi.src from public.product_images pi where pi.product_id = p.id order by pi.sort_order, pi.created_at limit 1)),
      'sold_out', p.is_sold_out or (st.shop_enforce_stock and app.shop_available(p.id) <= 0),
      'available', case when st.shop_enforce_stock then round(app.shop_available(p.id), 3) end) order by p.grade_sort, p.selling_price)
    from public.products p
    where p.catalog_id = v.id and p.is_active and p.is_online and not p.is_service and p.selling_price > 0), '[]'::jsonb) as grades,
  coalesce((
    select jsonb_agg(distinct jsonb_build_object('src', pi.src, 'alt_en', pi.alt_en, 'alt_ar', pi.alt_ar))
    from public.product_images pi join public.products p on p.id = pi.product_id
    where p.catalog_id = v.id and p.is_active), '[]'::jsonb) as images
from public.catalog_varieties v
cross join public.settings st
where v.is_published and st.id = 1 and st.shop_enabled;

create or replace view public.v_shop_settings as
select shop_enabled, shop_delivery_fee, shop_free_delivery_over, shop_cod_enabled, shop_bank_enabled, shop_bank_details_en, shop_bank_details_ar,
  shop_min_order, vat_enabled, vat_rate, (select selling_price from public.products where slug = 'greeting-card') as card_price,
  shop_custom_weight, shop_custom_min_kg, shop_custom_max_kg, shop_custom_step_kg, shop_max_boxes, shop_prices_include_vat, shop_shipping_box_kg
from public.settings where id = 1;

grant select on public.v_shop_catalog, public.v_shop_settings to anon, authenticated;

-- ---------------------------------------------------------------------
-- Delivery quote for a destination and weight
-- ---------------------------------------------------------------------
create or replace function app.delivery_zone(p_country text, p_city text) returns text
language sql stable security definer set search_path = public, app as $$
  select case
    when upper(coalesce(nullif(trim(p_country), ''), 'SA')) <> 'SA' then 'international'
    when exists (select 1 from public.settings st, unnest(string_to_array(st.shop_madinah_names, ',')) n
                 where st.id = 1 and length(trim(n)) > 0 and lower(coalesce(p_city, '')) like '%' || lower(trim(n)) || '%') then 'madinah'
    else 'saudi' end
$$;

create or replace function app.delivery_quote(p_zone text, p_kg numeric) returns jsonb
language sql stable security definer set search_path = public, app as $$
  select coalesce((
    select jsonb_build_object('fee', case when r.is_free then 0 else r.fee end, 'free', r.is_free, 'quote', r.is_quote or (not r.is_free and r.fee is null),
      'label_en', r.label_en, 'label_ar', r.label_ar)
    from public.shop_delivery_rules r
    where r.is_active and r.zone = p_zone and p_kg >= r.min_kg and (r.max_kg is null or p_kg <= r.max_kg)
    order by r.sort_order limit 1),
    jsonb_build_object('fee', null, 'free', false, 'quote', true, 'label_en', 'Shipping quoted after your order', 'label_ar', 'تُسعّر الشحنة بعد الطلب'))
$$;

-- is this package weight allowed (a preset, or a custom weight within limits and step)?
create or replace function app.package_ok(p_kg numeric) returns boolean
language sql stable security definer set search_path = public, app as $$
  select exists (select 1 from public.shop_package_options where is_active and weight_kg = p_kg)
    or exists (select 1 from public.settings st where st.id = 1 and st.shop_custom_weight
               and p_kg between st.shop_custom_min_kg and st.shop_custom_max_kg
               and abs(p_kg / st.shop_custom_step_kg - round(p_kg / st.shop_custom_step_kg)) < 0.000001)
$$;

/*
 * Shop pricing. items: [{ product_id, package_kg, boxes }] for packages, or
 * [{ product_id, qty, box_no }] for gift-box contents. Also country, city,
 * fulfilment, coupon, phone, boxes (gift boxes), expected?: [{product_id, price}].
 */
create or replace function app.shop_price(p jsonb) returns jsonb
language plpgsql stable security definer set search_path = public, app as $$
declare
  st public.settings;
  v_lines jsonb := '[]';
  v_promo jsonb;
  v_it jsonb;
  v_prod public.products;
  v_var public.catalog_varieties;
  v_pkg numeric;
  v_boxes int;
  v_qty numeric;
  v_sub numeric := 0;
  v_items_sub numeric := 0;
  v_kg numeric := 0;
  v_box jsonb;
  v_opt record;
  v_fee numeric := 0;
  v_disc numeric;
  v_vat numeric := 0;
  v_card numeric := coalesce((select selling_price from public.products where slug = 'greeting-card'), 0);
  v_customer uuid;
  v_need jsonb := '{}';
  v_k text;
  v_zone text;
  v_dq jsonb := jsonb_build_object('fee', 0, 'free', true, 'quote', false);
  v_quote boolean := false;
  v_boxes_ship int;
begin
  select * into st from public.settings where id = 1;
  if not st.shop_enabled then raise exception 'The online shop is closed at the moment.' using errcode = 'P0001'; end if;
  if jsonb_array_length(coalesce(p -> 'items', '[]')) = 0 then raise exception 'Your basket is empty.' using errcode = '22023'; end if;
  if jsonb_array_length(p -> 'items') > 60 then raise exception 'Too many items.' using errcode = '22023'; end if;

  for v_it in select * from jsonb_array_elements(p -> 'items') loop
    select * into v_prod from public.products where id = (v_it ->> 'product_id')::uuid
      and is_active and is_online and not is_service and selling_price > 0
      and (is_published or catalog_id is not null);
    if v_prod.id is null then raise exception 'A product in your basket is no longer available.' using errcode = 'P0002'; end if;
    select * into v_var from public.catalog_varieties where id = v_prod.catalog_id;
    if v_prod.catalog_id is not null and not coalesce(v_var.is_published, false) then
      raise exception 'A product in your basket is no longer available.' using errcode = 'P0002';
    end if;
    if v_prod.is_sold_out then
      raise exception '% — % is sold out.', coalesce(v_var.name_en, v_prod.name_en), coalesce(v_prod.grade_name_en, v_prod.grade, '') using errcode = 'P0001';
    end if;
    -- a price the shopper saw that has since changed must be re-confirmed
    if (v_it ->> 'expected_price') is not null and (v_it ->> 'expected_price')::numeric <> v_prod.selling_price then
      raise exception 'The price of % changed to % SAR per kg. Please review your bag.', coalesce(v_var.name_en || ' ' || coalesce(v_prod.grade_name_en, ''), v_prod.name_en), v_prod.selling_price using errcode = 'P0001';
    end if;

    v_pkg := nullif(v_it ->> 'package_kg', '')::numeric;
    v_boxes := nullif(v_it ->> 'boxes', '')::int;
    if v_pkg is not null then
      if not app.package_ok(v_pkg) then
        raise exception 'Package weight % kg is not allowed (custom weights % to % kg, in steps of % kg).', v_pkg, st.shop_custom_min_kg, st.shop_custom_max_kg, st.shop_custom_step_kg using errcode = '22023';
      end if;
      if v_boxes is null or v_boxes < 1 or v_boxes > st.shop_max_boxes then
        raise exception 'Choose between 1 and % boxes.', st.shop_max_boxes using errcode = '22023';
      end if;
      v_qty := round(v_pkg * v_boxes, 3);
    else
      v_qty := round((v_it ->> 'qty')::numeric, 3);
      if v_qty is null or v_qty <= 0 or v_qty > 500 then raise exception 'Choose a valid weight or quantity for %.', v_prod.name_en using errcode = '22023'; end if;
    end if;
    if v_prod.unit <> 'kg' and v_qty <> trunc(v_qty) then raise exception '% is sold in whole units.', v_prod.name_en using errcode = '22023'; end if;
    v_need := jsonb_set(v_need, array[v_prod.id::text], to_jsonb(coalesce((v_need ->> v_prod.id::text)::numeric, 0) + v_qty));
    v_lines := v_lines || jsonb_build_array(jsonb_build_object(
      'product_id', v_prod.id, 'qty', v_qty, 'unit_price', v_prod.selling_price, 'line_total', round(v_qty * v_prod.selling_price, 2),
      'box_no', (v_it ->> 'box_no')::int, 'kind', 'item', 'package_kg', v_pkg, 'boxes', v_boxes,
      'name_en', coalesce(v_var.name_en, v_prod.name_en), 'name_ar', coalesce(v_var.name_ar, v_prod.name_ar),
      'grade_en', coalesce(v_prod.grade_name_en, v_prod.grade), 'grade_ar', coalesce(v_prod.grade_name_ar, v_prod.grade_name_en, v_prod.grade),
      'variety_slug', v_var.slug));
    v_items_sub := v_items_sub + round(v_qty * v_prod.selling_price, 2);
    if v_prod.unit = 'kg' then v_kg := v_kg + v_qty; else v_kg := v_kg + v_qty * v_prod.weight_kg; end if;
  end loop;

  if st.shop_enforce_stock then
    for v_k in select jsonb_object_keys(v_need) loop
      if (v_need ->> v_k)::numeric > app.shop_available(v_k::uuid) then
        raise exception 'Only % kg left of %.', round(app.shop_available(v_k::uuid), 3), (select name_en from public.products where id = v_k::uuid) using errcode = 'P0001';
      end if;
    end loop;
  end if;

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
    if coalesce((v_box ->> 'card')::boolean, false) then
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

  -- delivery: by destination zone and total weight
  v_zone := case when p ->> 'fulfilment' = 'pickup' then 'pickup' else app.delivery_zone(p ->> 'country', p ->> 'city') end;
  if v_zone <> 'pickup' then
    if (v_promo ->> 'free_delivery')::boolean then
      v_dq := jsonb_build_object('fee', 0, 'free', true, 'quote', false, 'label_en', 'Free delivery (offer)', 'label_ar', 'توصيل مجاني (عرض)');
    else
      v_dq := app.delivery_quote(v_zone, v_kg);
    end if;
    v_quote := (v_dq ->> 'quote')::boolean;
    v_fee := coalesce((v_dq ->> 'fee')::numeric, 0);
  end if;
  v_boxes_ship := ceil(v_kg / st.shop_shipping_box_kg)::int;

  if st.vat_enabled then
    if st.shop_prices_include_vat then
      v_vat := round((v_sub - v_disc + v_fee) - (v_sub - v_disc + v_fee) / (1 + st.vat_rate / 100), 2);
    else
      v_vat := round((v_sub - v_disc + v_fee) * st.vat_rate / 100, 2);
    end if;
  end if;

  return jsonb_build_object('lines', v_lines, 'subtotal', v_sub, 'discount', v_disc, 'delivery_fee', v_fee, 'vat', v_vat,
    'vat_included', st.vat_enabled and st.shop_prices_include_vat,
    'total', v_sub - v_disc + v_fee + case when st.vat_enabled and not st.shop_prices_include_vat then v_vat else 0 end,
    'total_kg', round(v_kg, 3), 'zone', v_zone, 'delivery', v_dq, 'shipping_quote', v_quote,
    'packing', jsonb_build_object('boxes', v_boxes_ship, 'box_kg', st.shop_shipping_box_kg),
    'promotions', v_promo -> 'applied', 'coupon_error', v_promo -> 'coupon_error', 'customer_id', v_customer);
end $$;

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
  if p ->> 'fulfilment' = 'delivery' and length(trim(coalesce(p ->> 'city', ''))) < 2 then
    raise exception 'Please enter the delivery city.' using errcode = '22023';
  end if;
  if nullif(p ->> 'ip_hash', '') is not null and
     (select count(*) from public.online_orders where ip_hash = p ->> 'ip_hash' and created_at > now() - interval '1 hour') >= 6 then
    raise exception 'Too many orders from this connection. Please call or WhatsApp us.' using errcode = 'P0001';
  end if;

  perform 1 from public.products where id in (select (i ->> 'product_id')::uuid from jsonb_array_elements(p -> 'items') i) order by id for update;
  q := app.shop_price(p);
  if q ->> 'coupon_error' is not null then raise exception '%', q ->> 'coupon_error' using errcode = 'P0001'; end if;

  v_no := app.next_doc_no('WEB');
  insert into public.online_orders (order_no, customer_name, phone, email, whatsapp_opt_in, fulfilment, city, address, hotel, country, preferred_date,
    notes, payment_method, coupon, subtotal, discount, delivery_fee, vat_amount, total, promotions, locale, customer_id, ip_hash,
    delivery_zone, total_kg, shipping_quote, packing_note, vat_included)
  values (v_no, trim(p ->> 'name'), trim(p ->> 'phone'), nullif(lower(trim(p ->> 'email')), ''), coalesce((p ->> 'whatsapp_opt_in')::boolean, false),
    p ->> 'fulfilment', nullif(trim(p ->> 'city'), ''), nullif(trim(p ->> 'address'), ''), nullif(trim(p ->> 'hotel'), ''), upper(coalesce(nullif(p ->> 'country', ''), 'SA')),
    nullif(p ->> 'preferred_date', '')::date, nullif(trim(p ->> 'notes'), ''), p ->> 'payment_method', upper(nullif(trim(p ->> 'coupon'), '')),
    (q ->> 'subtotal')::numeric, (q ->> 'discount')::numeric, (q ->> 'delivery_fee')::numeric, (q ->> 'vat')::numeric, (q ->> 'total')::numeric,
    coalesce(q -> 'promotions', '[]'), coalesce(nullif(p ->> 'locale', ''), 'en'), (q ->> 'customer_id')::uuid, nullif(p ->> 'ip_hash', ''),
    q ->> 'zone', (q ->> 'total_kg')::numeric, coalesce((q ->> 'shipping_quote')::boolean, false),
    case when (q -> 'packing' ->> 'boxes')::int > 1 then 'Ships in ' || (q -> 'packing' ->> 'boxes') || ' boxes of up to ' || (q -> 'packing' ->> 'box_kg') || ' kg' end,
    coalesce((q ->> 'vat_included')::boolean, false))
  returning id, token into v_id, v_token;

  for v_l in select * from jsonb_array_elements(q -> 'lines') loop
    v_n := v_n + 1;
    insert into public.online_order_items (order_id, line_no, product_id, qty, unit_price, line_total, box_no, kind, name_en, name_ar, grade_en, grade_ar, variety_slug, package_kg, boxes)
    values (v_id, v_n, (v_l ->> 'product_id')::uuid, (v_l ->> 'qty')::numeric, (v_l ->> 'unit_price')::numeric, (v_l ->> 'line_total')::numeric,
      (v_l ->> 'box_no')::int, v_l ->> 'kind', v_l ->> 'name_en', v_l ->> 'name_ar', v_l ->> 'grade_en', v_l ->> 'grade_ar', v_l ->> 'variety_slug',
      nullif(v_l ->> 'package_kg', '')::numeric, nullif(v_l ->> 'boxes', '')::int);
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

-- staff can set the shipping charge on a quoted order before confirming it
create or replace function public.online_order_set_shipping(p_id uuid, p_fee numeric) returns void
language plpgsql security definer set search_path = public, app as $$
declare o public.online_orders; st public.settings; v_vat numeric := 0;
begin
  perform app.require_perm('orders.manage');
  select * into st from public.settings where id = 1;
  select * into o from public.online_orders where id = p_id for update;
  if o.id is null or o.status <> 'pending' then raise exception 'Shipping can be set only on a new order.' using errcode = 'P0001'; end if;
  if p_fee is null or p_fee < 0 then raise exception 'Enter a valid shipping charge.' using errcode = '22023'; end if;
  if st.vat_enabled then
    v_vat := case when o.vat_included then round((o.subtotal - o.discount + p_fee) - (o.subtotal - o.discount + p_fee) / (1 + st.vat_rate / 100), 2)
                  else round((o.subtotal - o.discount + p_fee) * st.vat_rate / 100, 2) end;
  end if;
  update public.online_orders set delivery_fee = p_fee, shipping_quote = false, vat_amount = v_vat,
    total = subtotal - discount + p_fee + case when o.vat_included then 0 else v_vat end where id = o.id;
  insert into public.online_order_events (order_id, status, note) values (o.id, 'pending', 'Shipping set to ' || p_fee || ' SAR');
end $$;

-- confirm: VAT-inclusive shop prices are converted to net prices on the invoice
create or replace function public.online_order_confirm(p_id uuid, p_storage uuid default null) returns uuid
language plpgsql security definer set search_path = public, app as $$
declare
  o public.online_orders;
  st public.settings;
  v_customer uuid;
  v_storage uuid := p_storage;
  v_sale uuid;
  v_lines jsonb;
  v_div numeric := 1;
  v_fee_product uuid := (select id from public.products where slug = 'delivery-charge');
begin
  perform app.require_perm('orders.manage');
  select * into st from public.settings where id = 1;
  select * into o from public.online_orders where id = p_id for update;
  if o.id is null or o.status <> 'pending' then raise exception 'Only a pending order can be confirmed.' using errcode = 'P0001'; end if;
  if o.shipping_quote and o.fulfilment = 'delivery' then raise exception 'Set the shipping charge for this order first.' using errcode = 'P0001'; end if;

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
    select s into v_storage from app.shop_storages() s
    where not exists (
      select 1 from public.online_order_items i join public.products p on p.id = i.product_id
      where i.order_id = o.id and not p.is_service
        and coalesce((select sum(m.qty) from public.stock_movements m where m.product_id = i.product_id and m.storage_id = s), 0)
            < (select sum(i2.qty) from public.online_order_items i2 where i2.order_id = o.id and i2.product_id = i.product_id))
    limit 1;
    if v_storage is null then raise exception 'No single storage has every item in stock. Pick a storage or transfer stock first.' using errcode = 'P0001'; end if;
  end if;

  if o.vat_included and st.vat_enabled then v_div := 1 + st.vat_rate / 100; end if;
  select jsonb_agg(jsonb_build_object('product_id', product_id, 'qty', qty, 'unit_price', round(unit_price / v_div, 2)) order by line_no) into v_lines
  from public.online_order_items where order_id = o.id;
  if o.delivery_fee > 0 then
    v_lines := v_lines || jsonb_build_array(jsonb_build_object('product_id', v_fee_product, 'qty', 1, 'unit_price', round(o.delivery_fee / v_div, 2)));
  end if;

  perform set_config('app.approved_perms', concat_ws(',', nullif(current_setting('app.approved_perms', true), ''), 'sales.discount,sales.price_override'), true);
  v_sale := public.sale_create(jsonb_build_object(
    'customer_id', v_customer, 'storage_id', v_storage, 'lines', v_lines, 'discount_amount', round(o.discount / v_div, 2), 'channel', 'online',
    'notes', 'Online order ' || o.order_no || coalesce(' — ' || o.notes, ''), 'fulfilment', o.fulfilment,
    'buyer', jsonb_build_object('name', o.customer_name, 'phone', o.phone),
    'delivery', case when o.fulfilment = 'delivery' then jsonb_build_object('scheduled_date', coalesce(o.preferred_date, app.today()),
      'address', concat_ws(', ', o.hotel, o.address, o.city, nullif(o.country, 'SA')), 'notes', o.notes) end));

  update public.promotion_redemptions set sale_id = v_sale where online_order_id = o.id;
  update public.online_orders set status = 'confirmed', customer_id = v_customer, sale_id = v_sale, confirmed_by = auth.uid(), confirmed_at = now() where id = o.id;
  insert into public.online_order_events (order_id, status, note) values (o.id, 'confirmed', 'Invoice ' || (select invoice_no from public.sales where id = v_sale));
  return v_sale;
end $$;

-- tracking also returns the package breakdown
create or replace function public.shop_track(p_order_no text, p_key text) returns jsonb
language sql stable security definer set search_path = public, app as $$
  select jsonb_build_object(
    'order_no', o.order_no, 'status', o.status, 'created_at', o.created_at, 'fulfilment', o.fulfilment, 'payment_method', o.payment_method,
    'payment_status', coalesce((select payment_status::text from public.sales where id = o.sale_id), 'unpaid'),
    'subtotal', o.subtotal, 'discount', o.discount, 'delivery_fee', o.delivery_fee, 'vat', o.vat_amount, 'total', o.total, 'name', o.customer_name,
    'vat_included', o.vat_included, 'shipping_quote', o.shipping_quote, 'total_kg', o.total_kg, 'packing_note', o.packing_note,
    'items', (select jsonb_agg(jsonb_build_object(
                'name_en', coalesce(i.name_en, p.name_en), 'name_ar', coalesce(i.name_ar, p.name_ar), 'grade_en', i.grade_en, 'grade_ar', i.grade_ar,
                'qty', i.qty, 'unit', p.unit, 'unit_price', i.unit_price, 'line_total', i.line_total, 'kind', i.kind, 'box_no', i.box_no,
                'package_kg', i.package_kg, 'boxes', i.boxes) order by i.line_no)
              from public.online_order_items i join public.products p on p.id = i.product_id where i.order_id = o.id),
    'events', (select jsonb_agg(jsonb_build_object('status', e.status, 'at', e.created_at) order by e.created_at) from public.online_order_events e where e.order_id = o.id))
  from public.online_orders o
  where upper(o.order_no) = upper(trim(p_order_no))
    and (o.token = p_key or (length(regexp_replace(coalesce(p_key, ''), '\D', '', 'g')) >= 4
         and right(regexp_replace(o.phone, '\D', '', 'g'), length(regexp_replace(p_key, '\D', '', 'g'))) = regexp_replace(p_key, '\D', '', 'g')))
$$;

-- ---------------------------------------------------------------------
-- Admin: varieties and grades without code changes
-- ---------------------------------------------------------------------
-- p: { id?, slug, name_en, name_ar, name_ur?, description_en?, description_ar?, origin_en?, origin_ar?, is_published, sort_order?, default_grade_id? }
create or replace function public.catalog_variety_save(p jsonb) returns uuid
language plpgsql security definer set search_path = public, app as $$
declare v_id uuid := nullif(p ->> 'id', '')::uuid; v_new boolean := v_id is null; g text; n int := 0; v_old public.catalog_varieties;
begin
  perform app.require_perm('products.manage');
  if v_new then
    insert into public.catalog_varieties (slug, name_en, name_ar, name_ur, description_en, description_ar, origin_en, origin_ar, is_published, sort_order)
    values (app.slugify(coalesce(nullif(p ->> 'slug', ''), p ->> 'name_en')), trim(p ->> 'name_en'), trim(p ->> 'name_ar'), nullif(trim(p ->> 'name_ur'), ''),
      nullif(trim(p ->> 'description_en'), ''), nullif(trim(p ->> 'description_ar'), ''), nullif(trim(p ->> 'origin_en'), ''), nullif(trim(p ->> 'origin_ar'), ''),
      coalesce((p ->> 'is_published')::boolean, false), coalesce((p ->> 'sort_order')::int, 0))
    returning id into v_id;
    -- the default four-grade template, unpriced and hidden until the owner sets prices
    foreach g in array array['Standard', 'Classic', 'Premium', 'Royal'] loop
      n := n + 1;
      perform public.catalog_grade_save(jsonb_build_object('catalog_id', v_id, 'name_en', g, 'name_ar', app.grade_ar(g), 'price', 0, 'sort', n, 'active', false));
    end loop;
  else
    select * into v_old from public.catalog_varieties where id = v_id;
    update public.catalog_varieties set slug = app.slugify(coalesce(nullif(p ->> 'slug', ''), slug)), name_en = trim(p ->> 'name_en'), name_ar = trim(p ->> 'name_ar'),
      name_ur = nullif(trim(p ->> 'name_ur'), ''), description_en = nullif(trim(p ->> 'description_en'), ''), description_ar = nullif(trim(p ->> 'description_ar'), ''),
      origin_en = nullif(trim(p ->> 'origin_en'), ''), origin_ar = nullif(trim(p ->> 'origin_ar'), ''), is_published = coalesce((p ->> 'is_published')::boolean, is_published),
      sort_order = coalesce((p ->> 'sort_order')::int, sort_order),
      default_grade_id = case when p ? 'default_grade_id' then nullif(p ->> 'default_grade_id', '')::uuid else default_grade_id end
    where id = v_id;
    if not found then raise exception 'Variety not found.' using errcode = 'P0002'; end if;
    -- grades named "<variety> — <grade>" follow a variety rename; hand-named products keep their names
    update public.products set
      name_en = case when name_en = v_old.name_en || ' — ' || coalesce(grade_name_en, '') then trim(p ->> 'name_en') || ' — ' || coalesce(grade_name_en, '') else name_en end,
      name_ar = case when name_ar = v_old.name_ar || ' — ' || coalesce(grade_name_ar, grade_name_en, '') then trim(p ->> 'name_ar') || ' — ' || coalesce(grade_name_ar, grade_name_en, '') else name_ar end,
      variety = trim(p ->> 'name_en')
    where catalog_id = v_id;
  end if;
  return v_id;
end $$;

-- p: { id?, catalog_id, name_en, name_ar, description_en?, description_ar?, price, image?, sort?, active, sold_out? }
create or replace function public.catalog_grade_save(p jsonb) returns uuid
language plpgsql security definer set search_path = public, app as $$
declare
  v_id uuid := nullif(p ->> 'id', '')::uuid;
  v public.catalog_varieties;
  v_slug text;
  v_price numeric := round(coalesce((p ->> 'price')::numeric, 0), 2);
  v_active boolean := coalesce((p ->> 'active')::boolean, true);
begin
  perform app.require_perm('products.manage');
  select * into v from public.catalog_varieties where id = coalesce(nullif(p ->> 'catalog_id', '')::uuid, (select catalog_id from public.products where id = v_id));
  if v.id is null then raise exception 'Variety not found.' using errcode = 'P0002'; end if;
  if length(trim(coalesce(p ->> 'name_en', ''))) = 0 then raise exception 'Enter the grade name.' using errcode = '22023'; end if;
  if v_price < 0 then raise exception 'Price cannot be negative.' using errcode = '22023'; end if;
  if v_active and v_price <= 0 then raise exception 'Set a price per kg before activating the grade.' using errcode = '22023'; end if;
  if v_id is null then
    v_slug := v.slug || '-' || app.slugify(p ->> 'name_en');
    while exists (select 1 from public.products where slug = v_slug) loop v_slug := v_slug || '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 4); end loop;
    insert into public.products (slug, name_en, name_ar, name_ur, variety, grade, unit, weight_kg, selling_price, is_published, is_online, catalog_id,
      grade_name_en, grade_name_ar, grade_description_en, grade_description_ar, grade_image, grade_sort, is_sold_out)
    values (v_slug, v.name_en || ' — ' || trim(p ->> 'name_en'), v.name_ar || ' — ' || coalesce(nullif(trim(p ->> 'name_ar'), ''), trim(p ->> 'name_en')),
      v.name_ur, v.name_en, trim(p ->> 'name_en'), 'kg', 1, v_price, false, v_active, v.id,
      trim(p ->> 'name_en'), coalesce(nullif(trim(p ->> 'name_ar'), ''), trim(p ->> 'name_en')), nullif(trim(p ->> 'description_en'), ''), nullif(trim(p ->> 'description_ar'), ''),
      nullif(p ->> 'image', ''), coalesce((p ->> 'sort')::int, (select coalesce(max(grade_sort), 0) + 1 from public.products where catalog_id = v.id)),
      coalesce((p ->> 'sold_out')::boolean, false))
    returning id into v_id;
  else
    update public.products set
      name_en = case when name_en = v.name_en || ' — ' || coalesce(grade_name_en, '') then v.name_en || ' — ' || trim(p ->> 'name_en') else name_en end,
      name_ar = case when name_ar = v.name_ar || ' — ' || coalesce(grade_name_ar, grade_name_en, '') then v.name_ar || ' — ' || coalesce(nullif(trim(p ->> 'name_ar'), ''), trim(p ->> 'name_en')) else name_ar end,
      grade_name_en = trim(p ->> 'name_en'), grade_name_ar = coalesce(nullif(trim(p ->> 'name_ar'), ''), trim(p ->> 'name_en')),
      grade = trim(p ->> 'name_en'), grade_description_en = nullif(trim(p ->> 'description_en'), ''), grade_description_ar = nullif(trim(p ->> 'description_ar'), ''),
      grade_image = case when p ? 'image' then nullif(p ->> 'image', '') else grade_image end, selling_price = v_price, is_online = v_active,
      grade_sort = coalesce((p ->> 'sort')::int, grade_sort), is_sold_out = coalesce((p ->> 'sold_out')::boolean, is_sold_out)
    where id = v_id and catalog_id = v.id;
    if not found then raise exception 'Grade not found.' using errcode = 'P0002'; end if;
  end if;
  return v_id;
end $$;

-- removing a grade: deleted outright if it was never used, otherwise hidden (history keeps its snapshots)
create or replace function public.catalog_grade_remove(p_id uuid) returns text
language plpgsql security definer set search_path = public, app as $$
begin
  perform app.require_perm('products.manage');
  if exists (select 1 from public.sale_items where product_id = p_id) or exists (select 1 from public.stock_movements where product_id = p_id)
     or exists (select 1 from public.online_order_items where product_id = p_id) or exists (select 1 from public.purchase_items where product_id = p_id) then
    update public.products set is_online = false, catalog_id = null where id = p_id;
    update public.catalog_varieties set default_grade_id = null where default_grade_id = p_id;
    return 'hidden';
  end if;
  update public.catalog_varieties set default_grade_id = null where default_grade_id = p_id;
  delete from public.product_images where product_id = p_id;
  delete from public.products where id = p_id;
  return 'deleted';
end $$;

create or replace function public.catalog_grades_reorder(p_catalog uuid, p_ids uuid[]) returns void
language plpgsql security definer set search_path = public, app as $$
begin
  perform app.require_perm('products.manage');
  update public.products p set grade_sort = x.n
  from unnest(p_ids) with ordinality as x(id, n) where p.id = x.id and p.catalog_id = p_catalog;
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
