import type { TrackedMetrics } from '@workouterr/api-client';
import english from '../../../../../public/i18n/en.json';
import polish from '../../../../../public/i18n/pl.json';
import type { ValueFormat } from './session-format';

// For specs only (left out of the app's build by `tsconfig.app.json`).

const translationFiles = { en: english, pl: polish };

// An exercise's format in a language, with the words of that language's translation file, as Transloco gives them.
export function valueFormatFor(
  metrics: TrackedMetrics,
  { perSide = false, language = 'en' }: { perSide?: boolean; language?: 'en' | 'pl' } = {},
): ValueFormat {
  return {
    metrics,
    perSide,
    language,
    translate: (key, params) => {
      const text = key
        .split('.')
        .reduce<unknown>((node, part) => (node as Record<string, unknown>)[part], translationFiles[language]);
      return String(text).replace(/\{\{(\w+)\}\}/g, (_, name: string) => String(params[name]));
    },
  };
}
