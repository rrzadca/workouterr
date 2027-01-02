import { Component, computed, type ElementRef, inject, input, linkedSignal, untracked, viewChild } from '@angular/core';
import { form, FormField, FormRoot, type TreeValidationResult, validateStandardSchema } from '@angular/forms/signals';
import { TranslocoDirective } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadCard, RadCardHeader } from '@rrzadca/radinf-ui/card';
import { RadFormField } from '@rrzadca/radinf-ui/form-field';
import { RadFormInputRadio, RadFormInputRadioGroup } from '@rrzadca/radinf-ui/form-inputs/form-input-radio';
import { RadFormInputText } from '@rrzadca/radinf-ui/form-inputs/form-input-text';
import { RadIcon } from '@rrzadca/radinf-ui/icon';
import {
  Gender,
  UpdateBodyDetailsRequest,
  updateBodyDetailsRequestBirthYearMin,
  updateBodyDetailsRequestHeightCmMax,
  updateBodyDetailsRequestHeightCmMin,
  updateBodyDetailsRequestMaxHeartRateMax,
  updateBodyDetailsRequestMaxHeartRateMin,
  updateBodyDetailsRequestRestingHeartRateMax,
  updateBodyDetailsRequestRestingHeartRateMin,
} from '@workouterr/api-client';
import * as zod from 'zod';
import { isFieldRejected, requestErrorKind } from '../../../core/api/request-error';
import { formatDecimal, parseDecimal, parseWholeNumber } from '../../../core/utils/format';
import { sentAs } from '../../../core/utils/sent-as';
import { AccountSettingsService } from '../account-settings';
import { showCard } from '../show-card';

// The third choice: a radio group's null means that nothing is picked, so "not given" needs a value of its own.
const notGiven = 'NOT_GIVEN';
type GenderChoice = Gender | typeof notGiven;

// The age the terms ask for. The document can't say a limit that moves with the date, so it is here as well as in the
// API's request, which has the last word.
const minAge = 16;
const latestBirthYear = () => new Date().getFullYear() - minAge;

// The typed details as they are sent: an empty one is null, which clears it.
const parseHeight = (text: string) => (text.trim() === '' ? null : parseDecimal(text));
const parseOptionalWholeNumber = (text: string) => (text.trim() === '' ? null : parseWholeNumber(text));

const requestFields = UpdateBodyDetailsRequest.shape;
const birthYearField = requestFields.birthYear.pipe(
  zod
    .int()
    .nullish()
    .refine((year) => year == null || year <= latestBirthYear()),
);

// Settings' height, gender, year of birth and two heart rates (project scope, Accounts): each optional, saved together with one button.
// Collapsed at first, unless the visit is about it.
@Component({
  imports: [
    FormField,
    FormRoot,
    RadButton,
    RadCard,
    RadCardHeader,
    RadFormField,
    RadFormInputRadio,
    RadFormInputRadioGroup,
    RadFormInputText,
    RadIcon,
    TranslocoDirective,
  ],
  selector: 'app-body-details-card',
  templateUrl: './body-details-card.html',
})
export class BodyDetailsCard {
  private readonly accountSettings = inject(AccountSettingsService);

  // Whether the user came for this card, by a link for a missing detail: it is then expanded and in view.
  readonly isVisitAbout = input(false);

  private readonly title = viewChild<ElementRef<HTMLElement>>('title');
  protected readonly expanded = linkedSignal(() => this.isVisitAbout());

  private readonly settings = this.accountSettings.settings;
  protected readonly genderOptions: readonly GenderChoice[] = [...Gender.options, notGiven];
  // For the messages.
  protected readonly heightLimits = {
    min: updateBodyDetailsRequestHeightCmMin,
    max: updateBodyDetailsRequestHeightCmMax,
  };
  protected readonly restingHeartRateLimits = {
    min: updateBodyDetailsRequestRestingHeartRateMin,
    max: updateBodyDetailsRequestRestingHeartRateMax,
  };
  protected readonly maxHeartRateLimits = {
    min: updateBodyDetailsRequestMaxHeartRateMin,
    max: updateBodyDetailsRequestMaxHeartRateMax,
  };
  protected readonly birthYearLimits = () => ({ min: updateBodyDetailsRequestBirthYearMin, max: latestBirthYear() });

  // An API older than a detail leaves it out.
  private readonly savedHeightCm = computed(() => this.savedSettings()?.heightCm ?? null);
  private readonly savedGender = computed(() => this.savedSettings()?.gender ?? null);
  private readonly savedBirthYear = computed(() => this.savedSettings()?.birthYear ?? null);
  private readonly savedRestingHeartRate = computed(() => this.savedSettings()?.restingHeartRate ?? null);
  private readonly savedMaxHeartRate = computed(() => this.savedSettings()?.maxHeartRate ?? null);
  // The form starts from the saved details and follows them alone, so saving another setting, the language too, keeps
  // what is being typed.
  private readonly draft = linkedSignal(() => this.savedDraft());
  protected readonly detailsForm = form(
    this.draft,
    (draft) => {
      validateStandardSchema(draft.heightCm, sentAs(parseHeight, requestFields.heightCm));
      validateStandardSchema(draft.birthYear, sentAs(parseOptionalWholeNumber, birthYearField));
      validateStandardSchema(draft.restingHeartRate, sentAs(parseOptionalWholeNumber, requestFields.restingHeartRate));
      validateStandardSchema(draft.maxHeartRate, sentAs(parseOptionalWholeNumber, requestFields.maxHeartRate));
    },
    { submission: { action: () => this.save() } },
  );
  protected readonly heightInvalid = computed(() => {
    const height = this.detailsForm.heightCm();
    return height.touched() && height.invalid();
  });
  protected readonly birthYearInvalid = computed(() => {
    const birthYear = this.detailsForm.birthYear();
    return birthYear.touched() && birthYear.invalid();
  });
  protected readonly restingHeartRateInvalid = computed(() => {
    const restingHeartRate = this.detailsForm.restingHeartRate();
    return restingHeartRate.touched() && restingHeartRate.invalid();
  });
  protected readonly maxHeartRateInvalid = computed(() => {
    const maxHeartRate = this.detailsForm.maxHeartRate();
    return maxHeartRate.touched() && maxHeartRate.invalid();
  });
  // The save's own error, set by `save()`; editing a field clears it.
  protected readonly saveErrorKey = computed(() => this.detailsForm().errors()[0]?.kind ?? null);

  constructor() {
    showCard(this.title, this.isVisitAbout);
  }

  private savedSettings() {
    return this.settings.hasValue() ? this.settings.value() : null;
  }

  private savedDraft() {
    const heightCm = this.savedHeightCm();
    // The account's language, which arrives with the height; the page's own may still be loading its texts.
    const language = untracked(() => this.savedSettings()?.language ?? 'en');
    return {
      heightCm: heightCm === null ? '' : formatDecimal(heightCm, language),
      gender: (this.savedGender() ?? notGiven) as GenderChoice,
      birthYear: String(this.savedBirthYear() ?? ''),
      restingHeartRate: String(this.savedRestingHeartRate() ?? ''),
      maxHeartRate: String(this.savedMaxHeartRate() ?? ''),
    };
  }

  // Runs only when the form is valid. A returned error goes on the form, or on the field the API refused.
  private async save(): Promise<TreeValidationResult> {
    const { heightCm, gender, birthYear, restingHeartRate, maxHeartRate } = this.draft();
    try {
      await this.accountSettings.updateBodyDetails({
        heightCm: parseHeight(heightCm),
        gender: gender === notGiven ? null : gender,
        birthYear: parseOptionalWholeNumber(birthYear),
        restingHeartRate: parseOptionalWholeNumber(restingHeartRate),
        maxHeartRate: parseOptionalWholeNumber(maxHeartRate),
      });
    } catch (error) {
      for (const field of ['heightCm', 'birthYear', 'restingHeartRate', 'maxHeartRate'] as const) {
        if (isFieldRejected(error, field)) {
          return { kind: 'refused', fieldTree: this.detailsForm[field] };
        }
      }
      const kind = requestErrorKind(error);
      return kind ? { kind } : undefined;
    }
    // As the app writes them ("180,0" is "180"), even when the saved values didn't change.
    this.draft.set(this.savedDraft());
    return undefined;
  }
}
