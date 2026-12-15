"use strict";
/* 小憨猴的生活事务所 — 离线外壳缓存
   版本与 index.html 的 APP_VERSION 同步：v35
   策略：页面导航 network-first（有网必拿最新，离线回退缓存），
   其他同源资源 stale-while-revalidate。 */
const VERSION = "v35";
const CACHE = "xhh-life-office-" + VERSION;
const SHELL = ["./", "index.html", "manifest.webmanifest", "icon.svg"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting())
  );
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
    // network-first：桌面图标打开也先拿最新版，断网才用缓存
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((cache) => cache.put("index.html", copy));
          }
          return res;
        })
        .catch(() =>
          caches.match("index.html", { ignoreSearch: true })
            .then((cached) => cached || caches.match("./", { ignoreSearch: true }))
        )
    );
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
