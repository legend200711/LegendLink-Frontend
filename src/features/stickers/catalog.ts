/** Built-in Legends stickers, drawn in the browser (nothing to download or upload). */
export interface Sticker {
  id: string;
  label: string;
  emoji: string;
  text: string;
  colors: [string, string];
}

export const STICKERS: Sticker[] = [
  { id: 'legendary', label: 'Legendary', emoji: '👑', text: 'LEGENDARY', colors: ['#00a6ff', '#39ff88'] },
  { id: 'lets-go', label: 'Let’s go', emoji: '🚀', text: 'LET’S GO', colors: ['#54d6ff', '#087bff'] },
  { id: 'fire', label: 'On fire', emoji: '🔥', text: 'ON FIRE', colors: ['#ff9a3c', '#ff4d6d'] },
  { id: 'gg', label: 'Good game', emoji: '🎮', text: 'GG', colors: ['#39ff88', '#00a6ff'] },
  { id: 'lol', label: 'Laughing', emoji: '😂', text: 'LOL', colors: ['#ffd23c', '#ff9a3c'] },
  { id: 'love', label: 'Love', emoji: '💙', text: 'LOVE IT', colors: ['#00a6ff', '#8f9dff'] },
  { id: 'wow', label: 'Wow', emoji: '🤯', text: 'WOW', colors: ['#ff7ab8', '#8f9dff'] },
  { id: 'thanks', label: 'Thank you', emoji: '🙏', text: 'THANKS', colors: ['#39ff88', '#54d6ff'] },
  { id: 'nope', label: 'Nope', emoji: '🙅', text: 'NOPE', colors: ['#ff5d73', '#ff9a3c'] },
  { id: 'omw', label: 'On my way', emoji: '🏃', text: 'ON MY WAY', colors: ['#54d6ff', '#39ff88'] },
  { id: 'brb', label: 'Be right back', emoji: '⏳', text: 'BRB', colors: ['#8f9dff', '#00a6ff'] },
  { id: 'good-night', label: 'Good night', emoji: '🌙', text: 'GOOD NIGHT', colors: ['#8f9dff', '#0866d6'] },
  { id: 'morning', label: 'Good morning', emoji: '☀️', text: 'MORNING', colors: ['#ffd23c', '#54d6ff'] },
  { id: 'party', label: 'Party', emoji: '🎉', text: 'PARTY', colors: ['#ff7ab8', '#39ff88'] },
  { id: 'miss-you', label: 'Miss you', emoji: '🥺', text: 'MISS YOU', colors: ['#54d6ff', '#ff7ab8'] },
  { id: 'respect', label: 'Respect', emoji: '🫡', text: 'RESPECT', colors: ['#00a6ff', '#54d6ff'] },
];

export const stickerById = (id?: string): Sticker | undefined => STICKERS.find(s => s.id === id);
