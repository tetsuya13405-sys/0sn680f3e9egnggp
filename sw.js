/* 日本語習い 推播 service worker：只處理推播，不快取頁面，
   免得拿到舊版 App 或舊卡。 */
self.addEventListener('push', function (event) {
  var body = '今日のカードできたよ、一緒に勉強しよう〜';
  try {
    if (event.data) {
      var data = event.data.json();
      if (data && data.body) body = data.body;
    }
  } catch (e) {
    try { if (event.data) body = event.data.text() || body; } catch (e2) {}
  }
  event.waitUntil(self.registration.showNotification('日本語習い', {
    body: body,
    icon: 'icon-180.png',
    badge: 'icon-180.png'
  }));
});
self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  event.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true })
    .then(function (list) {
      for (var i = 0; i < list.length; i++) {
        if ('focus' in list[i]) return list[i].focus();
      }
      return clients.openWindow('./');
    }));
});
