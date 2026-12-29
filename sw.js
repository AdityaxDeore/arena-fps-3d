// STRIKE PROTOCOL service worker. Registered as sw.js?v=<build id>, so every deploy ships a new worker.
//  - shell (index.html, manifest, icons) + hashed Vite bundles: versioned cache `sp-shell-<v>`, HTML is network-first so a new deploy is picked up at once
//  - big unhashed game assets (textures, models, HDRI, decals, gear): one persistent cache, stale-while-revalidate, so a deploy does not re-download ~35 MB
//  - cross-origin traffic (PeerJS signalling / WebRTC) is never touched
const V = new URL(self.location.href).searchParams.get('v') || '0';
const SHELL = 'sp-shell-' + V, STATIC = 'sp-static-v1';
const STATIC_RE = /\/(assets\/(tex|models|hdri|decal|gear)|models)\//;

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(['./', 'manifest.json', 'icons/icon-192.png'])).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('sp-shell-') && k !== SHELL).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then(r => { const copy = r.clone(); caches.open(SHELL).then(c => c.put('./', copy)); return r; }).catch(() => caches.match('./')));
    return;
  }
  if (STATIC_RE.test(url.pathname)) {
    e.respondWith(caches.open(STATIC).then(async c => {
      const hit = await c.match(req);
      const net = fetch(req).then(r => { if (r.ok) c.put(req, r.clone()); return r; }).catch(() => hit);
      return hit || net;
    }));
    return;
  }
  e.respondWith(caches.open(SHELL).then(async c => {
    const hit = await c.match(req);
    if (hit) return hit;
    const r = await fetch(req);
    if (r.ok) c.put(req, r.clone());
    return r;
  }));
});
