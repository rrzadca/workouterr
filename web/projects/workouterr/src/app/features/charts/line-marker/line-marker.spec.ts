import { TestBed } from '@angular/core/testing';
import { chartLineNames, chartLines } from '../../measures/chart-lines';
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
});
