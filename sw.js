// モルック記録表（公開版）Service Worker
// 役割: ページ一式を端末に保持し、オフラインでも開けるようにする。
// 記録データの保存は localStorage 側の担当で、このファイルでは扱わない。
// 配信のたびに VERSION を上げること（古いキャッシュは activate で削除される）。
const VERSION = "20261210-1";
const CACHE = "molkky-cache-" + VERSION;
const ASSETS = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./image.png",
  "./icon-192.png",
  "./icon-512.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("molkky-cache-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  if (new URL(req.url).origin !== self.location.origin) return;
  if (req.mode === "navigate") {
    // ページ本体はネットワーク優先: 更新をすぐ反映し、圏外ではキャッシュで開く
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            // キャッシュ保存は waitUntil で囲い、Service Worker が早期終了しても保存が完了するようにする
            event.waitUntil(
              caches.open(CACHE).then((cache) => cache.put("./index.html", copy))
            );
          }
          return res;
        })
        .catch(() => caches.match("./index.html", { ignoreSearch: true }))
    );
    return;
  }
  // それ以外（アイコン等）はキャッシュ優先
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req))
  );
});
