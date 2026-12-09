/* =====================================================================
   حضانة طلائع الإيمان — تثبيت الموقع كتطبيق على شاشة الموبايل
   ---------------------------------------------------------------------
   - بيسجّل الـ service worker في كل صفحة (لازم للإشعارات والتثبيت).
   - بيظهر كارت «ثبّت الموقع على شاشتك» لو الموقع مش متثبت خلاص.
   - على أندرويد/كروم بيستخدم نافذة التثبيت الرسمية لو المتصفح عرضها،
     وعلى آيفون (Safari) بيوري الخطوات بالتفصيل.
   مفيش أي بيانات هنا: مجرد أزرار وإرشاد.
   ===================================================================== */
window.Install = (function () {
  'use strict';

  var deferred = null;

  function standalone() {
    try {
      return window.matchMedia('(display-mode: standalone)').matches ||
             window.matchMedia('(display-mode: fullscreen)').matches ||
             window.matchMedia('(display-mode: minimal-ui)').matches ||
             navigator.standalone === true;
    } catch (e) { return false; }
  }

  function isIOS() {
    return /iPad|iPhone|iPod/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  }

  function isAndroid() { return /Android/i.test(navigator.userAgent); }

  function registerSW() {
    if (!('serviceWorker' in navigator)) return;
    try {
      navigator.serviceWorker.register('sw.js', { scope: './' }).catch(function () {});
    } catch (e) {}
  }

  function showCards() {
    if (standalone()) return;
    var list = document.querySelectorAll('[data-install-card]');
    for (var i = 0; i < list.length; i++) list[i].hidden = false;
  }

  function hideCards() {
    var list = document.querySelectorAll('[data-install-card]');
    for (var i = 0; i < list.length; i++) list[i].hidden = true;
  }

  function stepsHTML() {
    var iphone =
      '<ol class="steps">' +
      '<li>افتح الموقع من متصفح <strong>Safari</strong> (مش من جوه فيسبوك أو واتساب).</li>' +
      '<li>دوس على زرار <strong>المشاركة</strong> — المربع اللي فوقه سهم لفوق، في آخر الشاشة.</li>' +
      '<li>انزل لتحت في القايمة واختار <strong>«إضافة إلى الشاشة الرئيسية»</strong>.</li>' +
      '<li>دوس <strong>«إضافة»</strong> فوق. هتلاقي أيقونة اسمها «الطلائع» على الشاشة.</li>' +
      '</ol>';
    var android =
      '<ol class="steps">' +
      '<li>افتح الموقع من متصفح <strong>Chrome</strong>.</li>' +
      '<li>دوس على النقط التلاتة (⋮) اللي فوق على اليمين.</li>' +
      '<li>اختار <strong>«تثبيت التطبيق»</strong> (أو «إضافة إلى الشاشة الرئيسية» لو مش موجود).</li>' +
      '<li>دوس <strong>«تثبيت»</strong>. هتلاقي أيقونة اسمها «الطلائع» على الشاشة.</li>' +
      '</ol>';

    if (isIOS()) {
      return '<h3>على الآيفون</h3>' + iphone +
        '<details class="steps-more"><summary>أنا على أندرويد</summary>' + android + '</details>';
    }
    if (isAndroid()) {
      return '<h3>على الأندرويد</h3>' + android +
        '<details class="steps-more"><summary>أنا على آيفون</summary>' + iphone + '</details>';
    }
    return '<h3>على الآيفون</h3>' + iphone +
      '<h3 style="margin-top:14px">على الأندرويد</h3>' + android;
  }

  function openSteps() {
    var dlg = document.getElementById('installDialog');
    var box = document.getElementById('installSteps');
    if (box) box.innerHTML = stepsHTML();
    if (dlg && dlg.showModal) {
      try { dlg.showModal(); return; } catch (e) {}
    }
    /* لو مفيش dialog في الصفحة: نوري الخطوات في تنبيه بسيط */
    if (box) {
      box.hidden = false;
      if (box.scrollIntoView) box.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }

  async function run() {
    if (deferred) {
      try {
        var d = deferred;
        deferred = null;
        try { await Promise.resolve(d.prompt()); } catch (e0) {}
        var choice = await Promise.race([
          d.userChoice,
          new Promise(function (res) { setTimeout(function () { res(null); }, 900); })
        ]);
        if (choice && choice.outcome === 'accepted') { hideCards(); return; }
      } catch (e) {
        deferred = null;
      }
    }
    openSteps();
  }

  function bind() {
    var btns = document.querySelectorAll('[data-install]');
    for (var i = 0; i < btns.length; i++) btns[i].addEventListener('click', run);
    var dlg = document.getElementById('installDialog');
    if (dlg) {
      var closers = dlg.querySelectorAll('[data-close]');
      for (var j = 0; j < closers.length; j++) {
        closers[j].addEventListener('click', function () { dlg.close(); });
      }
      dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); });
    }
    showCards();
  }

  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    deferred = e;
    showCards();
  });

  window.addEventListener('appinstalled', function () {
    deferred = null;
    hideCards();
  });

  registerSW();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bind);
  } else {
    bind();
  }

  return { run: run, steps: stepsHTML, standalone: standalone, isIOS: isIOS, isAndroid: isAndroid };
})();
