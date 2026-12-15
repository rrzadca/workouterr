import { HttpClient, HttpStatusCode } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadIcon } from '@rrzadca/radinf-ui/icon';
import { RadSpinner } from '@rrzadca/radinf-ui/spinner';
import { firstValueFrom } from 'rxjs';
import { isStatus, requestErrorKind, type RequestErrorKind } from '../../core/api/request-error';
import { AuthService } from '../../core/auth/auth';
import { AuthLayout } from '../../layout/auth-layout/auth-layout';

// What the page shows: the confirmation on its way, the email changed, a link that can't be used (expired, cancelled,
// replaced by a newer one: the API never says which), or a failed request to try again.
type ConfirmEmailChangeView =
  | { kind: 'confirming' }
  | { kind: 'done' }
  | { kind: 'linkGone' }
  | { kind: 'failed'; errorKey: `confirmEmailChange.${RequestErrorKind}` };

// The link sent to the new address opens /confirm-email-change?user=<id>&token=<token>, and the page confirms at once:
// opening the link is the confirmation. No guard: the link may be opened on any device, logged in or not, and the
// change logs every device out.
@Component({
  imports: [AuthLayout, RadButton, RadIcon, RadSpinner, TranslocoDirective],
  selector: 'app-confirm-email-change',
  templateUrl: './confirm-email-change.html',
})
export class ConfirmEmailChange {
  private readonly auth = inject(AuthService);
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);

  private readonly link = inject(ActivatedRoute).snapshot.queryParamMap;

  protected readonly view = signal<ConfirmEmailChangeView>({ kind: 'confirming' });

  constructor() {
    void this.confirm();
  }

  protected goToLogin() {
    void this.router.navigateByUrl('/login');
  }

  protected async confirm() {
    const userId = this.link.get('user');
    const token = this.link.get('token');
    if (!userId || !token) {
      this.view.set({ kind: 'linkGone' });
      return;
    }

    this.view.set({ kind: 'confirming' });
    try {
      await firstValueFrom(this.http.post('/api/auth/confirm-email-change', { userId, token }));
    } catch (error) {
      // A 400 is a link altered into something that isn't one: it can't be used either.
      if (isStatus(error, HttpStatusCode.NotFound) || isStatus(error, HttpStatusCode.BadRequest)) {
        this.view.set({ kind: 'linkGone' });
      } else {
        this.view.set({
          kind: 'failed',
          errorKey: `confirmEmailChange.${requestErrorKind(error) ?? 'serverError'}`,
        });
      }
      return;
    }
    this.auth.forgetCurrentUser();
    this.view.set({ kind: 'done' });
  }
}
