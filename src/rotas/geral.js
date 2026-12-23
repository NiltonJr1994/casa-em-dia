// Perfil, avisos, notificações, anexos e histórico.
import { Erro, texto, agora, CATEGORIAS } from '../util.js';
import { criarHash, conferirSenha, lerToken, resumo } from '../seguranca.js';
import { contato } from './acesso.js';
import { avisar, chavePublica, enderecoPushValido } from '../avisos.js';
import { hoje } from '../datas.js';
import { novoCodigo } from '../protecao.js';
import { lerFoto, guardarFoto, fotosDaCasa, lembretesDe } from '../fotos.js';

export const registrar = (env, eu, t) => env.DB.prepare('INSERT INTO historico (casa_id, usuario_id, texto, criado_em) VALUES (?,?,?,?)').bind(eu.casa_id, eu.id, t, agora()).run();

// Confere se o anexo foi enviado por esta pessoa e define se a casa toda pode ver.
export async function anexoMeu(env, eu, id, daCasa) {
  if (!id) return null;
  const r = await env.DB.prepare('UPDATE anexos SET da_casa = ? WHERE id = ? AND usuario_id = ?').bind(daCasa, id, eu.id).run();
  if (!r.meta.changes) throw new Erro('Envie o comprovante de novo.');
  return id;
}

const MAX_ARQUIVO = 1200000; // o banco D1 aceita até 2 MB por linha
const TIPOS = [['image/jpeg', '/9j/'], ['image/png', 'iVBORw0KGgo'], ['application/pdf', 'JVBERi0']];

export default [
  ['GET', '/eu', 'logado', async ({ env, eu }) => {
    // Só o administrador vê o código da casa. Casas criadas antes da versão 0.3 ganham um agora.
    let codigo = eu.papel === 'admin' ? eu.casa_codigo : undefined;
    if (eu.papel === 'admin' && !codigo) { codigo = novoCodigo(); await env.DB.prepare('UPDATE casas SET codigo = ? WHERE id = ? AND codigo IS NULL').bind(codigo, eu.casa_id).run(); }
    return {
    id: eu.id, nome: eu.nome, email: eu.email, telefone: eu.telefone, papel: eu.papel, autonomo: eu.autonomo, recebe_tipo: eu.recebe_tipo, recebe_dia: eu.recebe_dia,
    casa: { nome: eu.casa_nome, sabado_util: eu.sabado_util, codigo, lembretes: lembretesDe(eu), moradores: eu.casa_moradores || 0, cadastrados: (await env.DB.prepare('SELECT COUNT(*) AS n FROM usuarios WHERE casa_id = ? AND ativo = 1').bind(eu.casa_id).first()).n }, hoje: hoje(), categorias: CATEGORIAS,
    fotos: await fotosDaCasa(env, eu.casa_id),
    };
  }],
  ['PUT', '/eu', 'logado', async ({ env, eu, corpo }) => {
    const { email, telefone } = contato(corpo), tipo = corpo.recebe_tipo === 'fixo' ? 'fixo' : 'util', dia = Number(corpo.recebe_dia);
    if (!Number.isInteger(dia) || dia < 1 || dia > (tipo === 'util' ? 15 : 31)) throw new Erro('Confira o dia em que você recebe.');
    await env.DB.prepare('UPDATE usuarios SET nome=?, email=?, telefone=?, autonomo=?, recebe_tipo=?, recebe_dia=? WHERE id=?').bind(texto(corpo.nome, 'nome', 60), email, telefone, corpo.autonomo ? 1 : 0, tipo, dia, eu.id).run()
      .catch((e) => { throw /UNIQUE/.test(e.message) ? new Erro('Já existe alguém com esse e-mail ou WhatsApp.') : e; });
  }],
  // Foto de perfil: aparece para todos os moradores ao lado do nome.
  ['PUT', '/eu/foto', 'logado', async ({ env, eu, corpo }) => {
    const f = lerFoto(corpo.foto);
    if (!f) throw new Erro('Escolha uma foto.');
    await guardarFoto(env, eu.casa_id, eu.id, f);
    return { fotos: await fotosDaCasa(env, eu.casa_id) };
  }],
  ['DELETE', '/eu/foto', 'logado', async ({ env, eu }) => {
    await env.DB.prepare('DELETE FROM fotos WHERE usuario_id = ?').bind(eu.id).run();
    return { fotos: await fotosDaCasa(env, eu.casa_id) };
  }],
  ['GET', '/fotos/:id', 'logado', async ({ env, eu, id }) => {
    const f = await env.DB.prepare('SELECT dados FROM fotos WHERE usuario_id = ? AND casa_id = ?').bind(id, eu.casa_id).first();
    if (!f) throw new Erro('Foto não encontrada.', 404);
    // O endereço leva a versão da foto (?v=), então o navegador pode guardar por muito tempo.
    return new Response(Uint8Array.from(atob(f.dados), (c) => c.charCodeAt(0)), { headers: { 'Content-Type': 'image/jpeg', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, max-age=31536000, immutable', 'Content-Security-Policy': "default-src 'none'" } });
  }],
  ['POST', '/eu/senha', 'logado', async ({ env, req, eu, corpo }) => {
    if (!(await conferirSenha(corpo.atual, eu.senha)).certa) throw new Erro('A senha atual não confere.');
    const nova = await criarHash(corpo.nova);
    await env.DB.batch([
      env.DB.prepare('UPDATE usuarios SET senha = ? WHERE id = ?').bind(nova, eu.id),
      env.DB.prepare('DELETE FROM sessoes WHERE usuario_id = ? AND token <> ?').bind(eu.id, await resumo(lerToken(req, env))),
    ]);
  }],

  ['GET', '/avisos', 'logado', async ({ env, eu }) => ({
    avisos: (await env.DB.prepare('SELECT id, alarme, titulo, texto, link, lido, criado_em FROM avisos WHERE usuario_id = ? ORDER BY id DESC LIMIT 40').bind(eu.id).all()).results,
    // mensagens do chat que a pessoa ainda não viu
    fotos: await fotosDaCasa(env, eu.casa_id),
    chat: (await env.DB.prepare('SELECT COUNT(*) AS n FROM mensagens WHERE casa_id = ?1 AND usuario_id <> ?2 AND apagada = 0 AND id > COALESCE((SELECT ultima FROM chat_lido WHERE usuario_id = ?2), 0)').bind(eu.casa_id, eu.id).first()).n,
  })],
  ['POST', '/avisos/lidos', 'logado', async ({ env, eu }) => { await env.DB.prepare('UPDATE avisos SET lido = 1 WHERE usuario_id = ? AND lido = 0').bind(eu.id).run(); }],

  ['GET', '/push', 'logado', async ({ env }) => ({ chave: await chavePublica(env) })],
  ['POST', '/push', 'logado', async ({ env, eu, corpo }) => {
    if (!enderecoPushValido(corpo.endereco)) throw new Erro('Este navegador não aceita notificações.');
    // Chamada toda vez que o app abre. Só grava se algo mudou.
    const chaveOk = (v, n) => (typeof v === 'string' && /^[A-Za-z0-9_-]+$/.test(v) && v.length === n ? v : null), p = chaveOk(corpo.p256dh, 87), a = chaveOk(corpo.auth, 22);
    await env.DB.prepare(`INSERT INTO aparelhos (usuario_id, endereco, p256dh, auth) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(endereco) DO UPDATE SET usuario_id = ?1, p256dh = ?3, auth = ?4
      WHERE usuario_id <> ?1 OR p256dh IS NOT ?3 OR auth IS NOT ?4`).bind(eu.id, corpo.endereco, p, a).run();
    const x = await env.DB.prepare('SELECT ultimo_status FROM aparelhos WHERE endereco = ?').bind(corpo.endereco).first();
    return { vencido: [404, 410].includes(x.ultimo_status) }; // o Google/Apple não aceita mais este endereço
  }],
  ['POST', '/push/remover', 'logado', async ({ env, eu, corpo }) => { await env.DB.prepare('DELETE FROM aparelhos WHERE usuario_id = ? AND endereco = ?').bind(eu.id, String(corpo.endereco || '')).run(); }],
  ['POST', '/push/teste', 'logado', async ({ env, eu }) => avisar(env, eu.id, { alarme: 1, titulo: 'Teste de lembrete', texto: 'Se você ouviu o som, está tudo certo.', link: 'avisos' })],

  ['POST', '/anexos', 'logado', async ({ env, eu, corpo }) => {
    const dados = String(corpo.dados || '');
    const tipo = TIPOS.find(([, inicio]) => dados.startsWith(inicio));
    if (!tipo || !/^[A-Za-z0-9+/]+=*$/.test(dados)) throw new Erro('Envie uma foto (JPG ou PNG) ou um PDF.');
    if (dados.length * 0.75 > MAX_ARQUIVO) throw new Erro('O arquivo é grande demais. O limite é 1,2 MB.');
    const r = await env.DB.prepare('INSERT INTO anexos (casa_id, usuario_id, nome, tipo, dados, criado_em) VALUES (?,?,?,?,?,?)').bind(eu.casa_id, eu.id, texto(corpo.nome, 'nome do arquivo', 80, false) || 'comprovante', tipo[0], dados, agora()).run();
    return { id: r.meta.last_row_id };
  }],
  ['GET', '/anexos/:id', 'logado', async ({ env, eu, id }) => {
    const a = await env.DB.prepare('SELECT * FROM anexos WHERE id = ? AND casa_id = ?').bind(id, eu.casa_id).first();
    let pode = a && (a.usuario_id === eu.id || a.da_casa);
    // Comprovantes das contas da casa: todos os moradores abrem. Os de gastos pessoais: só o dono.
    if (a && !pode) pode = !!(await env.DB.prepare('SELECT 1 AS x FROM cotas WHERE anexo_id = ?').bind(id).first());
    if (!pode) throw new Erro('Arquivo não encontrado.', 404);
    const bytes = Uint8Array.from(atob(a.dados), (c) => c.charCodeAt(0));
    return new Response(bytes, { headers: { 'Content-Type': a.tipo, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, max-age=86400', 'Content-Security-Policy': "default-src 'none'", 'Content-Disposition': `inline; filename="comprovante-${id}.${a.tipo.split('/')[1]}"` } });
  }],

  ['GET', '/historico', 'admin', async ({ env, eu }) => ({ historico: (await env.DB.prepare('SELECT h.texto, h.criado_em, u.nome FROM historico h LEFT JOIN usuarios u ON u.id = h.usuario_id WHERE h.casa_id = ? ORDER BY h.id DESC LIMIT 80').bind(eu.casa_id).all()).results })],
];
