// Emojis do chat: lista para escolher e o tamanho com que aparecem nas mensagens.
// Hoje usa os emojis do próprio aparelho. Para trocar por um pacote de imagens, basta mudar
// a função "desenho" lá embaixo para devolver <img class="emj" src="emojis/CODIGO.png">.
import { cru, limpa } from './base.js';

export const GRUPOS = [
  ['Mais usados', '👍 🙏 😀 😂 😅 😉 😊 😍 🥰 😘 🤔 😬 😴 😢 😭 😡 👏 🙌 💪 🤝 ✅ ❌ ❤️ 🎉'],
  ['Casa e contas', '🏠 💡 💧 🚿 🔥 📶 🧾 💸 💰 🪙 💳 🏦 📅 ⏰ 🔔 📎 📷 🧹 🧺 🛒 🔧 🔑 🚪 🛋️'],
  ['Carinhas', '😁 😃 😄 😆 🤣 🙂 🙃 😇 😋 😎 🤩 🥳 😏 😌 😐 😑 😶 🙄 😮 😯 😲 😳 🥺 😥 😓 😩 😫 😤 😠 🤯 😱 🤗 🤭 🤫 🤐 😷 🤒 🥱 😪'],
  ['Gestos', '👌 ✌️ 🤞 🤙 👋 🖐️ ✋ 👊 ✊ 👇 👆 👉 👈 🫶 🫡 🤷 🤦 🙋 🙆 🙅'],
  ['Comida e dia a dia', '☕ 🍞 🍚 🍝 🍕 🍔 🍗 🥗 🍰 🍫 🍺 🥤 🚗 🏍️ 🚌 ⛽ 📱 💻 🎁 🌧️ ☀️ 🌙 ⭐ 🐶 🐱'],
].map((g) => [g[0], g[1].split(' ')]);

// Um emoji pode ter várias partes (cor de pele, "junções"). Navegadores muito antigos não entendem
// esta expressão; neles o texto aparece normal, sem aumentar o emoji.
let EXP = null;
try { EXP = new RegExp('(?:\\p{Extended_Pictographic}(?:\\uFE0F|\\u200D\\p{Extended_Pictographic}|[\\u{1F3FB}-\\u{1F3FF}])*|[\\u{1F1E6}-\\u{1F1FF}]{2})', 'gu'); } catch (e) { /* segue sem */ }

const desenho = (e) => '<span class="emj">' + e + '</span>';

// Texto da mensagem com os emojis no tamanho certo. Devolve HTML já protegido.
export function comEmoji(texto) {
  const seguro = limpa(texto);
  return cru(EXP ? seguro.replace(EXP, desenho) : seguro);
}
// Mensagem só com emojis (até 3)? Devolve quantos, para mostrar grande como no WhatsApp. Senão, 0.
export function soEmoji(texto) {
  if (!EXP) return 0;
  const achados = texto.match(EXP) || [];
  return achados.length >= 1 && achados.length <= 3 && !texto.replace(EXP, '').trim() ? achados.length : 0;
}
