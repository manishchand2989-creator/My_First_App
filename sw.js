'use strict';

const prefix = 'form-offline-' + self.registration.scope + '-';
const cacheName = prefix + '4';
const shell = ['./', './index.html', './style.css', './app.js', './progress.js', './nutrition.js',
  './backup.js', './motivation.js', './reschedule.js', './pdf-plan.js', './pdf-import.js', './vendor/build/pdf.min.mjs', './vendor/build/pdf.worker.min.mjs', './install.js', './manifest.webmanifest', './icon-192.png', './icon-512.png', './gym.jpg'];
const urls = new Set(shell.map(path => new URL(path, self.registration.scope).href));

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(shell)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith(prefix) && name !== cacheName) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  url.hash = '';
  if (event.request.mode === 'navigate') url.search = '';
  if (event.request.method !== 'GET' || !urls.has(url.href)) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    try {
      const response = await fetch(event.request);
      if (response.ok && response.type === 'basic') await cache.put(url.href, response.clone());
      return response;
    } catch (error) {
      const saved = await cache.match(url.href);
      if (saved) return saved;
      throw error;
    }
  })());
});
