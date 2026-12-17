import { DOCUMENT, inject, Injectable } from '@angular/core';

// The sound at the end of a rest: two short beeps, made with the Web Audio API (no audio file to load).
//
// Safari plays sound only from an audio context that was created or resumed during a tap, and suspends it again when
// the page is hidden. So `prepare` runs from the tap that logs a set (which starts the rest), and `play` later, when
// the rest ends, uses the context that tap unlocked. A rest that ends while the page is hidden gets the cue on return,
// but may stay silent. iPad's silent mode mutes it too.
@Injectable({ providedIn: 'root' })
export class RestSound {
  private readonly window = inject(DOCUMENT).defaultView;

  private context: AudioContext | null = null;

  prepare() {
    try {
      if (!this.context && this.window && 'AudioContext' in this.window) {
        this.context = new this.window.AudioContext();
      }
      if (this.context?.state === 'suspended') {
        void this.context.resume();
      }
    } catch {
      // No audio on this device: the cue still shows.
    }
  }

  play() {
    const context = this.context;
    if (!context) {
      return;
    }
    try {
      if (context.state === 'suspended') {
        void context.resume();
      }
      for (const delay of [0, 0.3]) {
        const start = context.currentTime + delay;
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.frequency.value = 880;
        oscillator.connect(gain);
        gain.connect(context.destination);
        // A quick fade in and out: a tone that starts or stops at full volume clicks.
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(0.3, start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.22);
        oscillator.start(start);
        oscillator.stop(start + 0.25);
      }
    } catch {
      // Audio blocked: the cue still shows.
    }
  }
}
