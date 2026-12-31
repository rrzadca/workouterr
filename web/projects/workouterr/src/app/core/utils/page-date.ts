import { Injectable, signal } from '@angular/core';
import { localDay } from './format';

// Today, as a page that stays open knows it. The page provides it (the start page, one date for both its cards, so the
// week and the year never disagree about it; History), and has it read again on `visibilitychange`, as the iPad may have
// kept the page open since another day. The start page also does on every move of either card. A signal in a service has its new value on the next line, where an input only
// has it once the parent renders, so a move counts from the date just read.
@Injectable()
export class PageDate {
  private readonly day = signal(localDay(new Date()));
  // As `localDay` gives it.
  readonly today = this.day.asReadonly();

  readAgain() {
    this.day.set(localDay(new Date()));
  }
}
