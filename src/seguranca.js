// Senhas, sessões e links de "criar nova senha".
import { Erro } from './util.js';

const cod = new TextEncoder();
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
const deHex = (h) => new Uint8Array(h.match(/../g).map((x) => parseInt(x, 16)));

// O plano grátis da Cloudflare dá pouco processamento por acesso, por isso 25 mil voltas.
// Em plano pago, aumente até 100000 (máximo da Cloudflare). Senhas antigas são atualizadas no próximo login.
const VOLTAS = 25000;
const DIAS_SESSAO = 60;

async function derivar(senha, sal, voltas) {
  const k = await crypto.subtle.importKey('raw', cod.encode(senha), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: voltas }, k, 256));
}

export async function criarHash(senha) {
  if (typeof senha !== 'string' || senha.length < 8) throw new Erro('A senha precisa ter pelo menos 8 caracteres.');
  if (senha.length > 200) throw new Erro('Essa senha é grande demais.');
  const sal = crypto.getRandomValues(new Uint8Array(16));
  return `${VOLTAS}:${hex(sal)}:${await derivar(senha, sal, VOLTAS)}`;
}

export async function conferirSenha(senha, guardada) {
  const [voltas, sal, certo] = (guardada || `${VOLTAS}:${'00'.repeat(16)}:${'00'.repeat(32)}`).split(':');
  const feito = await derivar(String(senha || '').slice(0, 200), deHex(sal), +voltas);
  let dif = 0;
  for (let i = 0; i < certo.length; i++) dif |= certo.charCodeAt(i) ^ feito.charCodeAt(i);
  return { certa: dif === 0 && !!guardada, antiga: +voltas < VOLTAS };
}

export const novoToken = () => hex(crypto.getRandomValues(new Uint8Array(32)));
// No banco fica só o "resumo" do token: quem ler o banco não consegue entrar com ele.
export const resumo = async (t) => hex(await crypto.subtle.digest('SHA-256', cod.encode(t)));

export function lerToken(req, env) {
  if (env.demo) return env.demo.token || '';
  const m = new RegExp('(?:^|;\\s*)' + nomeDoBiscoito(req) + '=([0-9a-f]{64})').exec(req.headers.get('Cookie') || '');
  return m ? m[1] : '';
}

export async function abrirSessao(req, env, usuarioId) {
  const token = novoToken();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sessoes WHERE expira < ?').bind(Date.now()),
    env.DB.prepare('INSERT INTO sessoes (token, usuario_id, expira) VALUES (?,?,?)').bind(await resumo(token), usuarioId, Date.now() + DIAS_SESSAO * 864e5),
  ]);
  if (env.demo) { env.demo.token = token; return {}; }
  return { 'Set-Cookie': biscoito(req, token, DIAS_SESSAO * 86400) };
}

// Na internet (https) o nome começa com __Host-: o navegador só aceita esse biscoito do próprio site, com conexão segura.
// HttpOnly = nenhum script lê. SameSite=Strict = nunca é enviado a pedido de outro site.
const naInternet = (req) => new URL(req.url).protocol === 'https:';
const nomeDoBiscoito = (req) => (naInternet(req) ? '__Host-casa' : 'casa_sessao');
export function biscoito(req, token, segundos) {
  return `${nomeDoBiscoito(req)}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${segundos}${naInternet(req) ? '; Secure' : ''}`;
}

export async function usuarioDaSessao(req, env) {
  const token = lerToken(req, env);
  if (!token) return null;
  return env.DB.prepare(`SELECT u.*, c.nome AS casa_nome, c.sabado_util, c.codigo AS casa_codigo, c.moradores AS casa_moradores, c.lembra_salario, c.lembra_antes, c.lembra_dia, c.lembra_atraso, c.lembra_vezes FROM sessoes s
    JOIN usuarios u ON u.id = s.usuario_id JOIN casas c ON c.id = u.casa_id
    WHERE s.token = ? AND s.expira > ? AND u.ativo = 1`).bind(await resumo(token), Date.now()).first();
}

export async function criarLinkSenha(env, usuarioId, horas) {
  const token = novoToken();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM links_senha WHERE usuario_id = ? OR expira < ?').bind(usuarioId, Date.now()),
    env.DB.prepare('INSERT INTO links_senha (token, usuario_id, expira) VALUES (?,?,?)').bind(await resumo(token), usuarioId, Date.now() + horas * 36e5),
  ]);
  return token;
}
