-- ============================================================================
--  حضانة طلائع الإيمان — ملف 10: تقوية الأمان
-- ----------------------------------------------------------------------------
--  اللي بيعمله:
--   1) تسجيل الطفل: المصروف الشهري بيتحسب على السيرفر من إعدادات الحضانة
--      (الرسمة + أجر الباص)، وأي رقم جاي من المتصفح بيتجاهل.
--   2) رفع الإيصال من حساب الأهل: المبلغ بيتاخد من ملف الطفل على السيرفر،
--      مش من المتصفح.
--   3) صلاحية «أدمن» مبتتديش غير من أدمن حقيقي (المديرة مبتقدرش تعمل أدمن).
--   4) الزوار (anon) مالهمش صلاحية ينادوا أي دالة من دوال الحضانة.
--      ودوال النظام القديمة (رقم الموبايل + رقم المتابعة) اتقفلت خالص.
--
--  بيتلزق في SQL Editor ويشتغل مرة واحدة. آمن لو اتشغل أكتر من مرة.
--  مفيش أي صف موجود بيتغير أو بيتمسح.
-- ============================================================================


-- ----------------------------------------------------------------------------
-- 1) تسجيل طفل جديد — الإجمالي الشهري بيتحسب هنا
-- ----------------------------------------------------------------------------
create or replace function public.nursery_register_child(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  r           public.nursery_children;
  v_email     text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_phone     text := regexp_replace(coalesce(p->>'phone', ''), '[^0-9]', '', 'g');
  v_service   text := coalesce(nullif(btrim(p->>'service'), ''), 'nursery');
  v_area      text := btrim(coalesce(p->>'bus_area', ''));
  v_bus_needed boolean := coalesce((p->>'bus_needed')::boolean, false);
  v_fee       integer := 0;
  v_bus       integer := 0;
  v_total     integer := 0;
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

  -- الرسمة الشهرية من إعدادات الحضانة (مش من المتصفح)
  select coalesce(s.fee, 0) into v_fee from public.nursery_settings s where s.id;
  v_fee := coalesce(v_fee, 0);

  -- أجر الباص: الأول من خطوط الإعدادات، ولو مش موجودة القايمة القديمة
  if v_bus_needed then
    select coalesce((e->>'price')::integer, 0) into v_bus
      from public.nursery_settings s
      cross join lateral jsonb_array_elements(coalesce(s.bus_areas, '[]'::jsonb)) e
     where s.id and btrim(coalesce(e->>'name', '')) = v_area
     limit 1;
    v_bus := coalesce(v_bus, 0);
    if v_bus = 0 then
      v_bus := case v_area
                 when 'البيضا البلد' then 300
                 when 'انطونيادس'    then 350
                 when 'الكيماويات'   then 350
                 when 'دبورة'        then 300
                 when 'القصر'        then 350
                 when 'من بعد القصر' then 400
                 else 0
               end;
    end if;
  end if;

  v_total := case when v_service = 'bus' then v_bus else v_fee + v_bus end;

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
    v_bus_needed,
    coalesce(v_area, ''),
    v_service,
    v_total,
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
-- 2) رفع الإيصال من حساب الأهل — المبلغ من السيرفر
-- ----------------------------------------------------------------------------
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
declare
  v_total integer;
begin
  if auth.uid() is null then
    raise exception 'لازم تسجل دخول الأول';
  end if;

  select coalesce(c.monthly_total,
                  (select s.fee from public.nursery_settings s where s.id),
                  0)
    into v_total
    from public.nursery_children c
   where c.id = p_child_id
     and c.parent_user_id = auth.uid();

  if v_total is null then
    raise exception 'الملف ده مش على حسابك';
  end if;
  if coalesce(btrim(p_receipt_path), '') = '' then
    raise exception 'الإيصال مطلوب';
  end if;

  insert into public.nursery_payments (child_id, period, amount, method, receipt_path, note)
  values (
    p_child_id,
    coalesce(nullif(btrim(p_period), ''), to_char(now(), 'YYYY-MM')),
    v_total,                                   -- المبلغ من ملف الطفل، مش من المتصفح
    coalesce(nullif(btrim(p_method), ''), 'wallet'),
    btrim(p_receipt_path),
    coalesce(p_note, '')
  );

  return public.nursery_bundle(p_child_id);
end $$;


-- ----------------------------------------------------------------------------
-- 3) صلاحية «أدمن» مبتتديش غير من أدمن
-- ----------------------------------------------------------------------------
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
  if v_role = 'admin' and public.nursery_role() is distinct from 'admin' then
    raise exception 'الأدمن الحقيقي بس هو اللي يقدر يعمل أدمن';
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
  if v_role = 'admin' and public.nursery_role() is distinct from 'admin' then
    raise exception 'الأدمن الحقيقي بس هو اللي يقدر يعمل أدمن';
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


-- ----------------------------------------------------------------------------
-- 4) الزوار (anon) مالهمش صلاحية ينادوا دوال الحضانة
--    الدوال المساعدة اللي سياسات الحماية بتستخدمها بتفضل شغالة عادي.
-- ----------------------------------------------------------------------------
do $$
declare
  f record;
  n text;
begin
  for n in select unnest(array[
      'nursery_register_child', 'nursery_my_children', 'nursery_submit_payment_linked',
      'nursery_mark_read_my', 'nursery_reset_parent_password', 'nursery_my_role',
      'nursery_staff_list', 'nursery_staff_add', 'nursery_staff_set_role',
      'nursery_staff_set_active', 'nursery_teachers', 'nursery_set_child_teacher',
      'nursery_my_teacher_children', 'nursery_mark_attendance', 'nursery_child_attendance',
      'nursery_add_note', 'nursery_child_notes', 'nursery_review_note',
      'nursery_push_subscribe', 'nursery_push_unsubscribe', 'nursery_push_count',
      'nursery_push_targets', 'nursery_push_drop',
      'nursery_bundle', 'nursery_new_code', 'nursery_sync_payment',
      'nursery_child_lookup', 'nursery_submit_payment', 'nursery_mark_read'
    ])
  loop
    for f in select p.oid::regprocedure as sig
               from pg_proc p
               join pg_namespace ns on ns.oid = p.pronamespace
              where ns.nspname = 'public' and p.proname = n
    loop
      execute format('revoke all on function %s from anon', f.sig);
    end loop;
  end loop;
end $$;

-- دوال النظام القديم (رقم الموبايل + رقم المتابعة) مش مستخدمة في الموقع خالص
-- بنقفلها على الداخل كمان، مش بس على الزوار
do $$
declare
  f record;
  n text;
begin
  for n in select unnest(array[
      'nursery_child_lookup', 'nursery_submit_payment', 'nursery_mark_read'
    ])
  loop
    for f in select p.oid::regprocedure as sig
               from pg_proc p
               join pg_namespace ns on ns.oid = p.pronamespace
              where ns.nspname = 'public' and p.proname = n
    loop
      execute format('revoke all on function %s from anon, authenticated', f.sig);
    end loop;
  end loop;
end $$;
