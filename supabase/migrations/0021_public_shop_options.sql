-- Shoppers (anon) need the package weights and active delivery bands. 0020 granted
-- the tables, but policy_rw() only creates policies for signed-in staff, so row-level
-- security returned nothing to the public shop.
create policy shop_package_options_public on public.shop_package_options for select to anon using (is_active);
create policy shop_delivery_rules_public on public.shop_delivery_rules for select to anon using (is_active);
