-- ============================================================================
-- GCP ACADEMY - SCHEMA COMPLETO PARA SUPABASE (PostgreSQL + RLS)
-- Execute este arquivo no SQL Editor do seu projeto Supabase.
-- ============================================================================

create extension if not exists "pgcrypto";

-- ----------------------------------------------------------------------------
-- 1. TABELAS PRINCIPAIS
-- ----------------------------------------------------------------------------

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  full_name text not null default '',
  phone text,
  cpf text,
  role text not null default 'member' check (role in ('member', 'admin')),
  status text not null default 'active' check (status in ('active', 'blocked')),
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.plans (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  badge text,
  description text not null default '',
  billing_interval text not null check (billing_interval in ('one_time', 'month', 'quarter', 'semester', 'year')),
  price_cents integer not null check (price_cents >= 0),
  original_price_cents integer,
  features jsonb not null default '[]'::jsonb,
  is_featured boolean not null default false,
  is_active boolean not null default true,
  image_url text,
  accepted_methods jsonb not null default '["pix", "credit_card", "subscription"]'::jsonb,
  mp_preapproval_plan_id text,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.courses (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  subtitle text not null default '',
  description text not null default '',
  category text not null default 'Diagnóstico Avançado',
  level text not null default 'Intermediário ao Avançado',
  thumbnail_url text,
  price_cents integer not null default 0 check (price_cents >= 0),
  original_price_cents integer,
  included_in_subscription boolean not null default true,
  is_published boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.modules (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  title text not null,
  description text not null default '',
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.lessons (
  id uuid primary key default gen_random_uuid(),
  module_id uuid not null references public.modules(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  title text not null,
  description text not null default '',
  video_provider text not null default 'youtube' check (video_provider in ('youtube', 'vimeo', 'panda', 'bunny', 'embed')),
  video_url text not null,
  duration_minutes integer not null default 15,
  is_free_preview boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.lesson_materials (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  title text not null,
  file_url text not null,
  file_type text not null default 'PDF',
  created_at timestamptz not null default now()
);

create table if not exists public.coupons (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  discount_percent integer check (discount_percent between 1 and 100),
  discount_cents integer check (discount_cents > 0),
  max_uses integer,
  used_count integer not null default 0,
  expires_at timestamptz,
  applicable_plan_ids jsonb default null,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  plan_id uuid not null references public.plans(id) on delete restrict,
  status text not null default 'pending' check (status in ('pending', 'active', 'past_due', 'cancelled')),
  mp_preapproval_id text unique,
  current_period_start timestamptz,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.enrollments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  source text not null default 'purchase' check (source in ('purchase', 'subscription', 'manual')),
  status text not null default 'active' check (status in ('active', 'revoked')),
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, course_id)
);

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete set null,
  customer_name text not null,
  customer_email text not null,
  customer_phone text,
  customer_cpf text,
  item_type text not null check (item_type in ('plan', 'course', 'custom')),
  plan_id uuid references public.plans(id) on delete set null,
  course_id uuid references public.courses(id) on delete set null,
  custom_product_name text,
  coupon_code text,
  amount_cents integer not null check (amount_cents >= 0),
  discount_cents integer not null default 0,
  method text not null check (method in ('pix', 'credit_card', 'subscription')),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'refunded', 'cancelled')),
  mp_payment_id text unique,
  mp_preference_id text,
  mp_preapproval_id text,
  pix_qr_code text,
  pix_qr_code_base64 text,
  payment_link_id uuid,
  paid_at timestamptz,
  expires_at timestamptz,
  cancelled_at timestamptz,
  cancellation_reason text,
  gateway_status text,
  gateway_status_detail text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.lesson_progress (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  completed boolean not null default false,
  completed_at timestamptz,
  last_watched_at timestamptz not null default now(),
  unique (user_id, lesson_id)
);

create table if not exists public.site_settings (
  id integer primary key default 1 check (id = 1),
  brand_name text not null default 'GCP ACADEMY',
  tagline text not null default 'Bora subir mais um degrau na sua carreira de mecânico.',
  instructor_name text not null default 'GCP Mecânica',
  experience_badge text not null default '+ de 10 anos na mecânica automotiva',
  support_email text not null default 'cursogcp@proton.me',
  support_whatsapp text not null default '5548999578589',
  instagram_handle text not null default '@gcpmecanica',
  workshop_address text not null default '',
  presentation_video_url text,
  mp_enabled boolean not null default true,
  mp_api_active boolean not null default true,
  mp_sandbox_mode boolean not null default false,
  mp_accepted_methods jsonb not null default '["pix","credit_card"]'::jsonb,
  mp_installments_enabled boolean not null default true,
  mp_max_installments integer not null default 12 check (mp_max_installments between 1 and 12),
  mp_interest_free_installments integer not null default 3 check (mp_interest_free_installments between 0 and 12),
  mp_public_key text,
  mp_client_id text,
  mp_user_id text,
  mp_account_name text,
  mp_account_email text,
  mp_connected_at timestamptz,
  mp_token_expires_at timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists public.gateway_secrets (
  id integer primary key default 1 check (id = 1),
  mp_access_token text,
  mp_refresh_token text,
  mp_client_secret text,
  mp_webhook_secret text,
  updated_at timestamptz not null default now()
);

create table if not exists public.member_broadcasts (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  content text not null default '',
  resource_url text,
  target_type text not null default 'all' check (target_type in ('all', 'plan', 'course')),
  target_plan_id uuid references public.plans(id) on delete set null,
  target_course_id uuid references public.courses(id) on delete set null,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now()
);

create table if not exists public.payment_reminders (
  id uuid primary key default gen_random_uuid(),
  subscription_id uuid references public.subscriptions(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete cascade,
  stage text not null check (stage in ('D-1', 'D0', 'D+1', 'D+3', 'D+7')),
  due_date_ref date not null,
  push_sent boolean not null default false,
  email_sent boolean not null default false,
  created_at timestamptz not null default now(),
  unique (subscription_id, stage, due_date_ref)
);

create table if not exists public.refund_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete set null,
  payment_id uuid references public.payments(id) on delete set null,
  customer_name text not null,
  customer_email text not null,
  amount_cents integer not null default 0,
  purchase_date timestamptz not null,
  days_since_purchase integer not null default 0,
  reason text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  admin_notes text,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.social_links (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  subtitle text,
  url text not null,
  icon_url text,
  is_featured boolean not null default false,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.payment_links (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  description text not null default '',
  item_type text not null check (item_type in ('plan', 'course', 'custom')),
  plan_id uuid references public.plans(id) on delete set null,
  course_id uuid references public.courses(id) on delete set null,
  custom_product_name text,
  amount_cents integer not null check (amount_cents >= 100),
  accepted_methods jsonb not null default '["pix","credit_card"]'::jsonb,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.profile_change_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  customer_name text not null default '',
  current_email text not null,
  field_name text not null check (field_name in ('email', 'full_name', 'cpf', 'other')),
  requested_value text not null,
  reason text not null default '',
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  admin_notes text,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

-- Índices úteis para performance
create index if not exists idx_modules_course on public.modules(course_id, sort_order);
create index if not exists idx_lessons_module on public.lessons(module_id, sort_order);
create index if not exists idx_lessons_course on public.lessons(course_id);
create index if not exists idx_enrollments_user on public.enrollments(user_id, status);
create index if not exists idx_subscriptions_user on public.subscriptions(user_id, status);
create index if not exists idx_payments_user on public.payments(user_id, created_at desc);
create index if not exists idx_payments_status on public.payments(status, created_at desc);
create index if not exists idx_lesson_progress_user on public.lesson_progress(user_id, course_id);

-- ----------------------------------------------------------------------------
-- 2. FUNÇÕES AUXILIARES E TRIGGERS
-- ----------------------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists trg_plans_updated_at on public.plans;
create trigger trg_plans_updated_at before update on public.plans
  for each row execute function public.set_updated_at();

drop trigger if exists trg_courses_updated_at on public.courses;
create trigger trg_courses_updated_at before update on public.courses
  for each row execute function public.set_updated_at();

drop trigger if exists trg_subscriptions_updated_at on public.subscriptions;
create trigger trg_subscriptions_updated_at before update on public.subscriptions
  for each row execute function public.set_updated_at();

drop trigger if exists trg_payments_updated_at on public.payments;
create trigger trg_payments_updated_at before update on public.payments
  for each row execute function public.set_updated_at();

drop trigger if exists trg_payment_links_updated_at on public.payment_links;
create trigger trg_payment_links_updated_at before update on public.payment_links
  for each row execute function public.set_updated_at();

drop trigger if exists trg_gateway_secrets_updated_at on public.gateway_secrets;
create trigger trg_gateway_secrets_updated_at before update on public.gateway_secrets
  for each row execute function public.set_updated_at();

-- Cria perfil automaticamente ao cadastrar usuário no Supabase Auth
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name, phone)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data->>'full_name', split_part(coalesce(new.email, ''), '@', 1)),
    new.raw_user_meta_data->>'phone'
  )
  on conflict (id) do update
    set email = excluded.email;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Impede aluno comum de alterar e-mail, nome, CPF, papel ou status após o cadastro (permite apenas WhatsApp/avatar)
create or replace function public.guard_member_profile_update()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if auth.uid() is not null and not public.is_admin() and auth.uid() = old.id then
    new.email := old.email;
    new.full_name := old.full_name;
    new.cpf := old.cpf;
    new.role := old.role;
    new.status := old.status;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_member_profile_update on public.profiles;
create trigger trg_guard_member_profile_update
  before update on public.profiles
  for each row execute function public.guard_member_profile_update();

-- Helper sem recursão para verificar se usuário logado é admin
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin' and status = 'active'
  );
$$;

-- Helper para verificar acesso do aluno a um curso específico
create or replace function public.has_course_access(target_course_id uuid)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select (
    public.is_admin()
    or exists (
      select 1 from public.enrollments e
      where e.user_id = auth.uid()
        and e.course_id = target_course_id
        and e.status = 'active'
        and (e.expires_at is null or e.expires_at > now())
    )
    or (
      exists (
        select 1 from public.courses c
        where c.id = target_course_id and c.included_in_subscription = true
      )
      and exists (
        select 1 from public.subscriptions s
        where s.user_id = auth.uid()
          and s.status = 'active'
          and (s.current_period_end is null or s.current_period_end > now())
      )
    )
  );
$$;

-- ----------------------------------------------------------------------------
-- 3. ROW LEVEL SECURITY (RLS)
-- ----------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.plans enable row level security;
alter table public.courses enable row level security;
alter table public.modules enable row level security;
alter table public.lessons enable row level security;
alter table public.lesson_materials enable row level security;
alter table public.coupons enable row level security;
alter table public.subscriptions enable row level security;
alter table public.enrollments enable row level security;
alter table public.payments enable row level security;
alter table public.lesson_progress enable row level security;
alter table public.site_settings enable row level security;
alter table public.gateway_secrets enable row level security;
alter table public.member_broadcasts enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.payment_reminders enable row level security;
alter table public.refund_requests enable row level security;
alter table public.social_links enable row level security;
alter table public.payment_links enable row level security;
alter table public.profile_change_requests enable row level security;

-- Profiles
drop policy if exists "Users view own profile" on public.profiles;
create policy "Users view own profile" on public.profiles
  for select using (auth.uid() = id or public.is_admin());
drop policy if exists "Users update own profile" on public.profiles;
create policy "Users update own profile" on public.profiles
  for update using (auth.uid() = id)
  with check (auth.uid() = id and role = (select role from public.profiles where id = auth.uid()));
drop policy if exists "Admins manage all profiles" on public.profiles;
create policy "Admins manage all profiles" on public.profiles
  for all using (public.is_admin()) with check (public.is_admin());

-- Plans (catálogo público)
drop policy if exists "Public read active plans" on public.plans;
create policy "Public read active plans" on public.plans
  for select using (is_active = true or public.is_admin());
drop policy if exists "Admins manage plans" on public.plans;
create policy "Admins manage plans" on public.plans
  for all using (public.is_admin()) with check (public.is_admin());

-- Courses & Modules (catálogo público de cursos publicados)
drop policy if exists "Public read published courses" on public.courses;
create policy "Public read published courses" on public.courses
  for select using (is_published = true or public.is_admin());
drop policy if exists "Admins manage courses" on public.courses;
create policy "Admins manage courses" on public.courses
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Public read modules of published courses" on public.modules;
create policy "Public read modules of published courses" on public.modules
  for select using (
    exists (select 1 from public.courses c where c.id = course_id and (c.is_published = true or public.is_admin()))
  );
drop policy if exists "Admins manage modules" on public.modules;
create policy "Admins manage modules" on public.modules
  for all using (public.is_admin()) with check (public.is_admin());

-- Lessons & Materials (aulas liberadas apenas para matriculados/assinantes ou preview gratuito)
drop policy if exists "Enrolled or preview read lessons" on public.lessons;
create policy "Enrolled or preview read lessons" on public.lessons
  for select using (
    is_free_preview = true
    or public.has_course_access(course_id)
  );
drop policy if exists "Admins manage lessons" on public.lessons;
create policy "Admins manage lessons" on public.lessons
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Enrolled read lesson materials" on public.lesson_materials;
create policy "Enrolled read lesson materials" on public.lesson_materials
  for select using (
    exists (
      select 1 from public.lessons l
      where l.id = lesson_id and (l.is_free_preview = true or public.has_course_access(l.course_id))
    )
  );
drop policy if exists "Admins manage materials" on public.lesson_materials;
create policy "Admins manage materials" on public.lesson_materials
  for all using (public.is_admin()) with check (public.is_admin());

-- Coupons (validação via backend ou leitura pública apenas ativos)
drop policy if exists "Admins manage coupons" on public.coupons;
create policy "Admins manage coupons" on public.coupons
  for all using (public.is_admin()) with check (public.is_admin());

create or replace function public.validate_coupon(p_code text)
returns table (
  id uuid,
  code text,
  discount_percent integer,
  discount_cents integer,
  max_uses integer,
  used_count integer,
  expires_at timestamptz,
  is_active boolean,
  applicable_plan_ids jsonb
)
language sql
stable
security definer set search_path = public
as $$
  select id, code, discount_percent, discount_cents, max_uses, used_count, expires_at, is_active, applicable_plan_ids
  from public.coupons
  where code = upper(trim(p_code)) and is_active = true
  limit 1;
$$;

-- Subscriptions, Enrollments & Payments
drop policy if exists "Users view own subscriptions" on public.subscriptions;
create policy "Users view own subscriptions" on public.subscriptions
  for select using (auth.uid() = user_id or public.is_admin());
drop policy if exists "Admins manage subscriptions" on public.subscriptions;
create policy "Admins manage subscriptions" on public.subscriptions
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Users view own enrollments" on public.enrollments;
create policy "Users view own enrollments" on public.enrollments
  for select using (auth.uid() = user_id or public.is_admin());
drop policy if exists "Admins manage enrollments" on public.enrollments;
create policy "Admins manage enrollments" on public.enrollments
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Users view own payments" on public.payments;
create policy "Users view own payments" on public.payments
  for select using (auth.uid() = user_id or public.is_admin());
drop policy if exists "Admins manage payments" on public.payments;
create policy "Admins manage payments" on public.payments
  for all using (public.is_admin()) with check (public.is_admin());

-- Payment Links (links diretos de pagamento)
drop policy if exists "Public read active payment links" on public.payment_links;
create policy "Public read active payment links" on public.payment_links
  for select using (is_active = true or public.is_admin());
drop policy if exists "Admins manage payment links" on public.payment_links;
create policy "Admins manage payment links" on public.payment_links
  for all using (public.is_admin()) with check (public.is_admin());

-- Lesson Progress
drop policy if exists "Users manage own progress" on public.lesson_progress;
create policy "Users manage own progress" on public.lesson_progress
  for all using (auth.uid() = user_id or public.is_admin())
  with check (auth.uid() = user_id or public.is_admin());

-- Site Settings
drop policy if exists "Public read site settings" on public.site_settings;
create policy "Public read site settings" on public.site_settings
  for select using (true);
drop policy if exists "Admins manage site settings" on public.site_settings;
create policy "Admins manage site settings" on public.site_settings
  for all using (public.is_admin()) with check (public.is_admin());

-- Gateway Secrets (tokens privados do Mercado Pago — restritos exclusivamente ao admin)
drop policy if exists "Admins manage gateway secrets" on public.gateway_secrets;
create policy "Admins manage gateway secrets" on public.gateway_secrets
  for all using (public.is_admin()) with check (public.is_admin());

-- Member Broadcasts (conteúdos/avisos extras por grupo)
drop policy if exists "Members read active broadcasts" on public.member_broadcasts;
create policy "Members read active broadcasts" on public.member_broadcasts
  for select using (
    public.is_admin()
    or (
      is_active = true
      and (
        target_type = 'all'
        or (
          target_type = 'plan'
          and exists (
            select 1 from public.subscriptions s
            where s.user_id = auth.uid() and s.plan_id = target_plan_id and s.status = 'active'
          )
        )
        or (
          target_type = 'course'
          and target_course_id is not null
          and public.has_course_access(target_course_id)
        )
      )
    )
  );
drop policy if exists "Admins manage broadcasts" on public.member_broadcasts;
create policy "Admins manage broadcasts" on public.member_broadcasts
  for all using (public.is_admin()) with check (public.is_admin());

-- Push Subscriptions
drop policy if exists "Users manage own push subscriptions" on public.push_subscriptions;
create policy "Users manage own push subscriptions" on public.push_subscriptions
  for all using (auth.uid() = user_id or public.is_admin())
  with check (auth.uid() = user_id or public.is_admin());

-- Payment Reminders (somente admin e backend)
drop policy if exists "Admins read payment reminders" on public.payment_reminders;
create policy "Admins read payment reminders" on public.payment_reminders
  for all using (public.is_admin()) with check (public.is_admin());

-- Refund Requests
drop policy if exists "Users view and create own refund requests" on public.refund_requests;
create policy "Users view and create own refund requests" on public.refund_requests
  for select using (auth.uid() = user_id or public.is_admin());
drop policy if exists "Users insert own refund requests" on public.refund_requests;
create policy "Users insert own refund requests" on public.refund_requests
  for insert with check (auth.uid() = user_id);
drop policy if exists "Admins manage refund requests" on public.refund_requests;
create policy "Admins manage refund requests" on public.refund_requests
  for all using (public.is_admin()) with check (public.is_admin());

-- Social Links (/redes)
drop policy if exists "Public read active social links" on public.social_links;
create policy "Public read active social links" on public.social_links
  for select using (is_active = true or public.is_admin());
drop policy if exists "Admins manage social links" on public.social_links;
create policy "Admins manage social links" on public.social_links
  for all using (public.is_admin()) with check (public.is_admin());

-- Profile Change Requests (solicitação de troca de e-mail/dados para análise do admin)
drop policy if exists "Users view own profile change requests" on public.profile_change_requests;
create policy "Users view own profile change requests" on public.profile_change_requests
  for select using (auth.uid() = user_id or public.is_admin());
drop policy if exists "Users insert own profile change requests" on public.profile_change_requests;
create policy "Users insert own profile change requests" on public.profile_change_requests
  for insert with check (auth.uid() = user_id);
drop policy if exists "Admins manage profile change requests" on public.profile_change_requests;
create policy "Admins manage profile change requests" on public.profile_change_requests
  for all using (public.is_admin()) with check (public.is_admin());

-- ----------------------------------------------------------------------------
-- 4. DADOS INICIAIS (SEED)
-- ----------------------------------------------------------------------------

insert into public.site_settings (id) values (1) on conflict (id) do nothing;
insert into public.gateway_secrets (id) values (1) on conflict (id) do nothing;

insert into public.plans (slug, name, badge, description, billing_interval, price_cents, original_price_cents, features, is_featured, sort_order)
values
  (
    'mentoria-mensal',
    'GCP ACADEMY Mensal',
    'Flexível',
    'Acesso contínuo do básico ao diagnóstico avançado, com aulas semanais.',
    'month',
    9700,
    14700,
    '["Acesso a todos os cursos da plataforma", "Aulas novas toda semana", "Checklists e materiais em PDF", "Cancele quando quiser"]'::jsonb,
    false,
    1
  ),
  (
    'mentoria-anual',
    'GCP ACADEMY Anual VIP',
    'Mais escolhido',
    'Formação completa por 12 meses com 32% de economia e certificado.',
    'year',
    79700,
    116400,
    '["Tudo do plano mensal por 12 meses", "Economia equivalente a 4 meses grátis", "Módulo Bônus: Carreira e Precificação", "Certificado de conclusão GCP ACADEMY"]'::jsonb,
    true,
    2
  )
on conflict (slug) do nothing;

insert into public.courses (slug, title, subtitle, description, category, level, price_cents, original_price_cents, included_in_subscription, sort_order)
values
  (
    'especialista-tsi-vag',
    'Especialista em Motores TSI (VW & Audi)',
    'Do funcionamento básico ao diagnóstico de injeção direta, turbo e falhas.',
    'Aprenda passo a passo, da base técnica ao diagnóstico de bancada e elevador em motores EA111, EA211 e EA888.',
    'Injeção Direta & VAG',
    'Iniciante ao Avançado',
    49700,
    69700,
    true,
    1
  ),
  (
    'hibridos-eletricos-oficina',
    'Diagnóstico em Híbridos e Elétricos',
    'Segurança em alta tensão, inversores, baterias e arquitetura eletrônica moderna.',
    'Prepare-se para a nova geração de veículos eletrificados (BYD, Toyota, Jeep 4xe) com segurança e precisão técnica.',
    'Híbridos & Elétricos',
    'Essencial ao Avançado',
    59700,
    79700,
    true,
    2
  ),
  (
    'carreira-mecanico-pro',
    'Carreira de Mecânico & Precificação',
    'Suba mais um degrau: como valorizar seu diagnóstico, fidelizar clientes e lucrar mais.',
    'Tudo o que mais de 10 anos de oficina ensinaram sobre posicionamento, orçamento técnico transparente e produtividade.',
    'Carreira & Oficina',
    'Todos os níveis',
    29700,
    39700,
    true,
    3
  )
on conflict (slug) do nothing;

-- Módulos e aulas iniciais de exemplo para o curso TSI
with c1 as (select id from public.courses where slug = 'especialista-tsi-vag' limit 1),
     m1 as (
       insert into public.modules (course_id, title, description, sort_order)
       select id, 'Módulo 1: Fundamentos da Injeção Direta TSI', 'Pressão de alta, bomba de combustível e leitura de parâmetros reais no scanner.', 1 from c1
       returning id, course_id
     ),
     m2 as (
       insert into public.modules (course_id, title, description, sort_order)
       select id, 'Módulo 2: Diagnóstico de Falhas sem Trocar Peça', 'Osciloscópio, estanqueidade de bicos e teste de bobinas sob carga.', 2 from c1
       returning id, course_id
     )
insert into public.lessons (module_id, course_id, title, description, video_provider, video_url, duration_minutes, is_free_preview, sort_order)
select m1.id, m1.course_id, 'Aula 01: Arquitetura do Sistema de Alta Pressão (EA211 / EA888)', 'Entenda o comportamento da bomba de alta, válvula N276 e sensor G247 na prática.', 'youtube', 'https://www.youtube.com/watch?v=M7lc1UVf-VE', 18, true, 1 from m1
union all
select m1.id, m1.course_id, 'Aula 02: Leitura de Fuel Trim (STFT e LTFT) sem Achismo', 'Como identificar entrada de ar falso vs. baixa eficiência de bomba usando o scanner.', 'youtube', 'https://www.youtube.com/watch?v=M7lc1UVf-VE', 24, false, 2 from m1
union all
select m2.id, m2.course_id, 'Aula 03: Diagnóstico de Misfire em Carga Parcial e Plena', 'Passo a passo para isolar bico injetor, vela, bobina ou carbonização de válvulas.', 'youtube', 'https://www.youtube.com/watch?v=M7lc1UVf-VE', 27, false, 1 from m2;

insert into public.coupons (code, discount_percent, max_uses, is_active)
values ('GCP10', 10, 500, true)
on conflict (code) do nothing;

insert into public.social_links (title, subtitle, url, icon_url, is_featured, sort_order)
select 'Conhecer a GCP ACADEMY (Site Oficial)', 'Formação automotiva do zero ao diagnóstico avançado', '/', '/images/gcp-academy-logo.png', true, 1
where not exists (select 1 from public.social_links);

insert into public.social_links (title, subtitle, url, icon_url, is_featured, sort_order)
select 'Comunidade GCP Telegram', 'Grupo oficial no Telegram', 'https://t.me/mentoriagcp', null, false, 2
where (select count(*) from public.social_links) = 1;

insert into public.social_links (title, subtitle, url, icon_url, is_featured, sort_order)
select 'Comunidade GCP WhatsApp', 'Grupo oficial no WhatsApp', 'https://chat.whatsapp.com/BGYWGCJwmeQAsCUA8XYsaQ?s=cl&p=i&iam=2', null, false, 3
where (select count(*) from public.social_links) = 2;
