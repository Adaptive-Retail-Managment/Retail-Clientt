/**
 * Password policy mirrored from the backend DTOs (identity register +
 * business onboarding): 8-128 characters containing at least one lowercase
 * letter, one uppercase letter, one digit and one special (non-alphanumeric)
 * character. Keeping the rules in sync front-to-back avoids a server-side
 * 400 after client validation passes.
 */
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;
/** Any non-alphanumeric counts as special — identical to the backend pattern. */
export const PASSWORD_PATTERN = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9])/;

/**
 * Full policy check: charset classes (PASSWORD_PATTERN) plus the length
 * window, matching the backend DTO's @MinLength/@MaxLength/@Matches trio.
 */
export function passwordCompliant(password: string): boolean {
  return passwordIssues(password).length === 0;
}

export type PasswordIssue = 'length' | 'lowercase' | 'uppercase' | 'digit' | 'special';

/** Machine-readable policy violations, in reporting order. */
export function passwordIssues(password: string): PasswordIssue[] {
  const issues: PasswordIssue[] = [];
  if (
    password.length < PASSWORD_MIN_LENGTH ||
    password.length > PASSWORD_MAX_LENGTH
  ) {
    issues.push('length');
  }
  if (!/[a-z]/.test(password)) issues.push('lowercase');
  if (!/[A-Z]/.test(password)) issues.push('uppercase');
  if (!/[0-9]/.test(password)) issues.push('digit');
  if (!/[^A-Za-z0-9]/.test(password)) issues.push('special');
  return issues;
}
