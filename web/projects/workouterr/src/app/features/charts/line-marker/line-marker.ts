import { Component, computed, input } from '@angular/core';
import { type LineLook, lineStrokes } from '../line-looks';

// The marker of one of a chart's lines, in its colour, as the legend and the box show it beside the line's name. Its
// size is the user's to set, with a class. For a line told apart by its stroke it is a short piece of the line instead, wide
// enough for three dashes whatever that class says.
@Component({
  host: { class: 'block shrink-0', '[class]': "stroke() ? 'w-5.5!' : ''" },
  selector: 'app-line-marker',
  templateUrl: './line-marker.html',
})
export class LineMarker {
  readonly look = input.required<LineLook>();

  protected readonly stroke = computed(() => {
    const { stroke } = this.look();
    return stroke ? lineStrokes[stroke] : null;
  });
}
