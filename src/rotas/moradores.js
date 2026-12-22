// Moradores, chaves Pix e dados da casa. Quase tudo aqui é só do administrador.
import { Erro, texto, agora, reais } from '../util.js';
import { contato } from './acesso.js';
import { criarLinkSenha } from '../seguranca.js';
import { normalizarChave } from '../pix.js';
import { avisar } from '../avisos.js';
import { registrar } from './geral.js';
import { ativos, redividirAutomaticas } from './contas.js';
import { novoToken, resumo } from '../seguranca.js';
import { novoCodigo } from '../protecao.js';
import { DIAS_ANTES, ATRASO } from '../fotos.js';

const achar = async (env, casaId, id) => {
  const u = await env.DB.prepare('SELECT * FROM usuarios WHERE id = ? AND casa_id = ?').bind(id, casaId).first();
  if (!u) throw new Erro('Morador não encontrado.', 404);
  return u;
};
const outrosAdmins = async (env, u) => (await env.DB.prepare("SELECT COUNT(*) n FROM usuarios WHERE casa_id = ? AND papel = 'admin' AND ativo = 1 AND id <> ?").bind(u.casa_id, u.id).first()).n;
const repetido = (e) => { if (/UNIQUE/.test(String(e && e.message))) throw new Erro('Já existe alguém com esse e-mail ou WhatsApp.'); throw e; };
// Quem paga sempre a parte desta pessoa (vazio = ela mesma).
const pagaPor = async (env, casaId, v, proprio) => {
  const id = Number(v) || null;
  if (!id || id === proprio) return null;
  if (!(await ativos(env, casaId)).some((u) => u.id === id)) throw new Erro('Escolha um morador da casa para pagar a parte desta pessoa.');
  return id;
};
const recebimento = (c) => {
  const tipo = c.recebe_tipo === 'fixo' ? 'fixo' : 'util', dia = Number(c.recebe_dia);
  if (!Number.isInteger(dia) || dia < 1 || dia > (tipo === 'util' ? 15 : 31)) throw new Erro('Confira o dia em que a pessoa recebe.');
  return [tipo, dia];
};

export default [
  ['GET', '/moradores', 'logado', async ({ env, eu }) => {
    const { results } = await env.DB.prepare(`SELECT u.id, u.nome, u.email, u.telefone, u.papel, u.autonomo, u.recebe_tipo, u.recebe_dia, u.ativo, u.pendente, u.criado_em, u.paga_por, u.senha IS NOT NULL AS entrou,
      (SELECT COALESCE(SUM(q.valor),0) FROM cotas q JOIN contas c ON c.id = q.conta_id WHERE q.pagador_id = u.id AND q.status = 'pendente' AND c.excluida = 0) AS devendo
      FROM usuarios u WHERE u.casa_id = ? ORDER BY u.pendente DESC, u.ativo DESC, u.nome`).bind(eu.casa_id).all();
    // Quem não é administrador só vê os nomes.
    if (eu.papel === 'admin') return { moradores: results, convitesAbertos: (await env.DB.prepare('SELECT COUNT(*) AS n FROM convites WHERE casa_id = ? AND usado_em IS NULL AND expira > ?').bind(eu.casa_id, Date.now()).first()).n };
    return { moradores: eu.papel === 'admin' ? results : results.filter((u) => u.ativo).map((u) => ({ id: u.id, nome: u.nome, papel: u.papel, paga_por: u.paga_por, ativo: 1 })) };
  }],

  ['POST', '/moradores', 'admin', async ({ env, eu, url, corpo }) => {
    const nome = texto(corpo.nome, 'nome', 60), { email, telefone } = contato(corpo), [tipo, dia] = recebimento(corpo);
    const r = await env.DB.prepare('INSERT INTO usuarios (casa_id, nome, email, telefone, papel, autonomo, recebe_tipo, recebe_dia, paga_por, criado_em) VALUES (?,?,?,?,?,?,?,?,?,?)')
      .bind(eu.casa_id, nome, email, telefone, corpo.papel === 'admin' ? 'admin' : 'morador', corpo.autonomo ? 1 : 0, tipo, dia, await pagaPor(env, eu.casa_id, corpo.paga_por, 0), agora()).run().catch(repetido);
    await registrar(env, eu, `cadastrou ${nome}`);
    await redividirAutomaticas(env, eu.casa_id);
    return { id: r.meta.last_row_id, link: `${url.origin}/#senha-${await criarLinkSenha(env, r.meta.last_row_id, 168)}` };
  }],

  ['PUT', '/moradores/:id', 'admin', async ({ env, eu, id, corpo }) => {
    const u = await achar(env, eu.casa_id, id);
    const nome = texto(corpo.nome, 'nome', 60), { email, telefone } = contato(corpo), [tipo, dia] = recebimento(corpo);
    const papel = corpo.papel === 'admin' ? 'admin' : 'morador', ativo = corpo.ativo ? 1 : 0;
    if (u.papel === 'admin' && u.ativo && (papel !== 'admin' || !ativo) && !(await outrosAdmins(env, u))) throw new Erro('A casa precisa de pelo menos um administrador.');
    const paga = ativo ? await pagaPor(env, eu.casa_id, corpo.paga_por, id) : null;
    await env.DB.prepare('UPDATE usuarios SET nome=?, email=?, telefone=?, papel=?, autonomo=?, recebe_tipo=?, recebe_dia=?, ativo=?, pendente=?, paga_por=? WHERE id=?')
      .bind(nome, email, telefone, papel, corpo.autonomo ? 1 : 0, tipo, dia, ativo, ativo ? 0 : u.pendente, paga, id).run().catch(repetido);
    // As partes em aberto desta pessoa passam para quem paga por ela (ou voltam para ela).
    if (paga !== u.paga_por) await env.DB.prepare("UPDATE cotas SET pagador_id = ? WHERE usuario_id = ? AND status = 'pendente'").bind(paga || id, id).run();
    if (!ativo) {
      // Saiu da casa: perde o acesso, e o que ela pagava pelos outros volta para cada um.
      await env.DB.batch([
        ...['sessoes', 'aparelhos', 'links_senha'].map((t) => env.DB.prepare(`DELETE FROM ${t} WHERE usuario_id = ?`).bind(id)),
        env.DB.prepare('UPDATE usuarios SET paga_por = NULL WHERE paga_por = ?').bind(id),
        env.DB.prepare("UPDATE cotas SET pagador_id = usuario_id WHERE pagador_id = ? AND usuario_id <> ? AND status = 'pendente'").bind(id, id),
      ]);
    }
    if (!!ativo !== !!u.ativo) await redividirAutomaticas(env, eu.casa_id); // entrou ou saiu da casa
    await registrar(env, eu, `alterou o cadastro de ${nome}`);
  }],

  // Pedidos de acesso: o administrador aprova (a pessoa passa a entrar) ou recusa (o pedido é apagado).
  ['POST', '/moradores/:id/aprovar', 'admin', async ({ env, eu, id }) => {
    const u = await achar(env, eu.casa_id, id);
    if (!u.pendente) throw new Erro('Este cadastro não está aguardando aprovação.');
    await env.DB.prepare('UPDATE usuarios SET pendente = 0, ativo = 1 WHERE id = ?').bind(id).run();
    await redividirAutomaticas(env, eu.casa_id);
    await registrar(env, eu, `aprovou o cadastro de ${u.nome}`);
    return { telefone: u.telefone };
  }],
  ['POST', '/moradores/:id/recusar', 'admin', async ({ env, eu, id }) => {
    const u = await achar(env, eu.casa_id, id);
    if (!u.pendente) throw new Erro('Este cadastro não está aguardando aprovação.');
    await env.DB.prepare('DELETE FROM fotos WHERE usuario_id = ?').bind(id).run();
    await env.DB.prepare('DELETE FROM usuarios WHERE id = ? AND pendente = 1').bind(id).run();
    await registrar(env, eu, `recusou o pedido de acesso de ${u.nome}`);
  }],
  // Link de convite: vale 7 dias e uma vez só. Quem se cadastra por ele entra direto, sem aprovação.
  ['POST', '/convites', 'admin', async ({ env, eu, url }) => {
    const abertos = await env.DB.prepare('SELECT COUNT(*) AS n FROM convites WHERE casa_id = ? AND usado_em IS NULL AND expira > ?').bind(eu.casa_id, Date.now()).first();
    if (abertos.n >= 20) throw new Erro('Há muitos convites sem uso. Cancele os antigos antes de criar outro.');
    const token = novoToken();
    await env.DB.prepare('INSERT INTO convites (token, casa_id, criado_por, expira) VALUES (?,?,?,?)').bind(await resumo(token), eu.casa_id, eu.id, Date.now() + 7 * 864e5).run();
    await registrar(env, eu, 'criou um link de convite');
    return { link: `${url.origin}/#convite-${token}` };
  }],
  ['DELETE', '/convites', 'admin', async ({ env, eu }) => {
    const r = await env.DB.prepare('DELETE FROM convites WHERE casa_id = ? AND usado_em IS NULL').bind(eu.casa_id).run();
    await registrar(env, eu, 'cancelou os links de convite que não foram usados');
    return { cancelados: r.meta.changes };
  }],
  // Troca o código da casa: o antigo para de funcionar na hora.
  ['POST', '/casa/codigo', 'admin', async ({ env, eu }) => {
    const codigo = novoCodigo();
    await env.DB.prepare('UPDATE casas SET codigo = ? WHERE id = ?').bind(codigo, eu.casa_id).run();
    await registrar(env, eu, 'trocou o código da casa');
    return { codigo };
  }],

  // Link para a própria pessoa criar a senha. O administrador nunca fica sabendo a senha.
  ['POST', '/moradores/:id/link', 'admin', async ({ env, eu, url, id }) => {
    const u = await achar(env, eu.casa_id, id);
    if (!u.ativo) throw new Erro('Reative o morador antes de enviar o link.');
    const link = `${url.origin}/#senha-${await criarLinkSenha(env, id, 48)}`;
    if (id !== eu.id) await avisar(env, id, { titulo: 'Link de nova senha criado', texto: `${eu.nome} criou um link para você trocar a senha. Se você não pediu, fale com ele(a).`, link: 'avisos' });
    await registrar(env, eu, `criou um link de senha para ${u.nome}`);
    return { link };
  }],

  ['POST', '/moradores/:id/cobrar', 'admin', async ({ env, eu, id }) => {
    const u = await achar(env, eu.casa_id, id);
    const { results } = await env.DB.prepare("SELECT SUM(q.valor) AS valor, c.descricao FROM cotas q JOIN contas c ON c.id = q.conta_id WHERE q.pagador_id = ? AND q.status = 'pendente' AND c.excluida = 0 GROUP BY c.id ORDER BY c.vencimento").bind(id).all();
    if (!results.length) throw new Erro(`${u.nome} não tem nada em aberto.`);
    const total = reais(results.reduce((s, q) => s + q.valor, 0));
    // No máximo um lembrete manual por hora para a mesma pessoa.
    const r = await avisar(env, id, { chave: `cobrar:${id}:${new Date().toISOString().slice(0, 13)}`, alarme: 1, titulo: `Lembrete da casa: faltam ${total}`, texto: results.map((q) => `${q.descricao}: ${reais(q.valor)}`).join(', ') });
    return { novo: r.novo, aparelhos: r.aparelhos, total, telefone: u.telefone };
  }],

  ['PUT', '/casa', 'admin', async ({ env, eu, corpo }) => {
    const n = corpo.moradores === undefined || corpo.moradores === '' ? 0 : Number(corpo.moradores);
    if (!Number.isInteger(n) || n < 0 || n > 30) throw new Erro('Confira quantas pessoas dividem as contas (até 30).');
    const antes = await env.DB.prepare('SELECT moradores FROM casas WHERE id = ?').bind(eu.casa_id).first();
    await env.DB.prepare('UPDATE casas SET nome = ?, sabado_util = ?, moradores = ? WHERE id = ?').bind(texto(corpo.nome, 'nome da casa', 60), corpo.sabado_util ? 1 : 0, n, eu.casa_id).run();
    // Mudou o número de pessoas: refaz a divisão das contas automáticas em que ninguém pagou ainda.
    // Refaz a divisão de todas as contas "de todos" (o número de pessoas pode ter mudado).
    const refeitas = await redividirAutomaticas(env, eu.casa_id);
    if (antes.moradores !== n) await registrar(env, eu, `definiu que ${n || 'só quem tem cadastro'} ${n ? 'pessoas dividem' : 'divide'} as contas`);
    return { refeitas };
  }],

  // Quando e com que frequência os moradores são lembrados de pagar. Só o administrador muda.
  ['PUT', '/casa/lembretes', 'admin', async ({ env, eu, corpo }) => {
    const antes = DIAS_ANTES.filter((n) => corpo['antes_' + n]), atraso = Number(corpo.atraso), vezes = Number(corpo.vezes);
    if (!ATRASO.includes(atraso) || ![1, 2].includes(vezes)) throw new Erro('Confira as opções de lembrete.');
    await env.DB.prepare('UPDATE casas SET lembra_salario = ?, lembra_antes = ?, lembra_dia = ?, lembra_atraso = ?, lembra_vezes = ? WHERE id = ?')
      .bind(corpo.salario ? 1 : 0, antes.join(','), corpo.dia ? 1 : 0, atraso, vezes, eu.casa_id).run();
    await registrar(env, eu, 'mudou as regras de lembrete da casa');
  }],

  ['GET', '/chaves', 'logado', async ({ env, eu }) => ({
    chaves: (await env.DB.prepare('SELECT id, apelido, tipo, chave, titular, cidade FROM chaves_pix WHERE casa_id = ? AND ativo = 1 ORDER BY id').bind(eu.casa_id).all()).results,
  })],
  ['POST', '/chaves', 'admin', async ({ env, eu, corpo }) => {
    const chave = normalizarChave(corpo.tipo, corpo.chave);
    const apelido = texto(corpo.apelido, 'apelido', 40), titular = texto(corpo.titular, 'nome de quem recebe', 60);
    const r = await env.DB.prepare('INSERT INTO chaves_pix (casa_id, apelido, tipo, chave, titular, cidade) VALUES (?,?,?,?,?,?)')
      .bind(eu.casa_id, apelido, corpo.tipo, chave, titular, texto(corpo.cidade, 'cidade', 40)).run();
    // Contas em aberto que ainda não tinham chave passam a usar esta.
    await env.DB.batch([
      env.DB.prepare('UPDATE contas SET pix_id = ? WHERE casa_id = ? AND pix_id IS NULL AND excluida = 0').bind(r.meta.last_row_id, eu.casa_id),
      env.DB.prepare('UPDATE contas_fixas SET pix_id = ? WHERE casa_id = ? AND pix_id IS NULL').bind(r.meta.last_row_id, eu.casa_id),
    ]);
    await registrar(env, eu, `cadastrou a chave Pix "${apelido}" (${titular})`);
    return { id: r.meta.last_row_id };
  }],
  ['PUT', '/chaves/:id', 'admin', async ({ env, eu, id, corpo }) => {
    const c = await env.DB.prepare('SELECT * FROM chaves_pix WHERE id = ? AND casa_id = ? AND ativo = 1').bind(id, eu.casa_id).first();
    if (!c) throw new Erro('Chave não encontrada.', 404);
    const chave = normalizarChave(corpo.tipo, corpo.chave), apelido = texto(corpo.apelido, 'apelido', 40), titular = texto(corpo.titular, 'nome de quem recebe', 60);
    await env.DB.prepare('UPDATE chaves_pix SET apelido = ?, tipo = ?, chave = ?, titular = ?, cidade = ? WHERE id = ?').bind(apelido, corpo.tipo, chave, titular, texto(corpo.cidade, 'cidade', 40), id).run();
    // Mudar a chave muda para onde o dinheiro vai: fica no histórico.
    await registrar(env, eu, chave !== c.chave ? `trocou a chave Pix "${apelido}" (agora de ${titular})` : `alterou os dados da chave Pix "${apelido}"`);
  }],
  ['DELETE', '/chaves/:id', 'admin', async ({ env, eu, id }) => {
    const c = await env.DB.prepare('SELECT apelido FROM chaves_pix WHERE id = ? AND casa_id = ? AND ativo = 1').bind(id, eu.casa_id).first();
    if (!c) throw new Erro('Chave não encontrada.', 404);
    await env.DB.batch([
      env.DB.prepare('UPDATE chaves_pix SET ativo = 0 WHERE id = ?').bind(id),
      env.DB.prepare('UPDATE contas SET pix_id = NULL WHERE pix_id = ? AND EXISTS (SELECT 1 FROM cotas q WHERE q.conta_id = contas.id AND q.status = \'pendente\')').bind(id),
      env.DB.prepare('UPDATE contas_fixas SET pix_id = NULL WHERE pix_id = ?').bind(id),
    ]);
    await registrar(env, eu, `removeu a chave Pix "${c.apelido}"`);
  }],
];
