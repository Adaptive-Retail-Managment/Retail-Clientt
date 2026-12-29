/**
 * Shared validation utilities for Modern Manage forms.
 *
 * This library provides reusable validators that return i18n translation keys
 * as strings, which can be passed to the translation function in components.
 *
 * Validators are pure functions that accept a value and return:
 * - undefined if valid
 * - i18n key string if invalid
 * - undefined/null for optional fields that are empty
 *
 * Based on the patterns established in features/onboarding/lib/validation.ts
 */

// ============================================================================
// TYPE DEFINITIONS
// ============================================================================

/**
 * Type for field errors mapping field names to error messages.
 */
export type FieldErrors<T> = Partial<Record<keyof T, string>>;

// ============================================================================
// REGEX PATTERNS
// ============================================================================

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SKU_PATTERN = /^[A-Za-z0-9\-_.]+$/;
const ETHIOPIAN_PHONE_PATTERN = /^\+?251[0-9]{9}$/;

// ============================================================================
// STRING VALIDATORS
// ============================================================================

/**
 * Validates email format. Returns true for empty strings (optional field).
 * Max length: 254 characters (RFC 5321 limit).
 */
export function isValidEmail(value: string): boolean {
  const trimmed = value.trim();
  if (trimmed === '') return true; // optional field
  return trimmed.length <= 254 && EMAIL_PATTERN.test(trimmed);
}

/**
 * Validates phone number format.
 * Accepts international format with optional + prefix.
 * Requires 7-15 digits, allows common separators.
 */
export function isValidPhone(value: string): boolean {
  const trimmed = value.trim();
  if (trimmed === '') return true; // optional field
  if (!/^[+()\-.\s\d]+$/.test(trimmed)) return false;
  const digits = trimmed.replace(/[^\d]/g, '').length;
  return digits >= 7 && digits <= 15;
}

/**
 * Validates Ethiopian phone number format (+251 followed by 9 digits).
 * More strict than isValidPhone for Ethiopian-specific validation.
 */
export function isValidEthiopianPhone(value: string): boolean {
  const trimmed = value.trim();
  if (trimmed === '') return true; // optional field
  return ETHIOPIAN_PHONE_PATTERN.test(trimmed);
}

/**
 * Validates SKU format (alphanumeric with dashes, underscores, dots).
 */
export function isValidSku(value: string): boolean {
  const trimmed = value.trim();
  if (trimmed === '') return false; // required field
  return trimmed.length <= 80 && SKU_PATTERN.test(trimmed);
}

/**
 * Validates that a string is not empty or whitespace-only.
 */
export function isNotEmpty(value: string): boolean {
  return value.trim().length > 0;
}

/**
 * Validates string length within bounds.
 */
export function isValidLength(value: string, min: number, max: number): boolean {
  const trimmed = value.trim();
  if (trimmed === '') return min === 0;
  return trimmed.length >= min && trimmed.length <= max;
}

// ============================================================================
// NUMERIC VALIDATORS
// ============================================================================

/**
 * Validates that a value is a valid number (not NaN or Infinity).
 */
export function isValidNumber(value: number | string): boolean {
  if (typeof value === 'string') {
    const num = Number(value);
    return !isNaN(num) && isFinite(num);
  }
  return !isNaN(value) && isFinite(value);
}

/**
 * Validates that a number is non-negative (>= 0).
 */
export function isNonNegative(value: number | string): boolean {
  if (!isValidNumber(value)) return false;
  const num = typeof value === 'string' ? Number(value) : value;
  return num >= 0;
}

/**
 * Validates that a number is positive (> 0).
 */
export function isPositive(value: number | string): boolean {
  if (!isValidNumber(value)) return false;
  const num = typeof value === 'string' ? Number(value) : value;
  return num > 0;
}

/**
 * Validates that a number is within a range [min, max].
 */
export function isInRange(value: number | string, min: number, max: number): boolean {
  if (!isValidNumber(value)) return false;
  const num = typeof value === 'string' ? Number(value) : value;
  return num >= min && num <= max;
}

/**
 * Validates that a number is an integer.
 */
export function isInteger(value: number | string): boolean {
  if (!isValidNumber(value)) return false;
  const num = typeof value === 'string' ? Number(value) : value;
  return Number.isInteger(num);
}

/**
 * Validates decimal precision (max decimal places).
 */
export function hasMaxDecimalPlaces(value: number | string, maxPlaces: number): boolean {
  if (!isValidNumber(value)) return false;
  const num = typeof value === 'string' ? Number(value) : value;
  const decimalStr = num.toString().split('.')[1];
  if (!decimalStr) return true;
  return decimalStr.length <= maxPlaces;
}

// ============================================================================
// DATE VALIDATORS
// ============================================================================

/**
 * Validates ISO 8601 date string format.
 */
export function isValidDateString(value: string): boolean {
  if (!value) return false;
  const date = new Date(value);
  return !isNaN(date.getTime());
}

/**
 * Validates that a date is not in the future.
 */
export function isNotFuture(value: string): boolean {
  if (!isValidDateString(value)) return false;
  const date = new Date(value);
  return date <= new Date();
}

/**
 * Validates that a date is not in the past.
 */
export function isNotPast(value: string): boolean {
  if (!isValidDateString(value)) return false;
  const date = new Date(value);
  return date >= new Date();
}

/**
 * Validates that start date is before or equal to end date.
 */
export function isValidDateRange(startDate: string, endDate: string): boolean {
  if (!isValidDateString(startDate) || !isValidDateString(endDate)) return false;
  return new Date(startDate) <= new Date(endDate);
}

// ============================================================================
// PASSWORD VALIDATORS
// ============================================================================

/**
 * Validates minimum password length.
 */
export function hasMinLength(value: string, min: number): boolean {
  return value.length >= min;
}

/**
 * Validates password complexity (at least one letter and one number).
 */
export function hasPasswordComplexity(value: string): boolean {
  const hasLetter = /[a-zA-Z]/.test(value);
  const hasNumber = /[0-9]/.test(value);
  return hasLetter && hasNumber;
}

/**
 * Validates that two password values match.
 */
export function passwordsMatch(password: string, confirmPassword: string): boolean {
  return password === confirmPassword;
}

// ============================================================================
// ENUM / SELECT VALIDATORS
// ============================================================================

/**
 * Validates that a value is one of the allowed enum values.
 */
export function isValidEnum<T extends string>(value: string, allowedValues: readonly T[]): boolean {
  return allowedValues.includes(value as T);
}

/**
 * Validates that at least one item is selected in an array.
 */
export function hasSelection<T>(array: T[] | undefined): boolean {
  return Array.isArray(array) && array.length > 0;
}

// ============================================================================
// COMPOSITE VALIDATORS (Field Error Mappers)
// ============================================================================

/**
 * Validates email field and returns i18n error key if invalid.
 */
export function validateEmail(value: string): string | undefined {
  const trimmed = value.trim();
  if (trimmed === '') return 'validation.error.required';
  if (!isValidEmail(trimmed)) return 'validation.error.email';
  return undefined;
}

/**
 * Validates phone field and returns i18n error key if invalid.
 */
export function validatePhone(value: string): string | undefined {
  const trimmed = value.trim();
  if (trimmed === '') return undefined; // optional
  if (!isValidPhone(trimmed)) return 'validation.error.phone';
  return undefined;
}

/**
 * Validates required string field with optional length constraints.
 */
export function validateRequiredString(
  value: string,
  min: number = 1,
  max: number = 200,
): string | undefined {
  const trimmed = value.trim();
  if (trimmed === '') return 'validation.error.required';
  if (trimmed.length < min) return 'validation.error.tooShort';
  if (trimmed.length > max) return 'validation.error.tooLong';
  return undefined;
}

/**
 * Validates numeric field with min/max constraints.
 */
export function validateNumber(
  value: number | string,
  min: number = 0,
  max?: number,
  integer: boolean = false,
): string | undefined {
  if (!isValidNumber(value)) return 'validation.error.invalidNumber';
  const num = typeof value === 'string' ? Number(value) : value;
  if (num < min) return 'validation.error.tooSmall';
  if (max !== undefined && num > max) return 'validation.error.tooLarge';
  if (integer && !Number.isInteger(num)) return 'validation.error.mustBeInteger';
  return undefined;
}

/**
 * Validates SKU field.
 */
export function validateSku(value: string): string | undefined {
  const trimmed = value.trim();
  if (trimmed === '') return 'validation.error.required';
  if (!isValidSku(trimmed)) return 'validation.error.sku';
  return undefined;
}

/**
 * Validates password field.
 */
export function validatePassword(value: string, minLength: number = 8): string | undefined {
  if (value.length < minLength) return 'validation.error.passwordTooShort';
  if (!hasPasswordComplexity(value)) return 'validation.error.passwordComplexity';
  return undefined;
}

/**
 * Validates password confirmation.
 */
export function validatePasswordConfirmation(
  password: string,
  confirmPassword: string,
): string | undefined {
  if (confirmPassword === '') return 'validation.error.required';
  if (!passwordsMatch(password, confirmPassword)) return 'validation.error.passwordMismatch';
  return undefined;
}

// ============================================================================
// FORM-LEVEL VALIDATORS
// ============================================================================

/**
 * Validates an entire form object based on a validation schema.
 *
 * @param form - The form object to validate
 * @param schema - Object mapping field names to validator functions
 * @returns Object mapping field names to error keys (undefined for valid fields)
 */
export function validateForm<T extends Record<string, unknown>>(
  form: T,
  schema: { [K in keyof T]?: (value: T[K]) => string | undefined },
): FieldErrors<T> {
  const errors: FieldErrors<T> = {};
  for (const [field, validator] of Object.entries(schema)) {
    if (validator) {
      const error = validator(form[field]);
      if (error) {
        errors[field as keyof T] = error;
      }
    }
  }
  return errors;
}

/**
 * Checks if a form has any validation errors.
 */
export function hasErrors<T>(errors: FieldErrors<T>): boolean {
  return Object.values(errors).some((error) => error !== undefined);
}

/**
 * Gets the first field with an error (for focus management).
 */
export function getFirstErrorField<T>(errors: FieldErrors<T>): keyof T | undefined {
  for (const [field, error] of Object.entries(errors)) {
    if (error) return field as keyof T;
  }
  return undefined;
}

// ============================================================================
// SANITIZERS
// ============================================================================

/**
 * Trims whitespace from a string, returns empty string if only whitespace.
 */
export function trimString(value: string): string {
  return value.trim();
}

/**
 * Removes all non-digit characters from a string (useful for phone numbers).
 */
export function digitsOnly(value: string): string {
  return value.replace(/\D/g, '');
}

/**
 * Formats a number as a currency string ( Ethiopian Birr by default).
 */
export function formatCurrency(value: number, currency: string = 'ETB'): string {
  return new Intl.NumberFormat('en-ET', {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

/**
 * Parses a string to a number, returning 0 if invalid.
 */
export function safeParseNumber(value: string | number): number {
  if (typeof value === 'number') return isNaN(value) || !isFinite(value) ? 0 : value;
  const num = Number(value);
  return isNaN(num) || !isFinite(num) ? 0 : num;
}
