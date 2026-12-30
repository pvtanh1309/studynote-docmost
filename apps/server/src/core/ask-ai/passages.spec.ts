import { getTerms, selectPassages } from './passages';

const filler = 'Lorem ipsum dolor sit amet. '.repeat(200);

describe('getTerms', () => {
  it('folds accents and drops duplicates and single letters', () => {
    expect(getTerms(['Phân tán', 'phan C++ Đĩa'])).toEqual([
      'phan',
      'tan',
      'dia',
    ]);
  });
});

describe('selectPassages', () => {
  it('returns a short text whole', () => {
    expect(selectPassages(' ngắn ', ['x'], 100)).toBe('ngắn');
  });

  it('finds the matching part of a long text', () => {
    const text = `${filler}Định lý CAP nói về phân tán. ${filler}`;
    const result = selectPassages(text, ['cap', 'phan', 'lorem'], 2200);

    expect(result).toContain('Định lý CAP');
    expect(result.length).toBeLessThanOrEqual(2200);
  });

  it('matches decomposed accents', () => {
    const text = `${filler}${'phân tán'.normalize('NFD')} ${filler}`;
    expect(selectPassages(text, ['phan', 'tan'], 1100)).toContain('phân tán');
  });

  it('prefers rare words over words found everywhere', () => {
    const text = `${filler}zookeeper ${filler}`;
    expect(selectPassages(text, ['lorem', 'ipsum', 'zookeeper'], 1100)).toContain(
      'zookeeper',
    );
  });

  it.each([[[]], [['missing']]])(
    'returns the start when nothing matches (%j)',
    (terms) => {
      const text = `START ${filler}`;
      expect(selectPassages(text, terms, 1100)).toMatch(/^START/);
    },
  );

  it('splits text without spaces', () => {
    const result = selectPassages('字'.repeat(5000), ['x'], 2100);
    expect(result).toBe('字'.repeat(2000));
  });

  it('handles a very long text quickly', () => {
    const text = filler.repeat(180);
    const start = Date.now();
    selectPassages(text, ['lorem', 'dolor', 'zookeeper'], 3000);
    expect(Date.now() - start).toBeLessThan(3000);
  });
});
