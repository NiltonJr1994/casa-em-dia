// Chat da casa. Busca mensagens novas a cada 2,5 segundos enquanto a conversa está ativa.
import { api, html, cru, estado, reais, br, primeiro, icone, avatar, chip, acoes, envios, abrir, fechar, verAnexo, perguntar, recarregar } from '../nucleo/base.js';
import { GRUPOS, comEmoji, soEmoji } from '../nucleo/emoji.js';

let ultimo = 0, maisAntiga = 0, relogio = null, cita = null, diaFim = '', buscando = false, movimento = 0;
// Conversa ativa: busca a cada 2,5 s. Parada há 2 min: a cada 6 s. Parada há 10 min: a cada 15 s. Poupa pedidos ao servidor.
const intervalo = () => { const parado = Date.now() - movimento; return parado > 600000 ? 15000 : parado > 120000 ? 6000 : 2500; };
function agendar() { clearTimeout(relogio); relogio = setTimeout(async () => { await buscar(); if (document.getElementById('chat-lista')) agendar(); }, intervalo()); }

// Outras telas chamam isto para abrir o chat já com um pagamento citado.
export function citarPagamento(c) { cita = c; }

const hora = (iso) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
function diaDe(iso) {
  const d = new Date(iso), h = new Date(), ontem = new Date(h.getTime() - 864e5);
  if (d.toDateString() === h.toDateString()) return 'Hoje';
  if (d.toDateString() === ontem.toDateString()) return 'Ontem';
  return d.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' }) + (d.getFullYear() !== h.getFullYear() ? ' de ' + d.getFullYear() : '');
}

// Cartão do pagamento citado. Mostra a situação de agora, não a do momento da mensagem.
const cartao = (c) => (c.removido ? html`<span class="cartao-pg"><small>Pagamento</small>Esta conta foi excluída.</span>`
  : html`<a class="cartao-pg" href="#conta-${c.conta_id}"><small>Pagamento · ${c.descricao}</small><b>${reais(c.valor)}</b><span>${primeiro(c.pagador)}${c.partes > 1 ? ' (' + c.partes + ' partes)' : ''}${c.pago_em ? ' · dia ' + br(c.pago_em) : ''}</span>${chip(c.status)}</a>`);

function mensagem(m) {
  const minha = m.usuario_id === estado.eu.id, so = m.apagada ? 0 : soEmoji(m.texto), pode = !m.apagada && (minha || estado.eu.papel === 'admin');
  return html`<div class="msg ${minha ? 'minha' : ''}" data-id="${m.id}">${minha ? '' : avatar(m.nome, m.usuario_id, 1)}<div class="balao">${minha ? '' : html`<b class="quem">${primeiro(m.nome)}</b>`}
    ${m.apagada ? html`<i class="nota">Mensagem apagada</i>` : html`${m.cita ? html`${m.automatica ? html`<small>${m.cita.pagador_id === m.usuario_id ? 'Avisou que pagou' : 'Registrou o pagamento de ' + primeiro(m.cita.pagador || '')}</small>` : ''}${cartao(m.cita)}${verAnexo(m.cita.anexo_id)}` : ''}${m.texto ? html`<p class="txt ${so ? 'so-emoji n' + so : ''}">${comEmoji(m.texto)}</p>` : ''}`}
    <span class="hora">${hora(m.criado_em)}${pode ? html`<button type="button" data-a="apagarMsg" data-id="${m.id}" aria-label="Apagar mensagem">${icone('lixo', 1)}</button>` : ''}</span></div></div>`;
}
// Monta várias mensagens, com a faixa do dia ("Hoje", "Ontem"...) quando o dia muda.
function lote(msgs, dia) {
  const partes = msgs.map((m) => { const d = diaDe(m.criado_em), faixa = d !== dia ? html`<div class="dia">${d}</div>` : ''; dia = d; return html`${faixa}${mensagem(m)}`; });
  return { html: html`${partes}`.toString(), dia };
}

export async function chat() {
  const r = await api('GET', '/chat'), l = lote(r.mensagens, ''), n = r.mensagens.length;
  diaFim = l.dia; ultimo = n ? r.mensagens[n - 1].id : 0; maisAntiga = n ? r.mensagens[0].id : 0; estado.chat = 0;
  setTimeout(iniciar, 0);
  return html`<div class="chat">
    <div class="chat-topo">${icone('chat')}<div><h1>Chat da casa</h1><small>Todos os moradores veem estas mensagens</small></div></div>
    <div class="chat-lista" id="chat-lista" role="log" aria-label="Mensagens">${r.tem_mais ? html`<button class="leve pq" data-a="chatAntigas">Ver mensagens anteriores</button>` : ''}${n ? cru(l.html) : html`<p class="vazio" id="chat-vazio">Nenhuma mensagem ainda. Diga um oi para a casa.</p>`}</div>
    <div id="chat-cita"></div>
    <div class="emojis" id="emojis" hidden>${GRUPOS.map((g) => html`<b>${g[0]}</b>${g[1].map((e) => html`<button type="button" data-a="emoji" data-e="${e}">${e}</button>`)}`)}</div>
    <form data-f="chat" class="chat-envio">
      <button type="button" class="so" data-a="emojis" aria-label="Emojis" aria-expanded="false">${icone('rosto')}</button>
      <button type="button" class="so" data-a="citar" aria-label="Citar um pagamento">${icone('contas')}</button>
      <label class="so-leitor" for="chat-texto">Mensagem</label><textarea id="chat-texto" name="texto" rows="1" maxlength="1000" placeholder="Mensagem"></textarea>
      <button type="submit" class="enviar" aria-label="Enviar">${icone('enviar')}</button></form></div>`;
}

function iniciar() {
  const l = document.getElementById('chat-lista');
  if (!l) return;
  l.scrollTop = l.scrollHeight;
  movimento = Date.now(); agendar();
  mostrarCita();
}
async function buscar() {
  const l = document.getElementById('chat-lista');
  if (!l) return; // a pessoa saiu do chat
  if (document.hidden || buscando) return;
  buscando = true;
  try {
    const r = await api('GET', '/chat?depois=' + ultimo), n = r.mensagens.length;
    if (n && document.contains(l)) {
      const perto = l.scrollHeight - l.scrollTop - l.clientHeight < 140, novo = lote(r.mensagens, diaFim), vazio = document.getElementById('chat-vazio');
      diaFim = novo.dia; ultimo = r.mensagens[n - 1].id; movimento = Date.now();
      if (!maisAntiga) maisAntiga = r.mensagens[0].id;
      if (vazio) vazio.remove();
      l.insertAdjacentHTML('beforeend', novo.html);
      if (perto || r.mensagens.some((m) => m.usuario_id === estado.eu.id)) l.scrollTop = l.scrollHeight;
    }
  } catch (e) { /* sem internet agora: tenta de novo na próxima volta */ }
  buscando = false;
}
acoes.chatAntigas = async (b) => {
  const l = document.getElementById('chat-lista'), r = await api('GET', '/chat?antes=' + maisAntiga), altura = l.scrollHeight;
  if (r.mensagens.length) { maisAntiga = r.mensagens[0].id; b.insertAdjacentHTML('afterend', lote(r.mensagens, '').html); }
  if (!r.tem_mais) b.remove();
  let anterior = '';
  l.querySelectorAll('.dia').forEach((d) => { if (d.textContent === anterior) d.remove(); else anterior = d.textContent; }); // tira faixa de dia repetida
  l.scrollTop += l.scrollHeight - altura;
};

// ---- escrever ----
const ajustar = (t) => { t.style.height = 'auto'; t.style.height = Math.min(t.scrollHeight + 2, 128) + 'px'; };
document.addEventListener('input', (e) => { if (e.target.id === 'chat-texto') { ajustar(e.target); if (intervalo() > 2500) { movimento = Date.now(); agendar(); } } });
document.addEventListener('visibilitychange', () => { if (!document.hidden && document.getElementById('chat-lista')) { movimento = Date.now(); buscar(); agendar(); } });
document.addEventListener('keydown', (e) => {
  // No computador, Enter envia e Shift+Enter pula linha. No celular, Enter pula linha.
  if (e.target.id !== 'chat-texto' || e.key !== 'Enter' || e.shiftKey || e.isComposing || !window.matchMedia('(hover:hover) and (pointer:fine)').matches) return;
  e.preventDefault(); e.target.form.querySelector('[type=submit]').click();
});
acoes.emojis = (b) => { const p = document.getElementById('emojis'); p.hidden = !p.hidden; b.setAttribute('aria-expanded', String(!p.hidden)); };
acoes.emoji = (b) => {
  const t = document.getElementById('chat-texto'), i = t.selectionStart == null ? t.value.length : t.selectionStart;
  t.value = t.value.slice(0, i) + b.dataset.e + t.value.slice(t.selectionEnd == null ? i : t.selectionEnd);
  t.selectionStart = t.selectionEnd = i + b.dataset.e.length; ajustar(t);
  if (window.matchMedia('(hover:hover) and (pointer:fine)').matches) t.focus(); // no celular não abre o teclado por cima dos emojis
};
envios.chat = async (d, f) => {
  if (!d.texto.trim() && !cita) return;
  await api('POST', '/chat', { texto: d.texto, cita_conta_id: cita ? cita.conta_id : null, cita_pagador_id: cita ? cita.pagador_id : null });
  const t = document.getElementById('chat-texto');
  t.value = ''; ajustar(t); cita = null; mostrarCita(); document.getElementById('emojis').hidden = true;
  movimento = Date.now(); await buscar(); agendar();
};
acoes.apagarMsg = (b) => perguntar('Apagar a mensagem?', 'Ela some para todos. No lugar fica o aviso "Mensagem apagada".', 'Apagar', 'apagarMsgSim', { id: b.dataset.id }, true);
acoes.apagarMsgSim = async (b) => { await api('DELETE', '/chat/' + b.dataset.id); fechar(); recarregar(); };

// ---- citar um pagamento ----
async function mostrarCita() {
  const lugar = document.getElementById('chat-cita');
  if (!lugar) return;
  if (cita && !cita.descricao) { // veio de outra tela só com os números: busca os detalhes
    const { pagamentos } = await api('GET', '/chat/pagamentos');
    cita = pagamentos.find((p) => p.conta_id === cita.conta_id && p.pagador_id === cita.pagador_id) || null;
  }
  lugar.innerHTML = cita ? html`<div class="chat-cita">${cartao(cita)}<button type="button" class="so" data-a="citaTira" aria-label="Tirar a citação">${icone('fechar')}</button></div>` : '';
  if (cita) document.getElementById('chat-texto').focus();
}
let opcoesCita = [];
acoes.citar = async () => {
  opcoesCita = (await api('GET', '/chat/pagamentos')).pagamentos;
  abrir('Citar um pagamento', opcoesCita.length ? html`<p>Escolha o pagamento. Ele aparece na conversa com o valor, quem pagou e a situação.</p><ul class="lista">${opcoesCita.map((p, i) => html`<li><div><b>${p.descricao}</b><span>${primeiro(p.pagador)} · dia ${br(p.pago_em)} ${chip(p.status)}</span></div><b class="v">${reais(p.valor)}</b><button class="pq" data-a="citaEscolhe" data-i="${i}">Citar</button></li>`)}</ul>` : html`<p>Ainda não há pagamentos informados. Quando alguém avisar que pagou, ele aparece aqui.</p>`);
};
acoes.citaEscolhe = (b) => { cita = opcoesCita[+b.dataset.i]; fechar(); mostrarCita(); };
acoes.citaTira = () => { cita = null; mostrarCita(); };
