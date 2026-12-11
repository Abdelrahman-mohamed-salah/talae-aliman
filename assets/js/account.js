/* =====================================================================
   حضانة طلائع الإيمان — حسابات الأهل وفريق الحضانة (المرحلة 3)
   ---------------------------------------------------------------------
   الملف ده بيكمّل db.js: بيدير تسجيل دخول الأهل بالإيميل والباسورد،
   وربط الحساب بملف الطفل، والأدوار (أدمن / مديرة / معلمة).

   مش محتاج أي مفتاح سري: كل النداءات بالمفتاح العام (publishable) مع
   توكن الحساب الداخل، والقواعد نفسها محمية في قاعدة البيانات (RLS).
   ===================================================================== */
window.Account = (function () {
  'use strict';

  var CFG = (typeof window !== 'undefined' && window.SUPABASE_CONFIG) || {};
  var URL_BASE = String(CFG.url || '').trim().replace(/\/+$/, '');
  var KEY = String(CFG.key || '').trim();
  /* db.js بيعرّف DB كـ const على مستوى السكربت، مش على window */
  var DBAPI = (typeof window !== 'undefined' && window.DB) || (typeof DB !== 'undefined' ? DB : null);
  var CLOUD = !!(DBAPI && DBAPI.isCloud);

  var AUTH_KEY = 'talae_aliman_parent_auth';
  var DEMO_ACCOUNTS = 'talae_aliman_demo_accounts';
  var DEMO_LINKS = 'talae_aliman_demo_links';
  var DEMO_STAFF = 'talae_aliman_demo_staff';

  var ROLE_LABEL = { admin: 'أدمن', director: 'مديرة الحضانة', teacher: 'معلمة' };

  /* ---------------------------- CAPTCHA (اختياري) ----------------------------
     بيتفعّل لما يتحط siteKey في config.js، وساعتها سوبا بيز كمان لازم تكون
     مفعّلة عليها حماية CAPTCHA. من غير مفتاح، كل حاجة بتشتغل عادي من غير أي
     تغيير في الشكل.
     ------------------------------------------------------------------------ */
  var CAPTCHA_CFG = CFG.captcha || {};
  var captchaWidgets = {};
  var captchaScript = null;

  function captchaOn() {
    return !!(CAPTCHA_CFG && String(CAPTCHA_CFG.siteKey || '').trim());
  }

  function loadCaptchaScript() {
    if (window.turnstile) return Promise.resolve();
    if (captchaScript) return captchaScript;
    captchaScript = new Promise(function (resolve, reject) {
      var sc = document.createElement('script');
      sc.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      sc.async = true; sc.defer = true;
      sc.onload = function () { resolve(); };
      sc.onerror = function () { reject(new Error('captcha')); };
      document.head.appendChild(sc);
    });
    return captchaScript;
  }

  /* بيرسم الويدجت جوه العنصر اللي بالمعرّف ده */
  async function captchaMount(elId) {
    if (!captchaOn()) return;
    var el = document.getElementById(elId);
    if (!el) return;
    el.hidden = false;
    try { await loadCaptchaScript(); } catch (e) { return; }
    if (captchaWidgets[elId] != null) return;
    try {
      captchaWidgets[elId] = window.turnstile.render(el, {
        sitekey: String(CAPTCHA_CFG.siteKey).trim(),
        theme: 'light',
        language: 'ar'
      });
    } catch (e) {}
  }

  function captchaToken(elId) {
    if (!captchaOn()) return '';
    try {
      if (!window.turnstile) return '';
      var t = '';
      if (captchaWidgets[elId] != null) t = window.turnstile.getResponse(captchaWidgets[elId]) || '';
      if (!t) t = window.turnstile.getResponse() || '';
      return t;
    } catch (e) { return ''; }
  }

  function captchaReset(elId) {
    if (!captchaOn()) return;
    try {
      if (window.turnstile && captchaWidgets[elId] != null) window.turnstile.reset(captchaWidgets[elId]);
    } catch (e) {}
  }

  function captchaNeeded(elId) {
    if (!captchaOn()) return '';
    var tok = captchaToken(elId);
    if (!tok) throw new Error('لازم تأكد إنك مش روبوت الأول.');
    return tok;
  }

  /* ---------------------------- أدوات صغيرة ---------------------------- */
  function text(v) { return String(v == null ? '' : v).trim(); }
  function digits(v) { return String(v == null ? '' : v).replace(/[^\d]/g, ''); }
  function normRef(v) { return String(v == null ? '' : v).trim().toUpperCase().replace(/\s+/g, ''); }
  function readJSON(key, fallback) {
    try { var raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : fallback; }
    catch (e) { return fallback; }
  }
  function writeJSON(key, val) {
    try { if (val == null) localStorage.removeItem(key); else localStorage.setItem(key, JSON.stringify(val)); } catch (e) {}
  }
  function hash(s) {
    var h = 5381, i;
    for (i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
    return 'h' + h.toString(36);
  }
  function msgOf(p) {
    if (!p) return '';
    return String(p.message || p.msg || p.error_description || p.error || p.hint || '');
  }
  function friendly(status, payload) {
    var m = msgOf(payload);
    if (/invalid login|invalid_grant|invalid credentials/i.test(m)) return 'الإيميل أو الباسورد مش صح.';
    if (/already registered|already exists|user already/i.test(m)) return 'الإيميل ده متسجل قبل كده.';
    if (/password.*(short|least|weak)/i.test(m) || (payload && payload.error_code === 'weak_password')) {
      return 'الباسورد قصير. لازم 6 حروف أو أرقام على الأقل.';
    }
    if (/Email not confirmed/i.test(m)) return 'لازم تأكد الإيميل الأول من الرسالة اللي وصلتك.';
    if (/Could not find the (table|function)|schema cache|does not exist|PGRST20\d/i.test(m) ||
        (payload && /^PGRST20\d$/.test(payload.code || ''))) {
      return 'قاعدة البيانات لسه مش مجهزة للمرحلة 3. لازم يتشغل ملف supabase/3-roles-and-parents.sql الأول.';
    }
    if (/JWT expired|invalid JWT/i.test(m)) return 'الجلسة انتهت. سجّل دخول تاني.';
    if (status === 401 || status === 403) {
      if (/row-level security|permission|policy/i.test(m)) return 'الحساب ده مش مسموح له بالعملية دي.';
      return 'مش مسموح بالعملية دي.';
    }
    if (status >= 500) return 'السيرفر واقع دلوقتي. جرّب تاني بعد شوية.';
    return m || ('حصلت مشكلة (' + status + ').');
  }

  /* كل طلب بحد أقصى 25 ثانية — عشان زرار الدخول ميفضلش على "بندخل…" للأبد */
  async function fetchT(url, opts) {
    var ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = ctl ? setTimeout(function () { ctl.abort(); }, 25000) : null;
    try {
      return await fetch(url, ctl ? Object.assign({}, opts, { signal: ctl.signal }) : opts);
    } catch (e) {
      if (e && e.name === 'AbortError') throw new Error('السيرفر مش بيرد. اتأكد من النت وجرّب تاني.');
      throw e;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async function request(path, opts) {
    var o = opts || {};
    var headers = Object.assign({ apikey: KEY }, o.headers || {});
    var body = o.body;
    if (o.json !== undefined) {
      body = JSON.stringify(o.json);
      headers['Content-Type'] = 'application/json';
    }
    headers.Authorization = 'Bearer ' + (o.token || KEY);
    var res;
    try {
      res = await fetchT(URL_BASE + path, { method: o.method || 'GET', headers: headers, body: body });
    } catch (e) {
      if (e && /مش بيرد/.test(e.message || '')) throw e;
      throw new Error('مش قادر أوصل للسيرفر. اتأكد من النت وجرّب تاني.');
    }
    var raw = await res.text();
    var data = null;
    try { data = raw ? JSON.parse(raw) : null; } catch (e) { data = raw; }
    if (!res.ok) throw new Error(friendly(res.status, data));
    return data;
  }

  /* --------------------- جلسة حساب الأهل --------------------- */
  function readAuth() { return readJSON(AUTH_KEY, null); }
  function writeAuth(s) { writeJSON(AUTH_KEY, s); }
  function current() {
    var s = readAuth();
    return s && s.access_token ? { email: s.email } : null;
  }
  function clear() { writeJSON(AUTH_KEY, null); }

  async function token() {
    var s = readAuth();
    if (!s || !s.access_token) return null;
    if (s.expires_at && Date.now() < s.expires_at - 60000) return s.access_token;
    if (!s.refresh_token) { clear(); return null; }
    var d = await request('/auth/v1/token?grant_type=refresh_token', {
      method: 'POST', json: { refresh_token: s.refresh_token }
    });
    var next = {
      access_token: d.access_token,
      refresh_token: d.refresh_token || s.refresh_token,
      expires_at: Date.now() + (Number(d.expires_in) || 3600) * 1000,
      email: (d.user && d.user.email) || s.email
    };
    writeAuth(next);
    return next.access_token;
  }

  /* توكن الفريق بيجي من جلسة اللوحة (db.js)، وتوكن الأهل من جلسة الحساب */
  async function staffToken() {
    if (DBAPI && DBAPI.adminAccessToken) {
      try {
        var t = await DBAPI.adminAccessToken();
        if (t) return t;
      } catch (e) {}
    }
    /* مفيش جلسة لوحة: بنستخدم توكن الحساب نفسه (الأدمن/المديرة/المعلمة بقوا بيدخلوا من نفس صفحة الدخول) */
    try { return await token(); } catch (e) { return null; }
  }

  async function apiCall(path, opts, kind) {
    var t = kind === 'staff' ? await staffToken() : await token();
    if (!t) throw new Error('لازم تسجل دخول الأول.');
    var o = Object.assign({}, opts || {});
    o.token = t;
    return request(path, o);
  }

  function sessionFrom(d, email) {
    return {
      access_token: d.access_token,
      refresh_token: d.refresh_token,
      expires_at: Date.now() + (Number(d.expires_in) || 3600) * 1000,
      email: (d.user && d.user.email) || text(email)
    };
  }

  /* --------------------- تسجيل / دخول --------------------- */
  /* بترجع: {ok:true} أو {needsConfirm:true} أو {alreadyExists:true} */
  async function signUp(email, password, captchaElId) {
    var e = text(email).toLowerCase();
    if (!e) throw new Error('اكتب الإيميل.');
    if (String(password || '').length < 6) throw new Error('الباسورد لازم 6 حروف أو أرقام على الأقل.');
    var captchaTok = captchaElId ? captchaNeeded(captchaElId) : '';

    if (!CLOUD) {
      var accounts = readJSON(DEMO_ACCOUNTS, {});
      if (accounts[e]) return { email: e, alreadyExists: true };
      accounts[e] = hash(String(password));
      writeJSON(DEMO_ACCOUNTS, accounts);
      writeAuth({ access_token: 'demo', email: e, demo: true });
      return { email: e, ok: true };
    }

    var res;
    try {
      res = await fetchT(URL_BASE + '/auth/v1/signup', {
        method: 'POST',
        headers: { apikey: KEY, Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify(captchaTok
          ? { email: e, password: String(password), gotrue_meta_security: { captcha_token: captchaTok } }
          : { email: e, password: String(password) })
      });
    } catch (err) {
      if (err && /مش بيرد/.test(err.message || '')) throw err;
      throw new Error('مش قادر أوصل للسيرفر. اتأكد من النت وجرّب تاني.');
    }
    var raw = await res.text();
    var d = null;
    try { d = raw ? JSON.parse(raw) : null; } catch (err) { d = null; }

    if (!res.ok) {
      if (/already registered|already exists|user already/i.test(msgOf(d))) return { email: e, alreadyExists: true };
      throw new Error(friendly(res.status, d));
    }
    /* الإيميل موجود بالفعل: سوبا بيز بترجع مستخدم من غير أي identities */
    if (d && d.user && Array.isArray(d.user.identities) && d.user.identities.length === 0) {
      return { email: e, alreadyExists: true };
    }
    if (!d || !d.access_token) return { email: e, needsConfirm: true };
    writeAuth(sessionFrom(d, e));
    return { email: e, ok: true };
  }

  async function signIn(email, password, captchaElId) {
    var e = text(email).toLowerCase();
    if (!e || !password) throw new Error('اكتب الإيميل والباسورد.');
    var captchaTok = captchaElId ? captchaNeeded(captchaElId) : '';

    if (!CLOUD) {
      var accounts = readJSON(DEMO_ACCOUNTS, {});
      if (!accounts[e] || accounts[e] !== hash(String(password))) {
        throw new Error('الإيميل أو الباسورد مش صح.');
      }
      writeAuth({ access_token: 'demo', email: e, demo: true });
      return { email: e };
    }

    var d = await request('/auth/v1/token?grant_type=password', {
      method: 'POST', json: captchaTok
        ? { email: e, password: String(password), gotrue_meta_security: { captcha_token: captchaTok } }
        : { email: e, password: String(password) }
    });
    writeAuth(sessionFrom(d, e));
    return { email: e };
  }

  function signOut() { clear(); }

  /* --------------------- ربط الطفل وقراءته --------------------- */
  /* تسجيل طفل جديد على الحساب الداخل (الحساب لازم يكون داخل) */
  async function registerChild(payload) {
    var p = payload || {};
    if (!CLOUD) return DBAPI.createChild(p);
    var body = {
      child_name: text(p.childName),
      birth_date: text(p.birthDate) || null,
      gender: text(p.gender),
      age_group: text(p.ageGroup),
      national_id: text(p.nationalId),
      allergies: text(p.allergies),
      bus_needed: p.busNeeded === true || p.busNeeded === 'yes',
      bus_area: text(p.busArea),
      service: text(p.service) || 'nursery',
      monthly_total: Number(p.monthlyTotal) || null,
      photo_thumb: p.photo || '',
      photo_path: p.photoPath || '',
      parent_name: text(p.parentName),
      phone: digits(p.phone),
      phone2: digits(p.phone2),
      address: text(p.address)
    };
    var out = await apiCall('/rest/v1/rpc/nursery_register_child', { method: 'POST', json: { p: body } });
    if (!out || !out.child) throw new Error('التسجيل ماتمش. جرّب تاني.');
    return normalise(out);
  }

  function normalise(b) {
    return {
      child: Object.assign({}, b.child, { photoPath: b.child.photoPath || '' }),
      payments: b.payments || [],
      messages: b.messages || [],
      attendance: b.attendance || [],
      notes: b.notes || []
    };
  }

  async function myChildren() {
    if (!CLOUD) {
      var all = await DBAPI.listChildren({});
      var out = [];
      for (var i = 0; i < (all || []).length; i++) {
        var b = await DBAPI.getChild(all[i].id);
        if (b) out.push(b);
      }
      return out;
    }
    var list = await apiCall('/rest/v1/rpc/nursery_my_children', { method: 'POST', json: {} });
    return (Array.isArray(list) ? list : []).filter(function (b) { return b && b.child; }).map(normalise);
  }

  async function submitPayment(childId, opts) {
    var o = opts || {};
    var receiptPath = o.receiptPath || '';
    if (o.blob) {
      var stamp = Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
      receiptPath = 'receipts/' + stamp + '.jpg';
      await DBAPI.uploadFile(receiptPath, o.blob);
    }
    if (!receiptPath) throw new Error('الإيصال مطلوب.');

    if (!CLOUD) {
      var demoBundle = await DBAPI.getChild(childId);
      var demoChild = demoBundle && demoBundle.child;
      if (!demoChild) throw new Error('الملف مش موجود.');
      return DBAPI.submitPayment({
        phone: demoChild.phone,
        ref: demoChild.ref,
        period: o.period, amount: o.amount, method: o.method, note: o.note,
        dataUrl: o.dataUrl
      });
    }

    var out = await apiCall('/rest/v1/rpc/nursery_submit_payment_linked', {
      method: 'POST',
      json: {
        p_child_id: childId,
        p_period: text(o.period) || new Date().toISOString().slice(0, 7),
        p_amount: Number(o.amount) || null,
        p_method: text(o.method) || 'wallet',
        p_receipt_path: receiptPath,
        p_note: text(o.note)
      }
    });
    if (!out || !out.child) throw new Error('الإيصال ماتسجلش. جرّب تاني.');
    return normalise(out);
  }

  async function markRead() {
    if (!CLOUD) return true;
    try { await apiCall('/rest/v1/rpc/nursery_mark_read_my', { method: 'POST', json: {} }); } catch (e) {}
    return true;
  }

  /* --------------------- استعادة الباسورد --------------------- */
  async function recover(email, captchaElId) {
    var captchaTok = captchaElId ? captchaNeeded(captchaElId) : '';
    var e = text(email).toLowerCase();
    if (!e) throw new Error('اكتب الإيميل.');
    if (!CLOUD) return true;
    await request('/auth/v1/recover', { method: 'POST', json: captchaTok ? { email: e, gotrue_meta_security: { captcha_token: captchaTok } } : { email: e } });
    return true;
  }

  /* المديرة أو الأدمن بيدوا ولي الأمر باسورد مؤقت من اللوحة */
  async function resetParentPassword(email, password) {
    var e = text(email).toLowerCase();
    if (!e) throw new Error('مفيش إيميل لولي الأمر على الملف ده.');
    if (String(password || '').length < 6) throw new Error('الباسورد لازم 6 حروف أو أرقام على الأقل.');
    if (!CLOUD) return true;
    await apiCall('/rest/v1/rpc/nursery_reset_parent_password', {
      method: 'POST', json: { p_email: e, p_password: String(password) }
    }, 'staff');
    return true;
  }

  /* --------------------- الأدوار والفريق --------------------- */
  async function myRole() {
    if (!CLOUD) return 'admin'; /* الوضع التجريبي بيفتح اللوحة كاملة للعرض */
    try {
      var r = await apiCall('/rest/v1/rpc/nursery_my_role', { method: 'POST', json: {} }, 'staff');
      return r || null;
    } catch (e) {
      return null;
    }
  }

  function demoStaff() {
    var list = readJSON(DEMO_STAFF, null);
    if (!list) {
      list = [{ email: 'demo@nursery', name: 'حساب تجريبي', role: 'admin', active: true }];
      writeJSON(DEMO_STAFF, list);
    }
    return list;
  }

  async function staffList() {
    if (!CLOUD) return demoStaff();
    var out = await apiCall('/rest/v1/rpc/nursery_staff_list', { method: 'POST', json: {} }, 'staff');
    return Array.isArray(out) ? out : [];
  }

  async function staffAdd(email, name, role) {
    if (!CLOUD) {
      var list = demoStaff();
      var e = text(email).toLowerCase();
      var hit = list.filter(function (s) { return s.email === e; })[0];
      if (hit) { hit.name = text(name); hit.role = role; hit.active = true; }
      else list.push({ email: e, name: text(name), role: role, active: true });
      writeJSON(DEMO_STAFF, list);
      return list;
    }
    var out = await apiCall('/rest/v1/rpc/nursery_staff_add', {
      method: 'POST', json: { p_email: text(email), p_name: text(name), p_role: role }
    }, 'staff');
    return Array.isArray(out) ? out : [];
  }

  async function staffSetRole(email, role) {
    if (!CLOUD) {
      var list = demoStaff();
      list.forEach(function (s) { if (s.email === text(email).toLowerCase()) s.role = role; });
      writeJSON(DEMO_STAFF, list);
      return list;
    }
    var out = await apiCall('/rest/v1/rpc/nursery_staff_set_role', {
      method: 'POST', json: { p_email: text(email), p_role: role }
    }, 'staff');
    return Array.isArray(out) ? out : [];
  }

  async function staffSetActive(email, active) {
    if (!CLOUD) {
      var list = demoStaff();
      list.forEach(function (s) { if (s.email === text(email).toLowerCase()) s.active = !!active; });
      writeJSON(DEMO_STAFF, list);
      return list;
    }
    var out = await apiCall('/rest/v1/rpc/nursery_staff_set_active', {
      method: 'POST', json: { p_email: text(email), p_active: !!active }
    }, 'staff');
    return Array.isArray(out) ? out : [];
  }

  /* إنشاء حساب دخول لبريد معيّن (باسورد مؤقت) — من غير ما نلمس جلسة الأدمن */
  async function createUser(email, password) {
    var e = text(email).toLowerCase();
    if (!CLOUD) return { needsConfirm: false, alreadyExists: false };
    var res;
    try {
      res = await fetch(URL_BASE + '/auth/v1/signup', {
        method: 'POST',
        headers: { apikey: KEY, Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: e, password: String(password) })
      });
    } catch (err) {
      throw new Error('مش قادر أوصل للسيرفر. اتأكد من النت وجرّب تاني.');
    }
    var raw = await res.text();
    var d = null;
    try { d = raw ? JSON.parse(raw) : null; } catch (err) { d = null; }

    if (!res.ok) {
      var m = msgOf(d);
      if (/already registered|already exists|user already/i.test(m)) {
        return { needsConfirm: false, alreadyExists: true };
      }
      throw new Error(friendly(res.status, d));
    }
    /* الإيميل موجود بالفعل: سوبا بيز بترجع مستخدم من غير أي identities */
    var identities = d && d.user && d.user.identities;
    var exists = Array.isArray(identities) && identities.length === 0;
    return { needsConfirm: !(d && d.access_token), alreadyExists: exists };
  }



  /* --------------------- المعلمات --------------------- */
  async function teachers() {
    if (!CLOUD) {
      var list = readJSON(DEMO_STAFF, []);
      var kids = (DBAPI && (await DBAPI.listChildren({}))) || [];
      return list.filter(function (t) { return t.role === 'teacher' || t.role === 'director'; })
        .map(function (t) {
          return {
            email: t.email, name: t.name || t.email, role: t.role, active: t.active !== false,
            children: kids.filter(function (c) { return (c.teacherEmail || '') === t.email; }).length
          };
        });
    }
    var out = await apiCall('/rest/v1/rpc/nursery_teachers', { method: 'POST', json: {} }, 'staff');
    return Array.isArray(out) ? out : [];
  }

  async function setChildTeacher(childId, teacherEmail) {
    if (!CLOUD) return true;
    return apiCall('/rest/v1/rpc/nursery_set_child_teacher', {
      method: 'POST', json: { p_child_id: text(childId), p_teacher_email: text(teacherEmail) }
    }, 'staff');
  }

  /* أطفال المعلمة اللي داخلة دلوقتي */
  async function myTeacherChildren() {
    if (!CLOUD) return [];
    var out = await apiCall('/rest/v1/rpc/nursery_my_teacher_children', { method: 'POST', json: {} }, 'staff');
    return Array.isArray(out) ? out : [];
  }


  /* --------------------- الحضور والملاحظات --------------------- */
  /* كلها بتشتغل بحساب الفريق: المعلمة المسؤولة، أو المديرة، أو الأدمن */
  async function markAttendance(childId, day, status) {
    if (!CLOUD) return { day: day, status: status };
    return apiCall('/rest/v1/rpc/nursery_mark_attendance', {
      method: 'POST',
      json: { p_child_id: text(childId), p_day: text(day) || null, p_status: text(status) }
    }, 'staff');
  }

  async function attendance(childId, from, to) {
    if (!CLOUD) return [];
    var out = await apiCall('/rest/v1/rpc/nursery_child_attendance', {
      method: 'POST',
      json: { p_child_id: text(childId), p_from: text(from) || null, p_to: text(to) || null }
    }, 'staff');
    return Array.isArray(out) ? out : [];
  }

  async function addNote(childId, body, photoData, day) {
    if (!CLOUD) return true;
    return apiCall('/rest/v1/rpc/nursery_add_note', {
      method: 'POST',
      json: { p_child_id: text(childId), p_body: text(body), p_photo_data: photoData || '', p_day: text(day) || null }
    }, 'staff');
  }

  async function notes(childId) {
    if (!CLOUD) return [];
    var out = await apiCall('/rest/v1/rpc/nursery_child_notes', {
      method: 'POST', json: { p_child_id: text(childId) }
    }, 'staff');
    return Array.isArray(out) ? out : [];
  }

  /* موافقة الإدارة على ملاحظة المعلمة أو رفضها */
  async function reviewNote(noteId, status) {
    if (!CLOUD) return true;
    return apiCall('/rest/v1/rpc/nursery_review_note', {
      method: 'POST',
      json: { p_note_id: text(noteId), p_status: text(status) }
    }, 'staff');
  }

  /* --------------------- إشعارات المتصفح --------------------- */
  /* الاشتراك بيتخزن على السيرفر مربوط بالحساب اللي سجّل الدخول */
  async function pushSubscribe(endpoint, p256dh, auth, ua) {
    if (!CLOUD) return true;
    return apiCall('/rest/v1/rpc/nursery_push_subscribe', {
      method: 'POST',
      json: {
        p_endpoint: text(endpoint),
        p_p256dh: text(p256dh),
        p_auth: text(auth),
        p_ua: text(ua).slice(0, 300)
      }
    });
  }

  async function pushUnsubscribe(endpoint) {
    if (!CLOUD) return true;
    return apiCall('/rest/v1/rpc/nursery_push_unsubscribe', {
      method: 'POST', json: { p_endpoint: text(endpoint) }
    });
  }

  /* عدد الأجهزة المشتركة — للمديرة والأدمن بس (والدالة نفسها بتتحقق) */
  async function pushCount() {
    if (!CLOUD) return 0;
    try {
      var n = await apiCall('/rest/v1/rpc/nursery_push_count', { method: 'POST', json: {} }, 'staff');
      return Number(n) || 0;
    } catch (e) { return 0; }
  }

  /* إرسال إشعار لكل الأهل — بيتم من السيرفر، مش محتاج حد فاتح الموقع */
  async function broadcast(title, body) {
    if (!CLOUD) return { sent: 0, failed: 0, dropped: 0, total: 0, demo: true };
    var t = await staffToken();
    if (!t) throw new Error('لازم تسجل دخول الأول.');
    var res;
    try {
      res = await fetch(URL_BASE + '/functions/v1/send-push', {
        method: 'POST',
        headers: { apikey: KEY, Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: text(title), body: text(body) })
      });
    } catch (e) {
      throw new Error('مش قادر أوصل للسيرفر. اتأكد من النت وجرّب تاني.');
    }
    var raw = await res.text();
    var d = null;
    try { d = raw ? JSON.parse(raw) : null; } catch (e) { d = null; }
    if (!res.ok) {
      if (res.status === 404) throw new Error('دالة الإشعارات لسه مش منشورة على السيرفر.');
      if (res.status === 403) throw new Error('الحساب ده مش مسموح له يبعت إشعارات.');
      throw new Error(friendly(res.status, d));
    }
    return d || { sent: 0, failed: 0, dropped: 0, total: 0 };
  }

  return {
    isCloud: CLOUD,
    roleLabel: function (r) { return ROLE_LABEL[r] || ''; },
    signUp: signUp,
    captchaOn: captchaOn,
    captchaMount: captchaMount,
    captchaToken: captchaToken,
    captchaReset: captchaReset,
    signIn: signIn,
    signOut: signOut,
    current: current,
    registerChild: registerChild,
    myChildren: myChildren,
    recover: recover,
    resetParentPassword: resetParentPassword,
    submitPayment: submitPayment,
    markRead: markRead,
    myRole: myRole,
    staffList: staffList,
    staffAdd: staffAdd,
    staffSetRole: staffSetRole,
    staffSetActive: staffSetActive,
    createUser: createUser,
    pushSubscribe: pushSubscribe,
    pushUnsubscribe: pushUnsubscribe,
    markAttendance: markAttendance,
    attendance: attendance,
    addNote: addNote,
    reviewNote: reviewNote,
    notes: notes,
    teachers: teachers,
    setChildTeacher: setChildTeacher,
    myTeacherChildren: myTeacherChildren,
    pushCount: pushCount,
    broadcast: broadcast
  };
})();
