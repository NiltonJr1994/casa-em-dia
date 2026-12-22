// Gastos individuais (pessoais e da empresa). Só a própria pessoa vê: nem o administrador tem acesso.
import { Erro, texto, centavos, data, periodo, categoria } from '../util.js';
import { anexoMeu } from './geral.js';

const ambito = (v, eu) => {
  if (v === 'pessoal') return v;
  if (v === 'empresa' && eu.autonomo) return v;
  throw new Erro('Ative "Sou autônomo" em Meu perfil para usar os gastos da empresa.', 403);
};
const achar = async (env, eu, id) => {
  const g = await env.DB.prepare('SELECT * FROM gastos WHERE id = ? AND usuario_id = ? AND excluido = 0').bind(id, eu.id).first();
  if (!g) throw new Erro('Gasto não encontrado.', 404);
  return g;
};

export default [
  ['GET', '/gastos', 'logado', async ({ env, eu, url }) => {
    const a = ambito(url.searchParams.get('ambito'), eu), [ini, fim] = periodo(url);
    const { results } = await env.DB.prepare('SELECT * FROM gastos WHERE usuario_id = ? AND ambito = ? AND data BETWEEN ? AND ? AND excluido = 0 ORDER BY pago, data DESC, id DESC').bind(eu.id, a, ini, fim).all();
    return { gastos: results };
  }],
  ['POST', '/gastos', 'logado', async ({ env, eu, corpo }) => {
    const a = ambito(corpo.ambito, eu), desc = texto(corpo.descricao, 'descrição', 80), cat = categoria(corpo.categoria, a);
    const valor = centavos(corpo.valor), d = data(corpo.data), anexo = await anexoMeu(env, eu, corpo.anexo_id, 0), ir = corpo.ir ? 1 : 0;
    let fixo = null;
    if (corpo.repetir) fixo = (await env.DB.prepare('INSERT INTO gastos_fixos (usuario_id, ambito, descricao, categoria, valor, dia, ir) VALUES (?,?,?,?,?,?,?)').bind(eu.id, a, desc, cat, valor, Number(d.slice(8)), ir).run()).meta.last_row_id;
    const r = await env.DB.prepare('INSERT INTO gastos (usuario_id, fixo_id, ambito, descricao, categoria, valor, data, mes, pago, ir, anexo_id) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
      .bind(eu.id, fixo, a, desc, cat, valor, d, d.slice(0, 7), corpo.pago ? 1 : 0, ir, anexo).run();
    return { id: r.meta.last_row_id };
  }],
  ['PUT', '/gastos/:id', 'logado', async ({ env, eu, id, corpo }) => {
    const g = await achar(env, eu, id), d = data(corpo.data), valor = centavos(corpo.valor), cat = categoria(corpo.categoria, g.ambito), desc = texto(corpo.descricao, 'descrição', 80);
    if (g.fixo_id && d.slice(0, 7) !== g.mes) throw new Erro('Este gasto se repete todo mês. A data precisa ficar no mesmo mês.');
    const anexo = corpo.anexo_id ? await anexoMeu(env, eu, corpo.anexo_id, 0) : g.anexo_id;
    await env.DB.prepare('UPDATE gastos SET descricao=?, categoria=?, valor=?, data=?, mes=?, pago=?, ir=?, anexo_id=? WHERE id=?').bind(desc, cat, valor, d, d.slice(0, 7), corpo.pago ? 1 : 0, corpo.ir ? 1 : 0, anexo, id).run();
    // Os próximos meses de um gasto fixo seguem o que foi alterado aqui.
    if (g.fixo_id) await env.DB.prepare('UPDATE gastos_fixos SET descricao=?, categoria=?, valor=?, ir=? WHERE id=?').bind(desc, cat, valor, corpo.ir ? 1 : 0, g.fixo_id).run();
  }],
  ['POST', '/gastos/:id/pago', 'logado', async ({ env, eu, id, corpo }) => {
    await achar(env, eu, id);
    await env.DB.prepare('UPDATE gastos SET pago = ? WHERE id = ?').bind(corpo.pago ? 1 : 0, id).run();
  }],
  ['DELETE', '/gastos/:id', 'logado', async ({ env, eu, id, corpo }) => {
    const g = await achar(env, eu, id);
    await env.DB.prepare('UPDATE gastos SET excluido = 1 WHERE id = ?').bind(id).run();
    if (corpo.parar && g.fixo_id) await env.DB.prepare('UPDATE gastos_fixos SET ativo = 0 WHERE id = ?').bind(g.fixo_id).run();
  }],
];
