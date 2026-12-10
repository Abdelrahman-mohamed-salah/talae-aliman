/* =====================================================================
   حضانة طلائع الإيمان — أدوات الواجهة المشتركة
   (تنسيق التواريخ، الشرائح، التنبيهات، ضغط الصور، روابط التواصل)
   ===================================================================== */

const UI = (function () {
  'use strict';

  const STATUS_LABEL = { new: 'جديد', accepted: 'مقبول', rejected: 'مرفوض' };
  const PAYMENT_LABEL = { unpaid: 'غير مدفوع', pending: 'بانتظار التأكيد', paid: 'مدفوع' };
  const PENDING_LABEL = {
    address: 'يُضاف من إعدادات الحضانة',
    hours: 'المواعيد بالساعة تُضاف من إعدادات الحضانة',
    hoursDays: 'تُضاف لاحقًا',
    fee: 'تُحدَّد من الحضانة',
    phone: 'يُضاف من إعدادات الحضانة'
  };

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.prototype.slice.call((root || document).querySelectorAll(sel));

  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }


  /* ------------------------------ الأيقونات ------------------------------ */
  const SVG_HEAD = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">';
  const ICONS = {
    sun: '<circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.2M12 19.3v2.2M4.2 12H2M22 12h-2.2M6.4 6.4 4.9 4.9M19.1 19.1l-1.5-1.5M17.6 6.4l1.5-1.5M4.9 19.1l1.5-1.5"/>',
    phone: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z"/>',
    message: '<path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8z"/>',
    clock: '<circle cx="12" cy="12" r="9.2"/><path d="M12 6.8V12l3.6 1.8"/>',
    calendar: '<rect x="3" y="4.5" width="18" height="17" rx="2.5"/><path d="M16 2.5v4M8 2.5v4M3 10h18"/>',
    card: '<rect x="2" y="5" width="20" height="14" rx="2.5"/><path d="M2 10h20M6 15h4"/>',
    pin: '<path d="M21 10c0 6.5-9 12.5-9 12.5S3 16.5 3 10a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>',
    user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
    bus: '<rect x="3" y="4" width="18" height="12" rx="2.5"/><path d="M3 10h18M7 16v3M17 16v3"/><circle cx="7.5" cy="19.2" r="1.4"/><circle cx="16.5" cy="19.2" r="1.4"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1A1.7 1.7 0 0 0 9 19.4a1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1A1.7 1.7 0 0 0 4.6 9a1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    megaphone: '<path d="M3 11v2l14 6V5L3 11z"/><path d="M7 12.5V17a2 2 0 0 0 2 2h1.2"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M7.5 10.5 12 15l4.5-4.5M12 15V3"/>',
    info: '<circle cx="12" cy="12" r="9.2"/><path d="M12 16.5v-4.6M12 8h.01"/>',
    unlock: '<rect x="3" y="11" width="18" height="10.5" rx="2.5"/><path d="M7 11V7.5a5 5 0 0 1 9.7-1.7"/>',
    baby: '<circle cx="12" cy="7.5" r="3.6"/><path d="M5.5 21c0-3.6 2.9-6.5 6.5-6.5s6.5 2.9 6.5 6.5"/>',
    arrow: '<path d="M15 18.5 8.5 12 15 5.5"/>',
    copy: '<rect x="9" y="9" width="12.5" height="12.5" rx="2.5"/><path d="M5.5 15H4.5A2 2 0 0 1 2.5 13V4.5A2 2 0 0 1 4.5 2.5H13a2 2 0 0 1 2 2v1"/>',
    check: '<path d="M20 6.5 9.5 17 4 11.5"/>',
    book: '<path d="M4 5.6A2.6 2.6 0 0 1 6.6 3H19v15.2H6.6A2.6 2.6 0 0 0 4 20.8V5.6z"/><path d="M4 20.8A2.6 2.6 0 0 1 6.6 18.2H19V21H6.6"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3.2 12h17.6"/><path d="M12 3a14 14 0 0 1 0 18a14 14 0 0 1 0-18z"/>',
    calc: '<rect x="5" y="3" width="14" height="18" rx="2.6"/><path d="M8.5 7.6h7"/><path d="M8.6 12.2h.01M12 12.2h.01M15.4 12.2h.01M8.6 16.4h.01M12 16.4h.01M15.4 16.4h.01"/>',
    camera: '<path d="M3 8.6A2.6 2.6 0 0 1 5.6 6h1.6l1.2-1.8h5.2L14.8 6h3.6A2.6 2.6 0 0 1 21 8.6v7.8A2.6 2.6 0 0 1 18.4 19H5.6A2.6 2.6 0 0 1 3 16.4V8.6z"/><circle cx="12" cy="12.3" r="3.2"/>'
  };

  function icon(name, extraClass) {
    const body = ICONS[name] || '';
    return '<span class="i' + (extraClass ? ' ' + extraClass : '') + '">' + SVG_HEAD + body + '</svg></span>';
  }

  /** يحوّل أي <span data-icon="..."> لأيقونة SVG */
  function hydrateIcons(root) {
    $$('[data-icon]', root || document).forEach(el => {
      if (el.getAttribute('data-done') === '1') return;
      el.classList.add('i');
      el.innerHTML = (SVG_HEAD + (ICONS[el.getAttribute('data-icon')] || '') + '</svg>');
      el.setAttribute('data-done', '1');
      el.setAttribute('aria-hidden', 'true');
    });
  }

  /* ----------------------------- التواريخ ----------------------------- */

  function parseDate(value) {
    if (!value) return null;
    const d = new Date(value);
    return isNaN(d.getTime()) ? null : d;
  }

  function fmtDate(value, withTime) {
    const d = parseDate(value);
    if (!d) return '—';
    const opts = { day: 'numeric', month: 'long', year: 'numeric' };
    if (withTime) { opts.hour = 'numeric'; opts.minute = '2-digit'; }
    try {
      return new Intl.DateTimeFormat('ar-EG-u-nu-latn', opts).format(d);
    } catch (e) {
      return d.toISOString().slice(0, 10);
    }
  }

  function ageParts(birthDate) {
    const b = parseDate(birthDate);
    if (!b) return null;
    const now = new Date();
    let months = (now.getFullYear() - b.getFullYear()) * 12 + (now.getMonth() - b.getMonth());
    if (now.getDate() < b.getDate()) months -= 1;
    if (months < 0) return { months: 0, y: 0, m: 0 };
    return { months: months, y: Math.floor(months / 12), m: months % 12 };
  }

  function ageText(birthDate) {
    const a = ageParts(birthDate);
    if (!a) return '—';
    const years = a.y === 1 ? 'سنة' : a.y === 2 ? 'سنتين' : a.y <= 10 ? a.y + ' سنوات' : a.y + ' سنة';
    const months = a.m === 1 ? 'شهر' : a.m === 2 ? 'شهرين' : a.m <= 10 ? a.m + ' أشهر' : a.m + ' شهرًا';
    if (a.y && a.m) return years + ' و' + months;
    if (a.y) return years;
    if (a.m) return months;
    return 'أقل من شهر';
  }

  function monthsOf(birthDate) {
    const a = ageParts(birthDate);
    return a ? a.months : null;
  }

  function groupLabel(id, groups) {
    const g = (groups || []).find(x => x.id === id);
    return g ? g.label : (id || '—');
  }

  /** «سنة و6 أشهر» بدل «1 سنة و6 شهر» */
  function monthsText(m) {
    if (m == null || m <= 0) return 'أقل من شهر';
    if (m < 12) return m === 1 ? 'شهر' : m === 2 ? 'شهرين' : m <= 10 ? m + ' أشهر' : m + ' شهرًا';
    const y = Math.floor(m / 12);
    const rem = m % 12;
    const yText = y === 1 ? 'سنة' : y === 2 ? 'سنتين' : y <= 10 ? y + ' سنوات' : y + ' سنة';
    if (!rem) return yText;
    const rText = rem === 1 ? 'شهر' : rem === 2 ? 'شهرين' : rem <= 10 ? rem + ' أشهر' : rem + ' شهرًا';
    return yText + ' و' + rText;
  }

  function groupRangeText(group) {
    if (!group) return '';
    if (group.toMonths >= 120) return 'من ' + monthsText(group.fromMonths) + ' وأكبر';
    return 'من ' + monthsText(group.fromMonths) + ' إلى ' + monthsText(group.toMonths);
  }

  function suggestGroup(birthDate, groups) {
    const m = monthsOf(birthDate);
    if (m == null) return '';
    const hit = (groups || []).find(g => m >= g.fromMonths && m < g.toMonths);
    return hit ? hit.id : '';
  }

  /* ------------------------------ الشرائح ------------------------------ */

  function chipStatus(status) {
    const cls = status === 'accepted' ? 'chip-accepted' : status === 'rejected' ? 'chip-rejected' : 'chip-new';
    return '<span class="chip ' + cls + '">' + esc(STATUS_LABEL[status] || status) + '</span>';
  }

  function chipPayment(payment) {
    const cls = payment === 'paid' ? 'chip-paid' : payment === 'pending' ? 'chip-pending' : 'chip-unpaid';
    return '<span class="chip ' + cls + '">' + esc(PAYMENT_LABEL[payment] || payment) + '</span>';
  }

  /* ------------------------------ التنبيه ------------------------------ */

  let toastTimer = null;
  function toast(message, kind) {
    let el = $('#toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'toast';
      el.className = 'toast';
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
      document.body.appendChild(el);
    }
    el.className = 'toast' + (kind ? ' ' + kind : '');
    el.textContent = message;
    // إعادة تشغيل الحركة
    void el.offsetWidth;
    el.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('is-visible'), 3200);
  }

  /* ------------------------------ الصور ------------------------------- */

  /** يضغط الصورة قبل تخزينها حتى لا تمتلئ مساحة المتصفح */
  function compressImage(file, maxSize, quality) {
    return new Promise((resolve, reject) => {
      if (!file) return resolve('');
      if (!/^image\//.test(file.type)) return reject(new Error('الملف لازم يكون صورة.'));
      const limit = maxSize || 700;
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('مش قادر أقرأ الصورة، جرّب صورة تانية.'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('الصورة غير صالحة.'));
        img.onload = () => {
          const scale = Math.min(1, limit / Math.max(img.width, img.height));
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(img.width * scale);
          canvas.height = Math.round(img.height * scale);
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/jpeg', quality || 0.72));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function avatarHtml(child, extraClass) {
    const cls = 'avatar' + (extraClass ? ' ' + extraClass : '');
    if (child && child.photo) {
      return '<span class="' + cls + '"><img src="' + child.photo + '" alt="صورة ' + esc(child.childName) + '"></span>';
    }
    const initial = child && child.childName ? child.childName.trim().charAt(0) : 'ط';
    return '<span class="' + cls + '" aria-hidden="true">' + esc(initial) + '</span>';
  }

  /* ---------------------------- أرقام وروابط ---------------------------- */

  function cleanNumber(value) {
    return String(value == null ? '' : value).replace(/[^\d]/g, '');
  }

  function waLink(number, message) {
    let n = cleanNumber(number);
    if (n.indexOf('0') === 0) n = '20' + n.slice(1);
    const base = 'https://wa.me/' + n;
    return message ? base + '?text=' + encodeURIComponent(message) : base;
  }

  function telLink(number) {
    const n = cleanNumber(number);
    return 'tel:' + (n.indexOf('0') === 0 ? '+20' + n.slice(1) : n);
  }

  function mapsLink(address) {
    return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(address || '');
  }

  function isEgyptMobile(value) {
    return /^01[0125]\d{8}$/.test(cleanNumber(value));
  }

  async function copyText(value) {
    try {
      await navigator.clipboard.writeText(value);
      return true;
    } catch (e) {
      const ta = document.createElement('textarea');
      ta.value = value;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch (err) { ok = false; }
      document.body.removeChild(ta);
      return ok;
    }
  }

  /* ------------------------- تهيئة القشرة العامة ------------------------- */

  function markActiveNav() {
    const here = location.pathname.split('/').pop() || 'home.html';
    $$('.nav a').forEach(a => {
      const target = (a.getAttribute('href') || '').split('/').pop();
      if (target && target === here) a.setAttribute('aria-current', 'page');
    });
  }

  function initNavToggle() {
    const btn = $('.nav-toggle');
    const nav = $('#mainNav');
    if (!btn || !nav) return;
    btn.addEventListener('click', () => {
      const open = nav.classList.toggle('is-open');
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    nav.addEventListener('click', e => {
      if (e.target.tagName === 'A') {
        nav.classList.remove('is-open');
        btn.setAttribute('aria-expanded', 'false');
      }
    });
  }

  /** يملأ العناصر الموسومة بـ data-set من إعدادات الحضانة */
  function applySettings(settings) {
    $$('[data-set]').forEach(el => {
      const key = el.getAttribute('data-set');
      let value = '';
      if (key === 'fee') {
        value = settings.fee ? settings.fee + ' جنيه شهريًا' : '';
      } else {
        value = settings[key] || '';
      }
      if (value) {
        el.textContent = value;
        el.classList.remove('pending');
      } else {
        el.textContent = PENDING_LABEL[key] || 'يُضاف لاحقًا';
        el.classList.add('pending');
      }
    });

    // اسم الحضانة في كل مكان
    $$('[data-name]').forEach(el => { el.textContent = settings.name; });

    // أزرار التواصل
    $$('[data-contact]').forEach(a => {
      const kind = a.getAttribute('data-contact');
      const number = kind === 'whatsapp' ? settings.whatsapp : (kind === 'call2' ? settings.phone2 : settings.phone);
      if (number) {
        a.setAttribute('href', kind === 'whatsapp'
          ? waLink(number, 'السلام عليكم ' + (settings.director || '') + '، عايز أستفسر عن التسجيل في ' + settings.name)
          : telLink(number));
        a.removeAttribute('data-missing');
      } else {
        a.setAttribute('href', '#');
        a.setAttribute('data-missing', '1');
      }
    });

    // رابط الخريطة
    $$('[data-map]').forEach(a => {
      if (settings.address) {
        a.setAttribute('href', mapsLink(settings.address));
        a.setAttribute('target', '_blank');
        a.setAttribute('rel', 'noopener');
        a.hidden = false;
      } else {
        a.hidden = true;
      }
    });

    return settings;
  }

  /* ---------------------------- وضع التشغيل ---------------------------- */
  /** يخفي/يظهر الكلام الخاص بالوضع التجريبي أو الأونلاين حسب الإعدادات */
  function applyMode() {
    const cloud = typeof DB !== 'undefined' && DB.isCloud;
    $$('[data-demo-only]').forEach(el => { el.hidden = cloud; });
    $$('[data-cloud-only]').forEach(el => { el.hidden = !cloud; });
    $$('[data-mode-badge]').forEach(el => {
      el.textContent = cloud
        ? 'متصل بقاعدة بيانات أونلاين'
        : 'نسخة تجريبية — البيانات محفوظة على الجهاز';
    });
    return cloud;
  }

  /** يحوّل dataURL لـ Blob عشان يترفع على المخزن */
  function dataUrlToBlob(dataUrl) {
    const parts = String(dataUrl || '').split(',');
    if (parts.length < 2) return null;
    const mime = (parts[0].match(/:(.*?);/) || [])[1] || 'image/jpeg';
    const bin = atob(parts[1]);
    const buf = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) buf[i] = bin.charCodeAt(i);
    return new Blob([buf], { type: mime });
  }

  const MONTHS_AR = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

  /** '2026-12' → «ديسمبر 2026» */
  function monthLabel(period) {
    const p = String(period || '');
    const m = /^(\d{4})-(\d{2})$/.exec(p);
    if (!m) return p || '—';
    const idx = Number(m[2]) - 1;
    return (MONTHS_AR[idx] || m[2]) + ' ' + m[1];
  }

  function methodLabel(method) {
    return { wallet: 'محفظة موبايل', cash: 'كاش في الحضانة', other: 'طريقة تانية' }[method] || method || '—';
  }

  /** شريحة حالة الإيصال: بانتظار / متأكد / مرفوض */
  function reviewChip(status) {
    const map = {
      pending: ['بانتظار التأكيد', 'chip-pending'],
      confirmed: ['متأكد', 'chip-paid'],
      rejected: ['مرفوض', 'chip-rejected']
    };
    const hit = map[status] || [status, 'chip-new'];
    return '<span class="chip ' + hit[1] + '">' + esc(hit[0]) + '</span>';
  }

  function initMissingContact() {
    document.addEventListener('click', e => {
      const el = e.target.closest('[data-missing]');
      if (!el) return;
      e.preventDefault();
      toast('رقم التواصل هيتضاف من لوحة الإدارة ← الإعدادات.');
    });
  }

  /* ------------------ شريط الجلسة: لوحة الإدارة / حسابي / خروج ------------------
     الجهاز بيفتكر مين داخل: لو فيه جلسة، بنحط في القائمة رابط صفحته
     («لوحة الإدارة» للفريق أو «حسابي» لولي الأمر) وبنحوّل «دخول» لـ«خروج».
     ولو فتح الموقع من الأول وهو داخل، بيروح على صفحته على طول. */
  async function sessionNav() {
    if (!DB.isCloud) return;
    let session = null;
    try { session = DB.adminSession(); } catch (e) { session = null; }
    if (!session) return;

    const cfg = window.SUPABASE_CONFIG || {};
    const base = String(cfg.url || '').replace(/\/+$/, '');
    let role = null;
    try {
      const t = await DB.adminAccessToken();
      if (!t) return;
      const res = await fetch(base + '/rest/v1/rpc/nursery_my_role', {
        method: 'POST',
        headers: { apikey: cfg.key, Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' },
        body: '{}'
      });
      if (!res.ok) return;
      const raw = await res.text();
      try { role = raw ? JSON.parse(raw) : null; } catch (e) { role = null; }
    } catch (e) { return; }

    const staff = role === 'admin' || role === 'director' || role === 'teacher';
    const here = (location.pathname.split('/').pop() || 'index.html').toLowerCase();
    const params = new URLSearchParams(location.search);
    const home = staff ? 'dashboard.html' : 'parent.html';

    /* فتح الموقع وهو داخل خلاص: على طول على صفحته (من غير ما نعطّل التسجيل) */
    if ((here === 'index.html' || here === 'home.html') && !params.has('new') && !params.has('add') && !params.has('demo')) {
      location.replace(home);
      return;
    }

    $$('.nav').forEach(nav => {
      if (nav.querySelector('[data-session-link]')) return;
      const link = document.createElement('a');
      link.href = home;
      link.setAttribute('data-session-link', '1');
      link.textContent = staff ? 'لوحة الإدارة' : 'حسابي';
      if (here === home) link.setAttribute('aria-current', 'page');

      const out = document.createElement('a');
      out.href = '#';
      out.setAttribute('data-session-out', '1');
      out.textContent = 'خروج';
      out.addEventListener('click', ev => { ev.preventDefault(); signOutNow(); });

      const login = $$('a[href="login.html"]', nav).pop();
      if (login) { nav.insertBefore(link, login); nav.replaceChild(out, login); }
      else { nav.appendChild(link); nav.appendChild(out); }
    });
  }

  /* خروج: بنمسح الجلسة من الجهاز (الحساب واللوحة) وبنسيب الصفحة العامة */
  function signOutNow() {
    try { if (window.Account && Account.signOut) Account.signOut(); } catch (e) {}
    try { if (DB.adminSignOut) DB.adminSignOut(); } catch (e) {}
    location.replace('home.html');
  }

  async function bootShell() {
    sessionNav().catch(() => {});
    hydrateIcons();
    markActiveNav();
    initNavToggle();
    initMissingContact();
    let settings;
    try {
      settings = await DB.getSettings();
    } catch (e) {
      settings = { name: 'حضانة طلائع الإيمان', address: '', phone: '', whatsapp: '', hours: '', fee: null };
    }
    applySettings(settings);
    applyMode();
    $$('[data-year]').forEach(el => { el.textContent = String(new Date().getFullYear()); });
    return settings;
  }

  /* --------------------------- التحقق من النماذج --------------------------- */

  function fieldOf(input) {
    return input.closest('.field') || input.parentElement;
  }

  function setError(input, message) {
    const field = fieldOf(input);
    if (!field) return;
    field.classList.add('has-error');
    const box = field.querySelector('.error-msg');
    if (box) box.textContent = message;
    input.setAttribute('aria-invalid', 'true');
  }

  function clearError(input) {
    const field = fieldOf(input);
    if (!field) return;
    field.classList.remove('has-error');
    input.removeAttribute('aria-invalid');
  }

  function clearAllErrors(form) {
    $$('.field.has-error', form).forEach(f => f.classList.remove('has-error'));
    $$('[aria-invalid]', form).forEach(i => i.removeAttribute('aria-invalid'));
    const summary = $('.error-summary', form);
    if (summary) { summary.classList.remove('is-visible'); summary.innerHTML = ''; }
  }

  function showSummary(form, items) {
    const summary = $('.error-summary', form);
    if (!summary || !items.length) return;
    summary.innerHTML = '<strong>محتاج نصلّح الحاجات دي قبل الحفظ:</strong><ul>' +
      items.map(i => '<li>' + esc(i) + '</li>').join('') + '</ul>';
    summary.classList.add('is-visible');
    summary.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  return {
    $, $$, esc,
    fmtDate, ageText, ageParts, monthsOf, monthsText, groupLabel, groupRangeText, suggestGroup,
    icon, hydrateIcons,
    chipStatus, chipPayment, reviewChip, STATUS_LABEL, PAYMENT_LABEL,
    toast, compressImage, avatarHtml,
    applyMode, dataUrlToBlob, monthLabel, methodLabel,
    waLink, telLink, mapsLink, isEgyptMobile, cleanNumber, copyText,
    applySettings, bootShell, sessionNav, signOutNow, markActiveNav,
    setError, clearError, clearAllErrors, showSummary
  };
})();
