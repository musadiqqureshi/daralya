-- =====================================================================
-- Phase 1 POS: five independent carts per cashier, Admin/Manager approval
-- for restricted edits (enforced in the database), Card + STC Pay methods.
--
-- Approval flow: the manager types their own approval PIN on the counter
-- device (sales staff never learn a manager's login). approval_grant()
-- checks the PIN and records who approved what, why, old → new value. The
-- approval id is then passed to the protected action, which consumes it
-- once and only for the cashier who asked for it, within 10 minutes.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Payment methods used at the counter
-- ---------------------------------------------------------------------
insert into public.payment_methods (code, name_en, name_ar, requires_verification, sort_order) values
  ('card', 'Card (mada / Visa)', 'بطاقة (مدى / فيزا)', false, 5),
  ('stc_pay', 'STC Pay', 'STC Pay', false, 6)
on conflict (code) do nothing;

-- ---------------------------------------------------------------------
-- New permissions
-- ---------------------------------------------------------------------
insert into public.permissions (code, module, label_en, label_ar) values
  ('sales.approve', 'sales', 'Approve restricted POS edits with PIN', 'اعتماد التعديلات المقيدة في نقطة البيع برمز'),
  ('sales.discount', 'sales', 'Give discounts / change totals', 'منح الخصومات وتعديل الإجماليات'),
  ('sales.return', 'sales', 'Process returns and refunds', 'تنفيذ المرتجعات والمبالغ المستردة'),
  ('pos.remove_item', 'sales', 'Remove or reduce items on a saved bill', 'حذف أو تقليل أصناف من فاتورة محفوظة')
on conflict (code) do nothing;

insert into public.role_permissions (role, permission)
select 'manager'::public.app_role, unnest(array['sales.approve', 'sales.discount', 'sales.return', 'pos.remove_item', 'sales.price_override', 'sales.cancel'])
on conflict do nothing;

-- The requirements make price changes an Admin/Manager approval. Salesmen
-- no longer sell below list on their own (0010 allowed it); the owner can
-- still grant it to a named user in Users & Permissions.
delete from public.role_permissions where role = 'sales' and permission = 'sales.price_override';

-- ---------------------------------------------------------------------
-- has_perm honours a permission granted by a consumed approval for the
-- rest of the current transaction only (set by app.use_approval).
-- ---------------------------------------------------------------------
create or replace function app.has_perm(p_code text) returns boolean
language sql stable security definer set search_path = public, app as $$
  select coalesce((
    select case
      when not pr.is_active then false
      when pr.role = 'owner' then true
      when p_code = any (string_to_array(nullif(current_setting('app.approved_perms', true), ''), ',')) then true
      when up.granted is not null then up.granted
      else exists (select 1 from public.role_permissions rp where rp.role = pr.role and rp.permission = p_code)
    end
    from public.profiles pr
    left join public.user_permissions up on up.user_id = pr.id and up.permission = p_code
    where pr.id = auth.uid()
  ), false)
$$;

-- ---------------------------------------------------------------------
-- Approval PINs (hashed, never readable through the API)
-- ---------------------------------------------------------------------
create table app.approval_pins (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  salt text not null,
  pin_hash text not null,
  failed_attempts int not null default 0,
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);
revoke all on app.approval_pins from public, anon, authenticated;

create or replace function app.pin_hash(p_salt text, p_pin text) returns text
language sql immutable as $$ select encode(sha256(convert_to(p_salt || ':' || p_pin, 'UTF8')), 'hex') $$;

-- the signed-in Admin/Manager sets their own approval PIN (4–8 digits)
create or replace function public.approval_pin_set(p_pin text) returns void
language plpgsql security definer set search_path = public, app as $$
declare v_salt text := replace(gen_random_uuid()::text, '-', '');
begin
  perform app.require_perm('sales.approve');
  if p_pin is null or p_pin !~ '^[0-9]{4,8}$' then
    raise exception 'The approval PIN must be 4 to 8 digits.' using errcode = '22023';
  end if;
  insert into app.approval_pins (user_id, salt, pin_hash) values (auth.uid(), v_salt, app.pin_hash(v_salt, p_pin))
  on conflict (user_id) do update set salt = excluded.salt, pin_hash = excluded.pin_hash, failed_attempts = 0, locked_until = null, updated_at = now();
  insert into public.audit_logs (user_id, action, table_name, record_id, reason)
  values (auth.uid(), 'update', 'approval_pins', auth.uid()::text, 'Approval PIN set');
end $$;

create or replace function public.approval_pin_status() returns boolean
language sql stable security definer set search_path = public, app as $$
  select exists (select 1 from app.approval_pins where user_id = auth.uid())
$$;

-- who can approve at the counter (name only)
create or replace function public.approvers_list() returns table (id uuid, full_name text, role public.app_role)
language sql stable security definer set search_path = public, app as $$
  select pr.id, pr.full_name, pr.role
  from public.profiles pr
  join app.approval_pins ap on ap.user_id = pr.id
  where app.is_staff() and pr.is_active and pr.id <> auth.uid()
    and (pr.role = 'owner'
      or coalesce((select granted from public.user_permissions where user_id = pr.id and permission = 'sales.approve'),
                  exists (select 1 from public.role_permissions where role = pr.role and permission = 'sales.approve')))
  order by pr.role, pr.full_name
$$;

-- ---------------------------------------------------------------------
-- Approvals log (who asked, who approved, what changed, why)
-- ---------------------------------------------------------------------
create table public.approvals (
  id uuid primary key default gen_random_uuid(),
  action text not null check (action in ('price', 'discount', 'remove_item', 'weight', 'refund', 'cancel', 'total', 'stock')),
  requested_by uuid not null default auth.uid() references public.profiles (id),
  approved_by uuid not null references public.profiles (id),
  reason text not null check (length(trim(reason)) >= 3),
  old_value jsonb,
  new_value jsonb,
  reference text,
  sale_id uuid references public.sales (id),
  invoice_no text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '10 minutes',
  used_at timestamptz
);
create index approvals_created_idx on public.approvals (created_at desc);
create index approvals_sale_idx on public.approvals (sale_id) where sale_id is not null;
create trigger approvals_no_delete before delete on public.approvals for each row execute function app.prevent_delete();
alter table public.approvals enable row level security;
create policy approvals_read on public.approvals for select to authenticated
  using (app.has_perm('audit.view') or app.has_perm('sales.approve') or requested_by = auth.uid());

create or replace function app.approval_perm(p_action text) returns text
language sql immutable as $$
  select case p_action
    when 'price' then 'sales.price_override'
    when 'discount' then 'sales.discount'
    when 'total' then 'sales.discount'
    when 'remove_item' then 'pos.remove_item'
    when 'weight' then 'pos.remove_item'
    when 'refund' then 'sales.return'
    when 'cancel' then 'sales.cancel'
    when 'stock' then 'inventory.adjust_approve'
  end
$$;

-- p: { approver_id, pin, action, reason, old?, new?, reference? } → approval id
create or replace function public.approval_grant(p jsonb) returns uuid
language plpgsql security definer set search_path = public, app as $$
declare
  v_pin app.approval_pins;
  v_approver uuid := (p ->> 'approver_id')::uuid;
  v_role public.app_role;
  v_ok boolean;
  v_id uuid;
begin
  if not app.is_staff() then raise exception 'Sign in first.' using errcode = '42501'; end if;
  if app.approval_perm(p ->> 'action') is null then raise exception 'Unknown approval action.' using errcode = '22023'; end if;
  if p ->> 'reason' is null or length(trim(p ->> 'reason')) < 3 then
    raise exception 'A reason of at least 3 characters is required.' using errcode = '22023';
  end if;
  if v_approver = auth.uid() then raise exception 'You cannot approve your own request.' using errcode = '42501'; end if;

  select * into v_pin from app.approval_pins where user_id = v_approver for update;
  select role into v_role from public.profiles where id = v_approver and is_active;
  if v_pin.user_id is null or v_role is null then raise exception 'This approver has no approval PIN set.' using errcode = 'P0002'; end if;
  if v_pin.locked_until is not null and v_pin.locked_until > now() then
    raise exception 'Too many wrong PINs. Approval is locked for a few minutes.' using errcode = '42501';
  end if;
  if v_pin.pin_hash <> app.pin_hash(v_pin.salt, coalesce(p ->> 'pin', '')) then
    update app.approval_pins set failed_attempts = failed_attempts + 1,
      locked_until = case when failed_attempts + 1 >= 5 then now() + interval '15 minutes' end
      where user_id = v_approver;
    insert into public.audit_logs (user_id, action, table_name, record_id, new_data, reason)
    values (auth.uid(), 'denied', 'approvals', v_approver::text, p - 'pin', 'Wrong approval PIN');
    -- the failed-attempt counter must survive, so report instead of raising
    return null;
  end if;
  update app.approval_pins set failed_attempts = 0, locked_until = null where user_id = v_approver;

  -- the approver must hold approval rights (checked as the approver, not the cashier)
  select v_role = 'owner' or coalesce(
    (select granted from public.user_permissions where user_id = v_approver and permission = 'sales.approve'),
    exists (select 1 from public.role_permissions where role = v_role and permission = 'sales.approve')) into v_ok;
  if not v_ok then raise exception 'This user cannot approve.' using errcode = '42501'; end if;

  insert into public.approvals (action, approved_by, reason, old_value, new_value, reference)
  values (p ->> 'action', v_approver, trim(p ->> 'reason'), p -> 'old', p -> 'new', p ->> 'reference')
  returning id into v_id;
  insert into public.audit_logs (user_id, action, table_name, record_id, old_data, new_data, reason)
  values (auth.uid(), 'approve', 'approvals', v_id::text, p -> 'old',
    jsonb_build_object('action', p ->> 'action', 'approved_by', v_approver, 'new', p -> 'new', 'reference', p ->> 'reference'), trim(p ->> 'reason'));
  return v_id;
end $$;

-- consume an approval for the current transaction; returns the approver
create or replace function app.use_approval(p_id uuid, p_action text default null) returns uuid
language plpgsql security definer set search_path = public, app as $$
declare a public.approvals;
begin
  select * into a from public.approvals where id = p_id for update;
  if a.id is null or a.requested_by <> auth.uid() then raise exception 'Approval not found.' using errcode = 'P0002'; end if;
  if a.used_at is not null then raise exception 'This approval was already used.' using errcode = '42501'; end if;
  if a.expires_at < now() then raise exception 'This approval has expired. Ask again.' using errcode = '42501'; end if;
  if p_action is not null and a.action <> p_action and app.approval_perm(a.action) <> app.approval_perm(p_action) then
    raise exception 'This approval is for a different action.' using errcode = '42501';
  end if;
  update public.approvals set used_at = now() where id = a.id;
  perform set_config('app.approved_perms',
    concat_ws(',', nullif(current_setting('app.approved_perms', true), ''), app.approval_perm(a.action)), true);
  return a.approved_by;
end $$;

create or replace function app.use_approvals(p jsonb) returns uuid[]
language plpgsql security definer set search_path = public, app as $$
declare v uuid; v_ids uuid[] := '{}';
begin
  for v in select (x #>> '{}')::uuid from jsonb_array_elements(coalesce(p, '[]'::jsonb)) x loop
    perform app.use_approval(v);
    v_ids := v_ids || v;
  end loop;
  return v_ids;
end $$;

-- ---------------------------------------------------------------------
-- Five independent carts per cashier (saved server-side)
-- ---------------------------------------------------------------------
create table public.pos_carts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  slot int not null check (slot between 1 and 5),
  status text not null default 'working' check (status in ('new', 'working', 'on_hold', 'draft')),
  customer_id uuid references public.customers (id) on delete set null,
  storage_id uuid references public.storages (id) on delete set null,
  label text,
  -- { lines: [{ id, qty, mode, custom }], discount, notes, delivery, ... } — prices are re-checked by sale_create
  data jsonb not null default '{}'::jsonb check (jsonb_typeof(data) = 'object'),
  -- lines as they were when the bill was first held / saved as draft; from then on they
  -- can only go down with approval, even after the bill is resumed
  saved_lines jsonb,
  updated_at timestamptz not null default now(),
  unique (user_id, slot)
);
alter table public.pos_carts enable row level security;
create policy pos_carts_read on public.pos_carts for select to authenticated
  using (user_id = auth.uid() or app.has_perm('sales.approve'));

-- items on a held / draft bill can only be removed or reduced with pos.remove_item (or an approval)
-- lines are [{ id | product_id, qty }]
create or replace function app.cart_lines_reduced(p_old jsonb, p_new jsonb) returns boolean
language sql immutable as $$
  select exists (
    select 1 from jsonb_array_elements(coalesce(p_old, '[]')) o
    where coalesce((
      select sum(coalesce(nullif(n ->> 'qty', '')::numeric, 0)) from jsonb_array_elements(coalesce(p_new, '[]')) n
      where coalesce(n ->> 'id', n ->> 'product_id') = coalesce(o ->> 'id', o ->> 'product_id')
    ), 0) < coalesce(nullif(o ->> 'qty', '')::numeric, 0)
  )
$$;

-- p: { slot, status, customer_id?, storage_id?, label?, data, approvals? }
create or replace function public.pos_cart_save(p jsonb) returns uuid
language plpgsql security definer set search_path = public, app as $$
declare
  c public.pos_carts;
  v_id uuid;
begin
  perform app.require_perm('sales.create');
  perform app.use_approvals(p -> 'approvals');
  select * into c from public.pos_carts where user_id = auth.uid() and slot = (p ->> 'slot')::int for update;
  if c.saved_lines is not null and app.cart_lines_reduced(c.saved_lines, p -> 'data' -> 'lines') then
    if not app.has_perm('pos.remove_item') then
      raise exception 'Removing items from a saved bill needs Admin or Manager approval.' using errcode = 'P0001';
    end if;
    c.saved_lines := p -> 'data' -> 'lines'; -- approved: the reduced bill becomes the new floor
  end if;
  if coalesce(p ->> 'status', 'working') in ('on_hold', 'draft') then
    c.saved_lines := p -> 'data' -> 'lines';
  end if;
  insert into public.pos_carts (user_id, slot, status, customer_id, storage_id, label, data, saved_lines)
  values (auth.uid(), (p ->> 'slot')::int, coalesce(p ->> 'status', 'working'), (p ->> 'customer_id')::uuid,
    (p ->> 'storage_id')::uuid, p ->> 'label', coalesce(p -> 'data', '{}'), c.saved_lines)
  on conflict (user_id, slot) do update set status = excluded.status, customer_id = excluded.customer_id,
    storage_id = excluded.storage_id, label = excluded.label, data = excluded.data, saved_lines = excluded.saved_lines, updated_at = now()
  returning id into v_id;
  return v_id;
end $$;

-- clear a cart; a held/draft bill with items needs pos.remove_item (or an approval)
create or replace function public.pos_cart_clear(p_slot int, p_approvals jsonb default null) returns void
language plpgsql security definer set search_path = public, app as $$
declare c public.pos_carts;
begin
  perform app.require_perm('sales.create');
  perform app.use_approvals(p_approvals);
  select * into c from public.pos_carts where user_id = auth.uid() and slot = p_slot for update;
  if c.id is null then return; end if;
  if jsonb_array_length(coalesce(c.saved_lines, '[]')) > 0 and not app.has_perm('pos.remove_item') then
    raise exception 'Clearing a saved bill needs Admin or Manager approval.' using errcode = 'P0001';
  end if;
  delete from public.pos_carts where id = c.id;
end $$;

-- ---------------------------------------------------------------------
-- Protected sales actions: the original posting functions become internal
-- (app schema, not exposed through the API); public wrappers enforce the
-- discount / return / cancel rules and consume approvals.
-- ---------------------------------------------------------------------
alter function public.sale_create(jsonb) set schema app;
alter function app.sale_create(jsonb) rename to sale_create_base;
alter function public.sale_return_create(jsonb) set schema app;
alter function app.sale_return_create(jsonb) rename to sale_return_create_base;

-- counter customer details for walk-in bills (printed on the receipt)
alter table public.sales
  add column buyer_name text,
  add column buyer_phone text,
  add column buyer_id_no text,
  add column fulfilment text check (fulfilment in ('pickup', 'delivery')),
  add column channel text not null default 'counter' check (channel in ('counter', 'online', 'erp')),
  add column print_count int not null default 0;
grant select (buyer_name, buyer_phone, buyer_id_no, fulfilment, channel, print_count) on public.sales to authenticated;

-- p: as before, plus approvals?: [approval ids], cart_slot?: int (cleared after the sale)
create or replace function public.sale_create(p jsonb) returns uuid
language plpgsql security definer set search_path = public, app as $$
declare
  v_ids uuid[];
  v_id uuid;
  v_no text;
begin
  perform app.require_perm('sales.create');
  v_ids := app.use_approvals(p -> 'approvals');
  if coalesce((p ->> 'discount_amount')::numeric, 0) > 0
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
  v_id := app.sale_create_base(p);
  update public.sales set
    buyer_name = nullif(trim(p -> 'buyer' ->> 'name'), ''),
    buyer_phone = nullif(trim(p -> 'buyer' ->> 'phone'), ''),
    buyer_id_no = nullif(trim(p -> 'buyer' ->> 'id_no'), ''),
    fulfilment = nullif(p ->> 'fulfilment', ''),
    channel = coalesce(nullif(p ->> 'channel', ''), case when p ? 'cart_slot' then 'counter' else 'erp' end)
  where id = v_id
  returning invoice_no into v_no;
  if array_length(v_ids, 1) > 0 then
    update public.approvals set sale_id = v_id, invoice_no = v_no where id = any (v_ids);
  end if;
  if p ? 'cart_slot' then
    delete from public.pos_carts where user_id = auth.uid() and slot = (p ->> 'cart_slot')::int;
  end if;
  return v_id;
end $$;

create or replace function public.sale_return_create(p jsonb) returns uuid
language plpgsql security definer set search_path = public, app as $$
declare v_ids uuid[]; v_id uuid;
begin
  v_ids := app.use_approvals(p -> 'approvals');
  perform app.require_perm('sales.return');
  v_id := app.sale_return_create_base(p);
  if array_length(v_ids, 1) > 0 then
    update public.approvals set sale_id = (p ->> 'sale_id')::uuid,
      invoice_no = (select invoice_no from public.sales where id = (p ->> 'sale_id')::uuid) where id = any (v_ids);
  end if;
  return v_id;
end $$;

-- every print of a slip/invoice after the first is a reprint
create or replace function public.sale_mark_printed(p_id uuid) returns int
language plpgsql security definer set search_path = public, app as $$
declare v int;
begin
  if not exists (select 1 from public.sales where id = p_id) or not app.has_perm('sales.view') then
    raise exception 'Invoice not found.' using errcode = 'P0002';
  end if;
  update public.sales set print_count = print_count + 1 where id = p_id returning print_count into v;
  return v;
end $$;

-- cancelling a bill with a manager's approval (cashiers lack sales.cancel)
create or replace function public.sale_cancel_approved(p_id uuid, p_reason text, p_approval uuid) returns void
language plpgsql security definer set search_path = public, app as $$
begin
  perform app.use_approval(p_approval, 'cancel');
  perform public.sale_cancel(p_id, p_reason);
  update public.approvals set sale_id = p_id, invoice_no = (select invoice_no from public.sales where id = p_id) where id = p_approval;
end $$;

revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;
revoke execute on all functions in schema app from public, anon;
grant execute on all functions in schema app to authenticated, service_role;
grant execute on function app.has_perm(text), app.is_staff(), app.my_driver_id(), app.today(), app.tz() to anon;
-- internal helpers are only ever called from the security-definer wrappers above
revoke execute on function app.sale_create_base(jsonb), app.sale_return_create_base(jsonb),
  app.use_approval(uuid, text), app.use_approvals(jsonb) from authenticated;
