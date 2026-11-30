import { FormControl } from '@angular/forms';
import { trimmedRequired } from './trimmed-required.validator';

describe('trimmedRequired', () => {
  const validate = (value: string) =>
    trimmedRequired(new FormControl(value, { nonNullable: true }));

  it('rejects empty and whitespace-only text', () => {
    expect(validate('')).toEqual({ required: true });
    expect(validate('   ')).toEqual({ required: true });
  });

  it('accepts text with visible characters', () => {
    expect(validate('  Asha ')).toBeNull();
  });
});
