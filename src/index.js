// Entrada do servidor. Cada endereço da API está em uma das "rotas" abaixo.
import { json, Erro } from './util.js';
import { usuarioDaSessao } from './seguranca.js';
import { rotinaGeral } from './rotina.js';
import { limitar, conferirOrigem, lerCorpo } from './protecao.js';
import acesso from './rotas/acesso.js';
import moradores from './rotas/moradores.js';
import contas from './rotas/contas.js';
import gastos from './rotas/gastos.js';
import painel from './rotas/painel.js';
import geral from './rotas/geral.js';
import chat from './rotas/chat.js';

// Cada rota: [método, endereço, quem pode, função, limite]. Quem pode: 'livre', 'logado' ou 'admin'.
// limite 'acesso' = rota onde alguém tentaria adivinhar senhas; tem um limite por IP bem mais baixo.
const rotas = [...acesso, ...moradores, ...contas, ...gastos, ...painel, ...geral, ...chat].map(([metodo, caminho, quem, fn, limite]) => ({
  metodo, quem, fn, limite, expr: new RegExp('^/api' + caminho.replace(/:id/g, '(\\d+)') + '$'),
}));

export async function tratar(req, env, ctx) {
  const url = new URL(req.url);
  try {
    await limitar(env, req, 'geral');
    for (const r of rotas) {
      if (r.metodo !== req.method) continue;
      const m = r.expr.exec(url.pathname);
      if (!m) continue;
      if (r.limite) await limitar(env, req, r.limite);
      let corpo = {};
      if (req.method !== 'GET') { conferirOrigem(req, url); corpo = await lerCorpo(req); }
      const eu = r.quem === 'livre' ? null : await usuarioDaSessao(req, env);
      if (r.quem !== 'livre' && !eu) throw new Erro('Entre de novo para continuar.', 401);
      if (r.quem === 'admin' && eu.papel !== 'admin') throw new Erro('Só o administrador pode fazer isso.', 403);
      const saida = await r.fn({ req, env, ctx, url, corpo, eu, id: m[1] ? Number(m[1]) : null });
      return saida instanceof Response ? saida : json(saida || { ok: true });
    }
    throw new Erro('Endereço não encontrado.', 404);
  } catch (e) {
    if (e instanceof Erro) return json({ erro: e.message }, e.status);
    console.error(e);
    return json({ erro: 'Algo deu errado aqui. Tente de novo em instantes.' }, 500);
  }
}

export default {
  async fetch(req, env, ctx) {
    if (new URL(req.url).pathname.startsWith('/api/')) return tratar(req, env, ctx);
    return env.ASSETS.fetch(req);
  },
  async scheduled(evento, env, ctx) {
    ctx.waitUntil(rotinaGeral(env, new Date(evento.scheduledTime).getUTCHours() >= 18 ? 'noite' : 'dia'));
  },
};
