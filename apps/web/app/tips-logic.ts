// Guía › Qué hago: the game's own tips (`content.156` of the player's install, desktop `game_tips`).
// The list mixes real tips with tournament results, one-line quotes and leftovers in English;
// only the ones that read as a tip are shown.

export type TipSegment = { text: string; strong: boolean };
export type Tip = { id: number; paragraphs: TipSegment[][] };

const HIGHLIGHT = /<text color="importantTextColor">([\s\S]*?)<\/text>/g;
const ENGLISH = /\b(the|and|you|your|with|this|is)\b/gi;
// Tournament results and patch notes («Se han añadido…», changelog) aren't advice.
const NOT_TIPS = /ganador|finalista|first down|warriors|campe[oó]n|torneo|changelog|devblog|se han (realizado|añadido|modificado|corregido)|ha sido modificad|nuevas? (funcionalidad|versi[oó]n|actualizaci[oó]n)/i;

const plainText = (raw: string) => raw.replace(/\\n/g, '\n').replace(/<[^>]*>/g, '');

/** A tip worth showing: a few sentences, in Spanish, not a tournament result or a lone line. */
export function usableTip(raw: string): boolean {
  if (/^\s*<u>/.test(raw)) return false;
  const text = plainText(raw).trim();
  if (text.length < 60 || text.length > 700 || NOT_TIPS.test(text) || /[[{]/.test(text)) return false;
  return (text.match(ENGLISH) ?? []).length < 2;
}

/** Paragraphs of a tip; the game's highlighted words come out strong, other markup goes. */
export function tipParagraphs(raw: string): TipSegment[][] {
  return raw.replace(/\\n/g, '\n').split(/\n+/).map(paragraph => {
    const segments: TipSegment[] = [];
    let last = 0;
    for (const match of paragraph.matchAll(HIGHLIGHT)) {
      const before = paragraph.slice(last, match.index).replace(/<[^>]*>/g, '');
      if (before) segments.push({ text: before, strong: false });
      const strong = match[1].replace(/<[^>]*>/g, '');
      if (strong) segments.push({ text: strong, strong: true });
      last = (match.index ?? 0) + match[0].length;
    }
    const rest = paragraph.slice(last).replace(/<[^>]*>/g, '');
    if (rest) segments.push({ text: rest, strong: false });
    return segments.filter(segment => segment.text.trim() || segment.strong);
  }).filter(paragraph => paragraph.length > 0);
}

export function usableTips(rows: unknown): Tip[] {
  if (!Array.isArray(rows)) return [];
  const seen = new Set<string>();
  return rows.flatMap(row => {
    const [id, raw] = Array.isArray(row) ? row : [];
    if (typeof id !== 'number' || typeof raw !== 'string' || !usableTip(raw)) return [];
    // The game repeats some tips under several ids.
    const key = plainText(raw).replace(/\s+/g, ' ').trim().toLowerCase();
    if (seen.has(key)) return [];
    seen.add(key);
    return [{ id, paragraphs: tipParagraphs(raw) }];
  });
}

/** The tip for a day (same all day, a different one tomorrow), then the next ones in order. */
export function tipIndex(count: number, day: number, step = 0): number {
  if (!count) return -1;
  return ((day * 7919 + step) % count + count) % count;
}
