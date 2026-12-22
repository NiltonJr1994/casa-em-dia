// Relatório do período: total, mês a mês, por categoria e item por item.
import { api, html, estado, reais, brAno, acoes, verAnexo, MESES, somarMes, campoBusca, marcado, recado, recarregar } from '../nucleo/base.js';
import { periodo, barraPeriodo } from '../nucleo/periodo.js';
let tipo = 'minhas', soIR = false, atual = [], rotulo = '';
const TIPOS = { minhas: 'O que eu paguei na casa', casa: 'Casa inteira', pessoal: 'Pessoal', empresa: 'Empresa' };

export async function relatorio() {
  const per = periodo('relatorio', 'ano'), { itens } = await api('GET', `/relatorio?tipo=${tipo}&${per.consulta}`), individual = tipo === 'pessoal' || tipo === 'empresa';
  const l = atual = individual && soIR ? itens.filter((i) => i.ir) : itens;
  rotulo = per.rotulo;
  const tot = l.reduce((s, i) => s + i.valor, 0);
  // meses do período (no máximo 24 colunas)
  const meses = []; for (let m = per.ini.slice(0, 7); m <= per.fim.slice(0, 7) && meses.length < 24; m = somarMes(m, 1)) meses.push(m);
  const pm = meses.map((m) => l.reduce((s, i) => s + (i.data.slice(0, 7) === m ? i.valor : 0), 0)), max = Math.max(...pm, 1), comValor = pm.filter(Boolean).length;
  const cat = {}; l.forEach((i) => { cat[i.categoria] = (cat[i.categoria] || 0) + i.valor; });
  const cats = Object.keys(cat).map((k) => [k, cat[k]]).sort((a, b) => b[1] - a[1]);
  return html`<div class="topo"><h1>Relatório</h1></div>
  <nav class="abas" aria-label="O que mostrar">${Object.keys(TIPOS).filter((t) => t !== 'empresa' || estado.eu.autonomo).map((t) => html`<button data-a="tipoRel" data-t="${t}" class="${t === tipo ? 'aqui' : ''}" aria-pressed="${t === tipo}">${TIPOS[t]}</button>`)}</nav>
  <div class="filtros">${barraPeriodo(per)}</div>
  ${individual ? html`<label class="marca"><input type="checkbox" id="so-ir" ${marcado(soIR)}> Mostrar só o que separei para o imposto de renda</label>` : ''}
  ${l.length ? html`<div class="pilha"><section class="cartao"><p class="soma"><span>Total de ${per.rotulo}</span></p><p class="grande">${reais(tot)}</p>${comValor > 1 ? html`<p class="nota">Média de ${reais(Math.round(tot / comValor))} nos meses com gastos.</p>` : ''}</section>
  <div class="duas">${meses.length > 1 ? html`<section class="cartao"><h2>Mês a mês</h2><div class="colunas">${pm.map((v, n) => html`<div title="${MESES[+meses[n].slice(5) - 1]}: ${reais(v)}"><span>${v ? Math.round(v / 100).toLocaleString('pt-BR') : ''}</span><i style="height:${(v / max) * 130}px"></i><small>${MESES[+meses[n].slice(5) - 1].slice(0, 3)}</small></div>`)}</div><p class="nota">Valores em reais, sem os centavos.</p></section>` : ''}
  <section class="cartao"><h2>Por categoria</h2><ul class="faixas">${cats.map((c) => html`<li><span>${c[0]}</span><b>${reais(c[1])}</b><i style="width:${(c[1] / cats[0][1]) * 100}%"></i></li>`)}</ul></section></div>
  <section class="cartao"><div class="topo"><h2>Tudo que entrou na conta</h2>${l.length > 6 ? campoBusca('Buscar no relatório') : ''}</div><div class="botoes nao-imprime"><button class="pq" data-a="planilha">Baixar planilha</button><button class="leve pq" data-a="imprimir">Imprimir ou salvar em PDF</button></div>
  <table><thead><tr><th>Data</th><th>Descrição</th><th class="d">Valor</th></tr></thead><tbody>${l.map((i) => html`<tr data-item><td>${brAno(i.data)}</td><td>${i.descricao}<small>${i.categoria}${i.pago ? '' : ', em aberto'}${i.ir ? ', IR' : ''}</small>${verAnexo(i.anexo_id)}</td><td class="d">${reais(i.valor)}</td></tr>`)}</tbody></table><p class="vazio" id="sem-busca" hidden>Nada encontrado.</p></section></div>` : html`<p class="vazio">Nada registrado neste período.</p>`}
  ${individual ? html`<p class="nota">O app organiza os comprovantes. Quem define o que pode ser declarado ou deduzido é a Receita: confirme com um contador.</p>` : ''}`;
}
acoes.tipoRel = (b) => { tipo = b.dataset.t; recarregar(); };
document.addEventListener('change', (e) => { if (e.target.id === 'so-ir') { soIR = e.target.checked; recarregar(); } });
acoes.imprimir = () => { if (window.CASA_DEMO) return recado('Na demonstração a impressão fica desligada.'); window.print(); };
acoes.planilha = () => {
  if (window.CASA_DEMO) return recado('Na demonstração o download fica desligado.');
  // Texto que começa com = + - @ ganha um apóstrofo, para o Excel não tratar como fórmula.
  const c = (t) => '"' + String(t).replace(/^([=+\-@])/, "'$1").replace(/"/g, '""') + '"';
  const csv = '\ufeff' + ['Data;Descrição;Categoria;Valor;Pago;Imposto de renda'].concat(atual.map((i) => [brAno(i.data), c(i.descricao), c(i.categoria), (i.valor / 100).toFixed(2).replace('.', ','), i.pago ? 'Sim' : 'Não', i.ir ? 'Sim' : 'Não'].join(';'))).join('\r\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })); a.download = `casa-em-dia-${tipo}-${rotulo.replace(/[^0-9a-zA-Z]+/g, '-')}.csv`; document.body.appendChild(a); a.click(); a.remove();
};
