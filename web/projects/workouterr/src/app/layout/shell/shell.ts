import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { type Data, NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { TranslocoDirective } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadIcon } from '@rrzadca/radinf-ui/icon';
import { RadTooltip } from '@rrzadca/radinf-ui/tooltip';
import { AuthService } from '../../core/auth/auth';
import type { AppIconName } from '../../core/icons';
import { ActivePlanService } from '../../features/plans/active-plan';
import { AccountSettingsService } from '../../features/settings/account-settings';
import { type Theme, ThemeService } from '../../core/theme/theme';
import { PageFooter } from '../page-footer/page-footer';
import { SidebarState } from '../sidebar-toggle/sidebar-state';

// A sidebar link, 44 px tall for touch. RouterLinkActive marks the current page with aria-current="page", which both
// tells screen readers and switches on the `aria-current` styles. Full class names, so Tailwind finds them here.
const navLinkBaseClasses =
  'flex h-control-sm items-center gap-2.5 rounded-sm px-2.5 font-medium text-text-default ' +
  '[transition:var(--transition-control)] hover:bg-surface-hover ' +
  'focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-accent-ring ' +
  '[&_rad-icon]:text-text-muted ' +
  'aria-[current=page]:bg-accent aria-[current=page]:font-semibold aria-[current=page]:text-text-on-accent ' +
  'aria-[current=page]:[&_rad-icon]:text-text-on-accent';

// Landscape: a column beside the page, full width or narrow. Portrait: a panel fixed over the page's left edge, slid
// out of sight (and `invisible`, so its links can't be focused) until the menu button opens it.
const sidebarBaseClasses =
  'flex w-sidebar shrink-0 flex-col gap-4 overflow-y-auto border-r border-border-hairline bg-surface-sidebar px-2 pt-3 ' +
  'portrait:fixed portrait:inset-y-0 portrait:left-0 portrait:z-40 portrait:bg-surface-app portrait:shadow-raised ' +
  'portrait:[transition:transform_var(--dur-base)_var(--ease-out),visibility_var(--dur-base)]';

// What the sidebar shows in each theme: the logo's colour, and the theme button, which offers the other theme.
const themeChoices = {
  light: { logoColour: 'navy', toggleIcon: 'moon', toggleLabelKey: 'nav.darkTheme' },
  dark: { logoColour: 'teal', toggleIcon: 'sun', toggleLabelKey: 'nav.lightTheme' },
} as const satisfies Record<Theme, { logoColour: string; toggleIcon: AppIconName; toggleLabelKey: string }>;

// The layout around every page once logged in: the sidebar (iPad landscape first) and the page beside it.
@Component({
  host: { '(document:keydown.escape)': 'sidebar.closeDrawer()' },
  imports: [PageFooter, RadButton, RadIcon, RadTooltip, RouterLink, RouterLinkActive, RouterOutlet, TranslocoDirective],
  selector: 'app-shell',
  templateUrl: './shell.html',
})
export class Shell {
  private readonly accountSettings = inject(AccountSettingsService);
  private readonly activePlans = inject(ActivePlanService);
  private readonly auth = inject(AuthService);
  protected readonly sidebar = inject(SidebarState);
  private readonly themes = inject(ThemeService);

  // The open page's route `data` (app.routes.ts), read as the outlet puts the page in place, so the footer changes with it.
  protected readonly pageData = signal<Data>({});
  protected readonly showsFooter = computed(() => !this.pageData()['ownFooter']);
  protected readonly legalLinksInNewTab = computed(() => !!this.pageData()['legalLinksInNewTab']);
  protected readonly loggingOut = signal(false);
  // Icons only, without the text, to give the page more room: switched by the toggle in each page's toolbar. Only in
  // landscape: the portrait panel is always full width, so every narrow class carries `landscape:`.
  protected readonly narrow = this.sidebar.narrow;
  protected readonly sidebarClasses = computed(
    () =>
      sidebarBaseClasses +
      (this.narrow() ? ' landscape:w-sidebar-narrow' : '') +
      (this.sidebar.drawerOpen() ? '' : ' portrait:invisible portrait:-translate-x-full'),
  );
  protected readonly navLinkClasses = computed(
    () => navLinkBaseClasses + (this.narrow() ? ' landscape:justify-center' : ''),
  );
  // The text the narrow sidebar leaves out: headings, the logo's word, the user's name.
  protected readonly hiddenWhenNarrow = computed(() => (this.narrow() ? 'landscape:hidden' : ''));
  protected readonly themeChoice = computed(() => themeChoices[this.themes.theme()]);
  // The display name, else the email. Blank while the settings load, so a name never flashes in after the email; the
  // email when they can't be loaded. Undefined only between logout and leaving the page.
  // Under the user's name: the active plan, or "No active plan" (also while it loads).
  // A resource's value can't be read while it is in error (the plan couldn't be loaded): no name then.
  protected readonly activePlanName = computed(() =>
    this.activePlans.activePlan.hasValue() ? (this.activePlans.activePlan.value()?.plan.name ?? null) : null,
  );
  protected readonly userName = computed(() => {
    const settings = this.accountSettings.settings;
    if (settings.isLoading()) {
      return '';
    }
    return (settings.hasValue() ? settings.value().displayName : null) ?? this.auth.currentUser()?.email;
  });
  protected readonly initial = computed(() => this.userName()?.charAt(0).toUpperCase());

  constructor() {
    // A link opens its page under the portrait panel: close it, so the page shows.
    inject(Router)
      .events.pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.sidebar.closeDrawer());

    // Turning the iPad to landscape puts the sidebar back in the layout: close the panel, so turning back to portrait
    // doesn't find it still open over the page.
    const landscapeQuery = matchMedia('(orientation: landscape)');
    const closeInLandscape = (event: MediaQueryListEvent) => {
      if (event.matches) {
        this.sidebar.closeDrawer();
      }
    };
    landscapeQuery.addEventListener('change', closeInLandscape);
    inject(DestroyRef).onDestroy(() => landscapeQuery.removeEventListener('change', closeInLandscape));
  }

  // Switches on this device at once, then saves the choice on the account for the other devices.
  protected toggleTheme() {
    void this.accountSettings.saveTheme(this.themes.toggle());
  }

  protected async logout() {
    this.loggingOut.set(true);
    try {
      await this.auth.logout();
    } catch {
      // Still logged in (no connection, API down): the button is ready to try again.
    } finally {
      this.loggingOut.set(false);
    }
  }
}
