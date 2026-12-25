import { TestBed } from '@angular/core/testing';
import { chartLineNames, chartLines } from '../../measures/chart-lines';
import { lineLooks, type LineStroke } from '../line-looks';
import { LineMarker } from './line-marker';

describe('LineMarker', () => {
  it.each(chartLineNames)("draws the marker of %s in the line's colour, hidden from screen readers", async (line) => {
    const fixture = TestBed.createComponent(LineMarker);
    fixture.componentRef.setInput('look', chartLines[line]);
    await fixture.whenStable();

    const drawing = (fixture.nativeElement as HTMLElement).querySelector('svg')!;
    expect(drawing.classList).toContain(chartLines[line].colourClass);
    expect(drawing.querySelector('path')!.getAttribute('d')).toBe(chartLines[line].marker);
    expect(drawing.getAttribute('aria-hidden')).toBe('true');
  });

  // Task 91, AC-21
  it.each<{ stroke: LineStroke; width: string; dashes: string | null }>([
    { stroke: 'thick', width: '4', dashes: null },
    { stroke: 'thin', width: '1.5', dashes: null },
    { stroke: 'dashed', width: '2', dashes: '5 3.5' },
  ])("draws a $stroke piece of the line in place of the marker, in the line's colour", async (expected) => {
    const fixture = TestBed.createComponent(LineMarker);
    fixture.componentRef.setInput('look', { ...lineLooks.circle, stroke: expected.stroke });
    await fixture.whenStable();

    const drawing = (fixture.nativeElement as HTMLElement).querySelector('svg')!;
    const piece = drawing.querySelector('path')!;
    expect(piece.getAttribute('d')).not.toBe(lineLooks.circle.marker);
    expect(piece.getAttribute('stroke-width')).toBe(expected.width);
    expect(piece.getAttribute('stroke-dasharray')).toBe(expected.dashes);
    expect(drawing.classList).toContain(lineLooks.circle.colourClass);
    expect(drawing.getAttribute('aria-hidden')).toBe('true');
  });
});
