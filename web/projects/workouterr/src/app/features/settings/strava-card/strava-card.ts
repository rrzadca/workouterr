import {
  Component,
  computed,
  DestroyRef,
  effect,
  type ElementRef,
  inject,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadCard, RadCardHeader } from '@rrzadca/radinf-ui/card';
import { RadFormInputSwitch } from '@rrzadca/radinf-ui/form-inputs/form-input-switch';
import { RadIcon } from '@rrzadca/radinf-ui/icon';
import { AuthService } from '../../../core/auth/auth';
import { LanguageService } from '../../../core/i18n/language';
import { StravaActivityLink } from '../../activities/strava-activity-link/strava-activity-link';
import { showCard } from '../show-card';
import { StravaArchiveSection } from '../strava-archive-section/strava-archive-section';
import { StravaConnectionService, stravaRequestFailure } from '../strava-connection';

// While the last upload is on its way, the card asks again this often, so it shows the outcome without a reload.
export const uploadStatusRefreshMs = 5000;

// The Settings page's Strava card, in the preferences card's style: connect, the auto-upload switch, disconnect, the
// last upload's status and, when Strava revoked the app, a request to connect again; below them, the activity archive
// section (not for a demo). Shown only when the server has Strava configured. Collapsed at first, it opens by itself when it
// has something to say: the way back from Strava's page, a connection to renew, an action that failed.
@Component({
  imports: [
    RadButton,
    RadCard,
    RadCardHeader,
    RadFormInputSwitch,
    RadIcon,
    StravaActivityLink,
    StravaArchiveSection,
    TranslocoDirective,
  ],
  selector: 'app-strava-card',
  templateUrl: './strava-card.html',
})
export class StravaCard {
  private readonly stravaConnection = inject(StravaConnectionService);
  private readonly languages = inject(LanguageService);
  private readonly auth = inject(AuthService);

  // Set before the card is there only by the callback, whose visit is about how the connection went (or by an action that
  // failed after the user had left the page).
  private readonly opensWithNotice = this.stravaConnection.notice() !== null;

  private readonly title = viewChild<ElementRef<HTMLElement>>('title');

  protected readonly status = this.stravaConnection.status;
  // The callback's outcome or the last action's failure: one message at a time.
  protected readonly notice = this.stravaConnection.notice;

  private readonly needsReconnect = computed(
    () => this.status.hasValue() && this.status.value().connection?.needsReconnect === true,
  );
  // Opens when the connection must be renewed; the same answer read again changes nothing, so a card the user collapsed stays
  // so. An action that fails opens it too (`showError`).
  protected readonly expanded = linkedSignal<boolean, boolean>({
    source: this.needsReconnect,
    computation: (needsReconnect, previous) => needsReconnect || (previous?.value ?? this.opensWithNotice),
  });

  // The switch's own copy, so a failed save can flip it back.
  protected readonly autoUpload = linkedSignal(() =>
    this.status.hasValue() ? (this.status.value().connection?.autoUpload ?? true) : true,
  );
  protected readonly isDemo = computed(() => this.auth.currentUser()?.isDemo === true);
  protected readonly connecting = signal(false);
  protected readonly disconnecting = signal(false);

  // The last upload, with its session's start as the user's language writes a date ("14 Dec 2026").
  protected readonly lastUpload = computed(() => {
    const upload = this.status.hasValue() ? this.status.value().connection?.lastUpload : null;
    if (!upload) {
      return null;
    }
    const date = new Intl.DateTimeFormat(this.languages.language(), { dateStyle: 'medium' }).format(
      new Date(upload.sessionStartedAt),
    );
    return { ...upload, date };
  });

  constructor() {
    showCard(this.title, () => this.opensWithNotice);
    // Shown on one visit: kept, it would open the card on every later one.
    inject(DestroyRef).onDestroy(() => this.notice.set(null));

    // An upload on its way (and not waiting for a reconnect): ask again until it is done.
    effect((onCleanup) => {
      const connection = this.status.hasValue() ? this.status.value().connection : null;
      const status = connection?.lastUpload?.status;
      if (!connection || connection.needsReconnect || (status !== 'PENDING' && status !== 'PROCESSING')) {
        return;
      }
      const timer = setTimeout(() => this.status.reload(), uploadStatusRefreshMs);
      onCleanup(() => clearTimeout(timer));
    });
  }

  // Leaves the app for Strava's page; the card is gone before the button could stop loading.
  protected async connect() {
    this.notice.set(null);
    this.connecting.set(true);
    try {
      await this.stravaConnection.connect();
    } catch (error) {
      this.connecting.set(false);
      this.showError(error);
    }
  }

  protected async saveAutoUpload(autoUpload: boolean) {
    this.notice.set(null);
    try {
      await this.stravaConnection.setAutoUpload(autoUpload);
    } catch (error) {
      this.autoUpload.set(!autoUpload);
      this.showError(error);
    }
  }

  protected async disconnect() {
    this.notice.set(null);
    this.disconnecting.set(true);
    try {
      await this.stravaConnection.disconnect();
    } catch (error) {
      this.showError(error);
    } finally {
      this.disconnecting.set(false);
    }
  }

  private showError(error: unknown) {
    const failure = stravaRequestFailure(error);
    this.notice.set(failure);
    if (failure) {
      this.expanded.set(true);
    }
  }
}
