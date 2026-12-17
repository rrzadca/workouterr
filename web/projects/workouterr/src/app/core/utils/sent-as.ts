import * as zod from 'zod';

// A form field's schema from a request field's: the typed text is converted to what will be sent (trimmed, parsed)
// and checked with the request's own schema, so the form and the API refuse the same values. A string schema that
// checks the sent value, rather than a transform, because Signal Forms wants a schema of the field's own type.
export function sentAs(convert: (text: string) => unknown, requestField: zod.ZodType) {
  return zod.string().superRefine((text, context) => {
    for (const issue of requestField.safeParse(convert(text)).error?.issues ?? []) {
      context.addIssue({ code: 'custom', message: issue.message });
    }
  });
}

export const trim = (text: string) => text.trim();
