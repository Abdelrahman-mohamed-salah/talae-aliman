-- ============================================================================
--  حضانة طلائع الإيمان — ملف 7: مدة صلاحية رسائل الإدارة
-- ----------------------------------------------------------------------------
--  اللي بيعمله الملف ده:
--    1) بيضيف عمود expires_at لجدول الرسائل (nursery_announcements).
--       فاضي = الرسالة من غير مدة، وبتفضل ظاهرة لحد ما تتمسح.
--    2) بيحدّث دالة nursery_bundle (اللي بتفتح حساب ولي الأمر) عشان
--       متجيبش الرسائل اللي مدتها خلصت.
--
--  يعني لما المديرة تبعت رسالة وتحدد لها مدة (يوم، أسبوع، شهر، أو تاريخ
--  معيّن)، الرسالة بتختفي لوحدها من حساب الأهل بعد المدة دي.
--
--  بيتلزق في SQL Editor ويشتغل مرة واحدة. آمن لو اتشغل أكتر من مرة.
--  لازم يكون ملف 6 اتشغل قبله (عشان الدالة تكون موجودة).
-- ============================================================================

-- 1) العمود الجديد
alter table public.nursery_announcements
  add column if not exists expires_at timestamptz;

comment on column public.nursery_announcements.expires_at is
  'آخر ميعاد تظهر فيه الرسالة لولي الأمر. فاضي = من غير مدة.';

create index if not exists nursery_announcements_expires_idx
  on public.nursery_announcements (expires_at);

-- 2) نفس دالة ملف 6 بالحرف، بس بترجّع الرسائل السارية بس
--    (ومعاها تاريخ الانتهاء عشان ولي الأمر يشوف «آخرها …»)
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
               'createdAt',   n.created_at
             ) order by n.created_at desc)
        from public.nursery_notes n
       where n.child_id = c.id), '[]'::jsonb)
  );
end $$;

-- تأكيد إن الدالة اتحدثت (لازم ترجع سطر واحد اسمه nursery_bundle)
select proname, prosecdef
from pg_proc
where proname = 'nursery_bundle';

-- تأكيد إن العمود اتضاف
select column_name, data_type
from information_schema.columns
where table_schema = 'public'
  and table_name = 'nursery_announcements'
order by ordinal_position;
