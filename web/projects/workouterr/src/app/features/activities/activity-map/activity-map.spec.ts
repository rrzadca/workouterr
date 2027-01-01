import { TestBed } from '@angular/core/testing';
import { TranslocoService } from '@jsverse/transloco';
import { LanguageService } from '../../../core/i18n/language';
import { configurePageTests } from '../../../core/testing/page.testing';
import { recordedPoint } from '../activity-recording/activity-recording.testing';
import { type ActivityTrack, recordedTrack, type TrackPosition } from '../activity-track';
import { ActivityMap } from './activity-map';

const size = { width: 600, height: 288 };

// jsdom has neither a layout nor a ResizeObserver.
class FakeResizeObserver {
  static latest: FakeResizeObserver | null = null;
  disconnected = false;
  constructor(readonly resized: () => void) {
    FakeResizeObserver.latest = this;
  }
  observe() {
    /* The test calls `resized` itself. */
  }
  disconnect() {
    this.disconnected = true;
  }
}

// A track with a stretch per list of positions.
const trackOf = (...stretches: (readonly [latitude: number, longitude: number])[][]): ActivityTrack => {
  let seconds = 0;
  return recordedTrack(
    {
      stretches: stretches.map((positions) => ({
        points: positions.map(([latitude, longitude]) => ({ ...recordedPoint(seconds++), latitude, longitude })),
      })),
    },
    'Ride',
  )!;
};
const acrossKrakow = trackOf([
  [50.06, 19.9],
  [50.07, 19.94],
  [50.05, 19.98],
]);

// Task 126. What a real map does under a finger or a wheel is `e2e/activity-map.spec.ts`'s.
describe('ActivityMap', () => {
  beforeEach(() => {
    configurePageTests();
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => size.width);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(() => size.height);
    size.width = 600;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  async function render(track = acrossKrakow) {
    const fixture = TestBed.createComponent(ActivityMap);
    fixture.componentRef.setInput('track', track);
    fixture.componentRef.setInput('markedPosition', null);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const mark = (name: string) => element.querySelector<HTMLElement>(`.track-${name}`);
    return {
      fixture,
      element,
      mark,
      // Where a mark's middle is, in pixels of the map. (Leaflet moves it with `transform` in a browser, not in jsdom.)
      placeOf: (name: string) => [mark(name)!.style.left, mark(name)!.style.top].map(parseFloat),
      line: () => element.querySelector('path.track-line')!.getAttribute('d')!,
      tiles: () => [...element.querySelectorAll<HTMLImageElement>('img.leaflet-tile')],
      zoom: () => Number(/org\/(\d+)\//.exec(element.querySelector<HTMLImageElement>('img.leaflet-tile')!.src)![1]),
      button: (name: string) => element.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`)!,
      async showMark(position: TrackPosition | null) {
        fixture.componentRef.setInput('markedPosition', position);
        await fixture.whenStable();
      },
    };
  }

  // The pairs of numbers in a path: its places.
  const placesIn = (path: string) => [...path.matchAll(/(-?[\d.]+)[ ,](-?[\d.]+)/g)].map(([, x, y]) => [+x, +y]);

  // AC-4
  it('draws the track in as many pieces as it has, each with an outline of the same shape', async () => {
    const { element, line } = await render(
      trackOf(
        [
          [50.06, 19.9],
          [50.07, 19.94],
        ],
        [[50.05, 19.95]],
        [
          [50.05, 19.96],
          [50.05, 19.98],
          [50.06, 19.99],
        ],
      ),
    );

    const pieces = line().split('M').slice(1);
    // A position alone is there twice, which the line's round ends make a dot.
    expect(pieces.map((piece) => placesIn(piece).length)).toEqual([2, 2, 3]);
    const [first, second] = placesIn(pieces[1]);
    expect(second).toEqual(first);
    expect(element.querySelector('path.track-outline')!.getAttribute('d')).toBe(line());
  });

  // AC-5
  it('opens with the whole track inside it, and a margin', async () => {
    const { line } = await render();

    const places = placesIn(line());
    expect(places).toHaveLength(3);
    for (const [x, y] of places) {
      expect(x).toBeGreaterThanOrEqual(24);
      expect(x).toBeLessThanOrEqual(size.width - 24);
      expect(y).toBeGreaterThanOrEqual(24);
      expect(y).toBeLessThanOrEqual(size.height - 24);
    }
  });

  // AC-5
  it('opens at street level when the track stays in one place', async () => {
    const { zoom } = await render(
      trackOf([
        [50.06, 19.94],
        [50.06, 19.94],
      ]),
    );

    expect(zoom()).toBe(16);
  });

  // AC-6
  it('marks the start and the finish with shapes of their own, where they are', async () => {
    const { line, mark, placeOf } = await render();

    const places = placesIn(line());
    expect(placeOf('start')).toEqual(places[0]);
    expect(placeOf('finish')).toEqual(places[2]);
    expect(mark('start')).not.toBe(mark('finish'));
  });

  // AC-6
  it('puts the smaller finish over the start of a loop', async () => {
    const { mark, placeOf } = await render(
      trackOf([
        [50.06, 19.94],
        [50.08, 19.96],
        [50.06, 19.94],
      ]),
    );

    expect(placeOf('finish')).toEqual(placeOf('start'));
    expect(parseInt(mark('finish')!.style.width)).toBeLessThan(parseInt(mark('start')!.style.width));
    expect(Number(mark('finish')!.style.zIndex)).toBeGreaterThan(Number(mark('start')!.style.zIndex));
  });

  // AC-10
  it('has a dot at the marked position, which moves and goes with it', async () => {
    const { line, mark, placeOf, showMark, tiles } = await render();
    expect(mark('moment')).toBeNull();
    const tilesBefore = tiles().map((tile) => tile.src);

    await showMark({ latitude: 50.07, longitude: 19.94 });
    expect(placeOf('moment')).toEqual(placesIn(line())[1]);
    expect(Number(mark('moment')!.style.zIndex)).toBeGreaterThan(Number(mark('finish')!.style.zIndex));
    await showMark({ latitude: 50.05, longitude: 19.98 });
    expect(placeOf('moment')).toEqual(placeOf('finish'));
    // The map stays where it is.
    expect(tiles().map((tile) => tile.src)).toEqual(tilesBefore);

    await showMark(null);
    expect(mark('moment')).toBeNull();
  });

  // AC-9
  it('zooms by a step with its buttons', async () => {
    const { button, zoom, fixture } = await render();
    const before = zoom();

    button('Zoom out').click();
    await fixture.whenStable();
    await vi.waitFor(() => expect(zoom()).toBe(before - 1));
    button('Zoom in').click();
    await vi.waitFor(() => expect(zoom()).toBe(before));
  });

  // AC-12
  it('asks for the tiles with the address of the app alone', async () => {
    const { tiles } = await render();

    expect(tiles().length).toBeGreaterThan(0);
    for (const tile of tiles()) {
      expect(tile.src).toMatch(/^https:\/\/tile\.openstreetmap\.org\/\d+\/\d+\/\d+\.png$/);
      expect(tile.referrerPolicy).toBe('origin');
    }
  });

  it('shows the whole track again in a new size, until the user has moved the map', async () => {
    const { fixture, button, zoom } = await render();
    const wide = zoom();
    size.width = 200;
    FakeResizeObserver.latest!.resized();
    expect(zoom()).toBeLessThan(wide);

    size.width = 600;
    FakeResizeObserver.latest!.resized();
    expect(zoom()).toBe(wide);

    button('Zoom in').click();
    await fixture.whenStable();
    await vi.waitFor(() => expect(zoom()).toBe(wide + 1));
    size.width = 200;
    FakeResizeObserver.latest!.resized();
    expect(zoom()).toBe(wide + 1);
  });

  // AC-7: the map itself in `e2e/activity-map.spec.ts`.
  it('says to tap it until it was tapped, and again after a press outside', async () => {
    const { fixture, element, button } = await render();
    const hint = () => element.querySelector('[data-testid="map-hint"]');
    const drawing = element.querySelector('.leaflet-container')!;
    const send = async (target: Element, type: string, clientX: number) => {
      target.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX, clientY: 50 }));
      await fixture.whenStable();
    };
    expect(hint()?.textContent?.trim()).toBe('Tap the map to move it');

    // A drag ends in a click too.
    await send(drawing, 'pointerdown', 100);
    await send(drawing, 'click', 150);
    expect(hint()).not.toBeNull();
    button('Zoom in').click();
    await fixture.whenStable();
    expect(hint()).not.toBeNull();

    await send(drawing, 'pointerdown', 100);
    await send(drawing, 'click', 103);
    expect(hint()).toBeNull();
    await send(button('Zoom in'), 'pointerdown', 100);
    expect(hint()).toBeNull();

    await send(document.body, 'pointerdown', 100);
    expect(hint()).not.toBeNull();
  });

  // AC-9 and AC-16
  it.each([
    {
      language: 'en',
      sentence: 'Map of the track, with its start and finish.',
      buttons: ['Zoom in', 'Zoom out'],
      attribution: '© OpenStreetMap contributors (opens in a new tab)',
    },
    {
      language: 'pl',
      sentence: 'Mapa śladu z początkiem i końcem.',
      buttons: ['Przybliż', 'Oddal'],
      attribution: '© autorzy OpenStreetMap (otwiera się w nowej karcie)',
    },
  ] as const)('gives a screen reader one sentence, the buttons and the attribution ($language)', async (texts) => {
    TestBed.inject(TranslocoService).setActiveLang(texts.language);
    await TestBed.inject(LanguageService).use(texts.language);
    const { element } = await render();

    const link = element.querySelector('a')!;
    expect(link.href).toBe('https://www.openstreetmap.org/copyright');
    expect(link.target).toBe('_blank');
    expect([...element.querySelectorAll('button')].map((button) => button.getAttribute('aria-label'))).toEqual(
      texts.buttons,
    );
    const read = element.cloneNode(true) as HTMLElement;
    read.querySelectorAll('[aria-hidden="true"]').forEach((hidden) => hidden.remove());
    expect(read.textContent!.replace(/\s+/g, ' ').trim()).toBe(`${texts.sentence} ${texts.attribution}`);
    // Nothing of the drawing takes the focus.
    expect(element.querySelector('.leaflet-container [tabindex], .leaflet-container[tabindex]')).toBeNull();
  });

  it('leaves nothing behind when it goes', async () => {
    const { fixture, element } = await render();
    const drawing = element.querySelector('.leaflet-container')!;

    fixture.destroy();
    expect(drawing.childElementCount).toBe(0);
    expect(FakeResizeObserver.latest!.disconnected).toBe(true);
  });
});
