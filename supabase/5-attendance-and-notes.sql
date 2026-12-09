-- ============================================================================
--  حضانة طلائع الإيمان — المرحلة 3 (تكملة): الحضور والملاحظات
--  + المعلمة بقت بتشوف أطفالها هي بس
--
--  بيتلزق في SQL Editor بعد 3-roles-and-parents.sql و 4-push.sql.
--  آمن إنه يتشغل أكتر من مرة.
-- ============================================================================


-- ----------------------------------------------------------------------------
-- 1) المعلمة بتشوف أطفالها بس (الأدمن والمديرة بيفضلوا شايفين الكل)
-- ----------------------------------------------------------------------------
drop policy if exists nursery_children_read on public.nursery_children;
create policy nursery_children_read on public.nursery_children
  for select to authenticated using (
    public.nursery_can_review()
    or (
      public.nursery_role() = 'teacher'
      and lower(teacher_email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    )
  );


-- ----------------------------------------------------------------------------
-- 2) مين له حق يتعامل مع الطفل ده؟
--    المديرة والأدمن: أي طفل. المعلمة: أطفالها المسؤولين عنها بس.
-- ----------------------------------------------------------------------------
create or replace function public.nursery_can_touch_child(p_child_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.nursery_can_review()
      or exists (
        select 1 from public.nursery_children c
         where c.id = p_child_id
           and lower(c.teacher_email) = lower(coalesce(auth.jwt() ->> 'email', ''))
      );
$$;

-- هل الطفل ده بتاع ولي الأمر اللي داخل؟
create or replace function public.nursery_owns_child(p_child_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.nursery_children c
     where c.id = p_child_id
       and c.parent_user_id = auth.uid()
  );
$$;


-- ----------------------------------------------------------------------------
-- 3) جدول الحضور: صف واحد لكل طفل في اليوم
-- ----------------------------------------------------------------------------
create table if not exists public.nursery_attendance (
  id             uuid primary key default gen_random_uuid(),
  child_id       uuid not null references public.nursery_children(id) on delete cascade,
  day            date not null default current_date,
  status         text not null check (status in ('present', 'absent')),
  marked_by      text not null default '',
  marked_by_name text not null default '',
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (child_id, day)
);

create index if not exists nursery_attendance_child_day_idx
  on public.nursery_attendance (child_id, day desc);

alter table public.nursery_attendance enable row level security;
revoke all on public.nursery_attendance from anon, authenticated;

drop policy if exists nursery_attendance_read on public.nursery_attendance;
create policy nursery_attendance_read on public.nursery_attendance
  for select to authenticated using (
    public.nursery_can_touch_child(child_id) or public.nursery_owns_child(child_id)
  );


-- ----------------------------------------------------------------------------
-- 4) جدول الملاحظات: نص + صورة اختيارية
--    الصورة بتتخزن داخل الصف نفسه (مضغوطة في المتصفح قبل الرفع)،
--    فمفيش ملفات مكشوفة ولا روابط عامة.
-- ----------------------------------------------------------------------------
create table if not exists public.nursery_notes (
  id           uuid primary key default gen_random_uuid(),
  child_id     uuid not null references public.nursery_children(id) on delete cascade,
  day          date not null default current_date,
  body         text not null default '',
  photo_data   text not null default '',
  author_email text not null default '',
  author_name  text not null default '',
  created_at   timestamptz not null default now()
);

create index if not exists nursery_notes_child_idx
  on public.nursery_notes (child_id, created_at desc);

alter table public.nursery_notes enable row level security;
revoke all on public.nursery_notes from anon, authenticated;

drop policy if exists nursery_notes_read on public.nursery_notes;
create policy nursery_notes_read on public.nursery_notes
  for select to authenticated using (
    public.nursery_can_touch_child(child_id) or public.nursery_owns_child(child_id)
  );


-- ----------------------------------------------------------------------------
-- 5) تسجيل الحضور (أو تعديله) — المعلمة المسؤولة، أو المديرة، أو الأدمن
-- ----------------------------------------------------------------------------
create or replace function public.nursery_mark_attendance(
  p_child_id uuid,
  p_day      date,
  p_status   text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  me    text := lower(coalesce(auth.jwt() ->> 'email', ''));
  nm    text;
  d     date := coalesce(p_day, current_date);
  st    text := lower(btrim(coalesce(p_status, '')));
  row   public.nursery_attendance;
begin
  if auth.uid() is null then
    raise exception 'لازم تسجل دخول الأول';
  end if;
  if st not in ('present', 'absent') then
    raise exception 'الحضور لازم يكون حاضر أو غايب';
  end if;
  if not public.nursery_can_touch_child(p_child_id) then
    raise exception 'الطفل ده مش مسجل عليك';
  end if;

  select s.name into nm from public.nursery_staff s where s.email = me;

  insert into public.nursery_attendance (child_id, day, status, marked_by, marked_by_name)
  values (p_child_id, d, st, me, coalesce(nm, me))
  on conflict (child_id, day) do update
    set status = excluded.status,
        marked_by = excluded.marked_by,
        marked_by_name = excluded.marked_by_name,
        updated_at = now()
  returning * into row;

  return jsonb_build_object(
    'day',          row.day,
    'status',       row.status,
    'markedBy',     row.marked_by,
    'markedByName', row.marked_by_name,
    'updatedAt',    row.updated_at
  );
end $$;


-- ----------------------------------------------------------------------------
-- 6) قراءة حضور الطفل في فترة (الشهر الحالي افتراضيًا)
-- ----------------------------------------------------------------------------
create or replace function public.nursery_child_attendance(
  p_child_id uuid,
  p_from     date default null,
  p_to       date default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  a date := coalesce(p_from, date_trunc('month', current_date)::date);
  b date := coalesce(p_to, current_date);
begin
  if not (public.nursery_can_touch_child(p_child_id) or public.nursery_owns_child(p_child_id)) then
    raise exception 'مش مسموح';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'day',          t.day,
             'status',       t.status,
             'markedByName', t.marked_by_name,
             'updatedAt',    t.updated_at
           ) order by t.day desc)
      from public.nursery_attendance t
     where t.child_id = p_child_id and t.day between a and b), '[]'::jsonb);
end $$;


-- ----------------------------------------------------------------------------
-- 7) إضافة ملاحظة (نص، ومعاه صورة لو حب)
-- ----------------------------------------------------------------------------
create or replace function public.nursery_add_note(
  p_child_id   uuid,
  p_body       text,
  p_photo_data text default '',
  p_day        date default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  me  text := lower(coalesce(auth.jwt() ->> 'email', ''));
  nm  text;
  b   text := btrim(coalesce(p_body, ''));
  ph  text := coalesce(p_photo_data, '');
  row public.nursery_notes;
begin
  if auth.uid() is null then
    raise exception 'لازم تسجل دخول الأول';
  end if;
  if not public.nursery_can_touch_child(p_child_id) then
    raise exception 'الطفل ده مش مسجل عليك';
  end if;
  if b = '' and ph = '' then
    raise exception 'اكتب الملاحظة أو حط صورة';
  end if;
  if length(b) > 2000 then
    b := left(b, 2000);
  end if;

  select s.name into nm from public.nursery_staff s where s.email = me;

  insert into public.nursery_notes (child_id, day, body, photo_data, author_email, author_name)
  values (p_child_id, coalesce(p_day, current_date), b, ph, me, coalesce(nm, me))
  returning * into row;

  return jsonb_build_object(
    'id',         row.id,
    'day',        row.day,
    'body',       row.body,
    'photo',      row.photo_data,
    'authorName', row.author_name,
    'authorEmail', row.author_email,
    'createdAt',  row.created_at
  );
end $$;


-- ----------------------------------------------------------------------------
-- 8) قراءة ملاحظات الطفل (الأحدث الأول)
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
             'createdAt',   n.created_at
           ) order by n.created_at desc)
      from public.nursery_notes n
     where n.child_id = p_child_id), '[]'::jsonb);
end $$;


-- ----------------------------------------------------------------------------
-- 9) الـ bundle بقى فيه الحضور والملاحظات (عشان صفحة الأهل تفتح بنداء واحد)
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
       where a.child_id is null or a.child_id = c.id), '[]'::jsonb),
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
               'createdAt',   n.created_at
             ) order by n.created_at desc)
        from public.nursery_notes n
       where n.child_id = c.id), '[]'::jsonb)
  );
end $$;


-- ----------------------------------------------------------------------------
-- 10) الصلاحيات
-- ----------------------------------------------------------------------------
revoke all on function public.nursery_can_touch_child(uuid)                 from public;
revoke all on function public.nursery_owns_child(uuid)                      from public;
revoke all on function public.nursery_mark_attendance(uuid, date, text)     from public;
revoke all on function public.nursery_child_attendance(uuid, date, date)    from public;
revoke all on function public.nursery_add_note(uuid, text, text, date)      from public;
revoke all on function public.nursery_child_notes(uuid)                     from public;

grant execute on function public.nursery_can_touch_child(uuid)              to authenticated;
grant execute on function public.nursery_owns_child(uuid)                   to authenticated;
grant execute on function public.nursery_mark_attendance(uuid, date, text)  to authenticated;
grant execute on function public.nursery_child_attendance(uuid, date, date) to authenticated;
grant execute on function public.nursery_add_note(uuid, text, text, date)   to authenticated;
grant execute on function public.nursery_child_notes(uuid)                  to authenticated;

-- تأكيد
select count(*) as attendance_rows from public.nursery_attendance;
select count(*) as note_rows from public.nursery_notes;
