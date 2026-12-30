const escapeRegExp = (text: string) =>
  text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const escapeHtml = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Lowercases and removes accents while keeping every character at its position. */
export function fold(text: string): string {
  return text.replace(/[^\0-\x7f]/g, (char) => {
    const base = char
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .replace(/[đĐ]/, 'd');
    return base.length === 1 ? base : char;
  }).toLowerCase();
}

/**
 * Words to look for in the original text. A stem is not always a prefix of
 * its word ("studi" for "study"), so such words are added as typed.
 */
export function getHighlightTerms(query: string, stems: string[]): string[] {
  const words = fold(query.normalize('NFC')).match(/[\p{L}\p{N}]+/gu) ?? [];
  const changed = words.filter((word) =>
    stems.some(
      (stem) =>
        stem.endsWith('i') &&
        word !== stem &&
        word.startsWith(stem.slice(0, -1)),
    ),
  );
  return [...new Set([...stems, ...changed])];
}

/** Marks the words that start with a term, and escapes everything else. */
export function highlightTerms(excerpt: string, terms: string[]): string {
  const folded = fold(excerpt);
  if (terms.length === 0) return escapeHtml(excerpt);

  const pattern = new RegExp(
    `(?<![\\p{L}\\p{N}])(?:${terms.map(escapeRegExp).join('|')})[\\p{L}\\p{N}]*`,
    'gu',
  );
  let html = '';
  let end = 0;
  for (const match of folded.matchAll(pattern)) {
    const matchEnd = match.index + match[0].length;
    html += escapeHtml(excerpt.slice(end, match.index));
    html += `<b>${escapeHtml(excerpt.slice(match.index, matchEnd))}</b>`;
    end = matchEnd;
  }
  return html + escapeHtml(excerpt.slice(end));
}
