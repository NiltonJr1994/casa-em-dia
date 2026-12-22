// Tela inicial: o que eu pago, como está a casa, quem já pagou e o meu mês.
import { api, html, estado, reais, br, prazo, primeiro, nomeMes, icone, avatar, chip, verAnexo, SIT } from '../nucleo/base.js';
import { situacaoPush } from '../nucleo/alarme.js';
import '../nucleo/pagamento.js';

// Situação de cada morador no mês, juntando todas as contas.
function porMorador(contas) {
  const p = new Map(), hoje = estado.eu.hoje;
  contas.forEach((c) => c.cotas.forEach((q) => {
    const x = p.get(q.usuario_id) || { id: q.usuario_id, nome: primeiro(q.nome), falta: 0, espera: 0, atraso: false };
    if (q.status === 'pendente') { x.falta += q.valor; if (c.vencimento < hoje) x.atraso = true; }
    if (q.status === 'informado') x.espera += q.valor;
    p.set(q.usuario_id, x);
  }));
  return [...p.values()].sort((a, b) => a.nome.localeCompare(b.nome));
}

// A casa: cada janela é um morador. Acesa = em dia. Apagada = falta pagar.
function desenharCasa(l) {
  if (!l.length) return '';
  const col = l.length <= 4 ? l.length : Math.ceil(l.length / 2), lin = Math.ceil(l.length / col), lj = 96, aj = 96;
  const w = Math.max(col, 2) * lj + 56, alt = lin * aj + 84, W = w + 120, topo = 84, H = topo + alt + 18, x0 = 60, recuo = (w - col * lj) / 2;
  const jan = l.map((m, i) => {
    const linha = Math.floor(i / col), naLinha = linha === lin - 1 ? l.length - linha * col : col;
    const x = x0 + recuo + (i % col) * lj + ((col - naLinha) * lj) / 2 + 20, y = topo + 26 + linha * aj, cls = m.falta ? 'off' : m.espera ? 'meia' : 'on';
    return html`<g class="${cls}"><rect class="v" x="${x}" y="${y}" width="56" height="48" rx="3"/><path class="g" d="M${x + 28} ${y}v48M${x} ${y + 24}h56"/><rect class="p" x="${x - 5}" y="${y + 48}" width="66" height="6"/><text x="${x + 28}" y="${y + 71}">${m.nome.length > 10 ? m.nome.slice(0, 9) + '.' : m.nome}</text></g>`;
  });
  const cx = x0 + w / 2, ch = topo + alt;
  const falta = l.filter((m) => m.falta), diz = falta.length ? 'Falta pagar: ' + falta.map((m) => m.nome).join(', ') : 'Ninguém está devendo';
  return html`<figure class="casa"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${diz}">
    <path class="telhado" d="M${x0 - 26} ${topo + 4}L${cx} 14L${x0 + w + 26} ${topo + 4}z"/><rect class="parede" x="${x0}" y="${topo}" width="${w}" height="${alt}"/><rect class="sombra" x="${x0}" y="${topo}" width="${w}" height="10"/>${jan}
    <path class="porta-casa" d="M${cx - 17} ${ch}v-48a17 17 0 0 1 34 0v48z"/><circle cx="${cx + 9}" cy="${ch - 24}" r="2.5" fill="#ffd451"/>
    <path class="chao" d="M0 ${ch}h${W}v18H0z"/><path class="mato" d="M18 ${ch}q0-34 20-34t20 34zM${W - 58} ${ch}q0-26 18-26t18 26z"/></svg>
    <figcaption><span class="on">Em dia</span><span class="meia">Aguardando conferir</span><span class="off">Falta pagar</span></figcaption></figure>`;
}

// Etiqueta de uma pessoa em uma conta: verde = pago, amarelo = aguardando, cinza = falta.
export const pessoa = (q) => html`<span class="pessoa ${q.status}" title="${q.nome}: ${SIT[q.status]}${q.pagador_id !== q.usuario_id ? ' (quem paga é ' + primeiro(q.pagador_nome) + ')' : ''}">${avatar(q.nome, q.usuario_id, 1)}${primeiro(q.nome)}${q.status === 'pago' ? icone('certo', 1) : q.status === 'informado' ? icone('relogio', 1) : ''}<span class="so-leitor">${SIT[q.status]}</span></span>`;

export async function inicio() {
  const [d, push] = await Promise.all([api('GET', '/painel'), situacaoPush().catch(() => 'sem-suporte')]);
  const eu = estado.eu, adm = eu.papel === 'admin';
  const pagar = d.abertas.filter((q) => q.status === 'pendente'), espera = d.abertas.filter((q) => q.status === 'informado');
  const total = pagar.reduce((s, q) => s + q.valor, 0), cotas = [].concat(...d.contas.map((c) => c.cotas));
  const tot = cotas.reduce((s, q) => s + q.valor, 0), rec = cotas.reduce((s, q) => s + (q.status === 'pago' ? q.valor : 0), 0);
  const comValor = d.contas.filter((c) => c.cotas.length);
  const resolver = d.conferir.length + d.semValor.length + d.pedidos.length;

  const destaque = html`<section class="destaque ${total ? '' : 'quieto'}">
    <h2>${total ? 'Você tem para pagar' : 'Você está em dia'}</h2>${total ? html`<strong class="grande">${reais(total)}</strong>` : html`<p>Nenhuma conta da casa esperando por você.</p>`}
    ${pagar.length ? html`<ul class="lista">${pagar.map((q) => { const v = prazo(q.vencimento); return html`<li><div><a href="#conta-${q.conta_id}"><b>${q.descricao}</b></a><span class="${v.atraso || v.hoje ? 'urgente' : ''}">${v.t}</span>${q.de_quem ? html`<span>Com a parte de ${q.de_quem.split(', ').map(primeiro).join(' e ')}</span>` : ''}${q.recusa ? html`<span class="urgente">Não confirmado: ${q.recusa}</span>` : ''}</div><b class="v">${reais(q.valor)}</b><button class="sol" data-a="pagar" data-id="${q.conta_id}">Pagar</button></li>`; })}</ul>` : ''}
    ${espera.length ? html`<p class="nota">Aguardando o administrador conferir: ${espera.map((q) => q.descricao + ' (' + reais(q.valor) + ')').join(', ')}.</p>` : ''}
    ${d.assumidas.length ? html`<p class="nota">${d.assumidas.map((a) => `${primeiro(a.pagador)} vai pagar a sua parte de ${a.descricao} (${reais(a.valor)})`).join('. ')}.</p>` : ''}
    <p class="nota">Seu próximo salário cai dia ${br(d.recebe)}. <a href="#perfil">Mudar</a></p></section>`;

  const fachada = html`<section class="fachada"><h2>A casa em ${nomeMes(d.hoje.slice(0, 7)).split(' ')[0]}</h2>${tot ? html`${desenharCasa(porMorador(d.contas))}<div class="barra" role="img" aria-label="${Math.round((rec / tot) * 100)}% recebido"><i style="width:${(rec / tot) * 100}%"></i></div><p><b>${reais(rec)}</b> confirmados de ${reais(tot)}.</p>` : html`<p>Nenhuma conta com valor neste mês. ${adm ? html`<a href="#nova-conta">Adicionar a primeira</a>` : ''}</p>`}</section>`;

  const quemPagou = comValor.length ? html`<section class="cartao"><div class="topo"><h2>Quem já pagou</h2><a href="#contas">Ver todas as contas</a></div><ul class="lista">${comValor.map((c) => {
    const pagos = c.cotas.filter((q) => q.status === 'pago').length, v = prazo(c.vencimento);
    return html`<li><div><a href="#conta-${c.id}"><b>${c.descricao}</b></a><span class="${v.atraso && pagos < c.cotas.length + c.vagas ? 'urgente' : ''}">${pagos === c.cotas.length + c.vagas ? 'Todos pagaram' : v.t + ' · ' + pagos + ' de ' + (c.cotas.length + c.vagas) + ' pagaram'}</span></div><b class="v">${reais(c.valor)}</b><div class="gente-linha">${c.cotas.map(pessoa)}</div></li>`; })}</ul></section>` : '';

  const meuMes = html`<section class="cartao"><h2>Seu mês</h2><div class="tres"><a href="#contas"><span>Você paga na casa</span><b>${reais(d.meu.total)}</b><small>${reais(d.meu.pago)} já confirmados</small></a><a href="#gastos"><span>Gastos pessoais</span><b>${reais(d.pessoal.total)}</b><small>${d.pessoal.falta ? reais(d.pessoal.falta) + ' ainda a pagar' : 'Só você vê'}</small></a>
    ${eu.autonomo ? html`<a href="#empresa"><span>Gastos da empresa</span><b>${reais(d.empresa.total)}</b><small>${d.empresa.falta ? reais(d.empresa.falta) + ' ainda a pagar' : 'Só você vê'}</small></a>` : ''}</div></section>`;

  const paraResolver = resolver ? html`<section class="cartao"><h2>Para você resolver</h2><ul class="lista">
    ${d.pedidos.map((u) => html`<li class="com-av">${avatar(u.nome, u.id)}<div><b>${u.nome} pediu acesso à casa</b><span>Só aprove quem você conhece.</span></div><a class="botao pq" href="#moradores">Ver pedido</a></li>`)}
    ${d.conferir.map((q) => html`<li class="com-av">${avatar(q.nome, q.pagador_id)}<div><b>${primeiro(q.nome)} pagou: ${q.descricao}</b><span>Dia ${br(q.pago_em)}</span>${verAnexo(q.anexo_id)}</div><b class="v">${reais(q.valor)}</b><span class="par"><button class="pq" data-a="confirmar" data-id="${q.conta_id}" data-p="${q.pagador_id}">Confirmar</button><button class="leve pq" data-a="recusar" data-id="${q.conta_id}" data-p="${q.pagador_id}">Não caiu</button></span></li>`)}
    ${d.semValor.map((c) => html`<li><div><b>${c.descricao} está sem valor</b><span>${prazo(c.vencimento).t}</span></div><a class="botao pq" href="#editar-${c.id}">Informar valor</a></li>`)}</ul></section>` : '';

  const faltam = d.devendo.length ? html`<section class="cartao"><h2>Quem ainda falta pagar</h2><ul class="lista">${d.devendo.map((m) => { const v = prazo(m.desde); return html`<li class="com-av">${avatar(m.nome, m.id)}<div><b>${m.nome}${m.id === eu.id ? ' (você)' : ''}</b><span class="${v.atraso ? 'urgente' : ''}">${v.t}</span></div><b class="v">${reais(m.total)}</b>${adm && m.id !== eu.id ? html`<button class="leve pq" data-a="cobrar" data-id="${m.id}" data-n="${m.nome}">Lembrar</button>` : ''}</li>`; })}</ul></section>` : '';

  return html`<div class="pilha"><h1>Olá, ${primeiro(eu.nome)}</h1>
  ${push === 'desligada' || push === 'instalar-iphone' ? html`<a class="faixa" href="#lembretes">${icone('sino')} Ligue os lembretes neste aparelho</a>` : ''}
  <div class="duas estica">${destaque}${fachada}</div>
  ${paraResolver}
  <div class="duas"><div class="col">${quemPagou}</div><div class="col">${faltam}${meuMes}</div></div></div>`;
}
