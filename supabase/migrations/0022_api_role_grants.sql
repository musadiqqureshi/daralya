-- Newer Supabase projects no longer give the API roles access to tables automatically, so
-- the access the app relied on is stated here. Row-level security still decides which rows
-- each person sees; these grants only let the request reach those rules.

-- signed-in staff: tables governed entirely by row-level security
grant select, insert, update, delete on
  public.approvals, public.attendance, public.attendance_corrections, public.audit_logs, public.cash_closings,
  public.commissions, public.contact_inquiries, public.customers, public.deliveries, public.delivery_events,
  public.drivers, public.email_log, public.employees, public.exchange_rates, public.expense_categories,
  public.expenses, public.gift_box_options, public.gl_accounts, public.holidays, public.investments,
  public.investors, public.invoice_qr_codes, public.journal_entries, public.journal_lines,
  public.leave_records, public.loyalty_points, public.money_accounts, public.money_transfers,
  public.online_gift_boxes, public.online_order_events, public.online_order_items, public.online_orders,
  public.payment_allocations, public.payment_methods, public.payments, public.payroll_items,
  public.payroll_runs, public.permissions, public.pos_carts, public.product_images, public.profiles,
  public.profit_allocations, public.promotion_redemptions, public.promotions, public.purchase_items,
  public.purchase_return_items, public.purchase_returns, public.purchases, public.quality_checks,
  public.role_permissions, public.settings, public.shop_delivery_rules, public.shop_package_options,
  public.site_content, public.stock_adjustment_items, public.stock_adjustments, public.stock_transfer_items,
  public.stock_transfers, public.storages, public.suppliers, public.temperature_logs, public.user_permissions,
  public.work_schedules
to authenticated;

-- cost-bearing tables: reading stays limited to the columns granted one by one in earlier
-- migrations (no table-wide select here, or purchase costs would become readable)
grant insert, update, delete on
  public.products, public.sale_items, public.sale_return_items, public.sale_returns, public.sales,
  public.stock_batches, public.stock_movements
to authenticated;

-- varieties are changed only through catalog_variety_save()
grant select on public.catalog_varieties to authenticated;

-- views are read-only: they run as their owner, so a write would bypass row-level security
grant select on
  public.v_investment_summary, public.v_money_balances, public.v_party_balances, public.v_product_stock,
  public.v_stock_levels
to authenticated;
revoke insert, update, delete, truncate on
  public.v_shop_products, public.v_shop_settings, public.v_shop_catalog, public.v_gift_box_options, public.v_public_batches,
  public.v_investment_summary, public.v_money_balances, public.v_party_balances, public.v_product_stock,
  public.v_stock_levels
from anon, authenticated;

-- the website's own server
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select, update on all sequences in schema public to authenticated, service_role;
