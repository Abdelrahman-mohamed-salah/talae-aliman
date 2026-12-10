/* =====================================================================
   حضانة طلائع الإيمان — طبقة البيانات (المرحلة التانية)
   ---------------------------------------------------------------------
   كل الصفحات بتتكلم مع البيانات من هنا بس.
   فيه وضعين شغل:

   1) cloud — البيانات على سوبا بيز (حقيقية ومشتركة بين كل الأجهزة).
      الإعدادات في assets/js/config.js، والجداول في supabase/*.sql.
   2) demo  — البيانات على الجهاز (localStorage) ببيانات تجريبية،
      بيشتغل من غير نت ومن غير مفاتيح. بيتفعّل لوحده لما الإعدادات فاضية،
      أو بضغطة: ?demo=1 في آخر اللينك، أو mode:'demo' في config.js.

   كل الدوال async وبترجع Promises، فالصفحات مش بتعرف الفرق.
   ===================================================================== */

/* ---------------------------------------------------------------------
   1) بيانات الحضانة — دي القيم الافتراضية بس.
   بعد الربط بسوبا بيز، اللي بيتعدل من لوحة الإدارة هو اللي بيظهر،
   والقيم دي بتستخدم لو الإعدادات لسه مش متسجلة (أو في الوضع التجريبي).
   --------------------------------------------------------------------- */
const NURSERY = {
  name: 'حضانة طلائع الإيمان',
  director: 'أبلة نورا جلال',
  address: 'البحيرة، كفر الدوار، مساكن الحرير',
  phone: '01280445312',
  phone2: '01113028718',
  whatsapp: '01280445312',
  wallets: [
    { label: 'محفظة موبايل', number: '01287666213', holder: 'عبد الرحمن محمد' }
  ],
  hoursDays: 'من الأحد إلى الخميس — الجمعة والسبت إجازة',
  hours: 'من الثامنة صباحًا حتى الثانية عصرًا',
  fee: 300,
  about: [
    'حضانة طلائع الإيمان في كفر الدوار، مساكن الحرير. بنستقبل الأطفال من سنة ونص لست سنين، من الأحد للخميس، من ٨ الصبح لـ٢ الضهر.',
    'بنحفّظ الأطفال القرآن في الصغر، مع الأنشطة واللعب، وبالحب والتشجيع مش بالضغط. الحفظ بدري بيزرع حب كلام الله في قلب الطفل، وبيقوّي الذاكرة والتركيز، وبيحسّن نطقه ولغته العربية.',
    'وفوق القرآن فيه أنشطة يومية ووقت للعب، لأن الطفل بيتعلم وهو مبسوط.',
    'والأطفال في رعاية أبلة نورا جلال، مديرة الحضانة.'
  ],
  aboutShort: 'حضانة طلائع الإيمان في كفر الدوار. بنحفّظ الأطفال القرآن مع الأنشطة واللعب، وبالحب مش بالضغط، من سنة ونص لست سنين.'
};

const BUS_ROUTES = [
  { name: 'البيضا البلد', price: 300 },
  { name: 'انطونيادس', price: 350 },
  { name: 'الكيماويات', price: 350 },
  { name: 'دبورة', price: 300 },
  { name: 'القصر', price: 350 },
  { name: 'من بعد القصر', price: 400 }
];

const TEACHING = [
  { subject: 'العربي', method: 'طريقة النورانية', line: 'تعليم القراءة والكتابة بالقاعدة النورانية، خطوة خطوة.', icon: 'book' },
  { subject: 'الإنجليزي', method: 'طريقة فونكس', line: 'الطفل بيتعلم أصوات الحروف ويركّب منها كلمات.', icon: 'globe' },
  { subject: 'حساب', method: '', line: 'تنمية الحساب الذهني والتركيز عند الطفل.', icon: 'calc' },
  { subject: 'يوسي ماث', method: '', line: '', icon: 'calc' }
];

const DEFAULT_AGE_GROUPS = [
  { id: 'hadana',   label: 'حضانة',   fromMonths: 18, toMonths: 36 },
  { id: 'tamheedi', label: 'تمهيدي', fromMonths: 36, toMonths: 48 },
  { id: 'kg1',      label: 'KG1',    fromMonths: 48, toMonths: 60 },
  { id: 'kg2',      label: 'KG2',    fromMonths: 60, toMonths: 72 }
];

const DB = (function () {
  'use strict';

  /* ===================================================================
     الإعدادات والوضع
     =================================================================== */
  const CFG = (typeof window !== 'undefined' && window.SUPABASE_CONFIG) || {};
  const URL_BASE = String(CFG.url || '').trim().replace(/\/+$/, '');
  const KEY = String(CFG.key || '').trim();
  const MODE_CFG = String(CFG.mode || 'auto').toLowerCase();
  const BUCKET = 'nursery-files';

  const STORAGE_KEY = 'talae_aliman_v2';
  const PARENT_KEY = 'talae_aliman_parent';
  const ADMIN_KEY = 'talae_aliman_admin';
  /* جلسة الحساب الموحدة (صفحة الدخول بتحفظ فيها) — بنقرا منها لو مفيش جلسة لوحة */
  const ACCOUNT_KEY = 'talae_aliman_parent_auth';

  const STATUSES = ['new', 'accepted', 'rejected'];
  const PAYMENTS = ['unpaid', 'pending', 'paid'];
  const REVIEW = ['pending', 'confirmed', 'rejected'];

  function pickMode() {
    let q = '';
    try { q = new URLSearchParams(location.search).get('demo') || ''; } catch (e) { q = ''; }
    if (q === '1' || q.toLowerCase() === 'true') return 'demo';
    if (MODE_CFG === 'demo') return 'demo';
    if (MODE_CFG === 'cloud') return 'cloud';
    return (URL_BASE && KEY) ? 'cloud' : 'demo';
  }
  const MODE = pickMode();
  const CLOUD = MODE === 'cloud';

  /* ===================================================================
     أدوات مشتركة
     =================================================================== */
  function text(v) { return String(v == null ? '' : v).trim(); }
  function cleanPhone(v) { return String(v == null ? '' : v).replace(/[^\d+]/g, ''); }
  function digits(v) { return String(v == null ? '' : v).replace(/[^\d]/g, ''); }
  function normalizeRef(v) { return String(v == null ? '' : v).trim().toUpperCase().replace(/\s+/g, ''); }
  function nowISO() { return new Date().toISOString(); }
  function uid(prefix) { return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

  function randomRef() {
    const alpha = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
    let c = '';
    for (let i = 0; i < 6; i += 1) c += alpha.charAt(Math.floor(Math.random() * alpha.length));
    return 'TL-' + String(new Date().getFullYear()).slice(-2) + '-' + c;
  }

  function byNewest(a, b) {
    return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
  }

  function settingsOf(raw) {
    const s = raw || {};
    return {
      name: s.name || NURSERY.name,
      director: s.director != null && s.director !== '' ? s.director : NURSERY.director,
      address: s.address != null ? s.address : NURSERY.address,
      phone: s.phone != null ? s.phone : NURSERY.phone,
      phone2: s.phone2 != null ? s.phone2 : NURSERY.phone2,
      whatsapp: s.whatsapp != null ? s.whatsapp : NURSERY.whatsapp,
      hoursDays: s.hoursDays != null ? s.hoursDays : NURSERY.hoursDays,
      hours: s.hours != null ? s.hours : NURSERY.hours,
      fee: s.fee != null ? Number(s.fee) : NURSERY.fee,
      wallets: Array.isArray(s.wallets) ? s.wallets : NURSERY.wallets.map(w => Object.assign({}, w)),
      busAreas: Array.isArray(s.busAreas) ? s.busAreas : [],
      about: Array.isArray(s.about) && s.about.length ? s.about : NURSERY.about.slice(),
      aboutShort: s.aboutShort != null && s.aboutShort !== '' ? s.aboutShort : NURSERY.aboutShort,
      ageGroups: Array.isArray(s.ageGroups) && s.ageGroups.length ? s.ageGroups : DEFAULT_AGE_GROUPS
    };
  }

  function childStatus(list) {
    if (!list || !list.length) return 'unpaid';
    const month = new Date().toISOString().slice(0, 7);
    if (list.some(p => p.status === 'pending')) return 'pending';
    if (list.some(p => p.status === 'confirmed' && p.period === month)) return 'paid';
    return 'unpaid';
  }

  function filterChildren(rows, filter) {
    const f = filter || {};
    const q = text(f.q).toLowerCase();
    let out = rows.slice().sort(byNewest);
    if (f.ageGroup) out = out.filter(c => c.ageGroup === f.ageGroup);
    if (f.status) out = out.filter(c => c.status === f.status);
    if (f.payment) out = out.filter(c => c.payment === f.payment);
    if (q) {
      out = out.filter(c => {
        const hay = [c.childName, c.parentName, c.phone, c.phone2, c.ref, c.busArea, c.address]
          .join(' ').toLowerCase();
        return hay.indexOf(q) !== -1;
      });
    }
    return out;
  }

  function statsOf(children) {
    return {
      total: children.length,
      new: children.filter(c => c.status === 'new').length,
      accepted: children.filter(c => c.status === 'accepted').length,
      rejected: children.filter(c => c.status === 'rejected').length,
      pendingPayment: children.filter(c => c.payment === 'pending').length,
      paid: children.filter(c => c.payment === 'paid').length
    };
  }

  /* ===================================================================
     الوضع التجريبي — التخزين على الجهاز
     =================================================================== */
  /* مدة صلاحية الرسالة: تاريخ جاهز أو عدد أيام من دلوقتي. فاضي = من غير مدة */
  function expiresOf(p) {
    if (!p) return null;
    if (p.expiresAt === null) return null;
    if (p.expiresAt) {
      const d = new Date(p.expiresAt);
      return isNaN(d.getTime()) ? null : d.toISOString();
    }
    if (p.expiresInDays != null && p.expiresInDays !== '') {
      const n = Number(p.expiresInDays);
      if (!isFinite(n) || n <= 0) return null;
      return new Date(Date.now() + n * 86400000).toISOString();
    }
    return null;
  }

  const Local = (function () {
    function blank() {
      return { version: 2, children: [], payments: [], announcements: [], settings: {}, createdAt: nowISO() };
    }

    function load() {
      let raw = null;
      try { raw = localStorage.getItem(STORAGE_KEY); } catch (e) { raw = null; }
      if (!raw) return blank();
      try {
        const s = JSON.parse(raw);
        if (!s || typeof s !== 'object') return blank();
        s.children = Array.isArray(s.children) ? s.children : [];
        s.payments = Array.isArray(s.payments) ? s.payments : [];
        s.announcements = Array.isArray(s.announcements) ? s.announcements : [];
        s.settings = s.settings && typeof s.settings === 'object' ? s.settings : {};
        return s;
      } catch (e) {
        return blank();
      }
    }

    function persist(state) {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      } catch (e) {
        throw new Error('مساحة التخزين على المتصفح امتلأت. امسح بعض الصور أو استخدم «مسح البيانات» من الإعدادات.');
      }
    }

    function paymentsOf(state, childId) {
      return state.payments.filter(p => p.childId === childId)
        .sort((a, b) => String(b.uploadedAt).localeCompare(String(a.uploadedAt)));
    }

    function messagesOf(state, child) {
      const now = Date.now();
      const rows = state.announcements
        .filter(a => (!a.childId || a.childId === child.id) &&
                     (!a.expiresAt || new Date(a.expiresAt).getTime() > now))
        .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
      return rows.map(a => Object.assign({}, a, {
        read: !!(child.lastReadAt && String(a.createdAt) <= String(child.lastReadAt))
      }));
    }

    function bundle(state, child) {
      return {
        child: Object.assign({}, child),
        payments: paymentsOf(state, child.id),
        messages: messagesOf(state, child)
      };
    }

    function find(state, phone, ref) {
      const p = digits(phone);
      const r = normalizeRef(ref);
      if (!p || !r) return null;
      return state.children.find(c => (c.phone === p || c.phone2 === p) && normalizeRef(c.ref) === r) || null;
    }

    async function getSettings() { return settingsOf(load().settings); }

    async function saveSettings(patch) {
      const state = load();
      state.settings = Object.assign({}, state.settings, patch || {});
      persist(state);
      return settingsOf(state.settings);
    }

    async function createChild(data) {
      const d = data || {};
      const child = {
        id: uid('c_'),
        ref: randomRef(),
        childName: text(d.childName),
        birthDate: text(d.birthDate),
        gender: text(d.gender),
        ageGroup: text(d.ageGroup),
        nationalId: text(d.nationalId),
        allergies: text(d.allergies),
        busNeeded: d.busNeeded === true || d.busNeeded === 'yes',
        busArea: text(d.busArea),
        service: text(d.service) || 'nursery',
        monthlyTotal: Number(d.monthlyTotal) || null,
        photo: d.photo || '',
        photoPath: '',
        parentName: text(d.parentName),
        phone: cleanPhone(d.phone),
        phone2: cleanPhone(d.phone2),
        address: text(d.address),
        status: 'new',
        payment: 'unpaid',
        lastReadAt: null,
        createdAt: nowISO(),
        updatedAt: nowISO()
      };
      if (!child.childName || !child.parentName || !child.phone) {
        throw new Error('بيانات ناقصة: اسم الطفل واسم ولي الأمر ورقم الهاتف مطلوبة.');
      }
      const state = load();
      state.children.unshift(child);
      persist(state);
      return child;
    }

    async function listChildren(filter) {
      return filterChildren(load().children, filter);
    }

    async function getChild(id) {
      const state = load();
      const child = state.children.find(c => c.id === id);
      return child ? bundle(state, child) : null;
    }

    async function findChildByPhoneAndRef(phone, ref) {
      const state = load();
      const child = find(state, phone, ref);
      return child ? bundle(state, child) : null;
    }

    async function setStatus(id, status) {
      if (STATUSES.indexOf(status) === -1) throw new Error('حالة غير معروفة: ' + status);
      const state = load();
      const child = state.children.find(c => c.id === id);
      if (!child) throw new Error('الطفل غير موجود.');
      child.status = status;
      child.updatedAt = nowISO();
      persist(state);
      return child;
    }

    async function setPayment(id, payment) {
      if (PAYMENTS.indexOf(payment) === -1) throw new Error('حالة دفع غير معروفة: ' + payment);
      const state = load();
      const child = state.children.find(c => c.id === id);
      if (!child) throw new Error('الطفل غير موجود.');
      child.payment = payment;
      child.updatedAt = nowISO();
      persist(state);
      return child;
    }

    async function submitPayment(opts) {
      const o = opts || {};
      const state = load();
      const child = find(state, o.phone, o.ref);
      if (!child) throw new Error('البيانات مش مطابقة.');
      const pay = {
        id: uid('p_'),
        childId: child.id,
        period: text(o.period) || new Date().toISOString().slice(0, 7),
        amount: Number(o.amount) || null,
        method: text(o.method) || 'wallet',
        receiptPath: '',
        localReceipt: o.dataUrl || '',
        note: text(o.note),
        status: 'pending',
        reviewNote: '',
        uploadedAt: nowISO(),
        reviewedAt: null
      };
      state.payments.unshift(pay);
      child.payment = childStatus(paymentsOf(state, child.id));
      child.updatedAt = nowISO();
      persist(state);
      return bundle(state, child);
    }

    async function reviewPayment(id, status, note) {
      if (REVIEW.indexOf(status) === -1) throw new Error('حالة غير معروفة: ' + status);
      const state = load();
      const pay = state.payments.find(p => p.id === id);
      if (!pay) throw new Error('الإيصال مش موجود.');
      pay.status = status;
      pay.reviewNote = text(note);
      pay.reviewedAt = nowISO();
      const child = state.children.find(c => c.id === pay.childId);
      if (child) {
        child.payment = childStatus(paymentsOf(state, child.id));
        child.updatedAt = nowISO();
      }
      persist(state);
      return pay;
    }

    async function deleteChild(id) {
      const state = load();
      state.children = state.children.filter(c => c.id !== id);
      state.payments = state.payments.filter(p => p.childId !== id);
      state.announcements = state.announcements.filter(a => a.childId !== id);
      persist(state);
      return true;
    }

    async function addMessage(payload) {
      const p = payload || {};
      const body = text(p.body);
      if (!body) throw new Error('الرسالة فاضية.');
      const state = load();
      const ids = Array.isArray(p.childIds) && p.childIds.length ? p.childIds : null;
      if (ids && !ids.length) throw new Error('لا يوجد أطفال مسجلين لإرسال رسالة لهم.');
      if (!ids && !state.children.length) throw new Error('لا يوجد أطفال مسجلين لإرسال رسالة لهم.');
      const expiresAt = expiresOf(p);
      const created = [];
      if (ids) {
        ids.forEach(id => {
          created.push({
            id: uid('a_'), title: text(p.title) || 'رسالة من الحضانة', body: body,
            childId: id, createdAt: nowISO(), expiresAt: expiresAt
          });
        });
      } else {
        created.push({
          id: uid('a_'), title: text(p.title) || 'رسالة من الحضانة', body: body,
          childId: null, createdAt: nowISO(), expiresAt: expiresAt
        });
      }
      state.announcements = created.concat(state.announcements);
      persist(state);
      return { count: ids ? ids.length : state.children.length };
    }

    async function listPayments() {
      const state = load();
      return (state.payments || []).slice();
    }

    async function listAttendance() {
      const state = load();
      return (state.attendance || []).slice();
    }

    async function listMessages() {
      const state = load();
      return (state.announcements || []).slice().sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    }

    async function deleteMessage(id) {
      const state = load();
      state.announcements = (state.announcements || []).filter(a => a.id !== id);
      persist(state);
      return true;
    }

    async function markMessagesRead(phone, ref) {
      const state = load();
      const child = find(state, phone, ref);
      if (!child) return false;
      child.lastReadAt = nowISO();
      persist(state);
      return true;
    }

    async function getStats() {
      return statsOf(load().children);
    }

    async function seedDemo() {
      const state = load();
      if (state.children.length) return { added: 0, skipped: true };
      const today = new Date();
      const birth = (years, months) => {
        const d = new Date(today.getFullYear() - years, today.getMonth() - months, Math.min(today.getDate(), 28));
        return d.toISOString().slice(0, 10);
      };
      const samples = [
        { childName: 'مالك أحمد سيد', birthDate: birth(1, 8), gender: 'male', ageGroup: 'hadana',
          allergies: 'حساسية من الفراولة', busNeeded: true, busArea: 'البيضا البلد', service: 'both',
          monthlyTotal: 600, parentName: 'أحمد سيد إبراهيم', phone: '01011112222', phone2: '01033334444',
          address: 'كفر الدوار — مساكن الحرير، عمارة 12' },
        { childName: 'جنى محمد عبد الله', birthDate: birth(3, 2), gender: 'female', ageGroup: 'tamheedi',
          allergies: '', busNeeded: false, busArea: '', service: 'nursery', monthlyTotal: 300,
          parentName: 'محمد عبد الله حسن', phone: '01122223333', phone2: '',
          address: 'كفر الدوار — شارع الجيش' },
        { childName: 'يوسف إبراهيم فتحي', birthDate: birth(4, 6), gender: 'male', ageGroup: 'kg1',
          allergies: 'ربو خفيف — بخاخة معه في الحضانة', busNeeded: true, busArea: 'انطونيادس',
          service: 'bus', monthlyTotal: 350, parentName: 'إبراهيم فتحي علي', phone: '01277778888',
          phone2: '01555556666', address: 'البحيرة — كفر الدوار، مساكن الحرير' }
      ];
      const created = samples.map(s => ({
        id: uid('c_'), ref: randomRef(), childName: s.childName, birthDate: s.birthDate,
        gender: s.gender, ageGroup: s.ageGroup, nationalId: '', allergies: s.allergies,
        busNeeded: s.busNeeded, busArea: s.busArea, service: s.service,
        monthlyTotal: s.monthlyTotal, photo: '', photoPath: '',
        parentName: s.parentName, phone: s.phone, phone2: s.phone2, address: s.address,
        status: 'new', payment: 'unpaid', lastReadAt: null,
        createdAt: nowISO(), updatedAt: nowISO()
      }));
      created[1].status = 'accepted';
      state.children = created.concat(state.children);

      const month = new Date().toISOString().slice(0, 7);
      state.payments = [
        { id: uid('p_'), childId: created[0].id, period: month, amount: 600, method: 'wallet',
          receiptPath: '', localReceipt: '', note: 'تحويل من محفظة والده', status: 'pending',
          reviewNote: '', uploadedAt: nowISO(), reviewedAt: null },
        { id: uid('p_'), childId: created[1].id, period: month, amount: 300, method: 'wallet',
          receiptPath: '', localReceipt: '', note: '', status: 'confirmed',
          reviewNote: '', uploadedAt: nowISO(), reviewedAt: nowISO() }
      ].concat(state.payments);
      created[0].payment = 'pending';
      created[1].payment = 'paid';

      state.announcements = [
        { id: uid('a_'), title: 'موعد بدء الدراسة',
          body: 'أهلاً بيكم. الدراسة تبدأ يوم الأحد القادم إن شاء الله، ونرجو إحضار شنطة صغيرة وملابس داخلية احتياطية.',
          childId: null, createdAt: nowISO() }
      ].concat(state.announcements);

      persist(state);
      return { added: created.length, skipped: false };
    }

    async function clearAll() {
      const state = load();
      state.children = [];
      state.payments = [];
      state.announcements = [];
      persist(state);
      clearParentSession();
      return true;
    }

    return {
      getSettings, saveSettings, createChild, listChildren, getChild, findChildByPhoneAndRef,
      setStatus, setPayment, submitPayment, reviewPayment, addMessage, listMessages, deleteMessage, markMessagesRead,
      listPayments, listAttendance,
      getStats, seedDemo, clearAll, deleteChild
    };
  })();

  /* ===================================================================
     وضع سوبا بيز
     =================================================================== */
  const Cloud = (function () {
    let session = null;

    let sessionKey = ADMIN_KEY;

    function readSession() {
      if (session) return session;
      try {
        const raw = localStorage.getItem(ADMIN_KEY);
        if (raw) { session = JSON.parse(raw); sessionKey = ADMIN_KEY; return session; }
        /* مفيش جلسة لوحة: نشوف جلسة الحساب الموحدة */
        const acc = localStorage.getItem(ACCOUNT_KEY);
        session = acc ? JSON.parse(acc) : null;
        sessionKey = ACCOUNT_KEY;
      } catch (e) { session = null; }
      return session;
    }

    function writeSession(s) {
      session = s;
      try {
        if (s) localStorage.setItem(sessionKey || ADMIN_KEY, JSON.stringify(s));
        else {
          localStorage.removeItem(ADMIN_KEY);
          localStorage.removeItem(ACCOUNT_KEY);
        }
      } catch (e) {}
    }

    function friendly(status, payload) {
      const msg = (payload && (payload.message || payload.msg || payload.error_description || payload.hint)) || '';
      /* الإيميل أو الباسورد غلط (سوبا بيز بيرجع 400 مش 401) */
      if (/invalid login|invalid_grant|invalid credentials/i.test(msg)) {
        return 'الإيميل أو الباسورد مش صح.';
      }
      /* قاعدة البيانات لسه مش مجهزة: ملف الإعداد اتلزقش في Supabase لسه */
      if (/Could not find the (table|function)|schema cache|does not exist|Bucket not found|PGRST20\d/i.test(msg) ||
          (payload && /^PGRST20\d$/.test(payload.code || ''))) {
        return 'قاعدة البيانات لسه مش مجهزة. لازم يتشغل ملف الإعداد (supabase/1-nursery-schema.sql) في Supabase الأول.';
      }
      if (status === 401 || status === 403) {
        if (/invalid login|invalid_grant|invalid credentials/i.test(msg)) return 'الإيميل أو الباسورد مش صح.';
        if (/row-level security|permission|policy/i.test(msg)) return 'الحساب ده مش أدمن على قاعدة البيانات. ضيفه في جدول nursery_admins.';
        return 'مش مسموح بالعملية دي. اتأكد إنك داخل بحساب الأدمن.';
      }
      if (status === 404) return 'مش لاقي البيانات المطلوبة.';
      if (status >= 500) return 'السيرفر واقع دلوقتي. جرّب تاني بعد شوية.';
      return msg || ('حصلت مشكلة (' + status + ').');
    }

    /* كل طلب بحد أقصى 25 ثانية — عشان مفيش زرار يفضل مستني للأبد */
    async function fetchT(url, opts) {
      const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = ctl ? setTimeout(() => ctl.abort(), 25000) : null;
      try {
        return await fetch(url, ctl ? Object.assign({}, opts, { signal: ctl.signal }) : opts);
      } catch (e) {
        if (e && e.name === 'AbortError') throw new Error('السيرفر مش بيرد. اتأكد من النت وجرّب تاني.');
        throw e;
      } finally {
        if (timer) clearTimeout(timer);
      }
    }

    async function call(path, opts) {
      const o = opts || {};
      const headers = Object.assign({ apikey: KEY }, o.headers || {});
      let body = o.body;
      if (o.json !== undefined) {
        body = JSON.stringify(o.json);
        headers['Content-Type'] = 'application/json';
      }
      if (o.token) headers.Authorization = 'Bearer ' + o.token;
      else if (!headers.Authorization) headers.Authorization = 'Bearer ' + KEY;

      let res;
      try {
        res = await fetchT(URL_BASE + path, { method: o.method || 'GET', headers: headers, body: body });
        /* بعض مشاريع سوبا بيز بترفض المفتاح العام في هيدر Authorization؛ بنجرب من غيره مرة واحدة */
        if (res.status === 401 && !o.token && headers.Authorization === 'Bearer ' + KEY) {
          const retry = Object.assign({}, headers);
          delete retry.Authorization;
          res = await fetchT(URL_BASE + path, { method: o.method || 'GET', headers: retry, body: body });
        }
      } catch (e) {
        if (e && /مش بيرد/.test(e.message || '')) throw e;
        throw new Error('مش قادر أوصل للسيرفر. اتأكد من النت وجرّب تاني.');
      }
      const raw = await res.text();
      let data = null;
      try { data = raw ? JSON.parse(raw) : null; } catch (e) { data = raw; }
      if (!res.ok) throw new Error(friendly(res.status, data));
      return data;
    }

    /* ---------- جلسة الأدمن ---------- */
    async function adminToken() {
      const s = readSession();
      if (!s || !s.access_token) return null;
      if (s.expires_at && Date.now() < s.expires_at - 60000) return s.access_token;
      if (!s.refresh_token) { writeSession(null); return null; }
      const r = await fetchT(URL_BASE + '/auth/v1/token?grant_type=refresh_token', {
        method: 'POST',
        headers: { apikey: KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: s.refresh_token })
      });
      if (!r.ok) { writeSession(null); return null; }
      const d = await r.json();
      const next = {
        access_token: d.access_token,
        refresh_token: d.refresh_token || s.refresh_token,
        expires_at: Date.now() + (Number(d.expires_in) || 3600) * 1000,
        email: (d.user && d.user.email) || s.email
      };
      writeSession(next);
      return next.access_token;
    }

    async function adminCall(path, opts) {
      const token = await adminToken();
      if (!token) throw new Error('لازم تسجل دخول الأول.');
      const o = Object.assign({}, opts || {});
      o.token = token;
      return call(path, o);
    }

    async function adminSignIn(email, password) {
      let res;
      try {
        res = await fetchT(URL_BASE + '/auth/v1/token?grant_type=password', {
          method: 'POST',
          headers: { apikey: KEY, 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: text(email), password: String(password || '') })
        });
      } catch (e) {
        throw new Error('مش قادر أوصل للسيرفر. اتأكد من النت وجرّب تاني.');
      }
      const raw = await res.text();
      let d = null;
      try { d = raw ? JSON.parse(raw) : null; } catch (e) { d = null; }
      if (!res.ok) throw new Error(friendly(res.status, d));
      const s = {
        access_token: d.access_token,
        refresh_token: d.refresh_token,
        expires_at: Date.now() + (Number(d.expires_in) || 3600) * 1000,
        email: (d.user && d.user.email) || text(email)
      };
      writeSession(s);
      /* نتأكد إنه أدمن فعلًا */
      const rows = await adminCall('/rest/v1/nursery_children?select=id&limit=1');
      if (!Array.isArray(rows)) throw new Error('مش قادر أقرا البيانات.');
      return s;
    }

    function adminSignOut() { writeSession(null); }
    function hasAccountSession() { try { return !!localStorage.getItem(ACCOUNT_KEY); } catch (e) { return false; } }

    function adminSession() {
      const s = readSession();
      return s && s.access_token ? { email: s.email } : null;
    }

    /* ---------- تحويل الأسماء ---------- */
    function mapChild(r) {
      return {
        id: r.id,
        childName: r.child_name,
        birthDate: r.birth_date,
        gender: r.gender || '',
        ageGroup: r.age_group || '',
        nationalId: r.national_id || '',
        allergies: r.allergies || '',
        busNeeded: !!r.bus_needed,
        busArea: r.bus_area || '',
        service: r.service || 'nursery',
        monthlyTotal: r.monthly_total,
        photo: r.photo_thumb || '',
        photoPath: r.photo_path || '',
        parentName: r.parent_name,
        parentEmail: r.parent_email || '',
        teacherEmail: r.teacher_email || '',
        phone: r.phone,
        phone2: r.phone2 || '',
        address: r.address || '',
        status: r.status,
        payment: r.payment,
        lastReadAt: r.last_read_at,
        createdAt: r.created_at,
        updatedAt: r.updated_at
      };
    }

    function mapPayment(r) {
      return {
        id: r.id,
        childId: r.child_id,
        period: r.period,
        amount: r.amount,
        method: r.method,
        receiptPath: r.receipt_path || '',
        localReceipt: '',
        note: r.note || '',
        status: r.status,
        reviewNote: r.review_note || '',
        uploadedAt: r.uploaded_at,
        reviewedAt: r.reviewed_at
      };
    }

    function mapMessage(r) {
      return { id: r.id, title: r.title, body: r.body, childId: r.child_id, createdAt: r.created_at, expiresAt: r.expires_at || null, read: !!r.read };
    }

    function mapSettings(r) {
      if (!r) return settingsOf({});
      return settingsOf({
        name: r.name, director: r.director, address: r.address, phone: r.phone, phone2: r.phone2,
        whatsapp: r.whatsapp, hoursDays: r.hours_days, hours: r.hours, fee: r.fee,
        wallets: r.wallets, busAreas: r.bus_areas, about: r.about, aboutShort: r.about_short,
        ageGroups: r.age_groups
      });
    }

    /* ---------- الإعدادات ---------- */
    async function getSettings() {
      const rows = await call('/rest/v1/nursery_settings?select=*&id=eq.true');
      return mapSettings(Array.isArray(rows) ? rows[0] : rows);
    }

    async function saveSettings(patch) {
      const p = patch || {};
      const body = {};
      if (p.name != null) body.name = p.name;
      if (p.director != null) body.director = p.director;
      if (p.address != null) body.address = p.address;
      if (p.phone != null) body.phone = p.phone;
      if (p.phone2 != null) body.phone2 = p.phone2;
      if (p.whatsapp != null) body.whatsapp = p.whatsapp;
      if (p.hoursDays != null) body.hours_days = p.hoursDays;
      if (p.hours != null) body.hours = p.hours;
      if (p.fee !== undefined) body.fee = p.fee;
      if (p.wallets != null) body.wallets = p.wallets;
      if (p.about != null) body.about = p.about;
      if (p.aboutShort != null) body.about_short = p.aboutShort;
      if (p.ageGroups != null) body.age_groups = p.ageGroups;
      body.updated_at = nowISO();
      await adminCall('/rest/v1/nursery_settings?id=eq.true', { method: 'PATCH', json: body });
      return getSettings();
    }

    /* ---------- الأطفال ---------- */
    async function createChild() {
      throw new Error('المرحلة 3 بقت بحساب الأهل. استخدم Account.registerChild.');
    }

    async function listChildren(filter) {
      const rows = await adminCall('/rest/v1/nursery_children?select=*&order=created_at.desc');
      return filterChildren((rows || []).map(mapChild), filter);
    }

    async function getChild(id) {
      const rows = await adminCall('/rest/v1/nursery_children?id=eq.' + encodeURIComponent(id) + '&select=*');
      if (!Array.isArray(rows) || !rows.length) return null;
      const child = mapChild(rows[0]);
      const [pays, msgs] = await Promise.all([
        adminCall('/rest/v1/nursery_payments?child_id=eq.' + encodeURIComponent(id) + '&select=*&order=uploaded_at.desc'),
        adminCall('/rest/v1/nursery_announcements?or=(child_id.is.null,child_id.eq.' + encodeURIComponent(id) + ')&select=*&order=created_at.desc')
      ]);
      return {
        child: child,
        payments: (pays || []).map(mapPayment),
        messages: (msgs || []).map(mapMessage)
      };
    }

    async function findChildByPhoneAndRef() {
      throw new Error('المرحلة 3 بقت بحساب الأهل. استخدم Account.myChildren.');
    }

    async function setStatus(id, status) {
      if (STATUSES.indexOf(status) === -1) throw new Error('حالة غير معروفة: ' + status);
      const rows = await adminCall('/rest/v1/nursery_children?id=eq.' + encodeURIComponent(id), {
        method: 'PATCH',
        json: { status: status, updated_at: nowISO() },
        headers: { Prefer: 'return=representation' }
      });
      return Array.isArray(rows) && rows.length ? mapChild(rows[0]) : null;
    }

    async function setPayment(id, payment) {
      if (PAYMENTS.indexOf(payment) === -1) throw new Error('حالة دفع غير معروفة: ' + payment);
      const rows = await adminCall('/rest/v1/nursery_children?id=eq.' + encodeURIComponent(id), {
        method: 'PATCH',
        json: { payment: payment, updated_at: nowISO() },
        headers: { Prefer: 'return=representation' }
      });
      return Array.isArray(rows) && rows.length ? mapChild(rows[0]) : null;
    }

    /* ---------- رفع الملفات ---------- */
    async function uploadFile(path, blob) {
      let res;
      try {
        res = await fetch(URL_BASE + '/storage/v1/object/' + BUCKET + '/' + path, {
          method: 'POST',
          headers: {
            apikey: KEY,
            Authorization: 'Bearer ' + KEY,
            'Content-Type': (blob && blob.type) || 'image/jpeg',
            'cache-control': '3600',
            'x-upsert': 'false'
          },
          body: blob
        });
      } catch (e) {
        throw new Error('مش قادر أرفع الصورة. اتأكد من النت وجرّب تاني.');
      }
      if (!res.ok) {
        const raw = await res.text();
        let d = null;
        try { d = raw ? JSON.parse(raw) : null; } catch (e) { d = null; }
        throw new Error(friendly(res.status, d));
      }
      return path;
    }

    async function signedUrl(path) {
      if (!path) return '';
      const out = await adminCall('/storage/v1/object/sign/' + BUCKET + '/' + path, {
        method: 'POST', json: { expiresIn: 600 }
      });
      const rel = out && (out.signedURL || out.signedUrl);
      if (!rel) return '';
      return URL_BASE + '/storage/v1' + (rel.charAt(0) === '/' ? rel : '/' + rel);
    }

    async function submitPayment() {
      throw new Error('المرحلة 3 بقت بحساب الأهل. استخدم Account.submitPayment.');
    }

    async function reviewPayment(id, status, note) {
      if (REVIEW.indexOf(status) === -1) throw new Error('حالة غير معروفة: ' + status);
      const s = readSession();
      const rows = await adminCall('/rest/v1/nursery_payments?id=eq.' + encodeURIComponent(id), {
        method: 'PATCH',
        json: {
          status: status,
          review_note: text(note),
          reviewed_at: nowISO()
        },
        headers: { Prefer: 'return=representation' }
      });
      return Array.isArray(rows) && rows.length ? mapPayment(rows[0]) : null;
    }

    async function deleteChild(id) {
      await adminCall('/rest/v1/nursery_children?id=eq.' + encodeURIComponent(id), { method: 'DELETE' });
      return true;
    }

    /* ---------- الرسائل ---------- */
    async function addMessage(payload) {
      const p = payload || {};
      const body = text(p.body);
      if (!body) throw new Error('الرسالة فاضية.');
      const title = text(p.title) || 'رسالة من الحضانة';
      const sender = text(p.senderName);
      const expiresAt = expiresOf(p);
      const ids = Array.isArray(p.childIds) ? p.childIds : null;

      /* لو عمود المدة لسه مش متضاف (ملف 7)، منسيبش الرسالة تفشل */
      async function post(rows) {
        try {
          await adminCall('/rest/v1/nursery_announcements', { method: 'POST', json: rows });
        } catch (e) {
          const msg = String((e && e.message) || '');
          if (expiresAt && /expires_at|does not exist|schema cache/i.test(msg)) {
            const plain = rows.map(r => {
              const copy = Object.assign({}, r);
              delete copy.expires_at;
              return copy;
            });
            await adminCall('/rest/v1/nursery_announcements', { method: 'POST', json: plain });
            return;
          }
          throw e;
        }
      }

      if (ids && ids.length) {
        const rows = ids.map(id => {
          const row = { title: title, body: body, child_id: id };
          if (expiresAt) row.expires_at = expiresAt;
          if (sender) row.sender_name = sender;
          return row;
        });
        await post(rows);
        return { count: ids.length };
      }
      const all = await adminCall('/rest/v1/nursery_children?select=id');
      const row = { title: title, body: body, child_id: null };
      if (expiresAt) row.expires_at = expiresAt;
      if (sender) row.sender_name = sender;
      await post([row]);
      return { count: (all || []).length };
    }

    /* ---------- تقرير المدفوعات والتصدير ---------- */
    async function listPayments() {
      const rows = await adminCall('/rest/v1/nursery_payments?select=*&order=uploaded_at.desc&limit=2000');
      return Array.isArray(rows) ? rows : [];
    }

    async function listAttendance() {
      const rows = await adminCall('/rest/v1/nursery_attendance?select=*&order=day.desc&limit=3000');
      return Array.isArray(rows) ? rows : [];
    }

    /* ---------- سجل الرسائل ---------- */
    async function listMessages() {
      const rows = await adminCall('/rest/v1/nursery_announcements?select=*&order=created_at.desc&limit=300');
      return Array.isArray(rows) ? rows : [];
    }

    async function deleteMessage(id) {
      if (!id) throw new Error('الرسالة مش موجودة.');
      await adminCall('/rest/v1/nursery_announcements?id=eq.' + encodeURIComponent(id), { method: 'DELETE' });
      return true;
    }

    async function markMessagesRead() {
      throw new Error('المرحلة 3 بقت بحساب الأهل. استخدم Account.markRead.');
    }

    async function getStats() {
      const rows = await adminCall('/rest/v1/nursery_children?select=status,payment');
      return statsOf((rows || []).map(r => ({ status: r.status, payment: r.payment })));
    }

    return {
      getSettings, saveSettings, createChild, listChildren, getChild, findChildByPhoneAndRef,
      setStatus, setPayment, submitPayment, reviewPayment, addMessage, listMessages, deleteMessage, markMessagesRead,
      listPayments, listAttendance,
      getStats, uploadFile, signedUrl, adminSignIn, adminSignOut, adminSession, deleteChild, adminToken
    };
  })();

  /* ===================================================================
     جلسة الأهل — بنحفظ رقم الموبايل ورقم المتابعة (مش الـ id)
     =================================================================== */
  function saveParentSession(phone, ref) {
    try {
      localStorage.setItem(PARENT_KEY, JSON.stringify({ phone: digits(phone), ref: normalizeRef(ref) }));
    } catch (e) {}
  }

  function getParentSession() {
    try {
      const raw = localStorage.getItem(PARENT_KEY);
      if (!raw) return null;
      const s = JSON.parse(raw);
      return s && s.phone && s.ref ? s : null;
    } catch (e) {
      return null;
    }
  }

  function clearParentSession() {
    try { localStorage.removeItem(PARENT_KEY); } catch (e) {}
  }

  /* ===================================================================
     الواجهة
     =================================================================== */
  async function getSettings() {
    if (!CLOUD) return Local.getSettings();
    try {
      return await Cloud.getSettings();
    } catch (e) {
      return settingsOf({});
    }
  }

  const api = {
    mode: MODE,
    isCloud: CLOUD,
    bucket: BUCKET,
    STATUSES: STATUSES,
    PAYMENTS: PAYMENTS,
    NURSERY: NURSERY,
    DEFAULT_AGE_GROUPS: DEFAULT_AGE_GROUPS,
    BUS_ROUTES: BUS_ROUTES,
    TEACHING: TEACHING,

    getSettings,
    saveSettings: (p) => (CLOUD ? Cloud.saveSettings(p) : Local.saveSettings(p)),
    createChild: (d) => (CLOUD ? Cloud.createChild(d) : Local.createChild(d)),
    listChildren: (f) => (CLOUD ? Cloud.listChildren(f) : Local.listChildren(f)),
    getChild: (id) => (CLOUD ? Cloud.getChild(id) : Local.getChild(id)),
    findChildByPhoneAndRef: (p, r) => (CLOUD ? Cloud.findChildByPhoneAndRef(p, r) : Local.findChildByPhoneAndRef(p, r)),
    setStatus: (id, s) => (CLOUD ? Cloud.setStatus(id, s) : Local.setStatus(id, s)),
    setPayment: (id, p) => (CLOUD ? Cloud.setPayment(id, p) : Local.setPayment(id, p)),
    submitPayment: (o) => (CLOUD ? Cloud.submitPayment(o) : Local.submitPayment(o)),
    reviewPayment: (id, s, n) => (CLOUD ? Cloud.reviewPayment(id, s, n) : Local.reviewPayment(id, s, n)),
    addMessage: (p) => (CLOUD ? Cloud.addMessage(p) : Local.addMessage(p)),
    markMessagesRead: (p, r) => (CLOUD ? Cloud.markMessagesRead(p, r) : Local.markMessagesRead(p, r)),
    listMessages: () => (CLOUD ? Cloud.listMessages() : Local.listMessages()),
    deleteMessage: (id) => (CLOUD ? Cloud.deleteMessage(id) : Local.deleteMessage(id)),
    listPayments: () => (CLOUD ? Cloud.listPayments() : Local.listPayments()),
    listAttendance: () => (CLOUD ? Cloud.listAttendance() : Local.listAttendance()),
    deleteChild: (id) => (CLOUD ? Cloud.deleteChild(id) : Local.deleteChild(id)),
    getStats: () => (CLOUD ? Cloud.getStats() : Local.getStats()),

    /* ملفات */
    uploadFile: (path, blob) => (CLOUD ? Cloud.uploadFile(path, blob) : Promise.resolve('')),
    signedUrl: (path) => (CLOUD ? Cloud.signedUrl(path) : Promise.resolve('')),

    /* أدمن */
    adminSignIn: (e, p) => (CLOUD ? Cloud.adminSignIn(e, p) : Promise.resolve({ email: 'demo' })),
    adminSignOut: () => (CLOUD ? Cloud.adminSignOut() : null),
    adminSession: () => (CLOUD ? Cloud.adminSession() : { email: 'وضع تجريبي' }),
    adminAccessToken: () => (CLOUD ? Cloud.adminToken() : Promise.resolve(null)),

    /* جلسة الأهل */
    saveParentSession, getParentSession, clearParentSession,

    /* تجريبي */
    seedDemo: () => (CLOUD ? Promise.resolve({ added: 0, skipped: true, cloud: true }) : Local.seedDemo()),
    clearAll: () => (CLOUD ? Promise.reject(new Error('مسح البيانات متاح في الوضع التجريبي بس.')) : Local.clearAll()),

    toCsv: function (rows) {
      const groups = DEFAULT_AGE_GROUPS;
      const groupName = id => (groups.find(g => g.id === id) || {}).label || id || '';
      const statusName = { new: 'جديد', accepted: 'مقبول', rejected: 'مرفوض' };
      const paymentName = { unpaid: 'غير مدفوع', pending: 'بانتظار التأكيد', paid: 'مدفوع' };
      const serviceName = { nursery: 'حضانة', bus: 'باص', both: 'حضانة + باص' };
      const header = ['اسم الطفل', 'تاريخ الميلاد', 'النوع', 'المجموعة', 'الرقم القومي / شهادة الميلاد',
        'حساسية / ملاحظات طبية', 'الخدمة', 'الإجمالي الشهري', 'الباص', 'خط الباص', 'ولي الأمر', 'الهاتف', 'هاتف إضافي', 'العنوان',
        'حالة الطلب', 'حالة الدفع', 'تاريخ التسجيل'];
      const esc = v => '"' + String(v == null ? '' : v).replace(/"/g, '""').replace(/\r?\n/g, ' ') + '"';
      const lines = [header.map(esc).join(',')];
      (rows || []).forEach(c => {
        lines.push([
          c.childName, c.birthDate, c.gender === 'male' ? 'ذكر' : c.gender === 'female' ? 'أنثى' : '',
          groupName(c.ageGroup), c.nationalId, c.allergies, (c.service === 'nursery' && c.busNeeded ? 'حضانة + باص' : (serviceName[c.service] || '')),
          c.monthlyTotal == null ? '' : c.monthlyTotal, c.busNeeded ? 'نعم' : 'لا', c.busArea,
          c.parentName, c.phone, c.phone2, c.address, statusName[c.status] || c.status,
          paymentName[c.payment] || c.payment, (c.createdAt || '').slice(0, 10)
        ].map(esc).join(','));
      });
      return '\uFEFF' + lines.join('\r\n');
    }
  };

  return api;
})();
