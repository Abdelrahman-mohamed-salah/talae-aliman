-- ============================================================================
--  حضانة طلائع الإيمان — المرحلة التانية (Supabase)
--  الملف ده بيتلزق مرة واحدة في: Supabase → SQL Editor → New query → Run
--
--  كل الجداول والدوال بادئتها nursery_ — مفيش أي حاجة موجودة بتتلمس.
--  الملف بيشتغل أكتر من مرة من غير مشاكل (if not exists / drop policy if exists).
--
--  الترتيب:
--    1) الإعدادات       nursery_settings
--    2) الأطفال         nursery_children
--    3) المدفوعات       nursery_payments
--    4) الرسائل         nursery_announcements
--    5) الأدمن          nursery_admins
--    6) دوال الأهل      تسجيل / دخول / رفع إيصال / تعليم الرسائل كمقروءة
--    7) الحماية (RLS)
--    8) مخزن الإيصالات  bucket خاص + سياساته
-- ============================================================================

create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- 1) الإعدادات — صف واحد بس (id = true)
-- ----------------------------------------------------------------------------
create table if not exists public.nursery_settings (
  id           boolean primary key default true check (id),
  name         text not null default 'حضانة طلائع الإيمان',
  director     text default '',
  address      text default '',
  phone        text default '',
  phone2       text default '',
  whatsapp     text default '',
  hours_days   text default '',
  hours        text default '',
  fee          integer,
  wallets      jsonb not null default '[]'::jsonb,
  bus_areas    jsonb not null default '[]'::jsonb,
  about        jsonb not null default '[]'::jsonb,
  about_short  text default '',
  age_groups   jsonb not null default '[]'::jsonb,
  updated_at   timestamptz not null default now()
);

insert into public.nursery_settings
  (id, name, director, address, phone, phone2, whatsapp, hours_days, hours, fee,
   wallets, about, about_short, age_groups)
values
  (true,
   'حضانة طلائع الإيمان',
   'أبلة نورا جلال',
   'البحيرة، كفر الدوار، مساكن الحرير',
   '01280445312',
   '01113028718',
   '01280445312',
   'من الأحد إلى الخميس — الجمعة والسبت إجازة',
   'من الثامنة صباحًا حتى الثانية عصرًا',
   300,
   '[{"label":"محفظة موبايل","number":"01287666213","holder":"عبد الرحمن محمد"}]'::jsonb,
   '["حضانة طلائع الإيمان في كفر الدوار، مساكن الحرير. بنستقبل الأطفال من سنة ونص لست سنين، من الأحد للخميس، من ٨ الصبح لـ٢ الضهر.","بنحفّظ الأطفال القرآن في الصغر، مع الأنشطة واللعب، وبالحب والتشجيع مش بالضغط. الحفظ بدري بيزرع حب كلام الله في قلب الطفل، وبيقوّي الذاكرة والتركيز، وبيحسّن نطقه ولغته العربية.","وفوق القرآن فيه أنشطة يومية ووقت للعب، لأن الطفل بيتعلم وهو مبسوط.","والأطفال في رعاية أبلة نورا جلال، مديرة الحضانة."]'::jsonb,
   'حضانة طلائع الإيمان في كفر الدوار. بنحفّظ الأطفال القرآن مع الأنشطة واللعب، وبالحب مش بالضغط، من سنة ونص لست سنين.',
   '[{"id":"hadana","label":"حضانة","fromMonths":18,"toMonths":36},{"id":"tamheedi","label":"تمهيدي","fromMonths":36,"toMonths":48},{"id":"kg1","label":"KG1","fromMonths":48,"toMonths":60},{"id":"kg2","label":"KG2","fromMonths":60,"toMonths":72}]'::jsonb)
on conflict (id) do nothing;

-- ----------------------------------------------------------------------------
-- 2) الأطفال — رقم المتابعة بيتولد على السيرفر (عشوائي، مش تخميني)
-- ----------------------------------------------------------------------------
create sequence if not exists public.nursery_children_serial;

create or replace function public.nursery_new_code()
returns text
language plpgsql
volatile
set search_path = public, pg_temp
as $$
declare
  alpha text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';  -- من غير 0/O/1/I عشان مايتلخبطش
  c text := '';
  i int;
begin
  for i in 1..6 loop
    c := c || substr(alpha, 1 + floor(random() * 32)::int, 1);
  end loop;
  return 'TL-' || to_char(now(), 'YY') || '-' || c;
end $$;

create table if not exists public.nursery_children (
  id            uuid primary key default gen_random_uuid(),
  serial        bigint not null default nextval('public.nursery_children_serial'),
  tracking_code text not null unique default public.nursery_new_code(),
  child_name    text not null,
  birth_date    date,
  gender        text default '',
  age_group     text default '',
  national_id   text default '',
  allergies     text default '',
  bus_needed    boolean not null default false,
  bus_area      text default '',
  service       text not null default 'nursery',
  monthly_total integer,
  photo_thumb   text default '',      -- صورة صغيرة base64 (تظهر للأهل والأدمن)
  photo_path    text default '',      -- الصورة الكبيرة في المخزن الخاص
  parent_name   text not null,
  phone         text not null,
  phone2        text default '',
  address       text default '',
  status        text not null default 'new'   check (status  in ('new','accepted','rejected')),
  payment       text not null default 'unpaid' check (payment in ('unpaid','pending','paid')),
  last_read_at  timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index if not exists nursery_children_phone_idx   on public.nursery_children (phone);
create index if not exists nursery_children_created_idx on public.nursery_children (created_at desc);

-- ----------------------------------------------------------------------------
-- 3) المدفوعات — كل إيصال صف، والشهر والمبلغ والحالة
-- ----------------------------------------------------------------------------
create table if not exists public.nursery_payments (
  id           uuid primary key default gen_random_uuid(),
  child_id     uuid not null references public.nursery_children(id) on delete cascade,
  period       text not null default to_char(now(), 'YYYY-MM'),   -- الشهر
  amount       integer,
  method       text not null default 'wallet',                    -- wallet / cash / other
  receipt_path text default '',                                   -- مسار الإيصال في المخزن
  note         text default '',
  status       text not null default 'pending' check (status in ('pending','confirmed','rejected')),
  review_note  text default '',
  uploaded_at  timestamptz not null default now(),
  reviewed_at  timestamptz,
  reviewed_by  uuid
);

create index if not exists nursery_payments_child_idx on public.nursery_payments (child_id, uploaded_at desc);

-- ----------------------------------------------------------------------------
-- 4) الرسائل — child_id فاضي = لكل الأهل
-- ----------------------------------------------------------------------------
create table if not exists public.nursery_announcements (
  id         uuid primary key default gen_random_uuid(),
  title      text not null default 'رسالة من الحضانة',
  body       text not null,
  child_id   uuid references public.nursery_children(id) on delete cascade,
  created_at timestamptz not null default now()
);

create index if not exists nursery_announcements_created_idx on public.nursery_announcements (created_at desc);

-- ----------------------------------------------------------------------------
-- 5) الأدمن — مستخدم واحد (أو اللي تضيفه هنا) وبس
-- ----------------------------------------------------------------------------
create table if not exists public.nursery_admins (
  user_id  uuid primary key,
  added_at timestamptz not null default now()
);

create or replace function public.nursery_is_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (select 1 from public.nursery_admins a where a.user_id = auth.uid());
$$;

-- حالة الدفع عند الطفل بتتحسب من صفوف المدفوعات لوحدها
create or replace function public.nursery_sync_payment()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_child  uuid;
  v_status text;
begin
  v_child := coalesce(new.child_id, old.child_id);
  if exists (select 1 from public.nursery_payments p
              where p.child_id = v_child and p.status = 'pending') then
    v_status := 'pending';
  elsif exists (select 1 from public.nursery_payments p
                 where p.child_id = v_child and p.status = 'confirmed'
                   and p.period = to_char(now(), 'YYYY-MM')) then
    v_status := 'paid';
  else
    v_status := 'unpaid';
  end if;
  update public.nursery_children
     set payment = v_status, updated_at = now()
   where id = v_child;
  return null;
end $$;

drop trigger if exists nursery_payments_sync on public.nursery_payments;
create trigger nursery_payments_sync
  after insert or update or delete on public.nursery_payments
  for each row execute function public.nursery_sync_payment();

-- ----------------------------------------------------------------------------
-- 6) دوال الأهل — دي الحاجة الوحيدة اللي الزائر المجهول يقدر يستخدمها
-- ----------------------------------------------------------------------------

-- 6-أ) تسجيل طفل جديد → بيرجع رقم المتابعة
create or replace function public.nursery_register_child(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare r public.nursery_children;
begin
  if coalesce(btrim(p->>'child_name'), '') = '' then
    raise exception 'اسم الطفل مطلوب';
  end if;
  if coalesce(btrim(p->>'parent_name'), '') = '' then
    raise exception 'اسم ولي الأمر مطلوب';
  end if;
  if coalesce(btrim(p->>'phone'), '') !~ '^01[0125][0-9]{8}$' then
    raise exception 'رقم الموبايل مش صحيح';
  end if;

  insert into public.nursery_children (
    child_name, birth_date, gender, age_group, national_id, allergies,
    bus_needed, bus_area, service, monthly_total, photo_thumb, photo_path,
    parent_name, phone, phone2, address
  ) values (
    btrim(p->>'child_name'),
    nullif(btrim(p->>'birth_date'), '')::date,
    coalesce(p->>'gender', ''),
    coalesce(p->>'age_group', ''),
    coalesce(p->>'national_id', ''),
    coalesce(p->>'allergies', ''),
    coalesce((p->>'bus_needed')::boolean, false),
    coalesce(p->>'bus_area', ''),
    coalesce(nullif(p->>'service', ''), 'nursery'),
    nullif(p->>'monthly_total', '')::integer,
    coalesce(p->>'photo_thumb', ''),
    coalesce(p->>'photo_path', ''),
    btrim(p->>'parent_name'),
    btrim(p->>'phone'),
    coalesce(p->>'phone2', ''),
    coalesce(p->>'address', '')
  ) returning * into r;

  return jsonb_build_object(
    'id', r.id,
    'ref', r.tracking_code,
    'childName', r.child_name,
    'parentName', r.parent_name,
    'phone', r.phone,
    'status', r.status,
    'payment', r.payment,
    'createdAt', r.created_at
  );
end $$;

-- 6-ب) دخول الأهل: رقم الموبايل + رقم المتابعة → ملف الطفل ومدفوعاته ورسائله
create or replace function public.nursery_child_lookup(p_phone text, p_ref text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  c public.nursery_children;
  v_phone text := regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g');
  v_ref   text := upper(regexp_replace(coalesce(p_ref, ''), '\s', '', 'g'));
begin
  if v_phone = '' or v_ref = '' then
    return null;
  end if;

  select * into c
    from public.nursery_children
   where tracking_code = v_ref
     and (phone = v_phone or phone2 = v_phone)
   limit 1;

  if c.id is null then
    return null;
  end if;

  return jsonb_build_object(
    'child', jsonb_build_object(
      'id',           c.id,
      'ref',          c.tracking_code,
      'childName',    c.child_name,
      'birthDate',    c.birth_date,
      'gender',       c.gender,
      'ageGroup',     c.age_group,
      'allergies',    c.allergies,
      'busNeeded',    c.bus_needed,
      'busArea',      c.bus_area,
      'service',      c.service,
      'monthlyTotal', c.monthly_total,
      'photo',        c.photo_thumb,
      'parentName',   c.parent_name,
      'phone',        c.phone,
      'phone2',       c.phone2,
      'address',      c.address,
      'status',       c.status,
      'payment',      c.payment,
      'createdAt',    c.created_at,
      'updatedAt',    c.updated_at
    ),
    'payments', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id',         p.id,
               'period',     p.period,
               'amount',     p.amount,
               'method',     p.method,
               'note',       p.note,
               'status',     p.status,
               'reviewNote', p.review_note,
               'uploadedAt', p.uploaded_at,
               'reviewedAt', p.reviewed_at
             ) order by p.uploaded_at desc)
        from public.nursery_payments p
       where p.child_id = c.id), '[]'::jsonb),
    'messages', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id',        a.id,
               'title',     a.title,
               'body',      a.body,
               'createdAt', a.created_at,
               'read',      (c.last_read_at is not null and a.created_at <= c.last_read_at)
             ) order by a.created_at desc)
        from public.nursery_announcements a
       where a.child_id is null or a.child_id = c.id), '[]'::jsonb)
  );
end $$;

-- 6-ج) رفع إيصال تحويل → صف دفع بحالة «بانتظار التأكيد»
create or replace function public.nursery_submit_payment(
  p_phone        text,
  p_ref          text,
  p_period       text,
  p_amount       integer,
  p_method       text,
  p_receipt_path text,
  p_note         text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  c public.nursery_children;
  v_phone text := regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g');
  v_ref   text := upper(regexp_replace(coalesce(p_ref, ''), '\s', '', 'g'));
begin
  select * into c
    from public.nursery_children
   where tracking_code = v_ref
     and (phone = v_phone or phone2 = v_phone)
   limit 1;

  if c.id is null then
    raise exception 'البيانات مش مطابقة';
  end if;

  if coalesce(p_receipt_path, '') = '' then
    raise exception 'الإيصال مطلوب';
  end if;

  insert into public.nursery_payments (child_id, period, amount, method, receipt_path, note)
  values (
    c.id,
    coalesce(nullif(btrim(p_period), ''), to_char(now(), 'YYYY-MM')),
    p_amount,
    coalesce(nullif(btrim(p_method), ''), 'wallet'),
    btrim(p_receipt_path),
    coalesce(p_note, '')
  );

  return public.nursery_child_lookup(v_phone, v_ref);
end $$;

-- 6-د) تعليم رسائل الحضانة كمقروءة
create or replace function public.nursery_mark_read(p_phone text, p_ref text)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_phone text := regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g');
  v_ref   text := upper(regexp_replace(coalesce(p_ref, ''), '\s', '', 'g'));
begin
  update public.nursery_children
     set last_read_at = now()
   where tracking_code = v_ref
     and (phone = v_phone or phone2 = v_phone);
  return found;
end $$;

-- ----------------------------------------------------------------------------
-- 7) الحماية (RLS)
--    الزائر المجهول: يقرا الإعدادات بس، ويسجل/يدخل/يرفع إيصال من الدوال فوق.
--    مفيش أي قراءة مباشرة لجدول الأطفال أو المدفوعات.
--    الأدمن: اللي في nursery_admins بس، وبيقرا ويعدل كل حاجة.
-- ----------------------------------------------------------------------------
alter table public.nursery_settings      enable row level security;
alter table public.nursery_children      enable row level security;
alter table public.nursery_payments      enable row level security;
alter table public.nursery_announcements enable row level security;
alter table public.nursery_admins        enable row level security;

-- الإعدادات: قراءة للكل (بيانات بتظهر على الموقع أصلًا)، وتعديل للأدمن
drop policy if exists nursery_settings_read on public.nursery_settings;
create policy nursery_settings_read on public.nursery_settings
  for select to anon, authenticated using (true);

drop policy if exists nursery_settings_admin_update on public.nursery_settings;
create policy nursery_settings_admin_update on public.nursery_settings
  for update to authenticated using (public.nursery_is_admin()) with check (public.nursery_is_admin());

-- الأطفال / المدفوعات / الرسائل: للأدمن فقط
drop policy if exists nursery_children_admin on public.nursery_children;
create policy nursery_children_admin on public.nursery_children
  for all to authenticated using (public.nursery_is_admin()) with check (public.nursery_is_admin());

drop policy if exists nursery_payments_admin on public.nursery_payments;
create policy nursery_payments_admin on public.nursery_payments
  for all to authenticated using (public.nursery_is_admin()) with check (public.nursery_is_admin());

drop policy if exists nursery_announcements_admin on public.nursery_announcements;
create policy nursery_announcements_admin on public.nursery_announcements
  for all to authenticated using (public.nursery_is_admin()) with check (public.nursery_is_admin());

-- جدول الأدمن: مفيش أي وصول من الـ API (الدالة nursery_is_admin بتقراه لوحدها)
revoke all on public.nursery_admins from anon, authenticated;

-- صلاحيات الدوال: للزوار والأدمن بس، ومش للـ public
revoke all on function public.nursery_register_child(jsonb)                        from public;
revoke all on function public.nursery_child_lookup(text, text)                     from public;
revoke all on function public.nursery_submit_payment(text,text,text,integer,text,text,text) from public;
revoke all on function public.nursery_mark_read(text, text)                        from public;
revoke all on function public.nursery_is_admin()                                   from public;
revoke all on function public.nursery_sync_payment()                               from public;

grant execute on function public.nursery_register_child(jsonb)                        to anon, authenticated;
grant execute on function public.nursery_child_lookup(text, text)                     to anon, authenticated;
grant execute on function public.nursery_submit_payment(text,text,text,integer,text,text,text) to anon, authenticated;
grant execute on function public.nursery_mark_read(text, text)                        to anon, authenticated;
grant execute on function public.nursery_is_admin()                                   to authenticated;

-- ----------------------------------------------------------------------------
-- 8) مخزن الإيصالات — bucket خاص
--    الأهل بيرفعوا بس. القراءة للأدمن بس، عن طريق رابط موقّع مؤقت.
-- ----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('nursery-files', 'nursery-files', false, 5242880,
        array['image/jpeg','image/png','image/webp'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists nursery_files_insert on storage.objects;
create policy nursery_files_insert on storage.objects
  for insert to anon, authenticated
  with check (bucket_id = 'nursery-files');

drop policy if exists nursery_files_admin_read on storage.objects;
create policy nursery_files_admin_read on storage.objects
  for select to authenticated
  using (bucket_id = 'nursery-files' and public.nursery_is_admin());

drop policy if exists nursery_files_admin_delete on storage.objects;
create policy nursery_files_admin_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'nursery-files' and public.nursery_is_admin());

-- ============================================================================
--  خلاص. الخطوة اللي بعدها: الملف 2-add-admin.sql (بعد ما تعمل حساب الأدمن)
-- ============================================================================
