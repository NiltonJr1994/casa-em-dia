// Ações de pagamento usadas na tela inicial e na tela da conta:
// pagar com Pix, avisar que pagou (com comprovante), conferir, desfazer e assumir a parte de alguém.
import { api, html, estado, reais, primeiro, acoes, envios, abrir, fechar, recado, campoArquivo, zap, perguntar, recarregar } from './base.js';
import qrcode from '../libs/qrcode.js';

acoes.pagar = async (b) => {
  const q = await api('GET', `/contas/${b.dataset.id}/pix`);
  const qr = () => { const c = qrcode(0, 'M'); c.addData(q.pix); c.make(); return 'data:image/svg+xml,' + encodeURIComponent(c.createSvgTag({ cellSize: 4, margin: 12, scalable: true })); };
  abrir(`Pagar ${q.descricao}`, html`<p class="grande">${reais(q.valor)}</p>
    ${q.partes.length > 1 ? html`<ul class="partes">${q.partes.map((p) => html`<li><span>${p.minha ? 'Sua parte' : 'Parte de ' + primeiro(p.nome)}</span><b>${reais(p.valor)}</b></li>`)}</ul>` : ''}
    ${q.pix ? html`<ol class="passos"><li>Copie o código Pix.<button data-a="copiar" data-t="${q.pix}">Copiar código Pix</button></li><li>Abra o app do seu banco, escolha <b>Pix Copia e Cola</b> e confira se o nome é <b>${q.titular}</b>.</li><li>Depois de pagar, volte aqui e envie o comprovante.<button data-a="jaPaguei" data-id="${q.conta_id}">Já fiz o Pix</button></li></ol>
      <details><summary>Pagar lendo o QR Code</summary><img class="qr" src="${qr()}" alt="QR Code Pix de ${reais(q.valor)}"></details><details><summary>Ver a chave Pix</summary><p class="quebra">${q.chave}</p><button class="leve" data-a="copiar" data-t="${q.chave}">Copiar chave</button></details>`
    : html`<p>O administrador ainda não cadastrou uma chave Pix para esta conta. Se você já pagou de outra forma, avise aqui.</p><button data-a="jaPaguei" data-id="${q.conta_id}">Já paguei</button>`}`);
};

// data-p (quem pagou) só vem quando o administrador registra por outra pessoa.
acoes.jaPaguei = (b) => {
  const outro = b.dataset.p && +b.dataset.p !== estado.eu.id;
  abrir(outro ? `Recebi de ${primeiro(b.dataset.n)}` : 'Avisar que paguei', html`<form data-f="jaPaguei"><input type="hidden" name="id" value="${b.dataset.id}"><input type="hidden" name="pagador_id" value="${outro ? b.dataset.p : ''}">
    <label>${outro ? 'Em que dia recebeu?' : 'Em que dia você pagou?'}<input type="date" name="data" value="${estado.eu.hoje}" max="${estado.eu.hoje}" required></label>
    ${campoArquivo('Anexar o comprovante')}
    <label>Recado para a casa (opcional)<input name="comentario" maxlength="300" placeholder="${outro ? 'Pagou em dinheiro' : 'Paguei pelo banco tal'}"></label>
    <p class="nota">Todos os moradores são avisados e o pagamento aparece no chat da casa, com o comprovante.</p>
    <p class="erro" role="alert"></p><button type="submit">${outro ? 'Registrar pagamento' : 'Avisar que paguei'}</button></form>`);
};
envios.jaPaguei = async (d) => {
  const r = await api('POST', `/contas/${d.id}/informar`, { data: d.data, anexo_id: d.anexo_id, comentario: d.comentario, pagador_id: +d.pagador_id || undefined });
  fechar(); recado(r.status === 'pago' ? 'Pagamento registrado. A casa foi avisada.' : 'Pronto! Todos foram avisados e o administrador vai conferir.'); recarregar();
};

acoes.confirmar = async (b) => { await api('POST', `/contas/${b.dataset.id}/confirmar`, { pagador_id: +b.dataset.p }); recado('Pagamento confirmado.'); recarregar(); };
acoes.recusar = (b) => abrir('O dinheiro não caiu?', html`<form data-f="recusar"><input type="hidden" name="id" value="${b.dataset.id}"><input type="hidden" name="pagador_id" value="${b.dataset.p}"><p>O pagamento volta a ficar em aberto e a pessoa recebe este aviso.</p><label>Motivo<input name="motivo" maxlength="150" value="O valor não foi encontrado na conta."></label><p class="erro" role="alert"></p><button type="submit">Devolver para a pagar</button></form>`);
envios.recusar = async (d) => { await api('POST', `/contas/${d.id}/devolver`, { pagador_id: +d.pagador_id, motivo: d.motivo }); fechar(); recado('A pessoa foi avisada.'); recarregar(); };
acoes.desfazer = (b) => perguntar('Desfazer o pagamento?', 'Ele volta a ficar em aberto e o comprovante sai da conta.', 'Desfazer', 'desfazerSim', { id: b.dataset.id, p: b.dataset.p }, true);
acoes.desfazerSim = async (b) => { await api('POST', `/contas/${b.dataset.id}/devolver`, { pagador_id: +b.dataset.p, motivo: 'O administrador desfez a confirmação.' }); fechar(); recarregar(); };

// Assumir: a parte de outra pessoa entra no meu Pix desta conta.
acoes.assumir = (b) => perguntar(`Pagar a parte de ${primeiro(b.dataset.n)}?`, `Os ${b.dataset.v} de ${primeiro(b.dataset.n)} entram no seu Pix desta conta, junto com a sua parte. ${primeiro(b.dataset.n)} é avisado(a) e não precisa fazer nada.`, 'Sim, eu pago', 'assumirSim', { id: b.dataset.id });
acoes.assumirSim = async (b) => { await api('POST', `/cotas/${b.dataset.id}/assumir`); fechar(); recado('Combinado. A parte entrou no seu Pix.'); recarregar(); };
acoes.devolverParte = async (b) => { await api('POST', `/cotas/${b.dataset.id}/assumir`, { desfazer: 1 }); recado('A parte voltou para a pessoa.'); recarregar(); };

acoes.cobrar = async (b) => {
  const r = await api('POST', `/moradores/${b.dataset.id}/cobrar`), nome = primeiro(b.dataset.n);
  abrir('Lembrar ' + nome, html`<p>${!r.novo ? 'Você já mandou um lembrete há pouco tempo.' : r.aparelhos ? 'A notificação foi enviada para o celular.' : `O aviso está no app de ${nome}, mas nenhum aparelho está com as notificações ligadas.`}</p>${r.telefone ? html`<a class="botao" target="_blank" rel="noopener" href="${zap(r.telefone, `Oi, ${nome}! Faltam ${r.total} das contas da casa. O código Pix está no app: ${location.origin}`)}">Mandar também no WhatsApp</a>` : ''}`);
};
