// A text as searches compare it: lower case, without accents, so "lawka" finds "Ławka" and "bench" finds "Bench".
// NFD splits most accented letters into the letter and its mark; Polish "ł" has no such split, so it is mapped by hand.
export function searchable(text: string) {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase()
    .replaceAll('ł', 'l');
}

// Whether the text contains the search (trimmed), ignoring case and accents.
export function matchesSearch(text: string, search: string) {
  return searchable(text).includes(searchable(search.trim()));
}
