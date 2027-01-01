import { describe, expect, it } from 'vitest';
import {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  PASSWORD_PATTERN,
  passwordCompliant,
  passwordIssues,
} from './password-policy';

describe('password-policy', () => {
  it('accepts a policy-compliant password', () => {
    expect(passwordIssues('Secret123!')).toEqual([]);
    expect(passwordCompliant('Secret123!')).toBe(true);
    expect(PASSWORD_PATTERN.test('Secret123!')).toBe(true);
  });

  it('reports each missing character class separately', () => {
    expect(passwordIssues('secret123!')).toEqual(['uppercase']);
    expect(passwordIssues('SECRET123!')).toEqual(['lowercase']);
    expect(passwordIssues('SecretAbc!')).toEqual(['digit']);
    expect(passwordIssues('Secret123')).toEqual(['special']);
    expect(passwordIssues('Ab1!')).toEqual(['length']);
  });

  it('flags passwords over the maximum length', () => {
    const tooLong = `Ab1!${'a'.repeat(PASSWORD_MAX_LENGTH)}`;
    expect(tooLong.length).toBeGreaterThan(PASSWORD_MAX_LENGTH);
    expect(passwordIssues(tooLong)).toContain('length');
    expect(passwordCompliant(tooLong)).toBe(false);
  });

  it('keeps the boundaries inclusive', () => {
    expect(PASSWORD_MIN_LENGTH).toBe(8);
    expect(PASSWORD_MAX_LENGTH).toBe(128);
    expect(passwordIssues('Ab1!' + 'a'.repeat(4))).toEqual([]);
  });
});
