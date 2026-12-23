// Avisos dentro do app + notificação no celular (Web Push).
// O envio em si (cifrado) está em push.js.
import { agora } from './util.js';
import { b64, enviarPara } from './push.js';

const HOSTS_PUSH = /(^|\.)(googleapis\.com|jmt17\.google\.com|push\.apple\.com|mozilla\.com|notify\.windows\.com)$/;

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

// Envia para todos os aparelhos da pessoa. Devolve quantos aceitaram.
async function enviarPush(env, usuarioId, aviso) {
  const { results } = await env.DB.prepare('SELECT * FROM aparelhos WHERE usuario_id = ? AND COALESCE(ultimo_status, 0) NOT IN (404, 410)').bind(usuarioId).all();
  if (!results.length) return 0;
  const vapid = await chaves(env), contato = env.CONTATO || 'mailto:contato@njsoftwares.com.br';
  const status = await Promise.all(results.map((a) => enviarPara(a, vapid, contato, aviso).catch((e) => { console.error('push', e); return 0; })));
  // 404 ou 410 = endereço que não existe mais: para de enviar, e o app faz um registro novo quando a pessoa abrir.
  await env.DB.batch(results.map((a, i) => env.DB.prepare('UPDATE aparelhos SET ultimo_status = ?, ultimo_em = ? WHERE id = ?').bind(status[i], agora(), a.id)));
  return status.filter((x) => x >= 200 && x < 300).length;
}

// Cria o aviso. Se já existir um com a mesma "chave", não repete.
export async function avisar(env, usuarioId, { titulo, texto, link = 'inicio', alarme = 0, chave = null }) {
  const r = await env.DB.prepare('INSERT OR IGNORE INTO avisos (usuario_id, chave, alarme, titulo, texto, link, criado_em) VALUES (?,?,?,?,?,?,?)')
    .bind(usuarioId, chave, alarme, titulo, texto, link, agora()).run();
  if (!r.meta.changes) return { novo: false, aparelhos: 0 };
  return { novo: true, aparelhos: env.demo ? 0 : await enviarPush(env, usuarioId, { id: r.meta.last_row_id, titulo, texto, link, alarme }) };
}

// Mensagem do chat: toda mensagem gera notificação, como nos apps de conversa.
// Fica um aviso só por pessoa (sempre o da última mensagem), para não encher a lista de avisos.
export async function avisarChat(env, usuarioId, titulo, texto) {
  const chave = 'chat:' + usuarioId;
  const [, r] = await env.DB.batch([
    env.DB.prepare('DELETE FROM avisos WHERE chave = ?').bind(chave),
    env.DB.prepare("INSERT INTO avisos (usuario_id, chave, alarme, titulo, texto, link, criado_em) VALUES (?,?,0,?,?,'chat',?)").bind(usuarioId, chave, titulo, texto, agora()),
  ]);
  return env.demo ? 0 : enviarPush(env, usuarioId, { id: r.meta.last_row_id, titulo, texto, link: 'chat', alarme: 0 });
}

export async function avisarAdmins(env, casaId, aviso, menos = 0) {
  const { results } = await env.DB.prepare("SELECT id FROM usuarios WHERE casa_id = ? AND papel = 'admin' AND ativo = 1 AND id <> ?").bind(casaId, menos).all();
  for (const a of results) await avisar(env, a.id, { ...aviso, chave: aviso.chave ? aviso.chave + ':' + a.id : null });
}
