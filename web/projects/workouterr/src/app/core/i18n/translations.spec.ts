import english from '../../../../public/i18n/en.json';
import englishLegal from '../../../../public/i18n/legal/en.json';
import polish from '../../../../public/i18n/pl.json';
import polishLegal from '../../../../public/i18n/legal/pl.json';
import { appLanguages, type Language } from './language';

// Every language's file, checked against English: the same keys, the same placeholders in each text, and a plural
// group (`pluralKey`) holding every form the language's plural rules can pick. The legal pages' scope
// (`public/i18n/legal/`) is checked as part of its language's file, under `legal`, where Transloco puts it; its
// sections' lists are flattened by position, so each language has as many paragraphs and items as English.
const translations: Record<Language, unknown> = {
  en: { ...english, legal: englishLegal },
  pl: { ...polish, legal: polishLegal },
};

type Texts = Map<string, string>;

function flatten(value: unknown, prefix = '', texts: Texts = new Map()): Texts {
  if (typeof value === 'string') {
    texts.set(prefix, value);
  } else {
    for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
      flatten(child, prefix ? `${prefix}.${key}` : key, texts);
    }
  }
  return texts;
}

function placeholders(text: string) {
  return [...text.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((match) => match[1]).sort();
}

const pluralCategories = ['zero', 'one', 'two', 'few', 'many', 'other'];
const englishTexts = flatten(translations.en);

describe('translation files', () => {
  it('has a file for every language the API knows', () => {
    expect(Object.keys(translations).sort()).toEqual([...appLanguages].sort());
  });

  describe.each(appLanguages)('%s', (language) => {
    const texts = flatten(translations[language]);

    it('has exactly the English keys', () => {
      expect([...texts.keys()].sort()).toEqual([...englishTexts.keys()].sort());
    });

    it('uses the same placeholders as English in every text', () => {
      for (const [key, text] of texts) {
        expect({ key, placeholders: placeholders(text) }).toEqual({
          key,
          placeholders: placeholders(englishTexts.get(key) ?? ''),
        });
      }
    });

    it('has every plural form the language picks', () => {
      const forms = new Intl.PluralRules(language).resolvedOptions().pluralCategories;
      const groups = new Set(
        [...texts.keys()]
          .filter((key) => pluralCategories.includes(key.split('.').at(-1)!))
          .map((key) => key.split('.').slice(0, -1).join('.')),
      );
      for (const group of groups) {
        for (const form of forms) {
          expect(texts.has(`${group}.${form}`), `${group}.${form}`).toBe(true);
        }
      }
    });
  });
});
