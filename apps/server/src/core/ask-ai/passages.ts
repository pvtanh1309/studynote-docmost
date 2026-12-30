import { fold } from '../search/highlight';

const CHUNK_LENGTH = 1000;
const SEPARATOR = '\n[…]\n';

/** Distinct words of the searches, without accents and in lower case. */
export function getTerms(queries: string[]): string[] {
  const words = queries.flatMap(
    (query) => fold(query.normalize('NFC')).match(/[\p{L}\p{N}]+/gu) ?? [],
  );
  return [...new Set(words)].filter((word) => word.length > 1);
}

function splitText(text: string): string[] {
  const chunks: string[] = [];
  let start = 0;
  while (start < text.length) {
    let end = start + CHUNK_LENGTH;
    if (end < text.length) {
      // end on a space, unless the text has none nearby
      const space = Math.max(
        text.lastIndexOf(' ', end),
        text.lastIndexOf('\n', end),
      );
      if (space > start + CHUNK_LENGTH / 2) end = space;
    }
    chunks.push(text.slice(start, end));
    start = end;
  }
  return chunks;
}

/** Keeps the parts of a long text that mention the most, and the rarest, terms. */
export function selectPassages(
  text: string,
  terms: string[],
  maxLength: number,
): string {
  // decomposed accents would not match the terms
  text = text.normalize('NFC');
  if (text.length <= maxLength) return text.trim();

  const chunks = splitText(text);
  const pattern = new RegExp(
    `(?<![\\p{L}\\p{N}])(?:${[...terms]
      .sort((a, b) => b.length - a.length)
      .join('|')})`,
    'gu',
  );
  const found = chunks.map(
    (chunk) => new Set(terms.length > 0 ? fold(chunk).match(pattern) : []),
  );
  const chunkCounts = new Map<string, number>();
  for (const words of found) {
    for (const word of words) {
      chunkCounts.set(word, (chunkCounts.get(word) ?? 0) + 1);
    }
  }
  const scores = found.map((words) =>
    [...words].reduce(
      (sum, word) => sum + Math.log(1 + chunks.length / chunkCounts.get(word)),
      0,
    ),
  );

  const count = Math.max(
    1,
    Math.floor(maxLength / (CHUNK_LENGTH + SEPARATOR.length)),
  );
  const best = chunks
    .map((_, index) => index)
    // equal scores keep the order of the text, so its start comes first
    .sort((a, b) => scores[b] - scores[a] || a - b)
    .slice(0, count)
    .sort((a, b) => a - b);

  return best
    .map((index, i) => {
      const gap = i > 0 && best[i - 1] !== index - 1 ? SEPARATOR : '';
      return gap + chunks[index];
    })
    .join('')
    .trim();
}
