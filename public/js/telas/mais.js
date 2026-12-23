// Menu "Mais" e as telas de cada pessoa: avisos, lembretes, letras e cores, perfil.
import { api, html, estado, acoes, envios, recado, icone, avatar, opcoes, marcado, guardar, dataHora, recarregar, campoFoto, carregarFotos, perguntar, fechar, SOBRE } from '../nucleo/base.js';
import { situacaoPush, textoPush, desligarPush } from '../nucleo/alarme.js';

export const volta = html`<a class="voltar" href="#mais">${icone('antes')} Mais</a>`;
const item = (l, t, s) => html`<li><a class="cheio" href="#${l}"><div><b>${t}</b><span>${s}</span></div>${icone('depois')}</a></li>`;

export function mais() {
  const eu = estado.eu, a = eu.papel === 'admin';
  return html`<div class="pilha"><div class="com-av">${avatar(eu.nome, eu.id)}<div><h1>${eu.nome}</h1><span class="nota">${eu.casa.nome}${a ? ' · administrador' : ''}</span></div></div>
  <section class="cartao"><ul class="lista">${item('relatorio', 'Relatório', 'Totais por período e por categoria')}${eu.autonomo ? item('empresa', 'Gastos da empresa', 'Notas, materiais, impostos') : ''}${item('lembretes', 'Lembretes e som', 'Notificações neste aparelho')}${item('perfil', 'Meu perfil', 'Foto, contato, dia do salário e senha')}${item('aparencia', 'Letras e cores', 'Aumentar as letras, tema escuro')}</ul></section>
  ${a ? html`<section class="cartao"><h2>Administração da casa</h2><ul class="lista">${item('moradores', 'Moradores', 'Cadastrar, enviar acesso e definir quem paga por quem')}${item('chaves', 'Chaves Pix', 'Para onde vai o dinheiro')}${item('fixas', 'Contas que se repetem', 'Luz, água, internet')}${item('regras-lembrete', 'Lembretes de pagamento', 'Quando e quantas vezes avisar os moradores')}${item('casa', 'Dados da casa', 'Nome e contagem de dias úteis')}${item('historico', 'Histórico', 'Quem fez o quê')}</ul></section>` : ''}
  <section class="cartao sobre"><h2>Sobre a plataforma</h2><dl class="dados"><div><dt>Aplicativo</dt><dd>Casa em Dia ${SOBRE.versao}</dd></div><div><dt>Desenvolvido por</dt><dd><a href="${SOBRE.site}" target="_blank" rel="noopener">${SOBRE.empresa}</a></dd></div><div><dt>Contato e suporte</dt><dd>${SOBRE.contato}</dd></div></dl></section>
  <p><button class="leve" data-a="sair">Sair deste aparelho</button></p></div>`;
}
acoes.sair = async () => { await desligarPush().catch(() => {}); await api('POST', '/sair'); location.hash = 'entrar'; location.reload(); };

export async function avisos() {
  const { avisos: l } = await api('GET', '/avisos');
  api('POST', '/avisos/lidos').then(() => { estado.naoLidos = 0; const n = document.querySelector('.sino i'); if (n) n.hidden = true; }).catch(() => {});
  return html`<div class="topo"><h1>Avisos</h1></div>${l.length ? html`<section class="cartao"><ul class="lista">${l.map((a) => html`<li class="${a.lido ? '' : 'novo'}"><a class="cheio" href="#${a.link}"><div><b>${a.titulo}</b><span>${a.texto}</span><small>${dataHora(a.criado_em)}</small></div></a></li>`)}</ul></section>` : html`<p class="vazio">Nenhum aviso por enquanto.</p>`}`;
}

// Frases que explicam as regras de lembrete da casa.
export function quandoLembra(r) {
  const l = [], dias = [...r.antes].sort((a, b) => b - a).map((n) => (n === 1 ? '1 dia' : n + ' dias'));
  if (r.salario) l.push('No dia em que o seu salário cai');
  if (dias.length) l.push((dias.length > 1 ? dias.slice(0, -1).join(', ') + ' e ' + dias[dias.length - 1] : dias[0]) + ' antes do vencimento');
  if (r.dia) l.push('No dia do vencimento');
  if (r.atraso) l.push((r.atraso === 1 ? 'Todo dia' : r.atraso === 7 ? 'Uma vez por semana' : `A cada ${r.atraso} dias`) + ', enquanto a conta estiver atrasada');
  l.push(r.vezes === 2 ? 'Os lembretes saem às 8h. Às 18h o app insiste no que vence hoje ou está atrasado' : 'Os lembretes saem uma vez por dia, às 8h');
  return l;
}
export async function lembretes() {
  const s = await situacaoPush();
  return html`${volta}<div class="topo"><h1>Lembretes e som</h1></div><div class="pilha">
  <section class="cartao"><h2>Com o app fechado</h2><p>${textoPush[s]}</p>${s === 'desligada' ? html`<button data-a="ligarPush">Ligar notificações</button>` : s === 'ligada' ? html`<div class="botoes"><button data-a="testarPush">Enviar um teste</button><button class="leve" data-a="desligarPush">Desligar</button></div>` : ''}
  <p class="nota">O volume é o da notificação do celular. Para ouvir melhor, aumente o volume de notificações nas configurações do aparelho.</p><details><summary>O teste não apareceu?</summary><ul class="simples"><li>Desligue o modo "Não perturbe" (a lua no alto da tela): ele esconde ou silencia as notificações.</li><li>Nas configurações do celular, em Apps, abra o Chrome (ou o Casa em Dia, se instalou) e permita as notificações.</li><li>Em celulares Xiaomi, Samsung e Motorola, tire a restrição de bateria desse app. No Xiaomi, ligue também o "Início automático".</li></ul></details></section>
  <section class="cartao"><h2>Com o app aberto</h2><p>Um alarme alto toca até você responder.</p><button data-a="testarSom">Ouvir o alarme</button><label class="marca"><input type="checkbox" id="com-som" ${marcado(guardar('som') !== 'nao')}> Tocar o alarme neste aparelho</label></section>
  <section class="cartao"><h2>Quando o app lembra</h2><ul class="simples">${quandoLembra(estado.eu.casa.lembretes).map((t) => html`<li>${t}</li>`)}<li>Quando alguém paga, assume uma parte ou escreve no chat (sem alarme)</li></ul><p class="nota">${estado.eu.papel === 'admin' ? html`Você define essas regras em <a href="#regras-lembrete">Lembretes de pagamento</a>.` : 'Quem define essas regras é o administrador da casa.'}</p></section></div>`;
}
document.addEventListener('change', (e) => {
  if (e.target.id === 'com-som') guardar('som', e.target.checked ? 'sim' : 'nao');
  if (e.target.name === 'letra' || e.target.name === 'tema') { guardar(e.target.name, e.target.value); aplicarAparencia(); }
});
export function aplicarAparencia() {
  document.documentElement.style.fontSize = { normal: '', grande: '118%', enorme: '137%' }[guardar('letra') || 'normal'] || '';
  const t = guardar('tema'); if (t === 'claro' || t === 'escuro') document.documentElement.setAttribute('data-theme', t === 'claro' ? 'light' : 'dark'); else if (!window.CASA_DEMO) document.documentElement.removeAttribute('data-theme');
  if (guardar('menu') === 'fino') document.body.classList.add('menu-fino');
}
const escolha = (n, l, at) => html`<div class="escolhas">${l.map((o) => html`<label class="marca"><input type="radio" name="${n}" value="${o[0]}" ${marcado(o[0] === at)}> ${o[1]}</label>`)}</div>`;
export const aparencia = () => html`${volta}<div class="topo"><h1>Letras e cores</h1></div><div class="duas"><section class="cartao"><h2>Tamanho das letras</h2>${escolha('letra', [['normal', 'Normal'], ['grande', 'Grande'], ['enorme', 'Muito grande']], guardar('letra') || 'normal')}</section><section class="cartao"><h2>Cores</h2>${escolha('tema', [['auto', 'Igual ao aparelho'], ['claro', 'Claro'], ['escuro', 'Escuro']], guardar('tema') || 'auto')}</section></div>`;

export const salario = (u) => html`<label>Quando recebe o salário<select name="recebe_tipo">${opcoes([['util', 'Dia útil do mês'], ['fixo', 'Dia fixo do mês']], u.recebe_tipo)}</select></label><label>Qual dia<input name="recebe_dia" type="number" inputmode="numeric" min="1" max="31" required value="${u.recebe_dia}"><small>Para o 5º dia útil, digite 5.</small></label>`;
export const contatos = (u) => html`<label>Nome<input name="nome" required maxlength="60" value="${u.nome}"></label><label>WhatsApp com DDD<input name="telefone" type="tel" inputmode="tel" value="${(u.telefone || '').replace(/^55/, '')}"></label><label>E-mail<input name="email" type="email" value="${u.email || ''}"></label>`;
export const perfil = () => { const u = estado.eu; return html`${volta}<div class="topo"><h1>Meu perfil</h1></div><div class="pilha"><form data-f="foto" class="cartao cad"><h2 class="toda">Foto de perfil</h2><p class="nota toda">Aparece ao lado do seu nome para todos da casa. Sem foto, ficam as iniciais.</p>${campoFoto(u.nome, u.id, u.fotos[u.id] ? 'Trocar a foto' : 'Escolher uma foto')}<div class="acoes-form"><p class="erro" role="alert"></p><div class="botoes"><button type="submit">Salvar foto</button>${u.fotos[u.id] ? html`<button type="button" class="leve" data-a="tirarFoto">Remover foto</button>` : ''}</div></div></form>
  <form data-f="perfil" class="cartao cad"><h2 class="toda">Meus dados</h2>${contatos(u)}${salario(u)}<label class="marca toda"><input type="checkbox" name="autonomo" ${marcado(u.autonomo)}> Sou autônomo e quero anotar os gastos da empresa</label><div class="acoes-form"><p class="erro" role="alert"></p><button type="submit">Salvar</button></div></form>
  <form data-f="senha" class="cartao cad"><h2 class="toda">Trocar a senha</h2><label>Senha atual<input type="password" name="atual" required autocomplete="current-password"></label><label>Nova senha<input type="password" name="nova" required minlength="8" autocomplete="new-password"></label><div class="acoes-form"><p class="erro" role="alert"></p><button type="submit" class="leve">Trocar senha</button></div></form></div>`; };
envios.perfil = async (d) => { await api('PUT', '/eu', d); estado.eu = await api('GET', '/eu'); recado('Perfil salvo.'); recarregar(); };
const fotoMudou = async (r, t) => { estado.eu.fotos = r.fotos; await carregarFotos(r.fotos); recado(t); recarregar(); };
envios.foto = async (d) => { if (!d.foto) throw new Error('Escolha uma foto primeiro.'); await fotoMudou(await api('PUT', '/eu/foto', { foto: d.foto }), 'Foto salva.'); };
acoes.tirarFoto = () => perguntar('Remover a foto de perfil?', 'No lugar dela voltam a aparecer as iniciais do seu nome.', 'Remover', 'tirarFotoSim', {}, 1);
acoes.tirarFotoSim = async () => { fechar(); await fotoMudou(await api('DELETE', '/eu/foto'), 'Foto removida.'); };
envios.senha = async (d, f) => { await api('POST', '/eu/senha', d); f.reset(); recado('Senha trocada. Os outros aparelhos vão pedir a nova.'); };
