// Envio de uma notificação para um aparelho (padrão Web Push: RFC 8030, 8188, 8291 e 8292).
// O texto vai cifrado com a chave do aparelho: o Google e a Apple entregam, mas não conseguem ler.
const cod = new TextEncoder();
export const b64 = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const deB64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const juntar = (...l) => { const r = new Uint8Array(l.reduce((s, x) => s + x.length, 0)); let i = 0; for (const x of l) { r.set(x, i); i += x.length; } return r; };
const hkdf = async (sal, segredo, info, n) => new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: sal, info }, await crypto.subtle.importKey('raw', segredo, 'HKDF', false, ['deriveBits']), n * 8));

export async function cifrar(texto, p256dh, auth) {
  const dele = deB64(p256dh), ec = { name: 'ECDH', namedCurve: 'P-256' };
  const par = await crypto.subtle.generateKey(ec, true, ['deriveBits']), meu = new Uint8Array(await crypto.subtle.exportKey('raw', par.publicKey));
  const comum = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: await crypto.subtle.importKey('raw', dele, ec, false, []) }, par.privateKey, 256));
  const base = await hkdf(deB64(auth), comum, juntar(cod.encode('WebPush: info\0'), dele, meu), 32), sal = crypto.getRandomValues(new Uint8Array(16));
  const chave = await crypto.subtle.importKey('raw', await hkdf(sal, base, cod.encode('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['encrypt']);
  const iv = await hkdf(sal, base, cod.encode('Content-Encoding: nonce\0'), 12);
  const dados = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, chave, juntar(cod.encode(texto), new Uint8Array([2]))));
  return juntar(sal, new Uint8Array([0, 0, 16, 0, meu.length]), meu, dados);
}

// Assinatura que prova ao Google/Apple que o envio é deste servidor.
export async function assinar(endereco, vapid, contato) {
  const k = await crypto.subtle.importKey('jwk', vapid.privada, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const p = [{ typ: 'JWT', alg: 'ES256' }, { aud: new URL(endereco).origin, exp: Math.floor(Date.now() / 1000) + 43200, sub: contato }].map((x) => b64(cod.encode(JSON.stringify(x)))).join('.');
  return `vapid t=${p}.${b64(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, k, cod.encode(p)))}, k=${vapid.publica}`;
}

// Devolve a resposta do serviço: 201 = aceito, 404/410 = aparelho não existe mais, 0 = sem resposta.
export async function enviarPara(aparelho, vapid, contato, aviso) {
  const headers = { Authorization: await assinar(aparelho.endereco, vapid, contato), TTL: '86400', Urgency: 'high' };
  let body;
  if (aparelho.p256dh && aparelho.auth) {
    // Se não der para cifrar, vai vazio: o aparelho busca o texto no app.
    try { body = await cifrar(JSON.stringify(aviso), aparelho.p256dh, aparelho.auth); headers['Content-Encoding'] = 'aes128gcm'; headers['Content-Type'] = 'application/octet-stream'; } catch (e) { console.error('cifrar push', e); body = undefined; }
  }
  let status = 0;
  for (let vez = 0; vez < 2; vez++) { // uma nova tentativa se o serviço estiver fora do ar
    try { const r = await fetch(aparelho.endereco, { method: 'POST', headers, body, signal: AbortSignal.timeout(8000) }); status = r.status; if (!r.ok) console.error('push recusado', status, (await r.text()).slice(0, 200)); } catch (e) { status = 0; console.error('push', e); }
    if (status && status < 500) break;
  }
  return status;
}
