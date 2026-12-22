// Gastos individuais: pessoais e da empresa. Só a própria pessoa vê.
import { api, html, estado, reais, br, icone, acoes, envios, abrir, fechar, recado, verAnexo, campoArquivo, campoBusca, opcoes, marcado, lerValor, paraCampo, recarregar } from '../nucleo/base.js';
import { periodo, barraPeriodo, irParaMes } from '../nucleo/periodo.js';
let tipo = 'pessoal', lista = [];

export async function gastos(ambito) {
  tipo = ambito;
  const per = periodo('gastos');
  lista = (await api('GET', `/gastos?ambito=${tipo}&${per.consulta}`)).gastos;
  const tot = lista.reduce((s, g) => s + g.valor, 0), falta = lista.reduce((s, g) => s + (g.pago ? 0 : g.valor), 0);
  return html`<div class="topo"><h1>${tipo === 'empresa' ? 'Gastos da empresa' : 'Meus gastos'}</h1><button data-a="novoGasto">${icone('mais1')} Novo gasto</button><p>Só você vê estes gastos. Nem o administrador da casa tem acesso.</p></div>
  ${estado.eu.autonomo ? html`<nav class="abas" aria-label="Tipo de gasto"><a href="#gastos" class="${tipo === 'pessoal' ? 'aqui' : ''}">Pessoais</a><a href="#empresa" class="${tipo === 'empresa' ? 'aqui' : ''}">Empresa</a></nav>` : ''}
  <div class="filtros">${barraPeriodo(per)}${lista.length > 4 ? campoBusca('Buscar gasto') : ''}</div>
  ${lista.length ? html`<section class="cartao"><p class="soma"><span>Total do período</span><b>${reais(tot)}</b>${falta ? html`<span>${reais(falta)} ainda a pagar</span>` : ''}</p>
  <ul class="lista">${lista.map((g) => html`<li data-item><div><b>${g.descricao}</b><span>${br(g.data)} · ${g.categoria}${g.fixo_id ? ' · todo mês' : ''}${g.ir ? ' · separado para o IR' : ''}</span>${verAnexo(g.anexo_id)}</div><b class="v">${reais(g.valor)}</b><span class="par">${g.pago ? '' : html`<button class="pq" data-a="gastoPago" data-id="${g.id}">Paguei</button>`}<button class="leve pq" data-a="editarGasto" data-id="${g.id}">Editar</button></span></li>`)}</ul><p class="vazio" id="sem-busca" hidden>Nenhum gasto com esse nome.</p></section>` : html`<p class="vazio">Nada anotado neste período.</p>`}`;
}
function form(g) {
  const n = !g, per = periodo('gastos'), h = estado.eu.hoje, x = g || { descricao: '', categoria: estado.eu.categorias[tipo][0], data: h >= per.ini && h <= per.fim ? h : per.ini, pago: 1 };
  abrir(n ? 'Novo gasto' : 'Editar gasto', html`<form data-f="gasto"><input type="hidden" name="id" value="${n ? '' : x.id}"><label>Com o que foi?<input name="descricao" required maxlength="80" value="${x.descricao}"></label><label>Valor (R$)<input name="valor" inputmode="numeric" data-moeda autocomplete="off" required placeholder="0,00" value="${paraCampo(x.valor)}"></label>
  <label>Categoria<select name="categoria">${opcoes(estado.eu.categorias[tipo], x.categoria)}</select></label><label>Data<input type="date" name="data" required value="${x.data}"></label>
  <label class="marca"><input type="checkbox" name="pago" ${marcado(x.pago)}> Já está pago</label>${n ? html`<label class="marca"><input type="checkbox" name="repetir"> Repetir todo mês</label>` : ''}<label class="marca"><input type="checkbox" name="ir" ${marcado(x.ir)}> Separar para o imposto de renda</label>
  ${campoArquivo(x.anexo_id ? 'Trocar nota ou comprovante' : 'Anexar nota ou comprovante')}<p class="erro" role="alert"></p><button type="submit">Salvar</button>${n ? '' : html`<button type="button" class="link perigo-t" data-a="excluirGasto" data-id="${x.id}">${icone('lixo', 1)} Excluir gasto</button>`}</form>`);
}
acoes.novoGasto = () => form(null);
acoes.editarGasto = (b) => form(lista.find((g) => g.id === +b.dataset.id));
acoes.gastoPago = async (b) => { await api('POST', `/gastos/${b.dataset.id}/pago`, { pago: 1 }); recarregar(); };
envios.gasto = async (d) => {
  const valor = lerValor(d.valor), per = periodo('gastos');
  if (!valor) throw new Error('Confira o valor. Exemplo: 45,90.');
  await api(d.id ? 'PUT' : 'POST', '/gastos' + (d.id ? '/' + d.id : ''), { ...d, valor, ambito: tipo });
  if (d.data < per.ini || d.data > per.fim) irParaMes('gastos', d.data.slice(0, 7)); // mostra o mês do gasto salvo
  fechar(); recado('Gasto salvo.'); recarregar();
};
acoes.excluirGasto = (b) => {
  const g = lista.find((x) => x.id === +b.dataset.id);
  abrir('Excluir gasto?', html`<p>${g.descricao}, ${reais(g.valor)}.</p><div class="botoes"><button class="perigo" data-a="excluirGastoSim" data-id="${g.id}">Excluir ${g.fixo_id ? 'só este' : ''}</button>${g.fixo_id ? html`<button class="perigo" data-a="excluirGastoSim" data-id="${g.id}" data-p="1">Excluir e parar de repetir</button>` : ''}<button class="leve" data-a="fechar">Voltar</button></div>`);
};
acoes.excluirGastoSim = async (b) => { await api('DELETE', '/gastos/' + b.dataset.id, { parar: !!b.dataset.p }); fechar(); recarregar(); };
