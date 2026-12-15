import { inject, Injectable, signal } from '@angular/core';
import { TranslocoService } from '@jsverse/transloco';
import { Language } from '@workouterr/api-client';
import { firstValueFrom } from 'rxjs';

export type { Language };

// Every language the app has text for: the API's own list, so a language added there fails the build until its
// translation file exists (the `availableLangs` check in specs).
export const appLanguages = Language.options;

const languageStorageKey = 'workouterr.language';

// The language on screen: the account's, once its settings arrive (AccountSettingsService); before that (on load, on
// the login and registration pages) this device's copy of it in `localStorage`, else the browser's first language the
// app has, else English. It drives Transloco's text, `<html lang>` and every number and date the app formats, so
// whatever reads `language()` (a `computed`, a template) follows a switch without a reload.
@Injectable({ providedIn: 'root' })
export class LanguageService {
  private readonly transloco = inject(TranslocoService);

  // The language the latest `use()` asked for, so an older one whose text loads later never wins.
  private requested: Language;

  private readonly current = signal<Language>(this.readSavedLanguage() ?? browserLanguage());
  readonly language = this.current.asReadonly();

  constructor() {
    this.requested = this.current();
    this.apply(this.current());
  }

  // Loads the language's text, then switches to it and keeps it on this device. Rejects when the text can't be loaded
  // (offline before it was ever fetched), leaving the language as it was.
  async use(language: Language) {
    this.requested = language;
    await firstValueFrom(this.transloco.load(language));
    if (this.requested !== language) {
      return;
    }
    this.current.set(language);
    this.apply(language);
    try {
      localStorage.setItem(languageStorageKey, language);
    } catch {
      // Blocked storage: the language still applies, until the next load.
    }
  }

  private apply(language: Language) {
    this.transloco.setActiveLang(language);
    document.documentElement.lang = language;
  }

  private readSavedLanguage(): Language | null {
    try {
      const parsed = Language.safeParse(localStorage.getItem(languageStorageKey));
      return parsed.success ? parsed.data : null;
    } catch {
      // Storage can be blocked (private mode, settings); fall back to the browser's language.
      return null;
    }
  }
}

// The first of the browser's preferred languages the app has (`pl-PL` counts as `pl`), else English (project scope,
// Accounts → Language setting).
export function browserLanguage(preferred: readonly string[] = navigator.languages): Language {
  for (const tag of preferred) {
    const parsed = Language.safeParse(tag.split('-')[0].toLowerCase());
    if (parsed.success) {
      return parsed.data;
    }
  }
  return 'en';
}
