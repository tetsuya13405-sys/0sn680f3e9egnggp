/* 日本語習い 推播 service worker（2026-12-27 雲端卡片定案）：
   推播到手機時先把雲端卡片與今日插圖抓進 Cache Storage，
   抓完才跳通知；點通知開 App 就是完整圖卡，不用等下載。
   不快取 App 頁面本身，免得拿到舊版介面。 */
var SB_URL = 'https://jazbtmwkqgllgabmnmca.supabase.co';
var SB_KEY = 'sb_publishable_PYtdMixVXToL02r1OfMBhA_sm3UHmyu';

function prefetchCloudCards() {
  return fetch(SB_URL + '/rest/v1/app_state?id=eq.2&select=settings', {
    headers: {
      'apikey': SB_KEY,
      'Authorization': 'Bearer ' + SB_KEY
    }
  }).then(function (res) {
    return res.ok ? res.json() : null;
  }).then(function (rows) {
    var payload = rows && rows[0] && rows[0].settings;
    if (!payload || !Array.isArray(payload.cards)) return null;
    return caches.open('nihongo-narai-cards').then(function (cache) {
      var jobs = [cache.put('cloud-cards', new Response(
        JSON.stringify(payload),
        { headers: { 'Content-Type': 'application/json' } }
      ))];
      payload.cards.forEach(function (card) {
        var src = card && card.illustration;
        if (src && src.indexOf('http') === 0) {
          jobs.push(fetch(src).then(function (res) {
            if (res.ok) return cache.put(src, res);
          }).catch(function () {}));
        }
      });
      return Promise.all(jobs);
    });
  }).catch(function () { /* 抓不到照樣跳通知，開 App 再抓 */ });
}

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
  event.waitUntil(prefetchCloudCards().then(function () {
    return self.registration.showNotification(body, {
      icon: 'icon-180.png',
      badge: 'icon-180.png'
    });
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
/* 插圖走 Cache Storage（推播預抓的），其餘照網路，不快取頁面 */
self.addEventListener('fetch', function (event) {
  if (event.request.method !== 'GET') return;
  event.respondWith(caches.match(event.request).then(function (hit) {
    return hit || fetch(event.request);
  }));
});
