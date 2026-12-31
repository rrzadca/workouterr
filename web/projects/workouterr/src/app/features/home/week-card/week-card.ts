import { afterRenderEffect, Component, computed, type ElementRef, inject, output, viewChild } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { LanguageService } from '../../../core/i18n/language';
import { weekTitle } from '../../../core/utils/week';
import type { EntryToShow } from '../../history/entry-details-dialog/entry-details-dialog';
import { entryButtonIn, WeekRow } from '../../week/week-row/week-row';
import { WeekNavigation } from './week-navigation';

// The start page's card with a week (`WeekRow`): what was done on each day, sessions and stored activities together.
// Tapping an entry tells the page, which opens its details. Previous / next move between weeks (never past the current
// one), and "This week" returns to it; the week and what was done in it come from `WeekNavigation`, which `Home` provides.
@Component({
  imports: [RadButton, TranslocoDirective, WeekRow],
  selector: 'app-week-card',
  templateUrl: './week-card.html',
})
export class WeekCard {
  private readonly languages = inject(LanguageService);
  protected readonly navigation = inject(WeekNavigation);

  readonly entryTapped = output<EntryToShow>();

  private readonly card = viewChild.required<ElementRef<HTMLElement>>('card');
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');
  // The entry given the focus while the week is asked for again, whose answer may move it or take it away.
  private focusedEntryId: string | null = null;

  // The week's range ("Nov 30 – Dec 6"); null on the current week, which the template calls "This week".
  protected readonly title = computed(() =>
    weekTitle(this.navigation.monday(), this.navigation.today(), this.languages.language()),
  );
  protected readonly done = computed(() => ({
    sessions: this.navigation.sessions(),
    activities: this.navigation.activities(),
  }));

  constructor() {
    // An entry that left its place took the focus with it: the browser then leaves it on <body>.
    afterRenderEffect(() => {
      this.done();
      const isLoading = this.navigation.loading();
      if (this.focusedEntryId && document.activeElement === document.body) {
        this.focusEntry(this.focusedEntryId);
      }
      if (!isLoading) {
        this.focusedEntryId = null;
      }
    });
  }

  // Where the focus goes once an entry's details close: the entry, else (not in the week shown) the title.
  focusEntry(id: string) {
    const entry = entryButtonIn(this.card().nativeElement, id);
    if (!entry) {
      this.focusTitle();
      return;
    }
    entry.focus();
    this.focusedEntryId = this.navigation.loading() ? id : null;
  }

  focusTitle() {
    this.focusedEntryId = null;
    this.heading().nativeElement.focus();
  }
}
