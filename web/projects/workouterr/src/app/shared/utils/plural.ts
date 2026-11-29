// The translation key for a count, by the language's plural rules: `routines.exerciseCount.one` for 1 in English,
// `.few` for 3 in Polish. Transloco has no plural syntax of its own, so each such text has one key per category the
// languages use (`one`, `few`, `many`, `other`).
export function pluralKey(key: string, count: number, language: string) {
  return `${key}.${new Intl.PluralRules(language).select(count)}`;
}
