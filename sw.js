/* GOLDEN FELT 서비스 워커 — 오프라인 캐시 + 푸시 알림 */
const CACHE = "golden-felt-v1";
const CORE = ["./", "./index.html", "./manifest.webmanifest", "./icon-192.png", "./icon-512.png"];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => Promise.all(CORE.map(url => cache.add(url).catch(() => {}))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  /* 다른 출처(Supabase, 지도 타일 등)는 서비스 워커를 거치지 않고 바로 네트워크로 */
  if (url.origin !== self.location.origin) return;

  /* 화면 이동: 네트워크 우선, 오프라인이면 캐시된 index.html */
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then(res => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then(cache => cache.put("./index.html", copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match("./index.html").then(hit => hit || caches.match("./")))
    );
    return;
  }

  /* 정적 파일: 캐시 우선, 없으면 네트워크에서 받아 캐시 */
  event.respondWith(
    caches.match(req).then(hit => hit || fetch(req).then(res => {
      if (res && res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then(cache => cache.put(req, copy)).catch(() => {});
      }
      return res;
    }))
  );
});

/* 푸시 알림 (어디야? 요청 등) */
self.addEventListener("push", event => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; }
  catch (e) { try { data = { body: event.data.text() }; } catch (_) { data = {}; } }
  const title = data.title || "GOLDEN FELT";
  const body = data.body || data.message || data.text || "새 알림이 있어요.";
  const options = {
    body,
    icon: "./icon-192.png",
    badge: "./icon-192.png",
    data: data,
    vibrate: [120, 60, 120]
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  const data = event.notification.data || {};
  const target = new URL(data.url || "./", self.registration.scope).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(list => {
      for (const client of list) {
        if (client.url.startsWith(self.registration.scope)) {
          if (client.focus) client.focus();
          if (client.navigate) client.navigate(target);
          return;
        }
      }
      return self.clients.openWindow(target);
    })
  );
});
