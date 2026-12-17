import { inject, Injectable, signal } from '@angular/core';
import { Router } from '@angular/router';
import { RadDialog } from '@rrzadca/radinf-ui/dialog';
import type { SessionResponse } from '@workouterr/api-client';
import { firstValueFrom } from 'rxjs';
import { requestErrorKind, type RequestErrorKind } from '../../../core/api/request-error';
import { Connectivity } from '../../../core/offline/connectivity';
import { LiveSession } from './live-session';
import { loggedSetCount, setCount } from './session-changes';
import {
  SessionInProgressDialog,
  sessionInProgressDescriptionId,
  type SessionInProgressChoice,
  type SessionInProgressDialogData,
} from '../session-in-progress-dialog/session-in-progress-dialog';
import { SessionPreload } from './session-preload';

// Starts a session of a routine, for the pages that offer it: the start page (the plan's suggestion) and the routines
// (any of them). Each provides its own (`providers`), so a failed start shows only on the page it was tried on.
// Starting saves the new session straight away and opens it, with the plan entry the active plan's rotation gives its
// routine (none for a routine outside the plan); with a session in progress it asks first: back to that session (to
// finish it there), or discard it and start.
@Injectable()
export class SessionStarter {
  private readonly router = inject(Router);
  private readonly dialog = inject(RadDialog);
  private readonly liveSession = inject(LiveSession);
  private readonly preload = inject(SessionPreload);
  private readonly connectivity = inject(Connectivity);

  // The routine being started, until its session opens or the start is given up.
  readonly starting = signal<string | null>(null);
  readonly startError = signal<RequestErrorKind | null>(null);
  // Why there is a session in progress instead of the routine started: it was started on another device (found when
  // starting), or it changed on another device since this one loaded it (found when discarding it).
  readonly inProgressNotice = signal<'startedElsewhere' | 'changedElsewhere' | null>(null);

  async start(routineId: string) {
    if (this.starting()) {
      return;
    }
    this.starting.set(routineId);
    this.startError.set(null);
    this.inProgressNotice.set(null);
    try {
      // The session starts from the preload: one on its way may hold the routine's latest edit or another active plan.
      await Promise.all([this.liveSession.load(), this.preload.settled()]);
      const preload = this.preload.preload() ?? (await this.preload.load({ fresh: false }));
      if (!preload) {
        // Without it the session's place in the plan is unknown, and it would be saved as done outside the plan.
        this.startError.set(this.connectivity.online() ? 'serverError' : 'unreachable');
        return;
      }
      const inProgress = this.liveSession.session();
      if (inProgress) {
        const choice = await this.askAboutInProgress(inProgress);
        if (choice === 'resume') {
          await this.resume();
        }
        if (choice !== 'discard') {
          return;
        }
        if (!(await this.liveSession.discard())) {
          this.inProgressNotice.set('changedElsewhere');
          return;
        }
      }
      const planEntry = preload.activePlan?.rotation.choices.find((choice) => choice.routineId === routineId);
      if (await this.liveSession.begin(routineId, planEntry?.planEntryId ?? null)) {
        await this.router.navigate(['/session']);
      } else {
        this.inProgressNotice.set('startedElsewhere');
      }
    } catch (error) {
      this.startError.set(requestErrorKind(error));
    } finally {
      this.starting.set(null);
    }
  }

  // Back to the session in progress.
  resume() {
    return this.router.navigate(['/session']);
  }

  private askAboutInProgress(session: SessionResponse) {
    const dialogRef = this.dialog.open<SessionInProgressChoice, SessionInProgressDialogData>(SessionInProgressDialog, {
      data: {
        routineName: session.routineName,
        logged: loggedSetCount(session.exercises),
        total: setCount(session.exercises),
      },
      role: 'alertdialog',
      size: 'sm',
      ariaDescribedby: sessionInProgressDescriptionId,
    });
    return firstValueFrom(dialogRef.closed);
  }
}
