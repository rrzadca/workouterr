import { Injectable, signal } from '@angular/core';
import { localDay } from '../../core/utils/format';

// Today, as the start page's cards know it: one date for both, so the week and the year never disagree about it. It is
// read again when the page is shown again (`Home`'s `visibilitychange`), as the iPad may have kept it open since another
// day, and on every move of either card. A signal in a service has its new value on the next line, where an input only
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
