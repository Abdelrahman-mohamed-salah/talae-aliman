-- ============================================================================
--  حضانة طلائع الإيمان — ملف 8: موافقة الإدارة على ملاحظات المعلمة
--                          + صلاحيات المديرة في فريق الحضانة
-- ----------------------------------------------------------------------------
--  1) ملاحظة المعلمة بقت «بانتظار الموافقة» لحد ما المديرة أو الأدمن يوافق.
--     ولي الأمر بيشوف الملاحظات الموافق عليها بس.
--  2) المديرة بقت تقدر تضيف معلمة وترقّي ولي أمر لمعلمة، وتوقف/تفعّل معلمة.
--     الأدمن بس هو اللي بيعمل مديرة أو أدمن. (زي ما اتفقنا)
--  3) المعلمة متشوفش أي مبالغ ولا إيصالات ولا حالة دفع في ملف الطفل
--     (الدالة بترجّعها فاضية للسيرفر نفسه، مش مخبية في الشاشة بس).
--
--  بيتلزق في SQL Editor ويشتغل مرة واحدة. آمن لو اتشغل أكتر من مرة.
--  لازم يكون ملف 7 اتشغل قبله.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1) أعمدة الحالة على جدول الملاحظات
--    الملاحظات القديمة بتفضل ظاهرة (approved) والجديدة بتبدأ pending
-- ----------------------------------------------------------------------------
alter table public.nursery_notes
  add column if not exists status text not null default 'approved';

alter table public.nursery_notes
  alter column status set default 'pending';

alter table public.nursery_notes
  add column if not exists reviewed_at timestamptz;

alter table public.nursery_notes
  add column if not exists reviewed_by_name text not null default '';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'nursery_notes_status_chk') then
    alter table public.nursery_notes
      add constraint nursery_notes_status_chk
      check (status in ('pending','approved','rejected'));
  end if;
end $$;

create index if not exists nursery_notes_status_idx
  on public.nursery_notes (status, created_at desc);

comment on column public.nursery_notes.status is
  'pending = مستنية موافقة الإدارة، approved = ظاهرة لولي الأمر، rejected = مرفوضة';

-- ----------------------------------------------------------------------------
-- 2) الموافقة أو الرفض — للمديرة والأدمن بس
-- ----------------------------------------------------------------------------
create or replace function public.nursery_review_note(p_note_id uuid, p_status text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_status text := lower(btrim(coalesce(p_status, '')));
  v_email  text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_name   text;
begin
  if not public.nursery_can_review() then
    raise exception 'الموافقة على الملاحظات للإدارة بس';
  end if;
  if v_status not in ('approved','rejected','pending') then
    raise exception 'حالة غير معروفة';
  end if;

  select coalesce(nullif(s.name, ''), s.email) into v_name
    from public.nursery_staff s
   where s.email = v_email;

  update public.nursery_notes
     set status = v_status,
         reviewed_at = case when v_status = 'pending' then null else now() end,
         reviewed_by_name = case when v_status = 'pending' then '' else coalesce(v_name, v_email) end
   where id = p_note_id;

  if not found then
    raise exception 'الملاحظة مش موجودة';
  end if;

  return jsonb_build_object('id', p_note_id, 'status', v_status,
                            'reviewedByName', coalesce(v_name, v_email));
end $$;

revoke all on function public.nursery_review_note(uuid, text) from public;
grant execute on function public.nursery_review_note(uuid, text) to authenticated;


-- ----------------------------------------------------------------------------
-- 3) قراءة ملاحظات طفل واحد: الإدارة والمعلمة بيشوفوا الكل، وولي الأمر الموافق عليه بس
-- ----------------------------------------------------------------------------
create or replace function public.nursery_child_notes(p_child_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if not (public.nursery_can_touch_child(p_child_id) or public.nursery_owns_child(p_child_id)) then
    raise exception 'مش مسموح';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id',          n.id,
             'day',         n.day,
             'body',        n.body,
             'photo',       n.photo_data,
             'authorName',  n.author_name,
             'authorEmail', n.author_email,
             'createdAt',   n.created_at,
             'status',      n.status,
             'reviewedByName', n.reviewed_by_name
           ) order by n.created_at desc)
      from public.nursery_notes n
     where n.child_id = p_child_id
       and (public.nursery_can_touch_child(p_child_id) or n.status = 'approved')), '[]'::jsonb);
end $$;


-- ----------------------------------------------------------------------------
-- 4) دالة ملف الطفل: الملاحظات بالحالة (وولي الأمر الموافق عليه بس)،
--    والمعلمة من غير أي مبالغ ولا إيصالات
-- ----------------------------------------------------------------------------
create or replace function public.nursery_bundle(p_child_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  c       public.nursery_children;
  v_uid   uuid := auth.uid();
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_out   jsonb;
begin
  /* مفيش حساب داخل؟ مفيش بيانات */
  if v_uid is null then
    return null;
  end if;

  select * into c from public.nursery_children where id = p_child_id;
  if c.id is null then
    return null;
  end if;

  /* الحماية: ولي الأمر يشوف أطفاله هو بس.
     الأدمن والمديرة يشوفوا الكل. المعلمة تشوف أطفالها المسؤولين عنها بس. */
  if not (
       c.parent_user_id = v_uid
    or public.nursery_can_review()
    or (public.nursery_role() = 'teacher' and lower(c.teacher_email) = v_email)
  ) then
    return null;
  end if;
  v_out := jsonb_build_object(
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
               'expiresAt', a.expires_at,
               'read',      (c.last_read_at is not null and a.created_at <= c.last_read_at)
             ) order by a.created_at desc)
        from public.nursery_announcements a
       where (a.child_id is null or a.child_id = c.id)
         and (a.expires_at is null or a.expires_at > now())), '[]'::jsonb),
    'attendance', coalesce((
      select jsonb_agg(jsonb_build_object(
               'day',          t.day,
               'status',       t.status,
               'markedByName', t.marked_by_name,
               'updatedAt',    t.updated_at
             ) order by t.day desc)
        from public.nursery_attendance t
       where t.child_id = c.id and t.day >= (current_date - 31)), '[]'::jsonb),
    'notes', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id',          n.id,
               'day',         n.day,
               'body',        n.body,
               'photo',       n.photo_data,
               'authorName',  n.author_name,
               'authorEmail', n.author_email,
               'createdAt',   n.created_at,
               'status',      n.status,
               'reviewedByName', n.reviewed_by_name
             ) order by n.created_at desc)
        from public.nursery_notes n
       where n.child_id = c.id
         and (public.nursery_can_touch_child(c.id) or n.status = 'approved')), '[]'::jsonb)
  );

  /* المعلمة متشوفش أي مبالغ ولا إيصالات ولا حالة دفع (بتترجع فاضية من السيرفر) */
  if not public.nursery_can_review() then
    v_out := jsonb_set(v_out, '{child,monthlyTotal}', 'null'::jsonb);
    v_out := jsonb_set(v_out, '{child,payment}', 'null'::jsonb);
    v_out := jsonb_set(v_out, '{payments}', '[]'::jsonb);
  end if;

  return v_out;
end $$;

-- ----------------------------------------------------------------------------
-- 5) فريق الحضانة: الأدمن بيعمل كل حاجة، والمديرة بتضيف وترقّي معلمات بس
--    (أي حساب اتعمل من صفحة التسجيل بيتحوّل لمعلمة بمجرد ما يتضاف هنا)
-- ----------------------------------------------------------------------------
create or replace function public.nursery_staff_add(p_email text, p_name text, p_role text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_email   text := lower(btrim(coalesce(p_email, '')));
  v_role    text := lower(btrim(coalesce(p_role, 'teacher')));
  v_my_role text := public.nursery_role();
begin
  if v_my_role not in ('admin','director') then
    raise exception 'الحاجة دي للإدارة بس';
  end if;
  if v_my_role = 'director' and v_role <> 'teacher' then
    raise exception 'المديرة بتضيف معلمات بس. المديرة والأدمن بيعملهم الأدمن.';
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
  v_email    text := lower(btrim(coalesce(p_email, '')));
  v_role     text := lower(btrim(coalesce(p_role, '')));
  v_me       text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_my_role  text := public.nursery_role();
  v_old_role text;
begin
  if v_my_role not in ('admin','director') then
    raise exception 'الحاجة دي للإدارة بس';
  end if;
  if v_role not in ('admin','director','teacher') then
    raise exception 'الدور غير معروف';
  end if;

  select s.role into v_old_role from public.nursery_staff s where s.email = v_email;
  if v_old_role is null then
    raise exception 'مفيش حد بالإيميل ده في الفريق';
  end if;

  if v_my_role = 'director' then
    if v_role <> 'teacher' then
      raise exception 'المديرة بترقّي معلمات بس. المديرة والأدمن بيعملهم الأدمن.';
    end if;
    if v_old_role in ('admin','director') then
      raise exception 'مش ممكن المديرة تغيّر دور أدمن أو مديرة';
    end if;
  end if;

  if v_email = v_me and v_role <> 'admin' then
    raise exception 'مش ممكن تشيل دور الأدمن من حسابك انت';
  end if;

  update public.nursery_staff set role = v_role where email = v_email;
  return public.nursery_staff_list();
end $$;

create or replace function public.nursery_staff_set_active(p_email text, p_active boolean)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_email    text := lower(btrim(coalesce(p_email, '')));
  v_me       text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_my_role  text := public.nursery_role();
  v_old_role text;
begin
  if v_my_role not in ('admin','director') then
    raise exception 'الحاجة دي للإدارة بس';
  end if;
  select s.role into v_old_role from public.nursery_staff s where s.email = v_email;
  if v_old_role is null then
    raise exception 'مفيش حد بالإيميل ده في الفريق';
  end if;
  if v_my_role = 'director' and v_old_role <> 'teacher' then
    raise exception 'المديرة بتوقف وتفعّل معلمات بس';
  end if;
  if v_email = v_me and coalesce(p_active, true) = false then
    raise exception 'مش ممكن توقف حسابك انت';
  end if;

  update public.nursery_staff set active = coalesce(p_active, true) where email = v_email;
  return public.nursery_staff_list();
end $$;

-- ----------------------------------------------------------------------------
-- تأكيدات (لازم ترجع صفوف فيها الأعمدة والدوال دي)
-- ----------------------------------------------------------------------------
select column_name, data_type, column_default
from information_schema.columns
where table_schema = 'public' and table_name = 'nursery_notes'
order by ordinal_position;

select proname, prosecdef
from pg_proc
where proname in ('nursery_bundle','nursery_child_notes','nursery_review_note',
                  'nursery_staff_add','nursery_staff_set_role','nursery_staff_set_active')
order by proname;
