import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import {
  ApplicationConfig,
  ErrorHandler,
  inject,
  isDevMode,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { provideRouter } from '@angular/router';
import { provideRadIcons } from '@rrzadca/radinf-ui/icon';
import { provideTransloco, TranslocoService } from '@jsverse/transloco';
import { firstValueFrom } from 'rxjs';
import { clientVersionInterceptor } from './core/api/client-version';
import { routes } from './app.routes';
import { loginEndedInterceptor } from './core/auth/login-ended-interceptor';
import { ClientErrorHandler } from './core/diagnostics/client-error-handler';
import { appIcons } from './shared/icons';
import { ThemeService } from './core/theme/theme';
import { TranslocoHttpLoader } from './core/i18n/transloco-loader';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    // Uncaught errors also go to the API's log.
    { provide: ErrorHandler, useClass: ClientErrorHandler },
    provideRouter(routes),
    provideRadIcons(appIcons),
    provideHttpClient(withFetch(), withInterceptors([clientVersionInterceptor, loginEndedInterceptor])),
    provideTransloco({
      config: {
        availableLangs: ['en'],
        defaultLang: 'en',
        // Switching the language re-renders the page in place, without a reload.
        reRenderOnLangChange: true,
        prodMode: !isDevMode(),
      },
      loader: TranslocoHttpLoader,
    }),
    // Sets the theme as the app starts, before the first render.
    provideAppInitializer(() => {
      inject(ThemeService);
    }),
    // Holds the first render until the default language is loaded, so keys never show as blank text.
    provideAppInitializer(() => {
      const transloco = inject(TranslocoService);
      return firstValueFrom(transloco.load(transloco.getDefaultLang()));
    }),
  ],
};
