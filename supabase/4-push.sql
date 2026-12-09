-- ============================================================================
--  حضانة طلائع الإيمان — المرحلة 3 (تكملة): إشعارات المتصفح
--
--  بيتلزق في SQL Editor بعد 3-roles-and-parents.sql.
--  آمن إنه يتشغل أكتر من مرة.
--
--  الجدول ده مش بيتقرا ولا بيتكتب من المتصفح خالص: كل حاجة عن طريق
--  الدوال اللي تحت، وكل واحدة بتفحص صاحبها.
-- ============================================================================

create table if not exists public.nursery_push_subs (
  endpoint   text primary key,
  user_id    uuid not null references auth.users(id) on delete cascade,
  p256dh     text not null,
  auth       text not null,
  ua         text default '',
  created_at timestamptz not null default now(),
  last_ok_at timestamptz
);

create index if not exists nursery_push_subs_user_idx on public.nursery_push_subs (user_id);

alter table public.nursery_push_subs enable row level security;
revoke all on public.nursery_push_subs from anon, authenticated;


-- ولي الأمر بيسجل اشتراك المتصفح بتاعه (جهاز واحد أو أكتر)
create or replace function public.nursery_push_subscribe(
  p_endpoint text,
  p_p256dh   text,
  p_auth     text,
  p_ua       text
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then
    raise exception 'لازم تسجل دخول الأول';
  end if;
  if coalesce(btrim(p_endpoint), '') = '' or coalesce(btrim(p_p256dh), '') = '' or coalesce(btrim(p_auth), '') = '' then
    raise exception 'بيانات الإشعارات ناقصة';
  end if;

  insert into public.nursery_push_subs (endpoint, user_id, p256dh, auth, ua)
  values (btrim(p_endpoint), auth.uid(), btrim(p_p256dh), btrim(p_auth), left(coalesce(p_ua, ''), 300))
  on conflict (endpoint) do update
    set user_id = auth.uid(),
        p256dh   = excluded.p256dh,
        auth     = excluded.auth,
        ua       = excluded.ua;

  return true;
end $$;

create or replace function public.nursery_push_unsubscribe(p_endpoint text)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then
    raise exception 'لازم تسجل دخول الأول';
  end if;
  delete from public.nursery_push_subs
   where endpoint = btrim(coalesce(p_endpoint, ''))
     and user_id = auth.uid();
  return true;
end $$;

-- اللي بيبعت (المديرة أو الأدمن) بياخد كل الاشتراكات
create or replace function public.nursery_push_targets()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.nursery_can_review() then
    raise exception 'الحاجة دي للإدارة بس';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'endpoint', s.endpoint,
             'p256dh',   s.p256dh,
             'auth',     s.auth
           ))
      from public.nursery_push_subs s), '[]'::jsonb);
end $$;

-- اشتراكات ميتة (المتصفح اتشال أو مسح الإذن) بتتشال
create or replace function public.nursery_push_drop(p_endpoints text[])
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  n integer;
begin
  if not public.nursery_can_review() then
    raise exception 'الحاجة دي للإدارة بس';
  end if;
  delete from public.nursery_push_subs where endpoint = any(coalesce(p_endpoints, '{}'));
  get diagnostics n = row_count;
  return n;
end $$;

-- كام جهاز مشترك؟ (بيظهر في اللوحة)
create or replace function public.nursery_push_count()
returns integer
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select case when public.nursery_can_review()
    then (select count(*)::integer from public.nursery_push_subs)
    else 0 end;
$$;


revoke all on function public.nursery_push_subscribe(text, text, text, text) from public;
revoke all on function public.nursery_push_unsubscribe(text)              from public;
revoke all on function public.nursery_push_targets()                      from public;
revoke all on function public.nursery_push_drop(text[])                   from public;
revoke all on function public.nursery_push_count()                        from public;

grant execute on function public.nursery_push_subscribe(text, text, text, text) to authenticated;
grant execute on function public.nursery_push_unsubscribe(text)              to authenticated;
grant execute on function public.nursery_push_targets()                      to authenticated;
grant execute on function public.nursery_push_drop(text[])                   to authenticated;
grant execute on function public.nursery_push_count()                        to authenticated;

-- تأكيد
select count(*) as devices from public.nursery_push_subs;
