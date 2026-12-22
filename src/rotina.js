// Rotina diária: cria as contas fixas do mês e manda os lembretes (para quem vai pagar cada parte).
// Roda às 8h e às 18h na Cloudflare, e também quando alguém abre o app (sem repetir nada).
import { hoje, somarDias, somarMeses, diasEntre, dataNoMes, diaDeReceber, br } from './datas.js';
import { avisar, avisarAdmins } from './avisos.js';
import { agora, reais } from './util.js';
import { dividirConta, conferirDivisao } from './rotas/contas.js';
import { lembretesDe } from './fotos.js';

// Cada repetição começa no mês da primeira conta (ou gasto): nunca cria nada para um mês anterior.
async function criarFixas(env, casaId, m) {
  const { results } = await env.DB.prepare(`SELECT f.* FROM contas_fixas f WHERE f.casa_id = ?1 AND f.ativo = 1
    AND NOT EXISTS (SELECT 1 FROM contas c WHERE c.fixa_id = f.id AND c.mes = ?2)
    AND COALESCE((SELECT MIN(c.mes) FROM contas c WHERE c.fixa_id = f.id), ?2) <= ?2`).bind(casaId, m).all();
  for (const f of results) {
    const r = await env.DB.prepare(`INSERT OR IGNORE INTO contas (casa_id, fixa_id, descricao, categoria, valor, vencimento, mes, pix_id, pessoas, criado_em)
      VALUES (?,?,?,?,?,?,?,?,?,?)`).bind(casaId, f.id, f.descricao, f.categoria, f.valor, dataNoMes(m, f.dia), m, f.pix_id, f.pessoas, agora()).run();
    if (r.meta.changes && f.valor) await dividirConta(env, casaId, r.meta.last_row_id, f.valor, f.pessoas);
  }
  const { results: gastos } = await env.DB.prepare(`SELECT f.* FROM gastos_fixos f JOIN usuarios u ON u.id = f.usuario_id WHERE u.casa_id = ?1 AND u.ativo = 1 AND f.ativo = 1
    AND NOT EXISTS (SELECT 1 FROM gastos g WHERE g.fixo_id = f.id AND g.mes = ?2)
    AND COALESCE((SELECT MIN(g.mes) FROM gastos g WHERE g.fixo_id = f.id), ?2) <= ?2`).bind(casaId, m).all();
  if (gastos.length) await env.DB.batch(gastos.map((f) => env.DB.prepare(`INSERT OR IGNORE INTO gastos (usuario_id, fixo_id, ambito, descricao, categoria, valor, data, mes, pago, ir)
      VALUES (?,?,?,?,?,?,?,?,0,?)`).bind(f.usuario_id, f.id, f.ambito, f.descricao, f.categoria, f.valor, dataNoMes(m, f.dia), m, f.ir)));
}

const quando = (d, h) => {
  const n = diasEntre(h, d);
  if (n < 0) return n === -1 ? 'venceu ontem' : `atrasada há ${-n} dias`;
  return n === 0 ? 'vence hoje' : n === 1 ? 'vence amanhã' : 'vence dia ' + br(d);
};

export async function rotinaDaCasa(env, casa, periodo = 'dia') {
  const h = hoje(), m = h.slice(0, 7);
  await criarFixas(env, casa.id, m);
  if (Number(h.slice(8)) >= 25) await criarFixas(env, casa.id, somarMeses(m, 1));

  // Antes dos lembretes, para o valor avisado já sair certo.
  await conferirDivisao(env, casa.id);
  const { results } = await env.DB.prepare(`SELECT SUM(q.valor) AS valor, c.descricao, c.vencimento, u.id, u.recebe_tipo, u.recebe_dia FROM cotas q
    JOIN contas c ON c.id = q.conta_id JOIN usuarios u ON u.id = q.pagador_id
    WHERE c.casa_id = ? AND c.excluida = 0 AND q.status = 'pendente' AND u.ativo = 1 GROUP BY c.id, u.id ORDER BY c.vencimento`).bind(casa.id).all();
  const porPessoa = new Map(), regra = lembretesDe(casa);
  for (const q of results) porPessoa.set(q.id, [...(porPessoa.get(q.id) || []), q]);
  for (const [id, cotas] of porPessoa) {
    const recebeHoje = !!regra.salario && diaDeReceber(cotas[0], m, casa.sabado_util) === h;
    // Regras da casa: dias antes do vencimento, no dia, e de quantos em quantos dias depois de vencer.
    const perto = (q) => { const n = diasEntre(h, q.vencimento); return n > 0 ? regra.antes.includes(n) : n === 0 ? !!regra.dia : regra.atraso > 0 && (-n - 1) % regra.atraso === 0; };
    if (!recebeHoje && !cotas.some(perto)) continue;
    // À noite só insiste no que vence hoje ou já venceu, e só se a casa pediu dois lembretes por dia.
    if (periodo === 'noite' && (regra.vezes < 2 || !cotas.some((q) => q.vencimento <= h && perto(q)))) continue;
    const lista = recebeHoje ? cotas : cotas.filter((q) => q.vencimento <= somarDias(h, Math.max(0, ...regra.antes)));
    const total = reais(lista.reduce((s, q) => s + q.valor, 0));
    await avisar(env, id, {
      chave: `lembrete:${id}:${h}:${periodo}`, alarme: 1, link: 'inicio',
      titulo: recebeHoje ? `Dia de pagamento: separe ${total}` : `Falta pagar ${total}`,
      texto: lista.map((q) => `${q.descricao} (${quando(q.vencimento, h)})`).join(', '),
    });
  }

  const { results: semValor } = await env.DB.prepare('SELECT id, descricao, vencimento FROM contas WHERE casa_id = ? AND excluida = 0 AND valor IS NULL AND vencimento <= ?').bind(casa.id, somarDias(h, 7)).all();
  for (const c of semValor) await avisarAdmins(env, casa.id, { chave: `semvalor:${c.id}:${h}`, titulo: `Informe o valor: ${c.descricao}`, texto: `A conta ${quando(c.vencimento, h)} e ainda está sem valor. Os moradores só são avisados depois disso.`, link: 'conta-' + c.id });
}

export async function rotinaSeFaltar(env, usuario) {
  const chave = `rotina:${usuario.casa_id}`, h = hoje();
  const r = await env.DB.prepare('INSERT INTO config (chave, valor) VALUES (?1, ?2) ON CONFLICT(chave) DO UPDATE SET valor = ?2 WHERE valor <> ?2').bind(chave, h).run();
  if (r.meta.changes) await rotinaDaCasa(env, { id: usuario.casa_id, sabado_util: usuario.sabado_util, lembra_salario: usuario.lembra_salario, lembra_antes: usuario.lembra_antes, lembra_dia: usuario.lembra_dia, lembra_atraso: usuario.lembra_atraso, lembra_vezes: usuario.lembra_vezes });
}

export async function rotinaGeral(env, periodo) {
  const { results } = await env.DB.prepare('SELECT * FROM casas').all();
  for (const c of results) { try { await rotinaDaCasa(env, c, periodo); } catch (e) { console.error('rotina da casa', c.id, e); } }
}
