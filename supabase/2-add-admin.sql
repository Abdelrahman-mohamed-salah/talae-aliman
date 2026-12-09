-- ============================================================================
--  حضانة طلائع الإيمان — إضافة حساب المعلمة (الأدمن)
--
--  اعمل الحساب الأول من: Authentication → Users → Add user
--    الإيميل: mssm1922008@gmail.com
--    الباسورد: اللي تختاره انت (مش بيتحفظ في أي ملف هنا)
--    وعلّم على "Auto Confirm User"
--
--  بعدها الصق الملف ده كله في SQL Editor → Run.
--  لازم يظهر في الآخر صف واحد فيه الإيميل. لو مفيش صف، يبقى الحساب
--  مش موجود بنفس الإيميل بالظبط، أو إن "Auto Confirm" مش متعلم.
-- ============================================================================

insert into public.nursery_admins (user_id)
select id from auth.users
 where lower(email) = lower('mssm1922008@gmail.com')
on conflict (user_id) do nothing;

-- اتأكد إنه اتضاف (لازم يظهر صف واحد):
select a.user_id, u.email, a.added_at
  from public.nursery_admins a
  join auth.users u on u.id = a.user_id;

-- لو عايز تضيف حساب تاني بعدين (مستخدم تاني يشوف اللوحة)، كرر نفس السطر
-- بإيميله بعد ما تعمله من Authentication → Users:
--   insert into public.nursery_admins (user_id)
--   select id from auth.users where lower(email) = lower('second@example.com')
--   on conflict (user_id) do nothing;
