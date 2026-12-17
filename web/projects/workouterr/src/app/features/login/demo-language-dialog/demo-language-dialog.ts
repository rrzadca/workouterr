import { Component, inject, signal } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import {
  RAD_DIALOG_DATA,
  type RadDialog,
  RadDialogFooter,
  RadDialogRef,
  RadDialogTitle,
} from '@rrzadca/radinf-ui/dialog';
import { RadFormInputRadio, RadFormInputRadioGroup } from '@rrzadca/radinf-ui/form-inputs/form-input-radio';
import { firstValueFrom } from 'rxjs';
import { appLanguages, type Language } from '../../../core/i18n/language';

export interface DemoLanguageDialogData {
  // The language chosen when the dialog opens: the one on screen.
  readonly language: Language;
}

// The `aria-describedby` target passed when this dialog opens, so screen readers read the message after the title.
const descriptionId = 'demo-language-description';

// Asked by the login page's "Try the demo" button before the demo is created: the demo's texts, exercises, routines
// and plan are copied in the chosen language, which the app then shows. Closes with the choice; Cancel, Escape and the
// backdrop close it with nothing, and no demo is created.
@Component({
  imports: [RadButton, RadDialogFooter, RadDialogTitle, RadFormInputRadio, RadFormInputRadioGroup, TranslocoDirective],
  selector: 'app-demo-language-dialog',
  templateUrl: './demo-language-dialog.html',
})
export class DemoLanguageDialog {
  private readonly dialogRef = inject<RadDialogRef<Language>>(RadDialogRef);

  protected readonly descriptionId = descriptionId;
  protected readonly languageOptions = appLanguages;

  protected readonly language = signal<Language>(inject<DemoLanguageDialogData>(RAD_DIALOG_DATA).language);

  protected choose(language: Language | null) {
    if (language) {
      this.language.set(language);
    }
  }

  protected start() {
    this.dialogRef.close(this.language());
  }

  protected cancel() {
    this.dialogRef.close();
  }
}

// Opens the dialog with `language` chosen; resolves with the chosen language, or undefined when it was cancelled.
export function askDemoLanguage(dialog: RadDialog, language: Language) {
  const dialogRef = dialog.open<Language, DemoLanguageDialogData>(DemoLanguageDialog, {
    data: { language },
    size: 'sm',
    ariaDescribedby: descriptionId,
  });
  return firstValueFrom(dialogRef.closed);
}
