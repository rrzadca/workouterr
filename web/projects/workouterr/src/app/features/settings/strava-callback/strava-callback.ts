import { Component, inject, type OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { RadSpinner } from '@rrzadca/radinf-ui/spinner';
import { StravaConnectionService } from '../strava-connection';

// `/settings/strava`, where Strava sends the browser back after its authorization page. The page posts what the
// query string carries to the API (the redirect itself, coming from strava.com, carries no SameSite=Strict login
// cookie; requests the app makes from here do), then goes on to Settings, whose Strava card says how it went. The
// callback leaves the history, so Back never posts a used code again.
@Component({
  imports: [RadSpinner, TranslocoDirective],
  selector: 'app-strava-callback',
  templateUrl: './strava-callback.html',
})
export class StravaCallback implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly stravaConnection = inject(StravaConnectionService);

  async ngOnInit() {
    const query = this.route.snapshot.queryParamMap;
    await this.stravaConnection.completeConnection({
      code: query.get('code') ?? undefined,
      state: query.get('state') ?? undefined,
      scope: query.get('scope') ?? undefined,
      error: query.get('error') ?? undefined,
    });
    await this.router.navigate(['/settings'], { replaceUrl: true });
  }
}
