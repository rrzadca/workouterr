import { AddBodyWeightRequest } from '@workouterr/api-client';
import { localDay } from '../../../core/utils/format';
import { isoDate } from '../../../core/utils/week';

// Today on this device, as a date field and the API write it.
export function todayText() {
  return isoDate(localDay(new Date()));
}

// The date of an entry: today or earlier. The API allows a day more, as it doesn't know this device's date. ISO dates
// compare as text.
export const EntryDateText = AddBodyWeightRequest.shape.date.refine((date) => date <= todayText());
