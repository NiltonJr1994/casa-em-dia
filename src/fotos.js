// Foto de perfil: um JPEG pequeno, já cortado e reduzido pelo navegador.
import { Erro } from './util.js';

export function lerFoto(v) {
  if (v === undefined || v === null || v === '') return null;
  const s = String(v);
  if (s.length > 80000 || !s.startsWith('/9j/') || !/^[A-Za-z0-9+/]+=*$/.test(s)) throw new Erro('Não foi possível usar essa foto. Tente outra.');
  return s;
}
export const guardarFoto = (env, casaId, usuarioId, dados) => env.DB.prepare('INSERT INTO fotos (usuario_id, casa_id, dados, v) VALUES (?1, ?2, ?3, 1) ON CONFLICT(usuario_id) DO UPDATE SET dados = ?3, v = v + 1').bind(usuarioId, casaId, dados).run();
// { número da pessoa: versão da foto } de todos da casa
export async function fotosDaCasa(env, casaId) {
  const m = {};
  for (const f of (await env.DB.prepare('SELECT usuario_id, v FROM fotos WHERE casa_id = ?').bind(casaId).all()).results) m[f.usuario_id] = f.v;
  return m;
}

// Regras de lembrete da casa, já conferidas.
export const DIAS_ANTES = [7, 5, 3, 2, 1], ATRASO = [0, 1, 2, 3, 7];
export const lembretesDe = (c) => ({
  salario: c.lembra_salario === undefined ? 1 : c.lembra_salario ? 1 : 0,
  antes: String(c.lembra_antes === undefined ? '3,1' : c.lembra_antes).split(',').map(Number).filter((n) => DIAS_ANTES.includes(n)),
  dia: c.lembra_dia === undefined ? 1 : c.lembra_dia ? 1 : 0,
  atraso: ATRASO.includes(c.lembra_atraso) ? c.lembra_atraso : 1,
  vezes: c.lembra_vezes === 1 ? 1 : 2,
});
