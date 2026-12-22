// Gera o "Pix copia e cola" (QR Code estático) seguindo o padrão BR Code do Banco Central.
// Não usa API nem tem tarifa: o dinheiro vai direto do banco de quem paga para a chave cadastrada.
import { Erro } from './util.js';

const campo = (id, v) => id + String(v.length).padStart(2, '0') + v;
const semAcento = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9 .\-]/g, ' ').replace(/\s+/g, ' ').trim();

export function crc16(t) {
  let c = 0xffff;
  for (let i = 0; i < t.length; i++) {
    c ^= t.charCodeAt(i) << 8;
    for (let b = 0; b < 8; b++) c = c & 0x8000 ? ((c << 1) ^ 0x1021) & 0xffff : (c << 1) & 0xffff;
  }
  return c.toString(16).toUpperCase().padStart(4, '0');
}

export function gerarPix({ chave, titular, cidade, valor, descricao, codigo }) {
  let conta = campo('00', 'br.gov.bcb.pix') + campo('01', chave);
  const sobra = 99 - conta.length - 4;
  const desc = semAcento(descricao || '').slice(0, Math.max(0, Math.min(sobra, 40))).trim();
  if (desc) conta += campo('02', desc);
  const p = campo('00', '01') + campo('26', conta) + campo('52', '0000') + campo('53', '986')
    + campo('54', (valor / 100).toFixed(2)) + campo('58', 'BR')
    + campo('59', semAcento(titular).slice(0, 25).trim()) + campo('60', semAcento(cidade).slice(0, 15).trim())
    + campo('62', campo('05', codigo.replace(/[^A-Za-z0-9]/g, '').slice(0, 25) || '***')) + '6304';
  return p + crc16(p);
}

function digitos(t, pesos) {
  const s = pesos.reduce((x, p, i) => x + p * (t.charCodeAt(i) - 48), 0) % 11;
  return s < 2 ? 0 : 11 - s;
}
function cpfValido(c) {
  if (!/^\d{11}$/.test(c) || /^(\d)\1+$/.test(c)) return false;
  return digitos(c, [10, 9, 8, 7, 6, 5, 4, 3, 2]) === +c[9] && digitos(c, [11, 10, 9, 8, 7, 6, 5, 4, 3, 2]) === +c[10];
}
function cnpjValido(c) { // aceita também o CNPJ com letras
  if (!/^[0-9A-Z]{12}\d{2}$/.test(c) || /^(\d)\1+$/.test(c)) return false;
  return digitos(c, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) === +c[12] && digitos(c, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) === +c[13];
}

export function normalizarChave(tipo, valor) {
  const v = String(valor || '').trim();
  const erro = () => { throw new Erro('Essa chave Pix não parece correta. Confira e digite de novo.'); };
  if (tipo === 'cpf') { const c = v.replace(/\D/g, ''); return cpfValido(c) ? c : erro(); }
  if (tipo === 'cnpj') { const c = v.toUpperCase().replace(/[^0-9A-Z]/g, ''); return cnpjValido(c) ? c : erro(); }
  if (tipo === 'telefone') { const t = normalizarTelefone(v); return t ? '+' + t : erro(); }
  if (tipo === 'email') { const e = v.toLowerCase(); return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && e.length <= 77 ? e : erro(); }
  if (tipo === 'aleatoria') { const a = v.toLowerCase(); return /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(a) ? a : erro(); }
  return erro();
}

// Devolve 55 + DDD + número, ou '' se não parecer um telefone brasileiro.
export function normalizarTelefone(v) {
  let t = String(v || '').replace(/\D/g, '').replace(/^0+/, '');
  if (t.length === 10 || t.length === 11) t = '55' + t;
  return /^55[1-9]\d9?\d{8}$/.test(t) ? t : '';
}
