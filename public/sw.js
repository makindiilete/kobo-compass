// Kobo Compass service worker: the app opens offline; data still syncs through the Gist when online.
const CACHE = 'kobo-compass-v1'

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(['./', './index.html', './manifest.webmanifest', './icon-192.png'])))
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))))
  self.clients.claim()
})

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  // Never cache GitHub API calls (your data) or anything from another site except fonts.
  if (event.request.method !== 'GET' || url.hostname === 'api.github.com') return
  if (url.origin !== self.location.origin && !url.hostname.endsWith('fonts.googleapis.com') && !url.hostname.endsWith('fonts.gstatic.com')) return
  if (event.request.mode === 'navigate') {
    // The page: network first, so a new version shows at once; cache when offline.
    event.respondWith(fetch(event.request).then((res) => { const copy = res.clone(); caches.open(CACHE).then((c) => c.put('./index.html', copy)); return res }).catch(() => caches.match('./index.html')))
    return
  }
  // Built files have hashed names: cache first.
  event.respondWith(caches.match(event.request).then((hit) => hit ?? fetch(event.request).then((res) => { if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(event.request, copy)) } return res })))
})
