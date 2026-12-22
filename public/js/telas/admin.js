// Telas do administrador: moradores, chaves Pix, dados da casa e histórico.
import { api, html, estado, acoes, envios, abrir, fechar, recado, icone, avatar, chip, opcoes, marcado, zap, primeiro, reais, dataHora, perguntar, recarregar } from '../nucleo/base.js';
import { volta, salario, contatos } from './mais.js';

// ---------- moradores ----------
let gente = [];
export async function moradores() {
  const resposta = await api('GET', '/moradores'), abertos = resposta.convitesAbertos || 0;
  gente = resposta.moradores;
  const nome = (id) => primeiro((gente.find((x) => x.id === id) || {}).nome);
  const pedidos = gente.filter((u) => u.pendente), cod = estado.eu.casa.codigo, convite = `Para entrar no app da nossa casa: abra ${location.origin}, toque em "Ainda não tenho acesso" e use o código ${cod}. Depois eu aprovo por aqui.`;
  gente = gente.filter((u) => !u.pendente);
  return html`${volta}<div class="topo"><h1>Moradores</h1><button data-a="morador">${icone('mais1')} Cadastrar</button></div><div class="pilha">
  ${pedidos.length ? html`<section class="cartao pedidos"><h2>Aguardando a sua aprovação</h2><p class="nota">Estas pessoas pediram acesso com o código da casa. Elas só entram depois que um administrador aprovar.</p><ul class="lista">${pedidos.map((u) => html`<li class="com-av">${avatar(u.nome, u.id)}<div><b>${u.nome}</b><span>${[u.telefone ? '+' + u.telefone : '', u.email || ''].filter(Boolean).join(' · ')}</span><span>Pediu em ${dataHora(u.criado_em)}</span></div><span class="par"><button class="pq" data-a="aprovar" data-id="${u.id}" data-n="${u.nome}">Aprovar</button><button class="leve pq" data-a="recusarPedido" data-id="${u.id}" data-n="${u.nome}">Recusar</button></span></li>`)}</ul></section>` : ''}
  <section class="cartao"><h2>Link de convite</h2><p>Para colocar alguém na casa <b>sem precisar aprovar</b>: crie um link e envie só para essa pessoa. Cada link vale para um cadastro e por 7 dias.</p><div class="botoes"><button class="pq" data-a="criarConvite">${icone('mais1')} Criar link de convite</button>${abertos ? html`<button class="leve pq" data-a="cancelarConvites">Cancelar ${abertos === 1 ? 'o link' : 'os ' + abertos + ' links'} sem uso</button>` : ''}</div>${abertos ? html`<p class="nota">${abertos === 1 ? 'Há 1 link esperando' : 'Há ' + abertos + ' links esperando'} ser usado.</p>` : ''}</section>
  <section class="cartao"><h2>Código da casa</h2><p class="codigo-casa">${cod}</p><p class="nota">Outro caminho: a pessoa pede acesso com este código e <b>você aprova aqui</b>. Passe só para quem mora na casa. Se ele vazar, gere outro: o antigo para de valer na hora.</p><div class="botoes"><a class="botao pq" target="_blank" rel="noopener" href="${zap('', convite)}">Enviar convite pelo WhatsApp</a><button class="leve pq" data-a="copiar" data-t="${cod}">Copiar código</button><button class="leve pq" data-a="novoCodigo">Gerar outro código</button></div></section>
  <section class="cartao"><h2>Quem mora na casa</h2><ul class="lista">${gente.map((u) => html`<li class="com-av ${u.ativo ? '' : 'apagado'}">${avatar(u.nome, u.id)}<div><b>${u.nome}</b><span>${u.papel === 'admin' ? 'Administrador · ' : ''}${!u.ativo ? 'Não mora mais aqui' : !u.entrou ? 'Ainda não criou a senha' : 'Recebe ' + (u.recebe_tipo === 'util' ? 'no ' + u.recebe_dia + 'º dia útil' : 'todo dia ' + u.recebe_dia)}</span>${u.paga_por ? html`<span>Quem paga a parte: <b>${nome(u.paga_por)}</b></span>` : ''}</div><b class="v">${u.devendo ? reais(u.devendo) : ''}</b><span class="par">${u.ativo && u.id !== estado.eu.id ? html`<button class="pq ${u.entrou ? 'leve' : ''}" data-a="linkSenha" data-id="${u.id}">${u.entrou ? 'Nova senha' : 'Enviar acesso'}</button>` : ''}<button class="leve pq" data-a="morador" data-id="${u.id}">Editar</button></span></li>`)}</ul></section></div>`;
}
acoes.criarConvite = async () => {
  const { link } = await api('POST', '/convites'), texto = `Você foi convidado para o app da nossa casa. Abra este link e crie seu acesso (vale uma vez, por 7 dias): ${link}`;
  recarregar();
  abrir('Link de convite criado', html`<p>Envie para <b>uma pessoa só</b>. Quem abrir este link se cadastra e entra direto, sem aprovação. Depois de usado, ele deixa de valer.</p><div class="botoes"><a class="botao" target="_blank" rel="noopener" href="${zap('', texto)}">Enviar pelo WhatsApp</a><button class="leve" data-a="copiar" data-t="${link}">Copiar link</button></div><p class="nota">Este link não aparece de novo. Se perder, crie outro.</p>`);
};
acoes.cancelarConvites = () => perguntar('Cancelar os links sem uso?', 'Quem ainda não se cadastrou por eles não consegue mais. Os moradores que já entraram continuam.', 'Cancelar links', 'cancelarConvitesSim', {}, true);
acoes.cancelarConvitesSim = async () => { await api('DELETE', '/convites'); fechar(); recado('Links cancelados.'); recarregar(); };
acoes.aprovar = (b) => perguntar(`Aprovar ${primeiro(b.dataset.n)}?`, `${b.dataset.n} passa a entrar no app, ver as contas da casa, o chat e os comprovantes. A divisão das contas já lançadas não muda; as próximas incluem essa pessoa.`, 'Aprovar acesso', 'aprovarSim', { id: b.dataset.id, n: b.dataset.n });
acoes.aprovarSim = async (b) => {
  const r = await api('POST', `/moradores/${b.dataset.id}/aprovar`), nome = primeiro(b.dataset.n);
  fechar(); recarregar();
  abrir(nome + ' já pode entrar', html`<p>O acesso foi liberado. ${nome} entra com o WhatsApp ou e-mail e a senha que criou.</p>${r.telefone ? html`<a class="botao" target="_blank" rel="noopener" href="${zap(r.telefone, `Oi, ${nome}! Seu acesso ao app da casa foi aprovado: ${location.origin}`)}">Avisar pelo WhatsApp</a>` : ''}`);
};
acoes.recusarPedido = (b) => perguntar(`Recusar o pedido de ${primeiro(b.dataset.n)}?`, 'O pedido é apagado. A pessoa não é avisada e pode pedir de novo se tiver o código.', 'Recusar', 'recusarPedidoSim', { id: b.dataset.id }, true);
acoes.recusarPedidoSim = async (b) => { await api('POST', `/moradores/${b.dataset.id}/recusar`); fechar(); recado('Pedido recusado.'); recarregar(); };
acoes.novoCodigo = () => perguntar('Gerar outro código?', 'O código atual para de funcionar na hora. Quem já entrou continua com acesso.', 'Gerar outro', 'novoCodigoSim', {});
acoes.novoCodigoSim = async () => { estado.eu.casa.codigo = (await api('POST', '/casa/codigo')).codigo; fechar(); recado('Código novo gerado.'); recarregar(); };
acoes.morador = (b) => {
  const u = gente.find((x) => x.id === +b.dataset.id) || { nome: '', recebe_tipo: 'util', recebe_dia: 5, papel: 'morador', ativo: 1 };
  const outros = gente.filter((x) => x.ativo && x.id !== u.id).map((x) => [x.id, x.nome]);
  abrir(u.id ? 'Editar morador' : 'Novo morador', html`<form data-f="morador"><input type="hidden" name="id" value="${u.id || ''}">${contatos(u)}${salario(u)}
    <label>Quem paga a parte desta pessoa<select name="paga_por">${opcoes([['', 'Ela mesma'], ...outros], u.paga_por)}</select><small>Use quando alguém sempre paga por outro morador, como um idoso. A parte entra no Pix de quem paga.</small></label>
    <label class="marca"><input type="checkbox" name="admin" ${marcado(u.papel === 'admin')}> É administrador da casa</label><label class="marca"><input type="checkbox" name="autonomo" ${marcado(u.autonomo)}> É autônomo</label>${u.id ? html`<label class="marca"><input type="checkbox" name="ativo" ${marcado(u.ativo)}> Mora na casa</label>` : ''}<p class="erro" role="alert"></p><button type="submit">Salvar</button></form>`);
};
function mostrarLink(nome, tel, link) {
  const t = `Oi, ${primeiro(nome)}! Crie sua senha do app da casa por este link: ${link}`;
  abrir('Enviar acesso para ' + primeiro(nome), html`<p>${primeiro(nome)} abre o link, cria a própria senha e já entra. Envie só para essa pessoa: o link funciona uma vez.</p><div class="botoes"><a class="botao" target="_blank" rel="noopener" href="${zap(tel, t)}">Enviar pelo WhatsApp</a><button class="leve" data-a="copiar" data-t="${link}">Copiar link</button></div>`);
}
envios.morador = async (d) => {
  const r = await api(d.id ? 'PUT' : 'POST', '/moradores' + (d.id ? '/' + d.id : ''), { ...d, papel: d.admin ? 'admin' : 'morador', paga_por: +d.paga_por || null });
  if (+d.id === estado.eu.id) estado.eu = await api('GET', '/eu');
  fechar(); recarregar();
  if (!d.id) { const u = (await api('GET', '/moradores')).moradores.find((x) => x.id === r.id); mostrarLink(u.nome, u.telefone, r.link); } else recado('Cadastro salvo.');
};
acoes.linkSenha = async (b) => { const u = gente.find((x) => x.id === +b.dataset.id), r = await api('POST', `/moradores/${u.id}/link`); mostrarLink(u.nome, u.telefone, r.link); };

// ---------- chaves Pix ----------
// Cada tipo de chave só aceita os caracteres dele, e o campo já vai formatando enquanto a pessoa digita.
const mascara = (v, molde) => { let i = 0, s = ''; for (const c of molde) { if (i >= v.length) break; s += c === '#' ? v[i++] : c; } return s; };
const REGRAS = {
  cpf: { nome: 'CPF', modo: 'numeric', dica: '000.000.000-00', falta: 'O CPF tem 11 números.', f: (v) => mascara(v.replace(/\D/g, '').slice(0, 11), '###.###.###-##'), ok: (v) => v.replace(/\D/g, '').length === 11 },
  cnpj: { nome: 'CNPJ', modo: 'text', dica: '00.000.000/0000-00', falta: 'O CNPJ tem 14 caracteres.', f: (v) => mascara(v.toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 14), '##.###.###/####-##'), ok: (v) => v.replace(/[^0-9A-Z]/g, '').length === 14 },
  telefone: { nome: 'Celular', modo: 'tel', dica: '(22) 99999-0000', falta: 'Digite o DDD e o número do celular.', f: (v) => { const d = v.replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '').slice(0, 11); return mascara(d, d.length > 10 ? '(##) #####-####' : '(##) ####-####'); }, ok: (v) => { const n = v.replace(/\D/g, '').length; return n === 10 || n === 11; } },
  email: { nome: 'E-mail', modo: 'email', dica: 'nome@exemplo.com', falta: 'Confira o e-mail.', f: (v) => v.toLowerCase().replace(/\s/g, '').slice(0, 77), ok: (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) },
  aleatoria: { nome: 'Chave aleatória', modo: 'text', dica: '00000000-0000-0000-0000-000000000000', falta: 'A chave aleatória tem 32 caracteres: números e letras de "a" até "f".', f: (v) => mascara(v.toLowerCase().replace(/[^0-9a-f]/g, '').slice(0, 32), '########-####-####-####-############'), ok: (v) => v.length === 36 },
};
let soLetras = /[0-9@#$%*_+=<>|\\/!?;:"()[\]{}]/g; // nomes e cidade: tira números e símbolos
try { soLetras = new RegExp("[^\\p{L} .'-]", 'gu'); } catch (e) { /* navegador antigo: usa a regra simples */ }

let listaChaves = [];
export async function chaves() {
  listaChaves = (await api('GET', '/chaves')).chaves;
  return html`${volta}<div class="topo"><h1>Chaves Pix</h1><button data-a="formChave">${icone('mais1')} Nova chave</button><p>O dinheiro vai direto do banco do morador para esta chave. O app não recebe nem guarda dinheiro.</p></div>${listaChaves.length ? html`<section class="cartao"><ul class="lista">${listaChaves.map((k) => html`<li><div><b>${k.apelido}</b><span>${REGRAS[k.tipo].nome}: ${REGRAS[k.tipo].f(k.chave)}</span><span>${k.titular} · ${k.cidade}</span></div><span class="par"><button class="leve pq" data-a="formChave" data-id="${k.id}">Editar</button><button class="leve pq" data-a="removerChave" data-id="${k.id}">Remover</button></span></li>`)}</ul></section>` : html`<p class="vazio">Cadastre a primeira chave para os moradores pagarem com um toque.</p>`}`;
}
acoes.formChave = (b) => {
  const k = listaChaves.find((x) => x.id === +b.dataset.id) || { tipo: 'cpf', chave: '', apelido: '', titular: '', cidade: '' }, r = REGRAS[k.tipo];
  abrir(k.id ? 'Editar chave Pix' : 'Nova chave Pix', html`<form data-f="chave"><input type="hidden" name="id" value="${k.id || ''}">
    <label>Apelido<input name="apelido" required maxlength="40" placeholder="Conta da casa" value="${k.apelido}"></label>
    <label>Tipo de chave<select name="tipo">${opcoes(Object.keys(REGRAS).map((t) => [t, REGRAS[t].nome]), k.tipo)}</select></label>
    <label>Chave<input name="chave" required autocapitalize="none" autocomplete="off" spellcheck="false" inputmode="${r.modo}" placeholder="${r.dica}" value="${r.f(k.chave)}"><small id="dica-chave" aria-live="polite"></small></label>
    <label>Nome de quem recebe<input name="titular" required maxlength="60" value="${k.titular}"><small>Igual ao que aparece no banco.</small></label>
    <label>Cidade<input name="cidade" required maxlength="40" value="${k.cidade}"></label>
    <p class="nota">Todos os moradores conseguem ver esta chave. Se não quiser mostrar o CPF, use uma chave aleatória.${k.id ? ' Ao trocar a chave, as contas em aberto passam a gerar o Pix para a nova.' : ''}</p><p class="erro" role="alert"></p><button type="submit">Salvar chave</button></form>`);
};
document.addEventListener('input', (e) => {
  const c = e.target, f = c.form;
  if (!f || f.dataset.f !== 'chave') return;
  const r = REGRAS[f.tipo.value];
  if (c.name === 'tipo') { f.chave.value = ''; f.chave.setAttribute('inputmode', r.modo); f.chave.placeholder = r.dica; document.getElementById('dica-chave').textContent = ''; }
  if (c.name === 'chave') { c.value = r.f(c.value); document.getElementById('dica-chave').textContent = !c.value || r.ok(c.value) ? '' : r.falta; }
  if (c.name === 'titular' || c.name === 'cidade') { const limpo = c.value.replace(soLetras, '').replace(/ {2,}/g, ' '); if (limpo !== c.value) c.value = limpo; }
});
envios.chave = async (d) => {
  if (!REGRAS[d.tipo].ok(d.chave)) throw new Error(REGRAS[d.tipo].falta);
  await api(d.id ? 'PUT' : 'POST', '/chaves' + (d.id ? '/' + d.id : ''), d);
  fechar(); recado(d.id ? 'Chave salva.' : 'Chave salva. Faça um Pix de teste de valor baixo antes de usar.'); recarregar();
};
acoes.removerChave = (b) => perguntar('Remover a chave?', 'As contas em aberto que usam esta chave ficam sem Pix até você escolher outra.', 'Remover', 'removerChaveSim', { id: b.dataset.id }, true);
acoes.removerChaveSim = async (b) => { await api('DELETE', '/chaves/' + b.dataset.id); fechar(); recarregar(); };

// ---------- casa e histórico ----------
export const casa = () => html`${volta}<div class="topo"><h1>Dados da casa</h1></div><form data-f="casa" class="cartao cad"><label class="toda">Nome da casa<input name="nome" required maxlength="60" value="${estado.eu.casa.nome}"></label><label class="toda">Quantas pessoas dividem as contas<input name="moradores" type="number" inputmode="numeric" min="0" max="30" value="${estado.eu.casa.moradores || ''}" placeholder="${estado.eu.casa.cadastrados}"><small>Conte todo mundo da casa, mesmo quem ainda não tem cadastro. Com 6, uma conta de R$ 600,00 gera um Pix de R$ 100,00 para cada um desde já, e a parte de quem falta fica guardada até a pessoa entrar. Hoje há ${estado.eu.casa.cadastrados} ${estado.eu.casa.cadastrados === 1 ? 'pessoa cadastrada' : 'pessoas cadastradas'}. Em branco, divide só entre os cadastrados.</small></label><label class="marca toda"><input type="checkbox" name="sabado_util" ${marcado(estado.eu.casa.sabado_util)}> Contar sábado como dia útil no salário</label><p class="nota toda">Use se as empresas de vocês pagam contando o sábado. Os feriados nacionais já são descontados; os da cidade e do estado, não.</p><div class="acoes-form"><p class="erro" role="alert"></p><button type="submit">Salvar</button></div></form>`;
// Regras de lembrete: quando e com que frequência os moradores são avisados de pagar.
export const regrasLembrete = () => { const r = estado.eu.casa.lembretes; return html`${volta}<div class="topo"><h1>Lembretes de pagamento</h1></div><form data-f="regrasLembrete" class="cartao cad">
  <p class="nota toda">Vale para todos os moradores. Cada lembrete chega como notificação e toca o alarme se o app estiver aberto. Quem já pagou não é lembrado.</p>
  <label class="marca toda"><input type="checkbox" name="salario" ${marcado(r.salario)}> No dia em que o salário da pessoa cai</label>
  <fieldset class="toda"><legend>Antes do vencimento</legend><div class="gente">${[7, 5, 3, 2, 1].map((n) => html`<label class="marca"><input type="checkbox" name="antes_${n}" ${marcado(r.antes.includes(n))}> ${n === 1 ? '1 dia antes' : n + ' dias antes'}</label>`)}</div></fieldset>
  <label class="marca toda"><input type="checkbox" name="dia" ${marcado(r.dia)}> No dia do vencimento</label>
  <label>Depois de vencer<select name="atraso">${opcoes([[1, 'Lembrar todos os dias'], [2, 'Lembrar a cada 2 dias'], [3, 'Lembrar a cada 3 dias'], [7, 'Lembrar uma vez por semana'], [0, 'Não lembrar']], r.atraso)}</select></label>
  <label>Quantas vezes por dia<select name="vezes">${opcoes([[1, 'Uma vez, às 8h'], [2, 'Duas vezes, às 8h e às 18h']], r.vezes)}</select><small>O lembrete das 18h só sai para conta que vence hoje ou está atrasada.</small></label>
  <div class="acoes-form"><p class="erro" role="alert"></p><button type="submit">Salvar</button></div></form>`; };
envios.regrasLembrete = async (d) => { await api('PUT', '/casa/lembretes', d); estado.eu = await api('GET', '/eu'); recado('Regras de lembrete salvas.'); recarregar(); };
envios.casa = async (d) => { const r = await api('PUT', '/casa', d); estado.eu = await api('GET', '/eu'); recado(r.refeitas ? `Dados salvos. ${r.refeitas === 1 ? '1 conta foi dividida' : r.refeitas + ' contas foram divididas'} de novo.` : 'Dados salvos.'); recarregar(); };
export async function historico() {
  const { historico: l } = await api('GET', '/historico');
  return html`${volta}<div class="topo"><h1>Histórico</h1></div><section class="cartao"><ul class="lista">${l.map((h) => html`<li><div><b>${h.nome || 'Sistema'}</b><span>${h.texto}</span></div><small>${dataHora(h.criado_em)}</small></li>`)}</ul></section>`;
}
