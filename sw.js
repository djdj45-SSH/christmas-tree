/* ============================================================
 * sw.js — 持久化缓存 MediaPipe 模型与 wasm
 *
 * GitHub Pages 对静态资源只给 max-age=600（10 分钟），手机移动网络
 * 缓存过期后要重下 ~17MB，容易失败导致手势启动不了。
 * 本 Service Worker 对 vendor/mediapipe/ 下资源做 Cache-First：
 * 下载一次后长期离线可用，不再依赖网络与 10 分钟缓存。
 * ============================================================ */
const CACHE = 'xmas-mediapipe-v1';

self.addEventListener('install', function () {
  self.skipWaiting();
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE; })
        .map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (e) {
  const req = e.request;
  const url = new URL(req.url);
  // 只接管 vendor/mediapipe/ 下的 GET（模型 + wasm + vision_bundle.js）
  if (req.method !== 'GET' || url.pathname.indexOf('/vendor/mediapipe/') < 0) return;
  e.respondWith(
    caches.open(CACHE).then(function (cache) {
      // ignoreSearch：让 ?retry=n 也能命中已缓存的同一资源
      return cache.match(req, { ignoreSearch: true }).then(function (hit) {
        if (hit) return hit;
        return fetch(req).then(function (resp) {
          if (resp && resp.ok) cache.put(req, resp.clone()); // 仅缓存完整成功响应
          return resp;
        });
      });
    })
  );
});
