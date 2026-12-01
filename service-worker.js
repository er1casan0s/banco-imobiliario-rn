// ============================================================
// SERVICE WORKER — Auto-atualizável (nunca mais trava em versão antiga)
// ============================================================

// Usa a data e hora como versão. Muda sozinho a cada carregamento.
const CACHE = 'banco-rn-' + Date.now();

const ASSETS = [
  '/',
  '/index.html',
  '/style.css',
  '/game.js',
  '/sons.js',
  '/acessibilidade.js',
  '/carrossel.js',
  '/manual.html',
  '/manifest.json',
  '/icon-192.png'
];

// Instala e já limpa o cache antigo
self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

// Ativa imediatamente e apaga caches antigos
self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys.filter(k => k !== CACHE).map(k => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

// Busca da rede primeiro; se falhar, usa o cache
self.addEventListener('fetch', e => {
  e.respondWith(
    fetch(e.request)
      .then(res => {
        // Atualiza o cache com a versão mais nova
        const clone = res.clone();
        caches.open(CACHE).then(c => c.put(e.request, clone));
        return res;
      })
      .catch(() => caches.match(e.request))
  );
});