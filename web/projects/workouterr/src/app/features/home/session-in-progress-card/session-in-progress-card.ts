import { Component, ElementRef, inject, input, viewChild } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { SessionStarter } from '../../session/services/session-starter';

// What the card says about the session in progress, as the page works it out.
export interface SessionProgress {
  readonly routineName: string;
  // In the language's short time format.
  readonly startedAt: string;
  readonly logged: number;
  readonly total: number;
}

// The start page's card with the session in progress, to go back to. When starting found it on another device, or
// discarding found it changed there, it says so (`SessionStarter`, which `Home` provides).
@Component({
  imports: [RadButton, TranslocoDirective],
  selector: 'app-session-in-progress-card',
  templateUrl: './session-in-progress-card.html',
})
export class SessionInProgressCard {
  protected readonly starter = inject(SessionStarter);

  readonly session = input.required<SessionProgress>();

  private readonly resumeButton = viewChild.required('resumeButton', { read: ElementRef<HTMLElement> });

  focusResume() {
    this.resumeButton().nativeElement.querySelector('button')?.focus();
  }
}
