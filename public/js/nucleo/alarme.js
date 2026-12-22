// Som alto dos lembretes e notificações.
// Com o app aberto, toca até a pessoa responder. Com o app fechado, quem toca é a notificação do celular.
import { api, estado, html, acoes, abrir, fechar, guardar, recarregar, carregarFotos } from './base.js';

let som = null, repete = null;
function apitar() {
  const C = window.AudioContext || window.webkitAudioContext;
  if (!C) return;
  som = som || new C();
  if (som.resume) som.resume();
  const t0 = som.currentTime + 0.05;
  // Duas notas agudas alternadas: é a faixa que o alto-falante do celular toca mais alto.
  for (let i = 0; i < 6; i++) {
    const o = som.createOscillator(), g = som.createGain(), t = t0 + i * 0.22;
    o.type = 'square'; o.frequency.value = i % 2 ? 1320 : 990;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.9, t + 0.01); g.gain.setValueAtTime(0.9, t + 0.16); g.gain.linearRampToValueAtTime(0, t + 0.2);
    o.connect(g); g.connect(som.destination); o.start(t); o.stop(t + 0.21);
  }
  if (navigator.vibrate) navigator.vibrate([400, 150, 400, 150, 400]);
}
export function tocar(aviso) {
  parar();
  abrir(aviso.titulo, html`<div class="alarme"><p>${aviso.texto}</p><div class="botoes"><button data-a="alarmeVer" data-l="${aviso.link}">Ver agora</button><button class="leve" data-a="alarmeParar">Parar o som</button></div></div>`);
  let n = 0;
  apitar();
  repete = setInterval(() => { if (++n > 12 || !document.querySelector('.alarme')) parar(); else apitar(); }, 2200);
}
function parar() { clearInterval(repete); if (navigator.vibrate) navigator.vibrate(0); }
acoes.alarmeParar = () => { parar(); fechar(); };
acoes.alarmeVer = (b) => { parar(); fechar(); location.hash = b.dataset.l; };

function numero(seletor, n) { const e = document.querySelector(seletor); if (e) { e.textContent = n; e.hidden = !n; } }
export async function conferirAvisos() {
  if (!estado.eu) return;
  const r = await api('GET', '/avisos'), noChat = !!document.getElementById('chat-lista');
  estado.naoLidos = r.avisos.filter((a) => !a.lido && !(noChat && a.link === 'chat')).length;
  estado.chat = noChat ? 0 : r.chat;
  // foto nova de alguém da casa: atualiza a tela, menos se a pessoa estiver preenchendo algo
  if (await carregarFotos(r.fotos) && !document.querySelector('.caixa, form[data-f]')) recarregar();
  numero('.sino i', estado.naoLidos); numero('.menu .n-chat', estado.chat);
  const total = estado.naoLidos + estado.chat;
  if (navigator.setAppBadge) (total ? navigator.setAppBadge(total) : navigator.clearAppBadge()).catch(() => {});
  const chave = 'tocado.' + estado.eu.id, ultimo = +(guardar(chave) || 0), novo = r.avisos.find((a) => a.alarme && !a.lido && a.id > ultimo);
  if (!novo) return;
  guardar(chave, String(novo.id));
  if (!window.CASA_DEMO && guardar('som') !== 'nao' && !document.querySelector('.caixa form')) tocar(novo);
}

// ---- notificações com o app fechado ----
const temPush = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
export async function situacaoPush() {
  if (window.CASA_DEMO) return 'demo';
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (apple && !navigator.standalone) return 'instalar-iphone';
  if (!window.isSecureContext) return 'sem-https';
  if (!temPush()) return 'sem-suporte';
  if (Notification.permission === 'denied') return 'bloqueada';
  const r = await navigator.serviceWorker.getRegistration();
  return r && (await r.pushManager.getSubscription()) ? 'ligada' : 'desligada';
}
acoes.ligarPush = async () => {
  if ((await Notification.requestPermission()) !== 'granted') throw new Error('Você precisa permitir as notificações nas configurações do aparelho.');
  const r = await navigator.serviceWorker.ready, { chave } = await api('GET', '/push');
  const k = Uint8Array.from(atob(chave.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  const s = await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: k });
  await api('POST', '/push', { endereco: s.endpoint });
  await api('POST', '/push/teste');
  recarregar();
};
export async function desligarPush() {
  if (!temPush()) return;
  const r = await navigator.serviceWorker.getRegistration(), s = r && (await r.pushManager.getSubscription());
  if (s) { await api('POST', '/push/remover', { endereco: s.endpoint }).catch(() => {}); await s.unsubscribe(); }
}
acoes.desligarPush = async () => { await desligarPush(); recarregar(); };
acoes.testarSom = () => tocar({ titulo: 'Teste do som', texto: 'É assim que o lembrete toca com o app aberto. Aumente o volume do aparelho se precisar.', link: location.hash.slice(1) || 'inicio' });
export const textoPush = {
  ligada: 'As notificações estão ligadas neste aparelho.', desligada: 'Ligue para receber os lembretes mesmo com o app fechado.',
  bloqueada: 'As notificações estão bloqueadas. Libere nas configurações do navegador ou do aparelho.', 'sem-suporte': 'Este navegador não recebe notificações. Use o Chrome atualizado.',
  'sem-https': 'As notificações só funcionam no endereço publicado na internet (https).', demo: 'Na demonstração, só o som com o app aberto funciona.',
  'instalar-iphone': 'No iPhone, primeiro instale o app: no Safari, toque em Compartilhar e em "Adicionar à Tela de Início". Depois abra pelo ícone e ligue as notificações.',
};
