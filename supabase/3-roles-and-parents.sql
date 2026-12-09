-- ============================================================================
--  حضانة طلائع الإيمان — المرحلة 3
--  الأدوار (أدمن / مديرة / معلمة) + حسابات الأهل بالإيميل
--
--  بيتلزق في SQL Editor بعد 1-nursery-schema.sql و 2-add-admin.sql.
--  آمن إنه يتشغل أكتر من مرة.
--
--  أهم تغيير: رقم المتابعة اتشال خلاص. التسجيل نفسه بيعمل حساب أهل
--  بالإيميل والباسورد، والطفل بيتربط بالحساب ده على طول.
-- ============================================================================


-- ----------------------------------------------------------------------------
-- 1) شيل الدوال القديمة اللي كانت بتشتغل برقم المتابعة
--    (بعد كده مفيش أي حاجة في الموقع بتستخدم كود)
-- ----------------------------------------------------------------------------
drop function if exists public.nursery_submit_payment(text, text, text, integer, text, text, text);
drop function if exists public.nursery_child_lookup(text, text);
drop function if exists public.nursery_mark_read(text, text);

-- عمود رقم المتابعة نفسه مالوش لازمة خلاص
alter table public.nursery_children drop column if exists tracking_code;


-- ----------------------------------------------------------------------------
-- 2) ربط الطفل بحساب ولي الأمر
-- ----------------------------------------------------------------------------
alter table public.nursery_children
  add column if not exists parent_user_id uuid references auth.users(id) on delete set null;
alter table public.nursery_children
  add column if not exists parent_email text not null default '';

create index if not exists nursery_children_user_idx on public.nursery_children (parent_user_id);

-- المعلمة المسؤولة عن الطفل (فاضي = لسه مش متعيّن)
alter table public.nursery_children
  add column if not exists teacher_email text not null default '';

create index if not exists nursery_children_teacher_idx
  on public.nursery_children (teacher_email);

-- الصفوف القديمة اللي كانت بتشتغل بالكود من غير أي حساب بتتشال
-- (دي صفوف التجربة اللي اتعملت قبل كده، مفيش أهل حقيقيين عليها)
delete from public.nursery_children where parent_user_id is null and parent_email = '';


-- ----------------------------------------------------------------------------
-- 3) جدول الفريق
--    admin    = صاحب الموقع: كل حاجة + إدارة الفريق
--    director = مديرة الحضانة: نفس صلاحيات الأدمن بالظبط (بما فيها الفريق)،
--               والفرق بينهم في البيانات بس (الاسم والدور)
--    teacher  = المعلمة: بيانات الأطفال بس، من غير أي مبالغ
-- ----------------------------------------------------------------------------
create table if not exists public.nursery_staff (
  email      text primary key,
  name       text not null default '',
  role       text not null default 'teacher' check (role in ('admin','director','teacher')),
  active     boolean not null default true,
  created_at timestamptz not null default now()
);

insert into public.nursery_staff (email, name, role)
values ('mssm1922008@gmail.com', 'إدارة الحضانة', 'admin')
on conflict (email) do nothing;


-- ----------------------------------------------------------------------------
-- 4) الدوال اللي بتحدد الدور
-- ----------------------------------------------------------------------------
create or replace function public.nursery_role()
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(
    (select s.role
       from public.nursery_staff s
      where s.active
        and lower(s.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
      limit 1),
    (select 'admin'
       from public.nursery_admins a
      where a.user_id = auth.uid()
      limit 1)
  );
$$;

-- ملاحظة (تحديث): المديرة بقت بنفس صلاحيات الأدمن بالظبط،
-- بما فيها إدارة الفريق. الدورين لسه متسجلين مختلفين في nursery_staff
-- (admin و director) عشان يبان مين مين، لكن الصلاحيات واحدة دلوقتي.
-- عشان ترجع المديرة محدودة تاني: غير السطر ده لـ = 'admin' وبس.
create or replace function public.nursery_is_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(public.nursery_role() in ('admin', 'director'), false);
$$;

create or replace function public.nursery_can_review()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(public.nursery_role() in ('admin','director'), false);
$$;

create or replace function public.nursery_is_staff()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(public.nursery_role() is not null, false);
$$;

create or replace function public.nursery_my_role()
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.nursery_role();
$$;


-- ----------------------------------------------------------------------------
-- 5) دوال الفريق (للأدمن بس، والفحص جوه الدالة نفسها)
-- ----------------------------------------------------------------------------
create or replace function public.nursery_staff_list()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.nursery_is_admin() then
    raise exception 'الحاجة دي للأدمن بس';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'email',     s.email,
             'name',      s.name,
             'role',      s.role,
             'active',    s.active,
             'createdAt', s.created_at
           ) order by case s.role when 'admin' then 1 when 'director' then 2 else 3 end, s.name)
      from public.nursery_staff s), '[]'::jsonb);
end $$;

create or replace function public.nursery_staff_add(p_email text, p_name text, p_role text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_role  text := lower(btrim(coalesce(p_role, 'teacher')));
begin
  if not public.nursery_is_admin() then
    raise exception 'الحاجة دي للأدمن بس';
  end if;
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'الإيميل مش مكتوب صح';
  end if;
  if v_role not in ('admin','director','teacher') then
    raise exception 'الدور غير معروف';
  end if;

  insert into public.nursery_staff (email, name, role, active)
  values (v_email, btrim(coalesce(p_name, '')), v_role, true)
  on conflict (email) do update
    set name   = excluded.name,
        role   = excluded.role,
        active = true;

  return public.nursery_staff_list();
end $$;

create or replace function public.nursery_staff_set_role(p_email text, p_role text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_role  text := lower(btrim(coalesce(p_role, '')));
  v_me    text := lower(coalesce(auth.jwt() ->> 'email', ''));
begin
  if not public.nursery_is_admin() then
    raise exception 'الحاجة دي للأدمن بس';
  end if;
  if v_role not in ('admin','director','teacher') then
    raise exception 'الدور غير معروف';
  end if;
  if v_email = v_me and v_role <> 'admin' then
    raise exception 'مش ممكن تشيل دور الأدمن من حسابك انت';
  end if;
  update public.nursery_staff set role = v_role where email = v_email;
  if not found then
    raise exception 'مفيش حد بالإيميل ده في الفريق';
  end if;
  return public.nursery_staff_list();
end $$;

create or replace function public.nursery_staff_set_active(p_email text, p_active boolean)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_me    text := lower(coalesce(auth.jwt() ->> 'email', ''));
begin
  if not public.nursery_is_admin() then
    raise exception 'الحاجة دي للأدمن بس';
  end if;
  if v_email = v_me and coalesce(p_active, true) = false then
    raise exception 'مش ممكن توقف حسابك انت';
  end if;
  update public.nursery_staff set active = coalesce(p_active, true) where email = v_email;
  if not found then
    raise exception 'مفيش حد بالإيميل ده في الفريق';
  end if;
  return public.nursery_staff_list();
end $$;


-- ----------------------------------------------------------------------------
-- 6) ملف الطفل بشكل كامل — بيتنادى من الدوال اللي تحت بس
-- ----------------------------------------------------------------------------
create or replace function public.nursery_bundle(p_child_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  c public.nursery_children;
begin
  select * into c from public.nursery_children where id = p_child_id;
  if c.id is null then
    return null;
  end if;
  return jsonb_build_object(
    'child', jsonb_build_object(
      'id',           c.id,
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
      'parentEmail',  c.parent_email,
      'teacherEmail', c.teacher_email,
      'teacherName',  coalesce((select s.name from public.nursery_staff s where s.email = c.teacher_email), ''),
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


-- ----------------------------------------------------------------------------
-- 7) تسجيل طفل جديد — من حساب الأهل نفسه
--    الشرط: الحساب داخل (auth.uid مش فاضي)، والطفل بيتكتب على الحساب ده.
-- ----------------------------------------------------------------------------
create or replace function public.nursery_register_child(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  r public.nursery_children;
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_phone text := regexp_replace(coalesce(p->>'phone', ''), '[^0-9]', '', 'g');
begin
  if auth.uid() is null then
    raise exception 'لازم تسجل دخول الأول';
  end if;
  if coalesce(btrim(p->>'child_name'), '') = '' then
    raise exception 'اسم الطفل مطلوب';
  end if;
  if coalesce(btrim(p->>'parent_name'), '') = '' then
    raise exception 'اسم ولي الأمر مطلوب';
  end if;
  if v_phone !~ '^01[0125][0-9]{8}$' then
    raise exception 'رقم الموبايل مش صحيح';
  end if;

  insert into public.nursery_children (
    child_name, birth_date, gender, age_group, national_id, allergies,
    bus_needed, bus_area, service, monthly_total, photo_thumb, photo_path,
    parent_name, phone, phone2, address, parent_user_id, parent_email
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
    v_phone,
    coalesce(p->>'phone2', ''),
    coalesce(p->>'address', ''),
    auth.uid(),
    v_email
  ) returning * into r;

  return public.nursery_bundle(r.id);
end $$;


-- ----------------------------------------------------------------------------
-- 8) دوال حساب الأهل
-- ----------------------------------------------------------------------------
-- كل ملفات أطفال الحساب الداخل (الأخوات كمان)
create or replace function public.nursery_my_children()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then
    return '[]'::jsonb;
  end if;
  return coalesce((
    select jsonb_agg(public.nursery_bundle(c.id) order by c.created_at)
      from public.nursery_children c
     where c.parent_user_id = auth.uid()), '[]'::jsonb);
end $$;

-- رفع إيصال من حساب الأهل
create or replace function public.nursery_submit_payment_linked(
  p_child_id     uuid,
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
begin
  if auth.uid() is null then
    raise exception 'لازم تسجل دخول الأول';
  end if;
  if not exists (
    select 1 from public.nursery_children c
     where c.id = p_child_id and c.parent_user_id = auth.uid()
  ) then
    raise exception 'الملف ده مش على حسابك';
  end if;
  if coalesce(btrim(p_receipt_path), '') = '' then
    raise exception 'الإيصال مطلوب';
  end if;

  insert into public.nursery_payments (child_id, period, amount, method, receipt_path, note)
  values (
    p_child_id,
    coalesce(nullif(btrim(p_period), ''), to_char(now(), 'YYYY-MM')),
    p_amount,
    coalesce(nullif(btrim(p_method), ''), 'wallet'),
    btrim(p_receipt_path),
    coalesce(p_note, '')
  );

  return public.nursery_bundle(p_child_id);
end $$;

-- تعليم الرسائل كمقروءة
create or replace function public.nursery_mark_read_my()
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then
    return false;
  end if;
  update public.nursery_children
     set last_read_at = now()
   where parent_user_id = auth.uid();
  return true;
end $$;


-- ----------------------------------------------------------------------------
-- 9) إعادة باسورد ولي الأمر (من اللوحة)
--    مفيش خدمة سيرفر هنا، فالدالة بتكتب الباسورد المشفر في auth.users مباشرة.
--    البديل دايمًا موجود: رابط استعادة على الإيميل من صفحة الأهل.
-- ----------------------------------------------------------------------------
create or replace function public.nursery_reset_parent_password(p_email text, p_password text)
returns boolean
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
begin
  if not public.nursery_can_review() then
    raise exception 'الحاجة دي للإدارة بس';
  end if;
  if length(coalesce(p_password, '')) < 6 then
    raise exception 'الباسورد لازم 6 حروف أو أرقام على الأقل';
  end if;

  update auth.users
     set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf')),
         email_confirmed_at = coalesce(email_confirmed_at, now()),
         updated_at         = now()
   where lower(email) = v_email;

  if not found then
    raise exception 'مفيش حساب بالإيميل ده';
  end if;
  return true;
end $$;


-- ----------------------------------------------------------------------------
-- 10) الحماية (RLS) — الأدوار
-- ----------------------------------------------------------------------------
alter table public.nursery_staff enable row level security;
revoke all on public.nursery_staff from anon, authenticated;

-- الإعدادات
drop policy if exists nursery_settings_admin_update on public.nursery_settings;
create policy nursery_settings_admin_update on public.nursery_settings
  for update to authenticated
  using (public.nursery_can_review()) with check (public.nursery_can_review());

-- الأطفال
drop policy if exists nursery_children_admin on public.nursery_children;
drop policy if exists nursery_children_read on public.nursery_children;
drop policy if exists nursery_children_insert on public.nursery_children;
drop policy if exists nursery_children_update on public.nursery_children;
drop policy if exists nursery_children_delete on public.nursery_children;

create policy nursery_children_read on public.nursery_children
  for select to authenticated using (public.nursery_is_staff());
create policy nursery_children_insert on public.nursery_children
  for insert to authenticated with check (public.nursery_can_review());
create policy nursery_children_update on public.nursery_children
  for update to authenticated using (public.nursery_can_review()) with check (public.nursery_can_review());
create policy nursery_children_delete on public.nursery_children
  for delete to authenticated using (public.nursery_is_admin());

-- المدفوعات: المديرة والأدمن بس
drop policy if exists nursery_payments_admin on public.nursery_payments;
drop policy if exists nursery_payments_read on public.nursery_payments;
drop policy if exists nursery_payments_insert on public.nursery_payments;
drop policy if exists nursery_payments_update on public.nursery_payments;
drop policy if exists nursery_payments_delete on public.nursery_payments;

create policy nursery_payments_read on public.nursery_payments
  for select to authenticated using (public.nursery_can_review());
create policy nursery_payments_insert on public.nursery_payments
  for insert to authenticated with check (public.nursery_can_review());
create policy nursery_payments_update on public.nursery_payments
  for update to authenticated using (public.nursery_can_review()) with check (public.nursery_can_review());
create policy nursery_payments_delete on public.nursery_payments
  for delete to authenticated using (public.nursery_is_admin());

-- الرسائل
drop policy if exists nursery_announcements_admin on public.nursery_announcements;
drop policy if exists nursery_announcements_read on public.nursery_announcements;
drop policy if exists nursery_announcements_write on public.nursery_announcements;

create policy nursery_announcements_read on public.nursery_announcements
  for select to authenticated using (public.nursery_is_staff());
create policy nursery_announcements_write on public.nursery_announcements
  for insert to authenticated with check (public.nursery_can_review());

-- مخزن الإيصالات
drop policy if exists nursery_files_admin_read on storage.objects;
create policy nursery_files_admin_read on storage.objects
  for select to authenticated
  using (bucket_id = 'nursery-files' and public.nursery_can_review());

drop policy if exists nursery_files_admin_delete on storage.objects;
create policy nursery_files_admin_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'nursery-files' and public.nursery_is_admin());


-- ----------------------------------------------------------------------------
-- 11) صلاحيات تنفيذ الدوال
-- ----------------------------------------------------------------------------
revoke all on function public.nursery_role()            from public;
revoke all on function public.nursery_can_review()      from public;
revoke all on function public.nursery_is_staff()        from public;
revoke all on function public.nursery_my_role()         from public;
revoke all on function public.nursery_staff_list()      from public;
revoke all on function public.nursery_staff_add(text, text, text)     from public;
revoke all on function public.nursery_staff_set_role(text, text)      from public;
revoke all on function public.nursery_staff_set_active(text, boolean) from public;
revoke all on function public.nursery_bundle(uuid)      from public;
revoke all on function public.nursery_my_children()     from public;
revoke all on function public.nursery_submit_payment_linked(uuid, text, integer, text, text, text) from public;
revoke all on function public.nursery_mark_read_my()    from public;
revoke all on function public.nursery_reset_parent_password(text, text) from public;
revoke all on function public.nursery_register_child(jsonb) from public;

grant execute on function public.nursery_my_role()      to authenticated;
grant execute on function public.nursery_staff_list()   to authenticated;
grant execute on function public.nursery_staff_add(text, text, text)     to authenticated;
grant execute on function public.nursery_staff_set_role(text, text)      to authenticated;
grant execute on function public.nursery_staff_set_active(text, boolean) to authenticated;
grant execute on function public.nursery_my_children()  to authenticated;
grant execute on function public.nursery_submit_payment_linked(uuid, text, integer, text, text, text) to authenticated;
grant execute on function public.nursery_mark_read_my() to authenticated;
grant execute on function public.nursery_reset_parent_password(text, text) to authenticated;
grant execute on function public.nursery_register_child(jsonb) to authenticated;
revoke execute on function public.nursery_register_child(jsonb) from anon;
grant execute on function public.nursery_is_admin()     to authenticated;
grant execute on function public.nursery_can_review()   to authenticated;
grant execute on function public.nursery_is_staff()     to authenticated;
grant execute on function public.nursery_role()         to authenticated;


-- ----------------------------------------------------------------------------
-- 12) تأكيد — لازم يظهر صف الأدمن
-- ----------------------------------------------------------------------------
select s.email, s.name, s.role, s.active
  from public.nursery_staff s
 order by case s.role when 'admin' then 1 when 'director' then 2 else 3 end, s.name;

-- ============================================================================
-- 11) المعلمات: كل طفل ليه معلمة مسؤولة
--
--  teacher_email فاضي = الطفل لسه مش متعيّن لحد.
--  التعيين والنقل للأدمن والمديرة بس.
-- ============================================================================

-- قائمة المعلمات (والمديرة كمان بتقدر تتابع أطفال) مع عدد الأطفال
create or replace function public.nursery_teachers()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.nursery_can_review() then
    raise exception 'الحاجة دي للإدارة بس';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'email',    s.email,
             'name',     s.name,
             'role',     s.role,
             'active',   s.active,
             'children', (select count(*) from public.nursery_children c where c.teacher_email = s.email)
           ) order by s.role, s.name)
      from public.nursery_staff s
     where s.role in ('teacher', 'director')), '[]'::jsonb);
end $$;

-- تعيين طفل لمعلمة أو نقل طفل من معلمة لمعلمة (أو فك التعيين بـ '')
create or replace function public.nursery_set_child_teacher(p_child_id uuid, p_teacher_email text)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  e text := lower(btrim(coalesce(p_teacher_email, '')));
  t public.nursery_staff;
begin
  if not public.nursery_can_review() then
    raise exception 'الحاجة دي للإدارة بس';
  end if;

  if e <> '' then
    select * into t from public.nursery_staff where email = e and active;
    if t.email is null then
      raise exception 'الحساب ده مش موجود في فريق الحضانة';
    end if;
    if t.role not in ('teacher', 'director') then
      raise exception 'ده مش حساب معلمة';
    end if;
  end if;

  update public.nursery_children
     set teacher_email = e,
         updated_at = now()
   where id = p_child_id;

  if not found then
    raise exception 'الطفل مش موجود';
  end if;
  return true;
end $$;

-- أطفال المعلمة اللي داخلة دلوقتي — جاهزة لما تفتح شاشة المعلمة لوحدها
create or replace function public.nursery_my_teacher_children()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  me text := lower(coalesce(auth.jwt() ->> 'email', ''));
begin
  if auth.uid() is null or me = '' then
    return '[]'::jsonb;
  end if;
  return coalesce((
    select jsonb_agg(public.nursery_bundle(c.id) order by c.child_name)
      from public.nursery_children c
     where c.teacher_email = me), '[]'::jsonb);
end $$;

revoke all on function public.nursery_teachers()                              from public;
revoke all on function public.nursery_set_child_teacher(uuid, text)           from public;
revoke all on function public.nursery_my_teacher_children()                   from public;

grant execute on function public.nursery_teachers()                    to authenticated;
grant execute on function public.nursery_set_child_teacher(uuid, text) to authenticated;
grant execute on function public.nursery_my_teacher_children()         to authenticated;

select count(*) as teachers from public.nursery_staff where role in ('teacher', 'director');
