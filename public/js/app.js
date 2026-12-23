// Ponto de partida: descobre quem está usando e mostra a tela do endereço (#inicio, #contas...).
import { api, html, estado, icone, acoes, fechar, recado, guardar, carregarFotos } from './nucleo/base.js';
import { conferirAvisos, manterPush } from './nucleo/alarme.js';
import * as porta from './telas/entrar.js';
import { inicio } from './telas/inicio.js';
import { contas, conta, fixas } from './telas/contas.js';
import { formConta, refazerParte } from './telas/conta-form.js';
import { gastos } from './telas/gastos.js';
import { relatorio } from './telas/relatorio.js';
import { chat } from './telas/chat.js';
import * as m from './telas/mais.js';
import * as adm from './telas/admin.js';

// [endereço, tela, item do menu, só administrador]
const telas = [
  [/^inicio$/, inicio, 'inicio'], [/^contas$/, contas, 'contas'], [/^conta-(\d+)$/, conta, 'contas'], [/^nova-conta$/, () => formConta(), 'contas', 1], [/^editar-(\d+)$/, formConta, 'contas', 1], [/^fixas$/, fixas, 'contas', 1],
  [/^chat$/, chat, 'chat'], [/^gastos$/, () => gastos('pessoal'), 'gastos'], [/^empresa$/, () => gastos('empresa'), 'gastos'], [/^relatorio$/, relatorio, 'relatorio'], [/^avisos$/, m.avisos, ''],
  [/^mais$/, m.mais, 'mais'], [/^lembretes$/, m.lembretes, 'mais'], [/^perfil$/, m.perfil, 'mais'], [/^aparencia$/, m.aparencia, 'mais'],
  [/^moradores$/, adm.moradores, 'mais', 1], [/^chaves$/, adm.chaves, 'mais', 1], [/^casa$/, adm.casa, 'mais', 1], [/^regras-lembrete$/, adm.regrasLembrete, 'mais', 1], [/^historico$/, adm.historico, 'mais', 1],
];
// No celular o menu fica embaixo com 5 itens; o Relatório aparece só no computador (e dentro de "Mais").
const MENU = [['inicio', 'Início'], ['contas', 'Contas'], ['chat', 'Chat'], ['gastos', 'Gastos'], ['relatorio', 'Relatório', 'so-pc'], ['mais', 'Mais']];
const app = document.getElementById('app');
let vez = 0, anterior = null;

async function mostrar() {
  const minha = ++vez, h = location.hash.slice(1);
  const link = /^senha-([0-9a-f]{64})$/.exec(h), convite = /^convite-([0-9a-f]{64})$/.exec(h);
  if (link) { app.innerHTML = porta.novaSenha(link[1]); return; }
  if (convite && !estado.eu) { const tela = await porta.convite(convite[1]); if (minha === vez) app.innerHTML = tela; return; }
  if (!estado.eu) { app.innerHTML = h === 'esqueci' ? porta.esqueci() : h === 'pedir' ? porta.pedir() : porta.entrar(); return; }
  let achou = null, t = null;
  for (const x of telas) { achou = x[0].exec(h); if (achou && (!x[3] || estado.eu.papel === 'admin')) { t = x; break; } }
  if (!t) { location.replace('#inicio'); return; }
  let miolo;
  try { miolo = await t[1](achou[1]); } catch (e) { if (!estado.eu) return; miolo = html`<p class="erro">${e.message}</p><p><a class="botao" href="#inicio">Voltar para o início</a></p>`; }
  if (minha !== vez) return; // a pessoa já foi para outra tela
  if (h !== anterior) fechar();
  const numero = (n, classe) => html`<i class="${classe}" ${n ? '' : html`hidden`}>${n}</i>`;
  app.innerHTML = html`<div class="casca ${t[2] === 'chat' ? 'com-chat' : ''}"><header class="cima"><button class="so so-pc" data-a="menu" aria-label="Recolher ou mostrar o menu">${icone('menu')}</button><a href="#inicio" class="marca-app"><img src="icones/icone.svg" alt="" width="32" height="32"> ${estado.eu.casa.nome}</a><a class="sino" href="#avisos" aria-label="Avisos">${icone('sino')}${numero(estado.naoLidos, '')}</a></header>
    <nav class="menu" aria-label="Menu">${MENU.map((i) => html`<a href="#${i[0]}" class="${i[0] === t[2] ? 'aqui' : ''} ${i[2] || ''}" title="${i[1]}" ${i[0] === t[2] ? html`aria-current="page"` : ''}>${icone(i[0])}<span>${i[1]}</span>${i[0] === 'chat' ? numero(estado.chat, 'n-chat') : ''}</a>`)}</nav>
    <main class="${t[2] === 'chat' ? 'tela-chat' : ''}"><div class="pagina">${miolo}</div></main></div>`;
  const fc = document.querySelector('form[data-f=conta]'); if (fc) refazerParte(fc);
  if (h !== anterior) window.scrollTo(0, 0);
  anterior = h;
}
// Botão das três barrinhas: recolhe o menu lateral (só ícones) ou mostra de novo. O app lembra a escolha.
acoes.menu = () => guardar('menu', document.body.classList.toggle('menu-fino') ? 'fino' : 'largo');
const novidades = () => { if (!document.hidden) conferirAvisos().catch(() => {}); };

export async function comecar() {
  m.aplicarAparencia();
  try { estado.eu = await api('GET', '/eu'); await carregarFotos(estado.eu.fotos); } catch (e) {
    try { const s = await api('GET', '/situacao'); if (!s.instalada) { app.innerHTML = porta.instalar(s.pedeCodigo); return; } } catch (x) { app.innerHTML = html`<p class="carregando">${x.message}</p>`; return; }
  }
  await mostrar(); novidades(); manterPush().catch(() => {});
}
// Altura visível da tela (muda com a barra do navegador e com o teclado). O chat usa para caber inteiro.
const medirTela = () => { const v = window.visualViewport; document.documentElement.style.setProperty('--alto', Math.round(v ? v.height : window.innerHeight) + 'px'); };
medirTela(); window.addEventListener('resize', medirTela); window.addEventListener('orientationchange', medirTela);
if (window.visualViewport) window.visualViewport.addEventListener('resize', medirTela);
window.addEventListener('hashchange', mostrar);
document.addEventListener('visibilitychange', novidades);
setInterval(novidades, 30000);
if ('serviceWorker' in navigator && !window.CASA_DEMO) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
  navigator.serviceWorker.addEventListener('message', (e) => { if (e.data && e.data.ir) location.hash = e.data.ir; novidades(); });
}
if (window.CASA_DEMO) window.CASA_DEMO.pronto.then(comecar); else comecar().catch((e) => recado(e.message, true));
