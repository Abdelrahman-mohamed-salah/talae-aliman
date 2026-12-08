/* =====================================================================
   حضانة طلائع الإيمان — service worker
   شغله الوحيد: استقبال إشعارات الحضانة وعرضها، وفتح صفحة الأهل لما
   حد يضغط عليها. مفيش تخزين مؤقت للصفحات، عشان مفيش محتوى قديم يعلق.
   ===================================================================== */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

self.addEventListener('push', event => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; }
  catch (e) { data = { body: event.data ? event.data.text() : '' }; }

  const title = data.title || 'حضانة طلائع الإيمان';
  const body = data.body || '';
  const url = data.url || 'parent.html';

  event.waitUntil(
    self.registration.showNotification(title, {
      body: body,
      icon: 'assets/img/icon-192.png',
      badge: 'assets/img/icon-192.png',
      dir: 'rtl',
      lang: 'ar',
      tag: 'nursery-message',
      renotify: true,
      data: { url: url }
    })
  );
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const target = (event.notification.data && event.notification.data.url) || 'parent.html';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
      for (const c of list) {
        if (c.url.indexOf('parent.html') !== -1 && 'focus' in c) return c.focus();
      }
      if (self.clients.openWindow) return self.clients.openWindow(target);
    })
  );
});

/* مش بنخزن صفحات: أي طلب بيروح للنت زي ما هو */
self.addEventListener('fetch', () => {});
