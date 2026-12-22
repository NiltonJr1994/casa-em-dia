// Avisos dentro do app + notificação no celular (Web Push).
// O push vai "vazio": ao receber, o aparelho busca o texto aqui com a sessão da pessoa.
// Assim nenhum valor passa pelos servidores do Google ou da Apple.
import { agora } from './util.js';

const b64 = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const HOSTS_PUSH = /(^|\.)(googleapis\.com|push\.apple\.com|mozilla\.com|notify\.windows\.com)$/;

export function enderecoPushValido(e) {
  try { const u = new URL(e); return u.protocol === 'https:' && HOSTS_PUSH.test(u.hostname) && e.length < 1000; } catch { return false; }
}

// As chaves do push são criadas sozinhas na primeira vez.
async function chaves(env) {
  const ler = () => env.DB.prepare("SELECT valor FROM config WHERE chave = 'vapid'").first();
  let c = await ler();
  if (!c) {
    const par = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    const v = JSON.stringify({ publica: b64(await crypto.subtle.exportKey('raw', par.publicKey)), privada: await crypto.subtle.exportKey('jwk', par.privateKey) });
    await env.DB.prepare("INSERT OR IGNORE INTO config (chave, valor) VALUES ('vapid', ?)").bind(v).run();
    c = await ler();
  }
  return JSON.parse(c.valor);
}
export const chavePublica = async (env) => (await chaves(env)).publica;

async function enviarPush(env, usuarioId) {
  const { results } = await env.DB.prepare('SELECT * FROM aparelhos WHERE usuario_id = ?').bind(usuarioId).all();
  if (!results.length) return 0;
  const { publica, privada } = await chaves(env);
  const k = await crypto.subtle.importKey('jwk', privada, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const cod = new TextEncoder();
  let enviados = 0;
  for (const a of results) {
    const corpo = b64(cod.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' }))) + '.' + b64(cod.encode(JSON.stringify({
      aud: new URL(a.endereco).origin, exp: Math.floor(Date.now() / 1000) + 43200, sub: env.CONTATO || 'mailto:contato@njsoftwares.com.br',
    })));
    const ass = b64(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, k, cod.encode(corpo)));
    try {
      const r = await fetch(a.endereco, { method: 'POST', headers: { Authorization: `vapid t=${corpo}.${ass}, k=${publica}`, TTL: '43200', Urgency: 'high' } });
      if (r.ok) enviados++;
      if (r.status === 404 || r.status === 410) await env.DB.prepare('DELETE FROM aparelhos WHERE id = ?').bind(a.id).run();
    } catch (e) { console.error('push', e); }
  }
  return enviados;
}

// Cria o aviso. Se já existir um com a mesma "chave", não repete.
export async function avisar(env, usuarioId, { titulo, texto, link = 'inicio', alarme = 0, chave = null }) {
  const r = await env.DB.prepare('INSERT OR IGNORE INTO avisos (usuario_id, chave, alarme, titulo, texto, link, criado_em) VALUES (?,?,?,?,?,?,?)')
    .bind(usuarioId, chave, alarme, titulo, texto, link, agora()).run();
  if (!r.meta.changes) return { novo: false, aparelhos: 0 };
  return { novo: true, aparelhos: env.demo ? 0 : await enviarPush(env, usuarioId) };
}

// Mensagem do chat: toda mensagem gera notificação, como nos apps de conversa.
// Fica um aviso só por pessoa (sempre o da última mensagem), para não encher a lista de avisos.
export async function avisarChat(env, usuarioId, titulo, texto) {
  const chave = 'chat:' + usuarioId;
  await env.DB.batch([
    env.DB.prepare('DELETE FROM avisos WHERE chave = ?').bind(chave),
    env.DB.prepare("INSERT INTO avisos (usuario_id, chave, alarme, titulo, texto, link, criado_em) VALUES (?,?,0,?,?,'chat',?)").bind(usuarioId, chave, titulo, texto, agora()),
  ]);
  return env.demo ? 0 : enviarPush(env, usuarioId);
}

export async function avisarAdmins(env, casaId, aviso, menos = 0) {
  const { results } = await env.DB.prepare("SELECT id FROM usuarios WHERE casa_id = ? AND papel = 'admin' AND ativo = 1 AND id <> ?").bind(casaId, menos).all();
  for (const a of results) await avisar(env, a.id, { ...aviso, chave: aviso.chave ? aviso.chave + ':' + a.id : null });
}
