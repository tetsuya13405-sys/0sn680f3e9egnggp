/* 日本語習い 推播 service worker（2026-12-27 雲端卡片定案，
   同日加速開頁）：推播到手機時先把雲端卡片、今日插圖與
   App 本體（index.html）抓進 Cache Storage，抓完才跳通知；
   點通知開 App 直接從手機快取讀，不等網路下載 4.5MB 本體，
   圖卡一次完整顯示。平常開 App 也是快取先行、背景更新
   本體，下次開就是新版；留言更新推播會先抓新版才跳通知，
   所以點通知看到的一定是更新後的版本。 */
var SB_URL = 'https://jazbtmwkqgllgabmnmca.supabase.co';
var SB_KEY = 'sb_publishable_PYtdMixVXToL02r1OfMBhA_sm3UHmyu';
var CARD_CACHE = 'nihongo-narai-cards';
var APP_CACHE = 'nihongo-narai-app';

function refreshAppShell() {
  /* 加時間戳避開 GitHub Pages CDN 快取（max-age 約 10 分鐘）：
     剛上傳就推播時，預抓不能抓到上一版存進手機，
     不然點通知看到的還是舊版（2027-01-01 留言實例）。
     存回快取仍用 './index.html' 這個鍵，開頁照常命中。 */
  return fetch('./index.html?update=' + Date.now(), { cache: 'no-store' })
    .then(function (res) {
      if (!res.ok) return null;
      return caches.open(APP_CACHE).then(function (cache) {
        return cache.put('./index.html', res);
      });
    }).catch(function () {});
}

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
    return caches.open(CARD_CACHE).then(function (cache) {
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

self.addEventListener('install', function (event) {
  event.waitUntil(refreshAppShell().then(function () {
    return self.skipWaiting();
  }));
});
self.addEventListener('activate', function (event) {
  event.waitUntil(self.clients.claim());
});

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
  /* 卡片＋App 本體都抓進手機才跳通知，點開不用等下載。
     圖示徽章（Yu 2027-01-02 留言）：通知跳出的同時在主畫面
     「日本語習い」圖示右上角設紅色 1，跟 Muse 圖示上一樣；
     開 App（index.html）或點通知就清掉。徽章是另外的 API，
     showNotification 的 badge 只是 Android 狀態列小圖示，
     iPhone 上不會自己出現數字。設不起來不擋通知。 */
  var setBadge = Promise.resolve();
  try {
    if (self.navigator && self.navigator.setAppBadge) {
      setBadge = self.navigator.setAppBadge(1).catch(function () {});
    }
  } catch (e) { /* 不支援徽章照常跳通知 */ }
  event.waitUntil(Promise.all([prefetchCloudCards(), refreshAppShell(), setBadge])
    .then(function () {
      return self.registration.showNotification(body, {
        icon: 'icon-180.png',
        badge: 'icon-180.png'
      });
    }));
});
self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  /* 點了通知，圖示上的紅色 1 一起清掉（開 App 也會再清一次） */
  try {
    if (self.navigator && self.navigator.clearAppBadge) {
      self.navigator.clearAppBadge().catch(function () {});
    }
  } catch (e) { /* 清不掉等開 App 再清 */ }
  /* App 已開在背景時不能只 focus——那會停在舊版畫面，
     更新看起來像沒生效。先 navigate 重新載入（讀推播
     預抓進快取的新版），再 focus；navigate 不支援或
     失敗就退回單純 focus。 */
  event.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true })
    .then(function (list) {
      for (var i = 0; i < list.length; i++) {
        var client = list[i];
        if ('navigate' in client) {
          return client.navigate('./').then(function (c) {
            return (c || client).focus();
          }).catch(function () { return client.focus(); });
        }
        if ('focus' in client) return client.focus();
      }
      return clients.openWindow('./');
    }));
});
/* 開頁：App 本體快取先行（點通知即開），背景更新下次生效；
   插圖走推播預抓快取；其餘（雲端 API 等）直接走網路，
   不經過快取比對，免得拖慢同步與抓卡。 */
self.addEventListener('fetch', function (event) {
  if (event.request.method !== 'GET') return;
  var url = new URL(event.request.url);
  if (event.request.mode === 'navigate') {
    event.respondWith(
      caches.open(APP_CACHE).then(function (cache) {
        return cache.match('./index.html').then(function (hit) {
          var network = fetch('./index.html', { cache: 'no-cache' })
            .then(function (res) {
              if (res.ok) cache.put('./index.html', res.clone());
              return res;
            }).catch(function () { return hit; });
          return hit || network;
        });
      })
    );
    return;
  }
  if (url.origin === self.location.origin &&
      /\.(png|jpg|jpeg|webp|webmanifest)$/.test(url.pathname)) {
    event.respondWith(caches.match(event.request).then(function (hit) {
      return hit || fetch(event.request);
    }));
  }
});
