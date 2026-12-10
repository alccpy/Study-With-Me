import { SENTENCES, SNIPPETS, type Difficulty, type Language } from './passages';

export const MODES = ['time', 'word', 'accuracy', 'sentence', 'paragraph'] as const;
export type TypingMode = (typeof MODES)[number];
export const MODE_LABEL: Record<TypingMode, string> = { time: 'Time', word: 'Word', accuracy: 'Accuracy', sentence: 'Sentence', paragraph: 'Paragraph' };
export const MODE_HELP: Record<TypingMode, string> = {
  time: 'Type as much as you can in 30 seconds.',
  word: 'Type a fixed text of 400 words.',
  accuracy: 'Type one paragraph; your score is your accuracy.',
  sentence: 'Type a single sentence.',
  paragraph: 'Type one full paragraph.',
};
export const TIME_LIMIT_MS = 30_000;
export const WORD_COUNT = 400;
export const PARAGRAPH_SENTENCES = 5;

export type Rng = () => number;
export interface TextRequest { mode: TypingMode; difficulty: Difficulty; language: Language | null }
export interface TypingText { text: string; limitMs: number | null }

/** Word mode is not offered for Programming: code snippets are far shorter than 400 words. */
export const isModeAvailable = (mode: TypingMode, difficulty: Difficulty) => !(mode === 'word' && difficulty === 'programming');
export const wordCount = (s: string) => s.split(/\s+/).filter(Boolean).length;

/** Consecutive sentences starting at `start`, wrapping around the pool. */
function run(pool: string[], start: number, count: number): string[] {
  return Array.from({ length: Math.min(count, pool.length) }, (_, i) => pool[(start + i) % pool.length]);
}
/** Exactly `n` words taken from consecutive sentences; the last sentence is cut at the word limit and closed with a full stop. */
export function takeWords(pool: string[], n: number): string {
  const words: string[] = [];
  for (let i = 0; words.length < n && i < pool.length * 2; i++) words.push(...pool[i % pool.length].split(/\s+/));
  const out = words.slice(0, n);
  const last = out[out.length - 1];
  if (!/[.!?"]$/.test(last)) out[out.length - 1] = last.replace(/[,;:\-]+$/, '') + '.';
  return out.join(' ');
}

export function buildText(req: TextRequest, rng: Rng = Math.random): TypingText {
  const { mode, difficulty, language } = req;
  if (!isModeAvailable(mode, difficulty)) throw new Error('Word mode is not available for Programming');
  const pick = (n: number) => Math.min(n - 1, Math.floor(rng() * n));
  if (difficulty === 'programming') {
    if (!language) throw new Error('Programming needs a language');
    const snippets = SNIPPETS[language];
    if (mode === 'time') return { text: snippets.join('\n'), limitMs: TIME_LIMIT_MS };
    if (mode === 'sentence') {   // one line of code
      const lines = snippets[pick(snippets.length)].split('\n').filter((l) => l.trim().length >= 8).map((l) => l.trim());
      return { text: lines[pick(lines.length)] ?? snippets[0].split('\n')[0], limitMs: null };
    }
    return { text: snippets[pick(snippets.length)], limitMs: null };
  }
  const pool = SENTENCES[difficulty];
  const start = pick(pool.length);
  switch (mode) {
    case 'time': return { text: run(pool, start, pool.length).join(' '), limitMs: TIME_LIMIT_MS };
    case 'word': return { text: takeWords(pool, WORD_COUNT), limitMs: null };
    case 'sentence': return { text: pool[start], limitMs: null };
    default: return { text: run(pool, start, PARAGRAPH_SENTENCES).join(' '), limitMs: null };   // paragraph, accuracy
  }
}
