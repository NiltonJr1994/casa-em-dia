// Chat da casa. As telas perguntam por novidades a cada poucos segundos.
// Uma mensagem pode citar um pagamento (conta + quem pagou); o cartão mostra a situação atual dele.
import { Erro, texto, agora, primeiro } from '../util.js';
import { avisarChat } from '../avisos.js';

const CAMPOS = 'm.id, m.usuario_id, u.nome, m.texto, m.automatica, m.apagada, m.criado_em, m.cita_conta_id, m.cita_pagador_id';

// Situação de um pagamento: tudo que a pessoa paga naquela conta.
const SQL_PAGAMENTO = `SELECT c.id AS conta_id, c.descricao, q.pagador_id, g.nome AS pagador, SUM(q.valor) AS valor, COUNT(*) AS partes, MAX(q.pago_em) AS pago_em, MAX(q.anexo_id) AS anexo_id,
  CASE WHEN SUM(q.status = 'pendente') > 0 THEN 'pendente' WHEN SUM(q.status = 'informado') > 0 THEN 'informado' ELSE 'pago' END AS status
  FROM cotas q JOIN contas c ON c.id = q.conta_id JOIN usuarios g ON g.id = q.pagador_id WHERE c.casa_id = ? AND c.excluida = 0`;

async function comCitacoes(env, casaId, msgs) {
  const guardado = new Map();
  for (const m of msgs) {
    if (m.apagada) { m.texto = ''; m.cita_conta_id = null; }
    if (!m.cita_conta_id) continue;
    const k = m.cita_conta_id + ':' + m.cita_pagador_id;
    if (!guardado.has(k)) guardado.set(k, await env.DB.prepare(SQL_PAGAMENTO + ' AND c.id = ? AND q.pagador_id = ? GROUP BY c.id, q.pagador_id').bind(casaId, m.cita_conta_id, m.cita_pagador_id).first());
    m.cita = guardado.get(k) || { removido: 1 };
  }
  return msgs;
}

export default [
  // ?depois=ID traz só o que chegou depois; sem nada, traz as 50 últimas; ?antes=ID traz as 50 anteriores.
  ['GET', '/chat', 'logado', async ({ env, eu, url }) => {
    const depois = Number(url.searchParams.get('depois')) || 0, antes = Number(url.searchParams.get('antes')) || 0;
    const base = `SELECT ${CAMPOS} FROM mensagens m JOIN usuarios u ON u.id = m.usuario_id WHERE m.casa_id = ?`;
    let msgs;
    if (url.searchParams.has('depois')) msgs = (await env.DB.prepare(base + ' AND m.id > ? ORDER BY m.id LIMIT 100').bind(eu.casa_id, depois).all()).results;
    else msgs = (await env.DB.prepare(base + ' AND m.id < ? ORDER BY m.id DESC LIMIT 50').bind(eu.casa_id, antes || 9e15).all()).results.reverse();
    if (!antes) {
      // Quem abriu o chat já viu tudo: zera o contador e os avisos de mensagem nova.
      await env.DB.batch([
        env.DB.prepare('INSERT INTO chat_lido (usuario_id, ultima, visto_em) VALUES (?1, (SELECT COALESCE(MAX(id), 0) FROM mensagens WHERE casa_id = ?2), ?3) ON CONFLICT(usuario_id) DO UPDATE SET ultima = excluded.ultima, visto_em = excluded.visto_em').bind(eu.id, eu.casa_id, Date.now()),
        env.DB.prepare("UPDATE avisos SET lido = 1 WHERE usuario_id = ? AND link = 'chat' AND lido = 0").bind(eu.id),
      ]);
    }
    return { mensagens: await comCitacoes(env, eu.casa_id, msgs), tem_mais: !url.searchParams.has('depois') && msgs.length === 50 };
  }],

  ['POST', '/chat', 'logado', async ({ env, eu, corpo, ctx }) => {
    const t = texto(corpo.texto, 'mensagem', 1000, false), conta = Number(corpo.cita_conta_id) || null, pagador = conta ? Number(corpo.cita_pagador_id) || null : null;
    if (!t && !conta) throw new Erro('Escreva uma mensagem.');
    // Freio contra enxurrada: no máximo 20 mensagens por minuto por pessoa.
    const recentes = await env.DB.prepare('SELECT COUNT(*) AS n FROM mensagens WHERE usuario_id = ? AND criado_em > ?').bind(eu.id, new Date(Date.now() - 60000).toISOString()).first();
    if (recentes.n >= 20) throw new Erro('Muitas mensagens seguidas. Espere um minuto.', 429);
    if (conta && !(await env.DB.prepare(SQL_PAGAMENTO + ' AND c.id = ? AND q.pagador_id = ? GROUP BY c.id, q.pagador_id').bind(eu.casa_id, conta, pagador).first())) throw new Erro('Pagamento não encontrado.');
    const r = await env.DB.prepare('INSERT INTO mensagens (casa_id, usuario_id, texto, cita_conta_id, cita_pagador_id, criado_em) VALUES (?,?,?,?,?,?)').bind(eu.casa_id, eu.id, t, conta, pagador, agora()).run();
    // Notificação para os outros a cada mensagem, menos para quem está com o chat aberto agora (viu nos últimos 20 segundos).
    const { results } = await env.DB.prepare('SELECT u.id, COALESCE(l.visto_em, 0) AS visto_em FROM usuarios u LEFT JOIN chat_lido l ON l.usuario_id = u.id WHERE u.casa_id = ? AND u.ativo = 1 AND u.id <> ?').bind(eu.casa_id, eu.id).all();
    const tarefa = async () => { for (const u of results) if (u.visto_em < Date.now() - 20000) await avisarChat(env, u.id, `${primeiro(eu.nome)} no chat da casa`, t ? t.slice(0, 120) : 'Citou um pagamento.').catch((e) => console.error('aviso do chat', e)); };
    if (ctx && ctx.waitUntil) ctx.waitUntil(tarefa()); else await tarefa(); // quem escreveu não espera o envio das notificações
    return { id: r.meta.last_row_id };
  }],

  ['DELETE', '/chat/:id', 'logado', async ({ env, eu, id }) => {
    const m = await env.DB.prepare('SELECT usuario_id FROM mensagens WHERE id = ? AND casa_id = ? AND apagada = 0').bind(id, eu.casa_id).first();
    if (!m) throw new Erro('Mensagem não encontrada.', 404);
    if (m.usuario_id !== eu.id && eu.papel !== 'admin') throw new Erro('Só quem escreveu pode apagar.', 403);
    await env.DB.prepare('UPDATE mensagens SET apagada = 1 WHERE id = ?').bind(id).run();
  }],

  // Pagamentos recentes, para a pessoa escolher qual quer citar na conversa.
  ['GET', '/chat/pagamentos', 'logado', async ({ env, eu }) => ({
    pagamentos: (await env.DB.prepare(SQL_PAGAMENTO + " AND q.status <> 'pendente' GROUP BY c.id, q.pagador_id ORDER BY pago_em DESC, c.id DESC LIMIT 20").bind(eu.casa_id).all()).results,
  })],
];
