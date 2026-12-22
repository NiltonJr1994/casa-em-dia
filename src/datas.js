// Datas no horário de Brasília, feriados e dias úteis.

export function hoje() {
  // en-CA escreve a data como AAAA-MM-DD
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

const emUTC = (d) => new Date(d + 'T12:00:00Z');
const emTexto = (d) => d.toISOString().slice(0, 10);

export function somarDias(d, n) {
  const x = emUTC(d);
  x.setUTCDate(x.getUTCDate() + n);
  return emTexto(x);
}

export const diasEntre = (a, b) => Math.round((emUTC(b) - emUTC(a)) / 86400000);

export function somarMeses(m, n) {
  const [a, b] = m.split('-').map(Number);
  return emTexto(new Date(Date.UTC(a, b - 1 + n, 1, 12))).slice(0, 7);
}

// Dia 31 em um mês de 30 dias vira dia 30.
export function dataNoMes(m, dia) {
  const [a, b] = m.split('-').map(Number);
  const ultimo = new Date(Date.UTC(a, b, 0)).getUTCDate();
  return m + '-' + String(Math.min(dia, ultimo)).padStart(2, '0');
}

export const br = (d) => d.slice(8, 10) + '/' + d.slice(5, 7);

function pascoa(ano) {
  const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100, d = b >> 2, e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = c >> 2, k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return `${ano}-${String(Math.floor(n / 31)).padStart(2, '0')}-${String((n % 31) + 1).padStart(2, '0')}`;
}

// Feriados nacionais e dias sem expediente bancário (Carnaval e Corpus Christi).
// Feriados do estado e da cidade não entram.
export function feriados(ano) {
  const p = pascoa(ano);
  return new Set([
    ...['01-01', '04-21', '05-01', '09-07', '10-12', '11-02', '11-15', '11-20', '12-25'].map((x) => ano + '-' + x),
    somarDias(p, -48), somarDias(p, -47), somarDias(p, -2), somarDias(p, 60),
  ]);
}

export function diaUtil(m, n, sabadoUtil) {
  const f = feriados(Number(m.slice(0, 4)));
  let d = m + '-01', achados = 0;
  for (;;) {
    const semana = emUTC(d).getUTCDay();
    if (semana !== 0 && (semana !== 6 || sabadoUtil) && !f.has(d)) achados++;
    if (achados >= n) return d;
    d = somarDias(d, 1);
  }
}

// Dia em que o morador recebe o salário naquele mês.
export function diaDeReceber(u, m, sabadoUtil) {
  return u.recebe_tipo === 'util' ? diaUtil(m, Math.min(u.recebe_dia, 15), sabadoUtil) : dataNoMes(m, u.recebe_dia);
}
