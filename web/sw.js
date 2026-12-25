// Guarda os arquivos da tela para o app abrir sem sinal. Os dados não passam por aqui: ficam em local/
// O servidor preenche a versão e a lista. Mudou um arquivo, muda a versão, e o navegador baixa tudo de novo.
const CAJA = 'bodega-__VERSION__';
const ARCHIVOS = ['__ARCHIVOS__'];
const esIdioma = (u) => u.pathname.startsWith('/idiomas/');

addEventListener('install', (ev) => ev.waitUntil((async () => {
  const caja = await caches.open(CAJA), idiomas = new Set();
  // Os idiomas que este aparelho já usa também passam para a versão nova.
  for (const n of await caches.keys()) {
    for (const { url } of await (await caches.open(n)).keys()) if (esIdioma(new URL(url))) idiomas.add(new URL(url).pathname);
  }
  await Promise.all([...ARCHIVOS, ...idiomas].map(async (u) => {
    const r = await fetch(u, { cache: 'reload' });
    if (!r.ok) throw new Error(u);
    await caja.put(u, r);
  }));
  await skipWaiting();
})()));

addEventListener('activate', (ev) => ev.waitUntil((async () => {
  for (const n of await caches.keys()) if (n !== CAJA && n !== 'lib') await caches.delete(n);
  await clients.claim();
})()));

addEventListener('fetch', (ev) => {
  const u = new URL(ev.request.url);
  if (ev.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/')) return;
  ev.respondWith((async () => {
    // lib/ tem a versão no nome da pasta: baixada uma vez, vale para sempre. De idiomas/ só se guarda o que se usa.
    const lib = u.pathname.startsWith('/lib/');
    const caja = await caches.open(lib ? 'lib' : CAJA);
    const guardado = await caja.match(ev.request.mode === 'navigate' ? '/' : u.pathname);
    if (guardado) return guardado;
    const r = await fetch(ev.request);
    if ((lib || esIdioma(u)) && r.ok) await caja.put(u.pathname, r.clone());
    return r;
  })());
});
