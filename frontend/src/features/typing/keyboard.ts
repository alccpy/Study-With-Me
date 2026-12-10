/** On-screen keyboard layout and the key to highlight for the next character (design brief: keyboard visualization). */
export const ROWS: string[][] = [
  ['`', '1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '-', '='],
  ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p', '[', ']', '\\'],
  ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l', ';', "'", 'Enter'],
  ['Shift', 'z', 'x', 'c', 'v', 'b', 'n', 'm', ',', '.', '/'],
  ['Space'],
];
const SHIFTED: Record<string, string> = {
  '~': '`', '!': '1', '@': '2', '#': '3', $: '4', '%': '5', '^': '6', '&': '7', '*': '8', '(': '9', ')': '0', _: '-', '+': '=',
  '{': '[', '}': ']', '|': '\\', ':': ';', '"': "'", '<': ',', '>': '.', '?': '/',
};
/** Returns the key to press and whether Shift is needed; null for characters the keyboard does not show. */
export function keyFor(ch: string | undefined): { key: string; shift: boolean } | null {
  if (ch === undefined) return null;
  if (ch === ' ') return { key: 'Space', shift: false };
  if (ch === '\n') return { key: 'Enter', shift: false };
  if (SHIFTED[ch]) return { key: SHIFTED[ch], shift: true };
  if (/^[A-Z]$/.test(ch)) return { key: ch.toLowerCase(), shift: true };
  if (ROWS.flat().includes(ch)) return { key: ch, shift: false };
  return null;
}
