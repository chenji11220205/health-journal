"use strict";
/* 小憨猴的生活事务所 — 离线外壳缓存
   版本与 index.html 的 APP_VERSION 同步：v44
   策略：页面导航 network-first（最多等网络 4 秒，超时/离线回退缓存），
   其他同源资源 stale-while-revalidate。 */
const VERSION = "v44";
const CACHE = "xhh-life-office-" + VERSION;
const SHELL = ["./", "index.html", "manifest.webmanifest", "icon.svg"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("message", (event) => {
  const data = event.data;
  if (data === "SKIP_WAITING" || (data && data.type === "SKIP_WAITING")) {
    event.waitUntil(self.skipWaiting());
  }
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function isNavigation(request) {
  if (request.mode === "navigate") return true;
  const url = new URL(request.url);
  return url.pathname.endsWith("/") || url.pathname.endsWith("/index.html");
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (isNavigation(request)) {
    // network-first，但最多等 4 秒；慢网/断网直接用缓存，避免桌面版白屏或冻结。
    event.respondWith((async () => {
      const cachedPromise = caches.match("index.html", { ignoreSearch: true })
        .then((cached) => cached || caches.match("./", { ignoreSearch: true }))
        .catch(() => null);
      const networkPromise = fetch(request)
        .then(async (res) => {
          if (res && res.ok) {
            const copy = res.clone();
            try {
              const cache = await caches.open(CACHE);
              await cache.put("index.html", copy);
            } catch (e) {}
          }
          return res;
        })
        .catch(() => null);
      const networkResult = await Promise.race([
        networkPromise,
        new Promise((resolve) => setTimeout(() => resolve(null), 4000)),
      ]);
      if (networkResult) return networkResult;
      const cached = await cachedPromise;
      if (cached) return cached;
      const lateNetworkResult = await networkPromise;
      return lateNetworkResult || new Response("暂时无法打开，请检查网络后重试。", {
        status: 503,
        headers: { "Content-Type": "text/plain; charset=utf-8" },
      });
    })());
    return;
  }

  // stale-while-revalidate：先给缓存，后台更新
  event.respondWith(
    caches.match(request, { ignoreSearch: true }).then((cached) => {
      const network = fetch(request)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((cache) => cache.put(request, copy));
          }
          return res;
        })
        .catch(() => cached);
      return cached || network;
    })
  );
});
