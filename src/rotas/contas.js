// Contas da casa, a parte (cota) de cada morador e os pagamentos.
// Um "pagamento" é tudo que UMA pessoa paga em UMA conta: a parte dela e as que ela assumiu de outros.
import { Erro, texto, centavos, data, periodo, categoria, agora, reais, primeiro } from '../util.js';
import { hoje, br, diaDeReceber } from '../datas.js';
import { gerarPix } from '../pix.js';
import { avisar } from '../avisos.js';
import { registrar, anexoMeu } from './geral.js';

export const ativos = async (env, casaId) => (await env.DB.prepare('SELECT id, nome, papel, paga_por FROM usuarios WHERE casa_id = ? AND ativo = 1 ORDER BY id').bind(casaId).all()).results;

// Divide em partes iguais, sempre com 2 casas (centavos inteiros), que é o que o Pix aceita.
// Todos pagam o mesmo valor. Os centavos que sobram ficam em UMA parte só: começa na última
// e, na hora de pagar, passa para quem ainda não pagou (veja "passarSobra"). Assim sobra para o último a pagar.
export function dividir(valor, ids) {
  const base = Math.floor(valor / ids.length), sobra = valor % ids.length;
  return ids.map((id, i) => ({ id, valor: base + (i === ids.length - 1 ? sobra : 0) }));
}

// Quem vai pagar agora está com os centavos de sobra e ainda há outra pessoa sem pagar? A sobra passa para ela.
async function passarSobra(env, contaId, pagadorId) {
  const { results } = await env.DB.prepare('SELECT id, pagador_id, valor, status FROM cotas WHERE conta_id = ? ORDER BY id').bind(contaId).all();
  if (results.length < 2) return;
  const base = Math.min(...results.map((q) => q.valor)), maiores = results.filter((q) => q.valor > base);
  if (maiores.length !== 1) return; // não é divisão em partes iguais
  const dona = maiores[0], sobra = dona.valor - base;
  if (sobra >= results.length || dona.status !== 'pendente' || dona.pagador_id !== pagadorId) return;
  const outras = results.filter((q) => q.status === 'pendente' && q.pagador_id !== pagadorId);
  if (!outras.length) return; // é o último a pagar: a sobra fica com ele
  const alvo = outras[outras.length - 1];
  await env.DB.batch([
    env.DB.prepare('UPDATE cotas SET valor = ? WHERE id = ?').bind(base, dona.id),
    env.DB.prepare('UPDATE cotas SET valor = ? WHERE id = ?').bind(alvo.valor + sobra, alvo.id),
  ]);
}

// Contas com divisão automática (pessoas = 'todos') acompanham quem mora na casa: quando alguém entra ou sai,
// são divididas de novo. Só as que ainda não venceram e em que ninguém pagou, para não mexer em valor já pago.
// Refaz a divisão de TODAS as contas "de todos" da casa, novas ou antigas, em dia ou atrasadas.
// Chamada quando alguém entra ou sai, quando muda o número de pessoas da casa e uma vez por dia.
// Devolve quantas contas mudaram.
export async function redividirAutomaticas(env, casaId) {
  const { results } = await env.DB.prepare("SELECT id, valor FROM contas WHERE casa_id = ? AND pessoas = 'todos' AND excluida = 0 AND valor IS NOT NULL").bind(casaId).all();
  if (!results.length) return 0;
  const gente = await ativos(env, casaId), n = await tamanhoDaCasa(env, casaId, gente.length);
  let mudaram = 0;
  for (const c of results) if (await redividirConta(env, c, gente, n)) mudaram++;
  return mudaram;
}

// Uma conta: quem já pagou (ou avisou que pagou) fica como está; o que falta é dividido em partes iguais
// entre todos os outros da casa, inclusive quem acabou de entrar.
async function redividirConta(env, c, gente, n) {
  const cotas = (await env.DB.prepare('SELECT usuario_id, pagador_id, valor, status FROM cotas WHERE conta_id = ? ORDER BY id').bind(c.id).all()).results;
  const feitas = cotas.filter((q) => q.status !== 'pendente'), abertas = cotas.filter((q) => q.status === 'pendente');
  if (cotas.length && !abertas.length && feitas.length >= n) return false;                 // todos já pagaram
  // Conta com um valor diferente para cada pessoa (divisão feita à mão): não mexe.
  if (abertas.length > 1 && Math.max(...abertas.map((q) => q.valor)) - Math.min(...abertas.map((q) => q.valor)) >= Math.max(n, abertas.length)) return false;
  const devem = gente.filter((u) => !feitas.some((q) => q.usuario_id === u.id));
  const lugares = Math.max(n - feitas.length, devem.length), falta = c.valor - feitas.reduce((s, q) => s + q.valor, 0);
  if (!devem.length || falta < lugares) return false;
  const base = Math.floor(falta / lugares), sobra = falta % lugares, completa = devem.length === lugares;
  const novas = devem.map((u, i) => {
    const antiga = abertas.find((q) => q.usuario_id === u.id);
    // mantém quem assumiu a parte de quem, se essa pessoa ainda estiver na casa
    const pagador = antiga && gente.some((g) => g.id === antiga.pagador_id) ? antiga.pagador_id : gente.some((g) => g.id === u.paga_por) ? u.paga_por : u.id;
    return { usuario: u.id, pagador, valor: base + (completa && i === devem.length - 1 ? sobra : 0) };
  });
  // Já está certo? Então não grava nada (a sobra de centavos pode estar com qualquer um dos que faltam pagar).
  const soma = (l) => l.reduce((s, q) => s + q.valor, 0);
  if (abertas.length === novas.length && soma(abertas) === soma(novas) && novas.every((q) => { const a = abertas.find((x) => x.usuario_id === q.usuario); return a && a.pagador_id === q.pagador && Math.abs(a.valor - base) <= sobra; })) return false;
  await env.DB.batch([
    env.DB.prepare("DELETE FROM cotas WHERE conta_id = ? AND status = 'pendente'").bind(c.id),
    ...novas.map((q) => env.DB.prepare('INSERT INTO cotas (conta_id, usuario_id, pagador_id, valor) VALUES (?,?,?,?)').bind(c.id, q.usuario, q.pagador, q.valor)),
  ]);
  return true;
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

export async function dividirConta(env, casaId, contaId, valor, pessoas, valores = null) {
  const gente = await ativos(env, casaId), validos = gente.map((u) => u.id);
  let partes;
  if (valores) {
    partes = valores.filter((p) => p.valor > 0).map((p) => ({ id: Number(p.id), valor: centavos(p.valor) }));
    if (partes.some((p) => !validos.includes(p.id)) || new Set(partes.map((p) => p.id)).size !== partes.length) throw new Erro('Confira os moradores da divisão.');
    const soma = partes.reduce((s, p) => s + p.valor, 0);
    if (soma !== valor) throw new Erro(`As partes somam ${reais(soma)}, mas a conta é de ${reais(valor)}.`);
  } else {
    const ids = pessoas === 'todos' ? validos : validos.filter((i) => JSON.parse(pessoas).includes(i));
    if (!ids.length) throw new Erro('Escolha pelo menos um morador.');
    // "Todos": divide pelo número de pessoas da casa, mesmo que algumas ainda não tenham cadastro.
    const n = pessoas === 'todos' ? await tamanhoDaCasa(env, casaId, ids.length) : ids.length;
    if (valor < n) throw new Erro('O valor é pequeno demais para dividir.');
    partes = n > ids.length ? ids.map((id) => ({ id, valor: Math.floor(valor / n) })) : dividir(valor, ids);
  }
  // Quem paga cada parte: mantém quem já tinha assumido; senão, o responsável fixo; senão, a própria pessoa.
  const ja = new Map((await env.DB.prepare('SELECT usuario_id, pagador_id FROM cotas WHERE conta_id = ?').bind(contaId).all()).results.map((q) => [q.usuario_id, q.pagador_id]));
  const pagador = (id) => {
    if (validos.includes(ja.get(id))) return ja.get(id);
    const fixo = gente.find((u) => u.id === id).paga_por;
    return validos.includes(fixo) ? fixo : id;
  };
  partes = partes.map((p) => ({ ...p, pagador: pagador(p.id) }));
  await env.DB.batch([
    env.DB.prepare('DELETE FROM cotas WHERE conta_id = ?').bind(contaId),
    ...partes.map((p) => env.DB.prepare('INSERT INTO cotas (conta_id, usuario_id, pagador_id, valor) VALUES (?,?,?,?)').bind(contaId, p.id, p.pagador, p.valor)),
  ]);
  return partes;
}

async function avisarNova(env, eu, conta, partes) {
  const porPagador = new Map();
  for (const p of partes) porPagador.set(p.pagador, (porPagador.get(p.pagador) || 0) + p.valor);
  for (const [id, valor] of porPagador) if (id !== eu.id) await avisar(env, id, { titulo: `${conta.descricao}: você paga ${reais(valor)}`, texto: `Vence dia ${br(conta.vencimento)}. Toque para pagar com Pix.`, link: 'conta-' + conta.id });
}

const pessoasDe = (v) => {
  if (v === 'todos' || v == null) return 'todos';
  if (!Array.isArray(v) || !v.length || !v.every(Number.isInteger)) throw new Erro('Escolha pelo menos um morador.');
  return JSON.stringify([...new Set(v)]);
};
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
  ['GET', '/contas', 'logado', async ({ env, eu, url }) => ({ contas: await listarContas(env, eu.casa_id, ...periodo(url)) })],

  // Ajuda o administrador a escolher o vencimento: quem recebe o salário depois dele?
  ['GET', '/recebimentos', 'admin', async ({ env, eu, url }) => {
    const v = data(url.searchParams.get('vencimento'), 'vencimento');
    const { results } = await env.DB.prepare('SELECT nome, recebe_tipo, recebe_dia FROM usuarios WHERE casa_id = ? AND ativo = 1 ORDER BY nome').bind(eu.casa_id).all();
    const lista = results.map((u) => ({ nome: u.nome, dia: diaDeReceber(u, v.slice(0, 7), eu.sabado_util) }));
    return { depois: lista.filter((u) => u.dia > v), ultimo: lista.reduce((a, u) => (u.dia > a ? u.dia : a), '') };
  }],

  // Todos os moradores veem a divisão inteira: quem já pagou, quando e o comprovante.
  ['GET', '/contas/:id', 'logado', async ({ env, eu, id }) => {
    const c = await env.DB.prepare(`SELECT c.*, p.apelido AS pix_apelido, p.titular AS pix_titular, p.chave AS pix_chave FROM contas c LEFT JOIN chaves_pix p ON p.id = c.pix_id WHERE c.id = ? AND c.casa_id = ? AND c.excluida = 0`).bind(id, eu.casa_id).first();
    if (!c) throw new Erro('Conta não encontrada.', 404);
    const { results } = await env.DB.prepare(`SELECT q.*, u.nome, g.nome AS pagador_nome, k.nome AS confirmado_nome FROM cotas q JOIN usuarios u ON u.id = q.usuario_id
      JOIN usuarios g ON g.id = q.pagador_id LEFT JOIN usuarios k ON k.id = q.confirmado_por WHERE q.conta_id = ? ORDER BY u.nome`).bind(id).all();
    c.cotas = results;
    return { conta: comVagas(c) };
  }],

  ['POST', '/contas', 'admin', async ({ env, eu, corpo }) => {
    const desc = texto(corpo.descricao, 'nome da conta', 60), cat = categoria(corpo.categoria, 'casa'), venc = data(corpo.vencimento, 'vencimento');
    const muda = corpo.repetir === 'muda', valor = corpo.valor == null && muda ? null : centavos(corpo.valor);
    const pix = await pixDe(env, eu.casa_id, corpo.pix_id), anexo = await anexoMeu(env, eu, corpo.anexo_id, 1);
    const pessoas = pessoasDe(corpo.pessoas), m = venc.slice(0, 7);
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
    const pix = await pixDe(env, eu.casa_id, corpo.pix_id), pessoas = pessoasDe(corpo.pessoas);
    const anexo = corpo.anexo_id ? await anexoMeu(env, eu, corpo.anexo_id, 1) : c.anexo_id;
    const m = venc.slice(0, 7);
    if (c.fixa_id && m !== c.mes) throw new Erro('Esta conta se repete todo mês. O vencimento precisa ficar no mesmo mês.');
    const redividir = valor && (valor !== c.valor || pessoas !== c.pessoas || corpo.valores);
    if (redividir && (await temPago(env, id))) throw new Erro('Alguém já pagou esta conta. Para mudar o valor ou a divisão, desfaça os pagamentos primeiro.');
    let partes;
    if (redividir) partes = await dividirConta(env, eu.casa_id, id, valor, pessoas, corpo.valores);
    await env.DB.prepare('UPDATE contas SET descricao=?, categoria=?, valor=?, vencimento=?, mes=?, pix_id=?, pessoas=?, observacao=?, anexo_id=? WHERE id=?')
      .bind(desc, cat, valor, venc, m, pix, pessoas, texto(corpo.observacao, 'observação', 300, false), anexo, id).run();
    if (partes) await avisarNova(env, eu, { id, descricao: desc, vencimento: venc }, partes);
    await registrar(env, eu, `alterou a conta ${desc}${valor && valor !== c.valor ? ' para ' + reais(valor) : ''}`);
  }],

  ['DELETE', '/contas/:id', 'admin', async ({ env, eu, id }) => {
    const c = await acharConta(env, eu.casa_id, id);
    if (await temPago(env, id)) throw new Erro('Alguém já pagou esta conta. Desfaça os pagamentos antes de excluir.');
    await env.DB.prepare('UPDATE contas SET excluida = 1 WHERE id = ?').bind(id).run();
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
