// Service worker: la calculadora funciona sin internet.
// Si cambia algún archivo, suba el número de VERSION para que se actualice.
const VERSION = 'pusheen-calc-v8';
const ARCHIVOS = [
  './',
  './index.html',
  './style.css',
  './script.js',
  './manifest.json',
  './fonts/boldins.ttf',
  './fonts/quicksand-latin-400-normal.woff2',
  './fonts/quicksand-latin-500-normal.woff2',
  './img/pusheen-corazon-manos.png',
  './img/fondo-huellitas.png',
  './img/pusheen-corazon.png',
  './img/pusheen-cupcake.png',
  './img/pusheen-pareja-corazon.png',
  './img/pusheen-lentes.png',
  './img/pusheen-carta.png',
  './img/pusheen-regalo.png',
  './img/pusheen-flores.png',
  './img/pusheen-maceta.png',

  './img/pusheen-desayuno.png',
  './img/pusheen-dormido.png',
  './img/pusheen-familia.png',
  './img/pusheen-globos.png',
  './img/pusheen-lagrima.png',
  './img/pusheen-patitas.png',
  './icons/apple-touch-icon.png',
  './icons/favicon-32.png',
  './icons/icon-128.png',
  './icons/icon-144.png',
  './icons/icon-152.png',
  './icons/icon-192.png',
  './icons/icon-384.png',
  './icons/icon-512.png',
  './icons/icon-72.png',
  './icons/icon-96.png',
  './icons/maskable-192.png',
  './icons/maskable-512.png'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(ARCHIVOS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// Primero la red (así siempre ve la versión nueva); si no hay internet, usa lo guardado.
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    fetch(e.request, { cache: 'no-cache' }).then(res => {
      const copia = res.clone();
      caches.open(VERSION).then(c => c.put(e.request, copia)).catch(() => {});
      return res;
    }).catch(() => caches.match(e.request).then(hit => hit || caches.match('./index.html')))
  );
});
