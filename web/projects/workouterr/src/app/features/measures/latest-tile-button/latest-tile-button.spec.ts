import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { LatestTile } from '../latest-card/latest-tile';
import { configurePageTests } from '../../../core/testing/page.testing';
import { LatestTileButton } from './latest-tile-button';

@Component({
  imports: [LatestTileButton],
  template: `<app-latest-tile-button [tile]="tile()" label="Waist" (tapped)="taps.set(taps() + 1)"
    >86.5 cm</app-latest-tile-button
  >`,
})
class TestPage {
  readonly tile = signal<LatestTile>('waist');
  readonly taps = signal(0);
}

describe('LatestTileButton', () => {
  beforeEach(() => configurePageTests());
  afterEach(() => vi.useRealTimers());

  it('is a button that opens a dialog, named by its label and content, and says when it is tapped', async () => {
    const fixture = TestBed.createComponent(TestPage);
    await fixture.whenStable();
    const button = (fixture.nativeElement as HTMLElement).querySelector('button')!;

    expect(button.getAttribute('aria-haspopup')).toBe('dialog');
    expect(button.dataset['tile']).toBe('waist');
    expect(button.textContent?.replace(/\s+/g, ' ').trim()).toMatch(/^Waist ?86\.5 cm$/);
    button.click();
    expect(fixture.componentInstance.taps()).toBe(1);
  });

  it("highlights the weight's tile alone", async () => {
    const fixture = TestBed.createComponent(TestPage);
    await fixture.whenStable();
    const button = (fixture.nativeElement as HTMLElement).querySelector('button')!;
    expect(button.classList).not.toContain('bg-accent-soft');

    fixture.componentInstance.tile.set('weight');
    await fixture.whenStable();
    expect(button.classList).toContain('bg-accent-soft');
  });
});
