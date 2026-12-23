// Funciona "por trás" do app: guarda as telas para abrir rápido e recebe as notificações.
const VERSAO = 'casa-10';
const TELAS = ['/', '/css/base.css', '/css/layout.css', '/css/componentes.css', '/fontes/figtree.woff2', '/js/app.js', '/js/libs/qrcode.js',
  ...['base', 'periodo', 'emoji', 'alarme', 'pagamento'].map((n) => '/js/nucleo/' + n + '.js'),
  ...['entrar', 'inicio', 'contas', 'conta-form', 'gastos', 'relatorio', 'chat', 'mais', 'admin'].map((n) => '/js/telas/' + n + '.js'),
  '/icones/icone.svg', '/icones/icone-192.png'];

self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open(VERSAO).then((c) => c.addAll(TELAS)).catch(() => {})); });
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x !== VERSAO).map((x) => caches.delete(x)))).then(() => self.clients.claim())));

// Primeiro a internet (sempre a versão nova); sem internet, usa o que está guardado. A API nunca é guardada.
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/')) return;
  e.respondWith(fetch(e.request).then((r) => {
    if (r.ok) { const copia = r.clone(); caches.open(VERSAO).then((c) => c.put(e.request, copia)); }
    return r;
  }).catch(() => caches.match(e.request).then((r) => r || caches.match('/'))));
});

self.addEventListener('push', (e) => e.waitUntil((async () => {
  let a = { titulo: 'Casa em Dia', texto: 'Você tem um aviso novo da casa.', link: 'avisos', id: 0 };
  // O texto vem dentro da notificação. Se não vier, busca no app.
  let veio = null;
  try { veio = e.data ? e.data.json() : null; } catch (x) { /* conteúdo que não dá para ler */ }
  if (veio && veio.titulo) a = veio;
  else try {
    const r = await fetch('/api/avisos', { credentials: 'same-origin' });
    if (r.ok) a = (await r.json()).avisos.find((x) => !x.lido) || a;
  } catch (x) { /* sem internet: mostra o texto padrão */ }
  await self.registration.showNotification(a.titulo, {
    body: a.texto, icon: '/icones/icone-192.png', badge: '/icones/selo-96.png', tag: a.link === 'chat' ? 'chat' : 'aviso-' + a.id, renotify: true, // as mensagens do chat ocupam uma notificação só
    requireInteraction: !!a.alarme, silent: false, vibrate: [400, 150, 400, 150, 800], data: a.link,
  });
  (await self.clients.matchAll({ type: 'window' })).forEach((c) => c.postMessage('aviso'));
})()));

// O navegador trocou o endereço do aparelho: registra o novo.
self.addEventListener('pushsubscriptionchange', (e) => e.waitUntil((async () => {
  const { chave } = await (await fetch('/api/push', { credentials: 'same-origin' })).json();
  const k = Uint8Array.from(atob(chave.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  const s = (await self.registration.pushManager.getSubscription()) || (await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: k })), j = s.toJSON();
  await fetch('/api/push', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Casa': '1' }, body: JSON.stringify({ endereco: s.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth }) });
})().catch(() => {}))); // se falhar, o app registra quando for aberto

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil((async () => {
    const [aberta] = await self.clients.matchAll({ type: 'window' });
    if (aberta) { await aberta.focus(); aberta.postMessage({ ir: e.notification.data }); } else await self.clients.openWindow('/#' + e.notification.data);
  })());
});
