import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { configurePageTests } from '../../../core/testing/page.testing';
import { LatestTileButton } from './latest-tile-button';

@Component({
  imports: [LatestTileButton],
  template: `<app-latest-tile-button
    tile="waist"
    label="Waist"
    value="86.5 cm"
    date="Dec 15"
    (tapped)="taps.set(taps() + 1)"
  />`,
})
class TestPage {
  readonly taps = signal(0);
}

describe('LatestTileButton', () => {
  beforeEach(() => configurePageTests());
  afterEach(() => vi.useRealTimers());

  it('is a button that opens a dialog, named by what it says, and says when it is tapped', async () => {
    const fixture = TestBed.createComponent(TestPage);
    await fixture.whenStable();
    const button = (fixture.nativeElement as HTMLElement).querySelector('button')!;

    expect(button.getAttribute('aria-haspopup')).toBe('dialog');
    expect(button.dataset['tile']).toBe('waist');
    expect(button.textContent?.replace(/\s+/g, ' ').trim()).toMatch(/^Waist ?86\.5 cm ?Dec 15$/);
    button.click();
    expect(fixture.componentInstance.taps()).toBe(1);
  });
});
