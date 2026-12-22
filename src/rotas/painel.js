// Tela inicial (painel) e relatório por período.
import { Erro, periodo } from '../util.js';
import { hoje, diaDeReceber, somarMeses, dataNoMes } from '../datas.js';
import { rotinaSeFaltar } from '../rotina.js';
import { listarContas, conferirDivisao } from './contas.js';

export default [
  ['GET', '/painel', 'logado', async ({ env, eu }) => {
    await rotinaSeFaltar(env, eu);
    await conferirDivisao(env, eu.casa_id);
    const h = hoje(), m = h.slice(0, 7), adm = eu.papel === 'admin';
    const q = (sql, ...v) => env.DB.prepare(sql).bind(...v).all().then((r) => r.results);
    // O que EU pago: minha parte e as que assumi, juntas por conta.
    const abertas = await q(`SELECT c.id AS conta_id, c.descricao, c.categoria, c.vencimento, q.status, SUM(q.valor) AS valor, MAX(q.recusa) AS recusa, MAX(q.pago_em) AS pago_em,
      GROUP_CONCAT(CASE WHEN q.usuario_id <> ?1 THEN u.nome END, ', ') AS de_quem
      FROM cotas q JOIN contas c ON c.id = q.conta_id JOIN usuarios u ON u.id = q.usuario_id
      WHERE q.pagador_id = ?1 AND q.status <> 'pago' AND c.excluida = 0 GROUP BY c.id, q.status ORDER BY c.vencimento`, eu.id);
    const [meu] = await q("SELECT COALESCE(SUM(q.valor),0) AS total, COALESCE(SUM(CASE WHEN q.status = 'pago' THEN q.valor END),0) AS pago FROM cotas q JOIN contas c ON c.id = q.conta_id WHERE q.pagador_id = ? AND c.mes = ? AND c.excluida = 0", eu.id, m);
    // Minha parte que outra pessoa vai pagar (para eu saber que não preciso fazer nada).
    const assumidas = await q(`SELECT c.id AS conta_id, c.descricao, q.valor, g.nome AS pagador FROM cotas q JOIN contas c ON c.id = q.conta_id JOIN usuarios g ON g.id = q.pagador_id
      WHERE q.usuario_id = ?1 AND q.pagador_id <> ?1 AND q.status = 'pendente' AND c.excluida = 0 ORDER BY c.vencimento`, eu.id);
    const somas = await q('SELECT ambito, SUM(valor) AS total, SUM(CASE WHEN pago = 0 THEN valor ELSE 0 END) AS falta FROM gastos WHERE usuario_id = ? AND mes = ? AND excluido = 0 GROUP BY ambito', eu.id, m);
    const soma = (a) => somas.find((s) => s.ambito === a) || { total: 0, falta: 0 };
    let recebe = diaDeReceber(eu, m, eu.sabado_util);
    if (recebe < h) recebe = diaDeReceber(eu, somarMeses(m, 1), eu.sabado_util);
    return {
      hoje: h, recebe, abertas, assumidas, meu, pessoal: soma('pessoal'), empresa: soma('empresa'),
      contas: await listarContas(env, eu.casa_id, m + '-01', dataNoMes(m, 31)),
      // Todos veem quem ainda falta pagar; só o administrador confere e cobra.
      devendo: await q(`SELECT g.id, g.nome, SUM(q.valor) AS total, MIN(c.vencimento) AS desde FROM cotas q JOIN contas c ON c.id = q.conta_id JOIN usuarios g ON g.id = q.pagador_id
        WHERE c.casa_id = ? AND q.status = 'pendente' AND c.excluida = 0 AND g.ativo = 1 GROUP BY g.id ORDER BY desde, total DESC`, eu.casa_id),
      conferir: adm ? await q(`SELECT c.id AS conta_id, c.descricao, q.pagador_id, g.nome, SUM(q.valor) AS valor, MAX(q.pago_em) AS pago_em, MAX(q.anexo_id) AS anexo_id FROM cotas q
        JOIN contas c ON c.id = q.conta_id JOIN usuarios g ON g.id = q.pagador_id WHERE c.casa_id = ? AND q.status = 'informado' AND c.excluida = 0 GROUP BY c.id, q.pagador_id ORDER BY pago_em`, eu.casa_id) : [],
      pedidos: adm ? await q('SELECT id, nome, criado_em FROM usuarios WHERE casa_id = ? AND pendente = 1 ORDER BY id', eu.casa_id) : [],
      semValor: adm ? await q('SELECT id, descricao, vencimento FROM contas WHERE casa_id = ? AND valor IS NULL AND excluida = 0 ORDER BY vencimento', eu.casa_id) : [],
    };
  }],

  // tipo: casa (total da casa), minhas (o que eu paguei das contas da casa), pessoal ou empresa
  ['GET', '/relatorio', 'logado', async ({ env, eu, url }) => {
    const tipo = url.searchParams.get('tipo'), entre = periodo(url);
    let sql, v;
    if (tipo === 'casa') { sql = 'SELECT id, descricao, categoria, valor, vencimento AS data, quitada_em IS NOT NULL AS pago, 0 AS ir, COALESCE(quitada_anexo_id, anexo_id) AS anexo_id FROM contas WHERE casa_id = ? AND vencimento BETWEEN ? AND ? AND excluida = 0 AND valor IS NOT NULL ORDER BY vencimento'; v = [eu.casa_id, ...entre]; }
    else if (tipo === 'minhas') { sql = "SELECT q.id, c.descricao || CASE WHEN q.usuario_id <> q.pagador_id THEN ' (parte de ' || u.nome || ')' ELSE '' END AS descricao, c.categoria, q.valor, COALESCE(q.pago_em, c.vencimento) AS data, q.status = 'pago' AS pago, 0 AS ir, q.anexo_id FROM cotas q JOIN contas c ON c.id = q.conta_id JOIN usuarios u ON u.id = q.usuario_id WHERE q.pagador_id = ? AND c.vencimento BETWEEN ? AND ? AND c.excluida = 0 ORDER BY data"; v = [eu.id, ...entre]; }
    else if (tipo === 'pessoal' || (tipo === 'empresa' && eu.autonomo)) { sql = 'SELECT id, descricao, categoria, valor, data, pago, ir, anexo_id FROM gastos WHERE usuario_id = ? AND ambito = ? AND data BETWEEN ? AND ? AND excluido = 0 ORDER BY data'; v = [eu.id, tipo, ...entre]; }
    else throw new Erro('Relatório não encontrado.', 404);
    return { itens: (await env.DB.prepare(sql).bind(...v).all()).results };
  }],
];
