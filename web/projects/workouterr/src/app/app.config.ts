import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import {
  ApplicationConfig,
  ErrorHandler,
  inject,
  isDevMode,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { provideServiceWorker } from '@angular/service-worker';
import { PreloadAllModules, provideRouter, withPreloading } from '@angular/router';
import { provideRadIcons } from '@rrzadca/radinf-ui/icon';
import { provideTransloco, TranslocoService } from '@jsverse/transloco';
import { firstValueFrom } from 'rxjs';
import { clientVersionInterceptor } from './core/api/client-version';
import { AppUpdate } from './core/app-update/app-update';
import { routes } from './app.routes';
import { loginEndedInterceptor } from './core/auth/login-ended-interceptor';
import { ClientErrorHandler } from './core/diagnostics/client-error-handler';
import { appIcons } from './shared/icons';
import { ThemeService } from './core/theme/theme';
import { appLanguages, LanguageService } from './core/i18n/language';
import { TranslocoHttpLoader } from './core/i18n/transloco-loader';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    // Uncaught errors also go to the API's log.
    { provide: ErrorHandler, useClass: ClientErrorHandler },
    // Every lazy page is downloaded in the background once the app has started, so a page opened after the connection
    // drops (the session screen, started offline) is already there.
    provideRouter(routes, withPreloading(PreloadAllModules)),
    provideRadIcons(appIcons),
    provideHttpClient(withFetch(), withInterceptors([clientVersionInterceptor, loginEndedInterceptor])),
    provideTransloco({
      config: {
        availableLangs: [...appLanguages],
        defaultLang: 'en',
        // Switching the language re-renders the page in place, without a reload.
        reRenderOnLangChange: true,
        prodMode: !isDevMode(),
      },
      loader: TranslocoHttpLoader,
    }),
    // Keeps the app shell (index.html, scripts, styles, fonts, translations) on the device, so a reload without a
    // connection still opens the app (ngsw-config.json). Production builds only: `ng serve` and the end-to-end tests
    // run without it. Registered once the app is stable, or after 30 s at the latest (the rest timer's interval can keep
    // it from ever being stable), so the worker's downloads don't compete with the first page's.
    provideServiceWorker('ngsw-worker.js', {
      enabled: !isDevMode(),
      registrationStrategy: 'registerWhenStable:30000',
    }),
    // Listens to the service worker from the start: a new build to offer, or one it can't serve any more.
    provideAppInitializer(() => {
      inject(AppUpdate);
    }),
    // Sets the theme as the app starts, before the first render.
    provideAppInitializer(() => {
      inject(ThemeService);
    }),
    // Picks the language (this device's copy, else the browser's) and holds the first render until its text is
    // loaded, so keys never show as blank text.
    provideAppInitializer(() => {
      const languages = inject(LanguageService);
      return firstValueFrom(inject(TranslocoService).load(languages.language()));
    }),
  ],
};
