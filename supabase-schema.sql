-- Optional Supabase schema (this deployment persists to PostgreSQL via Drizzle).
create table if not exists store_settings (
  id int primary key default 1, is_open boolean not null default true,
  open_time text not null default '11:00 ص', close_time text not null default '04:00 ص',
  auto_schedule_enabled boolean not null default false, schedule_country text, schedule_city text,
  schedule_timezone text default 'Africa/Cairo', customer_note text default '', delivery_fee numeric default 20,
  transfer_number text, support_number text, profit_reset_at timestamptz, admin_pin_hash text,
  updated_at timestamptz default now());
create table if not exists orders (
  id bigserial primary key, order_code text unique not null, status text not null default 'pending',
  rejection_reason text, is_archived boolean default false, is_deleted_from_archive boolean default false,
  is_paid boolean default false, customer_name text, customer_phone text, delivery_address text,
  delivery_notes text, payment_method text, sender_wallet_phone text, receipt_image text, items jsonb,
  subtotal numeric, delivery_fee numeric, grand_total numeric, total_profit numeric,
  created_at timestamptz default now(), updated_at timestamptz default now(), completed_at timestamptz);
create table if not exists daily_deals (
  id bigserial primary key, name text, description text, image_url text, price numeric, original_price numeric,
  duration_hours numeric, is_archived boolean default false, archive_reason text,
  created_at timestamptz default now(), expires_at timestamptz, archived_at timestamptz, updated_at timestamptz default now());
alter table store_settings enable row level security; alter table orders enable row level security; alter table daily_deals enable row level security;
revoke all on store_settings, orders, daily_deals from anon, authenticated;
grant all on store_settings, orders, daily_deals to service_role;
