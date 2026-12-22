// Contas da casa, a parte (cota) de cada morador e os pagamentos.
// Um "pagamento" é tudo que UMA pessoa paga em UMA conta: a parte dela e as que ela assumiu de outros.
import { Erro, texto, centavos, data, periodo, categoria, agora, reais, primeiro } from '../util.js';
import { hoje, br, diaDeReceber } from '../datas.js';
import { gerarPix } from '../pix.js';
import { avisar } from '../avisos.js';
import { registrar, anexoMeu } from './geral.js';

export const ativos = async (env, casaId) => (await env.DB.prepare('SELECT id, nome, papel, paga_por FROM usuarios WHERE casa_id = ? AND ativo = 1 ORDER BY id').bind(casaId).all()).results;

// Quem vai pagar agora está com os centavos de sobra e ainda há outra pessoa sem pagar? A sobra passa para ela.
async function passarSobra(env, contaId, pagadorId) {
  const { results } = await env.DB.prepare('SELECT id, pagador_id, valor, status FROM cotas WHERE conta_id = ? ORDER BY id').bind(contaId).all();
  if (results.length < 2) return;
  const abertas = results.filter((q) => q.status === 'pendente');
  if (abertas.length < 2) return; // é o último a pagar: a sobra fica com ele
  const base = Math.min(...abertas.map((q) => q.valor)), maiores = abertas.filter((q) => q.valor > base);
  if (maiores.length !== 1) return; // não é divisão em partes iguais
  const dona = maiores[0], sobra = dona.valor - base;
  if (sobra >= results.length || dona.pagador_id !== pagadorId) return;
  const outras = results.filter((q) => q.status === 'pendente' && q.pagador_id !== pagadorId);
  if (!outras.length) return; // é o último a pagar: a sobra fica com ele
  const alvo = outras[outras.length - 1];
  await env.DB.batch([
    env.DB.prepare('UPDATE cotas SET valor = ? WHERE id = ?').bind(base, dona.id),
    env.DB.prepare('UPDATE cotas SET valor = ? WHERE id = ?').bind(alvo.valor + sobra, alvo.id),
  ]);
}

// ---------- divisão ----------
// Regra única, usada ao criar, ao editar e quando muda quem mora na casa:
//  1. quem já pagou (ou avisou que pagou) fica como está;
//  2. o que falta é dividido em partes iguais entre os outros, com 2 casas, que é o que o Pix aceita;
//  3. os centavos que sobram ficam em UMA parte só e, na hora de pagar, passam para o último a pagar ("passarSobra").
// "lugares" é quantas pessoas dividem ao todo (pode haver gente da casa ainda sem cadastro).
// Devolve null se já está certo ou se não há o que dividir.
export function partesIguais(valor, cotas, quem, gente, lugares) {
  const feitas = cotas.filter((q) => q.status !== 'pendente'), abertas = cotas.filter((q) => q.status === 'pendente');
  const devem = quem.filter((u) => !feitas.some((q) => q.usuario_id === u.id));
  const n = Math.max(lugares - feitas.length, devem.length), falta = valor - feitas.reduce((s, q) => s + q.valor, 0);
  if (!devem.length || falta < n) return null;
  const base = Math.floor(falta / n), completa = devem.length === n;
  const novas = devem.map((u, i) => ({ id: u.id, pagador: pagadorDe(u, cotas, gente), valor: base + (completa && i === devem.length - 1 ? falta % n : 0) }));
  // Já está certo quando são as mesmas pessoas e a diferença entre as partes é só a sobra de centavos.
  const folga = Math.max(lugares, cotas.length), v = abertas.map((q) => q.valor);
  const certo = abertas.length === novas.length && novas.every((p) => abertas.some((q) => q.usuario_id === p.id && q.pagador_id === p.pagador))
    && (completa ? v.reduce((s, x) => s + x, 0) === falta && Math.max(...v) - Math.min(...v) < folga : v.every((x) => Math.abs(x - base) < folga));
  return certo ? null : novas;
}

// Quem paga a parte: mantém quem já tinha assumido; senão, o responsável fixo; senão, a própria pessoa.
function pagadorDe(u, cotas, gente) {
  const mora = (id) => gente.some((g) => g.id === id), antiga = cotas.find((q) => q.usuario_id === u.id);
  return antiga && mora(antiga.pagador_id) ? antiga.pagador_id : mora(u.paga_por) ? u.paga_por : u.id;
}

// Grava as partes em aberto. Nunca mexe em parte paga, e mantém o recado de "Pix não caiu" de quem continua na conta.
async function gravarPartes(env, contaId, cotas, novas) {
  const abertas = cotas.filter((q) => q.status === 'pendente');
  await env.DB.batch([
    ...abertas.filter((q) => !novas.some((p) => p.id === q.usuario_id)).map((q) => env.DB.prepare("DELETE FROM cotas WHERE id = ? AND status = 'pendente'").bind(q.id)),
    ...novas.map((p) => {
      const q = abertas.find((x) => x.usuario_id === p.id);
      return q ? env.DB.prepare("UPDATE cotas SET valor = ?, pagador_id = ? WHERE id = ? AND status = 'pendente'").bind(p.valor, p.pagador, q.id)
        : env.DB.prepare('INSERT INTO cotas (conta_id, usuario_id, pagador_id, valor) VALUES (?,?,?,?)').bind(contaId, p.id, p.pagador, p.valor);
    }),
  ]);
}

// Confere TODAS as contas "de todos" da casa, novas ou antigas, em dia ou atrasadas, e refaz as que não batem.
// Devolve quantas mudaram.
export async function redividirAutomaticas(env, casaId) {
  const { results: contas } = await env.DB.prepare("SELECT id, valor FROM contas WHERE casa_id = ? AND pessoas = 'todos' AND excluida = 0 AND valor IS NOT NULL").bind(casaId).all();
  if (!contas.length) return 0;
  const gente = await ativos(env, casaId), lugares = await tamanhoDaCasa(env, casaId, gente.length);
  const porConta = new Map();
  for (const q of (await env.DB.prepare("SELECT q.id, q.conta_id, q.usuario_id, q.pagador_id, q.valor, q.status FROM cotas q JOIN contas c ON c.id = q.conta_id WHERE c.casa_id = ? AND c.pessoas = 'todos' AND c.excluida = 0 ORDER BY q.id").bind(casaId).all()).results) porConta.set(q.conta_id, [...(porConta.get(q.conta_id) || []), q]);
  let mudaram = 0;
  for (const c of contas) {
    const cotas = porConta.get(c.id) || [], novas = partesIguais(c.valor, cotas, gente, gente, lugares);
    if (novas) { await gravarPartes(env, c.id, cotas, novas); mudaram++; }
  }
  return mudaram;
}

// Chamada sempre que alguém abre o início, as contas ou o Pix: o que aparece na tela já está dividido certo.
// Se falhar (por exemplo, alguém pagou neste mesmo instante), mostra como está e acerta na próxima vez.
export async function conferirDivisao(env, casaId) {
  try { return await redividirAutomaticas(env, casaId); } catch (e) { console.error('conferir divisão', casaId, e); return 0; }
}

// Quantas pessoas dividem as contas: o número que o administrador informou ou, se for maior, quem já está cadastrado.
export async function tamanhoDaCasa(env, casaId, cadastrados) {
  const c = await env.DB.prepare('SELECT moradores FROM casas WHERE id = ?').bind(casaId).first();
  return Math.max((c && c.moradores) || 0, cadastrados);
}

// Parte da conta que ainda não tem dono, porque falta gente da casa se cadastrar.
function comVagas(c) {
  const soma = c.cotas.reduce((s, q) => s + q.valor, 0), base = c.cotas.length ? Math.min(...c.cotas.map((q) => q.valor)) : 0;
  c.sem_dono = c.pessoas === 'todos' && c.valor && base && soma < c.valor ? c.valor - soma : 0;
  c.vagas = c.sem_dono ? Math.max(1, Math.floor(c.sem_dono / base)) : 0;
  return c;
}

// Divide uma conta ao criar ou editar. Devolve quem passou a pagar um valor diferente: [{ pagador, valor }].
export async function dividirConta(env, casaId, contaId, valor, pessoas, valores = null) {
  const gente = await ativos(env, casaId), nome = (id) => primeiro((gente.find((u) => u.id === id) || {}).nome || 'Alguém');
  const cotas = (await env.DB.prepare('SELECT id, usuario_id, pagador_id, valor, status FROM cotas WHERE conta_id = ? ORDER BY id').bind(contaId).all()).results;
  const feitas = cotas.filter((q) => q.status !== 'pendente');
  let novas;
  if (valores) {
    const partes = valores.filter((p) => p.valor > 0).map((p) => ({ id: Number(p.id), valor: centavos(p.valor) }));
    if (new Set(partes.map((p) => p.id)).size !== partes.length || partes.some((p) => !gente.some((u) => u.id === p.id) && !feitas.some((q) => q.usuario_id === p.id))) throw new Erro('Confira os moradores da divisão.');
    for (const q of feitas) {
      const p = partes.find((x) => x.id === q.usuario_id);
      if (gente.some((u) => u.id === q.usuario_id) && (!p || p.valor !== q.valor)) throw new Erro(`${nome(q.usuario_id)} já pagou ${reais(q.valor)}. Para mudar essa parte, desfaça o pagamento primeiro.`);
      if (!p) partes.push({ id: q.usuario_id, valor: q.valor }); // pagou e saiu da casa
    }
    const soma = partes.reduce((s, p) => s + p.valor, 0);
    if (soma !== valor) throw new Erro(`As partes somam ${reais(soma)}, mas a conta é de ${reais(valor)}.`);
    novas = partes.filter((p) => !feitas.some((q) => q.usuario_id === p.id)).map((p) => ({ ...p, pagador: pagadorDe(gente.find((u) => u.id === p.id), cotas, gente) }));
  } else {
    const quem = pessoas === 'todos' ? gente : gente.filter((u) => JSON.parse(pessoas).includes(u.id));
    if (!quem.length) throw new Erro('Escolha pelo menos um morador.');
    const saiu = pessoas !== 'todos' && feitas.find((q) => gente.some((u) => u.id === q.usuario_id) && !quem.some((u) => u.id === q.usuario_id));
    if (saiu) throw new Erro(`${nome(saiu.usuario_id)} já pagou esta conta. Para tirar da divisão, desfaça o pagamento primeiro.`);
    const devem = quem.filter((u) => !feitas.some((q) => q.usuario_id === u.id));
    // "Todos": divide pelo número de pessoas da casa, mesmo que algumas ainda não tenham cadastro.
    const lugares = pessoas === 'todos' ? await tamanhoDaCasa(env, casaId, gente.length) : feitas.length + devem.length;
    if (!feitas.length && valor < lugares) throw new Erro('O valor é pequeno demais para dividir.');
    if (pessoas !== 'todos' && feitas.length && devem.length && valor - feitas.reduce((s, q) => s + q.valor, 0) < devem.length) throw new Erro('Esta conta já está toda paga. Para incluir mais alguém, desfaça um pagamento primeiro.');
    novas = partesIguais(valor, cotas, quem, gente, lugares);
  }
  if (!novas) return [];
  await gravarPartes(env, contaId, cotas, novas);
  const somar = (l, pag) => l.filter((x) => (x.pagador || x.pagador_id) === pag).reduce((s, x) => s + x.valor, 0), abertas = cotas.filter((q) => q.status === 'pendente');
  return [...new Set(novas.map((p) => p.pagador))].map((pag) => ({ pagador: pag, valor: somar(novas, pag) })).filter((x) => x.valor !== somar(abertas, x.pagador));
}

async function avisarNova(env, eu, conta, mudou) {
  for (const { pagador, valor } of mudou) if (pagador !== eu.id) await avisar(env, pagador, { titulo: `${conta.descricao}: você paga ${reais(valor)}`, texto: `${conta.vencimento < hoje() ? 'Venceu' : 'Vence'} dia ${br(conta.vencimento)}. Toque para pagar com Pix.`, link: 'conta-' + conta.id });
}

const pessoasDe = (v) => {
  if (v === 'todos' || v == null) return 'todos';
  if (!Array.isArray(v) || !v.length || !v.every(Number.isInteger)) throw new Erro('Escolha pelo menos um morador.');
  return JSON.stringify([...new Set(v)]);
};
// Com um valor para cada pessoa, a conta é só de quem tem valor: nunca é "de todos".
const pessoasDoCorpo = (corpo) => pessoasDe(corpo.valores ? corpo.valores.filter((p) => p.valor > 0).map((p) => Number(p.id)) : corpo.pessoas);
const pixDe = async (env, casaId, id) => {
  if (!id) return null;
  if (!(await env.DB.prepare('SELECT id FROM chaves_pix WHERE id = ? AND casa_id = ? AND ativo = 1').bind(id, casaId).first())) throw new Erro('Escolha uma chave Pix cadastrada.');
  return id;
};
const acharConta = async (env, casaId, id) => {
  const c = await env.DB.prepare('SELECT * FROM contas WHERE id = ? AND casa_id = ? AND excluida = 0').bind(id, casaId).first();
  if (!c) throw new Erro('Conta não encontrada.', 404);
  return c;
};
const temPago = async (env, contaId) => (await env.DB.prepare("SELECT COUNT(*) n FROM cotas WHERE conta_id = ? AND status <> 'pendente'").bind(contaId).first()).n > 0;
const nomeDe = async (env, id) => ((await env.DB.prepare('SELECT nome FROM usuarios WHERE id = ?').bind(id).first()) || {}).nome || '';

// As partes que uma pessoa paga em uma conta.
async function pagamento(env, casaId, contaId, pagadorId) {
  const conta = await acharConta(env, casaId, contaId);
  const { results } = await env.DB.prepare('SELECT q.id, q.usuario_id, q.valor, q.status, u.nome FROM cotas q JOIN usuarios u ON u.id = q.usuario_id WHERE q.conta_id = ? AND q.pagador_id = ? ORDER BY u.nome').bind(contaId, pagadorId).all();
  const com = (f) => { const l = results.filter(f); return { cotas: l, total: l.reduce((s, q) => s + q.valor, 0) }; };
  return { conta, pendente: com((q) => q.status === 'pendente'), informado: com((q) => q.status === 'informado'), feito: com((q) => q.status !== 'pendente') };
}

export async function listarContas(env, casaId, ini, fim) {
  const { results: contas } = await env.DB.prepare(`SELECT c.*, p.apelido AS pix_apelido, p.titular AS pix_titular FROM contas c LEFT JOIN chaves_pix p ON p.id = c.pix_id
    WHERE c.casa_id = ? AND c.vencimento BETWEEN ? AND ? AND c.excluida = 0 ORDER BY c.vencimento, c.id`).bind(casaId, ini, fim).all();
  const { results: cotas } = await env.DB.prepare(`SELECT q.id, q.conta_id, q.usuario_id, q.pagador_id, q.valor, q.status, q.pago_em, u.nome, g.nome AS pagador_nome FROM cotas q
    JOIN contas c ON c.id = q.conta_id JOIN usuarios u ON u.id = q.usuario_id JOIN usuarios g ON g.id = q.pagador_id
    WHERE c.casa_id = ? AND c.vencimento BETWEEN ? AND ? AND c.excluida = 0 ORDER BY u.nome`).bind(casaId, ini, fim).all();
  return contas.map((c) => comVagas({ ...c, cotas: cotas.filter((q) => q.conta_id === c.id) }));
}

export default [
  ['GET', '/contas', 'logado', async ({ env, eu, url }) => { await conferirDivisao(env, eu.casa_id); return { contas: await listarContas(env, eu.casa_id, ...periodo(url)) }; }],

  // Ajuda o administrador a escolher o vencimento: quem recebe o salário depois dele?
  ['GET', '/recebimentos', 'admin', async ({ env, eu, url }) => {
    const v = data(url.searchParams.get('vencimento'), 'vencimento');
    const { results } = await env.DB.prepare('SELECT nome, recebe_tipo, recebe_dia FROM usuarios WHERE casa_id = ? AND ativo = 1 ORDER BY nome').bind(eu.casa_id).all();
    const lista = results.map((u) => ({ nome: u.nome, dia: diaDeReceber(u, v.slice(0, 7), eu.sabado_util) }));
    return { depois: lista.filter((u) => u.dia > v), ultimo: lista.reduce((a, u) => (u.dia > a ? u.dia : a), '') };
  }],

  // Todos os moradores veem a divisão inteira: quem já pagou, quando e o comprovante.
  ['GET', '/contas/:id', 'logado', async ({ env, eu, id }) => {
    await conferirDivisao(env, eu.casa_id);
    const c = await env.DB.prepare(`SELECT c.*, p.apelido AS pix_apelido, p.titular AS pix_titular, p.chave AS pix_chave FROM contas c LEFT JOIN chaves_pix p ON p.id = c.pix_id WHERE c.id = ? AND c.casa_id = ? AND c.excluida = 0`).bind(id, eu.casa_id).first();
    if (!c) throw new Erro('Conta não encontrada.', 404);
    const { results } = await env.DB.prepare(`SELECT q.*, u.nome, g.nome AS pagador_nome, k.nome AS confirmado_nome FROM cotas q JOIN usuarios u ON u.id = q.usuario_id
      JOIN usuarios g ON g.id = q.pagador_id LEFT JOIN usuarios k ON k.id = q.confirmado_por WHERE q.conta_id = ? ORDER BY u.nome`).bind(id).all();
    c.cotas = results;
    // Conta só de algumas pessoas: quem mora na casa e não está nela.
    c.fora = c.pessoas === 'todos' || !c.valor ? [] : (await ativos(env, eu.casa_id)).filter((u) => !results.some((q) => q.usuario_id === u.id)).map((u) => u.nome);
    return { conta: comVagas(c) };
  }],

  ['POST', '/contas', 'admin', async ({ env, eu, corpo }) => {
    const desc = texto(corpo.descricao, 'nome da conta', 60), cat = categoria(corpo.categoria, 'casa'), venc = data(corpo.vencimento, 'vencimento');
    const muda = corpo.repetir === 'muda', valor = corpo.valor == null && muda ? null : centavos(corpo.valor);
    const pix = await pixDe(env, eu.casa_id, corpo.pix_id), anexo = await anexoMeu(env, eu, corpo.anexo_id, 1);
    const pessoas = pessoasDoCorpo(corpo), m = venc.slice(0, 7);
    let fixa = null;
    if (corpo.repetir === 'igual' || muda) {
      if (corpo.valores) throw new Erro('Contas que se repetem são divididas em partes iguais. Você pode mudar a divisão em cada mês.');
      fixa = (await env.DB.prepare('INSERT INTO contas_fixas (casa_id, descricao, categoria, valor, dia, pix_id, pessoas) VALUES (?,?,?,?,?,?,?)')
        .bind(eu.casa_id, desc, cat, muda ? null : valor, Number(venc.slice(8)), pix, pessoas).run()).meta.last_row_id;
    }
    const id = (await env.DB.prepare('INSERT INTO contas (casa_id, fixa_id, descricao, categoria, valor, vencimento, mes, pix_id, pessoas, observacao, anexo_id, criado_em) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
      .bind(eu.casa_id, fixa, desc, cat, valor, venc, m, pix, pessoas, texto(corpo.observacao, 'observação', 300, false), anexo, agora()).run()).meta.last_row_id;
    if (valor) {
      let partes;
      try { partes = await dividirConta(env, eu.casa_id, id, valor, pessoas, corpo.valores); } catch (e) {
        await env.DB.prepare('DELETE FROM contas WHERE id = ?').bind(id).run();
        if (fixa) await env.DB.prepare('DELETE FROM contas_fixas WHERE id = ?').bind(fixa).run();
        throw e;
      }
      await avisarNova(env, eu, { id, descricao: desc, vencimento: venc }, partes);
    }
    await registrar(env, eu, `criou a conta ${desc}${valor ? ' de ' + reais(valor) : ''}`);
    return { id };
  }],

  ['PUT', '/contas/:id', 'admin', async ({ env, eu, id, corpo }) => {
    const c = await acharConta(env, eu.casa_id, id);
    const desc = texto(corpo.descricao, 'nome da conta', 60), cat = categoria(corpo.categoria, 'casa'), venc = data(corpo.vencimento, 'vencimento');
    const valor = corpo.valor == null && c.valor == null ? null : centavos(corpo.valor);
    const pix = await pixDe(env, eu.casa_id, corpo.pix_id), pessoas = pessoasDoCorpo(corpo);
    const anexo = corpo.anexo_id ? await anexoMeu(env, eu, corpo.anexo_id, 1) : c.anexo_id;
    const m = venc.slice(0, 7);
    if (c.fixa_id && m !== c.mes) throw new Erro('Esta conta se repete todo mês. O vencimento precisa ficar no mesmo mês.');
    if (valor !== c.valor && (await temPago(env, id))) throw new Erro('Alguém já pagou esta conta. Para mudar o valor total, desfaça os pagamentos primeiro.');
    // Salvar sempre confere a divisão, mesmo sem mudar nada. Quem já pagou não muda.
    const partes = valor ? await dividirConta(env, eu.casa_id, id, valor, pessoas, corpo.valores) : [];
    await env.DB.prepare('UPDATE contas SET descricao=?, categoria=?, valor=?, vencimento=?, mes=?, pix_id=?, pessoas=?, observacao=?, anexo_id=? WHERE id=?')
      .bind(desc, cat, valor, venc, m, pix, pessoas, texto(corpo.observacao, 'observação', 300, false), anexo, id).run();
    await avisarNova(env, eu, { id, descricao: desc, vencimento: venc }, partes);
    await registrar(env, eu, `alterou a conta ${desc}${valor && valor !== c.valor ? ' para ' + reais(valor) : ''}`);
  }],

  ['DELETE', '/contas/:id', 'admin', async ({ env, eu, id }) => {
    const c = await acharConta(env, eu.casa_id, id);
    if (await temPago(env, id)) throw new Erro('Alguém já pagou esta conta. Desfaça os pagamentos antes de excluir.');
    await env.DB.prepare('UPDATE contas SET excluida = 1 WHERE id = ?').bind(id).run();
    // Era a única conta desta repetição? Então ela para de se repetir (senão voltaria no mês seguinte).
    if (c.fixa_id) await env.DB.prepare('UPDATE contas_fixas SET ativo = 0 WHERE id = ?1 AND NOT EXISTS (SELECT 1 FROM contas WHERE fixa_id = ?1 AND excluida = 0)').bind(c.fixa_id).run();
    await registrar(env, eu, `excluiu a conta ${c.descricao} (${c.mes})`);
  }],

  // O dinheiro foi juntado e o administrador pagou a empresa (luz, água...).
  ['POST', '/contas/:id/quitar', 'admin', async ({ env, eu, id, corpo }) => {
    const c = await acharConta(env, eu.casa_id, id);
    if (corpo.desfazer) return void (await env.DB.prepare('UPDATE contas SET quitada_em = NULL, quitada_anexo_id = NULL WHERE id = ?').bind(id).run());
    await env.DB.prepare('UPDATE contas SET quitada_em = ?, quitada_anexo_id = ? WHERE id = ?').bind(data(corpo.data), await anexoMeu(env, eu, corpo.anexo_id, 1), id).run();
    await registrar(env, eu, `marcou ${c.descricao} como paga à empresa`);
  }],

  ['GET', '/fixas', 'admin', async ({ env, eu }) => ({ fixas: (await env.DB.prepare('SELECT * FROM contas_fixas WHERE casa_id = ? AND ativo = 1 ORDER BY dia').bind(eu.casa_id).all()).results })],
  ['DELETE', '/fixas/:id', 'admin', async ({ env, eu, id }) => {
    const f = await env.DB.prepare('SELECT descricao FROM contas_fixas WHERE id = ? AND casa_id = ?').bind(id, eu.casa_id).first();
    if (!f) throw new Erro('Conta não encontrada.', 404);
    await env.DB.prepare('UPDATE contas_fixas SET ativo = 0 WHERE id = ?').bind(id).run();
    await registrar(env, eu, `parou de repetir a conta ${f.descricao}`);
  }],

  // ---------- assumir a parte de outra pessoa ----------
  ['POST', '/cotas/:id/assumir', 'logado', async ({ env, eu, id, corpo }) => {
    const q = await env.DB.prepare(`SELECT q.*, c.descricao, u.nome FROM cotas q JOIN contas c ON c.id = q.conta_id JOIN usuarios u ON u.id = q.usuario_id
      WHERE q.id = ? AND c.casa_id = ? AND c.excluida = 0`).bind(id, eu.casa_id).first();
    if (!q) throw new Erro('Parte não encontrada.', 404);
    if (q.status !== 'pendente') throw new Erro('Esta parte já foi paga.');
    const adm = eu.papel === 'admin';
    let novo;
    if (corpo.desfazer) {
      if (!adm && eu.id !== q.pagador_id && eu.id !== q.usuario_id) throw new Erro('Só quem assumiu pode devolver esta parte.', 403);
      novo = q.usuario_id;
    } else {
      novo = adm && corpo.pagador_id ? Number(corpo.pagador_id) : eu.id;
      if (!(await ativos(env, eu.casa_id)).some((u) => u.id === novo)) throw new Erro('Escolha um morador da casa.');
      if (!adm && q.pagador_id !== q.usuario_id && q.pagador_id !== eu.id) throw new Erro('Outra pessoa já assumiu esta parte.');
    }
    if (novo === q.pagador_id) return;
    await env.DB.prepare('UPDATE cotas SET pagador_id = ? WHERE id = ?').bind(novo, id).run();
    const quem = novo === eu.id ? eu.nome : await nomeDe(env, novo), link = 'conta-' + q.conta_id;
    const avisados = new Set([eu.id]);
    const diz = async (para, aviso) => { if (!avisados.has(para)) { avisados.add(para); await avisar(env, para, { ...aviso, link }); } };
    if (novo === q.usuario_id) {
      await diz(q.usuario_id, { titulo: `${q.descricao}: sua parte voltou para você`, texto: `${reais(q.valor)} para pagar.` });
      await diz(q.pagador_id, { titulo: `${q.descricao}: você não paga mais a parte de ${primeiro(q.nome)}`, texto: `${reais(q.valor)} saíram da sua conta.` });
    } else {
      await diz(novo, { titulo: `${q.descricao}: você paga a parte de ${primeiro(q.nome)}`, texto: `${reais(q.valor)} entraram no seu Pix desta conta.` });
      await diz(q.usuario_id, { titulo: `${primeiro(quem)} vai pagar a sua parte`, texto: `${q.descricao}, ${reais(q.valor)}. Você não precisa fazer nada.` });
      await diz(q.pagador_id, { titulo: `${q.descricao}: ${primeiro(quem)} assumiu a parte de ${primeiro(q.nome)}`, texto: `${reais(q.valor)} saíram da sua conta.` });
    }
    await registrar(env, eu, novo === q.usuario_id ? `devolveu a ${q.nome} a parte de ${reais(q.valor)} (${q.descricao})` : `definiu que ${quem} paga a parte de ${q.nome} (${q.descricao}, ${reais(q.valor)})`);
  }],

  // ---------- pagamentos ----------
  // Um Pix só, com a minha parte e as que eu assumi nesta conta.
  ['GET', '/contas/:id/pix', 'logado', async ({ env, eu, id }) => {
    await conferirDivisao(env, eu.casa_id);
    await passarSobra(env, id, eu.id);
    const { conta, pendente } = await pagamento(env, eu.casa_id, id, eu.id);
    if (!pendente.cotas.length) throw new Erro('Você não tem nada em aberto nesta conta.');
    const base = { conta_id: id, valor: pendente.total, descricao: conta.descricao, vencimento: conta.vencimento, partes: pendente.cotas.map((q) => ({ nome: q.nome, valor: q.valor, minha: q.usuario_id === eu.id })) };
    const p = conta.pix_id && (await env.DB.prepare('SELECT * FROM chaves_pix WHERE id = ?').bind(conta.pix_id).first());
    if (!p) return { ...base, pix: null };
    // O código "CASA<conta>P<pessoa>" vai junto no Pix e identifica o pagamento no extrato de quem recebe.
    return { ...base, pix: gerarPix({ chave: p.chave, titular: p.titular, cidade: p.cidade, valor: pendente.total, descricao: `${conta.descricao} ${conta.mes}`, codigo: `CASA${id}P${eu.id}` }), titular: p.titular, chave: p.chave };
  }],

  // "Já fiz o Pix": data + comprovante. Avisa TODOS os moradores e publica no chat da casa.
  // O administrador pode registrar por outra pessoa (recebeu em mãos): passa pagador_id.
  ['POST', '/contas/:id/informar', 'logado', async ({ env, eu, id, corpo }) => {
    const adm = eu.papel === 'admin', pagadorId = Number(corpo.pagador_id) || eu.id;
    if (pagadorId !== eu.id && !adm) throw new Erro('Este pagamento é de outra pessoa.', 403);
    await acharConta(env, eu.casa_id, id);
    await passarSobra(env, id, pagadorId);
    const { conta, pendente } = await pagamento(env, eu.casa_id, id, pagadorId);
    if (!pendente.cotas.length) throw new Erro('Este pagamento já foi informado.');
    const dia = data(corpo.data, 'data do pagamento');
    if (dia > hoje()) throw new Erro('A data do pagamento não pode ser no futuro.');
    const comentario = texto(corpo.comentario, 'mensagem', 300, false), anexo = await anexoMeu(env, eu, corpo.anexo_id, 1), status = adm ? 'pago' : 'informado';
    const r = await env.DB.prepare("UPDATE cotas SET status = ?, pago_em = ?, anexo_id = ?, recusa = NULL, confirmado_por = ? WHERE conta_id = ? AND pagador_id = ? AND status = 'pendente'").bind(status, dia, anexo, adm ? eu.id : null, id, pagadorId).run();
    if (!r.meta.changes) throw new Erro('Este pagamento já foi informado.');
    const quem = pagadorId === eu.id ? eu.nome : await nomeDe(env, pagadorId);
    await registrar(env, eu, `${pagadorId === eu.id ? 'informou o pagamento de' : 'registrou que ' + quem + ' pagou'} ${reais(pendente.total)} (${conta.descricao})`);
    for (const u of await ativos(env, eu.casa_id)) {
      if (u.id === eu.id) continue;
      const pede = status === 'informado' && u.papel === 'admin';
      await avisar(env, u.id, { titulo: `${primeiro(quem)} pagou ${reais(pendente.total)}`, texto: `${conta.descricao}, dia ${br(dia)}.${pede ? ' Confira no banco e confirme.' : anexo ? ' O comprovante está na conta.' : ''}`, link: 'conta-' + id });
    }
    await env.DB.prepare('INSERT INTO mensagens (casa_id, usuario_id, texto, cita_conta_id, cita_pagador_id, automatica, criado_em) VALUES (?,?,?,?,?,1,?)').bind(eu.casa_id, eu.id, comentario, id, pagadorId, agora()).run();
    return { status };
  }],

  ['POST', '/contas/:id/confirmar', 'admin', async ({ env, eu, id, corpo }) => {
    const pagadorId = Number(corpo.pagador_id), { conta, informado } = await pagamento(env, eu.casa_id, id, pagadorId);
    if (!informado.cotas.length) throw new Erro('Este pagamento não está aguardando conferência.');
    await env.DB.prepare("UPDATE cotas SET status = 'pago', confirmado_por = ? WHERE conta_id = ? AND pagador_id = ? AND status = 'informado'").bind(eu.id, id, pagadorId).run();
    if (pagadorId !== eu.id) await avisar(env, pagadorId, { titulo: `Pagamento confirmado: ${conta.descricao}`, texto: `${reais(informado.total)} recebido. Obrigado!`, link: 'conta-' + id });
    await registrar(env, eu, `confirmou ${reais(informado.total)} de ${await nomeDe(env, pagadorId)} (${conta.descricao})`);
  }],

  // Volta para "a pagar": o Pix não caiu ou foi marcado por engano.
  ['POST', '/contas/:id/devolver', 'logado', async ({ env, eu, id, corpo }) => {
    const adm = eu.papel === 'admin', pagadorId = Number(corpo.pagador_id) || eu.id, { conta, feito } = await pagamento(env, eu.casa_id, id, pagadorId);
    if (!feito.cotas.length) throw new Erro('Este pagamento já está em aberto.');
    if (!adm && !(pagadorId === eu.id && feito.cotas.every((q) => q.status === 'informado'))) throw new Erro('Peça ao administrador para desfazer.', 403);
    const motivo = adm && pagadorId !== eu.id ? texto(corpo.motivo, 'motivo', 150, false) || 'O valor não foi encontrado na conta.' : null;
    await env.DB.prepare("UPDATE cotas SET status = 'pendente', pago_em = NULL, anexo_id = NULL, confirmado_por = NULL, recusa = ? WHERE conta_id = ? AND pagador_id = ? AND status <> 'pendente'").bind(motivo, id, pagadorId).run();
    if (motivo) await avisar(env, pagadorId, { alarme: 1, titulo: `Pagamento não confirmado: ${conta.descricao}`, texto: motivo, link: 'conta-' + id });
    await registrar(env, eu, `desfez o pagamento de ${reais(feito.total)} de ${await nomeDe(env, pagadorId)} (${conta.descricao})`);
  }],
];
