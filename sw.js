// Service worker: guarda la app en el celular para que abra rápido y funcione sin conexión.
// Cuando cambies archivos, subí el número de versión para que los celulares se actualicen.
const VERSION = 'lume-v2';
const ARCHIVOS = [
  './',
  './index.html',
  './css/styles.css',
  './js/app.js',
  './js/store.js',
  './js/util.js',
  './js/config.js',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/maskable-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(ARCHIVOS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((claves) => Promise.all(claves.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Red primero (para ver siempre la última versión) y, si no hay conexión, la copia guardada.
// También guarda la librería de Supabase (esm.sh) para poder abrir la app sin conexión.
// Los datos de Supabase NO pasan por acá: los maneja la app con su propia cola.
const ORIGENES = [location.origin, 'https://esm.sh'];

self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET' || !ORIGENES.includes(new URL(request.url).origin)) return;
  e.respondWith(
    fetch(request)
      .then((resp) => {
        const copia = resp.clone();
        caches.open(VERSION).then((c) => c.put(request, copia));
        return resp;
      })
      .catch(() => caches.match(request).then((r) => r || caches.match('./index.html'))),
  );
});
