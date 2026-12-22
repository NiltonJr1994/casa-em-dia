// Contas da casa: lista do período, tela de uma conta e contas que se repetem.
import { api, html, estado, reais, br, brAno, prazo, primeiro, icone, avatar, chip, acoes, envios, abrir, fechar, recado, verAnexo, campoArquivo, campoBusca, perguntar, recarregar } from '../nucleo/base.js';
import { periodo, barraPeriodo } from '../nucleo/periodo.js';
import { pessoa } from './inicio.js';
import { citarPagamento } from './chat.js';
import '../nucleo/pagamento.js';

const adm = () => estado.eu.papel === 'admin';

export async function contas() {
  const per = periodo('contas'), { contas: l } = await api('GET', '/contas?' + per.consulta), tot = l.reduce((s, c) => s + (c.valor || 0), 0);
  const minha = l.reduce((s, c) => s + c.cotas.reduce((t, q) => t + (q.pagador_id === estado.eu.id ? q.valor : 0), 0), 0);
  return html`<div class="topo"><h1>Contas da casa</h1>${adm() ? html`<a class="botao" href="#nova-conta">${icone('mais1')} Nova conta</a>` : ''}</div>
  <div class="filtros">${barraPeriodo(per)}${l.length > 4 ? campoBusca('Buscar conta') : ''}</div>
  ${l.length ? html`<section class="cartao"><p class="soma"><span>Total do período</span><b>${reais(tot)}</b><span>Você paga ${reais(minha)}</span></p><ul class="lista">${l.map((c) => {
    const pagos = c.cotas.filter((q) => q.status === 'pago').length, v = prazo(c.vencimento), aberta = pagos < c.cotas.length + c.vagas;
    return html`<li data-item><a class="cheio" href="#conta-${c.id}"><div><b>${c.descricao}</b><span class="${v.atraso && aberta ? 'urgente' : ''}">${!c.valor ? v.t + ' · aguardando o valor' : aberta ? v.t : c.quitada_em ? 'Paga à empresa em ' + br(c.quitada_em) : 'Todos pagaram'}</span></div><div class="v"><b>${c.valor ? reais(c.valor) : 'Sem valor'}</b><span>${br(c.vencimento)}</span></div><div class="gente-linha">${c.cotas.map(pessoa)}</div></a></li>`; })}</ul><p class="vazio" id="sem-busca" hidden>Nenhuma conta com esse nome.</p></section>` : html`<p class="vazio">Nenhuma conta neste período.</p>`}
  ${adm() ? html`<p><a href="#fixas">Ver contas que se repetem todo mês</a></p>` : ''}`;
}

export async function conta(id) {
  const { conta: c } = await api('GET', '/contas/' + id), eu = estado.eu, v = prazo(c.vencimento);
  const algumPago = c.cotas.some((q) => q.status !== 'pendente'), todos = c.cotas.length && !c.vagas && c.cotas.every((q) => q.status === 'pago');
  const meus = c.cotas.filter((q) => q.pagador_id === eu.id && q.status === 'pendente'), meuTotal = meus.reduce((s, q) => s + q.valor, 0), deOutros = meus.filter((q) => q.usuario_id !== eu.id);
  const vistos = {};
  const linha = (q) => {
    const chave = q.status + ':' + q.pagador_id, primeira = !vistos[chave]; vistos[chave] = 1; // ações do pagamento aparecem uma vez só
    const euPago = q.pagador_id === eu.id, minha = q.usuario_id === eu.id, proprio = q.pagador_id === q.usuario_id;
    return html`<li class="com-av">${avatar(q.nome, q.usuario_id)}<div><b>${q.nome}${minha ? ' (você)' : ''}</b>
      <span>${chip(q.status === 'pendente' && c.vencimento < eu.hoje ? 'atraso' : q.status, q.status === 'pendente' && c.vencimento < eu.hoje ? 'Atrasado' : '')}${q.pago_em ? ' dia ' + br(q.pago_em) : ''}${q.confirmado_nome ? ', confirmado por ' + primeiro(q.confirmado_nome) : ''}</span>
      ${proprio ? '' : html`<span>Quem paga: <b>${euPago ? 'você' : primeiro(q.pagador_nome)}</b></span>`}${q.recusa ? html`<span class="urgente">${q.recusa}</span>` : ''}${verAnexo(q.anexo_id)}</div><b class="v">${reais(q.valor)}</b>
      <span class="par">
      ${q.status === 'pendente' && !minha && proprio ? html`<button class="leve pq" data-a="assumir" data-id="${q.id}" data-n="${q.nome}" data-v="${reais(q.valor)}">Eu pago esta parte</button>` : ''}
      ${q.status === 'pendente' && !proprio && (euPago || minha || adm()) ? html`<button class="leve pq" data-a="devolverParte" data-id="${q.id}">${minha ? 'Eu mesmo pago' : 'Devolver a parte'}</button>` : ''}
      ${adm() && q.status === 'pendente' && !euPago && primeira ? html`<button class="leve pq" data-a="jaPaguei" data-id="${id}" data-p="${q.pagador_id}" data-n="${q.pagador_nome}">Recebi em mãos</button>` : ''}
      ${adm() && q.status === 'informado' && primeira ? html`<button class="pq" data-a="confirmar" data-id="${id}" data-p="${q.pagador_id}">Confirmar</button><button class="leve pq" data-a="recusar" data-id="${id}" data-p="${q.pagador_id}">Não caiu</button>` : ''}
      ${primeira && ((adm() && q.status === 'pago') || (!adm() && euPago && q.status === 'informado')) ? html`<button class="leve pq" data-a="desfazer" data-id="${id}" data-p="${q.pagador_id}">Desfazer</button>` : ''}
      ${q.status !== 'pendente' && primeira ? html`<button class="link" data-a="comentar" data-id="${id}" data-p="${q.pagador_id}">${icone('chat', 1)} Comentar no chat</button>` : ''}
      </span></li>`;
  };
  return html`<a class="voltar" href="#contas">${icone('antes')} Contas</a><div class="pilha">
  <section class="cartao"><div class="topo"><h1>${c.descricao}</h1>${adm() ? html`<a class="botao leve pq" href="#editar-${id}">Editar</a>` : ''}</div>
    <p class="grande">${c.valor ? reais(c.valor) : 'Ainda sem valor'}</p>
    <dl class="dados"><div><dt>Vencimento</dt><dd class="${v.atraso && !todos ? 'urgente' : ''}">${brAno(c.vencimento)}${todos || v.t.indexOf('dia ') > 0 ? '' : ' (' + v.t.toLowerCase() + ')'}</dd></div><div><dt>Categoria</dt><dd>${c.categoria}</dd></div><div><dt>Quem recebe o Pix</dt><dd>${c.pix_titular || 'Sem chave Pix'}</dd></div>${c.observacao ? html`<div><dt>Observação</dt><dd>${c.observacao}</dd></div>` : ''}</dl>
    ${verAnexo(c.anexo_id, 'Ver a conta')}</section>
  ${meus.length ? html`<div class="pagar-topo"><div><b>${reais(meuTotal)}</b><span>${deOutros.length ? 'Sua parte e a de ' + deOutros.map((q) => primeiro(q.nome)).join(' e ') + ', em um Pix só' : 'É a sua parte nesta conta'}</span></div><button class="sol" data-a="pagar" data-id="${id}">Pagar com Pix</button></div>` : ''}
  ${c.cotas.length ? html`<section class="cartao"><h2>Quem paga o quê</h2><ul class="lista">${c.cotas.map(linha)}${c.vagas ? html`<li><div><b>${c.vagas === 1 ? 'Falta 1 pessoa se cadastrar' : 'Faltam ' + c.vagas + ' pessoas se cadastrarem'}</b><span>A casa divide entre ${c.cotas.length + c.vagas}. Quem entrar recebe a sua parte nesta conta.${adm() ? html` <a href="#moradores">Convidar ou cadastrar</a>` : ''}</span></div><b class="v">${reais(c.sem_dono)}</b></li>` : ''}</ul>${c.fora.length ? html`<p class="nota">Fora desta conta: ${c.fora.map(primeiro).join(', ')}.${adm() ? html` <a href="#editar-${id}">Incluir na divisão</a>` : ''}</p>` : ''}</section>` : ''}
  ${c.valor ? html`<section class="cartao"><h2>Pagamento à empresa</h2>${c.quitada_em ? html`<p class="bom">Paga em ${brAno(c.quitada_em)}. ${verAnexo(c.quitada_anexo_id)}</p>` : html`<p>${todos ? 'Todos já pagaram. Falta registrar o pagamento da conta.' : 'Ainda não registrado.'}</p>`}${adm() ? (c.quitada_em ? html`<button class="leve pq" data-a="quitarDesfaz" data-id="${id}">Desfazer registro</button>` : html`<button class="${todos ? '' : 'leve'}" data-a="quitar" data-id="${id}">Registrar que a conta foi paga</button>`) : ''}</section>` : ''}
  ${adm() && !algumPago ? html`<p><button class="link perigo-t" data-a="excluirConta" data-id="${id}">${icone('lixo', 1)} Excluir esta conta</button></p>` : ''}</div>`;
}
acoes.comentar = (b) => { citarPagamento({ conta_id: +b.dataset.id, pagador_id: +b.dataset.p }); location.hash = 'chat'; };
acoes.quitar = (b) => abrir('Conta paga à empresa', html`<form data-f="quitar"><input type="hidden" name="id" value="${b.dataset.id}"><label>Dia do pagamento<input type="date" name="data" value="${estado.eu.hoje}" required></label>${campoArquivo('Anexar comprovante')}<p class="erro" role="alert"></p><button type="submit">Registrar</button></form>`);
envios.quitar = async (d) => { await api('POST', `/contas/${d.id}/quitar`, d); fechar(); recado('Registrado. Todos podem ver o comprovante.'); recarregar(); };
acoes.quitarDesfaz = async (b) => { await api('POST', `/contas/${b.dataset.id}/quitar`, { desfazer: 1 }); recarregar(); };
acoes.excluirConta = (b) => perguntar('Excluir a conta?', 'Ela some para todos os moradores. Se ela se repete todo mês e esta é a única lançada, para de se repetir. Se há outros meses lançados, os próximos continuam.', 'Excluir', 'excluirContaSim', { id: b.dataset.id }, true);
acoes.excluirContaSim = async (b) => { await api('DELETE', '/contas/' + b.dataset.id); fechar(); location.hash = 'contas'; };

export async function fixas() {
  const { fixas: l } = await api('GET', '/fixas');
  return html`<a class="voltar" href="#contas">${icone('antes')} Contas</a><div class="topo"><h1>Contas que se repetem</h1><p>Elas aparecem sozinhas todo mês. A do mês seguinte entra a partir do dia 25.</p></div>${l.length ? html`<section class="cartao"><ul class="lista">${l.map((c) => html`<li><div><b>${c.descricao}</b><span>Todo dia ${c.dia}</span></div><b class="v">${c.valor ? reais(c.valor) : 'Valor muda'}</b><button class="leve pq" data-a="pararFixa" data-id="${c.id}">Parar</button></li>`)}</ul></section>` : html`<p class="vazio">Nenhuma ainda. Ao criar uma conta, escolha "Todo mês".</p>`}`;
}
acoes.pararFixa = (b) => perguntar('Parar de repetir?', 'As contas já criadas continuam. Só não aparecem novas.', 'Parar', 'pararFixaSim', { id: b.dataset.id });
acoes.pararFixaSim = async (b) => { await api('DELETE', '/fixas/' + b.dataset.id); fechar(); recarregar(); };
