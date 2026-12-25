// 羊城出行 · Service Worker：离线缓存（缓存优先 + 后台更新）
const VERSION = 'ycwx-ios-v2.0.0'
const CORE = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/base.css',
  './css/glass.css',
  './css/animations.css',
  './js/app.js',
  './js/core/rail.js',
  './js/core/schedule.js',
  './js/core/bus.js',
  './js/core/store.js',
  './js/ui/icons.js',
  './js/ui/fx.js',
  './js/data/metro.js',
  './js/data/timetable.js',
  './js/data/bus.js',
  './assets/icons/icon-180.png',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/maskable-512.png',
]

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(VERSION)
      .then((cache) => cache.addAll(CORE))
      .then(() => self.skipWaiting())
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  )
})

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return

  event.respondWith((async () => {
    const cache = await caches.open(VERSION)
    const cached = await cache.match(req, { ignoreSearch: true })
    const network = fetch(req)
      .then((res) => {
        if (res && res.ok) cache.put(req, res.clone())
        return res
      })
      .catch(() => null)

    if (cached) {
      // 命中缓存：立刻返回，同时后台拉新
      event.waitUntil(network)
      return cached
    }
    const fresh = await network
    if (fresh) return fresh
    if (req.mode === 'navigate') {
      const shell = await cache.match('./index.html')
      if (shell) return shell
    }
    return new Response('离线且无缓存', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
  })())
})