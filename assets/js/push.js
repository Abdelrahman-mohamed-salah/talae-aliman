/* =====================================================================
   حضانة طلائع الإيمان — إشعارات المتصفح (Web Push)
   ---------------------------------------------------------------------
   الجزء ده شغال في متصفح ولي الأمر بس: بيسجّل الـ service worker،
   بيطلب إذن الإشعارات، وبيبعت الاشتراك للسيرفر.

   مفيش أي مفتاح سري هنا: المفتاح العام بس هو اللي بيتبعت من الدالة،
   والمفتاح الخاص عايش في إعدادات الدالة على السيرفر.
   ===================================================================== */
window.Push = (function () {
  'use strict';

  var CFG = (typeof window !== 'undefined' && window.SUPABASE_CONFIG) || {};
  var URL_BASE = String(CFG.url || '').trim().replace(/\/+$/, '');
  var KEY = String(CFG.key || '').trim();
  var FN = URL_BASE + '/functions/v1/send-push';

  function supported() {
    return ('serviceWorker' in navigator) && ('PushManager' in window) && ('Notification' in window);
  }

  function isIOS() {
    return /iPad|iPhone|iPod/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  }

  function standalone() {
    try {
      return window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
    } catch (e) { return false; }
  }

  async function registerSW() {
    if (!('serviceWorker' in navigator)) return null;
    try {
      return await navigator.serviceWorker.register('sw.js', { scope: './' });
    } catch (e) {
      return null;
    }
  }

  function b64ToU8(base64) {
    var pad = '='.repeat((4 - (base64.length % 4)) % 4);
    var s = (base64 + pad).replace(/-/g, '+').replace(/_/g, '/');
    var raw = atob(s);
    var out = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }

  async function publicKey() {
    var r = await fetch(FN, { headers: { apikey: KEY, Authorization: 'Bearer ' + KEY } });
    if (!r.ok) throw new Error('إعداد الإشعارات لسه مش متظبط على السيرفر.');
    var d = null;
    try { d = await r.json(); } catch (e) { d = null; }
    if (!d || !d.publicKey) throw new Error('مفتاح الإشعارات لسه مش متظبط على السيرفر.');
    return d.publicKey;
  }

  async function currentSub() {
    if (!('serviceWorker' in navigator)) return null;
    var reg = await navigator.serviceWorker.getRegistration();
    if (!reg) return null;
    try { return await reg.pushManager.getSubscription(); } catch (e) { return null; }
  }

  async function enable() {
    var reg = await registerSW();
    if (!reg) throw new Error('المتصفح ده مش بيدعم الإشعارات.');
    var perm = await Notification.requestPermission();
    if (perm !== 'granted') throw new Error('لازم توافق على الإشعارات من المتصفح الأول.');
    var key = await publicKey();
    var sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToU8(key) });
    var j = sub.toJSON();
    await window.Account.pushSubscribe(j.endpoint, j.keys.p256dh, j.keys.auth, navigator.userAgent);
    return true;
  }

  async function disable() {
    var sub = await currentSub();
    if (!sub) return true;
    try { await window.Account.pushUnsubscribe(sub.endpoint); } catch (e) {}
    try { await sub.unsubscribe(); } catch (e) {}
    return true;
  }

  function permission() {
    return ('Notification' in window) ? Notification.permission : 'default';
  }

  return {
    supported: supported,
    isIOS: isIOS,
    standalone: standalone,
    registerSW: registerSW,
    enable: enable,
    disable: disable,
    currentSub: currentSub,
    permission: permission
  };
})();
