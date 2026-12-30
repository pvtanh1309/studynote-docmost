import { getHighlightTerms, highlightTerms } from './highlight';

describe('highlightTerms', () => {
  it('marks accented words from an unaccented query', () => {
    expect(highlightTerms('Bài giảng Đại số', ['dai', 'giang'])).toBe(
      'Bài <b>giảng</b> <b>Đại</b> số',
    );
  });

  it('marks the whole word but not the middle of a word', () => {
    expect(highlightTerms('running a rerun', ['run'])).toBe(
      '<b>running</b> a rerun',
    );
  });

  it('escapes HTML inside and outside a match', () => {
    expect(highlightTerms('<img src=x> & cloud<', ['img', 'cloud'])).toBe(
      '&lt;<b>img</b> src=x&gt; &amp; <b>cloud</b>&lt;',
    );
  });

  it('keeps positions when a character has no single letter form', () => {
    expect(highlightTerms('İß 😀 cloud', ['cloud'])).toBe(
      'İß 😀 <b>cloud</b>',
    );
  });

  it('treats terms as text, not as a pattern', () => {
    expect(highlightTerms('c++ and abc', ['c++'])).toBe('<b>c++</b> and abc');
  });
});

describe('getHighlightTerms', () => {
  it('adds the typed word when its stem changed the ending', () => {
    expect(getHighlightTerms('Study plans', ['plan', 'studi'])).toEqual([
      'plan',
      'studi',
      'study',
    ]);
  });
});
