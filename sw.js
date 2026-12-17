'use strict';

const release = 'form-6';
const prefix = 'form-offline-' + self.registration.scope + '-';
const cacheName = prefix + release;
const pages = ['./', './index.html'];
const versioned = ['style.css', 'app.js', 'progress.js', 'nutrition.js', 'backup.js',
  'motivation.js', 'reschedule.js', 'pdf-plan.js', 'pdf-import.js', 'wellness.js', 'navigation.js',
  'install.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];
const shared = ['./vendor/build/pdf.min.mjs', './vendor/build/pdf.worker.min.mjs', './gym.jpg'];
const shell = [...pages, ...versioned.map(file => './' + file + '?v=' + release), ...shared];
const urls = new Set(shell.map(path => new URL(path, self.registration.scope).href));

self.addEventListener('install', event => {
  const cleanRequests = shell.map(path => new Request(new URL(path, self.registration.scope), {cache: 'reload'}));
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(cleanRequests)).then(() => self.skipWaiting()));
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
  const navigating = event.request.mode === 'navigate';
  if (navigating) url.search = '';
  if (event.request.method !== 'GET' || !urls.has(url.href)) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    try {
      const response = await fetch(event.request, navigating ? {cache: 'no-cache'} : {});
      if (response.ok && response.type === 'basic') await cache.put(url.href, response.clone());
      return response;
    } catch (error) {
      const saved = await cache.match(url.href);
      if (saved) return saved;
      throw error;
    }
  })());
});
