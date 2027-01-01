import {
  afterRenderEffect,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  input,
  signal,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import {
  divIcon,
  type LatLngTuple,
  layerGroup,
  type Map as LeafletMap,
  map as createMap,
  type Marker,
  marker,
  polyline,
  svg,
  tileLayer,
} from 'leaflet/dist/leaflet-src.esm.js';
import type { ActivityTrack, TrackPosition } from '../activity-track';

// In pixels.
const trackWidth = 4;
const outlineWidth = 8;
const margin = 24;
// How far a click may end from its press: WebKit ends a mouse's drag in a click too.
const clickReach = 6;

// Street level: a track that hardly moves isn't looked at any closer when the map opens.
const closestOpening = 16;
// The last level OpenStreetMap draws.
const closestZoom = 19;

// The marks, each over the ones before it. Leaflet adds a mark's height on the map to its place in that order, so they are
// further apart than a map is high.
const markLooks = {
  start: { size: 22, order: 0 },
  finish: { size: 10, order: 10_000 },
  moment: { size: 16, order: 20_000 },
} as const;

// The track of an activity on OpenStreetMap's map, with its start, its finish and the moment marked on the charts (project
// scope, Strava → Activities in the history). Loaded in a `@defer` block, as it imports Leaflet, which draws the map alone:
// the buttons, the hint and the attribution are the template's. It stands still until it is tapped, so a finger that starts
// on it scrolls what it is in, and again after a press outside it. Only the buttons always work.
// OpenStreetMap's tile policy: the attribution always on screen, no tiles ahead of the view, and a `Referer`.
@Component({
  host: {
    class: 'relative block h-72 overflow-hidden rounded-lg bg-surface-sunken phone:h-60',
    '(pointerdown)': 'press($event)',
    '(click)': 'tap($event)',
    '(document:pointerdown)': 'pressAnywhere($event)',
  },
  encapsulation: ViewEncapsulation.None,
  imports: [RadButton, TranslocoDirective],
  selector: 'app-activity-map',
  styleUrl: './activity-map.css',
  templateUrl: './activity-map.html',
})
export class ActivityMap {
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  // One for the component's life: made on the first render.
  private map: LeafletMap | null = null;
  private readonly drawnTrack = layerGroup();
  private drawnMoment: Marker | null = null;
  // Until the user has moved or zoomed it, a new size shows the whole track again.
  private movedByUser = false;
  private isFitting = false;
  private pressed: { readonly x: number; readonly y: number } | null = null;

  private readonly drawing = viewChild.required<ElementRef<HTMLElement>>('drawing');

  readonly track = input.required<ActivityTrack>();
  // Where the activity was at the moment marked on the charts; null for no dot.
  readonly markedPosition = input.required<TrackPosition | null>();

  protected readonly isStill = signal(true);

  constructor() {
    // After rendering, when the element has its size.
    afterRenderEffect(() => {
      const track = this.track();
      this.map ??= this.startMap();
      this.showWhole(track);
      this.drawTrack(track);
    });
    afterRenderEffect(() => this.drawMoment(this.markedPosition()));

    const resizeObserver = new ResizeObserver(() => this.fitSize());
    resizeObserver.observe(this.element);
    inject(DestroyRef).onDestroy(() => {
      resizeObserver.disconnect();
      this.map?.remove();
    });
  }

  protected zoomIn() {
    this.map?.zoomIn();
  }

  protected zoomOut() {
    this.map?.zoomOut();
  }

  protected press({ clientX, clientY }: PointerEvent) {
    this.pressed = { x: clientX, y: clientY };
  }

  protected tap({ target, clientX, clientY }: MouseEvent) {
    const isOnMap = this.drawing().nativeElement.contains(target as Node);
    if (isOnMap && this.pressed && Math.hypot(clientX - this.pressed.x, clientY - this.pressed.y) <= clickReach) {
      this.setStill(false);
    }
  }

  protected pressAnywhere({ target }: PointerEvent) {
    if (!this.element.contains(target as Node)) {
      this.setStill(true);
    }
  }

  private setStill(isStill: boolean) {
    if (!this.map || isStill === this.isStill()) {
      return;
    }
    this.isStill.set(isStill);
    const { dragging, touchZoom, scrollWheelZoom, doubleClickZoom } = this.map;
    for (const handler of [dragging, touchZoom, scrollWheelZoom, doubleClickZoom]) {
      if (isStill) {
        handler.disable();
      } else {
        handler.enable();
      }
    }
  }

  private startMap() {
    const isAnimated = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    const map = createMap(this.drawing().nativeElement, {
      // Still, and the template's own buttons and attribution in place of Leaflet's.
      attributionControl: false,
      boxZoom: false,
      doubleClickZoom: false,
      dragging: false,
      keyboard: false,
      scrollWheelZoom: false,
      tapHold: false,
      touchZoom: false,
      zoomControl: false,
      // `fitSize` does it.
      trackResize: false,
      fadeAnimation: isAnimated,
      inertia: isAnimated,
      markerZoomAnimation: isAnimated,
      zoomAnimation: isAnimated,
      // Draws the track half a map beyond the edges, so it is there while a finger moves the map.
      renderer: svg({ padding: 0.5 }),
    });
    map.on('movestart', () => (this.movedByUser ||= !this.isFitting));
    tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: closestZoom,
      // The app's address without the page's path. The page's own policy sends nothing, which OpenStreetMap refuses.
      referrerPolicy: 'origin',
    }).addTo(map);
    this.drawnTrack.addTo(map);
    return map;
  }

  private showWhole({ pieces }: ActivityTrack) {
    this.isFitting = true;
    this.map?.fitBounds(pieces.flat().map(placeOf), {
      animate: false,
      maxZoom: closestOpening,
      padding: [margin, margin],
    });
    this.isFitting = false;
  }

  private drawTrack({ pieces, start, finish }: ActivityTrack) {
    // A position alone is given twice: the line's round ends make it a dot.
    const lines = pieces.map((piece) => (piece.length === 1 ? [piece[0], piece[0]] : piece).map(placeOf));
    const lineOf = (className: string, weight: number) =>
      // Leaflet would leave out points, which makes corners of curves.
      polyline(lines, { className, interactive: false, opacity: 1, smoothFactor: 0, weight });
    this.drawnTrack.clearLayers();
    for (const layer of [
      lineOf('track-outline', outlineWidth),
      lineOf('track-line', trackWidth),
      markOf('start', start),
      markOf('finish', finish),
    ]) {
      this.drawnTrack.addLayer(layer);
    }
  }

  private drawMoment(position: TrackPosition | null) {
    if (!this.map || !position) {
      this.drawnMoment?.remove();
      this.drawnMoment = null;
    } else if (this.drawnMoment) {
      this.drawnMoment.setLatLng(placeOf(position));
    } else {
      this.drawnMoment = markOf('moment', position).addTo(this.map);
    }
  }

  private fitSize() {
    this.map?.invalidateSize({ animate: false });
    if (!this.movedByUser) {
      this.showWhole(this.track());
    }
  }
}

function placeOf({ latitude, longitude }: TrackPosition): LatLngTuple {
  return [latitude, longitude];
}

// Its look is the class's, in the component's styles.
function markOf(name: keyof typeof markLooks, position: TrackPosition) {
  const { size, order } = markLooks[name];
  return marker(placeOf(position), {
    icon: divIcon({ className: `track-${name}`, iconSize: [size, size] }),
    interactive: false,
    keyboard: false,
    zIndexOffset: order,
  });
}
