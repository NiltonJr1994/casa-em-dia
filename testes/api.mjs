// Teste automático. Usa um banco separado, sem tocar nos seus dados.  Rodar: npm run teste
import { spawn, execSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { diaUtil, feriados, dataNoMes, hoje, somarDias, somarMeses } from '../src/datas.js';
import { gerarPix, crc16, normalizarChave } from '../src/pix.js';
import { createECDH, hkdfSync, createDecipheriv, createPublicKey, verify } from 'node:crypto';
import { b64, deB64, enviarPara } from '../src/push.js';
import { avisar } from '../src/avisos.js';
import { partesIguais } from '../src/rotas/contas.js';

let ok = 0, ruins = 0;
const certo = (nome, c) => { if (c) ok++; else { ruins++; console.log('  FALHOU:', nome); } };
const lanca = (f) => { try { f(); return false; } catch { return true; } };

// Datas
certo('5º dia útil de jan/2027 é 08', diaUtil('2027-01', 5, 0) === '2027-01-08');
certo('contando sábado é 07', diaUtil('2027-01', 5, 1) === '2027-01-07');
certo('sexta-feira santa de 2027', feriados(2027).has('2027-03-26'));
certo('dia 31 em fevereiro', dataNoMes('2027-02', 31) === '2027-02-28');
// Pix
certo('CRC padrão', crc16('123456789') === '29B1');
// Exemplo público do manual do Banco Central
const ex = '00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***6304';
certo('CRC do exemplo do BC', crc16(ex) === '1D3D');
const px = gerarPix({ chave: 'a@b.com', titular: 'José da Conceição Albuquerque Neto', cidade: 'São Pedro da Aldeia', valor: 1234, descricao: 'Água', codigo: 'CASA1' });
certo('Pix com valor e sem acento', px.includes('540512.34') && px.includes('Agua') && /^[\x20-\x7e]+$/.test(px));
certo('CPF errado é recusado', lanca(() => normalizarChave('cpf', '123.456.789-00')));
certo('CPF certo passa', normalizarChave('cpf', '529.982.247-25') === '52998224725');
certo('telefone vira +55', normalizarChave('telefone', '(22) 99999-0000') === '+5522999990000');
// Divisão
const g6 = [1, 2, 3, 4, 5, 6].map((id) => ({ id, paga_por: null })), cota = (usuario_id, valor, status = 'pendente', pagador_id = usuario_id) => ({ usuario_id, pagador_id, valor, status });
const vals = (l) => l && l.map((p) => p.valor).join();
for (const v of [10000, 100, 7, 33333]) certo('soma da divisão ' + v, partesIguais(v, [], g6, g6, 6).reduce((s, p) => s + p.valor, 0) === v);
const g3 = g6.slice(0, 3);
certo('caso da casa: 488,81 em 2 partes passa a 3', vals(partesIguais(48881, [cota(1, 24440), cota(2, 24441)], g3, g3, 3)) === '16293,16293,16295');
certo('dividida certo: não regrava', partesIguais(48881, [cota(1, 16295), cota(2, 16293), cota(3, 16293)], g3, g3, 3) === null);
certo('com a sobra no fim e pagamentos no meio, não muda', partesIguais(10000, [cota(1, 1666, 'pago'), cota(2, 1666, 'pago'), cota(3, 1666, 'pago'), cota(4, 1666, 'pago'), cota(5, 1666), cota(6, 1670)], g6, g6, 6) === null);
certo('pagamento devolvido volta a dividir por igual', vals(partesIguais(48881, [cota(1, 24440), cota(2, 12220), cota(3, 12221)], g3, g3, 3)) === '16293,16293,16295');
certo('toda paga: nada a dividir', partesIguais(10000, [cota(1, 5000, 'pago'), cota(2, 5000, 'pago')], g3, g3, 3) === null);
certo('mantém quem assumiu a parte', partesIguais(9000, [cota(1, 4500), cota(2, 4500, 'pendente', 1)], g3, g3, 3)[1].pagador === 1);

// Notificação no celular: faz o papel do Google e do aparelho, e abre a mensagem com outra biblioteca (node:crypto)
{
  const cel = createECDH('prime256v1'); cel.generateKeys(); const auth = crypto.getRandomValues(new Uint8Array(16));
  const par = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const vapid = { publica: b64(await crypto.subtle.exportKey('raw', par.publicKey)), privada: await crypto.subtle.exportKey('jwk', par.privateKey) };
  const ap = { id: 1, endereco: 'https://fcm.googleapis.com/fcm/send/abc', p256dh: b64(cel.getPublicKey()), auth: b64(auth) };
  const rede = globalThis.fetch, pedidos = []; let respostas = [201];
  globalThis.fetch = async (u, o) => { pedidos.push({ u, ...o }); const x = respostas.length > 1 ? respostas.shift() : respostas[0]; if (!x) throw new Error('fora do ar'); return new Response(null, { status: x }); };
  const erro = console.error; console.error = () => {};
  const abrirMsg = (b) => {
    const buf = Buffer.from(b), sal = buf.subarray(0, 16), n = buf[20], pub = buf.subarray(21, 21 + n), dados = buf.subarray(21 + n);
    const base = Buffer.from(hkdfSync('sha256', cel.computeSecret(pub), auth, Buffer.concat([Buffer.from('WebPush: info\0'), cel.getPublicKey(), pub]), 32));
    const d = createDecipheriv('aes-128-gcm', Buffer.from(hkdfSync('sha256', base, sal, 'Content-Encoding: aes128gcm\0', 16)), Buffer.from(hkdfSync('sha256', base, sal, 'Content-Encoding: nonce\0', 12)));
    d.setAuthTag(dados.subarray(-16)); const t = Buffer.concat([d.update(dados.subarray(0, -16)), d.final()]);
    return t[t.length - 1] === 2 && JSON.parse(t.subarray(0, -1).toString());
  };
  const av = { id: 7, titulo: 'Água: você paga R$ 170,87', texto: 'Vence amanhã 🙂', link: 'conta-1', alarme: 1 };
  certo('push aceito', (await enviarPara(ap, vapid, 'mailto:a@b.com', av)) === 201);
  const pd = pedidos[0];
  certo('o aparelho abre a notificação cifrada', JSON.stringify(abrirMsg(pd.body)) === JSON.stringify(av) && pd.headers['Content-Encoding'] === 'aes128gcm');
  certo('o texto não vai aberto', !Buffer.from(pd.body).includes('170,87'));
  const [cab, cor, ass] = pd.headers.Authorization.match(/t=([^,]+),/)[1].split('.'), jwt = JSON.parse(Buffer.from(deB64(cor)));
  certo('assinatura do envio confere', verify('sha256', Buffer.from(cab + '.' + cor), { key: createPublicKey({ key: await crypto.subtle.exportKey('jwk', par.publicKey), format: 'jwk' }), dsaEncoding: 'ieee-p1363' }, deB64(ass)) && jwt.aud === 'https://fcm.googleapis.com' && jwt.exp - Date.now() / 1000 < 86400);
  certo('aparelho antigo, sem chaves: vai vazio', (await enviarPara({ endereco: ap.endereco }, vapid, 'mailto:a@b.com', av)) === 201 && pedidos[1].body === undefined);
  respostas = [503, 201]; certo('tenta de novo se o serviço falhar', (await enviarPara(ap, vapid, 'mailto:a@b.com', av)) === 201);
  respostas = [0]; certo('sem resposta não derruba o app', (await enviarPara(ap, vapid, 'mailto:a@b.com', av)) === 0);
  // avisar(): cria o aviso, envia e anota o resultado
  const gravou = []; const DB = { prepare: (q) => ({ bind: (...v) => ({ q, v, run: async () => ({ meta: { changes: 1, last_row_id: 99 } }), all: async () => ({ results: [ap] }), first: async () => ({ valor: JSON.stringify(vapid) }) }), first: async () => ({ valor: JSON.stringify(vapid) }) }), batch: async (l) => { gravou.push(...l); } };
  respostas = [410]; pedidos.length = 0;
  certo('endereço vencido não conta como enviado e fica anotado', (await avisar({ DB }, 1, { titulo: 'T', texto: 'X' })).aparelhos === 0 && gravou[0].v[0] === 410);
  respostas = [201]; certo('aviso novo sai com o texto', (await avisar({ DB }, 1, { titulo: 'T', texto: 'X' })).aparelhos === 1 && abrirMsg(pedidos[1].body).id === 99);
  globalThis.fetch = rede; console.error = erro;
}

const pasta = 'testes/.banco';
rmSync(pasta, { recursive: true, force: true });
execSync(`npx wrangler d1 migrations apply casa-em-dia --local --persist-to ${pasta}`, { stdio: 'ignore', env: { ...process.env, CI: '1' } });
const U = 'http://localhost:8799';
let log = '';
// Liga o servidor de teste. Na 1ª parte os limites por IP ficam desligados (SEM_LIMITE), senão o próprio teste seria barrado.
async function ligar(semLimite) {
  const srv = spawn('npx', ['wrangler', 'dev', '--local', '--port', '8799', '--persist-to', pasta, '--test-scheduled', ...(semLimite ? ['--var', 'SEM_LIMITE:1'] : [])], { stdio: ['ignore', 'pipe', 'pipe'], detached: process.platform !== 'win32', shell: process.platform === 'win32' });
  srv.stdout.on('data', (d) => (log += d)); srv.stderr.on('data', (d) => (log += d));
  for (let i = 0; i < 90; i++) { try { await fetch(U + '/api/situacao'); break; } catch { await new Promise((r) => setTimeout(r, 500)); } }
  return srv;
}
async function desligar(srv) {
  try { if (process.platform === 'win32') execSync(`taskkill /pid ${srv.pid} /T /F`, { stdio: 'ignore' }); else process.kill(-srv.pid); } catch {}
  await new Promise((r) => setTimeout(r, 1500));
}
let srv = await ligar(true);

function pessoa() {
  let ck = '';
  const f = async (metodo, caminho, corpo, extra = { 'X-Casa': '1' }) => {
    const r = await fetch(U + '/api' + caminho, { method: metodo, headers: { Cookie: ck, 'Content-Type': 'application/json', ...extra }, body: metodo === 'GET' ? undefined : JSON.stringify(corpo || {}) });
    const sc = r.headers.get('set-cookie'); if (sc) ck = sc.split(';')[0];
    const d = (r.headers.get('content-type') || '').includes('json') ? await r.json() : {};
    return { ...d, s: r.status };
  };
  return f;
}
try {
  const adm = pessoa(), ana = pessoa(), bia = pessoa(), fora = pessoa();
  certo('sem login não entra', (await fora('GET', '/painel')).s === 401);
  certo('instala', (await adm('POST', '/instalar', { casa: 'Casa', nome: 'Admin', email: 'adm@x.com', senha: 'senha12345', autonomo: 1 })).s === 200);
  certo('não instala duas vezes', (await fora('POST', '/instalar', { casa: 'X', nome: 'X', email: 'x@x.com', senha: 'senha12345' })).s === 400);
  const criar = async (nome, telefone, p) => {
    const r = await adm('POST', '/moradores', { nome, telefone, papel: 'morador', recebe_tipo: 'util', recebe_dia: 5 });
    const t = r.link.split('senha-')[1];
    certo('cria senha ' + nome, (await p('POST', '/nova-senha', { token: t, senha: 'minhasenha1' })).s === 200);
    certo('link só vale uma vez', (await fora('POST', '/nova-senha', { token: t, senha: 'minhasenha1' })).s === 400);
    return r.id;
  };
  const idAna = await criar('Ana', '22999990001', ana), idBia = await criar('Bia', '22999990002', bia);
  certo('telefone repetido', (await adm('POST', '/moradores', { nome: 'Z', telefone: '22 99999-0001', recebe_dia: 5 })).s === 400);
  certo('morador não cadastra', (await ana('POST', '/moradores', { nome: 'Z', telefone: '22999990009', recebe_dia: 5 })).s === 403);
  certo('pedido sem cabeçalho é barrado', (await ana('POST', '/sair', {}, {})).s === 403);
  certo('pedido vindo de outro site é barrado', (await ana('POST', '/avisos/lidos', {}, { 'X-Casa': '1', Origin: 'https://site-malicioso.com' })).s === 403);
  certo('pedido grande demais é barrado', (await ana('POST', '/chat', { texto: 'x'.repeat(2100000) })).s === 413);
  certo('resposta não pode ser guardada nem reinterpretada', await fetch(U + '/api/situacao').then((x) => x.headers.get('cache-control') === 'no-store' && x.headers.get('x-content-type-options') === 'nosniff'));
  // pedir acesso e aprovação do administrador
  const cod = (await adm('GET', '/eu')).casa.codigo, novo = pessoa(), pedido = { nome: 'Caio Novo', telefone: '22 98888-0001', senha: 'senhadocaio1' };
  certo('admin tem o código da casa e morador não', /^[A-Z2-9]{6}$/.test(cod) && (await ana('GET', '/eu')).casa.codigo === undefined);
  certo('pedido com código errado', (await novo('POST', '/pedir-acesso', { ...pedido, codigo: 'ZZZZZZ' })).s === 400);
  certo('pedido de acesso', (await novo('POST', '/pedir-acesso', { ...pedido, codigo: cod.toLowerCase() })).s === 200);
  certo('pedido repetido', (await novo('POST', '/pedir-acesso', { ...pedido, codigo: cod })).s === 400);
  certo('pendente não entra', (await novo('POST', '/entrar', { login: '22988880001', senha: 'senhadocaio1' })).s === 403 && (await novo('GET', '/eu')).s === 401);
  certo('pendente com senha errada não revela nada', (await novo('POST', '/entrar', { login: '22988880001', senha: 'outracoisa1' })).s === 401);
  certo('admin é avisado do pedido', (await adm('GET', '/avisos')).avisos.some((a) => a.titulo === 'Caio Novo pediu acesso à casa') && (await adm('GET', '/painel')).pedidos.length === 1);
  const idCaio = (await adm('GET', '/moradores')).moradores.find((u) => u.pendente).id;
  certo('morador não aprova e não vê pendentes', (await ana('POST', `/moradores/${idCaio}/aprovar`)).s === 403 && (await ana('GET', '/moradores')).moradores.length === 3);
  const cTeste = await adm('POST', '/contas', { descricao: 'Teste', categoria: 'Outros', valor: 3000, vencimento: hoje() });
  certo('pendente não entra na divisão das contas', (await adm('GET', '/contas/' + cTeste.id)).conta.cotas.length === 3);
  await adm('DELETE', '/contas/' + cTeste.id);
  certo('admin aprova', (await adm('POST', `/moradores/${idCaio}/aprovar`)).s === 200 && (await novo('POST', '/entrar', { login: '22988880001', senha: 'senhadocaio1' })).s === 200 && (await novo('GET', '/eu')).nome === 'Caio Novo');
  certo('não aprova duas vezes', (await adm('POST', `/moradores/${idCaio}/aprovar`)).s === 400);
  certo('recusar apaga o pedido', (await fora('POST', '/pedir-acesso', { nome: 'Estranho', email: 'x@y.com', senha: 'qualquer123', codigo: cod })).s === 200
    && (await adm('POST', `/moradores/${(await adm('GET', '/moradores')).moradores.find((u) => u.pendente).id}/recusar`)).s === 200 && (await fora('POST', '/entrar', { login: 'x@y.com', senha: 'qualquer123' })).s === 401);
  const cod2 = (await adm('POST', '/casa/codigo')).codigo;
  certo('trocar o código invalida o antigo', cod2 !== cod && (await fora('POST', '/pedir-acesso', { nome: 'Z', email: 'z@y.com', senha: 'qualquer123', codigo: cod })).s === 400);
  // divisão automática acompanha quem entra na casa; a escolhida não muda
  const cAuto = await adm('POST', '/contas', { descricao: 'Auto', categoria: 'Outros', valor: 10000, vencimento: hoje() });
  const cFixa = await adm('POST', '/contas', { descricao: 'Escolhida', categoria: 'Outros', valor: 9000, vencimento: hoje(), pessoas: [idAna, idBia] });
  certo('com 4 moradores: 25,00 cada', (await adm('GET', '/contas/' + cAuto.id)).conta.cotas.map((q) => q.valor).join() === '2500,2500,2500,2500');
  // link de convite: entra sem aprovação e vale uma vez
  const conv = (await adm('POST', '/convites')).link.split('convite-')[1], dudu = pessoa();
  certo('morador não cria convite', (await ana('POST', '/convites')).s === 403);
  certo('convite mostra a casa', (await dudu('POST', '/convite/ver', { token: conv })).casa === 'Casa' && (await dudu('POST', '/convite/ver', { token: 'a'.repeat(64) })).s === 400);
  certo('convite com senha curta não gasta o link', (await dudu('POST', '/convite/usar', { token: conv, nome: 'Dudu', email: 'dudu@x.com', senha: '123' })).s === 400 && (await adm('GET', '/moradores')).convitesAbertos === 1);
  certo('cadastro pelo convite entra direto', (await dudu('POST', '/convite/usar', { token: conv, nome: 'Dudu', email: 'dudu@x.com', senha: 'senhadodudu1' })).s === 200 && (await dudu('GET', '/eu')).nome === 'Dudu');
  certo('convite vale uma vez só', (await fora('POST', '/convite/usar', { token: conv, nome: 'Outro', email: 'o@x.com', senha: 'senhadooutro1' })).s === 400);
  certo('admin é avisado da entrada', (await adm('GET', '/avisos')).avisos.some((a) => a.titulo === 'Dudu entrou na casa pelo convite'));
  // foto de perfil
  const jpgP = '/9j/' + 'A'.repeat(400), duduId = (await dudu('GET', '/eu')).id;
  certo('sem foto no começo', Object.keys((await dudu('GET', '/eu')).fotos).length === 0 && (await ana('GET', `/fotos/${duduId}`)).s === 404);
  certo('foto que não é JPEG é recusada', (await dudu('PUT', '/eu/foto', { foto: 'iVBORw0KGgoAAAA' })).s === 400 && (await dudu('PUT', '/eu/foto', { foto: '/9j/' + 'A'.repeat(90000) })).s === 400 && (await dudu('PUT', '/eu/foto', {})).s === 400);
  certo('salva a foto', (await dudu('PUT', '/eu/foto', { foto: jpgP })).fotos[duduId] === 1);
  certo('foto não abre sem login', (await fora('GET', `/fotos/${duduId}?v=1`)).s === 401);
  certo('os outros moradores veem a foto', (await ana('GET', `/fotos/${duduId}`)).s === 200 && (await ana('GET', '/eu')).fotos[duduId] === 1 && (await ana('GET', '/avisos')).fotos[duduId] === 1);
  certo('trocar a foto muda a versão', (await dudu('PUT', '/eu/foto', { foto: jpgP + 'AAAA' })).fotos[duduId] === 2);
  certo('remove a foto', (await dudu('DELETE', '/eu/foto')).fotos[duduId] === undefined && (await ana('GET', `/fotos/${duduId}`)).s === 404);
  const convF = (await adm('POST', '/convites')).link.split('convite-')[1], fafaP = pessoa();
  certo('foto ruim no cadastro não gasta o convite', (await fafaP('POST', '/convite/usar', { token: convF, nome: 'Fafa', email: 'fafaP@x.com', senha: 'senhadafafaP1', foto: 'xx' })).s === 400 && (await adm('GET', '/moradores')).convitesAbertos === 1);
  certo('cadastro pelo convite já com foto', (await fafaP('POST', '/convite/usar', { token: convF, nome: 'Fafa', email: 'fafaP@x.com', senha: 'senhadafafaP1', foto: jpgP })).s === 200 && Object.keys((await fafaP('GET', '/eu')).fotos).length === 1);
  await adm('PUT', `/moradores/${(await fafaP('GET', '/eu')).id}`, { nome: 'Fafa', email: 'fafaP@x.com', papel: 'morador', recebe_tipo: 'util', recebe_dia: 5, ativo: false });
  // regras de lembrete
  const regL = () => adm('GET', '/eu').then((e) => e.casa.lembretes);
  certo('regras de lembrete padrão', JSON.stringify(await regL()) === JSON.stringify({ salario: 1, antes: [3, 1], dia: 1, atraso: 1, vezes: 2 }));
  certo('morador não muda as regras', (await ana('PUT', '/casa/lembretes', { atraso: 1, vezes: 1 })).s === 403);
  certo('regra inválida', (await adm('PUT', '/casa/lembretes', { atraso: 4, vezes: 2 })).s === 400 && (await adm('PUT', '/casa/lembretes', { atraso: 1, vezes: 3 })).s === 400);
  certo('admin muda as regras', (await adm('PUT', '/casa/lembretes', { salario: false, antes_7: true, antes_2: true, dia: false, atraso: 3, vezes: 1 })).s === 200 && JSON.stringify(await regL()) === JSON.stringify({ salario: 0, antes: [7, 2], dia: 0, atraso: 3, vezes: 1 }));
  certo('morador vê as regras', (await ana('GET', '/eu')).casa.lembretes.atraso === 3);
  await adm('PUT', '/casa/lembretes', { salario: true, antes_3: true, antes_1: true, dia: true, atraso: 1, vezes: 2 });
  certo('conta automática foi dividida de novo: 5 x 20,00', (await adm('GET', '/contas/' + cAuto.id)).conta.cotas.map((q) => q.valor).join() === '2000,2000,2000,2000,2000');
  certo('conta com pessoas escolhidas não mudou', (await adm('GET', '/contas/' + cFixa.id)).conta.cotas.length === 2);
  const conv2 = (await adm('POST', '/convites')).link.split('convite-')[1];
  certo('cancelar convites', (await adm('DELETE', '/convites')).cancelados === 1 && (await fora('POST', '/convite/ver', { token: conv2 })).s === 400);
  // com alguém já tendo pago, a automática não é mais mexida
  await dudu('POST', `/contas/${cAuto.id}/informar`, { data: hoje() });
  const idDudu = (await dudu('GET', '/eu')).id;
  await adm('PUT', '/moradores/' + idDudu, { nome: 'Dudu', email: 'dudu@x.com', papel: 'morador', recebe_dia: 5, ativo: 0 });
  certo('conta com pagamento não é redividida', (await adm('GET', '/contas/' + cAuto.id)).conta.cotas.length === 5);
  await adm('POST', `/contas/${cAuto.id}/devolver`, { pagador_id: idDudu }); await adm('DELETE', '/contas/' + cAuto.id); await adm('DELETE', '/contas/' + cFixa.id);
  // o Caio sai, para o resto do teste seguir com 3 moradores
  await adm('PUT', '/moradores/' + idCaio, { nome: 'Caio Novo', telefone: '22988880001', papel: 'morador', recebe_dia: 5, ativo: 0 });
  const chave = { apelido: 'Principal', tipo: 'cpf', chave: '52998224725', titular: 'Admin da Casa', cidade: 'São Pedro da Aldeia' };
  const k = await adm('POST', '/chaves', chave);
  certo('edita a chave Pix', (await adm('PUT', '/chaves/' + k.id, { ...chave, tipo: 'telefone', chave: '(22) 99999-0000' })).s === 200 && (await ana('GET', '/chaves')).chaves[0].chave === '+5522999990000');
  certo('edição com chave errada é recusada', (await adm('PUT', '/chaves/' + k.id, { ...chave, chave: '111.111.111-11' })).s === 400);
  certo('morador não edita chave', (await ana('PUT', '/chaves/' + k.id, chave)).s === 403);
  const h = hoje(), m = h.slice(0, 7), per = `ini=${m}-01&fim=${dataNoMes(m, 31)}`;
  const c1 = await adm('POST', '/contas', { descricao: 'Luz', categoria: 'Luz', valor: 10000, vencimento: h, pix_id: k.id, repetir: 'muda' });
  let d = (await ana('GET', '/contas/' + c1.id)).conta;
  const eu0 = await adm('GET', '/eu');
  certo('divide 100,00 por 3: todos iguais e a sobra em uma parte só', d.cotas.reduce((s, q) => s + q.valor, 0) === 10000 && d.cotas.map((q) => q.valor).sort().join() === '3333,3333,3334');
  const qa = d.cotas.find((q) => q.usuario_id === idAna), qb = d.cotas.find((q) => q.usuario_id === idBia);
  const pix = await ana('GET', `/contas/${c1.id}/pix`);
  certo('pix da própria parte', pix.valor === 3333 && pix.pix.includes((qa.valor / 100).toFixed(2)) && crc16(pix.pix.slice(0, -4)) === pix.pix.slice(-4));
  // assumir a parte de outra pessoa
  certo('Ana assume a parte da Bia', (await ana('POST', `/cotas/${qb.id}/assumir`)).s === 200);
  const pix2 = await ana('GET', `/contas/${c1.id}/pix`);
  // 100,00 por 3 = 33,33 cada, e sobra 1 centavo. Como o administrador ainda não pagou, a sobra fica com ele.
  certo('o Pix soma as duas partes, sem a sobra', pix2.valor === 6666 && pix2.partes.length === 2 && pix2.pix.includes('66.66'));
  certo('a sobra passou para quem ainda não pagou', (await adm('GET', '/contas/' + c1.id)).conta.cotas.find((q) => q.usuario_id === eu0.id).valor === 3334);
  certo('Bia fica sem nada a pagar', (await bia('GET', `/contas/${c1.id}/pix`)).s === 400 && (await bia('GET', '/painel')).abertas.length === 0);
  certo('Bia vê quem paga por ela', (await bia('GET', '/painel')).assumidas[0].pagador === 'Ana');
  certo('Bia foi avisada', (await bia('GET', '/avisos')).avisos.some((a) => a.titulo === 'Ana vai pagar a sua parte'));
  certo('painel da Ana junta as partes', (await ana('GET', '/painel')).abertas[0].valor === pix2.valor && (await ana('GET', '/painel')).abertas[0].de_quem === 'Bia');
  certo('Bia devolve para si', (await bia('POST', `/cotas/${qb.id}/assumir`, { desfazer: 1 })).s === 200 && (await ana('GET', `/contas/${c1.id}/pix`)).valor === 3333);
  certo('responsável fixo', (await adm('PUT', '/moradores/' + idBia, { nome: 'Bia', telefone: '22999990002', papel: 'morador', recebe_dia: 5, ativo: 1, paga_por: idAna })).s === 200 && (await ana('GET', `/contas/${c1.id}/pix`)).valor === 6666);
  const c0 = await adm('POST', '/contas', { descricao: 'Gás', categoria: 'Gás', valor: 9000, vencimento: h });
  certo('conta nova já nasce com o responsável', (await adm('GET', '/contas/' + c0.id)).conta.cotas.find((q) => q.usuario_id === idBia).pagador_id === idAna);
  certo('tira o responsável fixo', (await adm('PUT', '/moradores/' + idBia, { nome: 'Bia', telefone: '22999990002', papel: 'morador', recebe_dia: 5, ativo: 1 })).s === 200 && (await ana('GET', `/contas/${c1.id}/pix`)).valor === 3333);
  certo('exclui conta sem pagamento', (await adm('DELETE', '/contas/' + c0.id)).s === 200);
  // pagamento com comprovante
  certo('data futura é recusada', (await ana('POST', `/contas/${c1.id}/informar`, { data: somarDias(h, 1) })).s === 400);
  const jpg = '/9j/' + 'A'.repeat(400);
  const an = await ana('POST', '/anexos', { nome: 'pix.jpg', dados: jpg });
  certo('arquivo HTML é recusado', (await ana('POST', '/anexos', { nome: 'x.html', dados: btoa('<script>1</script>') })).s === 400);
  const naoLidasAntes = (await adm('GET', '/avisos')).chat; // já há uma mensagem de um pagamento do teste de convite
  certo('informa pagamento', (await ana('POST', `/contas/${c1.id}/informar`, { data: h, anexo_id: an.id, comentario: 'Paguei 🙂' })).status === 'informado');
  certo('não informa duas vezes', (await ana('POST', `/contas/${c1.id}/informar`, { data: h })).s === 400);
  certo('não informa pelo outro', (await ana('POST', `/contas/${c1.id}/informar`, { data: h, pagador_id: idBia })).s === 403);
  certo('morador não confirma', (await ana('POST', `/contas/${c1.id}/confirmar`, { pagador_id: idAna })).s === 403);
  certo('todos abrem o comprovante', (await adm('GET', '/anexos/' + an.id)).s === 200 && (await bia('GET', '/anexos/' + an.id)).s === 200);
  certo('todos foram avisados', (await adm('GET', '/avisos')).avisos.some((a) => a.titulo.startsWith('Ana pagou')) && (await bia('GET', '/avisos')).avisos.some((a) => a.titulo.startsWith('Ana pagou')));
  certo('todos veem quem pagou', (await bia('GET', `/contas?${per}`)).contas[0].cotas.find((q) => q.usuario_id === idAna).status === 'informado');
  certo('admin tem mais 1 mensagem não lida', (await adm('GET', '/avisos')).chat === naoLidasAntes + 1);
  const ch = await bia('GET', '/chat');
  const msgPg = ch.mensagens[ch.mensagens.length - 1];
  certo('o pagamento apareceu no chat', msgPg.cita.status === 'informado' && msgPg.cita.valor === 3333 && msgPg.texto === 'Paguei 🙂');
  certo('painel do admin pede conferência', (await adm('GET', '/painel')).conferir.length === 1);
  certo('confirma', (await adm('POST', `/contas/${c1.id}/confirmar`, { pagador_id: idAna })).s === 200);
  certo('o cartão do chat acompanha', (await bia('GET', '/chat')).mensagens.find((x) => x.id === msgPg.id).cita.status === 'pago');
  certo('valor travado após pagamento', (await adm('PUT', '/contas/' + c1.id, { descricao: 'Luz', categoria: 'Luz', valor: 12000, vencimento: h, pix_id: k.id })).s === 400);
  certo('não exclui conta paga', (await adm('DELETE', '/contas/' + c1.id)).s === 400);
  certo('não assume parte já paga', (await bia('POST', `/cotas/${qa.id}/assumir`)).s === 400);
  certo('morador não desfaz pagamento confirmado', (await ana('POST', `/contas/${c1.id}/devolver`)).s === 403);
  certo('devolve com motivo', (await adm('POST', `/contas/${c1.id}/devolver`, { pagador_id: idAna, motivo: 'Não caiu' })).s === 200);
  certo('morador vê o motivo', (await ana('GET', '/painel')).abertas[0].recusa === 'Não caiu');
  certo('admin registra que recebeu em mãos', (await adm('POST', `/contas/${c1.id}/informar`, { data: h, pagador_id: idAna })).status === 'pago');
  certo('e desfaz', (await adm('POST', `/contas/${c1.id}/devolver`, { pagador_id: idAna })).s === 200);
  certo('muda valor sem pagamento', (await adm('PUT', '/contas/' + c1.id, { descricao: 'Luz', categoria: 'Luz', valor: 12000, vencimento: h, pix_id: k.id })).s === 200);
  certo('divisão manual errada', (await adm('POST', '/contas', { descricao: 'Mercado', categoria: 'Mercado', valor: 5000, vencimento: h, valores: [{ id: idAna, valor: 2000 }] })).s === 400);
  certo('e não deixa conta pela metade', (await adm('GET', `/contas?${per}`)).contas.length === 1);
  certo('divisão manual certa', (await adm('POST', '/contas', { descricao: 'Mercado', categoria: 'Mercado', valor: 5000, vencimento: h, valores: [{ id: idAna, valor: 2000 }, { id: idBia, valor: 3000 }] })).s === 200);
  const semV = await adm('POST', '/contas', { descricao: 'Água', categoria: 'Água', valor: null, vencimento: h, repetir: 'muda' });
  certo('conta sem valor entra nas pendências', (await adm('GET', '/painel')).semValor.some((c) => c.id === semV.id));
  certo('período sem contas', (await adm('GET', '/contas?ini=2020-01-01&fim=2020-12-31')).contas.length === 0);
  certo('período invertido é recusado', (await adm('GET', `/contas?ini=${h}&fim=2020-01-01`)).s === 400);
  // chat
  certo('chat: mensagem vazia', (await ana('POST', '/chat', { texto: '   ' })).s === 400);
  const m1 = await ana('POST', '/chat', { texto: 'Oi, gente' });
  const novas = await bia('GET', '/chat?depois=' + msgPg.id);
  certo('chat: traz só as novas', novas.mensagens.length === 2 && novas.mensagens[1].texto === 'Oi, gente' && novas.mensagens[1].nome === 'Ana');
  certo('chat: zera o contador ao abrir', (await bia('GET', '/avisos')).chat === 0 && (await adm('GET', '/avisos')).chat === naoLidasAntes + 2);
  certo('chat: cita um pagamento', (await bia('POST', '/chat', { texto: 'Esse aqui', cita_conta_id: c1.id, cita_pagador_id: idAna })).s === 200);
  certo('chat: pagamento que não existe', (await ana('POST', '/chat', { texto: 'x', cita_conta_id: 999, cita_pagador_id: idAna })).s === 400);
  certo('chat: outro morador não apaga', (await bia('DELETE', '/chat/' + m1.id)).s === 403);
  certo('chat: quem escreveu apaga', (await ana('DELETE', '/chat/' + m1.id)).s === 200 && (await bia('GET', '/chat')).mensagens.find((x) => x.id === m1.id).texto === '');
  // notificação a cada mensagem, menos para quem está com o chat aberto
  const doChat = async (p) => (await p('GET', '/avisos')).avisos.filter((x) => x.link === 'chat' && !x.lido);
  await bia('GET', '/chat'); await ana('POST', '/chat', { texto: 'Primeira' }); await new Promise((r) => setTimeout(r, 400));
  certo('chat: quem está com o chat aberto não é notificado', (await doChat(bia)).length === 0);
  const a1 = await doChat(adm);
  certo('chat: quem está fora recebe o aviso da mensagem', a1.length === 1 && a1[0].texto === 'Primeira' && a1[0].titulo === 'Ana no chat da casa');
  await ana('POST', '/chat', { texto: 'Segunda' }); await new Promise((r) => setTimeout(r, 400));
  const a2 = await doChat(adm), todosAv = (await adm('GET', '/avisos')).avisos;
  certo('chat: cada mensagem nova gera aviso novo, sem acumular', a2.length === 1 && a2[0].texto === 'Segunda' && a2[0].id > a1[0].id && todosAv[0].id === a2[0].id);
  certo('chat: pagamentos para citar', (await ana('GET', '/chat/pagamentos')).pagamentos.length === 0);
  // gastos privados
  const g = await ana('POST', '/gastos', { ambito: 'pessoal', descricao: 'Consulta', categoria: 'Saúde', valor: 20000, data: h, pago: 1, ir: 1, repetir: 1 });
  certo('gasto criado', g.s === 200);
  certo('admin não mexe no gasto dos outros', (await adm('PUT', '/gastos/' + g.id, { descricao: 'x', categoria: 'Saúde', valor: 1, data: h })).s === 404);
  certo('admin não vê os gastos dos outros', (await adm('GET', `/gastos?ambito=pessoal&${per}`)).gastos.length === 0 && (await ana('GET', `/gastos?ambito=pessoal&${per}`)).gastos.length === 1);
  certo('empresa só para autônomo', (await ana('GET', `/gastos?ambito=empresa&${per}`)).s === 403 && (await adm('GET', `/gastos?ambito=empresa&${per}`)).s === 200);
  const an2 = await ana('POST', '/anexos', { nome: 'nota.jpg', dados: jpg });
  certo('admin não abre anexo pessoal', (await adm('GET', '/anexos/' + an2.id)).s === 404);
  certo('não usa anexo de outro', (await bia('POST', '/gastos', { ambito: 'pessoal', descricao: 'x', categoria: 'Saúde', valor: 1, data: h, anexo_id: an2.id })).s === 400);
  certo('relatório', (await ana('GET', `/relatorio?tipo=pessoal&${per}`)).itens[0].ir === 1);
  certo('relatório da casa', (await bia('GET', `/relatorio?tipo=casa&${per}`)).itens.length === 2);
  certo('relatório inválido', (await ana('GET', '/relatorio?tipo=casa&ini=2026-13-01&fim=2026-12-31')).s === 400);
  // rotina
  const cron = (hora) => fetch(U + '/cdn-cgi/handler/scheduled?cron=x&time=' + Date.parse(h + `T${hora}:00:00Z`));
  await adm('PUT', '/casa/lembretes', { salario: false, dia: false, atraso: 0, vezes: 1 });
  await cron(11); await new Promise((r) => setTimeout(r, 1200));
  certo('com os lembretes desligados ninguém é lembrado', (await bia('GET', '/avisos')).avisos.filter((a) => a.titulo.match(/Falta pagar|Dia de pagamento/)).length === 0);
  await adm('PUT', '/casa/lembretes', { salario: true, antes_3: true, antes_1: true, dia: true, atraso: 1, vezes: 1 });
  await cron(21); await new Promise((r) => setTimeout(r, 1200));
  certo('com um lembrete por dia, à noite não insiste', (await bia('GET', '/avisos')).avisos.filter((a) => a.titulo.match(/Falta pagar|Dia de pagamento/)).length === 0);
  await adm('PUT', '/casa/lembretes', { salario: true, antes_3: true, antes_1: true, dia: true, atraso: 1, vezes: 2 });
  certo('rotina roda', (await cron(11)).ok);
  await cron(11); await new Promise((r) => setTimeout(r, 1200));
  const av = (await bia('GET', '/avisos')).avisos.filter((a) => a.alarme && a.titulo.match(/Falta pagar|Dia de pagamento/));
  certo('lembrete sai uma vez só: ' + av.length, av.length === 1);
  await cron(21); await new Promise((r) => setTimeout(r, 1200));
  certo('à noite insiste no que vence hoje', (await bia('GET', '/avisos')).avisos.filter((a) => a.titulo.match(/Falta pagar|Dia de pagamento/)).length === 2);
  certo('cobrar', (await adm('POST', `/moradores/${idBia}/cobrar`)).novo === true && (await adm('POST', `/moradores/${idBia}/cobrar`)).novo === false);
  // administrador e bloqueio
  const eu = await adm('GET', '/eu');
  certo('último admin não pode sair', (await adm('PUT', '/moradores/' + eu.id, { nome: 'Admin', email: 'adm@x.com', papel: 'morador', recebe_dia: 5, ativo: 1 })).s === 400);
  certo('esqueci', (await fora('POST', '/esqueci', { login: '22999990001' })).s === 200);
  await new Promise((r) => setTimeout(r, 500));
  certo('admin avisado da senha', (await adm('GET', '/avisos')).avisos.some((a) => a.titulo.includes('esqueceu a senha')));
  for (let i = 0; i < 5; i++) await fora('POST', '/entrar', { login: '22999990002', senha: 'errada' });
  certo('bloqueia após 5 erros', (await fora('POST', '/entrar', { login: '22999990002', senha: 'minhasenha1' })).s === 429);
  certo('entra por WhatsApp', (await fora('POST', '/entrar', { login: '(22) 99999-0001', senha: 'minhasenha1' })).s === 200);
  // quem sai da casa deixa de pagar pelos outros
  const qaNova = (await ana('GET', '/contas/' + c1.id)).conta.cotas.find((q) => q.usuario_id === idAna); // a conta foi redividida, a parte tem outro número
  certo('Bia assume a parte da Ana', (await bia('POST', `/cotas/${qaNova.id}/assumir`)).s === 200 && (await ana('GET', `/contas/${c1.id}/pix`)).s === 400);
  certo('desativa morador', (await adm('PUT', '/moradores/' + idBia, { nome: 'Bia', telefone: '22999990002', papel: 'morador', recebe_dia: 5, ativo: 0 })).s === 200);
  certo('e ele perde o acesso', (await bia('GET', '/painel')).s === 401);
  certo('e a parte volta para a Ana', (await ana('GET', '/contas/' + c1.id)).conta.cotas.find((q) => q.usuario_id === idAna).pagador_id === idAna);
  certo('chave de notificação', (await ana('GET', '/push')).chave.length === 87);
  certo('endereço de push falso', (await ana('POST', '/push', { endereco: 'https://malicioso.com/x' })).s === 400);
  certo('site abre', (await fetch(U + '/')).status === 200);
  certo('site manda os cabeçalhos de segurança', await fetch(U + '/').then((x) => /frame-ancestors 'none'/.test(x.headers.get('content-security-policy') || '') && !!x.headers.get('strict-transport-security')));
  // tamanho da casa: divide pelo número de pessoas, mesmo com gente ainda sem cadastro
  const nAt = (await adm('GET', '/eu')).casa.cadastrados, T = nAt + 3;
  certo('morador não muda o tamanho da casa', (await ana('PUT', '/casa', { nome: 'Casa', moradores: T })).s === 403);
  certo('tamanho inválido', (await adm('PUT', '/casa', { nome: 'Casa', moradores: 31 })).s === 400 && (await adm('PUT', '/casa', { nome: 'Casa', moradores: 2.5 })).s === 400);
  const vencida = await adm('POST', '/contas', { descricao: 'Vencida', categoria: 'Outros', valor: 10000, vencimento: somarDias(h, -3) });
  certo('admin define o tamanho e as contas sem pagamento são refeitas', (await adm('PUT', '/casa', { nome: 'Casa', moradores: T })).refeitas >= 1 && (await adm('GET', '/eu')).casa.moradores === T);
  const cv = (await adm('GET', '/contas/' + vencida.id)).conta, baseV = Math.floor(cv.valor / T);
  certo('conta vencida passa a ser dividida pelo tamanho da casa', cv.cotas.length === nAt && cv.cotas.every((q) => q.valor === baseV) && cv.vagas === 3 && cv.sem_dono === cv.valor - nAt * baseV);
  const nova6 = await adm('POST', '/contas', { descricao: 'Por todos', categoria: 'Outros', valor: 10000, vencimento: h, pix_id: k.id });
  const c6 = (await adm('GET', '/contas/' + nova6.id)).conta, base6 = Math.floor(c6.valor / T);
  certo('conta nova: cada um paga o total dividido pelo tamanho da casa', c6.cotas.length === nAt && c6.cotas.every((q) => q.valor === base6) && c6.vagas === 3);
  certo('o Pix sai com a parte, não com o total', (await ana('GET', `/contas/${nova6.id}/pix`)).valor === base6);
  certo('na lista a conta mostra as vagas', (await ana('GET', `/contas?${per}`)).contas.find((c) => c.id === nova6.id).vagas === 3);
  await ana('POST', `/contas/${nova6.id}/informar`, { data: h });
  const convT = (await adm('POST', '/convites')).link.split('convite-')[1], tito = pessoa();
  await tito('POST', '/convite/usar', { token: convT, nome: 'Tito', email: 'tito@x.com', senha: 'senhadotito1' });
  const idTito = (await tito('GET', '/eu')).id, c6b = (await adm('GET', '/contas/' + nova6.id)).conta;
  certo('quem entra depois recebe a sua parte, sem mexer na dos outros', c6b.cotas.length === nAt + 1 && c6b.cotas.every((q) => q.valor === base6) && c6b.vagas === 2 && c6b.cotas.some((q) => q.usuario_id === idTito));
  certo('e também na conta vencida', (await adm('GET', '/contas/' + vencida.id)).conta.cotas.some((q) => q.usuario_id === idTito));
  certo('quem já pagou continua pago', c6b.cotas.find((q) => q.usuario_id === idAna).status !== 'pendente');
  // casa completa: o último a entrar fica com os centavos que sobram
  await adm('PUT', '/casa', { nome: 'Casa', moradores: nAt + 1 });
  const cheia = await adm('POST', '/contas', { descricao: 'Cheia', categoria: 'Outros', valor: 10000, vencimento: h });
  const cc = (await adm('GET', '/contas/' + cheia.id)).conta;
  certo('casa completa fecha o total', cc.vagas === 0 && cc.cotas.reduce((s, q) => s + q.valor, 0) === cc.valor);
  // quem entra na casa passa a dividir TODAS as contas de todos: antigas, vencidas e com alguém já pago
  await adm('PUT', '/casa', { nome: 'Casa', moradores: 0 });
  const nG = (await adm('GET', '/eu')).casa.cadastrados, cotasDe = async (id) => (await adm('GET', '/contas/' + id)).conta.cotas;
  const velha = await adm('POST', '/contas', { descricao: 'Luz vencida', categoria: 'Luz', valor: 48881, vencimento: somarDias(h, -9), pix_id: k.id });
  const comPago = await adm('POST', '/contas', { descricao: 'Com pagamento', categoria: 'Outros', valor: 60000, vencimento: somarDias(h, -2), pix_id: k.id });
  const totV = (await adm('GET', '/contas/' + velha.id)).conta.valor, totP = (await adm('GET', '/contas/' + comPago.id)).conta.valor;
  await ana('POST', `/contas/${comPago.id}/informar`, { data: h });
  const pagoAna = (await cotasDe(comPago.id)).find((q) => q.usuario_id === idAna).valor;
  const manuais = (await adm('GET', `/contas?${per}`)).contas.find((c) => c.descricao === 'Mercado'), manAntes = JSON.stringify(manuais.cotas.map((q) => [q.usuario_id, q.valor]));
  const nic = pessoa();
  await nic('POST', '/pedir-acesso', { nome: 'Nicole', email: 'nicole@x.com', senha: 'senhadanicole1', codigo: (await adm('GET', '/eu')).casa.codigo });
  const idNic = (await adm('GET', '/moradores')).moradores.find((u) => u.nome === 'Nicole').id;
  certo('antes de aprovar, a conta vencida não inclui a pessoa', (await cotasDe(velha.id)).length === nG);
  await adm('POST', `/moradores/${idNic}/aprovar`);
  const cvN = await cotasDe(velha.id);
  certo('aprovada: entra na conta vencida, dividida de novo entre todos', cvN.length === nG + 1 && cvN.some((q) => q.usuario_id === idNic) && cvN.reduce((t, q) => t + q.valor, 0) === totV && cvN.every((q) => Math.abs(q.valor - Math.floor(totV / (nG + 1))) <= nG));
  const cpN = await cotasDe(comPago.id), abertasN = cpN.filter((q) => q.status === 'pendente');
  certo('conta com alguém já pago: quem pagou não muda', cpN.find((q) => q.usuario_id === idAna).valor === pagoAna && cpN.find((q) => q.usuario_id === idAna).status !== 'pendente');
  certo('e o que falta é dividido entre os outros, com a pessoa nova', abertasN.length === nG && abertasN.some((q) => q.usuario_id === idNic) && cpN.reduce((t, q) => t + q.valor, 0) === totP && abertasN.every((q) => Math.abs(q.valor - Math.floor((totP - pagoAna) / nG)) <= nG));
  certo('o Pix da pessoa nova sai com a parte dela', (await nic('POST', '/entrar', { login: 'nicole@x.com', senha: 'senhadanicole1' })).s === 200 && Math.abs((await nic('GET', `/contas/${velha.id}/pix`)).valor - Math.floor(totV / (nG + 1))) <= nG);
  certo('conta com valores escolhidos à mão não muda', JSON.stringify((await adm('GET', '/contas/' + manuais.id)).conta.cotas.map((q) => [q.usuario_id, q.valor])) === manAntes);
  certo('salvar os dados da casa de novo não muda nada', (await adm('PUT', '/casa', { nome: 'Casa', moradores: 0 })).refeitas === 0);
  await adm('PUT', `/moradores/${idNic}`, { nome: 'Nicole', email: 'nicole@x.com', papel: 'morador', recebe_tipo: 'util', recebe_dia: 5, ativo: 0 });
  certo('quem sai da casa deixa de dividir', (await cotasDe(velha.id)).length === nG && (await cotasDe(velha.id)).reduce((t, q) => t + q.valor, 0) === totV);
  // editar: incluir quem entrou depois
  const nova = { descricao: 'Só dois', categoria: 'Outros', vencimento: somarDias(h, -4), pix_id: k.id };
  const idTi = idTito, idAd = eu0.id, vv = (l) => l.map((q) => q.valor).sort((a, b) => a - b).join();
  const dois = await adm('POST', '/contas', { ...nova, valor: 9000, pessoas: [idAna, idAd] });
  certo('a conta mostra quem ficou de fora', (await adm('GET', '/contas/' + dois.id)).conta.fora.includes('Tito'));
  certo('editar inclui a pessoa em conta vencida', (await adm('PUT', '/contas/' + dois.id, { ...nova, valor: 9000, pessoas: [idAna, idAd, idTi] })).s === 200 && vv(await cotasDe(dois.id)) === '3000,3000,3000');
  await ana('POST', `/contas/${dois.id}/informar`, { data: h });
  certo('não tira da divisão quem já pagou', (await adm('PUT', '/contas/' + dois.id, { ...nova, valor: 9000, pessoas: [idAd, idTi] })).s === 400);
  certo('não muda o valor total com alguém pago', (await adm('PUT', '/contas/' + dois.id, { ...nova, valor: 9500, pessoas: [idAna, idAd, idTi] })).s === 400);
  certo('tira quem não pagou e refaz o resto', (await adm('PUT', '/contas/' + dois.id, { ...nova, valor: 9000, pessoas: [idAna, idAd] })).s === 200 && vv(await cotasDe(dois.id)) === '3000,6000');
  certo('inclui de novo, com alguém já pago', (await adm('PUT', '/contas/' + dois.id, { ...nova, valor: 9000, pessoas: [idAna, idAd, idTi] })).s === 200 && vv(await cotasDe(dois.id)) === '3000,3000,3000');
  certo('valores à mão não mudam a parte paga', (await adm('PUT', '/contas/' + dois.id, { ...nova, valor: 9000, valores: [{ id: idAna, valor: 2000 }, { id: idAd, valor: 7000 }] })).s === 400);
  certo('valores à mão para o resto', (await adm('PUT', '/contas/' + dois.id, { ...nova, valor: 9000, valores: [{ id: idAna, valor: 3000 }, { id: idAd, valor: 1000 }, { id: idTi, valor: 5000 }] })).s === 200 && vv(await cotasDe(dois.id)) === '1000,3000,5000');
  certo('de valores à mão para partes iguais, com as mesmas pessoas', (await adm('PUT', '/contas/' + dois.id, { ...nova, valor: 9000, pessoas: [idAna, idAd, idTi] })).s === 200 && vv(await cotasDe(dois.id)) === '3000,3000,3000');
  certo('de escolhidos para todos da casa', (await adm('PUT', '/contas/' + dois.id, { ...nova, valor: 9000, pessoas: 'todos' })).s === 200 && (await adm('GET', '/contas/' + dois.id)).conta.pessoas === 'todos' && (await cotasDe(dois.id)).length === nG && (await cotasDe(dois.id)).reduce((t, q) => t + q.valor, 0) === 9000);
  // conta mensal que começa no mês que vem não cria cobrança neste mês; e excluir a única para a repetição
  const mQ = somarMeses(m, 1), mensal = await adm('POST', '/contas', { descricao: 'Mensal futura', categoria: 'Luz', valor: 6000, vencimento: mQ + '-13', repetir: 'muda' });
  await cron(11); await new Promise((r) => setTimeout(r, 1200));
  certo('conta mensal não aparece antes do primeiro mês', !(await adm('GET', `/contas?${per}`)).contas.some((c) => c.descricao === 'Mensal futura'));
  await adm('DELETE', '/contas/' + mensal.id);
  certo('excluir a única conta para a repetição', !(await adm('GET', '/fixas')).fixas.some((f) => f.descricao === 'Mensal futura'));
  // o caso real: a pessoa já estava na casa e a conta vencida ficou dividida sem ela. Tem que acertar só de abrir.
  const errar = `UPDATE cotas SET valor = 0 WHERE conta_id = ${velha.id}; DELETE FROM cotas WHERE conta_id = ${velha.id} AND usuario_id = ${idTi}; UPDATE cotas SET valor = ${totV} / ${nG - 1} WHERE conta_id = ${velha.id}; UPDATE cotas SET valor = valor + ${totV % (nG - 1)} WHERE conta_id = ${velha.id} AND usuario_id = ${idAna};
    INSERT INTO contas_fixas (id, casa_id, descricao, categoria, dia) SELECT 900, casa_id, 'Fantasma', 'Luz', 13 FROM usuarios WHERE id = ${idAna}; INSERT INTO contas_fixas (id, casa_id, descricao, categoria, dia) SELECT 901, casa_id, 'Órfã', 'Luz', 13 FROM usuarios WHERE id = ${idAna};
    INSERT INTO contas (id, casa_id, fixa_id, descricao, categoria, valor, vencimento, mes, pessoas, criado_em) SELECT 900, casa_id, 900, 'Fantasma', 'Luz', 6000, '${mQ}-13', '${mQ}', 'todos', 'x' FROM usuarios WHERE id = ${idAna};
    INSERT INTO contas (id, casa_id, fixa_id, descricao, categoria, valor, vencimento, mes, pessoas, criado_em) SELECT 901, casa_id, 900, 'Fantasma', 'Luz', NULL, '${m}-13', '${m}', 'todos', 'x' FROM usuarios WHERE id = ${idAna};`;
  await desligar(srv);
  const d1 = (sql) => execSync(`npx wrangler d1 execute casa-em-dia --local --persist-to ${pasta} --command "${sql.replace(/\s+/g, ' ')}"`, { stdio: 'ignore', env: { ...process.env, CI: '1' } });
  d1(errar);
  execSync(`npx wrangler d1 execute casa-em-dia --local --persist-to ${pasta} --file migrations/0008_acertos_das_contas_mensais.sql`, { stdio: 'ignore', env: { ...process.env, CI: '1' } });
  srv = await ligar(true);
  const naLista = (await ana('GET', '/painel')).devendo;
  const certaV = await cotasDe(velha.id);
  certo('abrir o início acerta a conta vencida sem mais nada', naLista.length > 0 && certaV.length === nG && certaV.some((q) => q.usuario_id === idTi) && certaV.reduce((t, q) => t + q.valor, 0) === totV && Math.max(...certaV.map((q) => q.valor)) - Math.min(...certaV.map((q) => q.valor)) < nG);
  const doMes = (await adm('GET', `/contas?ini=${m}-01&fim=${mQ}-28`)).contas.filter((c) => c.descricao === 'Fantasma');
  certo('a migração tira só a cobrança fantasma', doMes.length === 1 && doMes[0].id === 900 && doMes[0].cotas.length === nG);
  certo('e para a repetição sem conta', !(await adm('GET', '/fixas')).fixas.some((f) => f.id === 901) && (await adm('GET', '/fixas')).fixas.some((f) => f.id === 900));
  // registro do aparelho para as notificações
  const end = 'https://fcm.googleapis.com/fcm/send/teste1', chAp = { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) };
  certo('registra o aparelho', (await ana('POST', '/push', { endereco: end, ...chAp })).vencido === false && (await ana('POST', '/push', { endereco: end, ...chAp })).vencido === false);
  certo('endereço estranho é recusado', (await ana('POST', '/push', { endereco: 'https://exemplo.com/x', ...chAp })).s === 400 && (await ana('POST', '/push', { endereco: 'https://mail.google.com/x', ...chAp })).s === 400);
  certo('remove o aparelho', (await ana('POST', '/push/remover', { endereco: end })).s === 200);
  // 2ª parte: com os limites ligados, a 11ª tentativa de entrar no mesmo minuto é barrada
  await desligar(srv); srv = await ligar(false);
  let barrou = 0, passou = 0;
  for (let i = 0; i < 14; i++) { const x = await fora('POST', '/entrar', { login: 'ninguem@x.com', senha: 'errada12345' }); if (x.s === 429) barrou++; else if (x.s === 401) passou++; }
  certo(`limite de tentativas por IP (passaram ${passou}, barradas ${barrou})`, passou <= 10 && barrou >= 4);
  certo('o resto do app continua respondendo', (await ana('GET', '/eu')).s === 200);
} catch (e) { ruins++; console.log('ERRO', e); }
if (ruins) console.log(log.slice(-1500));
await desligar(srv);
rmSync(pasta, { recursive: true, force: true });
console.log(`${ok} testes certos, ${ruins} com falha`);
process.exit(ruins ? 1 : 0);
