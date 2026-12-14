import { matchesSearch, searchable } from './search';

describe('searchable', () => {
  it.each([
    ['Ławka skośna', 'lawka skosna'],
    ['Wyciskanie żołnierskie', 'wyciskanie zolnierskie'],
    ['ŻÓŁW Ęą Ćń Śź', 'zolw ea cn sz'],
    ['Bench Press', 'bench press'],
  ])('writes %s as %s', (text, expected) => {
    expect(searchable(text)).toBe(expected);
  });
});

describe('matchesSearch', () => {
  it('matches with or without accents on either side', () => {
    expect(matchesSearch('Martwy ciąg', 'ciag')).toBe(true);
    expect(matchesSearch('Martwy ciag', 'CIĄG')).toBe(true);
    expect(matchesSearch('Ławka', '  ławk ')).toBe(true);
  });

  it('matches everything on an empty search', () => {
    expect(matchesSearch('Plank', '')).toBe(true);
  });

  it('does not match other text', () => {
    expect(matchesSearch('Przysiad', 'ciąg')).toBe(false);
  });
});
