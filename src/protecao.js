// Proteções contra abuso: limite de pedidos por endereço (IP), tamanho máximo e origem dos pedidos.
import { Erro } from './util.js';

// Os limites em si ficam no wrangler.jsonc ("ratelimits"):
//   geral  = todos os pedidos da API vindos do mesmo IP
//   acesso = tentativas de entrar, pedir acesso, criar senha (onde alguém tentaria adivinhar senhas)
const LIMITES = { geral: 'LIMITE_GERAL', acesso: 'LIMITE_ACESSO' };

export async function limitar(env, req, tipo) {
  const contador = env[LIMITES[tipo]];
  if (!contador || env.SEM_LIMITE === '1') return; // SEM_LIMITE existe só para o teste automático
  const ip = req.headers.get('CF-Connecting-IP') || 'local';
  const { success } = await contador.limit({ key: tipo + ':' + ip });
  if (!success) throw new Erro('Muitos pedidos em pouco tempo. Espere um minuto e tente de novo.', 429);
}

// Outro site não pode fazer pedidos em nome de quem está logado.
export function conferirOrigem(req, url) {
  if (req.headers.get('X-Casa') !== '1') throw new Erro('Pedido inválido.', 403);
  const origem = req.headers.get('Origin');
  if (origem && origem !== url.origin) throw new Erro('Pedido inválido.', 403);
}

const MAXIMO = 2000000; // 2 MB: cabe um comprovante de 1,2 MB e nada muito maior que isso
export async function lerCorpo(req) {
  if (Number(req.headers.get('Content-Length') || 0) > MAXIMO) throw new Erro('O arquivo ou texto enviado é grande demais.', 413);
  const texto = await req.text();
  if (texto.length > MAXIMO) throw new Erro('O arquivo ou texto enviado é grande demais.', 413);
  try { const d = JSON.parse(texto || '{}'); return d && typeof d === 'object' && !Array.isArray(d) ? d : {}; } catch (e) { return {}; }
}

// Código curto, sem letras e números que se confundem (0/O, 1/I).
export function novoCodigo(tamanho = 6) {
  const letras = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return [...crypto.getRandomValues(new Uint8Array(tamanho))].map((n) => letras[n % letras.length]).join('');
}
