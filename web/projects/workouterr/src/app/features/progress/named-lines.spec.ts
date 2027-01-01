import { lineLooks } from '../charts/line-looks';
import { namedLines } from './named-lines';

const line = (id: string, name: string, isArchived = false) => ({ id, name, isArchived });
const nameArchived = (name: string) => `${name} (archived)`;

// Task 129, AC-17
describe('namedLines', () => {
  it('sorts the lines by name, those of one name by ID, and marks the archived ones', () => {
    const lines = namedLines([line('3', 'Winter'), line('2', 'Autumn', true), line('1', 'Winter')], 'en', nameArchived);

    expect(lines.map(({ id, label }) => [id, label])).toEqual([
      ['2', 'Autumn (archived)'],
      ['1', 'Winter'],
      ['3', 'Winter'],
    ]);
  });

  it("follows the language's own order", () => {
    const names = (language: string) =>
      namedLines([line('1', 'Łydki'), line('2', 'Motyl'), line('3', 'Lato')], language, nameArchived).map(
        ({ label }) => label,
      );

    expect(names('pl')).toEqual(['Lato', 'Łydki', 'Motyl']);
  });

  it('gives each line the look of its place, and starts again after the last look', () => {
    const lines = namedLines(
      ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((name) => line(name, name)),
      'en',
      nameArchived,
    );

    const looks = Object.values(lineLooks);
    expect(lines.map(({ marker }) => marker)).toEqual([...looks, looks[0]].map(({ marker }) => marker));
    expect(lines.map(({ token }) => token)).toEqual([...looks, looks[0]].map(({ token }) => token));
  });
});
