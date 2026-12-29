/**
 * Unit tests for shared validation utilities.
 */

import { describe, it, expect } from 'vitest';
import {
  isValidEmail,
  isValidPhone,
  isValidEthiopianPhone,
  isValidSku,
  isNotEmpty,
  isValidLength,
  isValidNumber,
  isNonNegative,
  isPositive,
  isInRange,
  isInteger,
  hasMaxDecimalPlaces,
  isValidDateString,
  isNotFuture,
  isNotPast,
  isValidDateRange,
  hasMinLength,
  hasPasswordComplexity,
  passwordsMatch,
  isValidEnum,
  hasSelection,
  validateEmail,
  validatePhone,
  validateRequiredString,
  validateNumber,
  validateSku,
  validatePassword,
  validatePasswordConfirmation,
  validateForm,
  hasErrors,
  getFirstErrorField,
  trimString,
  digitsOnly,
  safeParseNumber,
} from './validation';

describe('String Validators', () => {
  describe('isValidEmail', () => {
    it('accepts valid email addresses', () => {
      expect(isValidEmail('test@example.com')).toBe(true);
      expect(isValidEmail('user.name+tag@domain.co.uk')).toBe(true);
    });

    it('rejects invalid email addresses', () => {
      expect(isValidEmail('invalid')).toBe(false);
      expect(isValidEmail('@example.com')).toBe(false);
      expect(isValidEmail('test@')).toBe(false);
      expect(isValidEmail('test @example.com')).toBe(false);
    });

    it('accepts empty strings (optional field)', () => {
      expect(isValidEmail('')).toBe(true);
      expect(isValidEmail('   ')).toBe(true);
    });

    it('rejects emails exceeding 254 characters', () => {
      const longEmail = 'a'.repeat(245) + '@example.com';
      expect(isValidEmail(longEmail)).toBe(false);
    });
  });

  describe('isValidPhone', () => {
    it('accepts valid phone numbers', () => {
      expect(isValidPhone('+251911234567')).toBe(true);
      expect(isValidPhone('0911234567')).toBe(true);
      expect(isValidPhone('(251) 911-234-567')).toBe(true);
      expect(isValidPhone('+1 555-123-4567')).toBe(true);
    });

    it('rejects invalid phone numbers', () => {
      expect(isValidPhone('abc')).toBe(false);
      expect(isValidPhone('123')).toBe(false); // too short
      expect(isValidPhone('1234567890123456')).toBe(false); // too long
    });

    it('accepts empty strings (optional field)', () => {
      expect(isValidPhone('')).toBe(true);
      expect(isValidPhone('   ')).toBe(true);
    });
  });

  describe('isValidEthiopianPhone', () => {
    it('accepts valid Ethiopian phone numbers', () => {
      expect(isValidEthiopianPhone('+251911234567')).toBe(true);
      expect(isValidEthiopianPhone('251911234567')).toBe(true);
    });

    it('rejects invalid Ethiopian phone numbers', () => {
      expect(isValidEthiopianPhone('+25191123456')).toBe(false); // too short
      expect(isValidEthiopianPhone('+2519112345678')).toBe(false); // too long
      expect(isValidEthiopianPhone('+1 555-123-4567')).toBe(false); // wrong country
    });

    it('accepts empty strings (optional field)', () => {
      expect(isValidEthiopianPhone('')).toBe(true);
    });
  });

  describe('isValidSku', () => {
    it('accepts valid SKUs', () => {
      expect(isValidSku('SKU-123')).toBe(true);
      expect(isValidSku('PROD_001')).toBe(true);
      expect(isValidSku('item.name')).toBe(true);
    });

    it('rejects invalid SKUs', () => {
      expect(isValidSku('')).toBe(false);
      expect(isValidSku('SKU 123')).toBe(false); // space not allowed
      expect(isValidSku('SKU@123')).toBe(false); // special char not allowed
    });

    it('rejects SKUs exceeding 80 characters', () => {
      expect(isValidSku('A'.repeat(81))).toBe(false);
    });
  });

  describe('isNotEmpty', () => {
    it('rejects empty or whitespace-only strings', () => {
      expect(isNotEmpty('')).toBe(false);
      expect(isNotEmpty('   ')).toBe(false);
    });

    it('accepts non-empty strings', () => {
      expect(isNotEmpty('test')).toBe(true);
      expect(isNotEmpty('  test  ')).toBe(true);
    });
  });

  describe('isValidLength', () => {
    it('validates string length within bounds', () => {
      expect(isValidLength('test', 1, 10)).toBe(true);
      expect(isValidLength('a', 1, 10)).toBe(true);
      expect(isValidLength('abcdefghij', 1, 10)).toBe(true);
    });

    it('rejects strings outside bounds', () => {
      expect(isValidLength('', 1, 10)).toBe(false);
      expect(isValidLength('abcdefghijk', 1, 10)).toBe(false);
    });

    it('accepts empty strings when min is 0', () => {
      expect(isValidLength('', 0, 10)).toBe(true);
    });
  });
});

describe('Numeric Validators', () => {
  describe('isValidNumber', () => {
    it('accepts valid numbers', () => {
      expect(isValidNumber(123)).toBe(true);
      expect(isValidNumber('123')).toBe(true);
      expect(isValidNumber(12.34)).toBe(true);
      expect(isValidNumber('12.34')).toBe(true);
    });

    it('rejects invalid numbers', () => {
      expect(isValidNumber(NaN)).toBe(false);
      expect(isValidNumber(Infinity)).toBe(false);
      expect(isValidNumber(-Infinity)).toBe(false);
      expect(isValidNumber('abc')).toBe(false);
    });
  });

  describe('isNonNegative', () => {
    it('accepts non-negative numbers', () => {
      expect(isNonNegative(0)).toBe(true);
      expect(isNonNegative(123)).toBe(true);
      expect(isNonNegative('123')).toBe(true);
    });

    it('rejects negative numbers', () => {
      expect(isNonNegative(-1)).toBe(false);
      expect(isNonNegative('-1')).toBe(false);
    });
  });

  describe('isPositive', () => {
    it('accepts positive numbers', () => {
      expect(isPositive(1)).toBe(true);
      expect(isPositive(123)).toBe(true);
    });

    it('rejects zero and negative numbers', () => {
      expect(isPositive(0)).toBe(false);
      expect(isPositive(-1)).toBe(false);
    });
  });

  describe('isInRange', () => {
    it('accepts numbers within range', () => {
      expect(isInRange(5, 0, 10)).toBe(true);
      expect(isInRange(0, 0, 10)).toBe(true);
      expect(isInRange(10, 0, 10)).toBe(true);
    });

    it('rejects numbers outside range', () => {
      expect(isInRange(-1, 0, 10)).toBe(false);
      expect(isInRange(11, 0, 10)).toBe(false);
    });
  });

  describe('isInteger', () => {
    it('accepts integers', () => {
      expect(isInteger(123)).toBe(true);
      expect(isInteger('123')).toBe(true);
    });

    it('rejects non-integers', () => {
      expect(isInteger(12.34)).toBe(false);
      expect(isInteger('12.34')).toBe(false);
    });
  });

  describe('hasMaxDecimalPlaces', () => {
    it('accepts numbers within decimal limit', () => {
      expect(hasMaxDecimalPlaces(12.34, 2)).toBe(true);
      expect(hasMaxDecimalPlaces(12.3, 2)).toBe(true);
      expect(hasMaxDecimalPlaces(12, 2)).toBe(true);
    });

    it('rejects numbers exceeding decimal limit', () => {
      expect(hasMaxDecimalPlaces(12.345, 2)).toBe(false);
    });
  });
});

describe('Date Validators', () => {
  describe('isValidDateString', () => {
    it('accepts valid ISO date strings', () => {
      expect(isValidDateString('2024-01-01')).toBe(true);
      expect(isValidDateString('2024-01-01T00:00:00Z')).toBe(true);
    });

    it('rejects invalid date strings', () => {
      expect(isValidDateString('invalid')).toBe(false);
      expect(isValidDateString('2024-13-01')).toBe(false);
    });
  });

  describe('isNotFuture', () => {
    it('accepts past and present dates', () => {
      const past = new Date();
      past.setDate(past.getDate() - 1);
      expect(isNotFuture(past.toISOString())).toBe(true);
      expect(isNotFuture(new Date().toISOString())).toBe(true);
    });

    it('rejects future dates', () => {
      const future = new Date();
      future.setDate(future.getDate() + 1);
      expect(isNotFuture(future.toISOString())).toBe(false);
    });
  });

  describe('isNotPast', () => {
    it('accepts future and present dates', () => {
      const future = new Date();
      future.setDate(future.getDate() + 1);
      expect(isNotPast(future.toISOString())).toBe(true);
      expect(isNotPast(new Date().toISOString())).toBe(true);
    });

    it('rejects past dates', () => {
      const past = new Date();
      past.setDate(past.getDate() - 1);
      expect(isNotPast(past.toISOString())).toBe(false);
    });
  });

  describe('isValidDateRange', () => {
    it('accepts valid date ranges', () => {
      expect(isValidDateRange('2024-01-01', '2024-12-31')).toBe(true);
      expect(isValidDateRange('2024-01-01', '2024-01-01')).toBe(true);
    });

    it('rejects invalid date ranges', () => {
      expect(isValidDateRange('2024-12-31', '2024-01-01')).toBe(false);
    });
  });
});

describe('Password Validators', () => {
  describe('hasMinLength', () => {
    it('accepts passwords meeting minimum length', () => {
      expect(hasMinLength('password', 8)).toBe(true);
    });

    it('rejects passwords below minimum length', () => {
      expect(hasMinLength('pass', 8)).toBe(false);
    });
  });

  describe('hasPasswordComplexity', () => {
    it('accepts passwords with letter and number', () => {
      expect(hasPasswordComplexity('password123')).toBe(true);
      expect(hasPasswordComplexity('Password1')).toBe(true);
    });

    it('rejects passwords without letter or number', () => {
      expect(hasPasswordComplexity('password')).toBe(false);
      expect(hasPasswordComplexity('12345678')).toBe(false);
    });
  });

  describe('passwordsMatch', () => {
    it('accepts matching passwords', () => {
      expect(passwordsMatch('password', 'password')).toBe(true);
    });

    it('rejects non-matching passwords', () => {
      expect(passwordsMatch('password', 'different')).toBe(false);
    });
  });
});

describe('Enum/Select Validators', () => {
  describe('isValidEnum', () => {
    it('accepts valid enum values', () => {
      const allowed = ['option1', 'option2', 'option3'] as const;
      expect(isValidEnum('option1', allowed)).toBe(true);
    });

    it('rejects invalid enum values', () => {
      const allowed = ['option1', 'option2', 'option3'] as const;
      expect(isValidEnum('invalid', allowed)).toBe(false);
    });
  });

  describe('hasSelection', () => {
    it('accepts non-empty arrays', () => {
      expect(hasSelection(['item1', 'item2'])).toBe(true);
    });

    it('rejects empty arrays', () => {
      expect(hasSelection([])).toBe(false);
      expect(hasSelection(undefined)).toBe(false);
    });
  });
});

describe('Composite Validators', () => {
  describe('validateEmail', () => {
    it('returns undefined for valid emails', () => {
      expect(validateEmail('test@example.com')).toBeUndefined();
    });

    it('returns error key for invalid emails', () => {
      expect(validateEmail('invalid')).toBe('validation.error.email');
    });

    it('returns required error for empty strings', () => {
      expect(validateEmail('')).toBe('validation.error.required');
    });
  });

  describe('validatePhone', () => {
    it('returns undefined for valid phones', () => {
      expect(validatePhone('+251911234567')).toBeUndefined();
    });

    it('returns error key for invalid phones', () => {
      expect(validatePhone('abc')).toBe('validation.error.phone');
    });

    it('returns undefined for empty strings (optional)', () => {
      expect(validatePhone('')).toBeUndefined();
    });
  });

  describe('validateRequiredString', () => {
    it('returns undefined for valid strings', () => {
      expect(validateRequiredString('test')).toBeUndefined();
    });

    it('returns required error for empty strings', () => {
      expect(validateRequiredString('')).toBe('validation.error.required');
    });

    it('returns length errors for out-of-bounds strings', () => {
      expect(validateRequiredString('a', 2, 10)).toBe('validation.error.tooShort');
      expect(validateRequiredString('a'.repeat(11), 1, 10)).toBe('validation.error.tooLong');
    });
  });

  describe('validateNumber', () => {
    it('returns undefined for valid numbers', () => {
      expect(validateNumber(5, 0, 10)).toBeUndefined();
    });

    it('returns error key for invalid numbers', () => {
      expect(validateNumber('abc', 0, 10)).toBe('validation.error.invalidNumber');
    });

    it('returns range errors for out-of-bounds numbers', () => {
      expect(validateNumber(-1, 0, 10)).toBe('validation.error.tooSmall');
      expect(validateNumber(11, 0, 10)).toBe('validation.error.tooLarge');
    });

    it('returns integer error for non-integers when required', () => {
      expect(validateNumber(12.34, 0, 10, true)).toBe('validation.error.mustBeInteger');
    });
  });

  describe('validateSku', () => {
    it('returns undefined for valid SKUs', () => {
      expect(validateSku('SKU-123')).toBeUndefined();
    });

    it('returns error key for invalid SKUs', () => {
      expect(validateSku('SKU 123')).toBe('validation.error.sku');
    });

    it('returns required error for empty strings', () => {
      expect(validateSku('')).toBe('validation.error.required');
    });
  });

  describe('validatePassword', () => {
    it('returns undefined for valid passwords', () => {
      expect(validatePassword('Password123')).toBeUndefined();
    });

    it('returns error key for weak passwords', () => {
      expect(validatePassword('pass')).toBe('validation.error.passwordTooShort');
      expect(validatePassword('password')).toBe('validation.error.passwordComplexity');
    });
  });

  describe('validatePasswordConfirmation', () => {
    it('returns undefined for matching passwords', () => {
      expect(validatePasswordConfirmation('password', 'password')).toBeUndefined();
    });

    it('returns error key for non-matching passwords', () => {
      expect(validatePasswordConfirmation('password', 'different')).toBe(
        'validation.error.passwordMismatch',
      );
    });

    it('returns required error for empty confirmation', () => {
      expect(validatePasswordConfirmation('password', '')).toBe('validation.error.required');
    });
  });
});

describe('Form-Level Validators', () => {
  describe('validateForm', () => {
    it('validates all fields according to schema', () => {
      const form = { email: 'invalid', name: '' };
      const schema = {
        email: validateEmail,
        name: validateRequiredString,
      };
      const errors = validateForm(form, schema);
      expect(errors.email).toBe('validation.error.email');
      expect(errors.name).toBe('validation.error.required');
    });

    it('returns empty object for valid form', () => {
      const form = { email: 'test@example.com', name: 'Test' };
      const schema = {
        email: validateEmail,
        name: validateRequiredString,
      };
      const errors = validateForm(form, schema);
      expect(Object.keys(errors)).toHaveLength(0);
    });
  });

  describe('hasErrors', () => {
    it('returns true when errors exist', () => {
      const errors = { email: 'validation.error.email' };
      expect(hasErrors(errors)).toBe(true);
    });

    it('returns false when no errors exist', () => {
      const errors = {};
      expect(hasErrors(errors)).toBe(false);
    });
  });

  describe('getFirstErrorField', () => {
    it('returns first field with error', () => {
      const errors = { email: 'error1', name: 'error2' };
      expect(getFirstErrorField(errors)).toBe('email');
    });

    it('returns undefined when no errors', () => {
      const errors = {};
      expect(getFirstErrorField(errors)).toBeUndefined();
    });
  });
});

describe('Sanitizers', () => {
  describe('trimString', () => {
    it('trims whitespace', () => {
      expect(trimString('  test  ')).toBe('test');
    });

    it('returns empty string for whitespace-only', () => {
      expect(trimString('   ')).toBe('');
    });
  });

  describe('digitsOnly', () => {
    it('extracts digits from string', () => {
      expect(digitsOnly('+251-911-234-567')).toBe('251911234567');
    });

    it('returns empty string for no digits', () => {
      expect(digitsOnly('abc')).toBe('');
    });
  });

  describe('safeParseNumber', () => {
    it('parses valid numbers', () => {
      expect(safeParseNumber('123')).toBe(123);
      expect(safeParseNumber(123)).toBe(123);
    });

    it('returns 0 for invalid numbers', () => {
      expect(safeParseNumber('abc')).toBe(0);
      expect(safeParseNumber(NaN)).toBe(0);
      expect(safeParseNumber(Infinity)).toBe(0);
    });
  });
});
