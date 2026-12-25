import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import {
  ApplicationConfig,
  DOCUMENT,
  ErrorHandler,
  inject,
  isDevMode,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { PreloadAllModules, provideRouter, withInMemoryScrolling, withPreloading } from '@angular/router';
import { provideRadIcons } from '@rrzadca/radinf-ui/icon';
import { provideTransloco, TranslocoService } from '@jsverse/transloco';
import { firstValueFrom } from 'rxjs';
import { clientVersionInterceptor } from './core/api/client-version';
import { routes } from './app.routes';
import { loginEndedInterceptor } from './core/auth/login-ended-interceptor';
import { ClientErrorHandler } from './core/diagnostics/client-error-handler';
import { appIcons } from './core/icons';
import { deleteRetiredDatabase } from './core/retired-storage/retired-storage';
import { ThemeService } from './core/theme/theme';
import { appLanguages, LanguageService } from './core/i18n/language';
import { TranslocoHttpLoader } from './core/i18n/transloco-loader';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    // Uncaught errors also go to the API's log.
    { provide: ErrorHandler, useClass: ClientErrorHandler },
    // Every lazy page is downloaded in the background once the app has started, so opening one doesn't wait for it.
    // A page that scrolls the window (a legal page) opens at its top, and Back returns to where it was left; the shell's
    // pages scroll inside it, so this doesn't move them.
    provideRouter(
      routes,
      withPreloading(PreloadAllModules),
      withInMemoryScrolling({ scrollPositionRestoration: 'enabled' }),
    ),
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
    // Deletes the database the offline support left on the device, without holding the start up.
    provideAppInitializer(() => {
      deleteRetiredDatabase(inject(DOCUMENT).defaultView?.indexedDB);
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
