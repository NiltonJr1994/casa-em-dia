// Ferramentas usadas por todas as telas: montar HTML com segurança, falar com o servidor,
// formatar valores e datas, janela por cima, botões e formulários.
export const estado = { eu: null, naoLidos: 0, chat: 0 };
// Quem fez e como falar com quem fez. Aparece na entrada e em Mais > Sobre.
export const SOBRE = { versao: '0.6.0', empresa: 'N. J. Softwares', site: 'https://njsoftwares.com.br', contato: 'contato@njsoftwares.com.br' };

// html`...` monta a tela e já protege contra código digitado por alguém em um campo.
class Pronto { constructor(t) { this.t = t; } toString() { return this.t; } }
export const cru = (t) => new Pronto(t);
export const limpa = (v) => (v instanceof Pronto ? v.t : Array.isArray(v) ? v.map(limpa).join('') : v == null || v === false ? '' : String(v).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';'));
export const html = (p, ...v) => new Pronto(p.reduce((s, t, i) => s + limpa(v[i - 1]) + t));

export async function api(metodo, caminho, corpo) {
  const pedir = window.CASA_DEMO ? window.CASA_DEMO.pedir : fetch;
  let r;
  try {
    r = await pedir('/api' + caminho, { method: metodo, credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Casa': '1' }, body: metodo === 'GET' ? undefined : JSON.stringify(corpo || {}) });
  } catch (e) { throw new Error('Sem conexão. Confira a internet e tente de novo.'); }
  if (metodo === 'GET' && (r.headers.get('content-type') || '').indexOf('json') < 0 && r.ok) return r.blob();
  const d = await r.json().catch(() => ({ erro: 'O servidor não respondeu direito.' }));
  if (!r.ok) {
    if (r.status === 401 && estado.eu) { estado.eu = null; location.hash = 'entrar'; }
    throw new Error(d.erro || 'Algo deu errado.');
  }
  return d;
}
export const recarregar = () => window.dispatchEvent(new Event('hashchange'));

// ---- valores e datas ----
export const reais = (c) => 'R$\u00a0' + ((c || 0) / 100).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const milhar = (t) => t.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
export const paraCampo = (c) => (c == null ? '' : milhar(String(Math.floor(c / 100))) + ',' + ('0' + (c % 100)).slice(-2));
// Campos de dinheiro (data-moeda): a pessoa digita só os números e a vírgula e os pontos entram sozinhos.
// 1 vira 0,01; 10 vira 0,10; 100 vira 1,00; 100000 vira 1.000,00.
document.addEventListener('input', (e) => {
  const c = e.target;
  if (!c.dataset || c.dataset.moeda === undefined) return;
  const d = c.value.replace(/\D/g, '').replace(/^0+/, '').slice(0, 10);
  c.value = d ? paraCampo(Number(d)) : '';
});
// Aceita 87,50 / 87.50 / 1.234,56 / 1234
export function lerValor(t) {
  t = String(t || '').replace(/[R$\s\u00a0]/g, '');
  if (t.indexOf(',') >= 0) t = t.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
  return /^\d+(\.\d{1,2})?$/.test(t) ? Math.round(parseFloat(t) * 100) : null;
}
export const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
export const br = (d) => d.slice(8, 10) + '/' + d.slice(5, 7);
export const brAno = (d) => br(d) + '/' + d.slice(0, 4);
export const nomeMes = (m) => MESES[+m.slice(5) - 1] + ' de ' + m.slice(0, 4);
export function somarMes(m, n) { const d = new Date(+m.slice(0, 4), +m.slice(5) - 1 + n, 1); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2); }
export const dias = (a, b) => Math.round((Date.UTC(+b.slice(0, 4), +b.slice(5, 7) - 1, +b.slice(8)) - Date.UTC(+a.slice(0, 4), +a.slice(5, 7) - 1, +a.slice(8))) / 864e5);
export function prazo(venc) {
  const n = dias(estado.eu.hoje, venc);
  if (n < 0) return { atraso: true, t: n === -1 ? 'Venceu ontem' : 'Venceu há ' + -n + ' dias' };
  return { atraso: false, hoje: n === 0, t: n === 0 ? 'Vence hoje' : n === 1 ? 'Vence amanhã' : 'Vence dia ' + br(venc) };
}
export const primeiro = (n) => String(n || '').split(' ')[0];
export const dataHora = (iso) => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

export function recado(t, ruim) {
  const r = document.getElementById('recado');
  r.textContent = t; r.className = 'ver' + (ruim ? ' ruim' : '');
  clearTimeout(recado.t); recado.t = setTimeout(() => { r.className = ''; }, 4500);
}

// ---- desenhos pequenos ----
const tracos = {
  inicio: 'M4 11 12 4l8 7M6 10v10h12V10M10 20v-6h4v6', contas: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6', gastos: 'M4 7h16v12H4zM4 7l3-3h10v3M15 13h2',
  relatorio: 'M5 20V11M12 20V4M19 20v-6', mais: 'M5 7h14M5 12h14M5 17h14', menu: 'M4 6h16M4 12h16M4 18h16', sino: 'M6 17V11a6 6 0 0 1 12 0v6l2 1H4zM10 21h4',
  chat: 'M4 5h16v11H9l-5 4z', anexo: 'M8 12l6-6a3 3 0 0 1 4 4l-8 8a5 5 0 0 1-7-7l7-7', pessoa: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4 3.5-6 8-6s8 2 8 6', antes: 'M15 5l-7 7 7 7', depois: 'M9 5l7 7-7 7', fechar: 'M6 6l12 12M18 6L6 18',
  certo: 'M5 13l4 4L19 7', relogio: 'M12 7v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18', mais1: 'M12 5v14M5 12h14', busca: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14M20 20l-4-4',
  rosto: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M8.5 14.5a4.5 4.5 0 0 0 7 0M9 9.5v.5M15 9.5v.5', enviar: 'M4 12l16-8-6 16-3-7z', lixo: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13',
};
export const icone = (n, pequeno) => cru('<svg class="ic' + (pequeno ? ' p' : '') + '" viewBox="0 0 24 24" aria-hidden="true"><path d="' + tracos[n] + '"/></svg>');

// Fotos de perfil: baixadas uma vez e guardadas aqui. { número da pessoa: endereço da imagem }
const fotos = new Map(), versoes = new Map();
export async function carregarFotos(mapa) {
  mapa = mapa || {};
  let mudou = false;
  for (const id of [...fotos.keys()]) if (!mapa[id]) { URL.revokeObjectURL(fotos.get(id)); fotos.delete(id); versoes.delete(id); mudou = true; }
  await Promise.all(Object.keys(mapa).map(async (k) => {
    const id = +k;
    if (versoes.get(id) === mapa[k]) return;
    try { const b = await api('GET', `/fotos/${id}?v=${mapa[k]}`); if (fotos.has(id)) URL.revokeObjectURL(fotos.get(id)); fotos.set(id, URL.createObjectURL(b)); versoes.set(id, mapa[k]); mudou = true; } catch (e) { /* fica com as iniciais */ }
  }));
  return mudou;
}
// Bolinha da pessoa: a foto de perfil ou, se não houver, as iniciais. A cor depende do número dela, então é sempre a mesma.
export const avatar = (nome, id, tamanho) => { const p = String(nome || '?').trim().split(/\s+/), f = fotos.get(id); return html`<span class="av c${(id || 0) % 6}${tamanho === 'grande' ? ' grande' : tamanho ? ' mini' : ''}" aria-hidden="true">${(p[0][0] + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase()}${f ? html`<img src="${f}" alt="">` : ''}</span>`; };
export const SIT = { pendente: 'Falta pagar', informado: 'Aguardando conferir', pago: 'Pago' };
const SIT_ICONE = { pago: 'certo', informado: 'relogio' };
export const chip = (status, texto) => html`<em class="chip ${status}">${SIT_ICONE[status] ? icone(SIT_ICONE[status], 1) : ''}${texto || SIT[status]}</em>`;

// ---- janela que abre por cima ----
let foco = null;
export function abrir(titulo, conteudo) {
  const j = document.getElementById('janela');
  if (!j.innerHTML) foco = document.activeElement;
  document.getElementById('recado').className = '';
  j.innerHTML = html`<div class="fundo"><section class="caixa" role="dialog" aria-modal="true" aria-labelledby="jt"><header><h2 id="jt" tabindex="-1">${titulo}</h2><button class="so" data-a="fechar" aria-label="Fechar">${icone('fechar')}</button></header>${conteudo}</section></div>`;
  document.body.classList.add('preso');
  document.getElementById('jt').focus();
}
export function fechar() {
  document.getElementById('janela').innerHTML = '';
  document.body.classList.remove('preso');
  if (foco && document.contains(foco)) foco.focus();
}
export const perguntar = (titulo, t, botao, acao, dados, perigo) => abrir(titulo, html`<p>${t}</p><div class="botoes"><button class="${perigo ? 'perigo' : ''}" data-a="${acao}" ${cru(Object.keys(dados).map((k) => `data-${k}="${limpa(dados[k])}"`).join(' '))}>${botao}</button><button class="leve" data-a="fechar">Voltar</button></div>`);

// ---- botões e formulários: data-a="nome" chama acoes.nome, data-f="nome" chama envios.nome ----
export const acoes = { fechar }, envios = {};
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-a]');
  if (!b || b.disabled) { if (e.target.classList.contains('fundo') && !document.querySelector('.caixa form')) fechar(); return; }
  e.preventDefault();
  b.disabled = true;
  try { await acoes[b.dataset.a](b); } catch (x) { recado(x.message, true); }
  b.disabled = false;
});
document.addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target, botao = f.querySelector('button[type=submit]'), erro = f.querySelector('.erro');
  if (botao.disabled) return;
  const d = {};
  f.querySelectorAll('[name]').forEach((c) => {
    if (c.type === 'checkbox') d[c.name] = c.checked; else if (c.type === 'radio') { if (c.checked) d[c.name] = c.value; } else if (c.type !== 'file') d[c.name] = c.value;
  });
  botao.disabled = true; if (erro) erro.textContent = '';
  try {
    const arq = f.querySelector('input[type=file]:not([data-foto])');
    if (arq && arq.files[0]) d.anexo_id = await enviarArquivo(arq.files[0]);
    const retrato = f.querySelector('input[data-foto]');
    if (retrato && retrato.files[0]) d.foto = await reduzirFoto(retrato.files[0]);
    await envios[f.dataset.f](d, f);
  } catch (x) { if (erro && document.contains(erro)) { erro.textContent = x.message; erro.scrollIntoView({ block: 'nearest' }); } else recado(x.message, true); }
  botao.disabled = false;
});
document.addEventListener('keydown', (e) => {
  const c = document.querySelector('.caixa');
  if (!c) return;
  if (e.key === 'Escape') fechar();
  if (e.key === 'Tab') { // o Tab não sai da janela aberta
    const l = [...c.querySelectorAll('button,input,select,textarea,a[href]')].filter((x) => x.offsetParent);
    if (!l.length) return;
    if (e.shiftKey && (document.activeElement === l[0] || document.activeElement.id === 'jt')) { e.preventDefault(); l[l.length - 1].focus(); } else if (!e.shiftKey && document.activeElement === l[l.length - 1]) { e.preventDefault(); l[0].focus(); }
  }
});
document.addEventListener('change', (e) => {
  if (e.target.type !== 'file') return;
  const rot = e.target.closest('label'), s = rot.querySelector('span[data-t]'), a = e.target.files[0];
  if (e.target.dataset.foto === undefined) { s.textContent = a ? a.name : s.dataset.t; return; }
  // foto de perfil: mostra como vai ficar
  const bola = rot.querySelector('.av'), velha = bola.querySelector('img.previa');
  if (velha) { URL.revokeObjectURL(velha.src); velha.remove(); }
  if (a) { const i = document.createElement('img'); i.className = 'previa'; i.alt = ''; i.src = URL.createObjectURL(a); bola.appendChild(i); }
  s.textContent = a ? 'Foto escolhida. Toque para trocar.' : s.dataset.t;
});

// Campo "Buscar": esconde da lista o que não combina com o texto digitado (sem ligar para acentos).
const semAcento = (t) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
document.addEventListener('input', (e) => {
  if (!e.target.dataset || e.target.dataset.busca === undefined) return;
  const termo = semAcento(e.target.value.trim());
  let visiveis = 0;
  document.querySelectorAll('[data-item]').forEach((i) => { const ve = !termo || semAcento(i.textContent).indexOf(termo) >= 0; i.hidden = !ve; if (ve) visiveis++; });
  const aviso = document.getElementById('sem-busca');
  if (aviso) aviso.hidden = visiveis > 0;
});
export const campoBusca = (rotulo) => html`<label class="busca"><span class="so-leitor">${rotulo}</span>${icone('busca')}<input type="search" data-busca placeholder="${rotulo}" autocomplete="off"></label>`;

// ---- arquivos ----
const base64 = (b) => new Promise((ok, ruim) => { const l = new FileReader(); l.onload = () => ok(l.result.split(',')[1]); l.onerror = () => ruim(new Error('Não foi possível ler o arquivo.')); l.readAsDataURL(b); });
async function enviarArquivo(a) {
  let b = a;
  if (/^image\//.test(a.type)) { // fotos são reduzidas para ocupar pouco espaço
    const u = URL.createObjectURL(a), i = new Image();
    await new Promise((ok, ruim) => { i.onload = ok; i.onerror = () => ruim(new Error('Não foi possível abrir essa foto. Tente uma captura de tela.')); i.src = u; });
    const e = Math.min(1, 1600 / Math.max(i.naturalWidth, i.naturalHeight)), c = document.createElement('canvas');
    c.width = Math.round(i.naturalWidth * e); c.height = Math.round(i.naturalHeight * e);
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(i, 0, 0, c.width, c.height);
    URL.revokeObjectURL(u);
    b = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.75));
  } else if (a.type !== 'application/pdf') throw new Error('Envie uma foto ou um PDF.');
  if (b.size > 1200000) throw new Error('O arquivo passa de 1,2 MB. Tire uma foto ou captura de tela dele.');
  return (await api('POST', '/anexos', { nome: a.name, dados: await base64(b) })).id;
}
// Foto de perfil: corta um quadrado no meio e reduz para 192 pontos. Fica com uns 10 KB.
async function reduzirFoto(a) {
  if (!/^image\//.test(a.type)) throw new Error('Escolha uma foto.');
  const u = URL.createObjectURL(a), i = new Image();
  await new Promise((ok, ruim) => { i.onload = ok; i.onerror = () => ruim(new Error('Não foi possível abrir essa foto. Tente outra.')); i.src = u; });
  const lado = Math.min(i.naturalWidth, i.naturalHeight), c = document.createElement('canvas');
  c.width = c.height = 192;
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 192, 192);
  x.drawImage(i, (i.naturalWidth - lado) / 2, (i.naturalHeight - lado) / 2, lado, lado, 0, 0, 192, 192);
  URL.revokeObjectURL(u);
  return c.toDataURL('image/jpeg', 0.82).split(',')[1];
}
// Campo para escolher a foto de perfil, com a bolinha mostrando como fica.
export const campoFoto = (nome, id, t = 'Foto de perfil (opcional)') => html`<label class="arquivo campo-foto toda">${nome ? avatar(nome, id, 'grande') : html`<span class="av c5 grande" aria-hidden="true">${icone('pessoa')}</span>`}<span data-t="${t}">${t}</span><input type="file" accept="image/*" data-foto></label>`;
export const campoArquivo = (t) => html`<label class="arquivo">${icone('anexo')}<span data-t="${t}">${t}</span><input type="file" accept="image/*,application/pdf"></label>`;
acoes.verAnexo = async (b) => {
  const f = await api('GET', '/anexos/' + b.dataset.id), u = URL.createObjectURL(f);
  abrir('Comprovante', f.type.indexOf('image') === 0 ? html`<img class="foto" src="${u}" alt="Comprovante anexado">` : html`<p>Este comprovante é um PDF.</p><a class="botao" href="${u}" target="_blank" rel="noopener">Abrir PDF</a>`);
};
export const verAnexo = (id, t) => (id ? html`<button class="link" data-a="verAnexo" data-id="${id}">${icone('anexo', 1)} ${t || 'Ver comprovante'}</button>` : '');

export async function copiar(t) {
  try { await navigator.clipboard.writeText(t); } catch (e) { // navegadores antigos
    const c = document.createElement('textarea'); c.value = t; (document.querySelector('.caixa') || document.body).appendChild(c); c.select(); const ok = document.execCommand('copy'); c.remove();
    if (!ok) throw new Error('Não deu para copiar. Segure o dedo no código e escolha Copiar.');
  }
}
acoes.copiar = async (b) => { await copiar(b.dataset.t); recado('Copiado!'); };

export const opcoes = (lista, atual) => lista.map((o) => { const v = Array.isArray(o) ? o : [o, o]; return html`<option value="${v[0]}" ${String(v[0]) === String(atual == null ? '' : atual) ? cru('selected') : ''}>${v[1]}</option>`; });
export const marcado = (sim) => (sim ? cru('checked') : '');
export const zap = (tel, t) => 'https://wa.me/' + (tel || '') + '?text=' + encodeURIComponent(t);
export const guardar = (k, v) => { try { if (v === undefined) return localStorage.getItem('casa.' + k); localStorage.setItem('casa.' + k, v); } catch (e) { /* navegação privada */ } return null; };
