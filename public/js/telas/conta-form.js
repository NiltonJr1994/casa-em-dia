// Formulário de conta da casa (nova ou edição), em quatro blocos: o que é, valor e data, quem divide, recebimento.
import { api, html, estado, reais, br, primeiro, icone, avatar, envios, recado, campoArquivo, opcoes, marcado, lerValor, paraCampo } from '../nucleo/base.js';
import { irParaMes } from '../nucleo/periodo.js';

export async function formConta(id) {
  const [m, k, c] = await Promise.all([api('GET', '/moradores'), api('GET', '/chaves'), id ? api('GET', '/contas/' + id).then((r) => r.conta) : null]);
  const gente = m.moradores.filter((u) => u.ativo), x = c || { descricao: '', categoria: 'Luz', vencimento: '', pessoas: 'todos', pix_id: (k.chaves[0] || {}).id, observacao: '', cotas: [] };
  const dentro = (u) => x.pessoas === 'todos' || (x.cotas.length ? x.cotas.some((q) => q.usuario_id === u.id) : JSON.parse(x.pessoas).includes(u.id));
  // Quem já pagou fica travado: a parte dele não muda.
  const feitas = x.cotas.filter((q) => q.status !== 'pendente'), paga = (u) => feitas.find((q) => q.usuario_id === u.id);
  // Partes iguais = todas com o mesmo valor, menos no máximo uma, que leva os centavos de sobra. Fora disso, é divisão manual.
  // (conta "de todos" é sempre automática, e as partes já pagas podem ter outro valor)
  const vals = x.cotas.filter((q) => q.status === 'pendente').map((q) => q.valor), menor = Math.min(...vals), manual = x.pessoas !== 'todos' && vals.length > 0 && (vals.filter((v) => v > menor).length > 1 || Math.max(...vals) - menor >= x.cotas.length);
  const voltar = id ? 'conta-' + id : 'contas';
  return html`<a class="voltar" href="#${voltar}">${icone('antes')} Voltar</a><div class="topo"><h1>${id ? 'Editar conta' : 'Nova conta da casa'}</h1></div>
  <form data-f="conta" class="cartao form-cartao" data-pagos="${feitas.length}" data-pago="${feitas.reduce((s, q) => s + q.valor, 0)}"><input type="hidden" name="id" value="${id || ''}">
  <div class="grupo"><h2>1. Qual é a conta</h2>
    <label>Nome da conta<input name="descricao" required maxlength="60" value="${x.descricao}" placeholder="Conta de luz"></label>
    <label>Categoria<select name="categoria">${opcoes(estado.eu.categorias.casa, x.categoria)}</select></label>
    ${id ? '' : html`<label class="toda">Esta conta se repete?<select name="repetir"><option value="">Não, é só desta vez</option><option value="muda">Todo mês, valor muda (luz, água)</option><option value="igual">Todo mês, mesmo valor (internet)</option></select></label>`}</div>
  <div class="grupo"><h2>2. Valor e vencimento</h2>
    <label>Valor total (R$)<input name="valor" inputmode="numeric" data-moeda autocomplete="off" value="${paraCampo(x.valor)}" placeholder="0,00"><small id="semvalor" hidden>Pode deixar vazio e informar quando a conta chegar.</small></label>
    <label>Vencimento<input type="date" name="vencimento" required value="${x.vencimento}"><small id="aviso-salario" aria-live="polite"></small></label></div>
  <fieldset class="grupo"><legend class="so-leitor">Como dividir</legend><h2 aria-hidden="true">3. Como dividir</h2>
    <label class="toda">Dividir valor da conta<select name="divisao">${opcoes([['auto', 'Dividir automaticamente entre todos'], ['escolher', 'Escolher quem divide'], ['manual', 'Um valor para cada pessoa']], manual ? 'manual' : x.pessoas === 'todos' ? 'auto' : 'escolher')}</select></label>
    <div class="gente toda" id="quem-divide">${gente.map((u) => html`<label class="marca"><input type="checkbox" data-u="${u.id}" ${marcado(dentro(u))} ${paga(u) ? html`disabled data-ja="1"` : ''}>${avatar(u.nome, u.id, 1)} ${u.nome}${paga(u) ? ' (já pagou)' : ''}<input class="parte" data-v="${u.id}" inputmode="numeric" data-moeda autocomplete="off" aria-label="Valor de ${u.nome}" placeholder="0,00" value="${manual || paga(u) ? paraCampo((x.cotas.find((q) => q.usuario_id === u.id) || {}).valor) : ''}" ${paga(u) ? html`disabled` : ''} ${manual ? '' : html`hidden`}></label>`)}</div>
    <p id="conta-parte" class="nota toda" aria-live="polite"></p></fieldset>
  <div class="grupo"><h2>4. Recebimento e comprovante</h2>
    <label>Chave Pix que recebe<select name="pix_id">${k.chaves.length ? opcoes(k.chaves.map((p) => [p.id, p.apelido + ' (' + p.titular + ')']), x.pix_id) : html`<option value="">Nenhuma cadastrada</option>`}</select>${k.chaves.length ? '' : html`<small>Cadastre em <a href="#chaves">Chaves Pix</a>. As contas em aberto passam a usar a chave.</small>`}</label>
    <div><span class="so-leitor">Arquivo da conta</span><div class="alinha-campo">${campoArquivo(x.anexo_id ? 'Trocar foto ou PDF da conta' : 'Anexar foto ou PDF da conta')}</div></div>
    <label class="toda">Observação (opcional)<input name="observacao" maxlength="300" value="${x.observacao}"></label></div>
  <div class="acoes-form"><p class="erro" role="alert"></p><a class="botao leve" href="#${voltar}">Cancelar</a><button type="submit">${id ? 'Salvar alterações' : 'Criar conta'}</button></div></form>`;
}
// Na divisão automática entram todos os moradores; nas outras, só os marcados.
const marcados = (f) => [...f.querySelectorAll('[data-u]')].filter((c) => f.divisao.value === 'auto' || c.checked).map((c) => +c.dataset.u);
export function refazerParte(f) {
  const tipo = f.divisao.value, man = tipo === 'manual', v = lerValor(f.valor.value), n = marcados(f), p = f.querySelector('#conta-parte');
  f.querySelector('#quem-divide').hidden = tipo === 'auto';
  f.querySelectorAll('.parte').forEach((c) => { c.hidden = !man || !n.includes(+c.dataset.v); });
  if (f.repetir) { f.querySelector('#semvalor').hidden = f.repetir.value !== 'muda'; if (man && f.repetir.value) { f.divisao.value = 'auto'; return refazerParte(f); } }
  // Na divisão automática vale o número de pessoas da casa (Mais > Dados da casa), mesmo com gente ainda sem cadastro.
  // Quem já pagou não muda: o que falta é dividido entre os outros (a mesma conta que o servidor faz).
  const casa = estado.eu.casa, pagos = +f.dataset.pagos, pago = +f.dataset.pago, devem = n.filter((u) => !f.querySelector(`[data-u="${u}"]`).dataset.ja).length;
  const q = tipo === 'auto' ? Math.max(Math.max(casa.moradores || 0, n.length) - pagos, devem) : devem, faltam = q - devem, resto = v - pago;
  const gente = (x) => `${x} ${x === 1 ? 'pessoa' : 'pessoas'}`;
  const auto = tipo === 'auto' ? (faltam ? ` ${faltam === 1 ? 'Falta 1 pessoa se cadastrar: a parte dela fica guardada' : 'Faltam ' + faltam + ' pessoas se cadastrarem: a parte delas fica guardada'} até entrar na casa.` : ' Quem entrar na casa depois passa a dividir também, mesmo com a conta vencida.') : '';
  if (!v || !n.length) p.textContent = tipo === 'auto' ? `A casa divide entre ${gente(q)}.` + auto : '';
  else if (man) { const s = n.reduce((t, u) => t + (lerValor(f.querySelector(`[data-v="${u}"]`).value) || 0), 0); p.textContent = s === v ? 'As partes fecham com o total.' : s < v ? `Faltam ${reais(v - s)} para fechar.` : `Passou ${reais(s - v)} do total.`; }
  else if (pagos && (!q || resto < q)) p.textContent = 'Esta conta já está toda paga. Não há o que dividir.';
  else p.textContent = (pagos ? `${gente(pagos)} já ${pagos === 1 ? 'pagou' : 'pagaram'} ${reais(pago)}, e isso não muda. O que falta, ${reais(resto)}, fica para ` : '') + `${gente(q)}, ${reais(Math.floor(resto / q))} cada.${resto % q ? ` ${resto % q === 1 ? 'Sobra 1 centavo, que fica' : 'Sobram ' + (resto % q) + ' centavos, que ficam'} com o último a pagar.` : ''}` + auto;
}
document.addEventListener('input', async (e) => {
  const f = e.target.form;
  if (!f || f.dataset.f !== 'conta') return;
  refazerParte(f);
  if (e.target.name === 'vencimento' && e.target.value.length === 10 && e.target.value > '2020') {
    const r = await api('GET', '/recebimentos?vencimento=' + e.target.value).catch(() => null), a = f.querySelector('#aviso-salario');
    if (r && a) a.textContent = r.depois.length ? `${r.depois.map((u) => primeiro(u.nome)).join(', ')} ${r.depois.length > 1 ? 'recebem' : 'recebe'} o salário depois deste dia. Todos terão recebido no dia ${br(r.ultimo)}.` : '';
  }
});
envios.conta = async (d, f) => {
  const valor = d.valor.trim() ? lerValor(d.valor) : null, n = marcados(f);
  if (d.valor.trim() && !valor) throw new Error('Confira o valor. Exemplo: 184,90.');
  if (valor === null && !d.id && d.repetir !== 'muda') throw new Error('Informe o valor da conta.');
  if (!n.length) throw new Error('Escolha pelo menos um morador.');
  const corpo = { ...d, valor, pix_id: +d.pix_id || null, pessoas: d.divisao === 'auto' ? 'todos' : n };
  if (d.divisao === 'manual') corpo.valores = n.map((u) => ({ id: u, valor: lerValor(f.querySelector(`[data-v="${u}"]`).value) || 0 }));
  const r = await api(d.id ? 'PUT' : 'POST', '/contas' + (d.id ? '/' + d.id : ''), corpo);
  irParaMes('contas', d.vencimento.slice(0, 7));
  recado(d.id ? 'Conta salva.' : valor ? 'Conta criada. Os moradores foram avisados.' : 'Conta criada. Informe o valor quando ela chegar.'); location.hash = 'conta-' + (d.id || r.id);
};
