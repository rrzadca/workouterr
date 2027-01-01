import type { ChartLine } from '../charts/chart-line';
import { lineLooks } from '../charts/line-looks';

const looks = Object.values(lineLooks);
const lineWidth = 2;

// A line named by the user: an exercise or a training plan.
export interface NamedLine {
  readonly id: string;
  readonly name: string;
  readonly isArchived: boolean;
}

// The lines of the two volume charts, by name in the language on screen. Each takes its look from its place in that list,
// so adding or renaming one can move the others' colours.
export function namedLines(
  lines: readonly NamedLine[],
  language: string,
  nameArchived: (name: string) => string,
): ChartLine[] {
  return [...lines]
    .sort((first, second) => first.name.localeCompare(second.name, language) || first.id.localeCompare(second.id))
    .map(({ id, name, isArchived }, index) => ({
      id,
      label: isArchived ? nameArchived(name) : name,
      width: lineWidth,
      // The looks repeat past the last one. The API keeps to as many exercises as there are looks, though two saves at once
      // can end one over; plans have no such limit, but it takes seven in one period.
      ...looks[index % looks.length],
    }));
}
