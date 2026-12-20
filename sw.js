// Guarda la app en el dispositivo para que funcione sin internet.
// Al publicar una versión nueva hay que cambiar VERSION (y js/version.js):
// el navegador la baja sola en segundo plano y reemplaza la anterior.
const VERSION = '0.4.0';
const CACHE = `sudoku-${VERSION}`;
const FILES = [
  './',
  'index.html',
  'styles.css',
  'manifest.webmanifest',
  'js/app.js',
  'js/game.js',
  'js/sudoku.js',
  'js/feedback.js',
  'js/version.js',
  'js/respaldo.js',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/maskable-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('sudoku-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Páginas: primero internet (así siempre llega la última versión) y, sin
// conexión, lo guardado. Resto de archivos: primero lo guardado (rápido).
// Nunca devolver "nada": si el guardado se borró (el sistema puede liberar
// espacio), se pide a internet. Devolver vacío mostraba "No se puede acceder
// a este sitio" (ERR_FAILED).
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).catch(() =>
        caches.match(req, { ignoreSearch: true })
          .then((hit) => hit || caches.match('index.html'))
          .then((hit) => hit || Response.error())),
    );
    return;
  }
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req)),
  );
});
