import { Component, computed, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslocoDirective, translateObjectSignal } from '@jsverse/transloco';
import { RadIcon } from '@rrzadca/radinf-ui/icon';
import { LanguageService } from '../../core/i18n/language';
import { PageFooter } from '../../layout/page-footer/page-footer';
import { legalDetails, legalVersion } from './legal-details';

export type LegalPageName = 'privacy' | 'terms';

// A page's text as `public/i18n/legal/<lang>.json` holds it: each section a heading, its paragraphs, then its list.
interface LegalSection {
  heading: string;
  paragraphs?: string[];
  items?: string[];
}
interface LegalDocument {
  title: string;
  sections: LegalSection[];
}

// Puts the company's details (legal-details.ts) in place of the text's `{{placeholders}}`.
function fillIn(text: string) {
  return text.replace(/\{\{\s*(\w+)\s*\}\}/g, (placeholder, name: string) =>
    name in legalDetails ? legalDetails[name as keyof typeof legalDetails] : placeholder,
  );
}

// The privacy policy (/privacy) or the terms (/terms), by the route's `data.page`, in the language on screen. Open
// to everyone, logged in or not. Their long texts are a Transloco scope of their own (`legal`, loaded from
// /i18n/legal/<lang>.json on the first visit), so the rest of the app never downloads them.
@Component({
  imports: [PageFooter, RadIcon, RouterLink, TranslocoDirective],
  selector: 'app-legal-page',
  templateUrl: './legal-page.html',
})
export class LegalPage {
  private readonly languages = inject(LanguageService);

  protected readonly page = inject(ActivatedRoute).snapshot.data['page'] as LegalPageName;

  // An empty object until the scope's file has loaded; no params, so Transloco leaves the placeholders to `fillIn`.
  private readonly translated = translateObjectSignal(this.page, undefined, 'legal');

  protected readonly legalDocument = computed<LegalDocument | null>(() => {
    const translated = this.translated() as Partial<LegalDocument>;
    if (!translated.title || !translated.sections) {
      return null;
    }
    return {
      title: translated.title,
      sections: translated.sections.map((section) => ({
        heading: fillIn(section.heading),
        paragraphs: section.paragraphs?.map(fillIn),
        items: section.items?.map(fillIn),
      })),
    };
  });

  // A calendar date, so read and written in UTC: no time zone moves it to the day before.
  protected readonly effectiveDate = computed(() =>
    new Intl.DateTimeFormat(this.languages.language(), { dateStyle: 'long', timeZone: 'UTC' }).format(
      new Date(legalVersion),
    ),
  );
}
