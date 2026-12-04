// Service worker：让 Epbeta 能「安装」成应用（Chrome / Edge 的安装按钮、安卓的 WebAPK），
// 断网时打开不是浏览器那只恐龙，而是一页「连不上服务器」。
//
// **只管页面导航，而且永远先走网络。** 数据全是现查的（排期、分配、付款），缓存一份旧页面
// 等于让人照着过期的排期去分配 —— 比打不开还糟。所以这里不缓存任何页面、任何接口，
// 只在网络真的断了的时候换成离线页。JS / CSS / 接口请求一律不碰（不调 respondWith），
// 浏览器照常处理，「有新版本 · 刷新」（/version）也不受影响。
//
// 改了这个文件要把 VERSION 加一：浏览器按字节比对发现变了才会换新的，加一是为了让离线页的缓存也跟着换。

const VERSION = 2;
const CACHE = `epbeta-offline-v${VERSION}`;
const OFFLINE_URL = "/offline.html";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.add(new Request(OFFLINE_URL, { cache: "reload" })))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      // 导航预载：SW 还在启动时浏览器已经把页面请求发出去了，不白等 SW 醒过来
      if (self.registration.navigationPreload) await self.registration.navigationPreload.enable();
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k.startsWith("epbeta-") && k !== CACHE).map((k) => caches.delete(k)));
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.mode !== "navigate") return;
  event.respondWith(
    (async () => {
      try {
        const preloaded = await event.preloadResponse;
        if (preloaded) return preloaded;
        return await fetch(event.request);
      } catch {
        const cached = await caches.match(OFFLINE_URL);
        return cached ?? Response.error();
      }
    })(),
  );
});
