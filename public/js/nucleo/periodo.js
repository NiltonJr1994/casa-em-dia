// Filtro de período, igual em todas as telas: Mês, 3 meses, Ano ou datas escolhidas.
// Cada tela guarda o seu (a chave), para a pessoa voltar e encontrar como deixou.
import { estado, html, acoes, MESES, nomeMes, somarMes, brAno, icone, recarregar } from './base.js';

const guardados = {};
const fimDoMes = (m) => m + '-' + ('0' + new Date(+m.slice(0, 4), +m.slice(5), 0).getDate()).slice(-2);
const TIPOS = [['mes', 'Mês'], ['tri', '3 meses'], ['ano', 'Ano'], ['livre', 'Datas']];

export function periodo(chave, tipoPadrao) {
  const h = estado.eu.hoje;
  const p = guardados[chave] || (guardados[chave] = { tipo: tipoPadrao || 'mes', ref: h.slice(0, 7), ini: h.slice(0, 8) + '01', fim: h });
  let ini, fim, rotulo;
  if (p.tipo === 'mes') { ini = p.ref + '-01'; fim = fimDoMes(p.ref); rotulo = nomeMes(p.ref); }
  else if (p.tipo === 'tri') { const a = somarMes(p.ref, -2); ini = a + '-01'; fim = fimDoMes(p.ref); rotulo = MESES[+a.slice(5) - 1].slice(0, 3) + ' a ' + MESES[+p.ref.slice(5) - 1].slice(0, 3) + ' de ' + p.ref.slice(0, 4); }
  else if (p.tipo === 'ano') { ini = p.ref.slice(0, 4) + '-01-01'; fim = p.ref.slice(0, 4) + '-12-31'; rotulo = p.ref.slice(0, 4); }
  else { ini = p.ini; fim = p.fim; rotulo = brAno(ini) + ' a ' + brAno(fim); }
  return { chave, tipo: p.tipo, ini, fim, rotulo, consulta: 'ini=' + ini + '&fim=' + fim };
}
// Leva a tela para o mês de uma data (ex.: depois de criar uma conta para o mês que vem).
export function irParaMes(chave, m) { guardados[chave] = { tipo: 'mes', ref: m, ini: m + '-01', fim: fimDoMes(m) }; }

export const barraPeriodo = (per) => html`<div class="periodo">
  <div class="seg" role="group" aria-label="Período">${TIPOS.map((t) => html`<button type="button" data-a="perTipo" data-k="${per.chave}" data-t="${t[0]}" class="${t[0] === per.tipo ? 'aqui' : ''}" aria-pressed="${t[0] === per.tipo}">${t[1]}</button>`)}</div>
  ${per.tipo === 'livre'
    ? html`<div class="datas"><label>De <input type="date" data-per="${per.chave}" data-c="ini" value="${per.ini}"></label><label>até <input type="date" data-per="${per.chave}" data-c="fim" value="${per.fim}"></label></div>`
    : html`<div class="mes"><button class="so" data-a="perMove" data-k="${per.chave}" data-n="-1" aria-label="Período anterior">${icone('antes')}</button><b>${per.rotulo}</b><button class="so" data-a="perMove" data-k="${per.chave}" data-n="1" aria-label="Próximo período">${icone('depois')}</button></div>`}
</div>`;

acoes.perTipo = (b) => {
  const p = guardados[b.dataset.k];
  if (b.dataset.t === 'livre' && p.tipo !== 'livre') { const at = periodo(b.dataset.k); p.ini = at.ini; p.fim = at.fim; }
  p.tipo = b.dataset.t; recarregar();
};
acoes.perMove = (b) => { const p = guardados[b.dataset.k]; p.ref = somarMes(p.ref, +b.dataset.n * { mes: 1, tri: 3, ano: 12 }[p.tipo]); recarregar(); };
document.addEventListener('change', (e) => {
  const c = e.target;
  if (!c.dataset || !c.dataset.per || !c.value) return;
  const p = guardados[c.dataset.per];
  p[c.dataset.c] = c.value;
  if (p.ini > p.fim) { if (c.dataset.c === 'ini') p.fim = p.ini; else p.ini = p.fim; }
  recarregar();
});
