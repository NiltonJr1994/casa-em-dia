// Primeira configuração, entrar, sair e recuperar a senha.
import { Erro, json, texto, agora } from '../util.js';
import { criarHash, conferirSenha, abrirSessao, lerToken, resumo, biscoito, criarLinkSenha } from '../seguranca.js';
import { normalizarTelefone } from '../pix.js';
import { avisarAdmins } from '../avisos.js';
import { novoCodigo } from '../protecao.js';
import { redividirAutomaticas } from './contas.js';
import { lerFoto, guardarFoto } from '../fotos.js';

const haCasa = (env) => env.DB.prepare('SELECT id FROM casas LIMIT 1').first();
const ehLocal = (url) => /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(url.hostname);

export function contato(corpo) {
  const email = texto(corpo.email, 'e-mail', 120, false).toLowerCase() || null;
  const bruto = texto(corpo.telefone, 'WhatsApp', 30, false);
  const telefone = bruto ? normalizarTelefone(bruto) : null;
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Erro('Esse e-mail não parece correto.');
  if (bruto && !telefone) throw new Erro('Digite o WhatsApp com DDD. Exemplo: 22 99999-0000.');
  if (!email && !telefone) throw new Erro('Informe o e-mail ou o WhatsApp.');
  return { email, telefone };
}

async function acharConvite(env, token) {
  const t = /^[0-9a-f]{64}$/.test(String(token || '')) ? await resumo(token) : '';
  const c = t && (await env.DB.prepare('SELECT v.token, v.casa_id, c.nome AS casa_nome, u.nome AS de FROM convites v JOIN casas c ON c.id = v.casa_id JOIN usuarios u ON u.id = v.criado_por WHERE v.token = ? AND v.usado_em IS NULL AND v.expira > ?').bind(t, Date.now()).first());
  if (!c) throw new Erro('Este convite não vale mais: já foi usado, foi cancelado ou venceu. Peça outro ao administrador.');
  return c;
}
const buscarLogin = (env, login) => {
  const l = String(login || '').trim().toLowerCase();
  return env.DB.prepare('SELECT * FROM usuarios WHERE (ativo = 1 OR pendente = 1) AND (email = ? OR telefone = ?)').bind(l, normalizarTelefone(l) || '-').first();
};

async function mandarEmail(env, para, assunto, html) {
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST', headers: { Authorization: 'Bearer ' + env.RESEND_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: env.EMAIL_REMETENTE, to: [para], subject: assunto, html }),
  });
  if (!r.ok) console.error('Resend', r.status, await r.text());
}

export default [
  ['GET', '/situacao', 'livre', async ({ env, url }) => ({ instalada: !!(await haCasa(env)), pedeCodigo: !ehLocal(url) && !env.demo })],

  ['POST', '/instalar', 'livre', async ({ env, req, url, corpo }) => {
    if (await haCasa(env)) throw new Erro('A casa já foi criada. Entre com o seu acesso.');
    // Na internet, só quem tem o código de instalação consegue criar a primeira casa.
    if (!ehLocal(url) && !env.demo && (!env.CODIGO_INSTALACAO || corpo.codigo !== env.CODIGO_INSTALACAO)) throw new Erro('Código de instalação incorreto.', 403);
    const casa = texto(corpo.casa, 'nome da casa', 60), nome = texto(corpo.nome, 'seu nome', 60), foto = lerFoto(corpo.foto);
    const { email, telefone } = contato(corpo);
    const senha = await criarHash(corpo.senha);
    const c = await env.DB.prepare('INSERT INTO casas (nome, codigo, criado_em) VALUES (?,?,?)').bind(casa, novoCodigo(), agora()).run();
    const u = await env.DB.prepare("INSERT INTO usuarios (casa_id, nome, email, telefone, senha, papel, autonomo, criado_em) VALUES (?,?,?,?,?,'admin',?,?)")
      .bind(c.meta.last_row_id, nome, email, telefone, senha, corpo.autonomo ? 1 : 0, agora()).run();
    if (foto) await guardarFoto(env, c.meta.last_row_id, u.meta.last_row_id, foto);
    return json({ ok: true }, 200, await abrirSessao(req, env, u.meta.last_row_id));
  }, 'acesso'],

  ['POST', '/entrar', 'livre', async ({ env, req, corpo }) => {
    const u = await buscarLogin(env, corpo.login);
    if (u && u.bloqueado_ate > Date.now()) throw new Erro('Muitas tentativas. Espere 15 minutos ou peça uma nova senha.', 429);
    const { certa, antiga } = await conferirSenha(corpo.senha, u && u.senha);
    if (!certa) {
      if (u) await env.DB.prepare('UPDATE usuarios SET bloqueado_ate = CASE WHEN tentativas >= 4 THEN ? ELSE 0 END, tentativas = CASE WHEN tentativas >= 4 THEN 0 ELSE tentativas + 1 END WHERE id = ?').bind(Date.now() + 9e5, u.id).run();
      throw new Erro('Não reconhecemos esse acesso. Confira o e-mail ou WhatsApp e a senha.', 401);
    }
    // Só depois da senha certa a pessoa fica sabendo que o cadastro existe e está esperando.
    if (u.pendente) throw new Erro('Seu cadastro ainda aguarda a aprovação do administrador da casa.', 403);
    await env.DB.prepare('UPDATE usuarios SET tentativas = 0, bloqueado_ate = 0, senha = ? WHERE id = ?').bind(antiga ? await criarHash(corpo.senha) : u.senha, u.id).run();
    return json({ ok: true }, 200, await abrirSessao(req, env, u.id));
  }, 'acesso'],

  // Pedir acesso: a pessoa se cadastra com o código da casa e espera um administrador aprovar.
  ['POST', '/pedir-acesso', 'livre', async ({ env, corpo }) => {
    const codigo = String(corpo.codigo || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const casa = codigo.length === 6 ? await env.DB.prepare('SELECT id FROM casas WHERE codigo = ?').bind(codigo).first() : null;
    if (!casa) throw new Erro('Código da casa incorreto. Peça o código a um administrador.');
    const nome = texto(corpo.nome, 'seu nome', 60), { email, telefone } = contato(corpo), foto = lerFoto(corpo.foto), senha = await criarHash(corpo.senha);
    const fila = await env.DB.prepare('SELECT COUNT(*) AS n FROM usuarios WHERE casa_id = ? AND pendente = 1').bind(casa.id).first();
    if (fila.n >= 10) throw new Erro('Há muitos pedidos aguardando nesta casa. Fale com o administrador.', 429);
    try {
      const novo = await env.DB.prepare('INSERT INTO usuarios (casa_id, nome, email, telefone, senha, ativo, pendente, criado_em) VALUES (?,?,?,?,?,0,1,?)').bind(casa.id, nome, email, telefone, senha, agora()).run();
      if (foto) await guardarFoto(env, casa.id, novo.meta.last_row_id, foto);
    } catch (e) {
      if (/UNIQUE/.test(String(e && e.message))) throw new Erro('Já existe um cadastro com esse e-mail ou WhatsApp. Se for seu, use "Esqueci minha senha".');
      throw e;
    }
    await avisarAdmins(env, casa.id, { titulo: `${nome} pediu acesso à casa`, texto: 'Abra Moradores para aprovar ou recusar. Só aprove quem você conhece.', link: 'moradores' });
    return { ok: true };
  }, 'acesso'],

  ['POST', '/sair', 'livre', async ({ env, req }) => {
    const t = lerToken(req, env);
    if (t) await env.DB.prepare('DELETE FROM sessoes WHERE token = ?').bind(await resumo(t)).run();
    if (env.demo) { env.demo.token = ''; return { ok: true }; }
    return json({ ok: true }, 200, { 'Set-Cookie': biscoito(req, '', 0) });
  }],

  // Convite do administrador: a tela confere se o link ainda vale antes de mostrar o formulário.
  ['POST', '/convite/ver', 'livre', async ({ env, corpo }) => {
    const c = await acharConvite(env, corpo.token);
    return { casa: c.casa_nome, de: c.de };
  }, 'acesso'],
  // Cadastro pelo convite: entra direto, sem aprovação. O link deixa de valer.
  ['POST', '/convite/usar', 'livre', async ({ env, req, corpo }) => {
    const c = await acharConvite(env, corpo.token);
    const nome = texto(corpo.nome, 'seu nome', 60), { email, telefone } = contato(corpo), foto = lerFoto(corpo.foto), senha = await criarHash(corpo.senha);
    const marca = await env.DB.prepare('UPDATE convites SET usado_em = ? WHERE token = ? AND usado_em IS NULL').bind(agora(), c.token).run();
    if (!marca.meta.changes) throw new Erro('Este convite já foi usado. Peça outro ao administrador.');
    let id;
    try {
      id = (await env.DB.prepare('INSERT INTO usuarios (casa_id, nome, email, telefone, senha, criado_em) VALUES (?,?,?,?,?,?)').bind(c.casa_id, nome, email, telefone, senha, agora()).run()).meta.last_row_id;
    } catch (e) {
      await env.DB.prepare('UPDATE convites SET usado_em = NULL WHERE token = ?').bind(c.token).run(); // o convite continua valendo
      if (/UNIQUE/.test(String(e && e.message))) throw new Erro('Já existe um cadastro com esse e-mail ou WhatsApp. Se for seu, use "Esqueci minha senha".');
      throw e;
    }
    await env.DB.prepare('UPDATE convites SET usado_por = ? WHERE token = ?').bind(id, c.token).run();
    if (foto) await guardarFoto(env, c.casa_id, id, foto);
    await redividirAutomaticas(env, c.casa_id);
    await avisarAdmins(env, c.casa_id, { titulo: `${nome} entrou na casa pelo convite`, texto: 'O cadastro já está liberado. As contas automáticas em aberto foram divididas de novo.', link: 'moradores' });
    return json({ ok: true }, 200, await abrirSessao(req, env, id));
  }, 'acesso'],

  // Responde sempre a mesma coisa, para ninguém descobrir quem tem cadastro.
  ['POST', '/esqueci', 'livre', async ({ env, ctx, url, corpo }) => {
    const u = await buscarLogin(env, corpo.login);
    const tarefa = async () => {
      if (!u || !u.ativo) return;
      const hora = new Date().toISOString().slice(0, 13);
      const r = await env.DB.prepare('INSERT OR IGNORE INTO config (chave, valor) VALUES (?,?)').bind(`esqueci:${u.id}:${hora}`, '1').run();
      if (!r.meta.changes) return; // no máximo um pedido por hora
      if (u.email && env.RESEND_KEY && env.EMAIL_REMETENTE) {
        const link = `${url.origin}/#senha-${await criarLinkSenha(env, u.id, 2)}`;
        await mandarEmail(env, u.email, 'Crie uma nova senha', `<p>Recebemos um pedido para criar uma nova senha no app da casa.</p><p><a href="${link}">Criar nova senha</a></p><p>O link vale por 2 horas. Se não foi você, ignore este e-mail.</p>`);
      }
      await avisarAdmins(env, u.casa_id, { titulo: `${u.nome} esqueceu a senha`, texto: 'Abra Moradores e envie o link de nova senha pelo WhatsApp.', link: 'moradores' }, u.id);
    };
    if (ctx) ctx.waitUntil(tarefa()); else await tarefa();
    return { ok: true };
  }, 'acesso'],

  ['POST', '/nova-senha', 'livre', async ({ env, req, corpo }) => {
    const t = await resumo(String(corpo.token || ''));
    const l = await env.DB.prepare('SELECT l.usuario_id, u.casa_id FROM links_senha l JOIN usuarios u ON u.id = l.usuario_id WHERE l.token = ? AND l.expira > ? AND u.ativo = 1').bind(t, Date.now()).first();
    if (!l) throw new Erro('Este link já foi usado ou venceu. Peça um novo ao administrador.');
    const foto = lerFoto(corpo.foto), senha = await criarHash(corpo.senha);
    if (foto) await guardarFoto(env, l.casa_id, l.usuario_id, foto);
    await env.DB.batch([
      env.DB.prepare('UPDATE usuarios SET senha = ?, tentativas = 0, bloqueado_ate = 0 WHERE id = ?').bind(senha, l.usuario_id),
      env.DB.prepare('DELETE FROM links_senha WHERE usuario_id = ?').bind(l.usuario_id),
      env.DB.prepare('DELETE FROM sessoes WHERE usuario_id = ?').bind(l.usuario_id),
    ]);
    return json({ ok: true }, 200, await abrirSessao(req, env, l.usuario_id));
  }, 'acesso'],
];
