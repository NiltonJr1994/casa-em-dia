// Entrar, criar a casa, esqueci a senha e criar nova senha.
import { api, html, envios, campoFoto, SOBRE } from '../nucleo/base.js';
const casca = (t, sub, miolo) => html`<main class="porta"><img src="icones/icone.svg" alt="" width="84" height="84"><h1>${t}</h1><p>${sub}</p>${miolo}<p class="credito">Feito por <a href="${SOBRE.site}" target="_blank" rel="noopener">${SOBRE.empresa}</a> · ${SOBRE.contato}</p></main>`;
const senha = (nome, rot, auto) => html`<label>${rot}<input name="${nome}" type="password" required minlength="8" autocomplete="${auto}"></label>`;
const entrou = () => { location.hash = 'inicio'; location.reload(); };

export const entrar = () => casca('Casa em Dia', 'As contas da casa, divididas e pagas na data certa.', html`<form data-f="entrar"><label>E-mail ou WhatsApp<input name="login" required autocomplete="username" autocapitalize="none"></label>${senha('senha', 'Senha', 'current-password')}<p class="erro" role="alert"></p><button type="submit">Entrar</button><a href="#esqueci">Esqueci minha senha</a><a href="#pedir">Ainda não tenho acesso</a></form>`);
envios.entrar = async (d) => { await api('POST', '/entrar', d); entrou(); };

export const instalar = (pede) => casca('Vamos criar a casa', 'Você será o administrador. Depois é só cadastrar os outros moradores.', html`<form data-f="instalar">
  ${pede ? html`<label>Código de instalação<input name="codigo" required autocomplete="off"></label>` : ''}
  <label>Nome da casa<input name="casa" required maxlength="60" placeholder="Casa da família"></label><label>Seu nome<input name="nome" required maxlength="60" autocomplete="name"></label>
  <label>E-mail<input name="email" type="email" autocomplete="email"></label><label>WhatsApp com DDD<input name="telefone" type="tel" autocomplete="tel"></label>
  ${senha('senha', 'Crie uma senha (8 letras ou números, no mínimo)', 'new-password')}${campoFoto()}<label class="marca"><input type="checkbox" name="autonomo"> Sou autônomo e quero anotar os gastos da empresa</label>
  <p class="erro" role="alert"></p><button type="submit">Criar a casa</button></form>`);
envios.instalar = async (d) => { await api('POST', '/instalar', d); entrou(); };

// Pedir acesso: precisa do código da casa e só vale depois que um administrador aprovar.
export const pedir = () => casca('Pedir acesso', 'Peça o código da casa a um administrador. Depois de enviar, você entra assim que ele aprovar.', html`<form data-f="pedir">
  <label>Código da casa<input name="codigo" required maxlength="8" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="6 letras e números"></label>
  <label>Seu nome<input name="nome" required maxlength="60" autocomplete="name"></label>
  <label>WhatsApp com DDD<input name="telefone" type="tel" inputmode="tel" autocomplete="tel"></label><label>E-mail<input name="email" type="email" autocomplete="email"><small>Preencha o WhatsApp, o e-mail ou os dois. É com um deles que você vai entrar.</small></label>
  ${senha('senha', 'Crie uma senha (8 letras ou números, no mínimo)', 'new-password')}${senha('repete', 'Digite a senha de novo', 'new-password')}${campoFoto()}
  <p class="erro" role="alert"></p><button type="submit">Enviar pedido</button><a href="#entrar">Voltar</a></form>`);
envios.pedir = async (d, f) => {
  if (d.senha !== d.repete) throw new Error('As duas senhas estão diferentes.');
  await api('POST', '/pedir-acesso', d);
  f.innerHTML = html`<p class="bom">Pedido enviado!</p><p>Os administradores da casa foram avisados. Quando um deles aprovar, entre com o WhatsApp ou e-mail e a senha que você acabou de criar.</p><a href="#entrar">Voltar para a entrada</a>`;
};

// Convite do administrador: cadastro direto, sem esperar aprovação.
export async function convite(token) {
  let c;
  try { c = await api('POST', '/convite/ver', { token }); } catch (e) { return casca('Convite', e.message, html`<p><a class="botao" href="#entrar">Ir para a entrada</a></p>`); }
  return casca('Você foi convidado', `${c.de} convidou você para a casa "${c.casa}". Preencha e você já entra.`, html`<form data-f="convite"><input type="hidden" name="token" value="${token}">
  <label>Seu nome<input name="nome" required maxlength="60" autocomplete="name"></label>
  <label>WhatsApp com DDD<input name="telefone" type="tel" inputmode="tel" autocomplete="tel"></label><label>E-mail<input name="email" type="email" autocomplete="email"><small>Preencha o WhatsApp, o e-mail ou os dois. É com um deles que você vai entrar.</small></label>
  ${senha('senha', 'Crie uma senha (8 letras ou números, no mínimo)', 'new-password')}${senha('repete', 'Digite a senha de novo', 'new-password')}${campoFoto()}
  <p class="erro" role="alert"></p><button type="submit">Criar meu acesso</button></form>`);
}
envios.convite = async (d) => { if (d.senha !== d.repete) throw new Error('As duas senhas estão diferentes.'); await api('POST', '/convite/usar', d); entrou(); };

export const esqueci = () => casca('Esqueceu a senha?', 'Digite seu e-mail ou WhatsApp. O administrador da casa é avisado e envia um link para você criar outra.', html`<form data-f="esqueci"><label>E-mail ou WhatsApp<input name="login" required></label><p class="erro" role="alert"></p><button type="submit">Pedir nova senha</button><a href="#entrar">Voltar</a></form>`);
envios.esqueci = async (d, f) => { await api('POST', '/esqueci', d); f.innerHTML = html`<p class="bom">Pedido enviado. Se o cadastro existir, você vai receber o link por e-mail ou pelo WhatsApp do administrador.</p><a href="#entrar">Voltar para a entrada</a>`; };

export const novaSenha = (token) => casca('Crie sua senha', 'Só você vai saber. Nem o administrador consegue ver.', html`<form data-f="novaSenha"><input type="hidden" name="token" value="${token}">${senha('senha', 'Nova senha (8 letras ou números, no mínimo)', 'new-password')}${senha('repete', 'Digite de novo', 'new-password')}${campoFoto()}<p class="erro" role="alert"></p><button type="submit">Salvar e entrar</button></form>`);
envios.novaSenha = async (d) => { if (d.senha !== d.repete) throw new Error('As duas senhas estão diferentes.'); await api('POST', '/nova-senha', d); entrou(); };
