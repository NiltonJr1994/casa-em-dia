// Funções pequenas usadas em todo o servidor.

export class Erro extends Error {
  constructor(mensagem, status = 400) { super(mensagem); this.status = status; }
}

export function json(dados, status = 200, extra = {}) {
  return new Response(JSON.stringify(dados), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...extra },
  });
}

export const agora = () => new Date().toISOString();

export const reais = (c) => 'R$ ' + (c / 100).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.');

export function texto(v, nome, max = 120, obrigatorio = true) {
  const t = String(v == null ? '' : v).trim().slice(0, max);
  if (!t && obrigatorio) throw new Erro('Preencha o campo: ' + nome + '.');
  return t;
}

export function centavos(v, nome = 'valor') {
  if (!Number.isInteger(v) || v <= 0 || v > 100000000) throw new Erro('Confira o campo: ' + nome + '.');
  return v;
}

export function data(v, nome = 'data') {
  const d = new Date(v + 'T12:00:00Z');
  if (!/^\d{4}-\d\d-\d\d$/.test(v || '') || isNaN(d) || d.toISOString().slice(0, 10) !== v) throw new Erro('Confira o campo: ' + nome + '.');
  return v;
}

// Período pedido pela tela: ?ini=AAAA-MM-DD&fim=AAAA-MM-DD
export function periodo(url) {
  const ini = data(url.searchParams.get('ini'), 'início do período'), fim = data(url.searchParams.get('fim'), 'fim do período');
  if (ini > fim) throw new Erro('A data inicial precisa vir antes da final.');
  if (Number(fim.slice(0, 4)) - Number(ini.slice(0, 4)) > 5) throw new Erro('Escolha um período de até 5 anos.');
  return [ini, fim];
}
export const primeiro = (nome) => String(nome || '').split(' ')[0];

export function mes(v) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(v || '')) throw new Erro('Mês inválido.');
  return v;
}

export function dia(v) {
  if (!Number.isInteger(v) || v < 1 || v > 31) throw new Erro('O dia precisa ser entre 1 e 31.');
  return v;
}

export const CATEGORIAS = {
  casa: ['Luz', 'Água', 'Internet', 'Gás', 'Aluguel', 'Mercado', 'Limpeza', 'Manutenção', 'IPTU e taxas', 'Outros'],
  pessoal: ['Alimentação', 'Transporte', 'Saúde', 'Educação', 'Celular', 'Cartão de crédito', 'Lazer', 'Roupas', 'Moradia', 'Outros'],
  empresa: ['Peças e materiais', 'Equipamentos', 'Software e hospedagem', 'Internet e telefone', 'Transporte', 'Impostos e DAS', 'Contador', 'Divulgação', 'Serviços de terceiros', 'Outros'],
};

export function categoria(v, grupo) {
  if (!CATEGORIAS[grupo].includes(v)) throw new Erro('Escolha uma categoria.');
  return v;
}
